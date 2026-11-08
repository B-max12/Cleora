import React from 'react';
import { useAppStore } from '../stores/appStore';
import { formatBytes } from '../lib/format/bytes';
import { apiRevealPath } from '../lib/ipc/commands';
import { Copy, CheckSquare, Square, ArrowRight, CheckCircle2, ExternalLink } from 'lucide-react';

export const DuplicatesPage: React.FC = () => {
  const { duplicates, selectedPlanItems, togglePlanItem, setActiveView } = useAppStore();

  if (duplicates.length === 0) {
    return (
      <div className="p-12 text-center text-text-muted space-y-3 select-none">
        <Copy className="w-12 h-12 mx-auto stroke-1" />
        <h3 className="text-sm font-semibold text-text">No duplicate groups identified</h3>
        <p className="text-xs">Run a Deep Scan to compute BLAKE3 hashes across matching files.</p>
      </div>
    );
  }

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-8 select-none">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text">Duplicate Content Finder</h1>
          <p className="text-sm text-text-muted mt-1">
            Exact byte-for-byte duplicates verified via BLAKE3 digests. At least one primary copy is always retained.
          </p>
        </div>
        {selectedPlanItems.length > 0 && (
          <button
            onClick={() => setActiveView('review_plan')}
            className="flex items-center gap-2 px-4 py-2 rounded-card bg-accent text-accent-contrast font-medium text-xs shadow hover:opacity-90"
          >
            <span>Review Plan ({selectedPlanItems.length})</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="space-y-6">
        {duplicates.map((group, groupIdx) => {
          const reclaimable = group.size_bytes * (group.file_paths.length - 1);

          return (
            <div key={groupIdx} className="rounded-card border border-border bg-surface overflow-hidden">
              <div className="p-4 bg-surface-raised border-b border-border flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="text-xs font-bold text-text">
                    Duplicate Set #{groupIdx + 1}
                  </span>
                  <span className="text-[11px] text-text-muted font-mono">
                    BLAKE3: {group.digest.substring(0, 16)}...
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-xs font-semibold text-accent">
                    {formatBytes(reclaimable)} reclaimable
                  </span>
                  <span className="text-[11px] text-text-muted ml-2">
                    ({formatBytes(group.size_bytes)} each)
                  </span>
                </div>
              </div>

              <div className="divide-y divide-border/60">
                {group.file_paths.map((filePath, fileIdx) => {
                  const isPrimary = filePath === group.primary_copy_to_keep;
                  const isSelected = selectedPlanItems.some((i) => i.path === filePath);

                  return (
                    <div
                      key={fileIdx}
                      className={`p-4 flex items-center justify-between gap-4 ${
                        isPrimary ? 'bg-success/5' : 'hover:bg-surface-raised/30'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        {isPrimary ? (
                          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-success/15 text-success text-[10px] font-bold uppercase tracking-wider shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Keep Primary
                          </div>
                        ) : (
                          <button
                            onClick={() =>
                              togglePlanItem({
                                candidate_id: `${groupIdx}-${fileIdx}`,
                                path: filePath,
                                size_bytes: group.size_bytes,
                                is_dir: false,
                                risk_label: 'high',
                                action: 'trash',
                              })
                            }
                            className="text-text-muted hover:text-accent shrink-0"
                          >
                            {isSelected ? (
                              <CheckSquare className="w-5 h-5 text-accent" />
                            ) : (
                              <Square className="w-5 h-5" />
                            )}
                          </button>
                        )}
                        <span className="font-mono text-xs text-text truncate max-w-xl">
                          {filePath}
                        </span>
                      </div>

                      <div className="text-right shrink-0 flex items-center gap-2">
                        <button
                          onClick={() => apiRevealPath(filePath)}
                          title="Reveal in File Manager"
                          className="p-1 rounded text-text-muted hover:text-accent hover:bg-surface-raised transition-colors cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                        {isPrimary ? (
                          <span className="text-xs text-success font-medium">Authoritative Copy</span>
                        ) : (
                          <span className="text-xs text-text-muted">
                            {isSelected ? 'Marked for Trash' : 'Duplicate Copy'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
