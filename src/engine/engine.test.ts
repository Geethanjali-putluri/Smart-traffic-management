import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearIncidentOnIntersection,
  createIntersectionState,
  createSeededRng,
  hasActiveEmergencyOnRoad,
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
import {
  DEFAULT_CONFIG,
  DIRECTIONS,
  INTERSECTION_EXIT_S,
  STOP_LINE_S,
  VEHICLE_SPECS,
  getActiveDirections,
} from './types';

test('4-way junction enforces strict single-road green cycling (North -> East -> South -> West)', () => {
  const rng = createSeededRng(42);
  const state = createIntersectionState('INT-4W', '4-Way Test', 'Test', 0, 'adaptive', true, rng, 'four_way');
  const seenOrder: string[] = [state.signal.phase];

  for (let i = 0; i < 1200; i++) {
    stepIntersection(state, DEFAULT_CONFIG, 0.1, rng);
    const greenDirs = DIRECTIONS.filter((d) => state.signal.lights[d] === 'green');
    assert.ok(
      greenDirs.length <= 1,
      `Multiple roads green simultaneously at t=${state.simTime}: ${greenDirs.join(',')}`,
    );
    if (state.signal.stage === 'green' && seenOrder[seenOrder.length - 1] !== state.signal.phase) {
      seenOrder.push(state.signal.phase);
    }
  }

  assert.deepEqual(seenOrder.slice(0, 4), ['N_ONLY', 'E_ONLY', 'S_ONLY', 'W_ONLY']);
});

test('T-junction enforces 3-phase rotation (East -> West -> South) and never spawns North vehicles', () => {
  const rng = createSeededRng(84);
  const state = createIntersectionState('INT-TJ', 'T-Junction Test', 'Test', 2, 'adaptive', true, rng, 't_junction');
  assert.deepEqual(getActiveDirections('t_junction'), ['E', 'W', 'S']);
  assert.equal(trySpawnVehicle(state, 'N', 'car', rng), null);

  const seenOrder: string[] = [state.signal.phase];
  for (let i = 0; i < 900; i++) {
    stepIntersection(state, DEFAULT_CONFIG, 0.1, rng);
    const greenDirs = DIRECTIONS.filter((d) => state.signal.lights[d] === 'green');
    assert.ok(greenDirs.length <= 1, `Multiple green at T-junction: ${greenDirs.join(',')}`);
    assert.equal(state.signal.lights.N, 'red', 'North must always be red on T-junction');
    assert.equal(state.vehicles.some((v) => v.direction === 'N'), false, 'No North vehicles allowed on T-junction');
    if (state.signal.stage === 'green' && seenOrder[seenOrder.length - 1] !== state.signal.phase) {
      seenOrder.push(state.signal.phase);
    }
  }

  assert.deepEqual(seenOrder.slice(0, 3), ['E_ONLY', 'W_ONLY', 'S_ONLY']);
});

