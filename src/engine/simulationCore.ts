import { computeRoadMetrics } from './trafficAnalysis';
import { createInitialSignalState, stepSignalController } from './signalController';
import {
  ALTERNATIVE_ROUTES,
  type ControlMode,
  DESPAWN_S,
  DIRECTIONS,
  DIRECTION_LABELS,
  type DecisionLogEntry,
  type Direction,
  type EmergencyEvent,
  type HistorySample,
  INCIDENT_STOP_S,
  INTERSECTION_ENTER_S,
  INTERSECTION_EXIT_S,
  type Incident,
  type IncidentType,
  type IntersectionState,
  type JunctionType,
  LANE_WIDTH,
  ROAD_HALF,
  STOP_LINE_S,
  type TrafficConfig,
  VEHICLE_SPECS,
  type Vehicle,
  type VehicleType,
  WORLD_SIZE,
  createEmptyCategoryCounts,
  formatClock,
  getActiveDirections,
  isEmergencyVehicle,
} from './types';

// Deterministic Mulberry32 PRNG for reproducible arrival patterns & fair Fixed vs Adaptive benchmark
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createVehicle(
  id: string,
  type: VehicleType,
  direction: Direction,
  lane: 0 | 1,
  initialS: number,
  spawnTick: number,
  customColor?: string,
): Vehicle {
  const spec = VEHICLE_SPECS[type];
  return {
    id,
    type,
    direction,
    lane,
    s: initialS,
    length: spec.length,
    width: spec.width,
    speed: spec.maxSpeed * 0.65,
    maxSpeed: spec.maxSpeed,
    waitTime: 0,
    totalTime: 0,
    stopped: false,
    crossedIntersection: initialS > INTERSECTION_EXIT_S - 40,
    color: customColor ?? spec.color,
    spawnTick,
  };
}

const CAR_PALETTE = ['#38bdf8', '#22d3ee', '#60a5fa', '#818cf8', '#34d399', '#cbd5e1', '#94a3b8'];

export function pickRandomVehicleType(rng: () => number): VehicleType {
  const r = rng();
  if (r < 0.56) return 'car';
  if (r < 0.78) return 'bike';
  if (r < 0.90) return 'bus';
  return 'truck';
}

export function canSpawnInLane(vehicles: Vehicle[], direction: Direction, lane: 0 | 1, length: number): boolean {
  const laneVehicles = vehicles.filter((v) => v.direction === direction && v.lane === lane);
  for (const v of laneVehicles) {
    const rear = v.s - v.length;
    if (rear < length + 26) {
      return false;
    }
  }
  return true;
}

export function hasActiveEmergencyOnRoad(vehicles: Vehicle[], direction: Direction): boolean {
  return vehicles.some(
    (v) => v.direction === direction && isEmergencyVehicle(v.type) && v.s <= INTERSECTION_EXIT_S,
  );
}

