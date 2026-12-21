import {
  type ControlMode,
  DIRECTION_LABELS,
  type DecisionLogEntry,
  type Direction,
  INTERSECTION_EXIT_S,
  type JunctionType,
  PHASE_DIRECTIONS,
  type RoadMetrics,
  type SignalLight,
  type SignalPhaseId,
  type SignalState,
  type TrafficConfig,
  type Vehicle,
  formatClock,
  getActiveDirections,
  getSignalCycle,
  isEmergencyVehicle,
} from './types';

export const EMERGENCY_FAST_YELLOW_SEC = 2.0;

export function buildLightsForPhase(
  phase: SignalPhaseId,
  stage: 'green' | 'yellow' | 'all_red',
): Record<Direction, SignalLight> {
  const lights: Record<Direction, SignalLight> = { N: 'red', S: 'red', E: 'red', W: 'red' };
  if (stage === 'all_red') {
    return lights;
  }
  const active = PHASE_DIRECTIONS[phase];
  for (const d of active) {
    lights[d] = stage;
  }
  return lights;
}

export function createInitialSignalState(
  initialGreen = 14,
  junctionType: JunctionType = 'four_way',
): SignalState {
  const startPhase: SignalPhaseId = junctionType === 't_junction' ? 'E_ONLY' : 'N_ONLY';
  return {
    phase: startPhase,
    stage: 'green',
    timer: initialGreen,
    allocatedDuration: initialGreen,
    lights: buildLightsForPhase(startPhase, 'green'),
    pendingPhase: null,
    pendingReason: null,
    emergencyOverride: false,
    emergencyDirection: null,
    emergencyVehicleId: null,
    preemptionFastYellow: false,
    cycleCount: 1,
    starvationTicks: { N: 0, S: 0, E: 0, W: 0 },
    greenTimeUsed: { N: 0, S: 0, E: 0, W: 0 },
  };
}

export interface PhaseSelectionResult {
  phase: SignalPhaseId;
  allocatedGreen: number;
  reason: string;
  priorityScore: number;
  emergency: boolean;
}

function directionToSinglePhase(dir: Direction): SignalPhaseId {
  switch (dir) {
    case 'N':
      return 'N_ONLY';
    case 'E':
      return 'E_ONLY';
    case 'S':
      return 'S_ONLY';
    case 'W':
      return 'W_ONLY';
  }
}

export function findApproachingEmergency(
  vehicles: Vehicle[],
  activeDirs: readonly Direction[],
): Vehicle | undefined {
  const candidates = vehicles.filter(
    (v) =>
      isEmergencyVehicle(v.type) &&
      activeDirs.includes(v.direction) &&
      v.s <= INTERSECTION_EXIT_S,
  );
  if (candidates.length === 0) return undefined;

  // Prioritize ambulances first, then vehicle closest to clearing the intersection
  return candidates.sort((a, b) => {
    const aAmb = a.type === 'ambulance' ? 1 : 0;
    const bAmb = b.type === 'ambulance' ? 1 : 0;
    if (aAmb !== bAmb) return bAmb - aAmb;
    return b.s - a.s;
  })[0];
}

function getNextCyclePhase(
  currentPhase: SignalPhaseId,
  cycle: readonly SignalPhaseId[],
): SignalPhaseId {
  const idx = cycle.indexOf(currentPhase);
  if (idx === -1) return cycle[0];
  return cycle[(idx + 1) % cycle.length];
}

