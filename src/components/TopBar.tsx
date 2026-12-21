import { Menu, Pause, Play, RotateCcw } from 'lucide-react';
import { type IntersectionState, formatClock } from '../engine/types';
import { NAV_ITEMS, type NavSectionId } from '../types/nav';

interface TopBarProps {
  activeSection: NavSectionId;
  intersections: IntersectionState[];
  activeIntersectionId: string;
  onSelectIntersection: (id: string) => void;
  running: boolean;
  simTime: number;
  simSpeed: number;
  onToggleRunning: () => void;
  onReset: () => void;
  onOpenMobileMenu: () => void;
}

export function TopBar({
  activeSection,
  intersections,
  activeIntersectionId,
  onSelectIntersection,
  running,
  simTime,
  simSpeed,
  onToggleRunning,
  onReset,
  onOpenMobileMenu,
}: TopBarProps) {
  const navMeta = NAV_ITEMS.find((n) => n.id === activeSection);

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[#1e2640] bg-[#0b0e19]/95 backdrop-blur-md px-4 sm:px-6 h-15">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden rounded-lg border border-[#1e2640] bg-[#101423] p-2 text-slate-300 hover:text-white"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="min-w-0">
          <h1 className="text-[15px] sm:text-base font-semibold text-slate-100 truncate">
            {navMeta?.label ?? 'Overview Dashboard'}
          </h1>
        </div>

        <span className="hidden md:inline text-slate-600">·</span>

        <div className="hidden md:flex items-center gap-2 text-xs text-slate-400 whitespace-nowrap shrink-0">
          <span className="font-mono tabular-nums text-slate-200">{formatClock(simTime)}</span>
          <span className="text-slate-600">·</span>
          <span className="font-mono tabular-nums">{simSpeed.toFixed(1)}×</span>
          <span className="text-slate-600">·</span>
          <span className={running ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
            {running ? 'Running' : 'Paused'}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <label htmlFor="intersection-select" className="sr-only">
          Active intersection
        </label>
        <select
          id="intersection-select"
          value={activeIntersectionId}
          onChange={(e) => onSelectIntersection(e.target.value)}
          className="hidden sm:block rounded-lg border border-[#1e2640] bg-[#101423] px-3 py-1.5 text-xs font-medium text-slate-200 focus:border-cyan-500/60 focus:outline-none cursor-pointer"
        >
          {intersections.map((ix) => (
            <option key={ix.id} value={ix.id} className="bg-[#101423] text-slate-100">
              {ix.id} — {ix.name}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={onReset}
          aria-label="Reset simulation"
          className="rounded-lg border border-[#1e2640] bg-[#101423] p-2 text-slate-300 hover:border-slate-600 hover:text-white transition-colors cursor-pointer"
          title="Reset simulation"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleRunning}
          className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            running
              ? 'bg-[#1a223b] text-slate-100 border border-[#2a3659] hover:bg-[#232d4d]'
              : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
          }`}
        >
          {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          <span>{running ? 'Pause' : 'Resume'}</span>
        </button>
      </div>
    </header>
  );
}
