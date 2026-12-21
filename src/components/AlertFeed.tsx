import { AlertTriangle, Info, ShieldAlert } from 'lucide-react';
import type { AlertItem } from '../engine/types';

interface AlertFeedProps {
  alerts: AlertItem[];
  maxItems?: number;
}

export function AlertFeed({ alerts, maxItems = 8 }: AlertFeedProps) {
  const visible = alerts.slice(0, maxItems);

  if (visible.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-[#243050] py-8 text-center text-xs text-slate-400">
        No alerts recorded yet. Start the simulation or dispatch an event.
      </div>
    );
  }

  return (
    <ul className="divide-y divide-[#1b233a]">
      {visible.map((alert) => {
        const Icon =
          alert.severity === 'critical'
            ? ShieldAlert
            : alert.severity === 'warning'
            ? AlertTriangle
            : Info;
        const iconColor =
          alert.severity === 'critical'
            ? 'text-red-400'
            : alert.severity === 'warning'
            ? 'text-amber-400'
            : 'text-cyan-400';

        return (
          <li key={alert.id} className="flex items-start gap-3 py-2.5 text-xs">
            <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${iconColor}`} />
            <div className="min-w-0 flex-1">
              <p className="text-slate-200 leading-relaxed">{alert.message}</p>
              <p className="mt-0.5 text-[11px] text-slate-500 font-mono tabular-nums">
                {alert.timestamp}
                <span className="mx-1.5">·</span>
                <span className="capitalize">{alert.category}</span>
                {alert.intersectionId && (
                  <>
                    <span className="mx-1.5">·</span>
                    <span>{alert.intersectionId}</span>
                  </>
                )}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
