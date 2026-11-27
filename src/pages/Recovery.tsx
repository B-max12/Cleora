import React, { useState, useEffect } from 'react';
import { useAppStore } from '../stores/appStore';
import { formatBytes, cleanDisplayText } from '../lib/format/bytes';
import {
  apiRestoreItem,
  apiRevealPath,
  apiGetHistory,
  apiListOperationJournal,
} from '../lib/ipc/commands';
import type { HistoryData, JournalEntry } from '../lib/ipc/types';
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
  ArrowRight,
} from 'lucide-react';

export const RecoveryPage: React.FC = () => {
  const { activeView, executionSummary, setActiveView } = useAppStore();

  const [tab, setTab] = useState<'restore' | 'history' | 'journal'>(
    activeView === 'history' ? 'history' : 'restore'
  );

  useEffect(() => {
    if (activeView === 'history') setTab('history');
  }, [activeView]);

  const [restoredItems, setRestoredItems] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryData>({ sessions: [], operations: [] });
  const [journal, setJournal] = useState<JournalEntry[]>([]);
  const [loading, setLoading] = useState(false);

  const loadHistory = async () => {
    setLoading(true);
    try {
      const [h, j] = await Promise.all([apiGetHistory(), apiListOperationJournal()]);
      setHistory(h);
      setJournal(j);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const eligibleItems =
    executionSummary?.items.filter((i) => i.state === 'completed' && i.trash_path) || [];

  const handleRestore = async (sourceTrash: string, originalPath: string) => {
    try {
      const restored = await apiRestoreItem(sourceTrash, originalPath, true);
      setRestoredItems((prev) => [...prev, sourceTrash]);
      setMessage(`Successfully restored to ${restored}`);
    } catch (err: any) {
      setMessage(`Restore error: ${cleanDisplayText(err?.toString())}`);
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

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto space-y-6 select-none">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text">
            Restore Files and Cleanup History
          </h1>
          <p className="text-sm text-text-muted mt-1">
            Restore trashed files and inspect your complete SQLite cleanup log.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveView('applications')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-surface border border-border hover:bg-surface-raised text-xs font-medium text-text cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-accent" />
            <span>Open Installed Apps Audit</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={loadHistory}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-surface border border-border hover:bg-surface-raised text-xs font-medium text-text cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-accent' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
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
          onClick={() => setTab('journal')}
          className={`flex items-center gap-2 px-4 py-2 rounded-input text-xs font-semibold transition-colors cursor-pointer ${
            tab === 'journal'
              ? 'bg-accent text-accent-contrast shadow-sm'
              : 'bg-surface border border-border text-text hover:bg-surface-raised'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Relocation Journal ({journal.length})</span>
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
              <strong className="text-text font-semibold">Conflict Safe Restoration:</strong>
              <p>
                If a file has been recreated at the original path since cleanup, Cleora automatically appends a numbered suffix to prevent overwriting newer files.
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
                Files moved to Trash during cleanup sessions appear here for one click restoration.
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
                        <h4 className="font-semibold text-text">
                          {cleanDisplayText(op.kind)}
                        </h4>
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-surface-raised border border-border text-text-muted">
                          {cleanDisplayText(op.state)}
                        </span>
                      </div>
                      <p className="text-text-muted">
                        Affected {op.items_count} items | Estimated:{' '}
                        {formatBytes(op.estimate_bytes)}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0 space-y-0.5">
                    <div className="font-semibold text-accent font-mono">
                      Reclaimed {formatBytes(op.observed_delta_bytes)}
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
                        {cleanDisplayText(sess.mode)} Scan ({cleanDisplayText(sess.status)})
                      </span>
                      <p className="text-text-muted">
                        Cataloged {sess.files_seen.toLocaleString()} files |{' '}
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

      {tab === 'journal' && (
        <div className="space-y-3">
          {journal.length === 0 ? (
            <div className="p-8 rounded-card border border-border bg-surface text-center text-xs text-text-muted">
              No folder relocation transactions recorded yet.
            </div>
          ) : (
            <div className="rounded-card border border-border bg-surface divide-y divide-border/60">
              {journal.map((entry) => (
                <div key={entry.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="space-y-1 min-w-0">
                    <div className="font-semibold text-text">
                      {cleanDisplayText(entry.operation_type)} ({cleanDisplayText(entry.status)})
                    </div>
                    <div className="font-mono text-[11px] text-text-muted break-all">
                      {entry.source_path}
                      {entry.destination_path ? ` -> ${entry.destination_path}` : ''}
                    </div>
                    {entry.recovery_note && (
                      <div className="text-text-muted">{cleanDisplayText(entry.recovery_note)}</div>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-semibold text-success">
                      {formatBytes(entry.bytes_verified)} verified
                    </div>
                    <div className="text-[10px] text-text-muted font-mono">
                      {new Date(entry.updated_at).toLocaleString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
