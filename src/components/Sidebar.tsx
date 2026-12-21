import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bot,
  Camera,
  Cpu,
  Gauge,
  LayoutDashboard,
  MapPin,
  Settings,
  Siren,
  TrendingUp,
  X,
} from 'lucide-react';
import { NAV_ITEMS, type NavSectionId } from '../types/nav';

interface SidebarProps {
  active: NavSectionId;
  onSelect: (id: NavSectionId) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  emergencyCount: number;
  incidentCount: number;
  preemptionActive?: boolean;
}

const ICONS: Record<NavSectionId, React.ComponentType<{ className?: string }>> = {
  overview: LayoutDashboard,
  simulation: Activity,
  monitoring: Gauge,
  signals: Cpu,
  emergency: Siren,
  incidents: AlertTriangle,
  intersections: MapPin,
  analytics: BarChart3,
  prediction: TrendingUp,
  assistant: Bot,
  video: Camera,
  settings: Settings,
};

export function Sidebar({
  active,
  onSelect,
  mobileOpen,
  onCloseMobile,
  emergencyCount,
  incidentCount,
  preemptionActive = false,
}: SidebarProps) {
  const groups: ('Operations' | 'Intelligence' | 'System')[] = ['Operations', 'Intelligence', 'System'];

  const renderContent = () => (
    <div className="flex h-full flex-col bg-[#0c0f1d] border-r border-[#1e2640]">
      <div className="flex items-center justify-between px-5 py-4 border-b border-[#1e2640]">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="h-7 w-7 rounded-lg bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center">
              <Activity className="h-4 w-4 text-cyan-400" />
            </div>
            <span className="font-semibold text-[15px] tracking-tight text-slate-100 whitespace-nowrap">
              SMARTFLOW AI
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-400 whitespace-nowrap">
            Innovision AP 2026 · Smart Governance
          </p>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Main navigation">
        {groups.map((group) => (
          <div key={group}>
            <div className="px-2.5 pb-1.5 text-[11px] font-medium text-slate-500">
              {group}
            </div>
            <ul className="space-y-0.5">
              {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
                const Icon = ICONS[item.id];
                const isActive = active === item.id;
                const showAlertCount =
                  (item.id === 'emergency' && emergencyCount > 0) ||
                  (item.id === 'incidents' && incidentCount > 0);
                const countVal = item.id === 'emergency' ? emergencyCount : incidentCount;

                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(item.id);
                        onCloseMobile();
                      }}
                      className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-cyan-500/12 text-cyan-300 border border-cyan-500/25'
                          : 'text-slate-300 hover:bg-[#151a2e] hover:text-white border border-transparent'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            isActive ? 'text-cyan-400' : 'text-slate-400'
                          }`}
                        />
                        <span className="truncate">{item.shortLabel}</span>
                      </span>
                      {item.id === 'emergency' && preemptionActive ? (
                        <span
                          data-testid="sidebar-preemption-badge"
                          className="flex items-center gap-1 rounded-full bg-red-500/25 border border-red-400/60 px-1.5 py-0.5 text-[10px] font-bold uppercase text-red-300 animate-pulse"
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-red-400" />
                          <span>Alert</span>
                        </span>
                      ) : item.id === 'signals' && preemptionActive ? (
                        <span
                          className="h-2 w-2 rounded-full bg-red-500 animate-pulse shrink-0"
                          aria-label="Emergency preemption active"
                        />
                      ) : showAlertCount ? (
                        <span className="font-mono tabular-nums text-[11px] font-semibold text-red-400">
                          {countVal}
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-[#1e2640] px-5 py-3.5 text-[11px] text-slate-400">
        Traffic Control Centre
        <span className="mx-1.5 text-slate-600">·</span>
        3 Virtual Nodes
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[240px] shrink-0 h-screen sticky top-0">
        {renderContent()}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[256px] max-w-[82vw] h-full shadow-2xl">
            {renderContent()}
          </aside>
        </div>
      )}
    </>
  );
}
