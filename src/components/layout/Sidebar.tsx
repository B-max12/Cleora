import React from 'react';
import { useAppStore, type AppView } from '../../stores/appStore';
import { useUpdateStore } from '../../stores/updateStore';
import { CleoraLogo } from '../common/CleoraLogo';
import {
  LayoutDashboard,
  Sparkles,
  Copy,
  ClipboardCheck,
  RotateCcw,
  Settings,
  HelpCircle,
  HeartHandshake,
  FolderTree,
  Layers,
  Compass,
  Activity,
  Code2,
  FileBarChart,
  Lock,
  SlidersHorizontal,
  Archive,
  PanelLeftClose,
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
    sidebarOpen,
    toggleSidebar,
    suggestions,
    duplicates,
    selectedPlanItems,
    auditReport,
    installedSoftware,
  } = useAppStore();
  const updateHasPending = useUpdateStore(
    (s) => Boolean(s.verifiedArtifact || s.availableRelease?.update_available)
  );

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
    {
      id: 'community',
      label: 'Community',
      icon: HeartHandshake,
      badge: updateHasPending ? 1 : undefined,
    },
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
        className={`w-full flex items-center justify-between px-3 py-2 rounded-input text-xs font-medium transition-all focus:outline-none cursor-pointer ${
          isActive
            ? 'glass-btn-primary font-semibold'
            : 'text-text hover:bg-surface-raised/65 hover:backdrop-blur-md border border-transparent hover:border-border/70'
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
                : 'glass-btn text-text-muted'
            }`}
          >
            {item.badge}
          </span>
        )}
      </button>
    );
  };

  return (
    <aside
      aria-hidden={!sidebarOpen}
      className={`h-screen glass-bar flex flex-col shrink-0 select-none transition-all duration-300 ease-out overflow-hidden ${
        sidebarOpen
          ? 'w-[254px] border-r opacity-100'
          : 'w-0 border-r-0 opacity-0 pointer-events-none'
      }`}
    >
      <div className="w-[254px] h-full flex flex-col">
        {/* Redesigned Brand Header with Clear Visible Logo + Collapse Toggle */}
        <div className="h-[68px] px-4 border-b border-border/60 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <CleoraLogo size={42} />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="font-extrabold text-[15px] tracking-tight text-text leading-none">
                  Cleora
                </h1>
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md glass-btn text-accent whitespace-nowrap shrink-0">
                  v0.5.0
                </span>
              </div>
              <p className="text-[11px] text-text-muted leading-none mt-1.5 truncate">
                Free up space safely
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleSidebar}
            title="Hide Sidebar (Ctrl+B)"
            aria-label="Hide sidebar"
            className="w-8 h-8 rounded-input glass-btn flex items-center justify-center text-text-muted hover:text-text shrink-0 cursor-pointer"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        </div>

        {/* Simple / Pro Mode Glass Switcher */}
        <div className="px-3 pt-3 pb-1">
          <div
            className="grid grid-cols-2 p-1 rounded-input glass-track text-[11px] font-semibold gap-1"
            role="group"
            aria-label="Interface Mode"
          >
            <button
              type="button"
              onClick={() => setUiMode('simple')}
              className={`py-1.5 rounded-md transition-all cursor-pointer ${
                uiMode === 'simple'
                  ? 'glass-btn-primary'
                  : 'text-text-muted hover:text-text'
              }`}
            >
              Simple
            </button>
            <button
              type="button"
              onClick={() => setUiMode('pro')}
              className={`py-1.5 rounded-md transition-all cursor-pointer ${
                uiMode === 'pro'
                  ? 'glass-btn-primary'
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
                className="w-full flex items-center justify-between px-3 py-2 rounded-input glass-btn border-dashed text-[11px] text-text-muted hover:text-text transition-all cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-accent" />
                  <span>More Tools (5)</span>
                </span>
                <span className="text-[10px] font-bold text-accent">Pro</span>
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

        {/* Glass Privacy Guarantee Badge */}
        <div className="p-3 border-t border-border/60">
          <div className="p-2.5 rounded-input glass-track text-[11px] text-text-muted flex flex-col gap-1">
            <div className="flex items-center gap-1.5 text-success font-semibold text-[11px]">
              <span className="w-2 h-2 rounded-full bg-success"></span>
              100% Offline &amp; Safe
            </div>
            <span>Everything stays on your PC. Important files are protected.</span>
          </div>
        </div>
      </div>
    </aside>
  );
};
