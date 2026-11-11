import React from 'react';
import { useAppStore } from '../stores/appStore';
import { formatBytes, cleanDisplayText } from '../lib/format/bytes';
import { Code2, GitBranch, ArrowRight, ShieldCheck } from 'lucide-react';

export const DeveloperPage: React.FC = () => {
  const { suggestions, selectedPlanItems, togglePlanItem, setActiveView } = useAppStore();

  const devCandidates = suggestions.filter((s) =>
    ['node', 'rust', 'python', 'flutter', 'cmake'].includes(s.category.toLowerCase())
  );

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto space-y-8 select-none">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text">Developer Project Cleanup</h1>
          <p className="text-sm text-text-muted mt-1">
            Detect build caches, object files, and external package directories across programming ecosystems.
          </p>
        </div>
        {selectedPlanItems.length > 0 && (
          <button
            onClick={() => setActiveView('review_plan')}
            className="flex items-center gap-2 px-4 py-2 rounded-card bg-accent text-accent-contrast font-medium text-xs shadow hover:opacity-90 cursor-pointer"
          >
            <span>Review Plan ({selectedPlanItems.length})</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Safety Notice */}
      <div className="p-4 rounded-card bg-surface border border-border flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-success shrink-0 mt-0.5" />
        <div className="text-xs text-text-muted space-y-1">
          <strong className="text-text font-semibold">Source Code Protection Active:</strong>
          <p>
            Source code folders and Git repositories are unconditionally protected. Only generated build outputs and dependency caches are offered for cleanup review.
          </p>
        </div>
      </div>

      {devCandidates.length === 0 ? (
        <div className="p-12 text-center text-text-muted space-y-3">
          <Code2 className="w-12 h-12 mx-auto stroke-1" />
          <h3 className="text-sm font-semibold text-text">No developer caches detected</h3>
          <p className="text-xs">Scan a software repository to uncover rebuildable artifacts.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {devCandidates.map((cand) => {
            const isSelected = selectedPlanItems.some((i) => i.path === cand.path);

            return (
              <div
                key={cand.id}
                className="p-5 rounded-card bg-surface border border-border flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-accent bg-accent/10 px-2 py-0.5 rounded-md">
                      {cleanDisplayText(cand.category)}
                    </span>
                    <span className="text-xs font-bold text-text">
                      {formatBytes(cand.logical_bytes)}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-text">
                    {cleanDisplayText(cand.title)}
                  </h3>
                  <div className="font-mono text-[11px] text-text-muted break-all">
                    {cand.path}
                  </div>
                  <p className="text-xs text-text-muted">
                    {cleanDisplayText(cand.rebuild_hint)}
                  </p>
                </div>

                <div className="pt-3 border-t border-border flex items-center justify-between">
                  <span className="text-[11px] text-text-muted flex items-center gap-1">
                    <GitBranch className="w-3.5 h-3.5" />
                    VCS Clean
                  </span>
                  <button
                    onClick={() =>
                      togglePlanItem({
                        candidate_id: cand.id,
                        path: cand.path,
                        size_bytes: cand.logical_bytes,
                        is_dir: true,
                        risk_label: cand.risk,
                        action: 'trash',
                      })
                    }
                    className={`px-3 py-1.5 rounded-input text-xs font-medium transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-accent text-accent-contrast'
                        : 'bg-surface-raised border border-border text-text hover:bg-border'
                    }`}
                  >
                    {isSelected ? 'Selected' : 'Select'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
