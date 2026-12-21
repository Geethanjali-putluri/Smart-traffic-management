import { Siren } from 'lucide-react';
import { DIRECTION_LABELS, type Direction } from '../engine/types';

interface EmergencyPreemptionBannerProps {
  direction: Direction;
  intersectionName?: string;
  stage?: 'green' | 'yellow' | 'all_red';
  compact?: boolean;
}

export function EmergencyPreemptionBanner({
  direction,
  intersectionName,
  stage,
  compact = false,
}: EmergencyPreemptionBannerProps) {
  return (
    <div
      role="alert"
      data-testid="emergency-preemption-banner"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/60 bg-red-500/15 animate-pulse ${
        compact ? 'px-3.5 py-2.5' : 'px-4 py-3'
      }`}
    >
      <div className="flex items-center gap-2.5 text-red-100">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-red-500/25 border border-red-400/60">
          <Siren className="h-4 w-4 text-red-300" />
        </span>
        <span className={`${compact ? 'text-xs' : 'text-sm'} font-bold tracking-tight`}>
          EMERGENCY PREEMPTION ACTIVE — Fast GREEN for {DIRECTION_LABELS[direction]} (Ambulance detected)
          {intersectionName ? (
            <span className="ml-1.5 font-normal text-red-200">· {intersectionName}</span>
          ) : null}
        </span>
      </div>
      {stage && (
        <span className="rounded-md border border-red-400/40 bg-red-950/60 px-2 py-0.5 font-mono text-[11px] font-semibold uppercase text-red-200 whitespace-nowrap">
          {stage === 'yellow' ? 'Fast Yellow (2s)' : 'Priority Green Hold'}
        </span>
      )}
    </div>
  );
}
