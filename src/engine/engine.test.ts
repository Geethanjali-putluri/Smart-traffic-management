import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearIncidentOnIntersection,
  createIntersectionState,
  createSeededRng,
  recordHistorySample,
  stepIntersection,
  triggerIncidentOnIntersection,
  trySpawnVehicle,
} from './simulationCore';
import { classifyCongestion, computeRoadMetrics } from './trafficAnalysis';
import { selectNextPhase } from './signalController';
import { generateTrafficPrediction, MIN_PREDICTION_SAMPLES } from './predictionEngine';
import { answerWithRuleBasedEngine } from './assistantEngine';
import { SimulationManager } from './simulationManager';
import { DEFAULT_CONFIG, DIRECTIONS, STOP_LINE_S } from './types';

test('conflicting signal movements are never green simultaneously', () => {
  const rng = createSeededRng(42);
  const state = createIntersectionState('INT-T', 'Test Junction', 'Test', 0, 'adaptive', true, rng);

  for (let i = 0; i < 600; i++) {
    stepIntersection(state, DEFAULT_CONFIG, 0.1, rng);
    const nsGreen = state.signal.lights.N === 'green' || state.signal.lights.S === 'green';
    const ewGreen = state.signal.lights.E === 'green' || state.signal.lights.W === 'green';
    assert.equal(nsGreen && ewGreen, false, `Conflicting green at t=${state.simTime}`);
  }
});

test('vehicles in same lane never overlap or collide', () => {
  const rng = createSeededRng(108);
  const state = createIntersectionState('INT-C', 'Collision Test', 'Test', 0, 'adaptive', true, rng);

  for (let i = 0; i < 400; i++) {
    stepIntersection(state, DEFAULT_CONFIG, 0.1, rng);
    for (const dir of DIRECTIONS) {
      for (const lane of [0, 1] as const) {
        const list = state.vehicles
          .filter((v) => v.direction === dir && v.lane === lane)
          .sort((a, b) => b.s - a.s);
        for (let k = 1; k < list.length; k++) {
          const leader = list[k - 1];
          const follower = list[k];
          const leaderRear = leader.s - leader.length;
          assert.ok(
            follower.s <= leaderRear + 0.01,
            `Overlap detected on ${dir} lane ${lane}: follower=${follower.s} leaderRear=${leaderRear}`,
          );
        }
      }
    }
  }
});

test('vehicles stop cleanly before red stop line', () => {
  const rng = createSeededRng(7);
  const state = createIntersectionState('INT-R', 'Red Stop Test', 'Test', 0, 'adaptive', false, rng);
  // Start with NS green so East/West are red
  const spawned = trySpawnVehicle(state, 'E', 'car', rng, 0);
  assert.ok(spawned);
  for (let i = 0; i < 80; i++) {
    stepIntersection(state, { ...DEFAULT_CONFIG, arrivalRates: { N: 0, S: 0, E: 0, W: 0 } }, 0.08, rng);
    if (state.signal.lights.E === 'red') {
      assert.ok(spawned.s <= STOP_LINE_S + 2, `Vehicle ran red light: s=${spawned.s}`);
    }
  }
});

test('congestion classification follows Low / Medium / High / Critical thresholds', () => {
  assert.equal(classifyCongestion(10), 'low');
  assert.equal(classifyCongestion(30), 'medium');
  assert.equal(classifyCongestion(60), 'high');
  assert.equal(classifyCongestion(80), 'critical');
});

test('adaptive signal controller prioritizes emergency vehicle', () => {
  const rng = createSeededRng(12);
  const state = createIntersectionState('INT-E', 'Emergency Test', 'Test', 0, 'adaptive', true, rng);
  const amb = trySpawnVehicle(state, 'E', 'ambulance', rng, 0);
  assert.ok(amb);
  const metrics = computeRoadMetrics(state.vehicles, state.signal, state.incidents, state.recentCrossings, state.simTime);
  const decision = selectNextPhase(metrics, state.signal, state.vehicles, DEFAULT_CONFIG, 'adaptive');
  assert.equal(decision.emergency, true);
  assert.equal(decision.phase, 'E_ONLY');
});

test('incident blockage prevents normal vehicles from entering and clears properly', () => {
  const rng = createSeededRng(99);
  const state = createIntersectionState('INT-I', 'Incident Test', 'Test', 0, 'adaptive', false, rng);
  const inc = triggerIncidentOnIntersection(state, 'W', 'blockage');
  assert.ok(inc);
  const attempt = trySpawnVehicle(state, 'W', 'car', rng);
  assert.equal(attempt, null);
  assert.equal(inc.divertedVehicles, 1);
  const cleared = clearIncidentOnIntersection(state, inc.id);
  assert.ok(cleared);
  const retry = trySpawnVehicle(state, 'W', 'car', rng);
  assert.ok(retry);
});

test('prediction engine refuses to fabricate forecasts with insufficient data', () => {
  const state = createIntersectionState('INT-P', 'Pred Test', 'Test', 0, 'adaptive', true, createSeededRng(5));
  recordHistorySample(state);
  recordHistorySample(state);
  const insufficient = generateTrafficPrediction(state.history);
  assert.equal(insufficient.hasEnoughData, false);
  assert.equal(insufficient.overallTrend, 'insufficient');
  assert.equal(insufficient.forecastPoints.length, 0);

  for (let i = 0; i < MIN_PREDICTION_SAMPLES; i++) {
    state.simTime += 3;
    recordHistorySample(state);
  }
  const ready = generateTrafficPrediction(state.history);
  assert.equal(ready.hasEnoughData, true);
  assert.ok(ready.forecastPoints.length > 0);
});

test('rule-based assistant answers strictly from live state', () => {
  const mgr = new SimulationManager();
  const snap = mgr.getSnapshot();
  const answer = answerWithRuleBasedEngine('Which road currently has the highest traffic density?', {
    activeIntersection: snap.activeIntersection,
    allIntersections: snap.intersections,
    corridor: snap.corridor,
    running: snap.running,
  });
  assert.ok(answer.includes('Amaravati Central'));
  assert.ok(answer.includes('%'));
});
