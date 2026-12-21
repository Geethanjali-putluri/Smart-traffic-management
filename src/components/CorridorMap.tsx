import type { GreenCorridorState, IntersectionState } from '../engine/types';
import { getOverallTrafficStatus } from '../engine/trafficAnalysis';

interface CorridorMapProps {
  intersections: IntersectionState[];
  corridor: GreenCorridorState;
  activeIntersectionId: string;
  onSelectIntersection: (id: string) => void;
}

export function CorridorMap({
  intersections,
  corridor,
  activeIntersectionId,
  onSelectIntersection,
}: CorridorMapProps) {
  const xs = [130, 380, 630];
  const ambX = corridor.active ? 50 + corridor.progress * 660 : -100;

  return (
    <div className="rounded-xl border border-[#1e2640] bg-[#101423] p-4 sm:p-5 overflow-x-auto">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">
            Arterial Corridor Topology (INT-01 → INT-02 → INT-03)
          </h3>
          <p className="text-xs text-slate-400">
            {corridor.active
              ? 'Emergency Green Corridor wave synchronized westbound-to-eastbound.'
              : 'Click any intersection node to inspect its live signal and queue state.'}
          </p>
        </div>
        {corridor.active && (
          <span className="font-mono tabular-nums text-xs font-semibold text-emerald-400">
            Corridor progress {Math.round(corridor.progress * 100)}%
          </span>
        )}
      </div>

      <svg
        viewBox="0 0 760 200"
        className="w-full min-w-[540px] h-[190px] block"
        role="img"
        aria-label="Multi-intersection corridor schematic"
      >
        {/* Main arterial spine */}
        <rect x="20" y="76" width="720" height="48" rx="6" fill="#171e33" />
        <line
          x1="28"
          y1="100"
          x2="732"
          y2="100"
          stroke={corridor.active ? '#10b981' : '#334155'}
          strokeWidth={corridor.active ? 3 : 2}
          strokeDasharray={corridor.active ? '10 6' : '8 10'}
        />

        {/* Cross streets */}
        {xs.map((cx, i) => (
          <g key={intersections[i]?.id ?? i}>
            <rect x={cx - 18} y="16" width="36" height="168" rx="4" fill="#151c2e" />
            <line x1={cx} y1="22" x2={cx} y2="178" stroke="#283354" strokeWidth="1.5" strokeDasharray="6 6" />
          </g>
        ))}

        {/* Intersection nodes */}
        {intersections.map((ix, i) => {
          const cx = xs[i];
          const isSelected = ix.id === activeIntersectionId;
          const overall = getOverallTrafficStatus(ix.roadMetrics);
          const corridorNode = corridor.intersections[i];
          const lightW = ix.signal.lights.W;
          const lightColor =
            lightW === 'green' ? '#10b981' : lightW === 'yellow' ? '#f59e0b' : '#ef4444';

          const statusColor =
            corridor.active && corridorNode
              ? corridorNode.status === 'green_wave'
                ? '#10b981'
                : corridorNode.status === 'pre_clearing'
                ? '#22d3ee'
                : '#64748b'
              : overall.level === 'critical'
              ? '#ef4444'
              : overall.level === 'high'
              ? '#f97316'
              : overall.level === 'medium'
              ? '#f59e0b'
              : '#10b981';

          return (
            <g
              key={ix.id}
              transform={`translate(${cx}, 100)`}
              onClick={() => onSelectIntersection(ix.id)}
              className="cursor-pointer"
              role="button"
              tabIndex={0}
              aria-label={`Select intersection ${ix.id} ${ix.name}`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  onSelectIntersection(ix.id);
                }
              }}
            >
              <rect
                x="-30"
                y="-30"
                width="60"
                height="60"
                rx="10"
                fill="#0b0f1c"
                stroke={isSelected ? '#22d3ee' : statusColor}
                strokeWidth={isSelected ? 2.5 : 1.75}
              />
              <circle cx="0" cy="-6" r="8" fill={lightColor} />
              <text
                x="0"
                y="16"
                textAnchor="middle"
                fill="#e2e8f0"
                fontSize="10"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                {ix.id}
              </text>

              <text x="0" y="-44" textAnchor="middle" fill="#cbd5e1" fontSize="11.5" fontWeight="600">
                {ix.name}
              </text>
              <text
                x="0"
                y="50"
                textAnchor="middle"
                fill="#94a3b8"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {corridor.active && corridorNode
                  ? corridorNode.status === 'green_wave'
                    ? 'GREEN WAVE'
                    : corridorNode.status === 'pre_clearing'
                    ? `PRE-CLEAR ${corridorNode.etaSec}s`
                    : 'CLEARED'
                  : `${overall.avgDensity}% · ${ix.vehicles.length} veh`}
              </text>
            </g>
          );
        })}

        {/* Moving green corridor ambulance indicator rendered cleanly along top edge */}
        {corridor.active && (
          <g transform={`translate(${ambX}, 100)`} pointerEvents="none">
            <rect x="-15" y="-9" width="30" height="18" rx="4" fill="#f8fafc" stroke="#ef4444" strokeWidth="2" />
            <rect x="-4" y="-2" width="8" height="4" fill="#ef4444" />
            <rect x="-2" y="-4" width="4" height="8" fill="#ef4444" />
            <rect x="-42" y="64" width="84" height="18" rx="4" fill="#064e3b" stroke="#10b981" strokeWidth="1" />
            <text
              x="0"
              y="76"
              textAnchor="middle"
              fill="#6ee7b7"
              fontSize="9.5"
              fontWeight="700"
              fontFamily="JetBrains Mono, monospace"
            >
              {corridor.vehicleType.replace('_', ' ').toUpperCase()}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
