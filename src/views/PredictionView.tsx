import { Clock, TrendingDown, TrendingUp, Minus } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { generateTrafficPrediction } from '../engine/predictionEngine';
import type { SimulationManager, SimulationSnapshot } from '../engine/simulationManager';
import { getCongestionMeta } from '../engine/trafficAnalysis';
import { DIRECTIONS, DIRECTION_LABELS } from '../engine/types';

interface PredictionViewProps {
  manager: SimulationManager;
  snapshot: SimulationSnapshot;
}

export function PredictionView({ manager, snapshot }: PredictionViewProps) {
  const ix = snapshot.activeIntersection;
  const pred = generateTrafficPrediction(ix.history);

  if (!pred.hasEnoughData) {
    const pct = Math.round((pred.samplesAvailable / pred.samplesRequired) * 100);
    return (
      <div className="space-y-6">
        <div className="rounded-xl border border-[#1e2640] bg-[#101423] p-8 text-center max-w-2xl mx-auto">
          <Clock className="h-8 w-8 text-cyan-400 mx-auto" />
          <h2 className="mt-3 text-base font-semibold text-slate-100">
            Insufficient Historical Data for Forecasting
          </h2>
          <p className="mt-2 text-xs text-slate-400 leading-relaxed">
            SMARTFLOW AI refuses to invent synthetic predictions. Let the live simulation run until at least{' '}
            <strong className="text-slate-200">{pred.samplesRequired} telemetry samples</strong> are recorded (sampled every 3 simulated seconds).
          </p>

          <div className="mt-5 max-w-xs mx-auto space-y-1.5">
            <div className="flex justify-between text-xs font-mono tabular-nums text-slate-300">
              <span>{pred.samplesAvailable} / {pred.samplesRequired} samples</span>
              <span>{pct}%</span>
            </div>
            <div className="h-2 rounded-full bg-[#1a223b] overflow-hidden">
              <div className="h-full bg-cyan-400 transition-all duration-300" style={{ width: `${pct}%` }} />
            </div>
          </div>

          <div className="mt-5 flex justify-center gap-3">
            {!snapshot.running && (
              <button
                type="button"
                onClick={() => manager.start()}
                className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 cursor-pointer"
              >
                Start Simulation
              </button>
            )}
            <button
              type="button"
              onClick={() => manager.setSimSpeed(3)}
              className="rounded-lg border border-[#243050] bg-[#141a2d] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-[#1b243f] cursor-pointer"
            >
              Speed Up to 3×
            </button>
          </div>
        </div>
      </div>
    );
  }

  const TrendIcon =
    pred.overallTrend === 'rising'
      ? TrendingUp
      : pred.overallTrend === 'falling'
      ? TrendingDown
      : Minus;

  const trendColor =
    pred.overallTrend === 'rising'
      ? 'text-orange-400'
      : pred.overallTrend === 'falling'
      ? 'text-emerald-400'
      : 'text-cyan-400';

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-[#1e2640] bg-[#101423] p-5">
          <p className="text-xs text-slate-400">Overall Demand Trend</p>
          <div className={`mt-1.5 flex items-center gap-2 text-xl font-bold capitalize ${trendColor}`}>
            <TrendIcon className="h-5 w-5" />
            <span>{pred.overallTrend}</span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Rolling linear trend across {pred.samplesAvailable} actual samples
          </p>
        </div>

        <div className="rounded-xl border border-[#1e2640] bg-[#101423] p-5">
          <p className="text-xs text-slate-400">Expected Peak Period</p>
          <p className="mt-1.5 text-sm font-semibold text-slate-100 leading-snug">
            {pred.peakPeriodEstimate}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Distinguished from measured live telemetry
          </p>
        </div>

        <div className="rounded-xl border border-[#1e2640] bg-[#101423] p-5">
          <p className="text-xs text-slate-400">Forecast Method</p>
          <p className="mt-1.5 text-sm font-semibold text-violet-300">
            Damped Linear Regression
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            10-minute rolling horizon · {ix.id}
          </p>
        </div>
      </div>

      {/* Actual vs Predicted Chart */}
      <div className="rounded-xl border border-[#1e2640] bg-[#101423] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Actual vs Predicted Traffic Density
            </h2>
            <p className="text-xs text-slate-400">
              Solid cyan = measured simulation history · Dashed violet = statistical forecast
            </p>
          </div>
        </div>
        <div className="h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={pred.forecastPoints} margin={{ top: 10, right: 16, left: -16, bottom: 0 }}>
              <CartesianGrid stroke="#1d2540" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} domain={[0, 100]} />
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
                dataKey="actualDensity"
                name="Actual Density %"
                stroke="#22d3ee"
                strokeWidth={2.5}
                connectNulls={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="predictedDensity"
                name="Predicted Density %"
                stroke="#8b5cf6"
                strokeWidth={2.5}
                strokeDasharray="6 5"
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Per-Road Forecast Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {DIRECTIONS.map((dir) => {
          const item = pred.byRoad[dir];
          const meta = getCongestionMeta(item.expectedCongestion);
          return (
            <div key={dir} className="rounded-xl border border-[#1e2640] bg-[#101423] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-100">{DIRECTION_LABELS[dir]}</h3>
                <span className={`text-[11px] font-semibold capitalize ${meta.textClass}`}>
                  {item.trend}
                </span>
              </div>
              <div className="space-y-1.5 text-xs font-mono tabular-nums">
                <div className="flex justify-between">
                  <span className="font-sans text-slate-400">Actual Now</span>
                  <span className="text-cyan-400 font-semibold">{item.currentDensity}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-sans text-slate-400">Est. +5 min</span>
                  <span className="text-violet-300 font-semibold">{item.predictedDensity5m}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-sans text-slate-400">Est. +10 min</span>
                  <span className="text-violet-300 font-semibold">{item.predictedDensity10m}%</span>
                </div>
              </div>
              <p className="pt-2 border-t border-[#1b233a] text-[11px] text-slate-400">
                Expected congestion: <span className={`font-semibold ${meta.textClass}`}>{meta.label}</span>
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
