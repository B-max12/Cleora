import React from 'react';
import { useAppStore } from '../../stores/appStore';
import { formatBytes } from '../../lib/format/bytes';
import { Trash2, ArrowRight, X, ShieldCheck } from 'lucide-react';

/**
 * Sticky bottom bar that appears whenever items are selected for cleanup,
 * eliminating confusion around how the multi-select -> review -> Trash flow works.
 */
export const SelectionBar: React.FC = () => {
  const {
    activeView,
    selectedPlanItems,
    clearPlanItems,
    setActiveView,
  } = useAppStore();

  if (
    selectedPlanItems.length === 0 ||
    activeView === 'review_plan' ||
    activeView === 'action_progress'
  ) {
    return null;
  }

  const totalBytes = selectedPlanItems.reduce((sum, item) => sum + item.size_bytes, 0);

  return (
    <div className="px-6 py-3 bg-surface border-t border-accent/40 shadow-lg flex flex-wrap items-center justify-between gap-3 shrink-0 select-none">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-8 h-8 rounded-input bg-accent/15 border border-accent/30 text-accent flex items-center justify-center shrink-0">
          <Trash2 className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold text-text">
              {selectedPlanItems.length}{' '}
              {selectedPlanItems.length === 1 ? 'item' : 'items'} selected
            </span>
            <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-success/15 text-success border border-success/30">
              {formatBytes(totalBytes)}
            </span>
          </div>
          <div className="text-[11px] text-text-muted flex items-center gap-1 mt-0.5">
            <ShieldCheck className="w-3 h-3 text-success shrink-0" />
            <span>Moves to your Trash first — you can undo anytime.</span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={clearPlanItems}
          className="flex items-center gap-1 px-3 py-1.5 rounded-input bg-surface-raised border border-border hover:bg-border text-xs font-medium text-text-muted hover:text-text transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          <span>Clear</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveView('review_plan')}
          className="flex items-center gap-1.5 px-4 py-1.5 rounded-input bg-accent text-accent-contrast text-xs font-semibold shadow-sm hover:opacity-90 transition-opacity cursor-pointer"
        >
          <span>Review &amp; Clean</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
