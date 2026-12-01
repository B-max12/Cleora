import React, { useEffect, useState } from 'react';
import { useAppStore } from '../stores/appStore';
import { formatBytes, cleanDisplayText } from '../lib/format/bytes';
import {
  apiRevealPath,
  apiListDuplicates,
  apiListSimilarDuplicates,
} from '../lib/ipc/commands';
import type { PlanItem, SimilarFileGroup } from '../lib/ipc/types';
import {
  Copy,
  CheckSquare,
  Square,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Sparkles,
} from 'lucide-react';

export const DuplicatesPage: React.FC = () => {
  const {
    duplicates,
    setDuplicates,
    selectedPlanItems,
    togglePlanItem,
    setSelectedPlanItems,
    setActiveView,
  } = useAppStore();

  const [visibleLimit, setVisibleLimit] = useState(30);
  const [similarGroups, setSimilarGroups] = useState<SimilarFileGroup[]>([]);

  useEffect(() => {
    if (duplicates.length === 0) {
      apiListDuplicates().then(setDuplicates).catch(() => {});
    }
    apiListSimilarDuplicates().then(setSimilarGroups).catch(() => {});
  }, []);

  const totalWastedBytes = duplicates.reduce(
    (sum, g) => sum + g.size_bytes * Math.max(0, g.file_paths.length - 1),
    0
  );

  const handleSelectAllDuplicateCopies = () => {
    const newItems: PlanItem[] = [];
    duplicates.forEach((group, groupIdx) => {
      group.file_paths.forEach((filePath, fileIdx) => {
        if (filePath !== group.primary_copy_to_keep) {
          newItems.push({
            candidate_id: `dup-${groupIdx}-${fileIdx}`,
            path: filePath,
            size_bytes: group.size_bytes,
            is_dir: false,
            risk_label: 'moderate',
            action: 'trash',
          });
        }
      });
    });
    setSelectedPlanItems(newItems);
  };

  if (duplicates.length === 0) {
    return (
      <div className="p-12 text-center text-text-muted space-y-3 select-none">
        <Copy className="w-12 h-12 mx-auto stroke-1 text-accent" />
        <h3 className="text-sm font-semibold text-text">No duplicate files found yet</h3>
        <p className="text-xs max-w-md mx-auto">
          Click Scan Folder to scan your Desktop, Downloads, or Home folder for exact duplicate files 100 KB and larger. Git and build caches are automatically excluded.
        </p>
        <button
          type="button"
          onClick={() => setActiveView('analyze')}
          className="px-4 py-2 rounded-input bg-accent text-accent-contrast text-xs font-semibold cursor-pointer"
        >
          Scan for Duplicates
        </button>
      </div>
    );
  }

  const visibleGroups = duplicates.slice(0, visibleLimit);

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto space-y-6 select-none">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text">Duplicate Files Finder</h1>
          <p className="text-sm text-text-muted mt-1">
            Exact duplicate files 100 KB and larger sorted largest first. One primary copy is always kept safe.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleSelectAllDuplicateCopies}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-card bg-surface border border-border hover:bg-surface-raised text-xs font-semibold text-text cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-accent" />
            <span>Select All Extra Copies ({formatBytes(totalWastedBytes)})</span>
          </button>
          {selectedPlanItems.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveView('review_plan')}
              className="flex items-center gap-2 px-4 py-2 rounded-card bg-accent text-accent-contrast font-semibold text-xs shadow hover:opacity-90 cursor-pointer"
            >
              <span>Review Plan ({selectedPlanItems.length})</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Summary Bar */}
      <div className="p-4 rounded-card bg-surface border border-border flex items-center justify-between text-xs">
        <span className="text-text-muted">
          Showing <strong>{visibleGroups.length}</strong> of{' '}
          <strong>{duplicates.length}</strong> duplicate sets (Git and build caches excluded)
        </span>
        <span className="font-bold text-accent">
          Total Wasted Space: {formatBytes(totalWastedBytes)}
        </span>
      </div>

      <div className="space-y-4">
        {visibleGroups.map((group, groupIdx) => {
          const reclaimable = group.size_bytes * (group.file_paths.length - 1);

          return (
            <div
              key={groupIdx}
              className="rounded-card border border-border bg-surface overflow-hidden"
            >
              <div className="p-3.5 bg-surface-raised border-b border-border flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="text-xs font-bold text-text">
                    Duplicate Set #{groupIdx + 1}
                  </span>
                  <span className="text-[11px] text-text-muted font-mono">
                    {group.file_paths.length} identical copies
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-xs font-bold text-accent">
                    {formatBytes(reclaimable)} wasted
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
                      className={`p-3.5 flex items-center justify-between gap-4 ${
                        isPrimary ? 'bg-success/5' : 'hover:bg-surface-raised/30'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {isPrimary ? (
                          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-success/15 text-success text-[10px] font-bold uppercase tracking-wider shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Keep Original
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              togglePlanItem({
                                candidate_id: `dup-${groupIdx}-${fileIdx}`,
                                path: filePath,
                                size_bytes: group.size_bytes,
                                is_dir: false,
                                risk_label: 'moderate',
                                action: 'trash',
                              })
                            }
                            className="text-text-muted hover:text-accent shrink-0 cursor-pointer"
                          >
                            {isSelected ? (
                              <CheckSquare className="w-5 h-5 text-accent" />
                            ) : (
                              <Square className="w-5 h-5" />
                            )}
                          </button>
                        )}
                        <span className="font-mono text-xs text-text break-all">{filePath}</span>
                      </div>

                      <div className="text-right shrink-0 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => apiRevealPath(filePath)}
                          title="Open in File Manager"
                          className="p-1 rounded text-text-muted hover:text-accent hover:bg-surface-raised transition-colors cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                        {isPrimary ? (
                          <span className="text-xs text-success font-medium">Protected Copy</span>
                        ) : (
                          <span className="text-xs text-text-muted">
                            {isSelected ? 'Selected for Trash' : 'Extra Copy'}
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

      {duplicates.length > visibleLimit && (
        <div className="text-center pt-2">
          <button
            type="button"
            onClick={() => setVisibleLimit((prev) => prev + 30)}
            className="px-4 py-2 rounded-input bg-surface border border-border hover:bg-surface-raised text-xs font-semibold text-text cursor-pointer"
          >
            Load More Duplicate Sets ({duplicates.length - visibleLimit} remaining)
          </button>
        </div>
      )}

      {similarGroups.length > 0 && (
        <section className="space-y-4 pt-4 border-t border-border">
          <div>
            <h2 className="text-base font-bold text-text">
              Approximate Similar Files ({similarGroups.length})
            </h2>
            <p className="text-xs text-text-muted mt-0.5">
              These files have similar names or versions — they may not be 100% identical. Always check before removing.
            </p>
          </div>
          <div className="space-y-3">
            {similarGroups.slice(0, 15).map((sg) => (
              <div
                key={sg.normalized_key}
                className="p-4 rounded-card bg-surface border border-border space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-text">{sg.normalized_key}</span>
                  <span className="px-2 py-0.5 rounded-md bg-warning/10 border border-warning/30 text-warning text-[11px] font-semibold whitespace-nowrap shrink-0">
                    Approximate Match ({sg.confidence_percent}% confidence)
                  </span>
                </div>
                <p className="text-text-muted">{cleanDisplayText(sg.match_reason)}</p>
                <div className="space-y-1 font-mono text-[11px] text-text-muted">
                  {sg.file_paths.map((fp) => (
                    <div key={fp} className="flex items-center justify-between gap-2">
                      <span className="truncate">{fp}</span>
                      <button
                        type="button"
                        onClick={() => apiRevealPath(fp)}
                        className="text-accent hover:underline shrink-0 cursor-pointer"
                      >
                        Reveal
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