test('ambulance on RED road cuts green short, transitions 2s yellow straight to GREEN, holds until cleared, and pauses regular spawning on that road', () => {
  const rng = createSeededRng(12);
  const state = createIntersectionState('INT-AMB', 'Preemption Test', 'Test', 0, 'adaptive', false, rng, 'four_way');
  // Initially North is GREEN, East is RED
  assert.equal(state.signal.lights.N, 'green');
  assert.equal(state.signal.lights.E, 'red');

  const amb = trySpawnVehicle(state, 'E', 'ambulance', rng, 0);
  assert.ok(amb);
  assert.equal(hasActiveEmergencyOnRoad(state.vehicles, 'E'), true);

  // Clear Lane Rule: regular vehicles must NOT spawn on East while ambulance is active there
  assert.equal(trySpawnVehicle(state, 'E', 'car', rng), null);
  // Other roads can still spawn normally
  assert.ok(trySpawnVehicle(state, 'W', 'car', rng));

  // Immediate preemption step: cuts N green straight into 2.0s YELLOW
  stepIntersection(state, DEFAULT_CONFIG, 0.05, rng);
  assert.equal(state.signal.emergencyOverride, true);
  assert.equal(state.signal.emergencyDirection, 'E');
  assert.equal(state.signal.stage, 'yellow');
  assert.ok(state.signal.timer <= 2.01 && state.signal.timer >= 1.8);

  // Advance through the 2.0s yellow: must go STRAIGHT to East GREEN (no all_red!)
  for (let i = 0; i < 42; i++) {
    stepIntersection(state, { ...DEFAULT_CONFIG, arrivalRates: { N: 0, S: 0, E: 30, W: 0 } }, 0.05, rng);
  }
  assert.equal(state.signal.stage, 'green');
  assert.equal(state.signal.lights.E, 'green');
  assert.equal(state.signal.lights.N, 'red');
  assert.equal(state.signal.lights.S, 'red');
  assert.equal(state.signal.lights.W, 'red');

  // Step until ambulance clears INTERSECTION_EXIT_S; East MUST stay GREEN the whole time
  let cleared = false;
  for (let i = 0; i < 200; i++) {
    stepIntersection(state, { ...DEFAULT_CONFIG, arrivalRates: { N: 0, S: 0, E: 30, W: 0 } }, 0.05, rng);
    if (amb.s <= INTERSECTION_EXIT_S) {
      assert.equal(state.signal.lights.E, 'green', `Lost green while ambulance at s=${amb.s}`);
      assert.equal(state.signal.emergencyOverride, true);
      // Verify no regular cars spawned on East while ambulance active
      assert.equal(state.vehicles.filter((v) => v.direction === 'E' && v.type !== 'ambulance').length, 0);
    } else {
      cleared = true;
      break;
    }
  }
  assert.equal(cleared, true, 'Ambulance must clear intersection');
  // Next tick releases preemption override
  stepIntersection(state, DEFAULT_CONFIG, 0.05, rng);
  assert.equal(state.signal.emergencyOverride, false);
  // Spawning resumes on East
  assert.ok(trySpawnVehicle(state, 'E', 'car', rng));
});

test('ambulance already on GREEN approach holds GREEN until cleared', () => {
  const rng = createSeededRng(21);
  const state = createIntersectionState('INT-AG', 'Hold Test', 'Test', 0, 'adaptive', false, rng, 'four_way');
  state.signal.timer = 1.0; // almost ending North green
  const amb = trySpawnVehicle(state, 'N', 'ambulance', rng, 0);
  assert.ok(amb);

  // Even though timer was 1.0s, signal MUST hold North GREEN
  for (let i = 0; i < 40; i++) {
    stepIntersection(state, DEFAULT_CONFIG, 0.05, rng);
    assert.equal(state.signal.lights.N, 'green');
    assert.equal(state.signal.emergencyOverride, true);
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
  // Start with North green so East is red
  const spawned = trySpawnVehicle(state, 'E', 'car', rng, 0);
  assert.ok(spawned);
  for (let i = 0; i < 80; i++) {
    stepIntersection(state, { ...DEFAULT_CONFIG, arrivalRates: { N: 0, S: 0, E: 0, W: 0 } }, 0.08, rng);
    if (state.signal.lights.E === 'red') {
      assert.ok(spawned.s <= STOP_LINE_S + 2, `Vehicle ran red light: s=${spawned.s}`);
    }
  }
});

test('congestion classification follows Low / Medium / High / Critical thresholds and truck is labeled Lorry', () => {
  assert.equal(classifyCongestion(10), 'low');
  assert.equal(classifyCongestion(30), 'medium');
  assert.equal(classifyCongestion(60), 'high');
  assert.equal(classifyCongestion(80), 'critical');
  assert.equal(VEHICLE_SPECS.truck.label, 'Lorry');
});

test('adaptive signal controller selects emergency single phase directly', () => {
  const rng = createSeededRng(12);
  const state = createIntersectionState('INT-E', 'Emergency Test', 'Test', 0, 'adaptive', true, rng);
  const amb = trySpawnVehicle(state, 'E', 'ambulance', rng, 0);
  assert.ok(amb);
  const metrics = computeRoadMetrics(state.vehicles, state.signal, state.incidents, state.recentCrossings, state.simTime);
  const decision = selectNextPhase(metrics, state.signal, state.vehicles, DEFAULT_CONFIG, 'adaptive', 'four_way');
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
