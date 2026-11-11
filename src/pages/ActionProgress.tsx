import React from 'react';
import { useAppStore } from '../stores/appStore';
import { formatBytes, cleanDisplayText } from '../lib/format/bytes';
import { CheckCircle2, AlertTriangle, XCircle, ArrowRight, RotateCcw } from 'lucide-react';

export const ActionProgressPage: React.FC = () => {
  const { executionSummary, setActiveView } = useAppStore();

  if (!executionSummary) {
    return (
      <div className="p-12 text-center text-text-muted space-y-3 select-none">
        <CheckCircle2 className="w-12 h-12 mx-auto stroke-1" />
        <h3 className="text-sm font-semibold text-text">No recent cleanup operation executed</h3>
        <button
          onClick={() => setActiveView('overview')}
          className="px-4 py-2 rounded-input bg-accent text-accent-contrast font-medium text-xs shadow cursor-pointer"
        >
          Return to Overview
        </button>
      </div>
    );
  }

  const { items_succeeded, items_failed, items_skipped, total_bytes_affected, items } =
    executionSummary;

  return (
    <div className="p-6 md:p-8 max-w-4xl mx-auto space-y-8 select-none">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-text">Cleanup Execution Complete</h1>
        <p className="text-sm text-text-muted mt-1">
          Operation journaled and reconciled with native OS Trash. All processed items remain recoverable.
        </p>
      </div>

      {/* Outcome Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-card bg-surface border border-border">
          <span className="text-xs text-text-muted font-medium">Successfully Moved</span>
          <div className="mt-1 text-xl font-bold text-success">{items_succeeded} Items</div>
        </div>

        <div className="p-4 rounded-card bg-surface border border-border">
          <span className="text-xs text-text-muted font-medium">Space Moved to Trash</span>
          <div className="mt-1 text-xl font-bold text-accent">
            {formatBytes(total_bytes_affected)}
          </div>
        </div>

        <div className="p-4 rounded-card bg-surface border border-border">
          <span className="text-xs text-text-muted font-medium">Skipped or Changed</span>
          <div className="mt-1 text-xl font-bold text-warning">{items_skipped} Items</div>
        </div>

        <div className="p-4 rounded-card bg-surface border border-border">
          <span className="text-xs text-text-muted font-medium">Errors</span>
          <div className="mt-1 text-xl font-bold text-danger">{items_failed} Items</div>
        </div>
      </div>

      {/* Execution Results Table */}
      <div className="rounded-card border border-border bg-surface overflow-hidden">
        <div className="p-4 bg-surface-raised border-b border-border text-xs font-semibold text-text-muted">
          Item Journal Status
        </div>

        <div className="divide-y divide-border/60 max-h-96 overflow-y-auto">
          {items.map((item, idx) => (
            <div key={idx} className="p-3.5 flex items-center justify-between gap-4 text-xs">
              <div className="flex items-center gap-2.5 truncate max-w-lg">
                {item.state === 'completed' ? (
                  <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
                ) : item.state === 'skipped_changed' ? (
                  <AlertTriangle className="w-4 h-4 text-warning shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 text-danger shrink-0" />
                )}
                <div className="truncate">
                  <div className="font-mono text-[11px] text-text truncate">
                    {item.original_path}
                  </div>
                  {item.error_message && (
                    <div className="text-[10px] text-danger">
                      {cleanDisplayText(item.error_message)}
                    </div>
                  )}
                </div>
              </div>

              <div className="text-right shrink-0">
                <span className="font-medium text-text block">{formatBytes(item.size_bytes)}</span>
                <span
                  className={`text-[10px] font-semibold uppercase ${
                    item.state === 'completed'
                      ? 'text-success'
                      : item.state === 'skipped_changed'
                      ? 'text-warning'
                      : 'text-danger'
                  }`}
                >
                  {cleanDisplayText(item.state)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Actions */}
      <div className="flex items-center justify-between pt-4 border-t border-border">
        <button
          onClick={() => setActiveView('recovery')}
          className="flex items-center gap-1.5 px-4 py-2 rounded-input bg-surface border border-border hover:bg-surface-raised text-xs font-medium text-text transition-colors cursor-pointer"
        >
          <RotateCcw className="w-4 h-4 text-accent" />
          <span>Open Recovery Center</span>
        </button>

        <button
          onClick={() => setActiveView('overview')}
          className="flex items-center gap-2 px-6 py-2 rounded-input bg-accent text-accent-contrast text-xs font-semibold shadow hover:opacity-90 transition-opacity cursor-pointer"
        >
          <span>Done</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
