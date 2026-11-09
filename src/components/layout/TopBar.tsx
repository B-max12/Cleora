import React from 'react';
import { useAppStore } from '../../stores/appStore';
import { Sun, Moon, FolderSearch, ShieldCheck, ClipboardCheck } from 'lucide-react';

export const TopBar: React.FC = () => {
  const { activeView, theme, toggleTheme, setActiveView, isScanning, selectedPlanItems } =
    useAppStore();

  const titleMap: Record<string, string> = {
    overview: 'Home & System Space Audit',
    analyze: 'Scan Specific Folder',
    scan_progress: 'Scanning Storage...',
    explorer: 'Storage Map & Folder Sizes',
    recommendations: 'Clean Up Hub — Safe Actions & Caches',
    duplicates: 'Duplicate Files Finder',
    developer: 'Developer Project Caches',
    applications: 'Installed Applications',
    review_plan: 'Review Trash Plan',
    action_progress: 'Cleanup Summary',
    recovery: 'Recovery Center',
    history: 'Cleanup History & Audit Logs',
    settings: 'Settings & Safety Defaults',
    help: 'Help & Storage Guide',
    onboarding: 'Welcome to Cleora',
  };

  return (
    <header className="h-16 px-6 border-b border-border bg-surface flex items-center justify-between gap-4 shrink-0 select-none">
      <div className="flex items-center gap-3 min-w-0">
        <h2 className="text-sm font-semibold text-text truncate">
          {titleMap[activeView] || 'Cleora'}
        </h2>
        <span className="text-xs text-text-muted px-2.5 py-0.5 rounded-full bg-surface-raised border border-border hidden sm:flex items-center gap-1.5 whitespace-nowrap shrink-0">
          <ShieldCheck className="w-3.5 h-3.5 text-success shrink-0" />
          <span>Safe Mode Active</span>
        </span>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        {selectedPlanItems.length > 0 && activeView !== 'review_plan' && (
          <button
            type="button"
            onClick={() => setActiveView('review_plan')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-success/15 border border-success/30 text-success text-xs font-semibold hover:bg-success/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Review Plan ({selectedPlanItems.length})</span>
          </button>
        )}

        {/* Scan Custom Folder Button */}
        {!isScanning && (
          <button
            type="button"
            onClick={() => setActiveView('analyze')}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-input bg-accent text-accent-contrast text-xs font-semibold shadow-sm hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderSearch className="w-3.5 h-3.5 shrink-0" />
            <span>Scan Folder...</span>
          </button>
        )}

        {/* Theme Toggle Button */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle theme"
          className="w-8 h-8 rounded-input border border-border bg-surface-raised flex items-center justify-center text-text hover:text-accent transition-colors shrink-0 cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
};

