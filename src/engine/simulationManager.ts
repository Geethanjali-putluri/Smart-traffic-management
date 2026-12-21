import {
  clearIncidentOnIntersection,
  createIntersectionState,
  createSeededRng,
  recordHistorySample,
  stepIntersection,
  triggerIncidentOnIntersection,
  trySpawnVehicle,
} from './simulationCore';
import { getOverallTrafficStatus } from './trafficAnalysis';
import {
  type AlertItem,
  type BenchmarkSnapshot,
  type ControlMode,
  DEFAULT_CONFIG,
  DIRECTIONS,
  DIRECTION_LABELS,
  type Direction,
  type EmergencyEvent,
  type GreenCorridorState,
  type Incident,
  type IncidentType,
  type IntersectionState,
  type JunctionType,
  type TrafficConfig,
  VEHICLE_SPECS,
  type VehicleType,
  formatClock,
  getActiveDirections,
} from './types';

const CONFIG_STORAGE_KEY = 'smartflow_ai_config_v1';

export interface SimulationSnapshot {
  running: boolean;
  activeIntersectionId: string;
  intersections: IntersectionState[];
  activeIntersection: IntersectionState;
  alerts: AlertItem[];
  corridor: GreenCorridorState;
  benchmark: BenchmarkSnapshot;
  config: TrafficConfig;
  version: number;
}

const INTERSECTION_DEFS: readonly {
  id: string;
  name: string;
  zone: string;
  order: number;
  junctionType: JunctionType;
}[] = [
  { id: 'INT-01', name: 'Amaravati Central', zone: 'Secretariat Corridor', order: 0, junctionType: 'four_way' },
  { id: 'INT-02', name: 'Benz Circle Hub', zone: 'NH-16 Interchange', order: 1, junctionType: 'four_way' },
  { id: 'INT-03', name: 'Tech Park Junction', zone: 'IT SEZ Boulevard', order: 2, junctionType: 't_junction' },
];

export function loadSavedConfig(): TrafficConfig {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_CONFIG, arrivalRates: { ...DEFAULT_CONFIG.arrivalRates } };
  }
  try {
    const raw = window.localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONFIG, arrivalRates: { ...DEFAULT_CONFIG.arrivalRates } };
    const parsed = JSON.parse(raw) as Partial<TrafficConfig>;
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      showVehicleLabels: parsed.showVehicleLabels ?? true,
      arrivalRates: {
        ...DEFAULT_CONFIG.arrivalRates,
        ...(parsed.arrivalRates ?? {}),
      },
    };
  } catch {
    return { ...DEFAULT_CONFIG, arrivalRates: { ...DEFAULT_CONFIG.arrivalRates } };
  }
}

export function saveConfig(config: TrafficConfig): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore quota errors
  }
}

export class SimulationManager {
  public running = true;
  public activeIntersectionId = 'INT-01';
  public intersections: IntersectionState[] = [];
  public fixedTwin!: IntersectionState; // Fair benchmark twin mirroring INT-01 arrival seed & rate
  public alerts: AlertItem[] = [];
  public corridor!: GreenCorridorState;
  public config: TrafficConfig;
  public version = 0;

  private rngMain = createSeededRng(202604);
  private rngTwinAdaptive = createSeededRng(991042);
  private rngTwinFixed = createSeededRng(991042);
  private rngPerIx: Record<string, () => number> = {};
  private adaptiveTwin!: IntersectionState; // Pure adaptive benchmark twin with same seed as fixedTwin (no manual chaos)
  private twinSpawnAccum: Record<Direction, number> = { N: 0, S: 0, E: 0, W: 0 };
  private twinSeedSeq = 1;
  private alertSeq = 1;
  private corridorSpawnedAtIx = new Set<string>();
  private lastSampleElapsed = 0;
  private twinHistoryAccum = 0;
  private listeners = new Set<() => void>();

  constructor(initialConfig?: TrafficConfig) {
    this.config = initialConfig ? { ...initialConfig, arrivalRates: { ...initialConfig.arrivalRates } } : loadSavedConfig();
    this.reset(true);
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    this.version += 1;
    for (const l of this.listeners) {
      l();
    }
  }

  public getActiveIntersection(): IntersectionState {
    return this.intersections.find((i) => i.id === this.activeIntersectionId) ?? this.intersections[0];
  }

  public setActiveIntersection(id: string): void {
    if (this.intersections.some((i) => i.id === id)) {
      this.activeIntersectionId = id;
      this.emit();
    }
  }

