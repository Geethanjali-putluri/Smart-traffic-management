import {
  ArrowRight,
  Siren,
  Tag,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertFeed } from '../components/AlertFeed';
import { EmergencyPreemptionBanner } from '../components/EmergencyPreemptionBanner';
import { IntersectionCanvas } from '../components/IntersectionCanvas';
import type { SimulationManager, SimulationSnapshot } from '../engine/simulationManager';
import { getCongestionMeta, getOverallTrafficStatus } from '../engine/trafficAnalysis';
import {
  DIRECTION_LABELS,
  PHASE_LABELS,
  getActiveDirections,
  isEmergencyVehicle,
} from '../engine/types';
import type { NavSectionId } from '../types/nav';

interface OverviewViewProps {
  manager: SimulationManager;
  snapshot: SimulationSnapshot;
  onNavigate: (section: NavSectionId) => void;
}

export function OverviewView({ manager, snapshot, onNavigate }: OverviewViewProps) {
  const ix = snapshot.activeIntersection;
  const activeDirs = getActiveDirections(ix.junctionType);
  const overall = getOverallTrafficStatus(ix.roadMetrics, ix.junctionType);
  const overallMeta = getCongestionMeta(overall.level);
  const dispatchDir = activeDirs[0];
  const preemptedNode = snapshot.intersections.find(
    (item) => item.signal.emergencyOverride && item.signal.emergencyDirection,
  );
  const emergencyActive = snapshot.intersections.reduce(
    (sum, item) => sum + item.vehicles.filter((v) => isEmergencyVehicle(v.type)).length,
    0,
  );
  const totalProcessedNetwork = snapshot.intersections.reduce((sum, item) => sum + item.processedCount, 0);
  const totalActiveNetwork = snapshot.intersections.reduce((sum, item) => sum + item.vehicles.length, 0);
  const activeIncidentsCount = snapshot.intersections.reduce(
    (sum, item) => sum + item.incidents.filter((inc) => inc.active).length,
    0,
  );

  const avgWaitAll =
    ix.completedWaitSamples > 0
      ? (ix.cumulativeWaitTime / ix.completedWaitSamples).toFixed(1)
      : overall.avgWaitTime.toFixed(1);

  return (
    <div className="space-y-6">
      {/* Emergency preemption banner if active */}
      {preemptedNode && preemptedNode.signal.emergencyDirection ? (
        <EmergencyPreemptionBanner
          direction={preemptedNode.signal.emergencyDirection}
          intersectionName={preemptedNode.name}
          stage={preemptedNode.signal.stage}
        />
      ) : (emergencyActive > 0 || snapshot.corridor.active) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3">
          <div className="flex items-center gap-2.5 text-sm text-red-200">
            <Siren className="h-4 w-4 text-red-400 shrink-0" />
            <span>
              {snapshot.corridor.active
                ? `Emergency Green Corridor active (${Math.round(snapshot.corridor.progress * 100)}% progress) across all 3 intersections.`
                : `${emergencyActive} emergency vehicle(s) active in network. Signal preemption engaged where approaching.`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('emergency')}
            className="text-xs font-semibold text-red-300 hover:text-white underline underline-offset-4 cursor-pointer whitespace-nowrap"
          >
            Manage Priority
          </button>
        </div>
      )}

      {/* Primary KPI Grid — single flat elevation, unboxed tabular metrics */}
      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5" aria-label="Key traffic metrics">
        <div className="rounded-xl border border-[#1e2640] bg-[#101423] p-4">
          <p className="text-xs text-slate-400">Active Vehicles</p>
          <p className="mt-1.5 font-mono tabular-nums text-2xl font-bold text-slate-100">
            {ix.vehicles.length}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Network total: <span className="font-mono tabular-nums text-slate-300">{totalActiveNetwork}</span>
          </p>
        </div>

        <div className="rounded-xl border border-[#1e2640] bg-[#101423] p-4">
          <p className="text-xs text-slate-400">Processed</p>
          <p className="mt-1.5 font-mono tabular-nums text-2xl font-bold text-cyan-400">
            {ix.processedCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Network: <span className="font-mono tabular-nums text-slate-300">{totalProcessedNetwork}</span>
          </p>
        </div>

        <div className="rounded-xl border border-[#1e2640] bg-[#101423] p-4">
          <p className="text-xs text-slate-400">Congested Roads</p>
          <p className={`mt-1.5 font-mono tabular-nums text-2xl font-bold ${overall.congestedRoads >= 2 ? 'text-orange-400' : 'text-slate-100'}`}>
            {overall.congestedRoads} / {overall.totalRoads}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Incidents active: <span className="font-mono tabular-nums text-slate-300">{activeIncidentsCount}</span>
          </p>
        </div>

        <div className="rounded-xl border border-[#1e2640] bg-[#101423] p-4">
          <p className="text-xs text-slate-400">Avg Wait Time</p>
          <p className="mt-1.5 font-mono tabular-nums text-2xl font-bold text-violet-300">
            {avgWaitAll}s
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Queue avg: <span className="font-mono tabular-nums text-slate-300">{overall.avgQueueMeters}m</span>
          </p>
        </div>

        <div className="rounded-xl border border-[#1e2640] bg-[#101423] p-4">
          <p className="text-xs text-slate-400">Active Signal</p>
          <p className="mt-1.5 text-lg font-bold text-emerald-400 leading-tight truncate">
            {PHASE_LABELS[ix.signal.phase]}
          </p>
          <p className="mt-1 text-[11px] font-mono tabular-nums text-slate-400 capitalize">
            {ix.signal.stage.replace('_', ' ')} · {Math.max(0, Math.ceil(ix.signal.timer))}s
          </p>
        </div>

        <div className="rounded-xl border border-[#1e2640] bg-[#101423] p-4">
          <p className="text-xs text-slate-400">Traffic Status</p>
          <p className={`mt-1.5 text-xl font-bold ${overallMeta.textClass}`}>
            {overall.statusLabel}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Emergencies: <span className={`font-mono tabular-nums ${emergencyActive > 0 ? 'text-red-400 font-semibold' : 'text-slate-300'}`}>{emergencyActive}</span>
          </p>
        </div>
      </section>

      {/* Main split: Live Intersection + Density & Trends */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-5 rounded-xl border border-[#1e2640] bg-[#101423] p-4 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                {ix.name} ({ix.id})
              </h2>
              <p className="text-xs text-slate-400">
                {ix.zone} · {ix.controlMode === 'adaptive' ? 'AI Adaptive Control' : 'Fixed-Time Control'}
              </p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => manager.toggleVehicleLabels()}
                aria-pressed={snapshot.config.showVehicleLabels}
                title="Toggle floating vehicle labels"
                className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  snapshot.config.showVehicleLabels
                    ? 'border-cyan-500/35 bg-cyan-500/12 text-cyan-300'
                    : 'border-[#1e2640] bg-[#141a2d] text-slate-400 hover:text-slate-200'
                }`}
              >
                <Tag className="h-3 w-3" />
                <span>Labels</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('simulation')}
                className="flex items-center gap-1 text-xs font-medium text-cyan-400 hover:text-cyan-300 cursor-pointer whitespace-nowrap"
              >
                <span>Full Controls</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div className="flex-1 flex items-center justify-center max-w-[460px] mx-auto w-full">
            <IntersectionCanvas manager={manager} intersectionId={ix.id} compact />
          </div>
        </div>

        <div className="xl:col-span-7 flex flex-col gap-5">
          {/* Live Congestion Trend Chart */}
          <div className="rounded-xl border border-[#1e2640] bg-[#101423] p-4 sm:p-5 flex-1">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">Live Traffic Density & Wait Trend</h2>
                <p className="text-xs text-slate-400">Rolling real-time telemetry sampled from simulation engine</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('analytics')}
                className="text-xs font-medium text-cyan-400 hover:text-cyan-300 cursor-pointer whitespace-nowrap"
              >
                Open Analytics
              </button>
            </div>

            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={ix.history.slice(-24)} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="densityFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="#22d3ee" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="waitFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#1d2540" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0c1020',
                      border: '1px solid #263257',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#e2e8f0',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="congestionScore"
                    name="Density %"
                    stroke="#22d3ee"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#densityFill)"
                    isAnimationActive={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="avgWaitTime"
                    name="Avg Wait (s)"
                    stroke="#8b5cf6"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#waitFill)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Live Road Density Bars */}
          <div className="rounded-xl border border-[#1e2640] bg-[#101423] p-4 sm:p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-100">Road Approach Density Indicators</h2>
              <span className="text-xs text-slate-400 font-mono tabular-nums">
                {ix.vehicles.length} total vehicles
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {activeDirs.map((dir) => {
                const m = ix.roadMetrics[dir];
                const meta = getCongestionMeta(m.congestion);
                return (
                  <div key={dir} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-200">
                        {DIRECTION_LABELS[dir]} Approach
                        {m.blocked && <span className="ml-1.5 text-red-400 font-semibold">(Blocked)</span>}
                      </span>
                      <span className={`font-mono tabular-nums font-medium ${meta.textClass}`}>
                        {m.density}% · {meta.label}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#1a223b] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${m.blocked ? 100 : Math.max(4, m.density)}%`, backgroundColor: meta.color }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono tabular-nums">
                      <span>{m.totalVehicles} veh · {m.waitingVehicles} waiting</span>
                      <span>Wait {m.avgWaitTime}s · Q {m.queueLengthMeters}m</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom row: Alerts + System Quick Operations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-xl border border-[#1e2640] bg-[#101423] p-4 sm:p-5">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-semibold text-slate-100">Recent Alerts & Events</h2>
            <span className="text-xs text-slate-400 font-mono tabular-nums">
              {snapshot.alerts.length} recorded
            </span>
          </div>
          <AlertFeed alerts={snapshot.alerts} maxItems={6} />
        </div>

        <div className="lg:col-span-5 rounded-xl border border-[#1e2640] bg-[#101423] p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Quick Control Actions</h2>
            <p className="mt-1 text-xs text-slate-400">
              Trigger live scenarios to observe how SMARTFLOW AI dynamically responds.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  manager.addManualVehicle(dispatchDir, 'ambulance');
                  onNavigate('simulation');
                }}
                className="rounded-lg border border-red-500/35 bg-red-500/12 px-3 py-2.5 text-xs font-semibold text-red-300 hover:bg-red-500/20 transition-colors cursor-pointer text-left"
              >
                Dispatch Ambulance ({DIRECTION_LABELS[dispatchDir]})
              </button>
              <button
                type="button"
                onClick={() => {
                  manager.generateRandomTrafficBurst();
                  onNavigate('simulation');
                }}
                className="rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-3 py-2.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20 transition-colors cursor-pointer text-left"
              >
                Generate Traffic Surge
              </button>
              <button
                type="button"
                onClick={() => {
                  manager.launchGreenCorridor('ambulance');
                  onNavigate('emergency');
                }}
                className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 transition-colors cursor-pointer text-left"
              >
                Start Green Corridor
              </button>
              <button
                type="button"
                onClick={() => onNavigate('assistant')}
                className="rounded-lg border border-violet-500/35 bg-violet-500/10 px-3 py-2.5 text-xs font-semibold text-violet-300 hover:bg-violet-500/20 transition-colors cursor-pointer text-left"
              >
                Ask Traffic Assistant
              </button>
            </div>
          </div>

          <div className="border-t border-[#1e2640] pt-3 flex items-center justify-between text-xs text-slate-400">
            <span>System Operational Status</span>
            <span className={snapshot.running ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
              {snapshot.running ? 'All 3 Nodes Active' : 'Simulation Paused'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
