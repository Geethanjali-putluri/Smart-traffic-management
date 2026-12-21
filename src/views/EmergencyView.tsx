import { useEffect, useState } from 'react';
import { Route, ShieldAlert, Siren, Square } from 'lucide-react';
import { CorridorMap } from '../components/CorridorMap';
import { EmergencyPreemptionBanner } from '../components/EmergencyPreemptionBanner';
import type { SimulationManager, SimulationSnapshot } from '../engine/simulationManager';
import {
  DIRECTION_LABELS,
  type Direction,
  VEHICLE_SPECS,
  type VehicleType,
  formatClock,
  getActiveDirections,
} from '../engine/types';

interface EmergencyViewProps {
  manager: SimulationManager;
  snapshot: SimulationSnapshot;
}

const EM_TYPES: VehicleType[] = ['ambulance', 'fire_engine', 'police'];

export function EmergencyView({ manager, snapshot }: EmergencyViewProps) {
  const [targetIx, setTargetIx] = useState<string>(snapshot.activeIntersectionId);
  const targetIntersection =
    snapshot.intersections.find((item) => item.id === targetIx) ?? snapshot.activeIntersection;
  const activeDirs = getActiveDirections(targetIntersection.junctionType);

  const [dir, setDir] = useState<Direction>(activeDirs[0]);
  const [type, setType] = useState<VehicleType>('ambulance');
  const [corridorType, setCorridorType] = useState<VehicleType>('ambulance');

  useEffect(() => {
    if (!activeDirs.includes(dir)) {
      setDir(activeDirs[0]);
    }
  }, [activeDirs, dir]);

  const effectiveDir: Direction = activeDirs.includes(dir) ? dir : activeDirs[0];
  const preemptedNodes = snapshot.intersections.filter(
    (ix) => ix.signal.emergencyOverride && ix.signal.emergencyDirection,
  );

  const allEvents = snapshot.intersections
    .flatMap((ix) => ix.emergencyEvents)
    .sort((a, b) => b.dispatchedAt - a.dispatchedAt);

  const activeEvents = allEvents.filter((e) => e.status !== 'passed');
  const completedEvents = allEvents.filter((e) => e.responseTimeSec !== null);
  const avgResponse =
    completedEvents.length > 0
      ? (
          completedEvents.reduce((sum, e) => sum + (e.responseTimeSec ?? 0), 0) /
          completedEvents.length
        ).toFixed(1)
      : null;

  return (
    <div className="space-y-6">
      {preemptedNodes.map((ix) => (
        <EmergencyPreemptionBanner
          key={ix.id}
          direction={ix.signal.emergencyDirection!}
          intersectionName={ix.name}
          stage={ix.signal.stage}
        />
      ))}

      {/* Emergency Green Corridor Highlight */}
      <section className="space-y-4">
        <div className="rounded-xl border border-emerald-500/30 bg-[#101423] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-emerald-400">
              <Route className="h-4 w-4" />
              <h2 className="text-sm font-semibold text-slate-100">
                Emergency Green Corridor
              </h2>
            </div>
            <p className="text-xs text-slate-400 max-w-2xl">
              Coordinates all three virtual intersections along the arterial spine to pre-clear conflicting traffic and provide an uninterrupted green wave for critical emergency dispatch.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <select
              aria-label="Corridor vehicle type"
              value={corridorType}
              onChange={(e) => setCorridorType(e.target.value as VehicleType)}
              className="rounded-lg border border-[#243050] bg-[#0b0f1b] px-3 py-2 text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
            >
              {EM_TYPES.map((t) => (
                <option key={t} value={t}>
                  {VEHICLE_SPECS[t].label}
                </option>
              ))}
            </select>
            {snapshot.corridor.active ? (
              <button
                type="button"
                onClick={() => manager.cancelGreenCorridor()}
                className="flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/15 px-4 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/25 cursor-pointer whitespace-nowrap"
              >
                <Square className="h-3.5 w-3.5" />
                <span>End Green Corridor</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => manager.launchGreenCorridor(corridorType)}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer whitespace-nowrap"
              >
                <Siren className="h-3.5 w-3.5" />
                <span>Launch Green Corridor</span>
              </button>
            )}
          </div>
        </div>

        <CorridorMap
          intersections={snapshot.intersections}
          corridor={snapshot.corridor}
          activeIntersectionId={snapshot.activeIntersectionId}
          onSelectIntersection={(id) => manager.setActiveIntersection(id)}
        />
      </section>

      {/* Single Emergency Dispatch + Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-xl border border-[#1e2640] bg-[#101423] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-red-400" />
            <h3 className="text-sm font-semibold text-slate-100">Dispatch Emergency Vehicle</h3>
          </div>

          <div className="space-y-3">
            <div>
              <label htmlFor="em-ix" className="block text-[11px] text-slate-400 mb-1">
                Target Intersection
              </label>
              <select
                id="em-ix"
                value={targetIx}
                onChange={(e) => setTargetIx(e.target.value)}
                className="w-full rounded-lg border border-[#243050] bg-[#0b0f1b] px-3 py-2 text-xs text-slate-100"
              >
                {snapshot.intersections.map((ix) => (
                  <option key={ix.id} value={ix.id}>
                    {ix.id} — {ix.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="em-type" className="block text-[11px] text-slate-400 mb-1">
                  Vehicle Type
                </label>
                <select
                  id="em-type"
                  value={type}
                  onChange={(e) => setType(e.target.value as VehicleType)}
                  className="w-full rounded-lg border border-[#243050] bg-[#0b0f1b] px-3 py-2 text-xs text-slate-100"
                >
                  {EM_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {VEHICLE_SPECS[t].label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="em-dir" className="block text-[11px] text-slate-400 mb-1">
                  Approaching Road
                </label>
                <select
                  id="em-dir"
                  value={effectiveDir}
                  onChange={(e) => setDir(e.target.value as Direction)}
                  className="w-full rounded-lg border border-[#243050] bg-[#0b0f1b] px-3 py-2 text-xs text-slate-100"
                >
                  {activeDirs.map((d) => (
                    <option key={d} value={d}>
                      {DIRECTION_LABELS[d]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={() => manager.addManualVehicle(effectiveDir, type, targetIx)}
              className="w-full rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 transition-colors cursor-pointer"
            >
              {type === 'ambulance'
                ? `Spawn Ambulance (${DIRECTION_LABELS[effectiveDir]})`
                : `Dispatch ${VEHICLE_SPECS[type].label} (${DIRECTION_LABELS[effectiveDir]})`}
            </button>
          </div>

          <div className="border-t border-[#1e2640] pt-4 grid grid-cols-3 gap-3 text-center">
            <div>
              <div className="font-mono tabular-nums text-xl font-bold text-red-400">
                {activeEvents.length}
              </div>
              <div className="text-[11px] text-slate-400">Active Now</div>
            </div>
            <div>
              <div className="font-mono tabular-nums text-xl font-bold text-slate-100">
                {completedEvents.length}
              </div>
              <div className="text-[11px] text-slate-400">Cleared</div>
            </div>
            <div>
              <div className="font-mono tabular-nums text-xl font-bold text-emerald-400">
                {avgResponse ? `${avgResponse}s` : '—'}
              </div>
              <div className="text-[11px] text-slate-400">Avg Clearance</div>
            </div>
          </div>
        </div>

        {/* Emergency Dispatch Log */}
        <div className="lg:col-span-7 rounded-xl border border-[#1e2640] bg-[#101423] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#1e2640]">
            <h3 className="text-sm font-semibold text-slate-100">Emergency Dispatch Log</h3>
          </div>
          {allEvents.length === 0 ? (
            <div className="px-5 py-12 text-center text-xs text-slate-400">
              No emergency vehicles dispatched yet. Use the controls on the left or launch the Emergency Green Corridor.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#0c0f1d] text-slate-400 border-b border-[#1e2640]">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-medium">Vehicle</th>
                    <th className="px-4 py-2.5 text-left font-medium">Intersection</th>
                    <th className="px-4 py-2.5 text-left font-medium">Road</th>
                    <th className="px-4 py-2.5 text-left font-medium">Dispatched</th>
                    <th className="px-4 py-2.5 text-left font-medium">Status</th>
                    <th className="px-4 py-2.5 text-right font-medium">Clearance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1a2238]">
                  {allEvents.map((ev) => (
                    <tr key={ev.id} className="hover:bg-[#141a2e]/70">
                      <td className="px-4 py-2.5 font-medium text-slate-100">
                        {VEHICLE_SPECS[ev.vehicleType].label}
                        <span className="ml-1.5 font-mono text-[11px] text-slate-400">{ev.vehicleId}</span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-300">{ev.intersectionId}</td>
                      <td className="px-4 py-2.5 text-slate-300">{DIRECTION_LABELS[ev.direction]}</td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-slate-400">{formatClock(ev.dispatchedAt)}</td>
                      <td
                        className={`px-4 py-2.5 font-semibold capitalize ${
                          ev.status === 'passed'
                            ? 'text-emerald-400'
                            : ev.status === 'clearing'
                            ? 'text-amber-400'
                            : 'text-red-400'
                        }`}
                      >
                        {ev.status}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-200">
                        {ev.responseTimeSec !== null ? `${ev.responseTimeSec.toFixed(1)}s` : 'In transit'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