  public reset(autoStart = false): void {
    this.rngMain = createSeededRng(202604);
    this.rngTwinAdaptive = createSeededRng(991042);
    this.rngTwinFixed = createSeededRng(991042);
    this.rngPerIx = {
      'INT-01': createSeededRng(1001),
      'INT-02': createSeededRng(2002),
      'INT-03': createSeededRng(3003),
    };

    this.intersections = INTERSECTION_DEFS.map((def) =>
      createIntersectionState(
        def.id,
        def.name,
        def.zone,
        def.order,
        'adaptive',
        true,
        this.rngPerIx[def.id],
        def.junctionType,
      ),
    );

    // Identical initial traffic & seed for Adaptive vs Fixed-Time benchmark comparison
    this.adaptiveTwin = createIntersectionState('BENCH-A', 'Adaptive Benchmark', 'Twin', 0, 'adaptive', true, createSeededRng(777));
    this.fixedTwin = createIntersectionState('BENCH-F', 'Fixed Benchmark', 'Twin', 0, 'fixed', true, createSeededRng(777));

    this.twinSpawnAccum = { N: 0, S: 0, E: 0, W: 0 };
    this.twinSeedSeq = 1;
    this.lastSampleElapsed = 0;
    this.twinHistoryAccum = 0;
    this.corridorSpawnedAtIx.clear();

    this.corridor = {
      active: false,
      vehicleType: 'ambulance',
      startedAt: 0,
      progress: 0,
      routeDirection: 'W',
      intersections: INTERSECTION_DEFS.map((def, idx) => ({
        id: def.id,
        name: def.name,
        status: 'waiting',
        etaSec: idx * 9,
        signalState: this.intersections[idx].signal.lights.W,
      })),
    };

    this.alerts = [
      {
        id: `alt-${this.alertSeq++}`,
        timestamp: '00:00',
        simTime: 0,
        severity: 'info',
        category: 'system',
        message: 'Adaptive signal controllers initialized across 3 intersections (INT-01, INT-02, INT-03).',
      },
    ];

    this.running = autoStart;

    // Seed initial t=0 sample so charts show live starting point immediately
    for (const ix of this.intersections) {
      const fMetrics = this.getTwinFixedMetrics();
      recordHistorySample(ix, fMetrics);
    }

    this.emit();
  }

  public start(): void {
    if (!this.running) {
      this.running = true;
      this.pushAlert('info', 'system', 'Traffic simulation started.');
      this.emit();
    }
  }

  public pause(): void {
    if (this.running) {
      this.running = false;
      this.pushAlert('info', 'system', 'Traffic simulation paused.');
      this.emit();
    }
  }

  public toggleRunning(): void {
    if (this.running) this.pause();
    else this.start();
  }

  public setSimSpeed(speed: number): void {
    this.config.simSpeed = Math.max(0.5, Math.min(4, Number(speed.toFixed(1))));
    saveConfig(this.config);
    this.emit();
  }

  public updateConfig(patch: Partial<TrafficConfig>): void {
    this.config = {
      ...this.config,
      ...patch,
      arrivalRates: {
        ...this.config.arrivalRates,
        ...(patch.arrivalRates ?? {}),
      },
    };
    saveConfig(this.config);
    this.emit();
  }

  public setIntersectionControlMode(id: string, mode: ControlMode): void {
    const ix = this.intersections.find((i) => i.id === id);
    if (!ix) return;
    ix.controlMode = mode;
    this.pushAlert(
      'info',
      'signal',
      `${ix.name} switched to ${mode === 'adaptive' ? 'AI Adaptive' : 'Fixed-Time'} signal control.`,
      ix.id,
    );
    this.emit();
  }

  public setIntersectionJunctionType(id: string, junctionType: JunctionType): void {
    const idx = this.intersections.findIndex((i) => i.id === id);
    if (idx === -1) return;
    const prev = this.intersections[idx];
    if (prev.junctionType === junctionType) return;
    const rng = this.rngPerIx[id] ?? createSeededRng(1001 + idx * 1000);
    const replacement = createIntersectionState(
      prev.id,
      prev.name,
      prev.zone,
      prev.corridorOrder,
      prev.controlMode,
      true,
      rng,
      junctionType,
    );
    recordHistorySample(replacement, this.getTwinFixedMetrics());
    this.intersections[idx] = replacement;
    this.pushAlert(
      'info',
      'system',
      `${prev.name} layout switched to ${junctionType === 't_junction' ? 'T-Junction (3-Phase: East → West → South)' : '4-Way Junction (4-Phase: North → East → South → West)'}.`,
      prev.id,
    );
    this.emit();
  }

