import React, { useState, useEffect } from 'react';
import { useAppStore } from '../stores/appStore';
import { formatBytes } from '../lib/format/bytes';
import {
  apiRestoreItem,
  apiRevealPath,
  apiGetHistory,
  apiListSoftware,
} from '../lib/ipc/commands';
import type { HistoryData } from '../lib/ipc/types';
import {
  RotateCcw,
  ShieldCheck,
  CheckCircle2,
  ExternalLink,
  History,
  Layers,
  Download,
  Trash2,
  Search,
  RefreshCw,
  Copy,
  Check,
} from 'lucide-react';

export const RecoveryPage: React.FC = () => {
  const {
    activeView,
    executionSummary,
    installedSoftware,
    setInstalledSoftware,
  } = useAppStore();

  const [tab, setTab] = useState<'restore' | 'history' | 'apps'>(
    activeView === 'history'
      ? 'history'
      : activeView === 'applications'
      ? 'apps'
      : 'restore'
  );

  useEffect(() => {
    if (activeView === 'history') setTab('history');
    else if (activeView === 'applications') setTab('apps');
  }, [activeView]);

  const [restoredItems, setRestoredItems] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryData>({ sessions: [], operations: [] });
  const [loading, setLoading] = useState(false);
  const [appFilter, setAppFilter] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadHistoryAndApps = async () => {
    setLoading(true);
    try {
      const [h, apps] = await Promise.all([apiGetHistory(), apiListSoftware()]);
      setHistory(h);
      setInstalledSoftware(apps);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistoryAndApps();
  }, []);

  const eligibleItems =
    executionSummary?.items.filter((i) => i.state === 'completed' && i.trash_path) || [];

  const handleRestore = async (sourceTrash: string, originalPath: string) => {
    try {
      const restored = await apiRestoreItem(sourceTrash, originalPath, true);
      setRestoredItems((prev) => [...prev, sourceTrash]);
      setMessage(`Successfully restored to: ${restored}`);
    } catch (err: any) {
      setMessage(`Restore error: ${err}`);
    }
  };

  const handleExportHistory = () => {
    const dataStr =
      'data:text/json;charset=utf-8,' +
      encodeURIComponent(JSON.stringify(history, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute(
      'download',
      `cleora_audit_log_${new Date().toISOString().slice(0, 10)}.json`
    );
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  const handleCopyUninstall = async (appId: string, source: string) => {
    const cmd = source.toLowerCase().startsWith('flatpak')
      ? `flatpak uninstall ${appId.replace('flatpak:', '')}`
      : `# Uninstall via your system package manager (pacman -R / apt remove)`;
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedId(appId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore
    }
  };

  const filteredApps = installedSoftware.filter(
    (app) =>
      app.display_name.toLowerCase().includes(appFilter.toLowerCase()) ||
      app.id.toLowerCase().includes(appFilter.toLowerCase())
  );

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-6 select-none">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text">
            Restore, History & Applications
          </h1>
          <p className="text-sm text-text-muted mt-1">
            Restore trashed files, inspect your complete SQLite cleanup log, and review installed applications.
          </p>
        </div>
        <button
          type="button"
          onClick={loadHistoryAndApps}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-surface border border-border hover:bg-surface-raised text-xs font-medium text-text cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-accent' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-border pb-3">
        <button
          type="button"
          onClick={() => setTab('restore')}
          className={`flex items-center gap-2 px-4 py-2 rounded-input text-xs font-semibold transition-colors cursor-pointer ${
            tab === 'restore'
              ? 'bg-accent text-accent-contrast shadow-sm'
              : 'bg-surface border border-border text-text hover:bg-surface-raised'
          }`}
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Restore Files ({eligibleItems.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setTab('history')}
          className={`flex items-center gap-2 px-4 py-2 rounded-input text-xs font-semibold transition-colors cursor-pointer ${
            tab === 'history'
              ? 'bg-accent text-accent-contrast shadow-sm'
              : 'bg-surface border border-border text-text hover:bg-surface-raised'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>Cleanup History ({history.operations.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setTab('apps')}
          className={`flex items-center gap-2 px-4 py-2 rounded-input text-xs font-semibold transition-colors cursor-pointer ${
            tab === 'apps'
              ? 'bg-accent text-accent-contrast shadow-sm'
              : 'bg-surface border border-border text-text hover:bg-surface-raised'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Installed Applications ({installedSoftware.length})</span>
        </button>
      </div>

      {message && (
        <div className="p-4 rounded-card bg-success/10 border border-success/30 text-success text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{message}</span>
          </div>
          <button
            type="button"
            onClick={() => setMessage(null)}
            className="text-xs underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: Restore Files */}
      {tab === 'restore' && (
        <div className="space-y-4">
          <div className="p-4 rounded-card bg-surface border border-border flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-accent shrink-0 mt-0.5" />
            <div className="text-xs text-text-muted space-y-1">
              <strong className="text-text font-semibold">Conflict-Safe Restoration:</strong>
              <p>
                If a file has been re-created at the original path since cleanup, Cleora automatically appends a numbered suffix (e.g. `_restored_1`) to prevent overwriting newer files.
              </p>
            </div>
          </div>

          {eligibleItems.length === 0 ? (
            <div className="p-12 text-center text-text-muted space-y-3 rounded-card border border-border bg-surface">
              <RotateCcw className="w-10 h-10 mx-auto stroke-1 text-accent" />
              <h3 className="text-sm font-semibold text-text">
                No recent session items waiting in recovery queue
              </h3>
              <p className="text-xs">
                Files moved to Trash during cleanup sessions appear here for 1-click restoration.
              </p>
            </div>
          ) : (
            <div className="rounded-card border border-border bg-surface overflow-hidden divide-y divide-border/60">
              {eligibleItems.map((item, idx) => {
                const isRestored = restoredItems.includes(item.trash_path!);

                return (
                  <div key={idx} className="p-4 flex items-center justify-between gap-4 text-xs">
                    <div className="space-y-1 truncate max-w-xl">
                      <div className="font-mono text-xs text-text truncate">
                        {item.original_path}
                      </div>
                      <div className="text-[11px] text-text-muted font-mono truncate">
                        Trash location: {item.trash_path}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-medium text-text">{formatBytes(item.size_bytes)}</span>
                      <button
                        type="button"
                        onClick={() => apiRevealPath(item.trash_path!)}
                        title="Open in File Manager"
                        className="p-1.5 rounded-input bg-surface-raised border border-border hover:bg-border text-text-muted hover:text-accent transition-colors cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                      {isRestored ? (
                        <span className="text-xs text-success font-medium flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Restored
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleRestore(item.trash_path!, item.original_path)}
                          className="px-3 py-1.5 rounded-input bg-surface-raised border border-border hover:bg-border text-xs font-semibold text-text transition-colors flex items-center gap-1.5 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-accent" />
                          <span>Restore File</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: History & Audit Logs */}
      {tab === 'history' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-text flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-accent" />
              <span>Cleanup Operations ({history.operations.length})</span>
            </h2>
            <button
              type="button"
              onClick={handleExportHistory}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-surface border border-border hover:bg-surface-raised text-xs font-medium text-text cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-text-muted" />
              <span>Export JSON Log</span>
            </button>
          </div>

          {history.operations.length === 0 ? (
            <div className="p-6 rounded-card border border-border bg-surface text-center text-xs text-text-muted">
              No cleanup operations recorded yet.
            </div>
          ) : (
            <div className="rounded-card border border-border bg-surface overflow-hidden divide-y divide-border/60">
              {history.operations.map((op) => (
                <div key={op.id} className="p-4 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-input bg-success/10 text-success border border-success/20 flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-4 h-4" />
                    </div>
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <h4 className="font-semibold text-text">{op.kind}</h4>
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-surface-raised border border-border text-text-muted">
                          {op.state}
                        </span>
                      </div>
                      <p className="text-text-muted">
                        Affected {op.items_count} items • Estimated: {formatBytes(op.estimate_bytes)}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0 space-y-0.5">
                    <div className="font-semibold text-accent font-mono">
                      Δ {formatBytes(op.observed_delta_bytes)}
                    </div>
                    <span className="text-[10px] text-text-muted font-mono block">
                      {new Date(op.created_at).toLocaleString()}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-text flex items-center gap-2">
              <Search className="w-4 h-4 text-accent" />
              <span>Scan Sessions ({history.sessions.length})</span>
            </h2>
            {history.sessions.length === 0 ? (
              <div className="p-6 rounded-card border border-border bg-surface text-center text-xs text-text-muted">
                No prior scan sessions stored.
              </div>
            ) : (
              <div className="rounded-card border border-border bg-surface overflow-hidden divide-y divide-border/60">
                {history.sessions.map((sess) => (
                  <div key={sess.id} className="p-4 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-semibold text-text capitalize">
                        {sess.mode} Scan ({sess.status})
                      </span>
                      <p className="text-text-muted">
                        Cataloged {sess.files_seen.toLocaleString()} files •{' '}
                        {formatBytes(sess.bytes_seen)}
                      </p>
                    </div>
                    <span className="text-[10px] text-text-muted font-mono">
                      {new Date(sess.started_at).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Installed Applications */}
      {tab === 'apps' && (
        <div className="space-y-4">
          <input
            type="text"
            value={appFilter}
            onChange={(e) => setAppFilter(e.target.value)}
            placeholder="Filter applications by name..."
            className="w-full bg-surface border border-border rounded-input px-3 py-2 text-xs text-text placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-accent"
          />

          <div className="rounded-card border border-border bg-surface overflow-hidden">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-border bg-surface-raised/50 text-text-muted font-semibold">
                  <th className="py-2.5 px-4">Application Name</th>
                  <th className="py-2.5 px-4 w-28">Version</th>
                  <th className="py-2.5 px-4 w-28 text-right">Size</th>
                  <th className="py-2.5 px-4 w-32">Source</th>
                  <th className="py-2.5 px-4 w-40 text-right">Uninstall Cmd</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredApps.map((app) => (
                  <tr key={app.id} className="hover:bg-surface-raised/40 transition-colors">
                    <td className="py-3 px-4 font-medium text-text">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-input bg-surface-raised border border-border flex items-center justify-center text-text-muted shrink-0">
                          <Layers className="w-3.5 h-3.5 text-accent" />
                        </div>
                        <div>
                          <div>{app.display_name}</div>
                          <div className="text-[10px] font-mono text-text-muted">{app.id}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-text-muted">
                      {app.version || '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-text whitespace-nowrap">
                      {app.estimated_size_bytes ? formatBytes(app.estimated_size_bytes) : '—'}
                    </td>
                    <td className="py-3 px-4">
                      <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full bg-surface-raised border border-border text-text-muted">
                        {app.source}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {app.source.toLowerCase().startsWith('flatpak') ? (
                        <button
                          type="button"
                          onClick={() => handleCopyUninstall(app.id, app.source)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-input bg-surface-raised border border-border hover:bg-border text-xs font-medium text-text transition-colors cursor-pointer"
                        >
                          {copiedId === app.id ? (
                            <>
                              <Check className="w-3 h-3 text-success" />
                              <span className="text-success">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3 text-accent" />
                              <span>Copy Uninstall</span>
                            </>
                          )}
                        </button>
                      ) : (
                        <span className="text-[11px] text-text-muted">System Package</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
