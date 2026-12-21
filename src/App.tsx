import { useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { isEmergencyVehicle } from './engine/types';
import { useSimulation } from './hooks/useSimulation';
import type { NavSectionId } from './types/nav';
import { AnalyticsView } from './views/AnalyticsView';
import { AssistantView } from './views/AssistantView';
import { EmergencyView } from './views/EmergencyView';
import { IncidentsView } from './views/IncidentsView';
import { IntersectionsView } from './views/IntersectionsView';
import { MonitoringView } from './views/MonitoringView';
import { OverviewView } from './views/OverviewView';
import { PredictionView } from './views/PredictionView';
import { SettingsView } from './views/SettingsView';
import { SignalControlView } from './views/SignalControlView';
import { SimulationView } from './views/SimulationView';
import { VideoMonitoringView } from './views/VideoMonitoringView';

export default function App() {
  const { manager, snapshot } = useSimulation();
  const [activeSection, setActiveSection] = useState<NavSectionId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const emergencyCount = snapshot.intersections.reduce(
    (sum, ix) => sum + ix.vehicles.filter((v) => isEmergencyVehicle(v.type)).length,
    0,
  );
  const incidentCount = snapshot.intersections.reduce(
    (sum, ix) => sum + ix.incidents.filter((i) => i.active).length,
    0,
  );
  const preemptionActive = snapshot.intersections.some(
    (ix) => ix.signal.emergencyOverride && ix.signal.emergencyDirection !== null,
  );

  const renderSection = () => {
    switch (activeSection) {
      case 'overview':
        return <OverviewView manager={manager} snapshot={snapshot} onNavigate={setActiveSection} />;
      case 'simulation':
        return <SimulationView manager={manager} snapshot={snapshot} />;
      case 'monitoring':
        return <MonitoringView snapshot={snapshot} />;
      case 'signals':
        return <SignalControlView manager={manager} snapshot={snapshot} />;
      case 'emergency':
        return <EmergencyView manager={manager} snapshot={snapshot} />;
      case 'incidents':
        return <IncidentsView manager={manager} snapshot={snapshot} />;
      case 'intersections':
        return <IntersectionsView manager={manager} snapshot={snapshot} onNavigate={setActiveSection} />;
      case 'analytics':
        return <AnalyticsView snapshot={snapshot} />;
      case 'prediction':
        return <PredictionView manager={manager} snapshot={snapshot} />;
      case 'assistant':
        return <AssistantView snapshot={snapshot} />;
      case 'video':
        return <VideoMonitoringView />;
      case 'settings':
        return <SettingsView manager={manager} snapshot={snapshot} />;
      default:
        return <OverviewView manager={manager} snapshot={snapshot} onNavigate={setActiveSection} />;
    }
  };

  return (
    <div
      className="min-h-screen flex bg-[#090b14] text-slate-100"
      data-sim-running={snapshot.running ? 'true' : 'false'}
      data-active-section={activeSection}
    >
      <Sidebar
        active={activeSection}
        onSelect={setActiveSection}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        emergencyCount={emergencyCount + (snapshot.corridor.active ? 1 : 0)}
        incidentCount={incidentCount}
        preemptionActive={preemptionActive}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeSection={activeSection}
          intersections={snapshot.intersections}
          activeIntersectionId={snapshot.activeIntersectionId}
          onSelectIntersection={(id) => manager.setActiveIntersection(id)}
          running={snapshot.running}
          simTime={snapshot.activeIntersection.simTime}
          simSpeed={snapshot.config.simSpeed}
          onToggleRunning={() => manager.toggleRunning()}
          onReset={() => manager.reset(false)}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {renderSection()}
        </main>
      </div>
    </div>
  );
}