export function selectNextPhase(
  metrics: Record<Direction, RoadMetrics>,
  signal: SignalState,
  vehicles: Vehicle[],
  config: TrafficConfig,
  mode: ControlMode,
  junctionType: JunctionType = 'four_way',
): PhaseSelectionResult {
  const activeDirs = getActiveDirections(junctionType);
  const cycle = getSignalCycle(junctionType);

  // Highest priority: check for approaching or in-intersection emergency vehicle (prioritizing Ambulance)
  const approachingEmergency = findApproachingEmergency(vehicles, activeDirs);
  if (approachingEmergency) {
    const dir = approachingEmergency.direction;
    const chosenPhase = directionToSinglePhase(dir);
    const greenTime = Math.max(config.minGreen, Math.min(config.maxGreen, 16));
    const label =
      approachingEmergency.type === 'ambulance'
        ? 'Ambulance'
        : approachingEmergency.type.replace('_', ' ');
    return {
      phase: chosenPhase,
      allocatedGreen: greenTime,
      reason: `EMERGENCY PREEMPTION ACTIVE — Fast GREEN for ${DIRECTION_LABELS[dir]} (${label} detected).`,
      priorityScore: 999,
      emergency: true,
    };
  }

  // Strict single-road rotation:
  // 4-Way: North -> East -> South -> West
  // T-Junction: East -> West -> South
  const nextPhase = getNextCyclePhase(signal.phase, cycle);
  const nextDir = PHASE_DIRECTIONS[nextPhase][0];

  if (mode === 'fixed') {
    return {
      phase: nextPhase,
      allocatedGreen: config.fixedGreenDuration,
      reason: `Fixed-time single-road cycle switching to ${DIRECTION_LABELS[nextDir]} (${config.fixedGreenDuration}s).`,
      priorityScore: 0,
      emergency: false,
    };
  }

  // Adaptive single-road mode: keeps strict single-road rotation while scaling green duration by demand
  const m = metrics[nextDir];
  const demandScore =
    m.waitingVehicles * 2.4 +
    m.density * 0.18 +
    m.queueLengthMeters * 0.12 +
    m.avgWaitTime * config.waitWeight * 1.2 +
    signal.starvationTicks[nextDir] * 0.35;

  const allocatedGreen = Math.round(
    Math.max(
      config.minGreen,
      Math.min(config.maxGreen, config.minGreen + m.waitingVehicles * 1.35 + m.density * 0.12),
    ),
  );

  const cycleLabel = cycle.map((p) => DIRECTION_LABELS[PHASE_DIRECTIONS[p][0]]).join(' → ');
  const reason = m.blocked
    ? `Single-road rotation (${cycleLabel}): ${DIRECTION_LABELS[nextDir]} road blocked; minimal green allocated.`
    : `Single-road rotation (${cycleLabel}): ${DIRECTION_LABELS[nextDir]} (${m.waitingVehicles} waiting, ${m.density}% density) allocated ${allocatedGreen}s.`;

  return {
    phase: nextPhase,
    allocatedGreen,
    reason,
    priorityScore: Number(demandScore.toFixed(1)),
    emergency: false,
  };
}

export interface SignalTickOutput {
  signal: SignalState;
  newDecision: DecisionLogEntry | null;
  alertMessage: string | null;
}

