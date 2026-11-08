import React from 'react';
import { useAppStore } from '../../stores/appStore';
import { Sun, Moon, Search, Play, ShieldCheck } from 'lucide-react';

export const TopBar: React.FC = () => {
  const { activeView, theme, toggleTheme, setActiveView, isScanning } = useAppStore();

  const titleMap: Record<string, string> = {
    overview: 'Storage Overview',
    analyze: 'Scan Setup',
    scan_progress: 'Scanning In Progress',
    explorer: 'Visual File Explorer',
    recommendations: 'Recommendations Hub',
    duplicates: 'Duplicate Content Finder',
    developer: 'Developer Project Cleanup',
    applications: 'Installed Applications',
    review_plan: 'Review Cleanup Plan',
    action_progress: 'Executing Cleanup',
    recovery: 'Recovery Center',
    history: 'History & Audit Logs',
    settings: 'Settings & Exclusions',
    help: 'Help & Storage Glossary',
    onboarding: 'Welcome to HeadCleaner',
  };

  return (
    <header className="h-16 px-6 border-b border-border bg-surface flex items-center justify-between shrink-0">
      <div className="flex items-center gap-3">
        <h2 className="text-sm font-semibold text-text">{titleMap[activeView] || 'HeadCleaner'}</h2>
        <span className="text-xs text-text-muted px-2 py-0.5 rounded-full bg-surface-raised border border-border flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-success" />
          Safety Enforced
        </span>
      </div>

      <div className="flex items-center gap-3">
        {/* Quick omnibar input */}
        <div className="relative w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
          <input
            type="text"
            placeholder="Search paths or files..."
            className="w-full bg-surface-raised border border-border rounded-input pl-8 pr-3 py-1.5 text-xs text-text placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-accent"
          />
        </div>

        {/* Quick Scan Button */}
        {!isScanning && (
          <button
            onClick={() => setActiveView('analyze')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-accent text-accent-contrast text-xs font-medium shadow-sm hover:opacity-90 transition-opacity"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>New Scan</span>
          </button>
        )}

        {/* Theme Toggle Button */}
        <button
          onClick={toggleTheme}
          aria-label="Toggle theme"
          className="w-8 h-8 rounded-input border border-border bg-surface-raised flex items-center justify-center text-text hover:text-accent transition-colors"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
};

