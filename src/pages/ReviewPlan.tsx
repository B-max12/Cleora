import React, { useState, useEffect } from 'react';
import { useAppStore } from '../stores/appStore';
import { formatBytes, cleanDisplayText } from '../lib/format/bytes';
import { apiExecuteCleanupPlan, apiListVolumes } from '../lib/ipc/commands';
import { DangerZoneModal } from '../components/common/DangerZoneModal';
import {
  ShieldAlert,
  Trash2,
  ArrowLeft,
  AlertTriangle,
  Folder,
  FileText,
  HardDrive,
  ArrowRight,
} from 'lucide-react';

export const ReviewPlanPage: React.FC = () => {
  const {
    selectedPlanItems,
    clearPlanItems,
    setActiveView,
    setExecutionSummary,
    volumes,
    setVolumes,
  } = useAppStore();

  const [isExecuting, setIsExecuting] = useState(false);
  const [showDangerModal, setShowDangerModal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (volumes.length === 0) {
      apiListVolumes().then(setVolumes).catch(() => {});
    }
  }, []);

  const totalLogicalBytes = selectedPlanItems.reduce((acc, i) => acc + i.size_bytes, 0);

  const primaryVol =
    volumes.find((v) => v.mount_point === '/') || volumes[0] || null;
  const currentFree = primaryVol?.available_bytes || 0;
  const projectedFree = currentFree + totalLogicalBytes;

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
      setError(cleanDisplayText(err?.toString() || 'Execution failed'));
    } finally {
      setIsExecuting(false);
    }
  };

  if (selectedPlanItems.length === 0) {
    return (
      <div className="p-12 text-center text-text-muted space-y-3 select-none">
        <ShieldAlert className="w-12 h-12 mx-auto stroke-1 text-text-muted" />
        <h3 className="text-sm font-semibold text-text">No items selected yet</h3>
        <p className="text-xs max-w-md mx-auto">
          Check the box next to any files in Clean Up, Installed Apps, Duplicates, or Storage Map — they&apos;ll appear here for a final check before moving to Trash.
        </p>
        <button
          type="button"
          onClick={() => setActiveView('recommendations')}
          className="px-4 py-2 rounded-input bg-accent text-accent-contrast font-medium text-xs shadow cursor-pointer"
        >
          Go to Clean Up
        </button>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 max-w-4xl mx-auto space-y-6 select-none">
      {/* Sticky Safety Header */}
      <div className="p-6 rounded-card bg-surface border border-border shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-bold text-accent uppercase tracking-wider block">
            Final Check Before Moving to Trash
          </span>
          <h1 className="text-xl font-bold tracking-tight text-text">
            Review Selected Items
          </h1>
        </div>
        <div className="text-right">
          <div className="text-xl font-bold text-text">{formatBytes(totalLogicalBytes)}</div>
          <span className="text-xs text-text-muted">
            {selectedPlanItems.length} Items Selected
          </span>
        </div>
      </div>

      {/* Pre Cleanup Free Space Projection Card */}
      {primaryVol && (
        <div className="p-5 rounded-card bg-surface border border-accent/30 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-input bg-accent/15 text-accent flex items-center justify-center shrink-0">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-text text-sm">
                Projected Free Space Estimate ({primaryVol.mount_point})
              </div>
              <div className="text-text-muted">
                Selected: <strong>{formatBytes(totalLogicalBytes)}</strong>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 font-mono text-sm">
            <div className="text-right">
              <span className="text-[10px] font-sans text-text-muted block uppercase">
                Current Free
              </span>
              <span className="font-semibold text-text">{formatBytes(currentFree)}</span>
            </div>
            <ArrowRight className="w-4 h-4 text-accent" />
            <div className="text-right">
              <span className="text-[10px] font-sans text-success block uppercase font-bold">
                After Emptying Trash
              </span>
              <span className="font-bold text-success">{formatBytes(projectedFree)}</span>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-card bg-danger/10 border border-danger/30 text-danger text-xs">
          <strong>Execution Error:</strong> {error}
        </div>
      )}

      {/* Honest Space Disclosures */}
      <div className="p-4 rounded-card bg-warning/10 border border-warning/20 text-xs text-text space-y-2">
        <div className="flex items-center gap-2 font-semibold text-warning">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>Safe OS Trash Guarantee</span>
        </div>
        <p className="text-text-muted">
          Items will be safely moved to your operating system <strong>Trash</strong> across mounted drives. Files remain 100% recoverable until you empty the Trash.
        </p>
      </div>

      {/* Item List */}
      <div className="rounded-card border border-border bg-surface overflow-hidden">
        <div className="p-4 bg-surface-raised border-b border-border flex items-center justify-between text-xs font-semibold text-text-muted">
          <span>Target Path ({selectedPlanItems.length} items)</span>
          <span>Size and Operation</span>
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
          type="button"
          onClick={() => setActiveView('recommendations')}
          className="flex items-center gap-1.5 px-4 py-2 rounded-input border border-border hover:bg-surface-raised text-xs font-medium text-text transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Clean Up Hub</span>
        </button>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={clearPlanItems}
            className="px-4 py-2 rounded-input text-xs text-text-muted hover:text-danger transition-colors font-medium cursor-pointer"
          >
            Clear Selection
          </button>
          <button
            type="button"
            onClick={() => setShowDangerModal(true)}
            disabled={isExecuting}
            className="flex items-center gap-2 px-6 py-2.5 rounded-input bg-danger text-white text-xs font-semibold shadow hover:opacity-95 transition-opacity disabled:opacity-50 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>{isExecuting ? 'Moving to Trash...' : 'Review and Confirm Move to Trash'}</span>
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