export function trySpawnVehicle(
  state: IntersectionState,
  direction: Direction,
  type: VehicleType,
  rng: () => number,
  preferredLane?: 0 | 1,
): Vehicle | null {
  const activeDirs = getActiveDirections(state.junctionType);
  if (!activeDirs.includes(direction)) {
    return null;
  }

  const spec = VEHICLE_SPECS[type];
  const emergency = isEmergencyVehicle(type);

  // Clear Lane Rule: while an Ambulance/emergency vehicle is active on this approach road,
  // pause spawning new regular vehicles on that same road until it clears the intersection.
  if (!emergency && hasActiveEmergencyOnRoad(state.vehicles, direction)) {
    return null;
  }

  // If road is blocked by a full blockage and vehicle is NOT emergency, divert it instead of entering
  const fullBlockage = state.incidents.find(
    (inc) => inc.active && inc.direction === direction && inc.type === 'blockage',
  );
  if (fullBlockage && !emergency) {
    fullBlockage.divertedVehicles += 1;
    state.divertedCount += 1;
    return null;
  }

  const accident = state.incidents.find(
    (inc) => inc.active && inc.direction === direction && inc.type === 'accident',
  );

  // For single-lane accident, steer normal vehicles to open lane (lane 1)
  let laneOrder: (0 | 1)[] = preferredLane !== undefined
    ? [preferredLane, preferredLane === 0 ? 1 : 0]
    : rng() < 0.5
    ? [0, 1]
    : [1, 0];

  if (accident && !emergency) {
    laneOrder = [1]; // lane 0 has accident site
  }

  for (const lane of laneOrder) {
    if (canSpawnInLane(state.vehicles, direction, lane, spec.length)) {
      const idPrefix = emergency ? type.slice(0, 3).toUpperCase() : type.slice(0, 1).toUpperCase();
      const id = `${idPrefix}-${state.nextVehicleSeq++}`;
      const color = type === 'car' ? CAR_PALETTE[Math.floor(rng() * CAR_PALETTE.length)] : spec.color;
      const v = createVehicle(id, type, direction, lane, -10, Math.floor(state.simTime), color);
      state.vehicles.push(v);
      state.categoryTotals[type] += 1;
      return v;
    }
  }

  // Emergency guarantee: if both lanes are backed up to the spawn edge, divert the rearmost
  // non-emergency vehicle in the preferred lane so the Ambulance/emergency vehicle always enters cleanly.
  if (emergency) {
    const lane = laneOrder[0];
    const regularInLane = state.vehicles
      .filter((v) => v.direction === direction && v.lane === lane && !isEmergencyVehicle(v.type))
      .sort((a, b) => a.s - b.s); // rearmost first
    if (regularInLane.length > 0) {
      const rearmost = regularInLane[0];
      state.vehicles = state.vehicles.filter((v) => v.id !== rearmost.id);
      state.divertedCount += 1;
      const spawnS = Math.min(rearmost.s, STOP_LINE_S - 12);
      const idPrefix = type.slice(0, 3).toUpperCase();
      const id = `${idPrefix}-${state.nextVehicleSeq++}`;
      const v = createVehicle(id, type, direction, lane, spawnS, Math.floor(state.simTime), spec.color);
      v.speed = 0;
      state.vehicles.push(v);
      state.categoryTotals[type] += 1;
      return v;
    }
  }
  return null;
}

export function createIntersectionState(
  id: string,
  name: string,
  zone: string,
  corridorOrder: number,
  controlMode: ControlMode,
  seedVehicles = true,
  rng: () => number = Math.random,
  junctionType: JunctionType = 'four_way',
): IntersectionState {
  const signal = createInitialSignalState(14, junctionType);
  const state: IntersectionState = {
    id,
    name,
    zone,
    corridorOrder,
    junctionType,
    controlMode,
    simTime: 0,
    vehicles: [],
    processedCount: 0,
    cumulativeWaitTime: 0,
    completedWaitSamples: 0,
    recentCrossings: [],
    divertedCount: 0,
    signal,
    roadMetrics: {} as IntersectionState['roadMetrics'],
    decisionLog: [],
    incidents: [],
    emergencyEvents: [],
    history: [],
    spawnAccum: { N: 0, S: 0, E: 0, W: 0 },
    categoryTotals: createEmptyCategoryCounts(),
    nextVehicleSeq: 101,
    totalEmergencyPreemptions: 0,
    lastHistorySampleTime: 0,
  };

  if (seedVehicles) {
    // Seed realistic initial queued & moving traffic across active approaches with zero overlap
    const seedLayout: { dir: Direction; lane: 0 | 1; positions: number[] }[] =
      junctionType === 't_junction'
        ? [
            { dir: 'E', lane: 0, positions: [296, 224, 148] },
            { dir: 'E', lane: 1, positions: [284, 198] },
            { dir: 'W', lane: 0, positions: [294, 212] },
            { dir: 'W', lane: 1, positions: [262, 168] },
            { dir: 'S', lane: 0, positions: [296, 220] },
            { dir: 'S', lane: 1, positions: [282, 194] },
          ]
        : [
            { dir: 'N', lane: 0, positions: [298, 232, 165] },
            { dir: 'N', lane: 1, positions: [288, 210] },
            { dir: 'S', lane: 0, positions: [296, 224] },
            { dir: 'S', lane: 1, positions: [270, 185] },
            { dir: 'E', lane: 0, positions: [296, 232, 152, 84] },
            { dir: 'E', lane: 1, positions: [290, 212, 134] },
            { dir: 'W', lane: 0, positions: [294, 218] },
            { dir: 'W', lane: 1, positions: [262] },
          ];
    for (const group of seedLayout) {
      for (const pos of group.positions) {
        const type = pickRandomVehicleType(rng);
        const color =
          type === 'car'
            ? CAR_PALETTE[Math.floor(rng() * CAR_PALETTE.length)]
            : VEHICLE_SPECS[type].color;
        const v = createVehicle(
          `${type.slice(0, 1).toUpperCase()}-${state.nextVehicleSeq++}`,
          type,
          group.dir,
          group.lane,
          pos,
          0,
          color,
        );
        v.speed = signal.lights[group.dir] === 'green' ? v.maxSpeed * 0.5 : 0;
        v.stopped = signal.lights[group.dir] !== 'green' && pos > 120;
        state.vehicles.push(v);
        state.categoryTotals[type] += 1;
      }
    }
  }

  state.roadMetrics = computeRoadMetrics(state.vehicles, state.signal, state.incidents, state.recentCrossings, 0);
  return state;
}

