export type NavSectionId =
  | 'overview'
  | 'simulation'
  | 'monitoring'
  | 'signals'
  | 'emergency'
  | 'incidents'
  | 'intersections'
  | 'analytics'
  | 'prediction'
  | 'assistant'
  | 'video'
  | 'settings';

export interface NavItem {
  id: NavSectionId;
  label: string;
  shortLabel: string;
  group: 'Operations' | 'Intelligence' | 'System';
}

export const NAV_ITEMS: readonly NavItem[] = [
  { id: 'overview', label: 'Overview Dashboard', shortLabel: 'Overview', group: 'Operations' },
  { id: 'simulation', label: 'Live Traffic Simulation', shortLabel: 'Simulation', group: 'Operations' },
  { id: 'monitoring', label: 'Traffic Monitoring', shortLabel: 'Monitoring', group: 'Operations' },
  { id: 'signals', label: 'Adaptive Signal Control', shortLabel: 'Signal Control', group: 'Operations' },
  { id: 'emergency', label: 'Emergency Management', shortLabel: 'Emergency', group: 'Operations' },
  { id: 'incidents', label: 'Incident Management', shortLabel: 'Incidents', group: 'Operations' },
  { id: 'intersections', label: 'City Intersections', shortLabel: 'Intersections', group: 'Operations' },
  { id: 'analytics', label: 'Traffic Analytics', shortLabel: 'Analytics', group: 'Intelligence' },
  { id: 'prediction', label: 'Traffic Prediction', shortLabel: 'Prediction', group: 'Intelligence' },
  { id: 'assistant', label: 'AI Traffic Assistant', shortLabel: 'AI Assistant', group: 'Intelligence' },
  { id: 'video', label: 'Video Monitoring', shortLabel: 'Video Feed', group: 'System' },
  { id: 'settings', label: 'System Settings', shortLabel: 'Settings', group: 'System' },
];
