import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Navigation } from 'lucide-react';
import type { SimulationManager, SimulationSnapshot } from '../engine/simulationManager';
import {
  DIRECTION_LABELS,
  type Direction,
  type IncidentType,
  formatClock,
  getActiveDirections,
} from '../engine/types';

interface IncidentsViewProps {
  manager: SimulationManager;
  snapshot: SimulationSnapshot;
}

export function IncidentsView({ manager, snapshot }: IncidentsViewProps) {
  const [targetIx, setTargetIx] = useState<string>(snapshot.activeIntersectionId);
  const targetNode =
    snapshot.intersections.find((ix) => ix.id === targetIx) ?? snapshot.activeIntersection;
  const activeDirs = getActiveDirections(targetNode.junctionType);
  const [direction, setDirection] = useState<Direction>('E');
  const [incType, setIncType] = useState<IncidentType>('accident');

  useEffect(() => {
    if (!activeDirs.includes(direction)) {
      setDirection(activeDirs[0]);
    }
  }, [activeDirs, direction]);

  const effectiveDirection: Direction = activeDirs.includes(direction) ? direction : activeDirs[0];

  const allIncidents = snapshot.intersections
    .flatMap((ix) => ix.incidents)
    .sort((a, b) => b.startedAt - a.startedAt);
  const activeIncidents = allIncidents.filter((i) => i.active);
  const totalDiverted = allIncidents.reduce((s, i) => s + i.divertedVehicles, 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Simulate Incident Controls */}
        <div className="lg:col-span-5 rounded-xl border border-[#1e2640] bg-[#101423] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-orange-400" />
            <h2 className="text-sm font-semibold text-slate-100">Simulate Traffic Incident</h2>
          </div>
          <p className="text-xs text-slate-400">
            Accidents close the inner lane and slow passing traffic. Full road blockages halt approaching vehicles and suspend new normal entries, diverting demand to alternate routes.
          </p>

          <div className="space-y-3">
            <div>
              <label htmlFor="inc-ix" className="block text-[11px] text-slate-400 mb-1">
                Intersection
              </label>
              <select
                id="inc-ix"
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
                <label htmlFor="inc-dir" className="block text-[11px] text-slate-400 mb-1">
                  Affected Road
                </label>
                <select
                  id="inc-dir"
                  value={effectiveDirection}
                  onChange={(e) => setDirection(e.target.value as Direction)}
                  className="w-full rounded-lg border border-[#243050] bg-[#0b0f1b] px-3 py-2 text-xs text-slate-100"
                >
                  {activeDirs.map((d) => (
                    <option key={d} value={d}>
                      {DIRECTION_LABELS[d]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="inc-type" className="block text-[11px] text-slate-400 mb-1">
                  Incident Type
                </label>
                <select
                  id="inc-type"
                  value={incType}
                  onChange={(e) => setIncType(e.target.value as IncidentType)}
                  className="w-full rounded-lg border border-[#243050] bg-[#0b0f1b] px-3 py-2 text-xs text-slate-100"
                >
                  <option value="accident">Accident (1 lane closed)</option>
                  <option value="blockage">Full Road Blockage</option>
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={() => manager.triggerIncident(direction, incType, targetIx)}
              className="w-full rounded-lg bg-orange-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-orange-400 transition-colors cursor-pointer"
            >
              Report {incType === 'accident' ? 'Accident' : 'Road Blockage'} on {DIRECTION_LABELS[direction]}
            </button>
          </div>

          <div className="border-t border-[#1e2640] pt-4 grid grid-cols-3 gap-3 text-center">
            <div>
              <div className="font-mono tabular-nums text-xl font-bold text-orange-400">
                {activeIncidents.length}
              </div>
              <div className="text-[11px] text-slate-400">Active</div>
            </div>
            <div>
              <div className="font-mono tabular-nums text-xl font-bold text-slate-100">
                {allIncidents.length}
              </div>
              <div className="text-[11px] text-slate-400">Total Logged</div>
            </div>
            <div>
              <div className="font-mono tabular-nums text-xl font-bold text-cyan-400">
                {totalDiverted}
              </div>
              <div className="text-[11px] text-slate-400">Diverted</div>
            </div>
          </div>
        </div>

        {/* Active Incidents with Alternative Routes & Clear Button */}
        <div className="lg:col-span-7 rounded-xl border border-[#1e2640] bg-[#101423] p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-100">Active Incidents & Diversion Guidance</h2>
          {activeIncidents.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#243050] py-10 text-center text-xs text-slate-400">
              All roads across INT-01, INT-02, and INT-03 are currently clear.
            </div>
          ) : (
            <div className="space-y-3">
              {activeIncidents.map((inc) => (
                <div
                  key={inc.id}
                  className="rounded-lg border border-red-500/35 bg-red-500/8 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-red-300">
                      <span className="uppercase">{inc.type}</span>
                      <span className="text-slate-500">·</span>
                      <span>{inc.intersectionId}</span>
                      <span className="text-slate-500">·</span>
                      <span>{DIRECTION_LABELS[inc.direction]} Approach</span>
                    </div>
                    <p className="text-xs text-slate-200">{inc.description}</p>
                    <p className="flex items-center gap-1.5 text-[11px] text-cyan-300">
                      <Navigation className="h-3 w-3 shrink-0" />
                      <span>{inc.alternativeRoute}</span>
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-slate-400">
                      Started {formatClock(inc.startedAt)} · {inc.divertedVehicles} vehicle(s) diverted
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => manager.clearIncident(inc.id, inc.intersectionId)}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Clear Incident</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Incident History */}
      <div className="rounded-xl border border-[#1e2640] bg-[#101423] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#1e2640]">
          <h3 className="text-sm font-semibold text-slate-100">Incident History</h3>
        </div>
        {allIncidents.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-slate-400">
            No incidents recorded in this session yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#0c0f1d] text-slate-400 border-b border-[#1e2640]">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">ID</th>
                  <th className="px-4 py-2.5 text-left font-medium">Intersection</th>
                  <th className="px-4 py-2.5 text-left font-medium">Road</th>
                  <th className="px-4 py-2.5 text-left font-medium">Type</th>
                  <th className="px-4 py-2.5 text-left font-medium">Started</th>
                  <th className="px-4 py-2.5 text-left font-medium">Cleared</th>
                  <th className="px-4 py-2.5 text-right font-medium">Diverted</th>
                  <th className="px-4 py-2.5 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1a2238]">
                {allIncidents.map((inc) => (
                  <tr key={inc.id} className="hover:bg-[#141a2e]/70">
                    <td className="px-4 py-2.5 font-mono text-slate-300">{inc.id}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-300">{inc.intersectionId}</td>
                    <td className="px-4 py-2.5 text-slate-200">{DIRECTION_LABELS[inc.direction]}</td>
                    <td className="px-4 py-2.5 capitalize text-slate-200">{inc.type}</td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-slate-400">{formatClock(inc.startedAt)}</td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-slate-400">
                      {inc.clearedAt !== null ? formatClock(inc.clearedAt) : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-cyan-400">{inc.divertedVehicles}</td>
                    <td className={`px-4 py-2.5 font-semibold ${inc.active ? 'text-red-400' : 'text-emerald-400'}`}>
                      {inc.active ? 'Active' : 'Cleared'}
                    </td>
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