export interface StepResult {
  newDecision: DecisionLogEntry | null;
  alertMessages: { severity: 'info' | 'warning' | 'critical'; category: 'signal' | 'emergency' | 'incident' | 'congestion'; message: string }[];
  passedEmergencies: EmergencyEvent[];
}

export function stepIntersection(
  state: IntersectionState,
  config: TrafficConfig,
  dt: number,
  rng: () => number,
  forcedCorridorDir: Direction | null = null,
  spawnAllowed = true,
): StepResult {
  const clampedDt = Math.min(0.1, Math.max(0.001, dt));
  state.simTime += clampedDt;

  const alertMessages: StepResult['alertMessages'] = [];
  const passedEmergencies: EmergencyEvent[] = [];

  const activeDirs = getActiveDirections(state.junctionType);

  // 1. Spawn new vehicles according to configured arrival rates (vehicles/min)
  // Pause spawning new regular vehicles on any road with an active un-cleared Ambulance
  if (spawnAllowed) {
    for (const dir of activeDirs) {
      if (hasActiveEmergencyOnRoad(state.vehicles, dir)) {
        continue;
      }
      const ratePerSec = Math.max(0, config.arrivalRates[dir]) / 60;
      state.spawnAccum[dir] += ratePerSec * clampedDt;
      if (state.spawnAccum[dir] >= 1) {
        state.spawnAccum[dir] -= 1;
        // Slight lane density check so we don't spawn overfull queues
        const existing = state.vehicles.filter((v) => v.direction === dir && !v.crossedIntersection).length;
        if (existing < 14) {
          const type = pickRandomVehicleType(rng);
          trySpawnVehicle(state, dir, type, rng);
        }
      }
    }
  }

  // 2. Compute current traffic analysis before signal step
  state.roadMetrics = computeRoadMetrics(
    state.vehicles,
    state.signal,
    state.incidents,
    state.recentCrossings,
    state.simTime,
  );

  // 3. Step traffic signal controller (strict single-road cycle + automatic ambulance preemption)
  const sigOut = stepSignalController(
    state.signal,
    state.roadMetrics,
    state.vehicles,
    config,
    state.controlMode,
    clampedDt,
    state.simTime,
    state.id,
    forcedCorridorDir,
    state.junctionType,
  );

  const prevOverride = state.signal.emergencyOverride;
  state.signal = sigOut.signal;
  if (!prevOverride && state.signal.emergencyOverride) {
    state.totalEmergencyPreemptions += 1;
  }

  if (sigOut.newDecision) {
    state.decisionLog.unshift(sigOut.newDecision);
    if (state.decisionLog.length > 60) {
      state.decisionLog.length = 60;
    }
  }
  if (sigOut.alertMessage) {
    alertMessages.push({
      severity: 'critical',
      category: 'emergency',
      message: sigOut.alertMessage,
    });
  }

  // 4. Advance vehicles lane-by-lane with strict anti-collision & stop-line enforcement
  const activeIncidentsByDir: Partial<Record<Direction, Incident>> = {};
  for (const inc of state.incidents) {
    if (inc.active) {
      activeIncidentsByDir[inc.direction] = inc;
    }
  }

  for (const dir of DIRECTIONS) {
    const light = state.signal.lights[dir];
    const incident = activeIncidentsByDir[dir] ?? null;

    for (const lane of [0, 1] as const) {
      const laneVehicles = state.vehicles
        .filter((v) => v.direction === dir && v.lane === lane)
        .sort((a, b) => b.s - a.s); // front-most leader first

      for (let i = 0; i < laneVehicles.length; i++) {
        const v = laneVehicles[i];
        const spec = VEHICLE_SPECS[v.type];
        const emergency = isEmergencyVehicle(v.type);
        const leader = i > 0 ? laneVehicles[i - 1] : null;

        let targetSpeed = v.maxSpeed;
        let maxAllowedS = Infinity;

        // If leader exists ahead in same lane, maintain strict safe headway gap (no overlap!)
        if (leader) {
          const leaderRearS = leader.s - leader.length;
          const desiredMaxS = leaderRearS - spec.minGap;
          if (desiredMaxS < maxAllowedS) {
            maxAllowedS = desiredMaxS;
          }
          const gap = leaderRearS - v.s;
          if (gap < spec.minGap + 4) {
            targetSpeed = 0;
          } else if (gap < spec.minGap + 56) {
            targetSpeed = Math.min(targetSpeed, leader.speed + Math.max(0, (gap - spec.minGap) * 1.4));
          }
        }

        // Stop-line enforcement when vehicle has not crossed stop line
        if (v.s <= STOP_LINE_S + 2) {
          if (light === 'red' || (light === 'yellow' && v.s < STOP_LINE_S - 24)) {
            maxAllowedS = Math.min(maxAllowedS, STOP_LINE_S);
            const distToLine = STOP_LINE_S - v.s;
            if (distToLine <= 4) {
              targetSpeed = 0;
            } else if (distToLine < 78) {
              targetSpeed = Math.min(targetSpeed, Math.sqrt(2 * spec.decel * distToLine * 0.72));
            }
          }
        }

        // Incident/blockage enforcement (full blockage stops both lanes; accident closes lane 0 & slows lane 1)
        if (incident && !v.crossedIntersection) {
          if (incident.type === 'blockage' && v.s <= INCIDENT_STOP_S + 2) {
            maxAllowedS = Math.min(maxAllowedS, INCIDENT_STOP_S);
            const distToInc = INCIDENT_STOP_S - v.s;
            if (distToInc <= 4) {
              targetSpeed = 0;
            } else if (distToInc < 65) {
              targetSpeed = Math.min(targetSpeed, Math.sqrt(2 * spec.decel * distToInc * 0.7));
            }
          } else if (incident.type === 'accident' && lane === 0 && !emergency && v.s <= INCIDENT_STOP_S + 2) {
            maxAllowedS = Math.min(maxAllowedS, INCIDENT_STOP_S);
            const distToInc = INCIDENT_STOP_S - v.s;
            if (distToInc <= 4) {
              targetSpeed = 0;
            } else if (distToInc < 65) {
              targetSpeed = Math.min(targetSpeed, Math.sqrt(2 * spec.decel * distToInc * 0.7));
            }
          } else if (incident.type === 'accident' && lane === 1 && Math.abs(v.s - INCIDENT_STOP_S) < 90) {
            targetSpeed = Math.min(targetSpeed, v.maxSpeed * 0.52);
          }
        }

        // Accelerate or decelerate smoothly
        if (v.speed < targetSpeed) {
          v.speed = Math.min(targetSpeed, v.speed + spec.accel * clampedDt);
        } else {
          v.speed = Math.max(targetSpeed, v.speed - spec.decel * clampedDt);
        }

        let nextS = v.s + v.speed * clampedDt;
        if (nextS > maxAllowedS) {
          nextS = Math.max(v.s, maxAllowedS);
          if (maxAllowedS - v.s < 0.8) {
            v.speed = 0;
          }
        }

        v.s = nextS;
        v.totalTime += clampedDt;
        v.stopped = v.speed < 8 && v.s <= STOP_LINE_S + 4;
        if (v.stopped) {
          v.waitTime += clampedDt;
        }

        if (!v.crossedIntersection && v.s > INTERSECTION_EXIT_S - 24) {
          v.crossedIntersection = true;
          state.recentCrossings.push(state.simTime);
        }

        // Update emergency event clearance once the vehicle completely clears INTERSECTION_EXIT_S
        if (emergency) {
          const ev = state.emergencyEvents.find((e) => e.vehicleId === v.id && e.status !== 'passed');
          if (ev) {
            if (v.s > INTERSECTION_EXIT_S) {
              ev.status = 'passed';
              ev.clearedAt = state.simTime;
              ev.responseTimeSec = Number((state.simTime - ev.dispatchedAt).toFixed(1));
              passedEmergencies.push(ev);
              alertMessages.push({
                severity: 'info',
                category: 'emergency',
                message: `${VEHICLE_SPECS[v.type].label} (${v.id}) cleared ${state.name} in ${ev.responseTimeSec}s. Resuming normal signal cycle.`,
              });
            } else if (v.s > STOP_LINE_S - 6 && ev.status === 'approaching') {
              ev.status = 'clearing';
            }
          }
        }
      }
    }
  }

  // 5. Remove exited vehicles and record completed stats
  const remaining: Vehicle[] = [];
  for (const v of state.vehicles) {
    if (v.s >= DESPAWN_S) {
      state.processedCount += 1;
      state.cumulativeWaitTime += v.waitTime;
      state.completedWaitSamples += 1;
    } else {
      remaining.push(v);
    }
  }
  state.vehicles = remaining;

  // Trim recentCrossings to last 65s
  state.recentCrossings = state.recentCrossings.filter((t) => state.simTime - t <= 65);

  // Recompute fresh road metrics after movement
  state.roadMetrics = computeRoadMetrics(
    state.vehicles,
    state.signal,
    state.incidents,
    state.recentCrossings,
    state.simTime,
  );

  return { newDecision: sigOut.newDecision, alertMessages, passedEmergencies };
}

