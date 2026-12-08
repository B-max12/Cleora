import React, { useEffect, useState } from 'react';
import { useAppStore } from '../stores/appStore';
import {
  apiGetScheduleSettings,
  apiSetScheduleSettings,
  apiRunScheduledCleanupNow,
  apiListCustomLocks,
  apiAddCustomLock,
  apiRemoveCustomLock,
  apiPickDirectory,
} from '../lib/ipc/commands';
import { formatBytes } from '../lib/format/bytes';
import type { CustomLockRecord, ScheduleSettings } from '../lib/ipc/types';
import {
  ShieldCheck,
  Moon,
  Sun,
  Monitor,
  Lock,
  CalendarClock,
  Sparkles,
  Loader2,
  BellRing,
  SlidersHorizontal,
  PlayCircle,
  Plus,
  Trash2,
  FolderOpen,
} from 'lucide-react';

export const SettingsPage: React.FC = () => {
  const { theme, setTheme, uiMode, setUiMode, reopenOnboarding } = useAppStore();
  const [schedule, setSchedule] = useState<ScheduleSettings>({
    enabled: false,
    frequency_days: 7,
    last_reclaimed_bytes: 0,
  });
  const [runningSchedule, setRunningSchedule] = useState(false);
  const [customLocks, setCustomLocks] = useState<CustomLockRecord[]>([]);
  const [newLockPath, setNewLockPath] = useState('');

  useEffect(() => {
    apiGetScheduleSettings().then(setSchedule).catch(() => {});
    apiListCustomLocks().then(setCustomLocks).catch(() => {});
  }, []);

  const handleAddLock = async () => {
    const trimmed = newLockPath.trim();
    if (!trimmed) return;
    const updated = await apiAddCustomLock(trimmed, 'User Never-Touch Lock');
    setCustomLocks(updated);
    setNewLockPath('');
  };

  const handleRemoveLock = async (id: string) => {
    const updated = await apiRemoveCustomLock(id);
    setCustomLocks(updated);
  };

  const handleToggleSchedule = async () => {
    const updated = await apiSetScheduleSettings(
      !schedule.enabled,
      schedule.frequency_days
    );
    setSchedule(updated);
  };

  const handleFrequencyChange = async (days: number) => {
    const updated = await apiSetScheduleSettings(schedule.enabled, days);
    setSchedule(updated);
  };

  const handleRunNow = async () => {
    setRunningSchedule(true);
    try {
      const updated = await apiRunScheduledCleanupNow();
      setSchedule(updated);
    } finally {
      setRunningSchedule(false);
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-4xl mx-auto space-y-8 select-none">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-text">
          Settings and Scheduled Cleanup
        </h1>
        <p className="text-sm text-text-muted mt-1">
          Configure automatic safe cache maintenance, low disk space alerts, theme, and OS Trash safeguards.
        </p>
      </div>

      <div className="space-y-6">
        {/* Interface Mode & Welcome Guide */}
        <div className="p-6 rounded-card bg-surface border border-border space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-input bg-accent/15 text-accent flex items-center justify-center shrink-0">
                <SlidersHorizontal className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-text">
                  Interface Mode
                </h3>
                <p className="text-xs text-text-muted mt-0.5">
                  Choose <strong>Simple</strong> for an uncluttered everyday experience, or <strong>Pro Tools</strong> to unlock Developer Caches, Drive Advisor, System Health, Privacy, and Reports.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setUiMode('simple')}
                className={`px-3 py-1.5 rounded-input text-xs font-semibold border transition-colors cursor-pointer ${
                  uiMode === 'simple'
                    ? 'bg-accent text-accent-contrast border-accent'
                    : 'bg-surface-raised text-text-muted border-border hover:text-text'
                }`}
              >
                Simple
              </button>
              <button
                type="button"
                onClick={() => setUiMode('pro')}
                className={`px-3 py-1.5 rounded-input text-xs font-semibold border transition-colors cursor-pointer ${
                  uiMode === 'pro'
                    ? 'bg-accent text-accent-contrast border-accent'
                    : 'bg-surface-raised text-text-muted border-border hover:text-text'
                }`}
              >
                Pro Tools
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-border flex items-center justify-between text-xs">
            <span className="text-text-muted">
              Want a quick refresher on how Cleora works?
            </span>
            <button
              type="button"
              onClick={reopenOnboarding}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-surface-raised border border-border hover:bg-border text-xs font-medium text-text transition-colors cursor-pointer"
            >
              <PlayCircle className="w-3.5 h-3.5 text-accent" />
              <span>Replay Welcome Guide</span>
            </button>
          </div>
        </div>

        {/* Scheduled Weekly Cleanup */}
        <div className="p-6 rounded-card bg-surface border border-border space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-input bg-accent/15 text-accent flex items-center justify-center shrink-0">
                <CalendarClock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-text">
                  Scheduled Safe Cache Cleanup
                </h3>
                <p className="text-xs text-text-muted mt-0.5">
                  Automatically moves safe user caches for browsers, Gradle, Cargo, and npm to OS Trash on your chosen schedule.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleToggleSchedule}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                schedule.enabled
                  ? 'bg-success/15 text-success border-success/30'
                  : 'bg-surface-raised text-text-muted border-border'
              }`}
            >
              {schedule.enabled ? 'Enabled' : 'Disabled'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-border text-xs">
            <div className="flex items-center gap-2">
              <span className="text-text-muted">Frequency:</span>
              {[7, 14, 30].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => handleFrequencyChange(d)}
                  className={`px-2.5 py-1 rounded border cursor-pointer ${
                    schedule.frequency_days === d
                      ? 'bg-accent/15 border-accent text-accent font-semibold'
                      : 'bg-surface-raised border-border text-text-muted'
                  }`}
                >
                  Every {d} days
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3">
              {schedule.last_run_at && (
                <span className="text-[11px] text-text-muted">
                  Last run: {new Date(schedule.last_run_at).toLocaleDateString()} (
                  {formatBytes(schedule.last_reclaimed_bytes)})
                </span>
              )}
              <button
                type="button"
                disabled={runningSchedule}
                onClick={handleRunNow}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-accent text-accent-contrast font-semibold text-xs hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {runningSchedule ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>Run Scheduled Cleanup Now</span>
              </button>
            </div>
          </div>
        </div>

        {/* Low Disk Space Notifications */}
        <div className="p-6 rounded-card bg-surface border border-border flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-input bg-warning/15 text-warning flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-semibold text-text">
                Low Disk Space Desktop Warning (10% Free or Less)
              </div>
              <div className="text-[11px] text-text-muted">
                Alerts you via top bar badge and desktop notification when your system drive drops to 10% free space or below.
              </div>
            </div>
          </div>
          <span className="text-xs font-semibold text-success bg-success/10 px-2.5 py-1 rounded-md border border-success/20 shrink-0">
            Active
          </span>
        </div>

        {/* Appearance */}
        <div className="p-6 rounded-card bg-surface border border-border space-y-4">
          <h3 className="text-sm font-bold text-text">Appearance and Theme</h3>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-text">Color Scheme (Saved Automatically)</div>
              <div className="text-[11px] text-text-muted">
                Choose Dark, Light, or follow your operating system automatically
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'dark', label: 'Dark', Icon: Moon },
                  { id: 'light', label: 'Light', Icon: Sun },
                  { id: 'system', label: 'System', Icon: Monitor },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTheme(id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-input border text-xs font-medium cursor-pointer transition-colors ${
                    theme === id
                      ? 'bg-accent text-accent-contrast border-accent'
                      : 'bg-surface-raised border-border text-text hover:bg-border'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* User Custom "Never Touch" Protected Folders */}
        <div className="p-6 rounded-card bg-surface border border-border space-y-4">
          <div>
            <h3 className="text-sm font-bold text-text flex items-center gap-2">
              <Lock className="w-4 h-4 text-accent" />
              <span>Custom &ldquo;Never Touch&rdquo; Locked Folders ({customLocks.length})</span>
            </h3>
            <p className="text-xs text-text-muted mt-0.5">
              Pin any personal or work folder here so Cleora locks it across scans, duplicates, cleanups, moves, and compression.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={newLockPath}
              onChange={(e) => setNewLockPath(e.target.value)}
              placeholder="Folder path to lock permanently..."
              aria-label="Folder path to add to custom Never Touch locks"
              className="flex-1 min-w-[200px] px-3 py-2 rounded-input bg-surface-raised border border-border text-xs font-mono text-text focus:outline-none focus:border-accent"
            />
            <button
              type="button"
              onClick={async () => {
                const picked = await apiPickDirectory();
                if (picked) setNewLockPath(picked);
              }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-input bg-surface-raised border border-border text-xs font-medium text-text cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5 text-accent" />
              <span>Browse</span>
            </button>
            <button
              type="button"
              onClick={handleAddLock}
              disabled={!newLockPath.trim()}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-input bg-accent text-accent-contrast text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Lock Folder</span>
            </button>
          </div>

          {customLocks.length > 0 && (
            <div className="rounded-input bg-surface-raised border border-border divide-y divide-border/60">
              {customLocks.map((lock) => (
                <div key={lock.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                  <span className="font-mono text-text break-all">{lock.path}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveLock(lock.id)}
                    aria-label={`Remove lock for ${lock.path}`}
                    className="p-1.5 rounded text-text-muted hover:text-danger hover:bg-danger/10 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Safety & Recovery Preferences */}
        <div className="p-6 rounded-card bg-surface border border-border space-y-4">
          <h3 className="text-sm font-bold text-text">Safety and Recovery Mechanism</h3>
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-text">Default Cleanup Destination</div>
              <div className="text-[11px] text-text-muted">
                Move items to native OS Trash and Recycle Bin (recoverable across mounted drives)
              </div>
            </div>
            <span className="text-xs font-semibold text-success bg-success/10 px-2.5 py-1 rounded-md border border-success/20">
              OS Trash Active
            </span>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-border">
            <div>
              <div className="text-xs font-semibold text-text">
                Irreversible Permanent Deletion
              </div>
              <div className="text-[11px] text-text-muted">
                Permanently unlinks files without moving to Trash
              </div>
            </div>
            <span className="text-xs font-semibold text-text-muted bg-surface-raised px-2.5 py-1 rounded-md border border-border flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              Locked for Safety
            </span>
          </div>
        </div>

        {/* Privacy Charter */}
        <div className="p-6 rounded-card bg-surface border border-border space-y-4">
          <h3 className="text-sm font-bold text-text">Privacy and Local Processing</h3>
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
          <h3 className="text-sm font-bold text-text mb-2">About Cleora</h3>
          <div className="flex items-center gap-3 pb-2">
            <img
              src="/logo.png"
              alt="Cleora Logo"
              className="w-10 h-10 rounded-card object-contain shrink-0"
            />
            <div>
              <div className="font-bold text-text text-sm">Cleora v0.3.0</div>
              <div className="text-[11px] text-text-muted">Storage Advisor, Lossless Compressor &amp; Safe Cleanup Engine</div>
            </div>
          </div>
          <p>
            <strong>Version:</strong> v0.3.0
          </p>
          <p>
            <strong>Developer:</strong> Aur Labs
          </p>
          <p>
            <strong>License:</strong> MIT or Apache 2.0
          </p>
        </div>
      </div>
    </div>
  );
};
