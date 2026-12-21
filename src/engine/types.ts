export type Direction = 'N' | 'S' | 'E' | 'W';

export const DIRECTIONS: readonly Direction[] = ['N', 'S', 'E', 'W'];

export type JunctionType = 'four_way' | 't_junction';

export const JUNCTION_TYPE_LABELS: Record<JunctionType, string> = {
  four_way: '4-Way Junction',
  t_junction: 'T-Junction',
};

export const T_JUNCTION_DIRECTIONS: readonly Direction[] = ['E', 'W', 'S'];

export function getActiveDirections(junctionType: JunctionType = 'four_way'): readonly Direction[] {
  return junctionType === 't_junction' ? T_JUNCTION_DIRECTIONS : DIRECTIONS;
}

export const FOUR_WAY_CYCLE: readonly SignalPhaseId[] = ['N_ONLY', 'E_ONLY', 'S_ONLY', 'W_ONLY'];
export const T_JUNCTION_CYCLE: readonly SignalPhaseId[] = ['E_ONLY', 'W_ONLY', 'S_ONLY'];

export function getSignalCycle(junctionType: JunctionType = 'four_way'): readonly SignalPhaseId[] {
  return junctionType === 't_junction' ? T_JUNCTION_CYCLE : FOUR_WAY_CYCLE;
}

export const DIRECTION_LABELS: Record<Direction, string> = {
  N: 'North',
  S: 'South',
  E: 'East',
  W: 'West',
};

export type VehicleType = 'car' | 'bike' | 'bus' | 'truck' | 'ambulance' | 'fire_engine' | 'police';

export const EMERGENCY_TYPES: readonly VehicleType[] = ['ambulance', 'fire_engine', 'police'];

export function isEmergencyVehicle(type: VehicleType): boolean {
  return type === 'ambulance' || type === 'fire_engine' || type === 'police';
}

export interface VehicleSpec {
  label: string;
  length: number; // world px
  width: number;  // world px
  maxSpeed: number; // world px/s
  accel: number;    // world px/s^2
  decel: number;    // world px/s^2
  minGap: number;   // world px
  pcu: number;      // passenger car unit weight for density
  color: string;
  roofColor: string;
}

export const VEHICLE_SPECS: Record<VehicleType, VehicleSpec> = {
  car: {
    label: 'Car',
    length: 36,
    width: 19,
    maxSpeed: 122,
    accel: 95,
    decel: 185,
    minGap: 14,
    pcu: 1.0,
    color: '#38bdf8',
    roofColor: '#0c4a6e',
  },
  bike: {
    label: 'Bike',
    length: 20,
    width: 10,
    maxSpeed: 142,
    accel: 130,
    decel: 210,
    minGap: 11,
    pcu: 0.45,
    color: '#a78bfa',
    roofColor: '#4c1d95',
  },
  bus: {
    label: 'Bus',
    length: 62,
    width: 24,
    maxSpeed: 84,
    accel: 55,
    decel: 140,
    minGap: 18,
    pcu: 2.2,
    color: '#f59e0b',
    roofColor: '#78350f',
  },
  truck: {
    label: 'Lorry',
    length: 54,
    width: 23,
    maxSpeed: 76,
    accel: 48,
    decel: 130,
    minGap: 18,
    pcu: 2.0,
    color: '#64748b',
    roofColor: '#1e293b',
  },
  ambulance: {
    label: 'Ambulance',
    length: 44,
    width: 21,
    maxSpeed: 158,
    accel: 140,
    decel: 210,
    minGap: 14,
    pcu: 1.2,
    color: '#f8fafc',
    roofColor: '#ef4444',
  },
  fire_engine: {
    label: 'Fire Engine',
    length: 58,
    width: 24,
    maxSpeed: 132,
    accel: 105,
    decel: 180,
    minGap: 16,
    pcu: 2.1,
    color: '#dc2626',
    roofColor: '#991b1b',
  },
  police: {
    label: 'Police Vehicle',
    length: 38,
    width: 19,
    maxSpeed: 164,
    accel: 150,
    decel: 220,
    minGap: 14,
    pcu: 1.0,
    color: '#1e3a8a',
    roofColor: '#e2e8f0',
  },
};

