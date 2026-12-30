import React, { useEffect, useState } from 'react';
import {
  apiGetTraySummary,
  apiOpenMainWindow,
  apiRunScheduledCleanupNow,
  apiSetAutostartEnabled,
} from '../../lib/ipc/commands';
import { formatBytes } from '../../lib/format/bytes';
import type { TraySummary } from '../../lib/ipc/types';
import { CleoraLogo } from '../common/CleoraLogo';
import {
  FolderTree,
  Sparkles,
  Archive,
  RefreshCw,
  HardDrive,
  ExternalLink,
  Power,
  Loader2,
  CheckCircle2,
} from 'lucide-react';

export const TrayPopover: React.FC = () => {
  const [summary, setSummary] = useState<TraySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [cleaning, setCleaning] = useState(false);
  const [togglingLogin, setTogglingLogin] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const s = await apiGetTraySummary();
      setSummary(s);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const id = window.setInterval(load, 15000);
    return () => window.clearInterval(id);
  }, []);

  const handleQuickClean = async () => {
    setCleaning(true);
    setNotice(null);
    try {
      const res = await apiRunScheduledCleanupNow();
      setNotice(`Safely moved ${formatBytes(res.last_reclaimed_bytes)} of caches to Trash.`);
      await load();
    } catch {
      setNotice('Could not complete quick cache clean.');
    } finally {
      setCleaning(false);
    }
  };

  const handleToggleAutostart = async () => {
    if (!summary) return;
    setTogglingLogin(true);
    try {
      const next = await apiSetAutostartEnabled(!summary.autostart_enabled);
      setSummary({ ...summary, autostart_enabled: next });
    } finally {
      setTogglingLogin(false);
    }
  };

  const cap = summary?.capacity_bytes || 1;
  const reclaimable = Math.min(summary?.reclaimable_bytes || 0, summary?.used_bytes || 0);
  const solidUsed = Math.max(0, (summary?.used_bytes || 0) - reclaimable);
  const solidPct = Math.min(100, (solidUsed / cap) * 100);
  const reclaimPct = Math.min(100 - solidPct, (reclaimable / cap) * 100);
  const freePct = Math.max(0, 100 - solidPct - reclaimPct);

  return (
    <div className="w-full h-screen app-glass-canvas text-text p-4 flex flex-col justify-between select-none overflow-hidden border border-border">
      {/* Header */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <CleoraLogo size={34} />
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-text">Cleora</span>
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-accent/15 text-accent">
                  v{summary?.app_version || '0.5.0'}
                </span>
              </div>
              <div className="text-[10px] text-text-muted">Live Disk Meter · 100% Offline</div>
            </div>
          </div>
          <button
            type="button"
            onClick={load}
            title="Refresh free space"
            className="p-1.5 rounded-input bg-surface border border-border hover:bg-surface-raised text-text-muted hover:text-text cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-accent' : ''}`} />
          </button>
        </div>

        {/* 3-Segment Disk Meter */}
        <div className="p-3.5 rounded-card bg-surface border border-border space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-text flex items-center gap-1.5 truncate">
              <HardDrive className="w-3.5 h-3.5 text-accent shrink-0" />
              <span className="truncate">{summary?.display_name || 'Primary Drive'}</span>
            </span>
            <span className="font-mono font-bold text-success shrink-0">
              {formatBytes(summary?.available_bytes || 0)} free
            </span>
          </div>

          <div className="w-full h-3 rounded-full bg-surface-raised overflow-hidden flex border border-border/60">
            <div
              className="h-full bg-accent transition-all duration-500"
              style={{ width: `${solidPct}%` }}
              title={`Used: ${formatBytes(solidUsed)}`}
            />
            {reclaimPct > 0.4 && (
              <div
                className="h-full bg-warning transition-all duration-500"
                style={{ width: `${reclaimPct}%` }}
                title={`Reclaimable: ${formatBytes(reclaimable)}`}
              />
            )}
            <div
              className="h-full bg-success/30 transition-all duration-500"
              style={{ width: `${freePct}%` }}
              title={`Free: ${formatBytes(summary?.available_bytes || 0)}`}
            />
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-[10px]">
            <div>
              <div className="text-text-muted flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-accent" /> Used
              </div>
              <div className="font-mono font-semibold text-text">
                {formatBytes(summary?.used_bytes || 0)}
              </div>
            </div>
            <div>
              <div className="text-text-muted flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-warning" /> Reclaimable
              </div>
              <div className="font-mono font-semibold text-warning">
                {reclaimable > 0 ? `~${formatBytes(reclaimable)}` : 'Scan to check'}
              </div>
            </div>
            <div className="text-right">
              <div className="text-text-muted inline-flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-success" /> Free
              </div>
              <div className="font-mono font-semibold text-success">
                {Math.round(freePct)}%
              </div>
            </div>
          </div>
        </div>

        {notice && (
          <div className="px-3 py-2 rounded-input bg-success/10 border border-success/30 text-[11px] text-text flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0" />
            <span className="truncate">{notice}</span>
          </div>
        )}

        {/* Quick Actions */}
        <div className="grid grid-cols-2 gap-2 text-xs">
          <button
            type="button"
            onClick={() => apiOpenMainWindow('explorer')}
            className="p-2.5 rounded-card bg-surface border border-border hover:border-accent flex items-center gap-2 text-left cursor-pointer transition-colors"
          >
            <FolderTree className="w-4 h-4 text-accent shrink-0" />
            <div className="min-w-0">
              <div className="font-semibold text-text truncate">Storage Map</div>
              <div className="text-[10px] text-text-muted truncate">2D &amp; 3D Trail</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => apiOpenMainWindow('compressor')}
            className="p-2.5 rounded-card bg-surface border border-border hover:border-success flex items-center gap-2 text-left cursor-pointer transition-colors"
          >
            <Archive className="w-4 h-4 text-success shrink-0" />
            <div className="min-w-0">
              <div className="font-semibold text-text truncate">Lossless Shrink</div>
              <div className="text-[10px] text-text-muted truncate">Zero data loss</div>
            </div>
          </button>
        </div>

        <button
          type="button"
          disabled={cleaning}
          onClick={handleQuickClean}
          className="w-full py-2 px-3 rounded-input bg-surface border border-border hover:border-warning flex items-center justify-center gap-1.5 text-xs font-semibold text-text cursor-pointer disabled:opacity-50"
        >
          {cleaning ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-warning" />
          ) : (
            <Sparkles className="w-3.5 h-3.5 text-warning" />
          )}
          <span>{cleaning ? 'Cleaning Safe Caches...' : 'Quick Safe Cache Clean (to Trash)'}</span>
        </button>
      </div>

      {/* Footer: Start at Login + Open Main Window */}
      <div className="space-y-2 pt-2 border-t border-border">
        <div className="flex items-center justify-between text-xs px-1">
          <span className="flex items-center gap-1.5 text-text-muted">
            <Power className="w-3.5 h-3.5 text-accent" />
            <span>Start at Login</span>
          </span>
          <button
            type="button"
            disabled={togglingLogin}
            onClick={handleToggleAutostart}
            className={`px-2.5 py-0.5 rounded text-[11px] font-semibold border cursor-pointer ${
              summary?.autostart_enabled
                ? 'bg-success/15 border-success/30 text-success'
                : 'bg-surface border-border text-text-muted'
            }`}
          >
            {summary?.autostart_enabled ? 'On' : 'Off'}
          </button>
        </div>

        <button
          type="button"
          onClick={() => apiOpenMainWindow('overview')}
          className="w-full py-2 rounded-input bg-accent text-accent-contrast text-xs font-bold flex items-center justify-center gap-1.5 hover:opacity-90 cursor-pointer"
        >
          <span>Open Full Cleora</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
