import type { SimulationSnapshot } from '../engine/simulationManager';
import { getCongestionMeta } from '../engine/trafficAnalysis';
import { DIRECTION_LABELS, type Direction, getActiveDirections } from '../engine/types';

interface MonitoringViewProps {
  snapshot: SimulationSnapshot;
}

export function MonitoringView({ snapshot }: MonitoringViewProps) {
  const ix = snapshot.activeIntersection;
  const activeDirs = getActiveDirections(ix.junctionType);
  const isTJunction = ix.junctionType === 't_junction';

  const heatColor = (dir: Direction) => {
    const m = ix.roadMetrics[dir];
    if (m.blocked) return 'rgba(239, 68, 68, 0.72)';
    if (m.density >= 75) return 'rgba(239, 68, 68, 0.65)';
    if (m.density >= 50) return 'rgba(249, 115, 22, 0.58)';
    if (m.density >= 25) return 'rgba(245, 158, 11, 0.52)';
    return 'rgba(16, 185, 129, 0.48)';
  };

  return (
    <div className="space-y-6">
      {/* Live Traffic Heatmap + Legend */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-5 rounded-xl border border-[#1e2640] bg-[#101423] p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">Live Traffic Heatmap</h2>
              <p className="text-xs text-slate-400">{ix.name} ({ix.id})</p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-400">
              <span className="text-emerald-400">Low</span>
              <span className="text-amber-400">Med</span>
              <span className="text-orange-400">High</span>
              <span className="text-red-400">Crit</span>
            </div>
          </div>

          <div className="flex-1 flex items-center justify-center">
            <svg viewBox="0 0 320 320" className="w-full max-w-[320px] h-auto" role="img" aria-label="Intersection road congestion heatmap">
              <rect x="0" y="0" width="320" height="320" rx="12" fill="#0b0f1b" />
              {/* North road heat zone (4-Way only) */}
              {!isTJunction ? (
                <>
                  <rect x="118" y="14" width="84" height="104" rx="6" fill={heatColor('N')} />
                  <text x="160" y="54" textAnchor="middle" fill="#f8fafc" fontSize="11" fontWeight="700">NORTH</text>
                  <text x="160" y="72" textAnchor="middle" fill="#f8fafc" fontSize="13" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                    {ix.roadMetrics.N.density}%
                  </text>
                  <text x="160" y="90" textAnchor="middle" fill="#e2e8f0" fontSize="10" fontFamily="JetBrains Mono, monospace">
                    {ix.roadMetrics.N.waitingVehicles} wait
                  </text>
                </>
              ) : (
                <>
                  <rect x="14" y="14" width="292" height="96" rx="8" fill="#111729" stroke="#1e2945" strokeWidth="1" />
                  <text x="160" y="66" textAnchor="middle" fill="#64748b" fontSize="11" fontWeight="600">
                    T-JUNCTION · NO NORTH ARM
                  </text>
                </>
              )}

              {/* South road heat zone */}
              <rect x="118" y="202" width="84" height="104" rx="6" fill={heatColor('S')} />
              <text x="160" y="242" textAnchor="middle" fill="#f8fafc" fontSize="11" fontWeight="700">SOUTH</text>
              <text x="160" y="260" textAnchor="middle" fill="#f8fafc" fontSize="13" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                {ix.roadMetrics.S.density}%
              </text>
              <text x="160" y="278" textAnchor="middle" fill="#e2e8f0" fontSize="10" fontFamily="JetBrains Mono, monospace">
                {ix.roadMetrics.S.waitingVehicles} wait
              </text>

              {/* West road heat zone */}
              <rect x="14" y="118" width="104" height="84" rx="6" fill={heatColor('W')} />
              <text x="66" y="148" textAnchor="middle" fill="#f8fafc" fontSize="11" fontWeight="700">WEST</text>
              <text x="66" y="166" textAnchor="middle" fill="#f8fafc" fontSize="13" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                {ix.roadMetrics.W.density}%
              </text>
              <text x="66" y="182" textAnchor="middle" fill="#e2e8f0" fontSize="10" fontFamily="JetBrains Mono, monospace">
                {ix.roadMetrics.W.waitingVehicles} wait
              </text>

              {/* East road heat zone */}
              <rect x="202" y="118" width="104" height="84" rx="6" fill={heatColor('E')} />
              <text x="254" y="148" textAnchor="middle" fill="#f8fafc" fontSize="11" fontWeight="700">EAST</text>
              <text x="254" y="166" textAnchor="middle" fill="#f8fafc" fontSize="13" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                {ix.roadMetrics.E.density}%
              </text>
              <text x="254" y="182" textAnchor="middle" fill="#e2e8f0" fontSize="10" fontFamily="JetBrains Mono, monospace">
                {ix.roadMetrics.E.waitingVehicles} wait
              </text>

              {/* Central node */}
              <rect x="122" y="122" width="76" height="76" rx="10" fill="#13192b" stroke="#2c3a63" strokeWidth="1.5" />
              <text x="160" y="156" textAnchor="middle" fill="#22d3ee" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                {ix.id}
              </text>
              <text x="160" y="174" textAnchor="middle" fill="#cbd5e1" fontSize="10">
                {ix.vehicles.length} veh
              </text>
            </svg>
          </div>
        </div>

        {/* Individual Road Telemetry Cards */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {activeDirs.map((dir) => {
            const m = ix.roadMetrics[dir];
            const meta = getCongestionMeta(m.congestion);
            const emCount = m.categories.ambulance + m.categories.fire_engine + m.categories.police;
            return (
              <div key={dir} className="rounded-xl border border-[#1e2640] bg-[#101423] p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">
                      {DIRECTION_LABELS[dir]} Road
                    </h3>
                    <p className="text-[11px] text-slate-400 capitalize">
                      Signal {m.signal} · {m.blocked ? `${m.incidentType} active` : 'Open'}
                    </p>
                  </div>
                  <span className={`text-xs font-semibold ${meta.textClass}`}>
                    {meta.label}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-y-2 gap-x-3 text-xs font-mono tabular-nums">
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-400">Waiting</span>
                    <span className="text-slate-100 font-semibold">{m.waitingVehicles}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-400">Density</span>
                    <span className="text-slate-100 font-semibold">{m.density}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-400">Queue</span>
                    <span className="text-slate-100 font-semibold">{m.queueLengthMeters}m</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-400">Avg Wait</span>
                    <span className="text-slate-100 font-semibold">{m.avgWaitTime}s</span>
                  </div>
                  <div className="flex justify-between col-span-2 pt-1 border-t border-[#1b233a]">
                    <span className="font-sans text-slate-400">Estimated Flow</span>
                    <span className="text-cyan-400 font-semibold">{m.flowRatePerMin} veh/min</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#1b233a] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 font-mono tabular-nums">
                  <span>Car: {m.categories.car}</span>
                  <span>Bike: {m.categories.bike}</span>
                  <span>Bus: {m.categories.bus}</span>
                  <span>Lorry: {m.categories.truck}</span>
                  {emCount > 0 && <span className="text-red-400 font-semibold">Emerg: {emCount}</span>}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Dense comparative table */}
      <div className="rounded-xl border border-[#1e2640] bg-[#101423] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#1e2640]">
          <h2 className="text-sm font-semibold text-slate-100">Road Analysis Matrix</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#0c0f1d] text-slate-400 border-b border-[#1e2640]">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">Road</th>
                <th className="px-4 py-2.5 text-left font-medium">Congestion</th>
                <th className="px-4 py-2.5 text-right font-medium">Total</th>
                <th className="px-4 py-2.5 text-right font-medium">Waiting</th>
                <th className="px-4 py-2.5 text-right font-medium">Density</th>
                <th className="px-4 py-2.5 text-right font-medium">Queue (m)</th>
                <th className="px-4 py-2.5 text-right font-medium">Avg Wait (s)</th>
                <th className="px-4 py-2.5 text-right font-medium">Max Wait (s)</th>
                <th className="px-4 py-2.5 text-right font-medium">Flow (/min)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1a2238]">
              {activeDirs.map((dir) => {
                const m = ix.roadMetrics[dir];
                const meta = getCongestionMeta(m.congestion);
                return (
                  <tr key={dir} className="hover:bg-[#141a2e]/70 transition-colors">
                    <td className="px-4 py-3 font-medium text-slate-100">{DIRECTION_LABELS[dir]}</td>
                    <td className={`px-4 py-3 font-semibold ${meta.textClass}`}>
                      {m.blocked ? `${meta.label} (Incident)` : meta.label}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-200">{m.totalVehicles}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-200">{m.waitingVehicles}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-200">{m.density}%</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-200">{m.queueLengthMeters}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-200">{m.avgWaitTime.toFixed(1)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-200">{m.maxWaitTime.toFixed(1)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-cyan-400">{m.flowRatePerMin.toFixed(1)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
