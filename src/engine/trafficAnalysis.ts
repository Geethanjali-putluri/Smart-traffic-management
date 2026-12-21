import {
  type CongestionLevel,
  DIRECTIONS,
  type Direction,
  type Incident,
  type JunctionType,
  type RoadMetrics,
  type SignalState,
  STOP_LINE_S,
  VEHICLE_SPECS,
  type Vehicle,
  createEmptyCategoryCounts,
  getActiveDirections,
  isEmergencyVehicle,
} from './types';

export function classifyCongestion(density: number): CongestionLevel {
  if (density >= 75) return 'critical';
  if (density >= 50) return 'high';
  if (density >= 25) return 'medium';
  return 'low';
}

export function getCongestionMeta(level: CongestionLevel): {
  label: string;
  color: string;
  bgClass: string;
  textClass: string;
} {
  switch (level) {
    case 'critical':
      return {
        label: 'Critical',
        color: '#ef4444',
        bgClass: 'bg-red-500/15 border-red-500/35',
        textClass: 'text-red-400',
      };
    case 'high':
      return {
        label: 'High',
        color: '#f97316',
        bgClass: 'bg-orange-500/15 border-orange-500/35',
        textClass: 'text-orange-400',
      };
    case 'medium':
      return {
        label: 'Medium',
        color: '#f59e0b',
        bgClass: 'bg-amber-500/15 border-amber-500/35',
        textClass: 'text-amber-400',
      };
    case 'low':
    default:
      return {
        label: 'Low',
        color: '#10b981',
        bgClass: 'bg-emerald-500/15 border-emerald-500/35',
        textClass: 'text-emerald-400',
      };
  }
}

export function computeRoadMetrics(
  vehicles: Vehicle[],
  signal: SignalState,
  incidents: Incident[],
  recentCrossings: number[],
  simTime: number,
): Record<Direction, RoadMetrics> {
  const activeIncidentsByDir: Partial<Record<Direction, Incident>> = {};
  for (const inc of incidents) {
    if (inc.active) {
      activeIncidentsByDir[inc.direction] = inc;
    }
  }

  // Approximate per-direction recent throughput using share of crossings in last 60s
  const windowSec = Math.max(10, Math.min(60, simTime || 10));
  const recentCount = recentCrossings.filter((t) => simTime - t <= 60).length;
  const totalRatePerMin = (recentCount / windowSec) * 60;

  const result = {} as Record<Direction, RoadMetrics>;

  for (const dir of DIRECTIONS) {
    const dirVehicles = vehicles.filter((v) => v.direction === dir && !v.crossedIntersection);
    const categories = createEmptyCategoryCounts();
    let waiting = 0;
    let moving = 0;
    let waitSum = 0;
    let maxWait = 0;
    let pcuSum = 0;
    let hasEmergency = false;
    let earliestRearS = STOP_LINE_S;

    for (const v of dirVehicles) {
      categories[v.type] += 1;
      pcuSum += VEHICLE_SPECS[v.type].pcu;
      if (isEmergencyVehicle(v.type)) {
        hasEmergency = true;
      }
      if (v.stopped) {
        waiting += 1;
        const rear = v.s - v.length;
        if (rear < earliestRearS) {
          earliestRearS = rear;
        }
      } else {
        moving += 1;
      }
      waitSum += v.waitTime;
      if (v.waitTime > maxWait) {
        maxWait = v.waitTime;
      }
    }

    // Two lanes spanning ~304px approach => ~10 PCU capacity represents critical saturation
    const rawDensity = (pcuSum / 10.5) * 100;
    const density = Math.min(100, Math.round(rawDensity));
    const queuePx = waiting > 0 ? Math.max(0, STOP_LINE_S - earliestRearS) : 0;
    const queueLengthMeters = Math.round(queuePx * 0.28); // scale world px to meters
    const avgWaitTime = dirVehicles.length > 0 ? Number((waitSum / dirVehicles.length).toFixed(1)) : 0;

    // Distribute flow proportionally to moving/green state (honest live proxy)
    const dirMovingAll = vehicles.filter((v) => v.direction === dir).length;
    const allCount = Math.max(1, vehicles.length);
    const share = signal.lights[dir] === 'green' ? 0.45 : dirMovingAll / allCount * 0.55;
    const flowRatePerMin = Number((totalRatePerMin * share).toFixed(1));

    const incident = activeIncidentsByDir[dir] ?? null;

    result[dir] = {
      direction: dir,
      totalVehicles: dirVehicles.length,
      waitingVehicles: waiting,
      movingVehicles: moving,
      categories,
      density,
      queueLengthMeters,
      avgWaitTime,
      flowRatePerMin,
      congestion: incident ? 'critical' : classifyCongestion(density),
      hasEmergency,
      blocked: Boolean(incident),
      incidentType: incident ? incident.type : null,
      signal: signal.lights[dir],
      maxWaitTime: Number(maxWait.toFixed(1)),
    };
  }

  return result;
}

export function getOverallTrafficStatus(
  metrics: Record<Direction, RoadMetrics>,
  junctionType: JunctionType = 'four_way',
): {
  congestedRoads: number;
  totalRoads: number;
  avgDensity: number;
  avgWaitTime: number;
  avgQueueMeters: number;
  statusLabel: 'Optimal' | 'Moderate' | 'Congested' | 'Critical';
  level: CongestionLevel;
} {
  const activeDirs = getActiveDirections(junctionType);
  let congested = 0;
  let densitySum = 0;
  let waitWeightedSum = 0;
  let weightTotal = 0;
  let queueSum = 0;

  for (const dir of activeDirs) {
    const m = metrics[dir];
    if (m.congestion === 'high' || m.congestion === 'critical') {
      congested += 1;
    }
    densitySum += m.density;
    waitWeightedSum += m.avgWaitTime * Math.max(1, m.totalVehicles);
    weightTotal += Math.max(1, m.totalVehicles);
    queueSum += m.queueLengthMeters;
  }

  const avgDensity = Math.round(densitySum / activeDirs.length);
  const avgWaitTime = Number((waitWeightedSum / Math.max(1, weightTotal)).toFixed(1));
  const avgQueueMeters = Math.round(queueSum / activeDirs.length);

  let statusLabel: 'Optimal' | 'Moderate' | 'Congested' | 'Critical' = 'Optimal';
  let level: CongestionLevel = 'low';
  if (avgDensity >= 72 || congested >= Math.min(3, activeDirs.length)) {
    statusLabel = 'Critical';
    level = 'critical';
  } else if (avgDensity >= 48 || congested >= 2) {
    statusLabel = 'Congested';
    level = 'high';
  } else if (avgDensity >= 24 || congested === 1) {
    statusLabel = 'Moderate';
    level = 'medium';
  }

  return {
    congestedRoads: congested,
    totalRoads: activeDirs.length,
    avgDensity,
    avgWaitTime,
    avgQueueMeters,
    statusLabel,
    level,
  };
}