  public toggleVehicleLabels(): void {
    this.updateConfig({ showVehicleLabels: !this.config.showVehicleLabels });
  }

  public addManualVehicle(direction: Direction, type: VehicleType, intersectionId?: string): boolean {
    const ix = intersectionId
      ? this.intersections.find((i) => i.id === intersectionId) ?? this.getActiveIntersection()
      : this.getActiveIntersection();

    const spawned = trySpawnVehicle(ix, direction, type, this.rngMain);
    if (!spawned) {
      this.pushAlert(
        'warning',
        'system',
        `Unable to add ${VEHICLE_SPECS[type].label} on ${DIRECTION_LABELS[direction]} road (blocked or lane full).`,
        ix.id,
      );
      this.emit();
      return false;
    }

    if (type === 'ambulance' || type === 'fire_engine' || type === 'police') {
      const ev: EmergencyEvent = {
        id: `EM-${Math.floor(ix.simTime)}-${spawned.id}`,
        vehicleId: spawned.id,
        vehicleType: type,
        intersectionId: ix.id,
        direction,
        dispatchedAt: ix.simTime,
        clearedAt: null,
        responseTimeSec: null,
        status: 'approaching',
      };
      ix.emergencyEvents.unshift(ev);
      this.pushAlert(
        'critical',
        'emergency',
        `EMERGENCY: ${VEHICLE_SPECS[type].label} (${spawned.id}) approaching ${ix.name} from ${DIRECTION_LABELS[direction]}. Priority override engaged.`,
        ix.id,
      );
    } else {
      this.pushAlert(
        'info',
        'system',
        `Manual ${VEHICLE_SPECS[type].label} (${spawned.id}) added to ${DIRECTION_LABELS[direction]} road at ${ix.name}.`,
        ix.id,
      );
    }

    this.emit();
    return true;
  }

  public generateRandomTrafficBurst(): void {
    const ix = this.getActiveIntersection();
    const activeDirs = getActiveDirections(ix.junctionType);
    const types: VehicleType[] = ['car', 'car', 'bike', 'bus', 'truck'];
    let added = 0;
    const surgeDir = activeDirs[Math.floor(this.rngMain() * activeDirs.length)];
    for (let i = 0; i < 8; i++) {
      const dir = i < 4 ? surgeDir : activeDirs[Math.floor(this.rngMain() * activeDirs.length)];
      const type = types[Math.floor(this.rngMain() * types.length)];
      if (trySpawnVehicle(ix, dir, type, this.rngMain)) {
        added += 1;
      }
    }
    // Randomize arrival rates slightly to simulate shifting urban demand
    this.config.arrivalRates = {
      N: 10 + Math.floor(this.rngMain() * 20),
      S: 10 + Math.floor(this.rngMain() * 20),
      E: 10 + Math.floor(this.rngMain() * 20),
      W: 10 + Math.floor(this.rngMain() * 20),
    };
    this.pushAlert(
      'warning',
      'congestion',
      `Random traffic condition generated at ${ix.name}: +${added} vehicles spawned (surge on ${DIRECTION_LABELS[surgeDir]}).`,
      ix.id,
    );
    this.emit();
  }

  public triggerIncident(direction: Direction, type: IncidentType, intersectionId?: string): Incident | null {
    const ix = intersectionId
      ? this.intersections.find((i) => i.id === intersectionId) ?? this.getActiveIntersection()
      : this.getActiveIntersection();

    const inc = triggerIncidentOnIntersection(ix, direction, type);
    if (!inc) {
      this.pushAlert('warning', 'incident', `${DIRECTION_LABELS[direction]} approach at ${ix.name} already has an active incident.`, ix.id);
      this.emit();
      return null;
    }

    this.pushAlert(
      'critical',
      'incident',
      `${type === 'accident' ? 'ACCIDENT' : 'ROAD BLOCKAGE'} on ${DIRECTION_LABELS[direction]} road at ${ix.name}. ${inc.alternativeRoute}`,
      ix.id,
    );
    this.emit();
    return inc;
  }

