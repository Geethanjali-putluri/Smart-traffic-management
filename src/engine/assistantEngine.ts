import {
  DIRECTIONS,
  DIRECTION_LABELS,
  type GreenCorridorState,
  type IntersectionState,
  PHASE_LABELS,
  isEmergencyVehicle,
} from './types';

export interface LiveContextSummary {
  activeIntersection: IntersectionState;
  allIntersections: IntersectionState[];
  corridor: GreenCorridorState;
  running: boolean;
}

export function buildContextPromptSummary(ctx: LiveContextSummary): string {
  const active = ctx.activeIntersection;
  const roadLines = DIRECTIONS.map((d) => {
    const m = active.roadMetrics[d];
    return `${DIRECTION_LABELS[d]}: ${m.totalVehicles} vehicles (${m.waitingVehicles} waiting), density ${m.density}%, congestion ${m.congestion}, queue ${m.queueLengthMeters}m, avgWait ${m.avgWaitTime}s, signal ${m.signal}${m.blocked ? ` [INCIDENT: ${m.incidentType}]` : ''}${m.hasEmergency ? ' [EMERGENCY VEHICLE]' : ''}`;
  }).join('\n');

  const otherSummary = ctx.allIntersections
    .map((ix) => {
      const total = ix.vehicles.length;
      const waiting = DIRECTIONS.reduce((s, d) => s + ix.roadMetrics[d].waitingVehicles, 0);
      const maxDensity = Math.max(...DIRECTIONS.map((d) => ix.roadMetrics[d].density));
      const em = ix.vehicles.filter((v) => isEmergencyVehicle(v.type)).length;
      const inc = ix.incidents.filter((i) => i.active).length;
      return `${ix.id} (${ix.name}): ${total} active, ${waiting} waiting, peak density ${maxDensity}%, phase ${PHASE_LABELS[ix.signal.phase]} (${Math.ceil(ix.signal.timer)}s), emergencies ${em}, active incidents ${inc}`;
    })
    .join('\n');

  const lastDecision = active.decisionLog[0];
  const activeIncidents = active.incidents.filter((i) => i.active);

  return `
Simulation Status: ${ctx.running ? 'Running' : 'Paused'}
Active Intersection: ${active.id} - ${active.name} (${active.zone})
Control Mode: ${active.controlMode}
Processed Vehicles: ${active.processedCount}
Current Signal Phase: ${PHASE_LABELS[active.signal.phase]} (${active.signal.stage}), ${Math.max(0, active.signal.timer).toFixed(1)}s remaining
Emergency Override: ${active.signal.emergencyOverride ? `ACTIVE for ${active.signal.emergencyDirection ? DIRECTION_LABELS[active.signal.emergencyDirection] : 'unknown'}` : 'None'}
Emergency Green Corridor: ${ctx.corridor.active ? `ACTIVE (${ctx.corridor.vehicleType}, ${Math.round(ctx.corridor.progress * 100)}% progress)` : 'Inactive'}

Roads at ${active.name}:
${roadLines}

All Intersections:
${otherSummary}

Active Incidents at ${active.name}: ${activeIncidents.length > 0 ? activeIncidents.map((i) => `${DIRECTION_LABELS[i.direction]} ${i.type} (${i.alternativeRoute})`).join('; ') : 'None'}

Latest Signal Controller Decision: ${lastDecision ? `${lastDecision.timestamp} -> ${PHASE_LABELS[lastDecision.newPhase]} (${lastDecision.allocatedGreen}s): ${lastDecision.reason}` : 'Initial phase active.'}
`.trim();
}

