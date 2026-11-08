import React, { useState } from 'react';
import { useAppStore } from '../stores/appStore';
import { formatBytes } from '../lib/format/bytes';
import { apiExecuteCleanupPlan } from '../lib/ipc/commands';
import { DangerZoneModal } from '../components/common/DangerZoneModal';
import {
  ShieldAlert,
  Trash2,
  ArrowLeft,
  AlertTriangle,
  Folder,
  FileText,
} from 'lucide-react';

export const ReviewPlanPage: React.FC = () => {
  const {
    selectedPlanItems,
    clearPlanItems,
    setActiveView,
    setExecutionSummary,
  } = useAppStore();

  const [isExecuting, setIsExecuting] = useState(false);
  const [showDangerModal, setShowDangerModal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalLogicalBytes = selectedPlanItems.reduce((acc, i) => acc + i.size_bytes, 0);

  const handleConfirmAndExecute = async () => {
    setShowDangerModal(false);
    setIsExecuting(true);
    setError(null);
    try {
      const summary = await apiExecuteCleanupPlan(selectedPlanItems);
      setExecutionSummary(summary);
      clearPlanItems();
      setActiveView('action_progress');
    } catch (err: any) {
      setError(err?.toString() || 'Execution failed');
    } finally {
      setIsExecuting(false);
    }
  };

  if (selectedPlanItems.length === 0) {
    return (
      <div className="p-12 text-center text-text-muted space-y-3 select-none">
        <ShieldAlert className="w-12 h-12 mx-auto stroke-1 text-text-muted" />
        <h3 className="text-sm font-semibold text-text">No items selected in cleanup plan</h3>
        <p className="text-xs">
          Select items from Recommendations, Duplicates, or Explorer to prepare a safe cleanup plan.
        </p>
        <button
          onClick={() => setActiveView('recommendations')}
          className="px-4 py-2 rounded-input bg-accent text-accent-contrast font-medium text-xs shadow"
        >
          Browse Recommendations
        </button>
      </div>
    );
  }

  return (
    <div className="p-8 max-w-4xl mx-auto space-y-8 select-none">
      {/* Sticky Safety Header */}
      <div className="p-6 rounded-card bg-surface border border-border shadow-sm flex items-center justify-between">
        <div>
          <span className="text-[11px] font-bold text-accent uppercase tracking-wider block">
            Mandatory Verification Gate
          </span>
          <h1 className="text-xl font-bold tracking-tight text-text">Review before anything changes</h1>
        </div>
        <div className="text-right">
          <div className="text-xl font-bold text-text">{formatBytes(totalLogicalBytes)}</div>
          <span className="text-xs text-text-muted">Total Selected</span>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-card bg-danger/10 border border-danger/30 text-danger text-xs">
          <strong>Execution Error:</strong> {error}
        </div>
      )}

      {/* Honest Space Disclosures */}
      <div className="p-4 rounded-card bg-warning/10 border border-warning/20 text-xs text-text space-y-2">
        <div className="flex items-center gap-2 font-semibold text-warning">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>Honest Space Accounting Notice (SB-08)</span>
        </div>
        <p className="text-text-muted">
          Items will be safely moved to your operating system's <strong>Trash / Recycle Bin</strong>. Disk capacity will only be physically freed after the Trash is emptied. Files remain fully recoverable until that time.
        </p>
      </div>

      {/* Item List */}
      <div className="rounded-card border border-border bg-surface overflow-hidden">
        <div className="p-4 bg-surface-raised border-b border-border flex items-center justify-between text-xs font-semibold text-text-muted">
          <span>Target Path ({selectedPlanItems.length} items)</span>
          <span>Size / Operation</span>
        </div>

        <div className="divide-y divide-border/60 max-h-96 overflow-y-auto">
          {selectedPlanItems.map((item, idx) => (
            <div key={idx} className="p-3.5 flex items-center justify-between gap-4 text-xs">
              <div className="flex items-center gap-2.5 truncate max-w-lg">
                {item.is_dir ? (
                  <Folder className="w-4 h-4 text-accent shrink-0" />
                ) : (
                  <FileText className="w-4 h-4 text-text-muted shrink-0" />
                )}
                <span className="font-mono text-[11px] truncate">{item.path}</span>
              </div>
              <div className="text-right shrink-0">
                <span className="font-medium text-text block">{formatBytes(item.size_bytes)}</span>
                <span className="text-[10px] text-text-muted uppercase tracking-wider">
                  Move to Trash
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Confirmation Actions */}
      <div className="flex items-center justify-between pt-4 border-t border-border">
        <button
          onClick={() => setActiveView('recommendations')}
          className="flex items-center gap-1.5 px-4 py-2 rounded-input border border-border hover:bg-surface-raised text-xs font-medium text-text transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Recommendations</span>
        </button>

        <div className="flex items-center gap-3">
          <button
            onClick={clearPlanItems}
            className="px-4 py-2 rounded-input text-xs text-text-muted hover:text-danger transition-colors font-medium"
          >
            Clear Selection
          </button>
          <button
            onClick={() => setShowDangerModal(true)}
            disabled={isExecuting}
            className="flex items-center gap-2 px-6 py-2.5 rounded-input bg-danger text-white text-xs font-semibold shadow hover:opacity-95 transition-opacity disabled:opacity-50 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>{isExecuting ? 'Moving to Trash...' : 'Review & Confirm Move to Trash'}</span>
          </button>
        </div>
      </div>

      <DangerZoneModal
        isOpen={showDangerModal}
        onClose={() => setShowDangerModal(false)}
        onConfirm={handleConfirmAndExecute}
        itemCount={selectedPlanItems.length}
        totalBytes={totalLogicalBytes}
      />
    </div>
  );
};
