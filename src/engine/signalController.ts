import {
  type ControlMode,
  DIRECTIONS,
  DIRECTION_LABELS,
  type DecisionLogEntry,
  type Direction,
  PHASE_DIRECTIONS,
  PHASE_LABELS,
  type RoadMetrics,
  type SignalLight,
  type SignalPhaseId,
  type SignalState,
  type TrafficConfig,
  type Vehicle,
  formatClock,
  isEmergencyVehicle,
} from './types';

export function buildLightsForPhase(phase: SignalPhaseId, stage: 'green' | 'yellow' | 'all_red'): Record<Direction, SignalLight> {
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

export function createInitialSignalState(initialGreen = 14): SignalState {
  return {
    phase: 'NS',
    stage: 'green',
    timer: initialGreen,
    allocatedDuration: initialGreen,
    lights: buildLightsForPhase('NS', 'green'),
    pendingPhase: null,
    pendingReason: null,
    emergencyOverride: false,
    emergencyDirection: null,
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

function directionDemandScore(
  m: RoadMetrics,
  starvationSec: number,
  config: TrafficConfig,
): number {
  if (m.blocked) {
    return -10; // avoid giving green to fully blocked approaches unless emergency
  }
  // Combine demand (waiting vehicles, density, queue) + fairness (wait time, starvation)
  const demand = m.waitingVehicles * 2.4 + m.density * 0.18 + m.queueLengthMeters * 0.12;
  const fairness = m.avgWaitTime * config.waitWeight * 1.4 + starvationSec * 0.35 + (m.maxWaitTime > 32 ? 8 : 0);
  return demand + fairness;
}

export function selectNextPhase(
  metrics: Record<Direction, RoadMetrics>,
  signal: SignalState,
  vehicles: Vehicle[],
  config: TrafficConfig,
  mode: ControlMode,
): PhaseSelectionResult {
  // Check for active emergency vehicles approaching (not yet crossed intersection)
  const approachingEmergency = vehicles
    .filter((v) => isEmergencyVehicle(v.type) && !v.crossedIntersection)
    .sort((a, b) => b.s - a.s)[0];

  if (approachingEmergency && mode === 'adaptive') {
    const dir = approachingEmergency.direction;
    const phaseMap: Record<Direction, SignalPhaseId> = {
      N: 'N_ONLY',
      S: 'S_ONLY',
      E: 'E_ONLY',
      W: 'W_ONLY',
    };
    const chosenPhase = phaseMap[dir];
    const greenTime = Math.max(config.minGreen, Math.min(config.maxGreen, 16));
    return {
      phase: chosenPhase,
      allocatedGreen: greenTime,
      reason: `Emergency preemption: ${approachingEmergency.type.replace('_', ' ')} (${approachingEmergency.id}) approaching from ${DIRECTION_LABELS[dir]}.`,
      priorityScore: 999,
      emergency: true,
    };
  }

  // Fixed-time baseline controller: strictly alternates NS -> EW with fixed duration
  if (mode === 'fixed') {
    const nextPhase: SignalPhaseId = signal.phase === 'NS' || signal.phase === 'N_ONLY' || signal.phase === 'S_ONLY' ? 'EW' : 'NS';
    return {
      phase: nextPhase,
      allocatedGreen: config.fixedGreenDuration,
      reason: `Fixed-time cycle alternating to ${PHASE_LABELS[nextPhase]} (${config.fixedGreenDuration}s constant).`,
      priorityScore: 0,
      emergency: false,
    };
  }

  // Adaptive paired phases: evaluate NS vs EW with fairness & anti-starvation
  const nsScore =
    (metrics.N.blocked && metrics.S.blocked)
      ? -100
      : Math.max(0, directionDemandScore(metrics.N, signal.starvationTicks.N, config)) +
        Math.max(0, directionDemandScore(metrics.S, signal.starvationTicks.S, config));

  const ewScore =
    (metrics.E.blocked && metrics.W.blocked)
      ? -100
      : Math.max(0, directionDemandScore(metrics.E, signal.starvationTicks.E, config)) +
        Math.max(0, directionDemandScore(metrics.W, signal.starvationTicks.W, config));

  const currentIsNS = signal.phase === 'NS' || signal.phase === 'N_ONLY' || signal.phase === 'S_ONLY';
  const nsWaiting = metrics.N.waitingVehicles + metrics.S.waitingVehicles;
  const ewWaiting = metrics.E.waitingVehicles + metrics.W.waitingVehicles;
  const nsMaxStarve = Math.max(signal.starvationTicks.N, signal.starvationTicks.S);
  const ewMaxStarve = Math.max(signal.starvationTicks.E, signal.starvationTicks.W);

  let chosen: SignalPhaseId;
  let score: number;
  let reason: string;

  // Hard anti-starvation override: if opposite direction waited > 38s with vehicles present, yield
  if (currentIsNS && ewWaiting > 0 && ewMaxStarve > 38) {
    chosen = 'EW';
    score = ewScore;
    reason = `Anti-starvation fairness: East–West waited ${Math.round(ewMaxStarve)}s (${ewWaiting} waiting).`;
  } else if (!currentIsNS && nsWaiting > 0 && nsMaxStarve > 38) {
    chosen = 'NS';
    score = nsScore;
    reason = `Anti-starvation fairness: North–South waited ${Math.round(nsMaxStarve)}s (${nsWaiting} waiting).`;
  } else if (nsScore > ewScore + 1.2) {
    chosen = 'NS';
    score = nsScore;
    reason = `Higher combined demand & wait score on North–South (${nsWaiting} waiting, avg density ${Math.round((metrics.N.density + metrics.S.density) / 2)}%).`;
  } else if (ewScore > nsScore + 1.2) {
    chosen = 'EW';
    score = ewScore;
    reason = `Higher combined demand & wait score on East–West (${ewWaiting} waiting, avg density ${Math.round((metrics.E.density + metrics.W.density) / 2)}%).`;
  } else {
    chosen = currentIsNS ? 'EW' : 'NS';
    score = chosen === 'NS' ? nsScore : ewScore;
    reason = `Balanced traffic load — alternating fairly to ${PHASE_LABELS[chosen]}.`;
  }

  // Dynamic green allocation based on actual demand on the chosen phase
  const chosenDirs = PHASE_DIRECTIONS[chosen];
  const activeWaiting = chosenDirs.reduce((acc, d) => acc + metrics[d].waitingVehicles, 0);
  const activeDensity = chosenDirs.reduce((acc, d) => acc + metrics[d].density, 0) / chosenDirs.length;
  const allocatedGreen = Math.round(
    Math.max(
      config.minGreen,
      Math.min(config.maxGreen, config.minGreen + activeWaiting * 1.45 + activeDensity * 0.14),
    ),
  );

  // If one direction in the chosen pair is completely blocked, narrow reason note
  const blockedInPair = chosenDirs.filter((d) => metrics[d].blocked);
  const finalReason =
    blockedInPair.length > 0
      ? `${reason} (${blockedInPair.map((d) => DIRECTION_LABELS[d]).join(', ')} road blocked; serving open lane.)`
      : reason;

  return {
    phase: chosen,
    allocatedGreen,
    reason: finalReason,
    priorityScore: Number(score.toFixed(1)),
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
): SignalTickOutput {
  const next: SignalState = {
    ...signal,
    lights: { ...signal.lights },
    starvationTicks: { ...signal.starvationTicks },
    greenTimeUsed: { ...signal.greenTimeUsed },
  };

  let newDecision: DecisionLogEntry | null = null;
  let alertMessage: string | null = null;

  // Update green usage and starvation trackers
  for (const d of DIRECTIONS) {
    if (next.lights[d] === 'green') {
      next.greenTimeUsed[d] += dt;
      next.starvationTicks[d] = 0;
    } else if (metrics[d].waitingVehicles > 0 && !metrics[d].blocked) {
      next.starvationTicks[d] += dt;
    } else if (metrics[d].waitingVehicles === 0) {
      next.starvationTicks[d] = Math.max(0, next.starvationTicks[d] - dt * 0.5);
    }
  }

  // Check emergency vehicle preemption (adaptive mode or green corridor override)
  const approachingEmergency =
    mode === 'adaptive'
      ? vehicles.filter((v) => isEmergencyVehicle(v.type) && !v.crossedIntersection).sort((a, b) => b.s - a.s)[0]
      : undefined;

  const targetEmergencyDir: Direction | null =
    forcedCorridorDir ?? (approachingEmergency ? approachingEmergency.direction : null);

  if (targetEmergencyDir) {
    const activeDirs = PHASE_DIRECTIONS[next.phase];
    const alreadyServingEmergency =
      next.stage === 'green' &&
      activeDirs.includes(targetEmergencyDir) &&
      (next.phase.endsWith('_ONLY') || activeDirs.length === 2);

    const targetPhase: SignalPhaseId = `${targetEmergencyDir}_ONLY` as SignalPhaseId;

    if (alreadyServingEmergency && next.lights[targetEmergencyDir] === 'green') {
      next.emergencyOverride = true;
      next.emergencyDirection = targetEmergencyDir;
      // Hold green safely until emergency passes
      if (next.timer < 3) {
        next.timer = 4;
      }
      return { signal: next, newDecision, alertMessage };
    }

    // Safely transition through yellow -> all_red -> emergency green
    if (next.stage === 'green' && next.pendingPhase !== targetPhase) {
      next.stage = 'yellow';
      next.timer = Math.min(config.yellowDuration, 2.0);
      next.pendingPhase = targetPhase;
      next.pendingReason = forcedCorridorDir
        ? `Emergency Green Corridor wave pre-clearing ${DIRECTION_LABELS[targetEmergencyDir]} approach.`
        : `Emergency preemption: clearing conflicting traffic for ${DIRECTION_LABELS[targetEmergencyDir]} approach.`;
      next.emergencyOverride = true;
      next.emergencyDirection = targetEmergencyDir;
      next.lights = buildLightsForPhase(next.phase, 'yellow');
      alertMessage = `Safely transitioning signals to clear ${DIRECTION_LABELS[targetEmergencyDir]} lane for emergency vehicle.`;
      return { signal: next, newDecision, alertMessage };
    }
  } else if (next.emergencyOverride && !forcedCorridorDir) {
    // Emergency cleared — return cleanly to normal adaptive operation
    next.emergencyOverride = false;
    next.emergencyDirection = null;
    if (next.stage === 'green' && next.timer > config.minGreen) {
      next.timer = 2.0; // smoothly conclude override soon
    }
  }

  // Zero-waste green termination in adaptive mode: if active phase has zero vehicles waiting AND zero approaching near stop line, switch after minimum green
  if (mode === 'adaptive' && next.stage === 'green' && !next.emergencyOverride) {
    const activeDirs = PHASE_DIRECTIONS[next.phase];
    const activeCount = activeDirs.reduce((acc, d) => acc + metrics[d].totalVehicles, 0);
    const otherDirs = DIRECTIONS.filter((d) => !activeDirs.includes(d));
    const otherWaiting = otherDirs.reduce((acc, d) => acc + metrics[d].waitingVehicles, 0);
    const elapsed = next.allocatedDuration - next.timer;
    if (activeCount === 0 && otherWaiting > 0 && elapsed >= Math.min(config.minGreen, 4)) {
      next.timer = 0; // avoid wasting green time on empty road
    }
  }

  next.timer -= dt;
  if (next.timer > 0) {
    return { signal: next, newDecision, alertMessage };
  }

  // Stage transition
  if (next.stage === 'green') {
    const decision = selectNextPhase(metrics, next, vehicles, config, mode);
    // If adaptive wants to extend the SAME phase (e.g. opposite road completely empty), extend without needless yellow
    const otherDirs = DIRECTIONS.filter((d) => !PHASE_DIRECTIONS[next.phase].includes(d));
    const otherWaiting = otherDirs.reduce((acc, d) => acc + metrics[d].waitingVehicles, 0);
    if (
      mode === 'adaptive' &&
      !decision.emergency &&
      decision.phase === next.phase &&
      otherWaiting === 0 &&
      next.allocatedDuration < config.maxGreen
    ) {
      const ext = Math.max(4, Math.min(8, config.minGreen));
      next.timer = ext;
      next.allocatedDuration = Math.min(config.maxGreen, next.allocatedDuration + ext);
      newDecision = {
        id: `dec-${Math.floor(simTime * 10)}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: formatClock(simTime),
        simTime,
        intersectionId,
        previousPhase: signal.phase,
        newPhase: next.phase,
        allocatedGreen: next.allocatedDuration,
        reason: `Extended ${PHASE_LABELS[next.phase]} by ${ext}s — no vehicles waiting on cross streets.`,
        priorityScore: decision.priorityScore,
        emergency: false,
      };
      return { signal: next, newDecision, alertMessage };
    }

    next.stage = 'yellow';
    next.timer = config.yellowDuration;
    next.pendingPhase = decision.phase;
    next.pendingReason = decision.reason;
    next.lights = buildLightsForPhase(next.phase, 'yellow');
    return { signal: next, newDecision, alertMessage };
  }

  if (next.stage === 'yellow') {
    next.stage = 'all_red';
    next.timer = config.allRedDuration;
    next.lights = buildLightsForPhase(next.phase, 'all_red');
    return { signal: next, newDecision, alertMessage };
  }

  // all_red -> next green phase
  const fallback = selectNextPhase(metrics, next, vehicles, config, mode);
  const chosenPhase = next.pendingPhase ?? fallback.phase;
  const chosenReason = next.pendingReason ?? fallback.reason;
  const greenAlloc =
    chosenPhase.endsWith('_ONLY') || next.emergencyOverride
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
    priorityScore: fallback.priorityScore,
    emergency: next.emergencyOverride,
  };

  return { signal: next, newDecision, alertMessage };
}