export function answerWithRuleBasedEngine(question: string, ctx: LiveContextSummary): string {
  const q = question.toLowerCase();
  const active = ctx.activeIntersection;
  const metricsList = DIRECTIONS.map((d) => active.roadMetrics[d]);

  const byDensity = [...metricsList].sort((a, b) => b.density - a.density);
  const byWait = [...metricsList].sort((a, b) => b.avgWaitTime - a.avgWaitTime);
  const totalWaiting = metricsList.reduce((s, m) => s + m.waitingVehicles, 0);
  const allActiveEmergencies = ctx.allIntersections.flatMap((ix) =>
    ix.vehicles
      .filter((v) => isEmergencyVehicle(v.type) && !v.crossedIntersection)
      .map((v) => ({ ix, v })),
  );

  // Highest density / busiest road
  if (q.includes('highest') && (q.includes('density') || q.includes('traffic') || q.includes('congested') || q.includes('busy'))) {
    const top = byDensity[0];
    return `At ${active.name}, the **${DIRECTION_LABELS[top.direction]}** road currently has the highest traffic density at **${top.density}%** (${top.congestion} congestion, ${top.waitingVehicles} waiting vehicles, queue length ${top.queueLengthMeters}m).`;
  }

  // Longest waiting time
  if (q.includes('wait') && (q.includes('long') || q.includes('most') || q.includes('max') || q.includes('which'))) {
    const top = byWait[0];
    return `The **${DIRECTION_LABELS[top.direction]}** approach currently has the longest average waiting time at **${top.avgWaitTime}s** (maximum individual vehicle wait: ${top.maxWaitTime}s, ${top.waitingVehicles} waiting).`;
  }

  // How many vehicles waiting
  if (q.includes('how many') || (q.includes('waiting') && q.includes('vehicle'))) {
    const breakdown = DIRECTIONS.map((d) => `${DIRECTION_LABELS[d]}: ${active.roadMetrics[d].waitingVehicles}`).join(', ');
    return `There are currently **${totalWaiting} vehicles waiting** across ${active.name} (${breakdown}). Total vehicles on the road here: **${active.vehicles.length}**, with **${active.processedCount}** processed so far.`;
  }

  // Emergency vehicle query
  if (q.includes('emergency') || q.includes('ambulance') || q.includes('fire') || q.includes('police') || q.includes('corridor')) {
    if (ctx.corridor.active) {
      return `Yes — the **Emergency Green Corridor** is currently active (${ctx.corridor.vehicleType.replace('_', ' ')} at **${Math.round(ctx.corridor.progress * 100)}%** route progress), coordinating green waves across all 3 intersections.`;
    }
    if (allActiveEmergencies.length > 0) {
      const list = allActiveEmergencies
        .map((e) => `${e.v.type.replace('_', ' ')} ${e.v.id} on ${DIRECTION_LABELS[e.v.direction]} road at ${e.ix.name}`)
        .join('; ');
      return `Yes — **${allActiveEmergencies.length}** emergency vehicle(s) are currently approaching: ${list}. Signal preemption is ${active.signal.emergencyOverride ? 'actively holding safe clearance' : 'monitoring'}.`;
    }
    return `No emergency vehicles are currently approaching across the network. Total emergency preemptions completed at ${active.name}: **${active.totalEmergencyPreemptions}**.`;
  }

  // Which intersection is congested
  if (q.includes('intersection') && (q.includes('congest') || q.includes('busy') || q.includes('worst'))) {
    const ranked = ctx.allIntersections
      .map((ix) => ({
        name: ix.name,
        id: ix.id,
        avgDensity: Math.round(DIRECTIONS.reduce((s, d) => s + ix.roadMetrics[d].density, 0) / 4),
        waiting: DIRECTIONS.reduce((s, d) => s + ix.roadMetrics[d].waitingVehicles, 0),
      }))
      .sort((a, b) => b.avgDensity - a.avgDensity);
    const worst = ranked[0];
    return `**${worst.name}** (${worst.id}) is currently the most congested intersection with **${worst.avgDensity}%** average density and **${worst.waiting}** waiting vehicles. Network ranking: ${ranked.map((r) => `${r.id} (${r.avgDensity}%)`).join(' > ')}.`;
  }

  // Signal status
  if (q.includes('signal') || q.includes('light') || q.includes('green') || q.includes('phase')) {
    const dirs = DIRECTIONS.map((d) => `${DIRECTION_LABELS[d]}: ${active.signal.lights[d].toUpperCase()}`).join(', ');
    return `Current signal phase at ${active.name}: **${PHASE_LABELS[active.signal.phase]}** (${active.signal.stage.replace('_', ' ')}) with **${Math.max(0, active.signal.timer).toFixed(1)}s** remaining (${active.controlMode} mode). Lights — ${dirs}.`;
  }

  // Controller action / decision log
  if (q.includes('action') || q.includes('decision') || q.includes('controller') || q.includes('why')) {
    const latest = active.decisionLog[0];
    if (!latest) {
      return `The adaptive controller at ${active.name} is still completing its initial **${PHASE_LABELS[active.signal.phase]}** phase (${Math.max(0, active.signal.timer).toFixed(1)}s left). No phase switches have been logged yet.`;
    }
    return `Latest controller action at **${latest.timestamp}**: switched from ${PHASE_LABELS[latest.previousPhase]} to **${PHASE_LABELS[latest.newPhase]}** for **${latest.allocatedGreen}s**. Reason: ${latest.reason}`;
  }

  // Incidents / accidents / blockage
  if (q.includes('incident') || q.includes('accident') || q.includes('block')) {
    const activeInc = active.incidents.filter((i) => i.active);
    if (activeInc.length === 0) {
      return `There are no active accidents or road blockages at ${active.name}. All four approaches are operating normally.`;
    }
    return activeInc
      .map(
        (i) =>
          `Active **${i.type}** on **${DIRECTION_LABELS[i.direction]}** road (${i.divertedVehicles} vehicles diverted). Recommended route: ${i.alternativeRoute}.`,
      )
      .join(' ');
  }

  // Default live briefing
  const top = byDensity[0];
  return `Live briefing for **${active.name}**: **${active.vehicles.length}** active vehicles (**${totalWaiting}** waiting, **${active.processedCount}** processed). Highest density is **${DIRECTION_LABELS[top.direction]}** (${top.density}%, ${top.congestion}). Active phase is **${PHASE_LABELS[active.signal.phase]}** (${Math.max(0, active.signal.timer).toFixed(1)}s left). Try asking about highest density, longest wait, emergencies, incidents, or the latest controller decision.`;
}