export function triggerIncidentOnIntersection(
  state: IntersectionState,
  direction: Direction,
  type: IncidentType,
): Incident | null {
  const existing = state.incidents.find((i) => i.active && i.direction === direction);
  if (existing) {
    return null;
  }
  const inc: Incident = {
    id: `INC-${Math.floor(state.simTime)}-${direction}`,
    intersectionId: state.id,
    direction,
    type,
    description:
      type === 'accident'
        ? `Multi-vehicle collision reported on ${DIRECTION_LABELS[direction]} approach (inner lane obstructed).`
        : `Full road blockage on ${DIRECTION_LABELS[direction]} approach (entry suspended).`,
    startedAt: state.simTime,
    clearedAt: null,
    active: true,
    alternativeRoute: ALTERNATIVE_ROUTES[direction],
    divertedVehicles: 0,
  };
  state.incidents.unshift(inc);
  return inc;
}

export function clearIncidentOnIntersection(state: IntersectionState, incidentId: string): Incident | null {
  const inc = state.incidents.find((i) => i.id === incidentId && i.active);
  if (!inc) return null;
  inc.active = false;
  inc.clearedAt = state.simTime;
  return inc;
}

export function recordHistorySample(
  state: IntersectionState,
  fixedMetrics?: {
    avgWaitTime: number;
    processed: number;
    avgQueueMeters: number;
    congestionScore: number;
  },
): HistorySample {
  const activeDirs = getActiveDirections(state.junctionType);
  const dirs = activeDirs.map((d) => state.roadMetrics[d]);
  const totalVehicles = state.vehicles.length;
  const waitingVehicles = dirs.reduce((sum, m) => sum + m.waitingVehicles, 0);
  const avgWaitTime =
    state.completedWaitSamples > 0
      ? Number((state.cumulativeWaitTime / state.completedWaitSamples).toFixed(1))
      : Number((dirs.reduce((s, m) => s + m.avgWaitTime, 0) / dirs.length).toFixed(1));
  const avgQueueMeters = Math.round(dirs.reduce((s, m) => s + m.queueLengthMeters, 0) / dirs.length);
  const congestionScore = Math.round(dirs.reduce((s, m) => s + m.density, 0) / dirs.length);

  const sample: HistorySample = {
    simTime: Number(state.simTime.toFixed(1)),
    label: formatClock(state.simTime),
    totalVehicles,
    waitingVehicles,
    processed: state.processedCount,
    avgWaitTime,
    avgQueueMeters,
    densityByRoad: {
      N: state.roadMetrics.N.density,
      S: state.roadMetrics.S.density,
      E: state.roadMetrics.E.density,
      W: state.roadMetrics.W.density,
    },
    congestionScore,
    fixedAvgWait: fixedMetrics?.avgWaitTime,
    fixedThroughput: fixedMetrics?.processed,
    fixedQueueMeters: fixedMetrics?.avgQueueMeters,
    fixedCongestion: fixedMetrics?.congestionScore,
  };

  state.history.push(sample);
  if (state.history.length > 90) {
    state.history.shift();
  }
  state.lastHistorySampleTime = state.simTime;
  return sample;
}

