import { useEffect, useState } from 'react';
import {
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Shuffle,
  Siren,
  Tag,
} from 'lucide-react';
import { EmergencyPreemptionBanner } from '../components/EmergencyPreemptionBanner';
import { IntersectionCanvas } from '../components/IntersectionCanvas';
import type { SimulationManager, SimulationSnapshot } from '../engine/simulationManager';
import { getCongestionMeta } from '../engine/trafficAnalysis';
import {
  DIRECTION_LABELS,
  type Direction,
  PHASE_LABELS,
  VEHICLE_SPECS,
  type VehicleType,
  getActiveDirections,
} from '../engine/types';

interface SimulationViewProps {
  manager: SimulationManager;
  snapshot: SimulationSnapshot;
}

const MANUAL_VEHICLE_TYPES: VehicleType[] = [
  'car',
  'bike',
  'bus',
  'truck',
  'ambulance',
  'fire_engine',
  'police',
];

export function SimulationView({ manager, snapshot }: SimulationViewProps) {
  const ix = snapshot.activeIntersection;
  const activeDirs = getActiveDirections(ix.junctionType);
  const [selectedDir, setSelectedDir] = useState<Direction>(activeDirs[0]);
  const [selectedType, setSelectedType] = useState<VehicleType>('car');

  // Keep selectedDir strictly valid when switching between 4-Way and T-Junction
  useEffect(() => {
    if (!activeDirs.includes(selectedDir)) {
      setSelectedDir(activeDirs[0]);
    }
  }, [activeDirs, selectedDir]);

  const effectiveDir: Direction = activeDirs.includes(selectedDir) ? selectedDir : activeDirs[0];

  const handleSpeedChange = (delta: number) => {
    manager.setSimSpeed(snapshot.config.simSpeed + delta);
  };

  return (
    <div className="space-y-4">
      {ix.signal.emergencyOverride && ix.signal.emergencyDirection && (
        <EmergencyPreemptionBanner
          direction={ix.signal.emergencyDirection}
          intersectionName={ix.name}
          stage={ix.signal.stage}
        />
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Main animated canvas */}
        <div className="xl:col-span-7 space-y-4">
          <div className="rounded-xl border border-[#1e2640] bg-[#101423] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  {ix.name} ({ix.id})
                </h2>
                <p className="text-xs text-slate-400">
                  {ix.junctionType === 't_junction' ? '3-Phase T-Junction (E → W → S)' : '4-Phase Single-Road (N → E → S → W)'}
                  <span className="mx-1.5 text-slate-600">·</span>
                  Active: <span className="text-emerald-400 font-medium">{PHASE_LABELS[ix.signal.phase]}</span>
                  <span className="mx-1.5 text-slate-600">·</span>
                  <span className="capitalize">{ix.signal.stage.replace('_', ' ')}</span>
                  <span className="mx-1.5 text-slate-600">·</span>
                  <span className="font-mono tabular-nums text-slate-200">{Math.max(0, ix.signal.timer).toFixed(1)}s</span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center rounded-lg border border-[#1e2640] bg-[#0b0f1b] p-0.5">
                  <button
                    type="button"
                    onClick={() => manager.setIntersectionJunctionType(ix.id, 'four_way')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                      ix.junctionType === 'four_way'
                        ? 'bg-cyan-500/20 text-cyan-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    4-Way
                  </button>
                  <button
                    type="button"
                    onClick={() => manager.setIntersectionJunctionType(ix.id, 't_junction')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                      ix.junctionType === 't_junction'
                        ? 'bg-cyan-500/20 text-cyan-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    T-Junction
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => manager.toggleVehicleLabels()}
                  aria-pressed={snapshot.config.showVehicleLabels}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer transition-colors ${
                    snapshot.config.showVehicleLabels
                      ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                      : 'border-[#1e2640] bg-[#141a2d] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Tag className="h-3 w-3" />
                  <span>Show Vehicle Labels</span>
                </button>

                <button
                  type="button"
                  onClick={() => (snapshot.running ? manager.pause() : manager.start())}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    snapshot.running
                      ? 'border border-[#2a3659] bg-[#182036] text-slate-100 hover:bg-[#222c4a]'
                      : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
                  }`}
                >
                  {snapshot.running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  <span>{snapshot.running ? 'Pause' : 'Start / Resume'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => manager.reset(false)}
                  className="flex items-center gap-1.5 rounded-lg border border-[#1e2640] bg-[#141a2d] px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            <div className="max-w-[660px] mx-auto">
              <IntersectionCanvas manager={manager} intersectionId={ix.id} />
            </div>

            {/* Per-road vehicle count legend strip */}
            <div className={`mt-4 grid grid-cols-2 ${activeDirs.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-4'} gap-2.5`}>
              {activeDirs.map((dir) => {
                const m = ix.roadMetrics[dir];
                const meta = getCongestionMeta(m.congestion);
                const isEmDir = ix.signal.emergencyOverride && ix.signal.emergencyDirection === dir;
                const lampColor =
                  m.signal === 'green' ? 'bg-emerald-400' : m.signal === 'yellow' ? 'bg-amber-400' : 'bg-red-500';
                return (
                  <div
                    key={dir}
                    className={`rounded-lg border px-3 py-2.5 flex flex-col gap-1 ${
                      isEmDir
                        ? 'border-red-500/60 bg-red-500/10'
                        : 'border-[#1e2640] bg-[#0b0f1b]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200 whitespace-nowrap">
                        <span className={`h-2 w-2 rounded-full shrink-0 ${lampColor}`} aria-label={`${DIRECTION_LABELS[dir]} signal ${m.signal}`} />
                        <span>{DIRECTION_LABELS[dir]}</span>
                      </div>
                      <span className="font-mono tabular-nums text-sm font-bold text-slate-100">
                        {m.totalVehicles}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums whitespace-nowrap">
                      <span className={isEmDir ? 'text-red-300 font-semibold' : meta.textClass}>
                        {isEmDir ? 'AMBULANCE' : m.blocked ? 'Blocked' : `${meta.label} ${m.density}%`}
                      </span>
                      <span className="text-slate-400">{m.waitingVehicles} wait</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Interactive Simulation Controls */}
        <div className="xl:col-span-5 space-y-4">
          {/* Emergency Ambulance Priority Card */}
          <div className="rounded-xl border border-red-500/35 bg-[#101423] p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Siren className="h-4 w-4 text-red-400" />
                <h3 className="text-sm font-semibold text-slate-100">Automatic Ambulance Priority</h3>
              </div>
              <span className="text-[11px] font-medium text-red-300">Highest Priority</span>
            </div>
            <p className="text-xs text-slate-400">
              Select an approaching road to spawn an Ambulance. Signals cut to a 2s yellow transition and give fast GREEN exclusively to that road until cleared.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-5">
                <label htmlFor="amb-dir" className="sr-only">
                  Ambulance approaching road
                </label>
                <select
                  id="amb-dir"
                  value={effectiveDir}
                  onChange={(e) => setSelectedDir(e.target.value as Direction)}
                  className="w-full rounded-lg border border-red-500/35 bg-[#0b0f1b] px-3 py-2 text-xs text-slate-100 focus:border-red-400 focus:outline-none"
                >
                  {activeDirs.map((d) => (
                    <option key={d} value={d}>
                      {DIRECTION_LABELS[d]}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => manager.addManualVehicle(effectiveDir, 'ambulance')}
                className="sm:col-span-7 flex items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-500 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Siren className="h-3.5 w-3.5" />
                <span>Spawn Ambulance ({DIRECTION_LABELS[effectiveDir]})</span>
              </button>
            </div>
          </div>

          {/* Simulation Speed & Burst */}
          <div className="rounded-xl border border-[#1e2640] bg-[#101423] p-4 sm:p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-100">Playback & Speed</h3>
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-slate-400">Simulation Speed</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Decrease simulation speed"
                  onClick={() => handleSpeedChange(-0.5)}
                  className="rounded-lg border border-[#243050] bg-[#141a2d] p-2 text-slate-200 hover:bg-[#1d2642] cursor-pointer"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-12 text-center font-mono tabular-nums text-sm font-semibold text-cyan-400">
                  {snapshot.config.simSpeed.toFixed(1)}×
                </span>
                <button
                  type="button"
                  aria-label="Increase simulation speed"
                  onClick={() => handleSpeedChange(0.5)}
                  className="rounded-lg border border-[#243050] bg-[#141a2d] p-2 text-slate-200 hover:bg-[#1d2642] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => manager.generateRandomTrafficBurst()}
              className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-cyan-500/35 bg-cyan-500/12 px-3 py-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20 cursor-pointer"
            >
              <Shuffle className="h-3.5 w-3.5" />
              <span>Generate Random Traffic</span>
            </button>
          </div>

          {/* Manual Vehicle Spawner */}
          <div className="rounded-xl border border-[#1e2640] bg-[#101423] p-4 sm:p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-100">Add Vehicle Manually</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="manual-dir" className="block text-[11px] font-medium text-slate-400 mb-1.5">
                  Approaching Road
                </label>
                <select
                  id="manual-dir"
                  value={effectiveDir}
                  onChange={(e) => setSelectedDir(e.target.value as Direction)}
                  className="w-full rounded-lg border border-[#243050] bg-[#0b0f1b] px-3 py-2 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                >
                  {activeDirs.map((d) => (
                    <option key={d} value={d}>
                      {DIRECTION_LABELS[d]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="manual-type" className="block text-[11px] font-medium text-slate-400 mb-1.5">
                  Vehicle Type
                </label>
                <select
                  id="manual-type"
                  value={selectedType}
                  onChange={(e) => setSelectedType(e.target.value as VehicleType)}
                  className="w-full rounded-lg border border-[#243050] bg-[#0b0f1b] px-3 py-2 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                >
                  {MANUAL_VEHICLE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {VEHICLE_SPECS[t].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button
              type="button"
              onClick={() => manager.addManualVehicle(effectiveDir, selectedType)}
              className="w-full rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition-colors cursor-pointer"
            >
              Spawn {VEHICLE_SPECS[selectedType].label} ({DIRECTION_LABELS[effectiveDir]})
            </button>
          </div>

          {/* Configurable Arrival Rates */}
          <div className="rounded-xl border border-[#1e2640] bg-[#101423] p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100">Vehicle Arrival Rates</h3>
              <span className="text-[11px] text-slate-400">vehicles / min</span>
            </div>
            {activeDirs.map((dir) => (
              <div key={dir} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor={`rate-${dir}`} className="text-slate-300">
                    {DIRECTION_LABELS[dir]} Road
                  </label>
                  <span className="font-mono tabular-nums text-cyan-300">
                    {snapshot.config.arrivalRates[dir]} /min
                  </span>
                </div>
                <input
                  id={`rate-${dir}`}
                  type="range"
                  min={0}
                  max={40}
                  step={2}
                  value={snapshot.config.arrivalRates[dir]}
                  onChange={(e) =>
                    manager.updateConfig({
                      arrivalRates: {
                        ...snapshot.config.arrivalRates,
                        [dir]: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full accent-cyan-400 cursor-pointer"
                />
              </div>
            ))}
          </div>

          {/* Vehicle Legend */}
          <div className="rounded-xl border border-[#1e2640] bg-[#101423] p-4">
            <h3 className="text-xs font-semibold text-slate-300 mb-2.5">Vehicle Categories</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1.5 text-[11px] text-slate-400">
              {MANUAL_VEHICLE_TYPES.map((t) => (
                <div key={t} className="flex items-center gap-2">
                  <span
                    className="inline-block h-2.5 w-4 rounded-xs shrink-0"
                    style={{ backgroundColor: VEHICLE_SPECS[t].color }}
                  />
                  <span className="truncate">{VEHICLE_SPECS[t].label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
