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
  SlidersHorizontal,
  Archive,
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
    uiMode,
    setUiMode,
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

  const coreItems: NavItem[] = [
    { id: 'overview', label: 'Home', icon: LayoutDashboard },
    {
      id: 'recommendations',
      label: 'Clean Up',
      icon: Sparkles,
      badge: actionableHogs + suggestions.length,
    },
    { id: 'compressor', label: 'Lossless Shrink', icon: Archive },
    { id: 'explorer', label: 'Storage Map', icon: FolderTree },
    { id: 'duplicates', label: 'Duplicates', icon: Copy, badge: duplicates.length },
    {
      id: 'applications',
      label: 'Installed Apps',
      icon: Layers,
      badge: installedSoftware.length,
    },
    { id: 'recovery', label: 'Undo & History', icon: RotateCcw },
  ];

  const proItems: NavItem[] = [
    { id: 'drive_advisor', label: 'Move to Another Drive', icon: Compass },
    { id: 'developer', label: 'Developer Caches', icon: Code2 },
    { id: 'system_health', label: 'System Health', icon: Activity },
    { id: 'privacy', label: 'Privacy & Safety', icon: Lock },
    { id: 'reports', label: 'Reports', icon: FileBarChart },
  ];

  const systemItems: NavItem[] = [
    ...(selectedPlanItems.length > 0
      ? [
          {
            id: 'review_plan' as AppView,
            label: 'Selected to Clean',
            icon: ClipboardCheck,
            badge: selectedPlanItems.length,
          },
        ]
      : []),
    { id: 'settings', label: 'Settings', icon: Settings },
    { id: 'help', label: 'Help & Guide', icon: HelpCircle },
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
              v0.3.0
            </span>
          </div>
          <p className="text-[11px] text-text-muted leading-none mt-0.5 truncate">
            Free up space safely
          </p>
        </div>
      </div>

      {/* Simple / Pro Mode Switcher */}
      <div className="px-3 pt-3 pb-1">
        <div
          className="grid grid-cols-2 p-1 rounded-input bg-surface-raised border border-border text-[11px] font-semibold"
          role="group"
          aria-label="Interface Mode"
        >
          <button
            type="button"
            onClick={() => setUiMode('simple')}
            className={`py-1 rounded-md transition-colors cursor-pointer ${
              uiMode === 'simple'
                ? 'bg-accent text-accent-contrast shadow-sm'
                : 'text-text-muted hover:text-text'
            }`}
          >
            Simple
          </button>
          <button
            type="button"
            onClick={() => setUiMode('pro')}
            className={`py-1 rounded-md transition-colors cursor-pointer ${
              uiMode === 'pro'
                ? 'bg-accent text-accent-contrast shadow-sm'
                : 'text-text-muted hover:text-text'
            }`}
          >
            Pro Tools
          </button>
        </div>
      </div>

      {/* Nav List */}
      <nav className="flex-1 px-3 py-3 space-y-5 overflow-y-auto">
        <div className="space-y-1">
          <div className="text-[10px] font-bold text-text-muted uppercase tracking-wider px-3 mb-1.5">
            Essentials
          </div>
          {coreItems.map(renderNavButton)}
        </div>

        {uiMode === 'pro' ? (
          <div className="space-y-1">
            <div className="text-[10px] font-bold text-text-muted uppercase tracking-wider px-3 mb-1.5">
              Power &amp; Developer
            </div>
            {proItems.map(renderNavButton)}
          </div>
        ) : (
          <div className="px-1">
            <button
              type="button"
              onClick={() => setUiMode('pro')}
              className="w-full flex items-center justify-between px-3 py-2 rounded-input border border-dashed border-border text-[11px] text-text-muted hover:text-text hover:border-accent/40 hover:bg-surface-raised/60 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <SlidersHorizontal className="w-3.5 h-3.5 text-accent" />
                <span>More Tools (5)</span>
              </span>
              <span className="text-[10px] font-semibold text-accent">Pro</span>
            </button>
          </div>
        )}

        <div className="space-y-1">
          <div className="text-[10px] font-bold text-text-muted uppercase tracking-wider px-3 mb-1.5">
            App
          </div>
          {systemItems.map(renderNavButton)}
        </div>
      </nav>

      {/* Privacy guarantee badge */}
      <div className="p-3 border-t border-border">
        <div className="p-2.5 rounded-input bg-surface-raised border border-border/70 text-[11px] text-text-muted flex flex-col gap-1">
          <div className="flex items-center gap-1.5 text-success font-medium text-[11px]">
            <span className="w-1.5 h-1.5 rounded-full bg-success"></span>
            100% Offline &amp; Safe
          </div>
          <span>Everything stays on your PC. Important files are protected.</span>
        </div>
      </div>
    </aside>
  );
};
