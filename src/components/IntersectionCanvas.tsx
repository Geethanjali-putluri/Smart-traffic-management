import { useEffect, useRef } from 'react';
import { getIncidentWorldPoint, vehicleToWorldPose } from '../engine/simulationCore';
import type { SimulationManager } from '../engine/simulationManager';
import { getCongestionMeta } from '../engine/trafficAnalysis';
import {
  type JunctionType,
  LANE_WIDTH,
  ROAD_HALF,
  STOP_LINE_S,
  type SignalLight,
  VEHICLE_SPECS,
  type Vehicle,
  WORLD_SIZE,
  getActiveDirections,
  isEmergencyVehicle,
} from '../engine/types';

interface IntersectionCanvasProps {
  manager: SimulationManager;
  intersectionId?: string;
  compact?: boolean;
  className?: string;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawVehicle(
  ctx: CanvasRenderingContext2D,
  v: Vehicle,
  timeSec: number,
  junctionType: JunctionType,
) {
  const pose = vehicleToWorldPose(v.direction, v.lane, v.s, junctionType);
  const emergency = isEmergencyVehicle(v.type);
  const isAmbulance = v.type === 'ambulance';

  ctx.save();
  ctx.translate(pose.x, pose.y);
  ctx.rotate(pose.angle);

  // Local origin is at the FRONT bumper center; body extends backward to -v.length
  const L = v.length;
  const W = v.width;
  const halfW = W / 2;

  // Soft drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  drawRoundedRect(ctx, -L + 1, -halfW + 3, L, W, v.type === 'bike' ? 4 : 5);
  ctx.fill();

  // Emergency pulsing ground aura & beacon glow
  if (emergency) {
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 16);
    const isRedFlash = Math.sin(timeSec * 18) > 0;
    const auraColor = isRedFlash ? 'rgba(239, 68, 68, 0.85)' : 'rgba(56, 189, 248, 0.85)';

    if (isAmbulance) {
      // Bright radial siren halo so the ambulance stands out unmistakably
      const halo = ctx.createRadialGradient(-L * 0.35, 0, 4, -L * 0.35, 0, 42 + pulse * 10);
      halo.addColorStop(0, isRedFlash ? 'rgba(239, 68, 68, 0.55)' : 'rgba(59, 130, 246, 0.55)');
      halo.addColorStop(0.55, isRedFlash ? 'rgba(239, 68, 68, 0.16)' : 'rgba(56, 189, 248, 0.16)');
      halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(-L * 0.35, 0, 42 + pulse * 10, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = auraColor;
    ctx.lineWidth = isAmbulance ? 2.8 : 2.2;
    drawRoundedRect(
      ctx,
      -L - 5 - pulse * 3,
      -halfW - 5 - pulse * 3,
      L + 10 + pulse * 6,
      W + 10 + pulse * 6,
      8,
    );
    ctx.stroke();
  }

  // Headlight cones
  const coneGrad = ctx.createLinearGradient(0, 0, emergency ? 36 : 26, 0);
  coneGrad.addColorStop(0, emergency ? 'rgba(255, 255, 255, 0.55)' : 'rgba(254, 249, 195, 0.28)');
  coneGrad.addColorStop(1, 'rgba(254, 249, 195, 0)');
  ctx.fillStyle = coneGrad;
  ctx.beginPath();
  ctx.moveTo(0, -halfW + 3);
  ctx.lineTo(emergency ? 36 : 26, -halfW - 7);
  ctx.lineTo(emergency ? 36 : 26, halfW + 7);
  ctx.lineTo(0, halfW - 3);
  ctx.closePath();
  ctx.fill();

  // Body by vehicle type
  if (v.type === 'bike') {
    ctx.fillStyle = v.color;
    drawRoundedRect(ctx, -L, -halfW + 1, L, W - 2, 4);
    ctx.fill();
    // Rider helmet
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(-L * 0.48, 0, 4.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (v.type === 'bus') {
    ctx.fillStyle = '#f59e0b';
    drawRoundedRect(ctx, -L, -halfW, L, W, 5);
    ctx.fill();
    // Roof inset
    ctx.fillStyle = '#fef3c7';
    drawRoundedRect(ctx, -L + 6, -halfW + 3, L - 15, W - 6, 3);
    ctx.fill();
    // AC units
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-L * 0.72, -halfW + 5, 10, W - 10);
    ctx.fillRect(-L * 0.40, -halfW + 5, 9, W - 10);
    // Windshield
    ctx.fillStyle = '#0f172a';
    drawRoundedRect(ctx, -8, -halfW + 2, 6, W - 4, 2);
    ctx.fill();
  } else if (v.type === 'truck') {
    // Lorry trailer
    ctx.fillStyle = '#cbd5e1';
    drawRoundedRect(ctx, -L, -halfW, L - 15, W, 3);
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1;
    ctx.strokeRect(-L + 3, -halfW + 3, L - 21, W - 6);
    // Cab
    ctx.fillStyle = '#334155';
    drawRoundedRect(ctx, -14, -halfW + 1, 14, W - 2, 3);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-6, -halfW + 3, 4.5, W - 6);
  } else if (v.type === 'ambulance') {
    ctx.fillStyle = '#ffffff';
    drawRoundedRect(ctx, -L, -halfW, L, W, 4);
    ctx.fill();
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // Side emergency stripes
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-L + 2, -halfW + 1, L - 16, 2.5);
    ctx.fillRect(-L + 2, halfW - 3.5, L - 16, 2.5);
    // Medical cross
    ctx.fillRect(-L * 0.58 - 5.5, -2, 11, 4);
    ctx.fillRect(-L * 0.58 - 2, -5.5, 4, 11);
    // Windshield
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-9, -halfW + 3, 6, W - 6);
    // Brightly flashing red/blue rooftop beacon bar (lightweight glow without costly shadowBlur)
    const flash = Math.sin(timeSec * 20) > 0;
    ctx.fillStyle = flash ? 'rgba(239, 68, 68, 0.35)' : 'rgba(59, 130, 246, 0.35)';
    ctx.beginPath();
    ctx.arc(-12, -halfW * 0.45, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = flash ? 'rgba(59, 130, 246, 0.35)' : 'rgba(239, 68, 68, 0.35)';
    ctx.beginPath();
    ctx.arc(-12, halfW * 0.45, 9, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = flash ? '#ef4444' : '#3b82f6';
    ctx.fillRect(-14.5, -halfW + 2.5, 5, (W - 5) / 2);
    ctx.fillStyle = flash ? '#3b82f6' : '#ef4444';
    ctx.fillRect(-14.5, 0, 5, (W - 5) / 2);
  } else if (v.type === 'fire_engine') {
    ctx.fillStyle = '#dc2626';
    drawRoundedRect(ctx, -L, -halfW, L, W, 4);
    ctx.fill();
    // Ladder rack
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(-L + 6, -4, L - 22, 2);
    ctx.fillRect(-L + 6, 2, L - 22, 2);
    // Windshield
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-10, -halfW + 2.5, 6.5, W - 5);
    // Flashing lightbar
    const flash = Math.sin(timeSec * 14) > 0;
    ctx.fillStyle = flash ? '#fbbf24' : '#ef4444';
    ctx.fillRect(-14, -halfW + 3, 3.5, W - 6);
  } else if (v.type === 'police') {
    ctx.fillStyle = '#0f172a';
    drawRoundedRect(ctx, -L, -halfW, L, W, 5);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(-L * 0.65, -halfW + 1, L * 0.36, W - 2);
    // Roof siren
    const flash = Math.sin(timeSec * 18) > 0;
    ctx.fillStyle = flash ? '#ef4444' : '#3b82f6';
    ctx.fillRect(-L * 0.48, -halfW + 3, 4, (W - 6) / 2);
    ctx.fillStyle = flash ? '#3b82f6' : '#ef4444';
    ctx.fillRect(-L * 0.48, 0, 4, (W - 6) / 2);
  } else {
    // Car
    ctx.fillStyle = v.color;
    drawRoundedRect(ctx, -L, -halfW, L, W, 5);
    ctx.fill();
    // Windshield & roof
    ctx.fillStyle = 'rgba(9, 14, 26, 0.78)';
    drawRoundedRect(ctx, -L + 6, -halfW + 2.5, L - 13, W - 5, 3);
    ctx.fill();
    ctx.fillStyle = v.color;
    ctx.globalAlpha = 0.75;
    drawRoundedRect(ctx, -L + 11, -halfW + 4, L - 22, W - 8, 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Brake lights when stopped or slowing
  if (v.stopped) {
    ctx.fillStyle = '#ff3b3b';
    ctx.fillRect(-L - 1, -halfW + 2, 2.5, 4);
    ctx.fillRect(-L - 1, halfW - 6, 2.5, 4);
  }

  ctx.restore();
}

function drawVehicleLabel(
  ctx: CanvasRenderingContext2D,
  v: Vehicle,
  timeSec: number,
  junctionType: JunctionType,
  compact: boolean,
) {
  const pose = vehicleToWorldPose(v.direction, v.lane, v.s, junctionType);
  // Vehicle center in world space (front bumper is at pose, rear is -v.length behind)
  const cx = pose.x - Math.cos(pose.angle) * (v.length / 2);
  const cy = pose.y - Math.sin(pose.angle) * (v.length / 2);

  // Skip labels for vehicles off-screen
  if (cx < -20 || cx > WORLD_SIZE + 20 || cy < -20 || cy > WORLD_SIZE + 20) return;

  const isAmbulance = v.type === 'ambulance';
  const emergency = isEmergencyVehicle(v.type);
  const label = isAmbulance ? 'AMBULANCE' : VEHICLE_SPECS[v.type].label;

  ctx.save();
  const fontSize = isAmbulance ? (compact ? 11 : 10.5) : compact ? 10 : 9.5;
  ctx.font = `${isAmbulance ? '800' : '700'} ${fontSize}px "Plus Jakarta Sans", sans-serif`;
  const textWidth = ctx.measureText(label).width;
  const padX = isAmbulance ? 7 : 5.5;
  const pillW = textWidth + padX * 2;
  const pillH = isAmbulance ? 18 : 15;

  // Position cleanly above vehicle, clamped inside canvas viewport
  const lx = Math.max(pillW / 2 + 4, Math.min(WORLD_SIZE - pillW / 2 - 4, cx));
  const vertOffset = v.direction === 'N' || v.direction === 'S' ? v.length * 0.34 + 12 : v.width * 0.5 + 12;
  const ly = Math.max(pillH / 2 + 4, Math.min(WORLD_SIZE - pillH / 2 - 4, cy - vertOffset));

  const x = lx - pillW / 2;
  const y = ly - pillH / 2;

  if (isAmbulance) {
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 14);
    ctx.fillStyle = `rgba(239, 68, 68, ${0.24 + pulse * 0.22})`;
    drawRoundedRect(ctx, x - 3, y - 3, pillW + 6, pillH + 6, (pillH + 6) / 2);
    ctx.fill();

    ctx.fillStyle = pulse > 0.45 ? '#dc2626' : '#ef4444';
    drawRoundedRect(ctx, x, y, pillW, pillH, pillH / 2);
    ctx.fill();

    ctx.strokeStyle = pulse > 0.5 ? '#fecaca' : '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
  } else if (emergency) {
    ctx.fillStyle = 'rgba(185, 28, 28, 0.92)';
    drawRoundedRect(ctx, x, y, pillW, pillH, pillH / 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(252, 165, 165, 0.85)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#fef2f2';
  } else {
    ctx.fillStyle = 'rgba(9, 12, 22, 0.88)';
    drawRoundedRect(ctx, x, y, pillW, pillH, pillH / 2);
    ctx.fill();
    ctx.strokeStyle =
      v.type === 'bus'
        ? 'rgba(245, 158, 11, 0.65)'
        : v.type === 'truck'
        ? 'rgba(148, 163, 184, 0.6)'
        : v.type === 'bike'
        ? 'rgba(167, 139, 250, 0.65)'
        : 'rgba(56, 189, 248, 0.58)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#f1f5f9';
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, lx, ly + 0.5);
  ctx.restore();
}

function drawSignalHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  light: SignalLight,
  timer: number,
  label: string,
  horizontal: boolean,
) {
  ctx.save();
  ctx.translate(x, y);

  const w = horizontal ? 54 : 22;
  const h = horizontal ? 22 : 54;

  // Housing
  ctx.fillStyle = '#090c16';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, -w / 2, -h / 2, w, h, 6);
  ctx.fill();
  ctx.stroke();

  const colors: { key: SignalLight; fill: string; off: string }[] = [
    { key: 'red', fill: '#ef4444', off: '#2a151a' },
    { key: 'yellow', fill: '#f59e0b', off: '#2a2212' },
    { key: 'green', fill: '#10b981', off: '#102620' },
  ];

  colors.forEach((c, i) => {
    const offset = (i - 1) * 15;
    const lx = horizontal ? offset : 0;
    const ly = horizontal ? 0 : offset;
    const active = light === c.key;

    if (active) {
      ctx.beginPath();
      ctx.arc(lx, ly, 8.8, 0, Math.PI * 2);
      ctx.fillStyle =
        c.key === 'green'
          ? 'rgba(16, 185, 129, 0.28)'
          : c.key === 'yellow'
          ? 'rgba(245, 158, 11, 0.28)'
          : 'rgba(239, 68, 68, 0.28)';
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(lx, ly, 5.2, 0, Math.PI * 2);
    ctx.fillStyle = active ? c.fill : c.off;
    ctx.fill();
  });

  // Compact countdown text right next to signal head
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const textColor = light === 'green' ? '#34d399' : light === 'yellow' ? '#fbbf24' : '#f87171';
  ctx.fillStyle = '#0b1020';
  const tx = horizontal ? 0 : label === 'W' ? -28 : 28;
  const ty = horizontal ? (label === 'N' ? -23 : 23) : 0;
  drawRoundedRect(ctx, tx - 14, ty - 9, 28, 18, 4);
  ctx.fill();
  ctx.fillStyle = textColor;
  ctx.fillText(`${Math.max(0, Math.ceil(timer))}s`, tx, ty + 0.5);

  ctx.restore();
}

export function IntersectionCanvas({
  manager,
  intersectionId,
  compact = false,
  className = '',
}: IntersectionCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetIdRef = useRef(intersectionId);
  targetIdRef.current = intersectionId;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = WORLD_SIZE * dpr;
    canvas.height = WORLD_SIZE * dpr;

    const render = () => {
      const ix = targetIdRef.current
        ? manager.intersections.find((item) => item.id === targetIdRef.current) ?? manager.getActiveIntersection()
        : manager.getActiveIntersection();

      const junctionType: JunctionType = ix.junctionType ?? 'four_way';
      const isTJunction = junctionType === 't_junction';
      const activeDirs = getActiveDirections(junctionType);
      const showLabels = manager.config.showVehicleLabels !== false;
      const c = WORLD_SIZE / 2;
      const t = ix.simTime;

      ctx.save();
      ctx.scale(dpr, dpr);

      // 1. Base urban city block background
      ctx.fillStyle = '#0b0f1b';
      ctx.fillRect(0, 0, WORLD_SIZE, WORLD_SIZE);

      // Urban architectural building blocks
      if (isTJunction) {
        // Continuous northern urban block replacing the North road arm
        const blocks: [number, number, number, number][] = [
          [18, 18, WORLD_SIZE - 36, c - ROAD_HALF - 34],
          [18, c + ROAD_HALF + 16, c - ROAD_HALF - 34, c - ROAD_HALF - 34],
          [c + ROAD_HALF + 16, c + ROAD_HALF + 16, c - ROAD_HALF - 34, c - ROAD_HALF - 34],
        ];
        blocks.forEach(([bx, by, bw, bh], idx) => {
          ctx.fillStyle = '#0f1526';
          ctx.strokeStyle = '#1b243f';
          ctx.lineWidth = 1.5;
          drawRoundedRect(ctx, bx, by, bw, bh, 14);
          ctx.fill();
          ctx.stroke();

          if (idx === 0) {
            // North park / civic plaza structures above T-junction
            ctx.fillStyle = '#131b31';
            drawRoundedRect(ctx, bx + 28, by + 28, 200, bh - 56, 10);
            ctx.fill();
            drawRoundedRect(ctx, bx + 258, by + 28, 240, bh - 56, 10);
            ctx.fill();
            drawRoundedRect(ctx, bx + 528, by + 28, bw - 556, bh - 56, 10);
            ctx.fill();
            ctx.fillStyle = 'rgba(16, 185, 129, 0.09)';
            ctx.beginPath();
            ctx.arc(c, by + bh * 0.5, 42, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
            ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('CLOSED NORTH EDGE · T-JUNCTION', c, by + bh - 18);
          } else {
            ctx.fillStyle = '#131b31';
            drawRoundedRect(ctx, bx + 22, by + 22, bw * 0.44, bh * 0.36, 8);
            ctx.fill();
            drawRoundedRect(ctx, bx + bw * 0.56, by + 22, bw * 0.34, bh * 0.46, 8);
            ctx.fill();
            drawRoundedRect(ctx, bx + 22, by + bh * 0.64, bw * 0.38, bh * 0.24, 8);
            ctx.fill();
            ctx.fillStyle = 'rgba(16, 185, 129, 0.08)';
            ctx.beginPath();
            ctx.arc(bx + bw * 0.72, by + bh * 0.78, 18, 0, Math.PI * 2);
            ctx.fill();
          }
        });
      } else {
        const quadrants = [
          [18, 18, c - ROAD_HALF - 34, c - ROAD_HALF - 34],
          [c + ROAD_HALF + 16, 18, c - ROAD_HALF - 34, c - ROAD_HALF - 34],
          [18, c + ROAD_HALF + 16, c - ROAD_HALF - 34, c - ROAD_HALF - 34],
          [c + ROAD_HALF + 16, c + ROAD_HALF + 16, c - ROAD_HALF - 34, c - ROAD_HALF - 34],
        ];
        quadrants.forEach(([qx, qy, qw, qh]) => {
          ctx.fillStyle = '#0f1526';
          ctx.strokeStyle = '#1b243f';
          ctx.lineWidth = 1.5;
          drawRoundedRect(ctx, qx, qy, qw, qh, 14);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#131b31';
          drawRoundedRect(ctx, qx + 22, qy + 22, qw * 0.44, qh * 0.36, 8);
          ctx.fill();
          drawRoundedRect(ctx, qx + qw * 0.56, qy + 22, qw * 0.34, qh * 0.46, 8);
          ctx.fill();
          drawRoundedRect(ctx, qx + 22, qy + qh * 0.64, qw * 0.38, qh * 0.24, 8);
          ctx.fill();
          ctx.fillStyle = 'rgba(16, 185, 129, 0.08)';
          ctx.beginPath();
          ctx.arc(qx + qw * 0.72, qy + qh * 0.78, 18, 0, Math.PI * 2);
          ctx.fill();
        });
      }

      // 2. Sidewalk aprons around roads
      ctx.fillStyle = '#1a2238';
      if (isTJunction) {
        // Horizontal full width + South vertical arm only
        ctx.fillRect(0, c - ROAD_HALF - 8, WORLD_SIZE, (ROAD_HALF + 8) * 2);
        ctx.fillRect(c - ROAD_HALF - 8, c - ROAD_HALF - 8, (ROAD_HALF + 8) * 2, WORLD_SIZE - (c - ROAD_HALF - 8));
      } else {
        ctx.fillRect(c - ROAD_HALF - 8, 0, (ROAD_HALF + 8) * 2, WORLD_SIZE);
        ctx.fillRect(0, c - ROAD_HALF - 8, WORLD_SIZE, (ROAD_HALF + 8) * 2);
      }

      // 3. Asphalt roads
      ctx.fillStyle = '#171c28';
      if (isTJunction) {
        ctx.fillRect(0, c - ROAD_HALF, WORLD_SIZE, ROAD_HALF * 2);
        ctx.fillRect(c - ROAD_HALF, c - ROAD_HALF, ROAD_HALF * 2, WORLD_SIZE - (c - ROAD_HALF));
      } else {
        ctx.fillRect(c - ROAD_HALF, 0, ROAD_HALF * 2, WORLD_SIZE);
        ctx.fillRect(0, c - ROAD_HALF, WORLD_SIZE, ROAD_HALF * 2);
      }

      // Solid top curb along North edge of T-Junction
      if (isTJunction) {
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(0, c - ROAD_HALF);
        ctx.lineTo(WORLD_SIZE, c - ROAD_HALF);
        ctx.stroke();
      }

      // Central intersection box slightly darker matte asphalt
      ctx.fillStyle = '#131723';
      ctx.fillRect(c - ROAD_HALF, c - ROAD_HALF, ROAD_HALF * 2, ROAD_HALF * 2);

      // Subtle guide box outline in intersection center
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
      ctx.lineWidth = 1;
      ctx.strokeRect(c - ROAD_HALF, c - ROAD_HALF, ROAD_HALF * 2, ROAD_HALF * 2);

      // 4. Congestion heat strips along active approach curbs
      for (const dir of activeDirs) {
        const meta = getCongestionMeta(ix.roadMetrics[dir].congestion);
        ctx.fillStyle = meta.color;
        ctx.globalAlpha = 0.65;
        if (dir === 'N') ctx.fillRect(c - ROAD_HALF - 5, 0, 4, STOP_LINE_S);
        if (dir === 'S') ctx.fillRect(c + ROAD_HALF + 1, WORLD_SIZE - STOP_LINE_S, 4, STOP_LINE_S);
        if (dir === 'E') ctx.fillRect(WORLD_SIZE - STOP_LINE_S, c - ROAD_HALF - 5, STOP_LINE_S, 4);
        if (dir === 'W') ctx.fillRect(0, c + ROAD_HALF + 1, STOP_LINE_S, 4);
        ctx.globalAlpha = 1;
      }

      // 5. Yellow double center dividers
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.68)';
      ctx.lineWidth = 2;
      const vertStarts = isTJunction ? [WORLD_SIZE - STOP_LINE_S] : [0, WORLD_SIZE - STOP_LINE_S];
      vertStarts.forEach((startY) => {
        const endY = startY === 0 ? STOP_LINE_S : WORLD_SIZE;
        ctx.beginPath();
        ctx.moveTo(c - 2.5, startY);
        ctx.lineTo(c - 2.5, endY);
        ctx.moveTo(c + 2.5, startY);
        ctx.lineTo(c + 2.5, endY);
        ctx.stroke();
      });
      [0, WORLD_SIZE - STOP_LINE_S].forEach((startX) => {
        const endX = startX === 0 ? STOP_LINE_S : WORLD_SIZE;
        ctx.beginPath();
        ctx.moveTo(startX, c - 2.5);
        ctx.lineTo(endX, c - 2.5);
        ctx.moveTo(startX, c + 2.5);
        ctx.lineTo(endX, c + 2.5);
        ctx.stroke();
      });

      // 6. Dashed white lane markings
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.34)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([16, 14]);
      [c - LANE_WIDTH, c + LANE_WIDTH].forEach((lx) => {
        ctx.beginPath();
        if (!isTJunction) {
          ctx.moveTo(lx, 0);
          ctx.lineTo(lx, STOP_LINE_S - 8);
        }
        ctx.moveTo(lx, WORLD_SIZE - STOP_LINE_S + 8);
        ctx.lineTo(lx, WORLD_SIZE);
        ctx.stroke();
      });
      [c - LANE_WIDTH, c + LANE_WIDTH].forEach((ly) => {
        ctx.beginPath();
        ctx.moveTo(0, ly);
        ctx.lineTo(STOP_LINE_S - 8, ly);
        ctx.moveTo(WORLD_SIZE - STOP_LINE_S + 8, ly);
        ctx.lineTo(WORLD_SIZE, ly);
        ctx.stroke();
      });
      ctx.setLineDash([]);

      // 7. Crosswalk zebra stripes & solid white stop lines
      ctx.fillStyle = 'rgba(226, 232, 240, 0.32)';
      for (let offset = -ROAD_HALF + 10; offset <= ROAD_HALF - 18; offset += 16) {
        if (!isTJunction) {
          ctx.fillRect(c + offset, c - ROAD_HALF - 12, 9, 12); // N
        }
        ctx.fillRect(c + offset, c + ROAD_HALF, 9, 12); // S
        ctx.fillRect(c - ROAD_HALF - 12, c + offset, 12, 9); // W
        ctx.fillRect(c + ROAD_HALF, c + offset, 12, 9); // E
      }

      ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      if (!isTJunction) {
        ctx.moveTo(c - ROAD_HALF + 4, STOP_LINE_S);
        ctx.lineTo(c - 4, STOP_LINE_S);
      }
      ctx.moveTo(c + 4, WORLD_SIZE - STOP_LINE_S);
      ctx.lineTo(c + ROAD_HALF - 4, WORLD_SIZE - STOP_LINE_S);
      ctx.moveTo(WORLD_SIZE - STOP_LINE_S, c - ROAD_HALF + 4);
      ctx.lineTo(WORLD_SIZE - STOP_LINE_S, c - 4);
      ctx.moveTo(STOP_LINE_S, c + 4);
      ctx.lineTo(STOP_LINE_S, c + ROAD_HALF - 4);
      ctx.stroke();

      // 8. Painted directional lane arrows on inbound lanes
      const drawArrow = (x: number, y: number, angle: number) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        ctx.fillStyle = 'rgba(226, 232, 240, 0.25)';
        ctx.beginPath();
        ctx.moveTo(11, 0);
        ctx.lineTo(1, -7);
        ctx.lineTo(1, -2.5);
        ctx.lineTo(-11, -2.5);
        ctx.lineTo(-11, 2.5);
        ctx.lineTo(1, 2.5);
        ctx.lineTo(1, 7);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      };
      if (!isTJunction) {
        drawArrow(c - 21, 165, Math.PI / 2);
        drawArrow(c - 63, 165, Math.PI / 2);
      }
      drawArrow(c + 21, 635, -Math.PI / 2);
      drawArrow(c + 63, 635, -Math.PI / 2);
      drawArrow(635, c - 21, Math.PI);
      drawArrow(635, c - 63, Math.PI);
      drawArrow(165, c + 21, 0);
      drawArrow(165, c + 63, 0);

      // 9. Active incidents & barricades
      for (const inc of ix.incidents) {
        if (!inc.active || !activeDirs.includes(inc.direction)) continue;
        const pt = getIncidentWorldPoint(inc.direction, inc.type);
        const pulse = 0.5 + 0.5 * Math.sin(t * 8);

        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.fillStyle = `rgba(239, 68, 68, ${0.18 + pulse * 0.2})`;
        if (inc.type === 'blockage') {
          if (inc.direction === 'N' || inc.direction === 'S') {
            ctx.fillRect(-ROAD_HALF * 0.48, -16, ROAD_HALF * 0.96, 32);
          } else {
            ctx.fillRect(-16, -ROAD_HALF * 0.48, 32, ROAD_HALF * 0.96);
          }
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, 22, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = inc.type === 'blockage' ? '#ef4444' : '#f97316';
        ctx.beginPath();
        ctx.moveTo(0, -11);
        ctx.lineTo(12, 9);
        ctx.lineTo(-12, 9);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#090b14';
        ctx.font = '800 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('!', 0, 6.5);
        ctx.restore();
      }

      // 10. Emergency corridor highlight wave along W->E spine OR preemption glow on Ambulance approach
      if (ix.signal.emergencyOverride && ix.signal.emergencyDirection) {
        const emDir = ix.signal.emergencyDirection;
        const wave = 0.1 + 0.09 * Math.sin(t * 10);
        const isGreen = ix.signal.lights[emDir] === 'green';
        ctx.fillStyle = isGreen
          ? `rgba(16, 185, 129, ${wave + 0.06})`
          : `rgba(239, 68, 68, ${wave + 0.05})`;
        if (emDir === 'N') ctx.fillRect(c - ROAD_HALF, 0, ROAD_HALF, STOP_LINE_S);
        if (emDir === 'S') ctx.fillRect(c, WORLD_SIZE - STOP_LINE_S, ROAD_HALF, STOP_LINE_S);
        if (emDir === 'E') ctx.fillRect(WORLD_SIZE - STOP_LINE_S, c - ROAD_HALF, STOP_LINE_S, ROAD_HALF);
        if (emDir === 'W') ctx.fillRect(0, c, STOP_LINE_S, ROAD_HALF);
      }

      // 11. Draw all vehicles
      for (const v of ix.vehicles) {
        drawVehicle(ctx, v, t, junctionType);
      }

      // 12. Draw floating vehicle labels above all vehicles (non-emergency first, emergency/ambulance on top!)
      if (showLabels) {
        const normalVehicles = ix.vehicles.filter((v) => !isEmergencyVehicle(v.type));
        const emergencyVehicles = ix.vehicles.filter((v) => isEmergencyVehicle(v.type));
        for (const v of normalVehicles) {
          drawVehicleLabel(ctx, v, t, junctionType, compact);
        }
        for (const v of emergencyVehicles) {
          drawVehicleLabel(ctx, v, t, junctionType, compact);
        }
      }

      // 13. Draw signal heads ONLY for active roads
      if (!isTJunction) {
        drawSignalHead(ctx, c - ROAD_HALF - 26, c - ROAD_HALF - 22, ix.signal.lights.N, ix.signal.timer, 'N', true);
      }
      drawSignalHead(ctx, c + ROAD_HALF + 26, c + ROAD_HALF + 22, ix.signal.lights.S, ix.signal.timer, 'S', true);
      drawSignalHead(ctx, c + ROAD_HALF + 22, c - ROAD_HALF - 26, ix.signal.lights.E, ix.signal.timer, 'E', false);
      drawSignalHead(ctx, c - ROAD_HALF - 22, c + ROAD_HALF + 26, ix.signal.lights.W, ix.signal.timer, 'W', false);

      // 14. Road labels & live vehicle counters in clean off-road corner plates
      if (!compact) {
        const allLabels: { dir: 'N' | 'S' | 'E' | 'W'; x: number; y: number; text: string }[] = [
          { dir: 'N', x: c - ROAD_HALF - 96, y: 46, text: 'NORTH' },
          { dir: 'S', x: c + ROAD_HALF + 96, y: WORLD_SIZE - 46, text: 'SOUTH' },
          { dir: 'E', x: WORLD_SIZE - 88, y: c - ROAD_HALF - 38, text: 'EAST' },
          { dir: 'W', x: 88, y: c + ROAD_HALF + 38, text: 'WEST' },
        ];
        const visibleLabels = allLabels.filter((item) => activeDirs.includes(item.dir));

        for (const item of visibleLabels) {
          const m = ix.roadMetrics[item.dir];
          const meta = getCongestionMeta(m.congestion);
          const isEmDir = ix.signal.emergencyOverride && ix.signal.emergencyDirection === item.dir;
          ctx.save();
          ctx.fillStyle = 'rgba(11, 15, 27, 0.92)';
          ctx.strokeStyle = isEmDir ? '#ef4444' : m.blocked ? '#ef4444' : '#253052';
          ctx.lineWidth = isEmDir ? 2 : 1.2;
          drawRoundedRect(ctx, item.x - 62, item.y - 22, 124, 44, 8);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = isEmDir ? '#fca5a5' : '#e2e8f0';
          ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(item.text, item.x - 52, item.y - 6);

          ctx.fillStyle = isEmDir ? '#ef4444' : meta.color;
          ctx.font = '600 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'right';
          ctx.fillText(isEmDir ? 'PRIORITY' : m.blocked ? 'BLOCKED' : `${m.density}%`, item.x + 52, item.y - 6);

          ctx.fillStyle = '#94a3b8';
          ctx.font = '500 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          ctx.fillText(`Veh: ${m.totalVehicles}`, item.x - 52, item.y + 11);
          ctx.textAlign = 'right';
          ctx.fillText(`Wait: ${m.waitingVehicles}`, item.x + 52, item.y + 11);
          ctx.restore();
        }
      }

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [manager, compact]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="intersection-canvas"
      className={`w-full aspect-square block rounded-xl border border-[#1e2640] bg-[#0b0f1b] ${className}`}
      aria-label="Live traffic intersection simulation canvas"
    />
  );
}