  public clearIncident(incidentId: string, intersectionId?: string): void {
    const targets = intersectionId
      ? this.intersections.filter((i) => i.id === intersectionId)
      : this.intersections;

    for (const ix of targets) {
      const cleared = clearIncidentOnIntersection(ix, incidentId);
      if (cleared) {
        this.pushAlert(
          'info',
          'incident',
          `Incident cleared on ${DIRECTION_LABELS[cleared.direction]} road at ${ix.name}. Normal adaptive operation resumed.`,
          ix.id,
        );
        break;
      }
    }
    this.emit();
  }

  public launchGreenCorridor(vehicleType: VehicleType = 'ambulance'): void {
    const activeTime = this.intersections[0].simTime;
    this.corridorSpawnedAtIx.clear();
    this.corridor = {
      active: true,
      vehicleType,
      startedAt: activeTime,
      progress: 0,
      routeDirection: 'W',
      intersections: this.intersections.map((ix, idx) => ({
        id: ix.id,
        name: ix.name,
        status: idx === 0 ? 'green_wave' : 'pre_clearing',
        etaSec: idx * 8,
        signalState: ix.signal.lights.W,
      })),
    };
    this.pushAlert(
      'critical',
      'emergency',
      `EMERGENCY GREEN CORRIDOR activated: coordinating ${VEHICLE_SPECS[vehicleType].label} wave across INT-01 → INT-02 → INT-03 (Westbound–Eastbound spine).`,
    );
    // Immediately spawn the ambulance at INT-01
    this.addManualVehicle('W', vehicleType, 'INT-01');
    this.corridorSpawnedAtIx.add('INT-01');
    this.emit();
  }

  public cancelGreenCorridor(): void {
    this.corridor.active = false;
    this.corridor.progress = 0;
    this.corridor.intersections = this.corridor.intersections.map((c) => ({
      ...c,
      status: 'waiting',
      etaSec: 0,
    }));
    this.pushAlert('info', 'emergency', 'Emergency Green Corridor ended. All intersections returned to adaptive control.');
    this.emit();
  }

  private pushAlert(
    severity: AlertItem['severity'],
    category: AlertItem['category'],
    message: string,
    intersectionId?: string,
  ): void {
    const t = this.intersections[0]?.simTime ?? 0;
    this.alerts.unshift({
      id: `alt-${this.alertSeq++}`,
      timestamp: formatClock(t),
      simTime: t,
      severity,
      category,
      message,
      intersectionId,
    });
    if (this.alerts.length > 40) {
      this.alerts.length = 40;
    }
  }

  private getTwinFixedMetrics() {
    const st = getOverallTrafficStatus(this.fixedTwin.roadMetrics);
    const avgWaitTime =
      this.fixedTwin.completedWaitSamples > 0
        ? Number((this.fixedTwin.cumulativeWaitTime / this.fixedTwin.completedWaitSamples).toFixed(1))
        : st.avgWaitTime;
    return {
      processed: this.fixedTwin.processedCount,
      avgWaitTime,
      avgQueueMeters: st.avgQueueMeters,
      congestionScore: st.avgDensity,
      activeVehicles: this.fixedTwin.vehicles.length,
    };
  }

  private getTwinAdaptiveMetrics() {
    const st = getOverallTrafficStatus(this.adaptiveTwin.roadMetrics);
    const avgWaitTime =
      this.adaptiveTwin.completedWaitSamples > 0
        ? Number((this.adaptiveTwin.cumulativeWaitTime / this.adaptiveTwin.completedWaitSamples).toFixed(1))
        : st.avgWaitTime;
    return {
      processed: this.adaptiveTwin.processedCount,
      avgWaitTime,
      avgQueueMeters: st.avgQueueMeters,
      congestionScore: st.avgDensity,
      activeVehicles: this.adaptiveTwin.vehicles.length,
    };
  }

