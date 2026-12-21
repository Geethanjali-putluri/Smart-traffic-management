import { classifyCongestion } from './trafficAnalysis';
import { DIRECTIONS, type Direction, type HistorySample, type PredictionResult } from './types';

export const MIN_PREDICTION_SAMPLES = 6;

function linearRegression(values: number[]): { slope: number; intercept: number } {
  const n = values.length;
  if (n < 2) {
    return { slope: 0, intercept: values[0] ?? 0 };
  }
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += values[i];
    sumXY += i * values[i];
    sumXX += i * i;
  }
  const denom = n * sumXX - sumX * sumX;
  if (Math.abs(denom) < 1e-9) {
    return { slope: 0, intercept: sumY / n };
  }
  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  return { slope, intercept };
}

function trendLabel(slope: number): 'rising' | 'steady' | 'falling' {
  if (slope > 0.75) return 'rising';
  if (slope < -0.75) return 'falling';
  return 'steady';
}

export function generateTrafficPrediction(history: HistorySample[]): PredictionResult {
  const samplesAvailable = history.length;

  const emptyByRoad = {} as PredictionResult['byRoad'];
  for (const d of DIRECTIONS) {
    const latest = history[history.length - 1]?.densityByRoad[d] ?? 0;
    emptyByRoad[d] = {
      currentDensity: latest,
      predictedDensity5m: latest,
      predictedDensity10m: latest,
      trend: 'steady',
      expectedCongestion: classifyCongestion(latest),
    };
  }

  if (samplesAvailable < MIN_PREDICTION_SAMPLES) {
    return {
      hasEnoughData: false,
      samplesAvailable,
      samplesRequired: MIN_PREDICTION_SAMPLES,
      overallTrend: 'insufficient',
      peakPeriodEstimate: null,
      forecastPoints: [],
      byRoad: emptyByRoad,
    };
  }

  const window = history.slice(-18);
  const overallSeries = window.map((h) => h.congestionScore);
  const overallReg = linearRegression(overallSeries);
  const n = overallSeries.length;

  // Build actual historical points (last 6) + predicted horizon points (+2m, +4m, +6m, +8m, +10m)
  const forecastPoints: PredictionResult['forecastPoints'] = [];
  const actualSlice = window.slice(-6);
  for (const item of actualSlice) {
    forecastPoints.push({
      label: item.label,
      minutesAhead: 0,
      actualDensity: item.congestionScore,
      predictedDensity: item.congestionScore,
      expectedCongestion: classifyCongestion(item.congestionScore),
    });
  }

  const lastDensity = overallSeries[n - 1];
  let maxPred = lastDensity;
  let maxLabel = 'Current window';

  for (let step = 1; step <= 5; step++) {
    const minutesAhead = step * 2;
    // Gently dampen linear slope over longer horizons to prevent unrealistic extrapolation
    const dampedSteps = step * (1 - step * 0.06);
    const predicted = Math.round(Math.max(4, Math.min(100, lastDensity + overallReg.slope * dampedSteps * 1.4)));
    const label = `+${minutesAhead}m`;
    forecastPoints.push({
      label,
      minutesAhead,
      actualDensity: null,
      predictedDensity: predicted,
      expectedCongestion: classifyCongestion(predicted),
    });
    if (predicted > maxPred) {
      maxPred = predicted;
      maxLabel = `${minutesAhead} minutes ahead (${predicted}% est. density)`;
    }
  }

  const byRoad = {} as PredictionResult['byRoad'];
  for (const d of DIRECTIONS) {
    const series = window.map((h) => h.densityByRoad[d]);
    const reg = linearRegression(series);
    const current = series[series.length - 1];
    const p5 = Math.round(Math.max(0, Math.min(100, current + reg.slope * 2.5)));
    const p10 = Math.round(Math.max(0, Math.min(100, current + reg.slope * 4.5)));
    byRoad[d] = {
      currentDensity: current,
      predictedDensity5m: p5,
      predictedDensity10m: p10,
      trend: trendLabel(reg.slope),
      expectedCongestion: classifyCongestion(p10),
    };
  }

  return {
    hasEnoughData: true,
    samplesAvailable,
    samplesRequired: MIN_PREDICTION_SAMPLES,
    overallTrend: trendLabel(overallReg.slope),
    peakPeriodEstimate:
      overallReg.slope > 0.75
        ? maxLabel
        : overallReg.slope < -0.75
        ? 'Demand easing over next 10 minutes'
        : 'Steady flow; no surge peak projected',
    forecastPoints,
    byRoad,
  };
}
