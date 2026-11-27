import React from 'react';
import { useAppStore, type AppView } from '../../stores/appStore';
import {
  LayoutDashboard,
  Sparkles,
  Copy,
  ClipboardCheck,
  RotateCcw,
  Settings,
  HelpCircle,
  FolderTree,
  Layers,
  Compass,
  Activity,
  Code2,
  FileBarChart,
  Lock,
} from 'lucide-react';

interface NavItem {
  id: AppView;
  label: string;
  icon: React.ElementType;
  badge?: number;
}

export const Sidebar: React.FC = () => {
  const {
    activeView,
    setActiveView,
    suggestions,
    duplicates,
    selectedPlanItems,
    auditReport,
    installedSoftware,
  } = useAppStore();

  const actionableHogs =
    auditReport?.space_hogs.filter(
      (h) => h.tier === 'immediate' || h.tier === 'medium_term'
    ).length || 0;

  const primaryItems: NavItem[] = [
    { id: 'overview', label: 'Home and Audit', icon: LayoutDashboard },
    { id: 'drive_advisor', label: 'Smart Drive Advisor', icon: Compass },
    {
      id: 'recommendations',
      label: 'Clean Up Hub',
      icon: Sparkles,
      badge: actionableHogs + suggestions.length,
    },
    {
      id: 'applications',
      label: 'Installed Apps',
      icon: Layers,
      badge: installedSoftware.length,
    },
    { id: 'explorer', label: 'Storage Map', icon: FolderTree },
    { id: 'duplicates', label: 'Duplicate Files', icon: Copy, badge: duplicates.length },
    { id: 'developer', label: 'Developer Toolbox', icon: Code2 },
    { id: 'system_health', label: 'System Health', icon: Activity },
  ];

  const utilityItems: NavItem[] = [
    {
      id: 'review_plan',
      label: 'Review Trash Plan',
      icon: ClipboardCheck,
      badge: selectedPlanItems.length,
    },
    { id: 'recovery', label: 'Restore and History', icon: RotateCcw },
    { id: 'privacy', label: 'Privacy Center', icon: Lock },
    { id: 'reports', label: 'Reports Center', icon: FileBarChart },
    { id: 'settings', label: 'Settings and Schedule', icon: Settings },
    { id: 'help', label: 'Help and Guide', icon: HelpCircle },
  ];

  const renderNavButton = (item: NavItem) => {
    const Icon = item.icon;
    const isActive =
      activeView === item.id ||
      (item.id === 'recovery' && activeView === 'history');

    return (
      <button
        key={item.id}
        type="button"
        onClick={() => setActiveView(item.id)}
        className={`w-full flex items-center justify-between px-3 py-2 rounded-input text-xs font-medium transition-colors focus:outline-none cursor-pointer ${
          isActive
            ? 'bg-accent text-accent-contrast shadow-sm'
            : 'text-text hover:bg-surface-raised hover:text-text'
        }`}
      >
        <div className="flex items-center gap-2.5 truncate">
          <Icon
            className={`w-4 h-4 shrink-0 ${
              isActive ? 'text-accent-contrast' : 'text-text-muted'
            }`}
          />
          <span className="truncate">{item.label}</span>
        </div>
        {item.badge !== undefined && item.badge > 0 && (
          <span
            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md shrink-0 ${
              isActive
                ? 'bg-accent-contrast/20 text-accent-contrast'
                : 'bg-surface-raised text-text-muted border border-border'
            }`}
          >
            {item.badge}
          </span>
        )}
      </button>
    );
  };

  return (
    <aside className="w-[244px] h-screen bg-surface border-r border-border flex flex-col shrink-0 select-none">
      {/* Brand Header */}
      <div className="h-16 px-5 border-b border-border flex items-center gap-3">
        <img
          src="/logo.png"
          alt="Cleora Logo"
          className="w-9 h-9 rounded-card object-contain shrink-0"
        />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h1 className="font-bold text-sm tracking-tight text-text">Cleora</h1>
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-accent/10 text-accent whitespace-nowrap shrink-0">
              v0.1.0
            </span>
          </div>
          <p className="text-[11px] text-text-muted leading-none mt-0.5 truncate">
            See what fills your disk
          </p>
        </div>
      </div>

      {/* Nav List */}
      <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
        <div className="space-y-1">
          <div className="text-[10px] font-bold text-text-muted uppercase tracking-wider px-3 mb-1.5">
            Storage Advisor
          </div>
          {primaryItems.map(renderNavButton)}
        </div>

        <div className="space-y-1">
          <div className="text-[10px] font-bold text-text-muted uppercase tracking-wider px-3 mb-1.5">
            Safety and System
          </div>
          {utilityItems.map(renderNavButton)}
        </div>
      </nav>

      {/* Privacy guarantee badge */}
      <div className="p-3 border-t border-border">
        <div className="p-2.5 rounded-input bg-surface-raised border border-border/70 text-[11px] text-text-muted flex flex-col gap-1">
          <div className="flex items-center gap-1.5 text-success font-medium text-[11px]">
            <span className="w-1.5 h-1.5 rounded-full bg-success"></span>
            Offline and Safe
          </div>
          <span>100% local scan. Protected Git and OS files.</span>
        </div>
      </div>
    </aside>
  );
};
