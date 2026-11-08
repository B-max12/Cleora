import React, { useEffect, useState } from 'react';
import { apiGetHistory } from '../lib/ipc/commands';
import type { HistoryData } from '../lib/ipc/types';
import { formatBytes } from '../lib/format/bytes';
import { Download, Trash2, Search, CheckCircle2, RefreshCw } from 'lucide-react';

export const HistoryPage: React.FC = () => {
  const [history, setHistory] = useState<HistoryData>({ sessions: [], operations: [] });
  const [loading, setLoading] = useState(false);

  const loadHistory = async () => {
    setLoading(true);
    try {
      const data = await apiGetHistory();
      setHistory(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const handleExport = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(history, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `headcleaner_audit_log_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-8 select-none">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text">History & Audit Logs</h1>
          <p className="text-sm text-text-muted mt-1">
            Complete local audit trail of all scan sessions and cleanup operations. Stored in SQLite.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={loadHistory}
            title="Refresh history"
            className="p-1.5 rounded-input bg-surface border border-border hover:bg-surface-raised text-text-muted transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={handleExport}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-surface border border-border hover:bg-surface-raised text-xs font-medium text-text transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-text-muted" />
            <span>Export Audit Log</span>
          </button>
        </div>
      </div>

      {/* Cleanup Operations Section */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-text flex items-center gap-2">
          <Trash2 className="w-4 h-4 text-accent" />
          <span>Cleanup Operations ({history.operations.length})</span>
        </h2>

        {history.operations.length === 0 ? (
          <div className="p-6 rounded-card border border-border bg-surface text-center text-xs text-text-muted">
            No cleanup operations recorded yet. Actions taken in Review Plan will be logged here.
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
                      <h4 className="font-semibold text-text">Trash Cleanup</h4>
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-surface-raised border border-border text-text-muted">
                        {op.state}
                      </span>
                    </div>
                    <p className="text-text-muted">
                      Moved {op.items_count} items to OS Trash • Estimated: {formatBytes(op.estimate_bytes)}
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
      </div>

      {/* Scan Sessions Section */}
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
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-input bg-accent/10 text-accent border border-accent/20 flex items-center justify-center shrink-0">
                    <Search className="w-4 h-4" />
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <h4 className="font-semibold text-text capitalize">{sess.mode} Scan</h4>
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-surface-raised border border-border text-text-muted">
                        {sess.status}
                      </span>
                    </div>
                    <p className="text-text-muted">
                      Cataloged {sess.files_seen.toLocaleString()} files • {formatBytes(sess.bytes_seen)}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0 space-y-0.5">
                  <div className="font-mono text-text">
                    {sess.error_count > 0 ? `${sess.error_count} errors` : '0 errors'}
                  </div>
                  <span className="text-[10px] text-text-muted font-mono block">
                    {new Date(sess.started_at).toLocaleString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
