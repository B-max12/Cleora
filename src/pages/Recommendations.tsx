import React from 'react';
import { useAppStore } from '../stores/appStore';
import { formatBytes } from '../lib/format/bytes';
import { apiRevealPath } from '../lib/ipc/commands';
import { BatchToolbar } from '../components/common/BatchToolbar';
import type { PlanItem } from '../lib/ipc/types';
import { Sparkles, ShieldCheck, CheckSquare, Square, ArrowRight, Layers, ExternalLink } from 'lucide-react';

export const RecommendationsPage: React.FC = () => {
  const {
    suggestions,
    selectedPlanItems,
    togglePlanItem,
    setSelectedPlanItems,
    clearPlanItems,
    setActiveView,
  } = useAppStore();

  const handleSelectAll = () => {
    const items: PlanItem[] = suggestions.map((sug) => ({
      candidate_id: sug.id,
      path: sug.path,
      size_bytes: sug.logical_bytes,
      is_dir: true,
      risk_label: sug.risk,
      action: 'trash',
    }));
    setSelectedPlanItems(items);
  };

  const handleInvert = () => {
    const currentSelectedPaths = new Set(selectedPlanItems.map((i) => i.path));
    const items: PlanItem[] = suggestions
      .filter((sug) => !currentSelectedPaths.has(sug.path))
      .map((sug) => ({
        candidate_id: sug.id,
        path: sug.path,
        size_bytes: sug.logical_bytes,
        is_dir: true,
        risk_label: sug.risk,
        action: 'trash',
      }));
    setSelectedPlanItems(items);
  };

  const handleSelectLowRisk = () => {
    const items: PlanItem[] = suggestions
      .filter((sug) => sug.risk === 'r1_low')
      .map((sug) => ({
        candidate_id: sug.id,
        path: sug.path,
        size_bytes: sug.logical_bytes,
        is_dir: true,
        risk_label: sug.risk,
        action: 'trash',
      }));
    setSelectedPlanItems(items);
  };

  const handleFilterLarge = () => {
    const items: PlanItem[] = suggestions
      .filter((sug) => sug.logical_bytes > 500_000_000)
      .map((sug) => ({
        candidate_id: sug.id,
        path: sug.path,
        size_bytes: sug.logical_bytes,
        is_dir: true,
        risk_label: sug.risk,
        action: 'trash',
      }));
    setSelectedPlanItems(items);
  };

  if (suggestions.length === 0) {
    return (
      <div className="p-12 text-center text-text-muted space-y-3 select-none">
        <Sparkles className="w-12 h-12 mx-auto stroke-1" />
        <h3 className="text-sm font-semibold text-text">No recommendations found</h3>
        <p className="text-xs">Run a scan on a developer directory or drive to detect candidates.</p>
      </div>
    );
  }

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-8 select-none">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text">Recommendations Hub</h1>
          <p className="text-sm text-text-muted mt-1">
            Reasoned candidates with verifiable proof and rebuild explanations. Review before taking action.
          </p>
        </div>
        {selectedPlanItems.length > 0 && (
          <button
            onClick={() => setActiveView('review_plan')}
            className="flex items-center gap-2 px-4 py-2 rounded-card bg-accent text-accent-contrast font-medium text-xs shadow hover:opacity-90 transition-opacity"
          >
            <span>Review Plan ({selectedPlanItems.length} selected)</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Batch Action Toolbar */}
      <BatchToolbar
        totalCount={suggestions.length}
        selectedCount={selectedPlanItems.length}
        onSelectAll={handleSelectAll}
        onDeselectAll={clearPlanItems}
        onInvert={handleInvert}
        onSelectLowRisk={handleSelectLowRisk}
        onFilterLarge={handleFilterLarge}
      />

      {/* Suggestion Cards */}
      <div className="space-y-4">
        {suggestions.map((sug) => {
          const isSelected = selectedPlanItems.some((i) => i.path === sug.path);

          return (
            <div
              key={sug.id}
              className={`p-6 rounded-card border transition-all ${
                isSelected ? 'bg-accent/5 border-accent' : 'bg-surface border-border hover:border-text-muted'
              }`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <button
                    onClick={() =>
                      togglePlanItem({
                        candidate_id: sug.id,
                        path: sug.path,
                        size_bytes: sug.logical_bytes,
                        is_dir: true,
                        risk_label: sug.risk,
                        action: 'trash',
                      })
                    }
                    className="mt-0.5 text-text-muted hover:text-accent"
                  >
                    {isSelected ? (
                      <CheckSquare className="w-5 h-5 text-accent" />
                    ) : (
                      <Square className="w-5 h-5" />
                    )}
                  </button>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-text">{sug.title}</h3>
                      <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-surface-raised border border-border text-text-muted">
                        {sug.category}
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-warning/10 text-warning border border-warning/20">
                        {sug.risk === 'r1_low' ? 'Low Risk (Regenerable)' : 'Moderate Risk (Reproducible)'}
                      </span>
                    </div>
                    <div className="font-mono text-xs text-text-muted">{sug.path}</div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-base font-bold text-text">{formatBytes(sug.logical_bytes)}</div>
                  <span className="text-[11px] text-text-muted block">Reclaimable space</span>
                </div>
              </div>

              {/* Evidence & Explanation Box */}
              <div className="mt-4 p-3.5 rounded-input bg-surface-raised border border-border/80 space-y-2 text-xs">
                <div className="flex items-start gap-2 text-text">
                  <ShieldCheck className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                  <span>
                    <strong>Why this was found:</strong> {sug.explanation}
                  </span>
                </div>
                <div className="flex items-start gap-2 text-text-muted">
                  <Layers className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    <strong>Rebuild instructions:</strong> {sug.rebuild_hint}
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="mt-4 flex items-center justify-between text-xs pt-2">
                <span className="text-[11px] text-text-muted">
                  Recovery mode: <strong>Move to OS Trash (Recoverable)</strong>
                </span>
                <div className="flex gap-2">
                  <button
                    onClick={() => apiRevealPath(sug.path)}
                    title="Reveal in File Manager"
                    className="px-2.5 py-1.5 rounded-input bg-surface-raised border border-border text-text-muted hover:text-accent hover:bg-border transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Reveal</span>
                  </button>
                  <button
                    onClick={() =>
                      togglePlanItem({
                        candidate_id: sug.id,
                        path: sug.path,
                        size_bytes: sug.logical_bytes,
                        is_dir: true,
                        risk_label: sug.risk,
                        action: 'trash',
                      })
                    }
                    className={`px-3 py-1.5 rounded-input font-medium transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-accent text-accent-contrast'
                        : 'bg-surface-raised border border-border text-text hover:bg-border'
                    }`}
                  >
                    {isSelected ? 'Selected for Plan' : 'Select for Review'}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
