import { CorridorMap } from '../components/CorridorMap';
import { IntersectionCanvas } from '../components/IntersectionCanvas';
import type { SimulationManager, SimulationSnapshot } from '../engine/simulationManager';
import { getCongestionMeta, getOverallTrafficStatus } from '../engine/trafficAnalysis';
import { PHASE_LABELS, isEmergencyVehicle } from '../engine/types';
import type { NavSectionId } from '../types/nav';

interface IntersectionsViewProps {
  manager: SimulationManager;
  snapshot: SimulationSnapshot;
  onNavigate: (section: NavSectionId) => void;
}

export function IntersectionsView({ manager, snapshot, onNavigate }: IntersectionsViewProps) {
  return (
    <div className="space-y-6">
      <CorridorMap
        intersections={snapshot.intersections}
        corridor={snapshot.corridor}
        activeIntersectionId={snapshot.activeIntersectionId}
        onSelectIntersection={(id) => manager.setActiveIntersection(id)}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {snapshot.intersections.map((ix) => {
          const overall = getOverallTrafficStatus(ix.roadMetrics, ix.junctionType);
          const meta = getCongestionMeta(overall.level);
          const isSelected = ix.id === snapshot.activeIntersectionId;
          const emCount = ix.vehicles.filter((v) => isEmergencyVehicle(v.type)).length;
          const incCount = ix.incidents.filter((i) => i.active).length;

          return (
            <div
              key={ix.id}
              className={`rounded-xl border bg-[#101423] p-4 flex flex-col gap-3.5 transition-colors ${
                isSelected ? 'border-cyan-500/50' : 'border-[#1e2640]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    {ix.name}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {ix.id} · {ix.junctionType === 't_junction' ? 'T-Junction' : '4-Way'} · {ix.zone}
                  </p>
                </div>
                <span className={`text-xs font-semibold ${meta.textClass}`}>
                  {overall.statusLabel}
                </span>
              </div>

              <div className="max-w-[260px] mx-auto w-full">
                <IntersectionCanvas manager={manager} intersectionId={ix.id} compact />
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums pt-1 border-t border-[#1e2640]">
                <div>
                  <span className="font-sans text-slate-400">Active: </span>
                  <span className="text-slate-100 font-semibold">{ix.vehicles.length}</span>
                </div>
                <div className="text-right">
                  <span className="font-sans text-slate-400">Processed: </span>
                  <span className="text-cyan-400 font-semibold">{ix.processedCount}</span>
                </div>
                <div>
                  <span className="font-sans text-slate-400">Avg Wait: </span>
                  <span className="text-slate-100 font-semibold">{overall.avgWaitTime}s</span>
                </div>
                <div className="text-right">
                  <span className="font-sans text-slate-400">Density: </span>
                  <span className={meta.textClass}>{overall.avgDensity}%</span>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>
                  Signal: <strong className="text-emerald-400">{PHASE_LABELS[ix.signal.phase]}</strong> ({Math.max(0, Math.ceil(ix.signal.timer))}s)
                </span>
                <span>
                  {emCount > 0 ? (
                    <span className="text-red-400 font-semibold">{emCount} emerg</span>
                  ) : incCount > 0 ? (
                    <span className="text-orange-400 font-semibold">{incCount} incident</span>
                  ) : (
                    <span className="capitalize">{ix.controlMode}</span>
                  )}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => manager.setActiveIntersection(ix.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    isSelected
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                      : 'border border-[#243050] bg-[#141a2d] text-slate-200 hover:bg-[#1b243f]'
                  }`}
                >
                  {isSelected ? 'Selected' : 'Select Node'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    manager.setActiveIntersection(ix.id);
                    onNavigate('simulation');
                  }}
                  className="rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 cursor-pointer"
                >
                  Inspect Live
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