export function stepSignalController(
  signal: SignalState,
  metrics: Record<Direction, RoadMetrics>,
  vehicles: Vehicle[],
  config: TrafficConfig,
  mode: ControlMode,
  dt: number,
  simTime: number,
  intersectionId: string,
  forcedCorridorDir: Direction | null,
  junctionType: JunctionType = 'four_way',
): SignalTickOutput {
  const next: SignalState = {
    ...signal,
    lights: { ...signal.lights },
    starvationTicks: { ...signal.starvationTicks },
    greenTimeUsed: { ...signal.greenTimeUsed },
  };

  const activeDirs = getActiveDirections(junctionType);
  let newDecision: DecisionLogEntry | null = null;
  let alertMessage: string | null = null;

  // Update green usage and starvation trackers for active roads
  for (const d of activeDirs) {
    if (next.lights[d] === 'green') {
      next.greenTimeUsed[d] += dt;
      next.starvationTicks[d] = 0;
    } else if (metrics[d].waitingVehicles > 0 && !metrics[d].blocked) {
      next.starvationTicks[d] += dt;
    } else if (metrics[d].waitingVehicles === 0) {
      next.starvationTicks[d] = Math.max(0, next.starvationTicks[d] - dt * 0.5);
    }
  }

  // HIGHEST PRIORITY: Automatic Ambulance / Emergency Preemption (active across both adaptive & fixed modes)
  const approachingEmergency = findApproachingEmergency(vehicles, activeDirs);
  const validForcedDir =
    forcedCorridorDir && activeDirs.includes(forcedCorridorDir) ? forcedCorridorDir : null;

  const targetEmergencyDir: Direction | null = approachingEmergency
    ? approachingEmergency.direction
    : validForcedDir;

  if (targetEmergencyDir) {
    const targetPhase = directionToSinglePhase(targetEmergencyDir);
    const currentIsOnlyTarget =
      next.stage === 'green' &&
      next.phase === targetPhase &&
      next.lights[targetEmergencyDir] === 'green';

    next.emergencyOverride = true;
    next.emergencyDirection = targetEmergencyDir;
    next.emergencyVehicleId = approachingEmergency?.id ?? null;

    if (currentIsOnlyTarget) {
      // Hold GREEN on the Ambulance's road until it completely clears the intersection
      next.preemptionFastYellow = false;
      next.pendingPhase = null;
      next.pendingReason = null;
      if (next.timer < 3) {
        next.timer = 4;
      }
      return { signal: next, newDecision, alertMessage };
    }

    // Detected on a RED approach: immediately cut current active GREEN phase short -> 2s YELLOW -> straight to GREEN
    if (next.stage === 'green') {
      const prevPhase = next.phase;
      next.stage = 'yellow';
      next.timer = EMERGENCY_FAST_YELLOW_SEC;
      next.pendingPhase = targetPhase;
      next.pendingReason = approachingEmergency
        ? `EMERGENCY PREEMPTION ACTIVE — Fast GREEN for ${DIRECTION_LABELS[targetEmergencyDir]} (Ambulance detected).`
        : `Emergency Green Corridor wave pre-clearing ${DIRECTION_LABELS[targetEmergencyDir]} approach.`;
      next.preemptionFastYellow = true;
      next.lights = buildLightsForPhase(prevPhase, 'yellow');
      alertMessage = `EMERGENCY PREEMPTION ACTIVE — Fast GREEN for ${DIRECTION_LABELS[targetEmergencyDir]} (${approachingEmergency ? 'Ambulance detected' : 'Green Corridor'}).`;
      return { signal: next, newDecision, alertMessage };
    }

    if (next.stage === 'yellow' && next.pendingPhase !== targetPhase) {
      next.pendingPhase = targetPhase;
      next.pendingReason = approachingEmergency
        ? `EMERGENCY PREEMPTION ACTIVE — Fast GREEN for ${DIRECTION_LABELS[targetEmergencyDir]} (Ambulance detected).`
        : `Emergency Green Corridor wave pre-clearing ${DIRECTION_LABELS[targetEmergencyDir]} approach.`;
      next.preemptionFastYellow = true;
      next.timer = Math.min(next.timer, EMERGENCY_FAST_YELLOW_SEC);
      alertMessage = `EMERGENCY PREEMPTION ACTIVE — Redirecting fast GREEN to ${DIRECTION_LABELS[targetEmergencyDir]}.`;
    }
  } else if (next.emergencyOverride) {
    // Ambulance cleared the intersection — smoothly resume normal single-road signal cycle
    next.emergencyOverride = false;
    next.emergencyDirection = null;
    next.emergencyVehicleId = null;
    next.preemptionFastYellow = false;
    if (next.stage === 'green' && next.timer > 2.0) {
      next.timer = 2.0;
    }
  }

  // Zero-waste green termination in adaptive mode (only when no emergency override is active)
  if (mode === 'adaptive' && next.stage === 'green' && !next.emergencyOverride) {
    const activePhaseDirs = PHASE_DIRECTIONS[next.phase];
    const activeCount = activePhaseDirs.reduce((acc, d) => acc + metrics[d].totalVehicles, 0);
    const otherDirs = activeDirs.filter((d) => !activePhaseDirs.includes(d));
    const otherWaiting = otherDirs.reduce((acc, d) => acc + metrics[d].waitingVehicles, 0);
    const elapsed = next.allocatedDuration - next.timer;
    if (activeCount === 0 && otherWaiting > 0 && elapsed >= Math.min(config.minGreen, 4)) {
      next.timer = 0;
    }
  }

  next.timer -= dt;
  if (next.timer > 0) {
    return { signal: next, newDecision, alertMessage };
  }

  // Stage transitions
  if (next.stage === 'green') {
    const decision = selectNextPhase(metrics, next, vehicles, config, mode, junctionType);
    next.stage = 'yellow';
    next.timer = config.yellowDuration;
    next.pendingPhase = decision.phase;
    next.pendingReason = decision.reason;
    next.preemptionFastYellow = decision.emergency;
    next.lights = buildLightsForPhase(next.phase, 'yellow');
    return { signal: next, newDecision, alertMessage };
  }

  if (next.stage === 'yellow') {
    // During emergency preemption (or when allRedDuration === 0), skip all_red and go straight to GREEN
    if (!next.preemptionFastYellow && config.allRedDuration > 0) {
      next.stage = 'all_red';
      next.timer = config.allRedDuration;
      next.lights = buildLightsForPhase(next.phase, 'all_red');
      return { signal: next, newDecision, alertMessage };
    }
  }

  // Transition directly to next single-road GREEN phase (all other roads strictly RED)
  const fallback = selectNextPhase(metrics, next, vehicles, config, mode, junctionType);
  const chosenPhase = next.pendingPhase ?? fallback.phase;
  const chosenReason = next.pendingReason ?? fallback.reason;
  const isEmergencyTransition = next.emergencyOverride || next.preemptionFastYellow;
  const greenAlloc = isEmergencyTransition
    ? Math.max(config.minGreen, 16)
    : mode === 'fixed'
    ? config.fixedGreenDuration
    : fallback.allocatedGreen;

  const prevPhase = next.phase;
  next.phase = chosenPhase;
  next.stage = 'green';
  next.timer = greenAlloc;
  next.allocatedDuration = greenAlloc;
  next.pendingPhase = null;
  next.pendingReason = null;
  next.preemptionFastYellow = false;
  next.lights = buildLightsForPhase(chosenPhase, 'green');
  next.cycleCount += 1;

  newDecision = {
    id: `dec-${Math.floor(simTime * 10)}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: formatClock(simTime),
    simTime,
    intersectionId,
    previousPhase: prevPhase,
    newPhase: chosenPhase,
    allocatedGreen: greenAlloc,
    reason: chosenReason,
    priorityScore: isEmergencyTransition ? 999 : fallback.priorityScore,
    emergency: isEmergencyTransition,
  };

  return { signal: next, newDecision, alertMessage };
}
