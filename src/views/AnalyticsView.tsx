import { Download } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { SimulationSnapshot } from '../engine/simulationManager';
import { DIRECTIONS, DIRECTION_LABELS, VEHICLE_SPECS, type VehicleType } from '../engine/types';

interface AnalyticsViewProps {
  snapshot: SimulationSnapshot;
}

const PIE_COLORS = ['#38bdf8', '#a78bfa', '#f59e0b', '#64748b', '#ef4444'];

export function AnalyticsView({ snapshot }: AnalyticsViewProps) {
  const ix = snapshot.activeIntersection;
  const bench = snapshot.benchmark;

  const avgWaitAdaptive = bench.adaptive.avgWaitTime;
  const avgWaitFixed = bench.fixed.avgWaitTime;

  const roadDensityData = DIRECTIONS.map((d) => ({
    road: DIRECTION_LABELS[d],
    density: ix.roadMetrics[d].density,
    waiting: ix.roadMetrics[d].waitingVehicles,
    greenSec: Math.round(ix.signal.greenTimeUsed[d]),
  }));

  const categoryData = [
    { name: 'Cars', value: ix.categoryTotals.car },
    { name: 'Bikes', value: ix.categoryTotals.bike },
    { name: 'Buses', value: ix.categoryTotals.bus },
    { name: 'Lorries', value: ix.categoryTotals.truck },
    {
      name: 'Emergency',
      value:
        ix.categoryTotals.ambulance +
        ix.categoryTotals.fire_engine +
        ix.categoryTotals.police,
    },
  ].filter((item) => item.value > 0);

  const comparisonData = [
    {
      metric: 'Avg Wait (s)',
      Adaptive: avgWaitAdaptive,
      Fixed: avgWaitFixed,
    },
    {
      metric: 'Throughput',
      Adaptive: bench.adaptive.processed,
      Fixed: bench.fixed.processed,
    },
    {
      metric: 'Queue Avg (m)',
      Adaptive: bench.adaptive.avgQueueMeters,
      Fixed: bench.fixed.avgQueueMeters,
    },
    {
      metric: 'Congestion %',
      Adaptive: bench.adaptive.congestionScore,
      Fixed: bench.fixed.congestionScore,
    },
  ];

  const handleExportReport = (format: 'json' | 'csv') => {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    if (format === 'json') {
      const payload = {
        exportedAt: new Date().toISOString(),
        intersection: { id: ix.id, name: ix.name, zone: ix.zone },
        summary: {
          processedCount: ix.processedCount,
          activeVehicles: ix.vehicles.length,
          emergencyPreemptions: ix.totalEmergencyPreemptions,
          divertedVehicles: ix.divertedCount,
        },
        benchmarkSameSeed: bench,
        categoryTotals: ix.categoryTotals,
        roadMetrics: ix.roadMetrics,
        history: ix.history,
        incidents: ix.incidents,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `smartflow-report-${ix.id}-${timestamp}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } else {
      const header = 'Time,TotalVehicles,Waiting,Processed,AvgWaitSec,AvgQueueMeters,CongestionPct,FixedAvgWaitSec,FixedThroughput\n';
      const rows = ix.history
        .map(
          (h) =>
            `${h.label},${h.totalVehicles},${h.waitingVehicles},${h.processed},${h.avgWaitTime},${h.avgQueueMeters},${h.congestionScore},${h.fixedAvgWait ?? ''},${h.fixedThroughput ?? ''}`,
        )
        .join('\n');
      const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `smartflow-history-${ix.id}-${timestamp}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Export controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Performance Analytics & Fixed vs Adaptive Comparison
          </h2>
          <p className="text-xs text-slate-400">
            {ix.name} ({ix.id}) · Benchmark twins run identical seeded arrivals ({bench.elapsedSec}s elapsed)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleExportReport('csv')}
            className="flex items-center gap-1.5 rounded-lg border border-[#243050] bg-[#101423] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/50 hover:text-white cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => handleExportReport('json')}
            className="flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export JSON</span>
          </button>
        </div>
      </div>

      {/* Synchronized Fixed-Time vs Adaptive AI Comparison */}
      <div className="rounded-xl border border-[#1e2640] bg-[#101423] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              A. Traditional Fixed-Time vs B. AI Adaptive Control (Live Simulation Results)
            </h3>
            <p className="text-xs text-slate-400">
              Both controllers receive the exact same arrival stream and vehicle categories — no fabricated percentages.
            </p>
          </div>
          <span className="font-mono tabular-nums text-xs text-cyan-400">
            Elapsed {bench.elapsedSec}s
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {comparisonData.map((row) => (
            <div key={row.metric} className="rounded-lg border border-[#1e2640] bg-[#0b0f1b] p-3.5">
              <div className="text-xs text-slate-400">{row.metric}</div>
              <div className="mt-2 flex items-baseline justify-between font-mono tabular-nums">
                <div>
                  <div className="text-[10px] text-violet-300">Adaptive AI</div>
                  <div className="text-lg font-bold text-slate-100">{row.Adaptive}</div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-slate-400">Fixed-Time</div>
                  <div className="text-lg font-bold text-slate-400">{row.Fixed}</div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="h-[240px] w-full pt-2">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={ix.history.slice(-30)} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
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
              <Line
                type="monotone"
                dataKey="avgWaitTime"
                name="Live Adaptive Avg Wait (s)"
                stroke="#22d3ee"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="fixedAvgWait"
                name="Fixed-Time Avg Wait (s)"
                stroke="#f59e0b"
                strokeWidth={2}
                strokeDasharray="4 4"
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Road Density, Category Distribution, and Signal Utilization */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 rounded-xl border border-[#1e2640] bg-[#101423] p-5">
          <h3 className="text-sm font-semibold text-slate-100 mb-3">Traffic Density by Road</h3>
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={roadDensityData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid stroke="#1d2540" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="road" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} domain={[0, 100]} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0c1020',
                    border: '1px solid #263257',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="density" name="Density %" fill="#22d3ee" radius={[6, 6, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 rounded-xl border border-[#1e2640] bg-[#101423] p-5">
          <h3 className="text-sm font-semibold text-slate-100 mb-3">Vehicle Category Distribution</h3>
          <div className="h-[220px] w-full flex items-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={categoryData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={52}
                  outerRadius={80}
                  paddingAngle={3}
                  isAnimationActive={false}
                >
                  {categoryData.map((entry, idx) => (
                    <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0c1020',
                    border: '1px solid #263257',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-[11px] text-slate-300 font-mono tabular-nums">
            {(['car', 'bike', 'bus', 'truck'] as VehicleType[]).map((t) => (
              <span key={t}>
                {VEHICLE_SPECS[t].label}: {ix.categoryTotals[t]}
              </span>
            ))}
          </div>
        </div>

        <div className="lg:col-span-4 rounded-xl border border-[#1e2640] bg-[#101423] p-5">
          <h3 className="text-sm font-semibold text-slate-100 mb-3">Signal Green Utilization (s)</h3>
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={roadDensityData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="#1d2540" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="road" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0c1020',
                    border: '1px solid #263257',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="greenSec" name="Green Time (s)" fill="#8b5cf6" radius={[6, 6, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
