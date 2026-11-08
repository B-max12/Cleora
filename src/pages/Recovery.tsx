import React, { useState } from 'react';
import { useAppStore } from '../stores/appStore';
import { formatBytes } from '../lib/format/bytes';
import { apiRestoreItem, apiRevealPath } from '../lib/ipc/commands';
import { RotateCcw, ShieldCheck, CheckCircle2, ExternalLink } from 'lucide-react';

export const RecoveryPage: React.FC = () => {
  const { executionSummary } = useAppStore();
  const [restoredItems, setRestoredItems] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  const eligibleItems =
    executionSummary?.items.filter((i) => i.state === 'completed' && i.trash_path) || [];

  const handleRestore = async (sourceTrash: string, originalPath: string) => {
    try {
      const restored = await apiRestoreItem(sourceTrash, originalPath, true);
      setRestoredItems((prev) => [...prev, sourceTrash]);
      setMessage(`Successfully restored to: ${restored}`);
    } catch (err: any) {
      alert(`Restore failed: ${err}`);
    }
  };

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-8 select-none">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-text">Recovery Center</h1>
        <p className="text-sm text-text-muted mt-1">
          Safely restore files moved during cleanup sessions. Restoration guarantees non-destructive placement (never overwrites existing files).
        </p>
      </div>

      {message && (
        <div className="p-4 rounded-card bg-success/10 border border-success/30 text-success text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {/* Safety Invariant Notice */}
      <div className="p-4 rounded-card bg-surface border border-border flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-accent shrink-0 mt-0.5" />
        <div className="text-xs text-text-muted space-y-1">
          <strong className="text-text font-semibold">Conflict-Safe Restoration (SB-07):</strong>
          <p>
            If a file has been re-created or occupied at the original path since cleanup, HeadCleaner automatically appends a numbered suffix (e.g. `_restored_1`) to avoid accidental data loss.
          </p>
        </div>
      </div>

      {eligibleItems.length === 0 ? (
        <div className="p-12 text-center text-text-muted space-y-3">
          <RotateCcw className="w-12 h-12 mx-auto stroke-1" />
          <h3 className="text-sm font-semibold text-text">No active items in recovery queue</h3>
          <p className="text-xs">
            Files moved to Trash during cleanup sessions will appear here for one-click restoration.
          </p>
        </div>
      ) : (
        <div className="rounded-card border border-border bg-surface overflow-hidden">
          <div className="p-4 bg-surface-raised border-b border-border text-xs font-semibold text-text-muted">
            Recoverable Items ({eligibleItems.length})
          </div>

          <div className="divide-y divide-border/60">
            {eligibleItems.map((item, idx) => {
              const isRestored = restoredItems.includes(item.trash_path!);

              return (
                <div key={idx} className="p-4 flex items-center justify-between gap-4 text-xs">
                  <div className="space-y-1 truncate max-w-xl">
                    <div className="font-mono text-xs text-text truncate">{item.original_path}</div>
                    <div className="text-[11px] text-text-muted font-mono truncate">
                      Trash location: {item.trash_path}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-medium text-text">{formatBytes(item.size_bytes)}</span>
                    <button
                      onClick={() => apiRevealPath(item.trash_path!)}
                      title="Reveal in File Manager"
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
        </div>
      )}
    </div>
  );
};