// Convert longitudinal lane coordinate (direction, lane, s) to top-down world (x, y, angleRad)
export function vehicleToWorldPose(
  direction: Direction,
  lane: 0 | 1,
  s: number,
  junctionType: JunctionType = 'four_way',
): { x: number; y: number; angle: number } {
  const center = WORLD_SIZE / 2;
  const innerOffset = LANE_WIDTH / 2; // 21
  const outerOffset = LANE_WIDTH + LANE_WIDTH / 2; // 63
  const offset = lane === 0 ? innerOffset : outerOffset;

  // On a T-Junction (no North arm), vehicles approaching from South curve smoothly
  // left onto Westbound (lane 0) or right onto Eastbound (lane 1) inside the intersection.
  if (junctionType === 't_junction' && direction === 'S' && s > INTERSECTION_ENTER_S) {
    const startX = center + offset;
    const startY = WORLD_SIZE - INTERSECTION_ENTER_S; // 484
    const travel = s - INTERSECTION_ENTER_S;

    if (lane === 1) {
      // Smooth right turn onto Eastbound outer exit lane (y = center + outerOffset)
      const targetY = center + outerOffset; // 463
      const radius = Math.max(12, startY - targetY); // 21
      const arcLen = (Math.PI / 2) * radius;
      if (travel <= arcLen) {
        const theta = travel / radius; // 0 -> PI/2
        const cx = startX + radius;
        const cy = startY;
        const x = cx - Math.cos(theta) * radius;
        const y = cy - Math.sin(theta) * radius;
        return { x, y, angle: -Math.PI / 2 + theta };
      }
      return {
        x: startX + radius + (travel - arcLen),
        y: targetY,
        angle: 0,
      };
    }

    // Smooth left turn onto Westbound exit lane (y = center - innerOffset)
    const targetY = center - innerOffset; // 379
    const radius = Math.max(40, startY - targetY); // 105
    const arcLen = (Math.PI / 2) * radius;
    if (travel <= arcLen) {
      const theta = travel / radius; // 0 -> PI/2
      const cx = startX - radius;
      const cy = startY;
      const x = cx + Math.cos(theta) * radius;
      const y = cy - Math.sin(theta) * radius;
      return { x, y, angle: -Math.PI / 2 - theta };
    }
    return {
      x: startX - radius - (travel - arcLen),
      y: targetY,
      angle: Math.PI,
    };
  }

  switch (direction) {
    case 'N': // moving South (+y), right side of driver is West (-x)
      return { x: center - offset, y: s, angle: Math.PI / 2 };
    case 'S': // moving North (-y), right side of driver is East (+x)
      return { x: center + offset, y: WORLD_SIZE - s, angle: -Math.PI / 2 };
    case 'E': // moving West (-x), right side of driver is North (-y)
      return { x: WORLD_SIZE - s, y: center - offset, angle: Math.PI };
    case 'W': // moving East (+x), right side of driver is South (+y)
      return { x: s, y: center + offset, angle: 0 };
  }
}

export function getIncidentWorldPoint(direction: Direction, type: IncidentType): { x: number; y: number } {
  const center = WORLD_SIZE / 2;
  const lanePos = type === 'blockage' ? ROAD_HALF * 0.5 : LANE_WIDTH / 2;
  switch (direction) {
    case 'N':
      return { x: center - lanePos, y: INCIDENT_STOP_S + 26 };
    case 'S':
      return { x: center + lanePos, y: WORLD_SIZE - (INCIDENT_STOP_S + 26) };
    case 'E':
      return { x: WORLD_SIZE - (INCIDENT_STOP_S + 26), y: center - lanePos };
    case 'W':
      return { x: INCIDENT_STOP_S + 26, y: center + lanePos };
  }
}
