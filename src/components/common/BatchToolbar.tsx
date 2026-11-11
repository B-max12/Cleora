import React from 'react';
import { CheckSquare, Square, RefreshCcw, Filter, ShieldCheck, Clock } from 'lucide-react';

interface BatchToolbarProps {
  totalCount: number;
  selectedCount: number;
  onSelectAll: () => void;
  onDeselectAll: () => void;
  onInvert: () => void;
  onSelectLowRisk?: () => void;
  onFilterLarge?: () => void;
  onSelectStale?: () => void;
}

export const BatchToolbar: React.FC<BatchToolbarProps> = ({
  totalCount,
  selectedCount,
  onSelectAll,
  onDeselectAll,
  onInvert,
  onSelectLowRisk,
  onFilterLarge,
  onSelectStale,
}) => {
  return (
    <div className="flex items-center justify-between bg-surface-raised border border-border px-4 py-2.5 rounded-card text-xs">
      <div className="flex items-center gap-2">
        <span className="font-semibold text-text">
          {selectedCount} of {totalCount} selected
        </span>
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        <button
          type="button"
          onClick={onSelectAll}
          className="flex items-center gap-1 px-2.5 py-1 rounded-input bg-surface border border-border hover:bg-border text-text font-medium transition-colors cursor-pointer"
        >
          <CheckSquare className="w-3.5 h-3.5 text-accent" />
          <span>All</span>
        </button>

        <button
          type="button"
          onClick={onDeselectAll}
          className="flex items-center gap-1 px-2.5 py-1 rounded-input bg-surface border border-border hover:bg-border text-text-muted hover:text-text font-medium transition-colors cursor-pointer"
        >
          <Square className="w-3.5 h-3.5" />
          <span>None</span>
        </button>

        <button
          type="button"
          onClick={onInvert}
          className="flex items-center gap-1 px-2.5 py-1 rounded-input bg-surface border border-border hover:bg-border text-text font-medium transition-colors cursor-pointer"
        >
          <RefreshCcw className="w-3.5 h-3.5 text-accent" />
          <span>Invert</span>
        </button>

        {onSelectStale && (
          <button
            type="button"
            onClick={onSelectStale}
            className="flex items-center gap-1 px-2.5 py-1 rounded-input bg-surface border border-border hover:bg-border text-text font-medium transition-colors cursor-pointer"
          >
            <Clock className="w-3.5 h-3.5 text-accent" />
            <span>Stale (90+ Days)</span>
          </button>
        )}

        {onSelectLowRisk && (
          <button
            type="button"
            onClick={onSelectLowRisk}
            className="flex items-center gap-1 px-2.5 py-1 rounded-input bg-surface border border-border hover:bg-border text-text font-medium transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-success" />
            <span>Auto Rebuilt Only</span>
          </button>
        )}

        {onFilterLarge && (
          <button
            type="button"
            onClick={onFilterLarge}
            className="flex items-center gap-1 px-2.5 py-1 rounded-input bg-surface border border-border hover:bg-border text-text font-medium transition-colors cursor-pointer"
          >
            <Filter className="w-3.5 h-3.5 text-warning" />
            <span>&gt; 100 MB</span>
          </button>
        )}
      </div>
    </div>
  );
};
