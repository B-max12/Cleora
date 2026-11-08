import React from 'react';
import { useAppStore, type AppView } from '../../stores/appStore';
import {
  LayoutDashboard,
  Search,
  Sparkles,
  Copy,
  Code2,
  Layers,
  ClipboardCheck,
  RotateCcw,
  History,
  Settings,
  HelpCircle,
  HardDrive,
} from 'lucide-react';

interface NavItem {
  id: AppView;
  label: string;
  icon: React.ElementType;
  badge?: number;
}

export const Sidebar: React.FC = () => {
  const { activeView, setActiveView, suggestions, duplicates, selectedPlanItems } = useAppStore();

  const navItems: NavItem[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'analyze', label: 'Analyze / Scan', icon: Search },
    { id: 'recommendations', label: 'Recommendations', icon: Sparkles, badge: suggestions.length },
    { id: 'duplicates', label: 'Duplicates', icon: Copy, badge: duplicates.length },
    { id: 'developer', label: 'Developer Cleanup', icon: Code2 },
    { id: 'applications', label: 'Applications', icon: Layers },
    { id: 'review_plan', label: 'Review Plan', icon: ClipboardCheck, badge: selectedPlanItems.length },
    { id: 'recovery', label: 'Recovery Center', icon: RotateCcw },
    { id: 'history', label: 'History & Logs', icon: History },
    { id: 'settings', label: 'Settings', icon: Settings },
    { id: 'help', label: 'Help & Glossary', icon: HelpCircle },
  ];

  return (
    <aside className="w-[252px] h-screen bg-surface border-r border-border flex flex-col shrink-0 select-none">
      {/* Brand Header */}
      <div className="h-16 px-5 border-b border-border flex items-center gap-3">
        <div className="w-9 h-9 rounded-card bg-accent/15 border border-accent/30 flex items-center justify-center text-accent">
          <HardDrive className="w-5 h-5 stroke-[2.2]" />
        </div>
        <div>
          <h1 className="font-semibold text-sm tracking-tight text-text">HeadCleaner</h1>
          <p className="text-[11px] text-text-muted leading-none">Storage Intelligence</p>
        </div>
      </div>

      {/* Nav List */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        <div className="text-[11px] font-semibold text-text-muted uppercase tracking-wider px-3 mb-2">
          Workspace
        </div>

        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;

          return (
            <button
              key={item.id}
              onClick={() => setActiveView(item.id)}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-input text-xs font-medium transition-colors ${
                isActive
                  ? 'bg-accent text-accent-contrast shadow-sm'
                  : 'text-text hover:bg-surface-raised hover:text-text'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Icon className={`w-4 h-4 ${isActive ? 'text-accent-contrast' : 'text-text-muted'}`} />
                <span>{item.label}</span>
              </div>
              {item.badge !== undefined && item.badge > 0 && (
                <span
                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                    isActive ? 'bg-accent-contrast/20 text-accent-contrast' : 'bg-surface-raised text-text-muted border border-border'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Privacy guarantee badge */}
      <div className="p-3 border-t border-border">
        <div className="p-2.5 rounded-input bg-surface-raised border border-border/70 text-[11px] text-text-muted flex flex-col gap-1">
          <div className="flex items-center gap-1.5 text-success font-medium text-[11px]">
            <span className="w-1.5 h-1.5 rounded-full bg-success"></span>
            Offline & Private
          </div>
          <span>Zero cloud telemetry. Local scan only.</span>
        </div>
      </div>
    </aside>
  );
};

