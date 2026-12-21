import { Cpu, ShieldCheck } from 'lucide-react';
import { EmergencyPreemptionBanner } from '../components/EmergencyPreemptionBanner';
import type { SimulationManager, SimulationSnapshot } from '../engine/simulationManager';
import { DIRECTION_LABELS, PHASE_LABELS, getActiveDirections } from '../engine/types';

interface SignalControlViewProps {
  manager: SimulationManager;
  snapshot: SimulationSnapshot;
}

export function SignalControlView({ manager, snapshot }: SignalControlViewProps) {
  const ix = snapshot.activeIntersection;
  const sig = ix.signal;
  const activeDirs = getActiveDirections(ix.junctionType);
  const cycleOrderLabel =
    ix.junctionType === 't_junction'
      ? 'East → West → South'
      : 'North → East → South → West';
  const pct = sig.allocatedDuration > 0
    ? Math.max(0, Math.min(100, (sig.timer / sig.allocatedDuration) * 100))
    : 0;

  return (
    <div className="space-y-6">
      {sig.emergencyOverride && sig.emergencyDirection && (
        <EmergencyPreemptionBanner
          direction={sig.emergencyDirection}
          intersectionName={ix.name}
          stage={sig.stage}
        />
      )}
      {/* Top Signal Controller Status */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-xl border border-[#1e2640] bg-[#101423] p-5 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">Active Phase Controller</h2>
              <p className="text-xs text-slate-400">{ix.name} ({ix.id}) · Cycle #{sig.cycleCount}</p>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-[#0b0f1b] border border-[#1e2640] p-1">
              <button
                type="button"
                onClick={() => manager.setIntersectionControlMode(ix.id, 'adaptive')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors ${
                  ix.controlMode === 'adaptive'
                    ? 'bg-violet-500 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Adaptive AI
              </button>
              <button
                type="button"
                onClick={() => manager.setIntersectionControlMode(ix.id, 'fixed')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors ${
                  ix.controlMode === 'fixed'
                    ? 'bg-slate-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Fixed-Time
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-[#1e2640] bg-[#0b0f1b] p-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-[11px] text-slate-400">Active Movement</p>
              <p className="mt-1 text-xl font-bold text-slate-100">
                {PHASE_LABELS[sig.phase]}
              </p>
              <p className="mt-1 text-xs capitalize text-slate-400">
                Stage: <span className={sig.stage === 'green' ? 'text-emerald-400 font-medium' : sig.stage === 'yellow' ? 'text-amber-400 font-medium' : 'text-red-400 font-medium'}>{sig.stage.replace('_', ' ')}</span>
                {sig.emergencyOverride && <span className="ml-2 text-red-400 font-semibold">Emergency Preemption</span>}
              </p>
            </div>
            <div className="text-right">
              <p className="font-mono tabular-nums text-4xl font-bold text-cyan-400">
                {Math.max(0, Math.ceil(sig.timer))}s
              </p>
              <p className="text-[11px] font-mono tabular-nums text-slate-500">
                of {sig.allocatedDuration}s allocated
              </p>
            </div>
          </div>

          <div className="h-2 rounded-full bg-[#1a223b] overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-150"
              style={{
                width: `${pct}%`,
                backgroundColor: sig.stage === 'green' ? '#10b981' : sig.stage === 'yellow' ? '#f59e0b' : '#ef4444',
              }}
            />
          </div>

          <div className={`grid ${activeDirs.length === 3 ? 'grid-cols-3' : 'grid-cols-4'} gap-2 text-center`}>
            {activeDirs.map((dir) => {
              const light = sig.lights[dir];
              const color =
                light === 'green'
                  ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-300'
                  : light === 'yellow'
                  ? 'border-amber-500/40 bg-amber-500/12 text-amber-300'
                  : 'border-red-500/35 bg-red-500/10 text-red-300';
              return (
                <div key={dir} className={`rounded-lg border py-2 ${color}`}>
                  <div className="text-[11px] font-medium">{DIRECTION_LABELS[dir]}</div>
                  <div className="font-mono text-xs font-bold uppercase mt-0.5">{light}</div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-400 pt-1">
            <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>
              Strict single-road cycle: {cycleOrderLabel} · Yellow {snapshot.config.yellowDuration}s · Ambulance preemption 2s
            </span>
          </div>
        </div>

        {/* Configurable Timing Parameters */}
        <div className="lg:col-span-7 rounded-xl border border-[#1e2640] bg-[#101423] p-5 space-y-5">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-violet-400" />
            <h2 className="text-sm font-semibold text-slate-100">Adaptive Priority Algorithm Parameters</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <label htmlFor="min-green" className="text-slate-300">Minimum Green Time</label>
                <span className="font-mono tabular-nums text-cyan-400">{snapshot.config.minGreen}s</span>
              </div>
              <input
                id="min-green"
                type="range"
                min={5}
                max={18}
                step={1}
                value={snapshot.config.minGreen}
                onChange={(e) => manager.updateConfig({ minGreen: Number(e.target.value) })}
                className="w-full accent-cyan-400 cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <label htmlFor="max-green" className="text-slate-300">Maximum Green Time</label>
                <span className="font-mono tabular-nums text-cyan-400">{snapshot.config.maxGreen}s</span>
              </div>
              <input
                id="max-green"
                type="range"
                min={16}
                max={45}
                step={1}
                value={snapshot.config.maxGreen}
                onChange={(e) => manager.updateConfig({ maxGreen: Number(e.target.value) })}
                className="w-full accent-cyan-400 cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <label htmlFor="wait-weight" className="text-slate-300">Fairness / Wait-Time Weight</label>
                <span className="font-mono tabular-nums text-violet-300">{snapshot.config.waitWeight.toFixed(2)}</span>
              </div>
              <input
                id="wait-weight"
                type="range"
                min={0.1}
                max={1.0}
                step={0.05}
                value={snapshot.config.waitWeight}
                onChange={(e) => manager.updateConfig({ waitWeight: Number(e.target.value) })}
                className="w-full accent-violet-400 cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <label htmlFor="yellow-dur" className="text-slate-300">Safe Yellow Interval</label>
                <span className="font-mono tabular-nums text-amber-400">{snapshot.config.yellowDuration.toFixed(1)}s</span>
              </div>
              <input
                id="yellow-dur"
                type="range"
                min={1.5}
                max={5}
                step={0.5}
                value={snapshot.config.yellowDuration}
                onChange={(e) => manager.updateConfig({ yellowDuration: Number(e.target.value) })}
                className="w-full accent-amber-400 cursor-pointer"
              />
            </div>
          </div>

          <div className={`border-t border-[#1e2640] pt-4 grid grid-cols-2 ${activeDirs.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-4'} gap-3 text-xs`}>
            {activeDirs.map((dir) => (
              <div key={dir} className="rounded-lg bg-[#0b0f1b] border border-[#1a2238] px-3 py-2">
                <div className="text-slate-400">{DIRECTION_LABELS[dir]} Starvation</div>
                <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-100">
                  {Math.round(sig.starvationTicks[dir])}s
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-500">
                  Green used {Math.round(sig.greenTimeUsed[dir])}s
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Decision Log */}
      <div className="rounded-xl border border-[#1e2640] bg-[#101423] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#1e2640] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Adaptive Controller Decision Log</h2>
            <p className="text-xs text-slate-400">Explainable reasoning behind every signal phase transition</p>
          </div>
          <span className="font-mono tabular-nums text-xs text-slate-400">
            {ix.decisionLog.length} decisions
          </span>
        </div>

        {ix.decisionLog.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-slate-400">
            Initial green phase is still running. Decision entries appear automatically at the next safe phase transition.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#0c0f1d] text-slate-400 border-b border-[#1e2640] sticky top-0">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">Time</th>
                  <th className="px-4 py-2.5 text-left font-medium">Transition</th>
                  <th className="px-4 py-2.5 text-right font-medium">Green (s)</th>
                  <th className="px-4 py-2.5 text-right font-medium">Priority Score</th>
                  <th className="px-4 py-2.5 text-left font-medium">Decision Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1a2238]">
                {ix.decisionLog.map((d) => (
                  <tr key={d.id} className="hover:bg-[#141a2e]/70">
                    <td className="px-4 py-2.5 font-mono tabular-nums text-slate-400 whitespace-nowrap">{d.timestamp}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-100 whitespace-nowrap">
                      {PHASE_LABELS[d.previousPhase]} → <span className={d.emergency ? 'text-red-400' : 'text-emerald-400'}>{PHASE_LABELS[d.newPhase]}</span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-cyan-400">{d.allocatedGreen}s</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-violet-300">
                      {d.emergency ? 'EMERGENCY' : d.priorityScore.toFixed(1)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">{d.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