export const WORLD_SIZE = 800;
export const ROAD_HALF = 84;
export const LANE_WIDTH = 42;
export const STOP_LINE_S = 304;
export const INTERSECTION_ENTER_S = 316;
export const INTERSECTION_EXIT_S = 484;
export const DESPAWN_S = 850;
export const INCIDENT_STOP_S = 205;

export interface Vehicle {
  id: string;
  type: VehicleType;
  direction: Direction;
  lane: 0 | 1;
  s: number; // front bumper progress from spawn edge [0..850]
  length: number;
  width: number;
  speed: number;
  maxSpeed: number;
  waitTime: number; // cumulative seconds spent nearly stopped before stop line
  totalTime: number;
  stopped: boolean;
  crossedIntersection: boolean;
  color: string;
  spawnTick: number;
}

export type SignalLight = 'red' | 'yellow' | 'green';

export type SignalPhaseId = 'NS' | 'EW' | 'N_ONLY' | 'S_ONLY' | 'E_ONLY' | 'W_ONLY';

export type SignalStage = 'green' | 'yellow' | 'all_red';

export type ControlMode = 'adaptive' | 'fixed';

export type CongestionLevel = 'low' | 'medium' | 'high' | 'critical';

export interface SignalState {
  phase: SignalPhaseId;
  stage: SignalStage;
  timer: number;        // remaining seconds in current stage
  allocatedDuration: number; // allocated seconds for current green stage
  lights: Record<Direction, SignalLight>;
  pendingPhase: SignalPhaseId | null;
  pendingReason: string | null;
  emergencyOverride: boolean;
  emergencyDirection: Direction | null;
  emergencyVehicleId: string | null;
  preemptionFastYellow: boolean;
  cycleCount: number;
  starvationTicks: Record<Direction, number>;
  greenTimeUsed: Record<Direction, number>;
}

export interface DecisionLogEntry {
  id: string;
  timestamp: string;
  simTime: number;
  intersectionId: string;
  previousPhase: SignalPhaseId;
  newPhase: SignalPhaseId;
  allocatedGreen: number;
  reason: string;
  priorityScore: number;
  emergency: boolean;
}

export interface RoadMetrics {
  direction: Direction;
  totalVehicles: number;
  waitingVehicles: number;
  movingVehicles: number;
  categories: Record<VehicleType, number>;
  density: number;        // 0..100 normalized PCU density
  queueLengthMeters: number;
  avgWaitTime: number;    // seconds
  flowRatePerMin: number; // vehicles/min crossing recently
  congestion: CongestionLevel;
  hasEmergency: boolean;
  blocked: boolean;
  incidentType: IncidentType | null;
  signal: SignalLight;
  maxWaitTime: number;
}

export type IncidentType = 'accident' | 'blockage';

export interface Incident {
  id: string;
  intersectionId: string;
  direction: Direction;
  type: IncidentType;
  description: string;
  startedAt: number; // sim time seconds
  clearedAt: number | null;
  active: boolean;
  alternativeRoute: string;
  divertedVehicles: number;
}

export interface AlertItem {
  id: string;
  timestamp: string;
  simTime: number;
  severity: 'info' | 'warning' | 'critical';
  category: 'signal' | 'emergency' | 'incident' | 'congestion' | 'system';
  message: string;
  intersectionId?: string;
}

export interface EmergencyEvent {
  id: string;
  vehicleId: string;
  vehicleType: VehicleType;
  intersectionId: string;
  direction: Direction;
  dispatchedAt: number;
  clearedAt: number | null;
  responseTimeSec: number | null;
  status: 'approaching' | 'clearing' | 'passed';
}

export interface TrafficConfig {
  arrivalRates: Record<Direction, number>; // vehicles per minute per road
  minGreen: number;   // seconds
  maxGreen: number;   // seconds
  yellowDuration: number; // seconds
  allRedDuration: number; // seconds
  fixedGreenDuration: number; // seconds for fixed-time benchmark
  waitWeight: number; // fairness weighting factor vs demand
  simSpeed: number;   // 0.5 .. 4
  showVehicleLabels: boolean;
}

export interface HistorySample {
  simTime: number;
  label: string;
  totalVehicles: number;
  waitingVehicles: number;
  processed: number;
  avgWaitTime: number;
  avgQueueMeters: number;
  densityByRoad: Record<Direction, number>;
  congestionScore: number; // 0..100
  fixedAvgWait?: number;
  fixedThroughput?: number;
  fixedQueueMeters?: number;
  fixedCongestion?: number;
}