  public step(rawDt: number): void {
    if (!this.running) return;
    const dtTotal = Math.min(0.12, Math.max(0, rawDt)) * this.config.simSpeed;
    // Sub-step cleanly at max 0.05s for airtight physics at higher speeds (2x/4x)
    const steps = Math.max(1, Math.ceil(dtTotal / 0.05));
    const subDt = dtTotal / steps;

    for (let s = 0; s < steps; s++) {
      // Advance Emergency Green Corridor timeline (24s across 3 intersections)
      const forcedDirByIx: Record<string, Direction | null> = {
        'INT-01': null,
        'INT-02': null,
        'INT-03': null,
      };
      if (this.corridor.active) {
        const elapsed = this.intersections[0].simTime - this.corridor.startedAt;
        const duration = 24;
        this.corridor.progress = Math.min(1, elapsed / duration);

        // Segment 0: 0..8s INT-01; Segment 1: 8..16s INT-02; Segment 2: 16..24s INT-03
        for (let idx = 0; idx < this.intersections.length; idx++) {
          const ix = this.intersections[idx];
          const winStart = idx * 8;
          const winEnd = winStart + 8;
          const cNode = this.corridor.intersections[idx];
          if (elapsed < winStart) {
            cNode.status = 'pre_clearing';
            cNode.etaSec = Math.max(0, Math.ceil(winStart - elapsed));
            // Start pre-clearing 4s before arrival
            if (winStart - elapsed <= 4.5) {
              forcedDirByIx[ix.id] = 'W';
            }
          } else if (elapsed < winEnd) {
            cNode.status = 'green_wave';
            cNode.etaSec = 0;
            forcedDirByIx[ix.id] = 'W';
            if (!this.corridorSpawnedAtIx.has(ix.id)) {
              this.corridorSpawnedAtIx.add(ix.id);
              trySpawnVehicle(ix, 'W', this.corridor.vehicleType, this.rngMain, 0);
            }
          } else {
            cNode.status = 'cleared';
            cNode.etaSec = 0;
          }
          cNode.signalState = ix.signal.lights.W;
        }

        if (elapsed >= duration) {
          this.corridor.active = false;
          this.pushAlert(
            'info',
            'emergency',
            'Emergency Green Corridor completed all 3 intersections. Normal adaptive control restored.',
          );
        }
      }

      // Step all 3 live intersections with slight rate offsets for distinct urban traffic profiles
      const rateMults: Record<string, number> = {
        'INT-01': 1.0,
        'INT-02': 1.18,
        'INT-03': 0.85,
      };
      for (const ix of this.intersections) {
        const mult = rateMults[ix.id] ?? 1;
        const ixConfig: TrafficConfig = {
          ...this.config,
          arrivalRates: {
            N: this.config.arrivalRates.N * mult,
            S: this.config.arrivalRates.S * mult,
            E: this.config.arrivalRates.E * mult,
            W: this.config.arrivalRates.W * mult,
          },
        };
        const out = stepIntersection(ix, ixConfig, subDt, this.rngPerIx[ix.id], forcedDirByIx[ix.id], true);
        for (const msg of out.alertMessages) {
          this.pushAlert(msg.severity, msg.category, msg.message, ix.id);
        }
      }

      // Step synchronized Adaptive vs Fixed-Time benchmark twins with IDENTICAL arrival sequence!
      const typesCycle: VehicleType[] = ['car', 'car', 'bike', 'car', 'bus', 'car', 'truck', 'bike', 'car'];
      for (const dir of DIRECTIONS) {
        const ratePerSec = Math.max(0, this.config.arrivalRates[dir]) / 60;
        this.twinSpawnAccum[dir] += ratePerSec * subDt;
        if (this.twinSpawnAccum[dir] >= 1) {
          this.twinSpawnAccum[dir] -= 1;
          const vType = typesCycle[this.twinSeedSeq++ % typesCycle.length];
          trySpawnVehicle(this.adaptiveTwin, dir, vType, this.rngTwinAdaptive);
          trySpawnVehicle(this.fixedTwin, dir, vType, this.rngTwinFixed);
        }
      }
      stepIntersection(this.adaptiveTwin, this.config, subDt, this.rngTwinAdaptive, null, false);
      stepIntersection(this.fixedTwin, this.config, subDt, this.rngTwinFixed, null, false);

      this.lastSampleElapsed += subDt;
      this.twinHistoryAccum += subDt;
      if (this.lastSampleElapsed >= 3.0) {
        this.lastSampleElapsed = 0;
        const fixedM = this.getTwinFixedMetrics();
        for (const ix of this.intersections) {
          recordHistorySample(ix, fixedM);
        }
      }
    }
  }

  public getSnapshot(): SimulationSnapshot {
    return {
      running: this.running,
      activeIntersectionId: this.activeIntersectionId,
      intersections: this.intersections,
      activeIntersection: this.getActiveIntersection(),
      alerts: this.alerts,
      corridor: this.corridor,
      benchmark: {
        adaptive: this.getTwinAdaptiveMetrics(),
        fixed: this.getTwinFixedMetrics(),
        elapsedSec: Math.round(this.adaptiveTwin.simTime),
        sameSeed: true,
      },
      config: { ...this.config, arrivalRates: { ...this.config.arrivalRates } },
      version: this.version,
    };
  }
}
