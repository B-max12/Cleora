import React from 'react';
import { useAppStore } from '../stores/appStore';
import { ShieldCheck, Moon, Sun, Lock } from 'lucide-react';

export const SettingsPage: React.FC = () => {
  const { theme, toggleTheme } = useAppStore();

  return (
    <div className="p-8 max-w-4xl mx-auto space-y-8 select-none">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-text">Settings & Safety Defaults</h1>
        <p className="text-sm text-text-muted mt-1">
          Configure scanning boundaries, privacy, and operating system recovery options.
        </p>
      </div>

      <div className="space-y-6">
        {/* Appearance */}
        <div className="p-6 rounded-card bg-surface border border-border space-y-4">
          <h3 className="text-sm font-bold text-text">Appearance & Theme</h3>
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-text">Color Scheme</div>
              <div className="text-[11px] text-text-muted">
                Engineered with OKLCH tokens for WCAG 2.2 AA contrast compliance
              </div>
            </div>
            <button
              onClick={toggleTheme}
              className="flex items-center gap-2 px-3 py-1.5 rounded-input bg-surface-raised border border-border text-xs font-medium text-text hover:bg-border"
            >
              {theme === 'dark' ? <Moon className="w-4 h-4 text-accent" /> : <Sun className="w-4 h-4 text-accent" />}
              <span className="capitalize">{theme} Mode</span>
            </button>
          </div>
        </div>

        {/* Safety & Recovery Preferences */}
        <div className="p-6 rounded-card bg-surface border border-border space-y-4">
          <h3 className="text-sm font-bold text-text">Safety & Recovery Mechanism</h3>
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-text">Default Cleanup Destination</div>
              <div className="text-[11px] text-text-muted">
                Move items to native OS Trash / Recycle Bin (recoverable)
              </div>
            </div>
            <span className="text-xs font-semibold text-success bg-success/10 px-2.5 py-1 rounded-full border border-success/20">
              OS Trash (Active)
            </span>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-border">
            <div>
              <div className="text-xs font-semibold text-text">Irreversible Permanent Deletion</div>
              <div className="text-[11px] text-text-muted">
                Permanently unlinks files without moving to Trash
              </div>
            </div>
            <span className="text-xs font-semibold text-text-muted bg-surface-raised px-2.5 py-1 rounded-full border border-border flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              Locked (Disabled in v1.0)
            </span>
          </div>
        </div>

        {/* Privacy Charter */}
        <div className="p-6 rounded-card bg-surface border border-border space-y-4">
          <h3 className="text-sm font-bold text-text">Privacy & Local Processing</h3>
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-text">Offline Isolation Mode</div>
              <div className="text-[11px] text-text-muted">
                Zero telemetry, zero external network requests, local SQLite storage only
              </div>
            </div>
            <span className="text-xs font-semibold text-success flex items-center gap-1">
              <ShieldCheck className="w-4 h-4" />
              Strictly Enforced
            </span>
          </div>
        </div>

        {/* Application About */}
        <div className="p-6 rounded-card bg-surface border border-border space-y-2 text-xs text-text-muted">
          <h3 className="text-sm font-bold text-text mb-2">About HeadCleaner</h3>
          <p>
            <strong>Version:</strong> 0.1.0 (Production Architecture Baseline)
          </p>
          <p>
            <strong>Developer:</strong> Aur Labs
          </p>
          <p>
            <strong>License:</strong> MIT or Apache-2.0
          </p>
        </div>
      </div>
    </div>
  );
};