export interface BenchmarkSnapshot {
  adaptive: {
    processed: number;
    avgWaitTime: number;
    avgQueueMeters: number;
    congestionScore: number;
    activeVehicles: number;
  };
  fixed: {
    processed: number;
    avgWaitTime: number;
    avgQueueMeters: number;
    congestionScore: number;
    activeVehicles: number;
  };
  elapsedSec: number;
  sameSeed: boolean;
}

export interface IntersectionState {
  id: string;
  name: string;
  zone: string;
  corridorOrder: number;
  junctionType: JunctionType;
  controlMode: ControlMode;
  simTime: number;
  vehicles: Vehicle[];
  processedCount: number;
  cumulativeWaitTime: number;
  completedWaitSamples: number;
  recentCrossings: number[]; // simTime timestamps of crossings in last 60s
  divertedCount: number;
  signal: SignalState;
  roadMetrics: Record<Direction, RoadMetrics>;
  decisionLog: DecisionLogEntry[];
  incidents: Incident[];
  emergencyEvents: EmergencyEvent[];
  history: HistorySample[];
  spawnAccum: Record<Direction, number>;
  categoryTotals: Record<VehicleType, number>;
  nextVehicleSeq: number;
  totalEmergencyPreemptions: number;
  lastHistorySampleTime: number;
}

export interface GreenCorridorState {
  active: boolean;
  vehicleType: VehicleType;
  startedAt: number;
  progress: number; // 0..1 across all 3 intersections
  routeDirection: Direction;
  intersections: {
    id: string;
    name: string;
    status: 'waiting' | 'pre_clearing' | 'green_wave' | 'cleared';
    etaSec: number;
    signalState: SignalLight;
  }[];
}

export interface PredictionResult {
  hasEnoughData: boolean;
  samplesAvailable: number;
  samplesRequired: number;
  overallTrend: 'rising' | 'steady' | 'falling' | 'insufficient';
  peakPeriodEstimate: string | null;
  forecastPoints: {
    label: string;
    minutesAhead: number;
    actualDensity: number | null;
    predictedDensity: number;
    expectedCongestion: CongestionLevel;
  }[];
  byRoad: Record<
    Direction,
    {
      currentDensity: number;
      predictedDensity5m: number;
      predictedDensity10m: number;
      trend: 'rising' | 'steady' | 'falling';
      expectedCongestion: CongestionLevel;
    }
  >;
}

export const PHASE_DIRECTIONS: Record<SignalPhaseId, readonly Direction[]> = {
  NS: ['N', 'S'],
  EW: ['E', 'W'],
  N_ONLY: ['N'],
  S_ONLY: ['S'],
  E_ONLY: ['E'],
  W_ONLY: ['W'],
};

export const PHASE_LABELS: Record<SignalPhaseId, string> = {
  NS: 'North–South',
  EW: 'East–West',
  N_ONLY: 'North',
  S_ONLY: 'South',
  E_ONLY: 'East',
  W_ONLY: 'West',
};

export const ALTERNATIVE_ROUTES: Record<Direction, string> = {
  N: 'Divert via Ring Road West → Sector 4 Link Avenue',
  S: 'Divert via Civic Bypass East → Harbor Express Spur',
  E: 'Divert via Tech Corridor North → Outer Boulevard',
  W: 'Divert via Riverfront Loop South → Central Connector',
};

export const DEFAULT_CONFIG: TrafficConfig = {
  arrivalRates: {
    N: 16,
    S: 14,
    E: 18,
    W: 12,
  },
  minGreen: 8,
  maxGreen: 28,
  yellowDuration: 3.0,
  allRedDuration: 0,
  fixedGreenDuration: 12,
  waitWeight: 0.45,
  simSpeed: 1,
  showVehicleLabels: true,
};

export function createEmptyCategoryCounts(): Record<VehicleType, number> {
  return {
    car: 0,
    bike: 0,
    bus: 0,
    truck: 0,
    ambulance: 0,
    fire_engine: 0,
    police: 0,
  };
}

export function formatClock(simSeconds: number): string {
  const s = Math.max(0, Math.floor(simSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
