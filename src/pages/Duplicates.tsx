import React, { useEffect, useState } from 'react';
import { useAppStore } from '../stores/appStore';
import { formatBytes, cleanDisplayText } from '../lib/format/bytes';
import {
  apiRevealPath,
  apiListDuplicates,
  apiListSimilarDuplicates,
  apiDeduplicateKeepBoth,
  apiFindSimilarPhotos,
  apiPickDirectory,
} from '../lib/ipc/commands';
import type {
  PerceptualPhotoGroup,
  PlanItem,
  SimilarFileGroup,
} from '../lib/ipc/types';
import { ConfirmActionModal } from '../components/common/ConfirmActionModal';
import { InfoTip } from '../components/common/InfoTip';
import {
  Copy,
  CheckSquare,
  Square,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Sparkles,
  Link2,
  Image as ImageIcon,
  FolderOpen,
  Loader2,
} from 'lucide-react';

export const DuplicatesPage: React.FC = () => {
  const {
    duplicates,
    setDuplicates,
    selectedPlanItems,
    togglePlanItem,
    setSelectedPlanItems,
    setActiveView,
    selectedScanPath,
    homeDir,
  } = useAppStore();

  const [activeTab, setActiveTab] = useState<'exact' | 'photos'>('exact');
  const [visibleLimit, setVisibleLimit] = useState(30);
  const [similarGroups, setSimilarGroups] = useState<SimilarFileGroup[]>([]);
  const [photoRoot, setPhotoRoot] = useState(selectedScanPath || homeDir || '');
  const [photoGroups, setPhotoGroups] = useState<PerceptualPhotoGroup[]>([]);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [linkingPath, setLinkingPath] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    title: string;
    detail: string;
  } | null>(null);

  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
    details: string[];
    confirmLabel: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    description: '',
    details: [],
    confirmLabel: 'Confirm',
    onConfirm: () => {},
  });

  useEffect(() => {
    if (duplicates.length === 0) {
      apiListDuplicates().then(setDuplicates).catch(() => {});
    }
    apiListSimilarDuplicates().then(setSimilarGroups).catch(() => {});
    if (!photoRoot && (selectedScanPath || homeDir)) {
      setPhotoRoot(selectedScanPath || homeDir);
    }
  }, [selectedScanPath, homeDir]);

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

  const requestKeepBothDedup = (primaryPath: string, duplicatePath: string, sizeBytes: number) => {
    setConfirmModal({
      isOpen: true,
      title: 'Keep Both Paths, Use Space Once',
      description:
        'Cleora verifies both files have an identical BLAKE3 hash, then replaces the duplicate with a Copy-on-Write Reflink (or same-drive Hardlink). Both folder paths stay usable while duplicate disk space is reclaimed.',
      details: [
        `Keep Primary: ${primaryPath}`,
        `Link Duplicate: ${duplicatePath}`,
        `Space Reclaimed: ${formatBytes(sizeBytes)}`,
      ],
      confirmLabel: 'Deduplicate & Keep Both Paths',
      onConfirm: async () => {
        setConfirmModal((p) => ({ ...p, isOpen: false }));
        setLinkingPath(duplicatePath);
        setBanner(null);
        try {
          const res = await apiDeduplicateKeepBoth(primaryPath, duplicatePath, true);
          setBanner({
            type: 'success',
            title: `Saved ${formatBytes(res.bytes_saved)} via ${res.mode === 'cow_reflink' ? 'CoW Reflink' : 'Verified Hardlink'}`,
            detail: res.note,
          });
        } catch (err: any) {
          setBanner({
            type: 'error',
            title: 'Link deduplication notice',
            detail: cleanDisplayText(err?.toString() || 'Could not deduplicate'),
          });
        } finally {
          setLinkingPath(null);
        }
      },
    });
  };

  const handleScanPhotos = async () => {
    const dir = photoRoot.trim() || homeDir;
    if (!dir) return;
    setPhotoLoading(true);
    setBanner(null);
    try {
      const groups = await apiFindSimilarPhotos(dir);
      setPhotoGroups(groups);
    } catch (err: any) {
      setBanner({
        type: 'error',
        title: 'Visual photo scan failed',
        detail: cleanDisplayText(err?.toString() || 'Error'),
      });
    } finally {
      setPhotoLoading(false);
    }
  };

  const handleSelectLowerResPhotos = () => {
    const items: PlanItem[] = [];
    photoGroups.forEach((grp) => {
      grp.photos.forEach((p, idx) => {
        if (p.path !== grp.recommended_keep_path) {
          items.push({
            candidate_id: `pdup-${grp.group_id}-${idx}`,
            path: p.path,
            size_bytes: p.size_bytes,
            is_dir: false,
            risk_label: 'moderate',
            action: 'trash',
          });
        }
      });
    });
    setSelectedPlanItems(items);
  };

  const visibleGroups = duplicates.slice(0, visibleLimit);

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto space-y-6 select-none">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-text">Duplicate Files Finder</h1>
            <InfoTip
              title="Exact vs. Visual Duplicates & Reflinks"
              text="Exact Duplicates verify every byte with BLAKE3 (and let you keep both paths via Reflink/Hardlink!). Similar Photos uses offline 64-bit perceptual hashing (dHash) to catch resized or burst photos."
            />
          </div>
          <p className="text-sm text-text-muted mt-1">
            Find 100% exact duplicates or visually similar photos. One original copy is always protected.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('exact')}
            className={`px-3.5 py-2 rounded-input text-xs font-semibold border cursor-pointer ${
              activeTab === 'exact'
                ? 'bg-accent text-accent-contrast border-accent'
                : 'bg-surface border-border text-text-muted hover:text-text'
            }`}
          >
            Exact Duplicates ({duplicates.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('photos')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-input text-xs font-semibold border cursor-pointer ${
              activeTab === 'photos'
                ? 'bg-accent text-accent-contrast border-accent'
                : 'bg-surface border-border text-text-muted hover:text-text'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Similar Photos (Visual)</span>
          </button>
        </div>
      </div>

      {/* Status Banner */}
      {banner && (
        <div
          className={`p-4 rounded-card border flex items-start justify-between gap-4 text-xs ${
            banner.type === 'success'
              ? 'bg-success/10 border-success/30 text-text'
              : 'bg-warning/10 border-warning/30 text-text'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
            )}
            <div>
              <div className="font-semibold">{banner.title}</div>
              <div className="text-text-muted">{banner.detail}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-text-muted hover:text-text cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {activeTab === 'photos' ? (
        <div className="space-y-4">
          <div className="p-4 rounded-card bg-surface border border-border flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={photoRoot}
              onChange={(e) => setPhotoRoot(e.target.value)}
              placeholder="Folder containing photos (e.g. Pictures or Downloads)..."
              aria-label="Folder to scan for visually similar photos"
              className="flex-1 min-w-[220px] px-3 py-2 rounded-input bg-surface-raised border border-border text-xs font-mono text-text focus:outline-none focus:border-accent"
            />
            <button
              type="button"
              onClick={async () => {
                const p = await apiPickDirectory();
                if (p) setPhotoRoot(p);
              }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-input bg-surface-raised border border-border text-xs font-medium text-text cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5 text-accent" />
              <span>Browse</span>
            </button>
            <button
              type="button"
              disabled={photoLoading || !photoRoot.trim()}
              onClick={handleScanPhotos}
              className="flex items-center gap-1.5 px-4 py-2 rounded-input bg-accent text-accent-contrast text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {photoLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>{photoLoading ? 'Computing Perceptual dHash...' : 'Find Similar Photos'}</span>
            </button>
          </div>

          {photoGroups.length > 0 && (
            <div className="flex items-center justify-between p-3.5 rounded-card bg-surface border border-border text-xs">
              <span className="text-text-muted">
                Found <strong>{photoGroups.length}</strong> visually similar photo groups (offline dHash)
              </span>
              <button
                type="button"
                onClick={handleSelectLowerResPhotos}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-accent text-accent-contrast font-semibold cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Auto-Select Lower-Res Copies</span>
              </button>
            </div>
          )}

          {photoGroups.length === 0 ? (
            <div className="p-10 rounded-card bg-surface border border-border text-center text-xs text-text-muted space-y-2">
              <ImageIcon className="w-10 h-10 mx-auto text-accent stroke-1" />
              <div className="font-semibold text-text">Offline Perceptual Photo Similarity</div>
              <p className="max-w-md mx-auto">
                Pick a photo folder and click <strong>Find Similar Photos</strong> to detect resized copies, burst shots, and re-saved images — automatically highlighting the highest-resolution original to keep.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {photoGroups.map((grp, idx) => (
                <div key={grp.group_id} className="rounded-card bg-surface border border-border overflow-hidden">
                  <div className="px-4 py-3 bg-surface-raised border-b border-border flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-text">Visual Match Group #{idx + 1}</span>
                      <span className="px-2 py-0.5 rounded bg-accent/15 text-accent font-semibold">
                        {grp.similarity_pct}% visual match
                      </span>
                    </div>
                    <span className="font-semibold text-success">
                      Reclaimable: {formatBytes(grp.reclaimable_bytes)}
                    </span>
                  </div>
                  <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
                    {grp.photos.map((photo, pIdx) => {
                      const isKeep = photo.path === grp.recommended_keep_path;
                      const isSelected = selectedPlanItems.some((i) => i.path === photo.path);
                      return (
                        <div
                          key={photo.path}
                          className={`p-3 rounded-card border flex items-center gap-3 ${
                            isKeep
                              ? 'bg-success/5 border-success/30'
                              : isSelected
                              ? 'bg-accent/10 border-accent/40'
                              : 'bg-surface-raised/40 border-border'
                          }`}
                        >
                          {photo.thumbnail_data_url && (
                            <img
                              src={photo.thumbnail_data_url}
                              alt={photo.name}
                              className="w-16 h-16 rounded object-cover border border-border shrink-0"
                            />
                          )}
                          <div className="min-w-0 flex-1 space-y-1 text-xs">
                            <div className="font-semibold text-text truncate">{photo.name}</div>
                            <div className="text-[11px] text-text-muted">
                              {photo.width}×{photo.height} • {formatBytes(photo.size_bytes)}
                            </div>
                            <div className="flex items-center gap-2 pt-1">
                              {isKeep ? (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-success/15 text-success">
                                  Keep Highest Res
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    togglePlanItem({
                                      candidate_id: `pdup-${grp.group_id}-${pIdx}`,
                                      path: photo.path,
                                      size_bytes: photo.size_bytes,
                                      is_dir: false,
                                      risk_label: 'moderate',
                                      action: 'trash',
                                    })
                                  }
                                  className="text-[11px] font-semibold px-2.5 py-1 rounded bg-surface border border-border hover:border-accent text-text cursor-pointer"
                                >
                                  {isSelected ? 'Selected for Trash' : 'Select for Trash'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => apiRevealPath(photo.path)}
                                aria-label={`Reveal ${photo.name}`}
                                className="p-1 text-text-muted hover:text-text cursor-pointer"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : duplicates.length === 0 ? (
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
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-text-muted">
              Showing <strong>{visibleGroups.length}</strong> of{' '}
              <strong>{duplicates.length}</strong> exact sets • Total wasted:{' '}
              <strong className="text-accent">{formatBytes(totalWastedBytes)}</strong>
            </span>
            <div className="flex items-center gap-2">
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
                      const isLinking = linkingPath === filePath;

                      return (
                        <div
                          key={filePath}
                          className={`p-3.5 flex flex-wrap items-center justify-between gap-3 transition-colors ${
                            isPrimary
                              ? 'bg-success/5'
                              : isSelected
                              ? 'bg-accent/5'
                              : 'hover:bg-surface-raised/30'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            {isPrimary ? (
                              <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-success/15 text-success border border-success/30 shrink-0">
                                <CheckCircle2 className="w-3 h-3" />
                                Keep Original
                              </span>
                            ) : (
                              <button
                                type="button"
                                aria-label={`Select duplicate ${filePath} for Trash`}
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
                                className="text-text-muted hover:text-accent cursor-pointer shrink-0"
                              >
                                {isSelected ? (
                                  <CheckSquare className="w-4 h-4 text-accent" />
                                ) : (
                                  <Square className="w-4 h-4" />
                                )}
                              </button>
                            )}
                            <span className="font-mono text-xs text-text break-all">
                              {cleanDisplayText(filePath)}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {!isPrimary && (
                              <button
                                type="button"
                                disabled={linkingPath !== null}
                                onClick={() =>
                                  requestKeepBothDedup(
                                    group.primary_copy_to_keep,
                                    filePath,
                                    group.size_bytes
                                  )
                                }
                                title="Replace duplicate with a CoW Reflink or Hardlink so both paths stay usable while freeing space"
                                className="flex items-center gap-1 px-2.5 py-1 rounded-input bg-surface-raised border border-border hover:border-accent/50 text-[11px] font-semibold text-text cursor-pointer disabled:opacity-50"
                              >
                                {isLinking ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Link2 className="w-3 h-3 text-accent" />
                                )}
                                <span>Keep Both, Free Space</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => apiRevealPath(filePath)}
                              aria-label={`Reveal ${filePath} in file manager`}
                              title="Open in File Manager"
                              className="p-1.5 rounded text-text-muted hover:text-text hover:bg-surface-raised cursor-pointer"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </button>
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
            <div className="text-center">
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + 30)}
                className="px-4 py-2 rounded-input bg-surface border border-border hover:bg-surface-raised text-xs font-medium text-text cursor-pointer"
              >
                Load More Duplicate Sets ({duplicates.length - visibleLimit} remaining)
              </button>
            </div>
          )}

          {similarGroups.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-border">
              <div>
                <h2 className="text-sm font-bold text-text">
                  Approximate Similar Files ({similarGroups.length})
                </h2>
                <p className="text-xs text-text-muted">
                  These files have similar names or versions — they may not be 100% identical. Always check before removing.
                </p>
              </div>
              <div className="space-y-2.5">
                {similarGroups.slice(0, 15).map((sg, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-card bg-surface border border-border space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-text">{sg.normalized_key}</span>
                      <span className="text-[11px] px-2 py-0.5 rounded bg-warning/15 text-warning font-semibold">
                        {sg.confidence_percent}% • {sg.match_reason}
                      </span>
                    </div>
                    <div className="space-y-1">
                      {sg.file_paths.map((fp) => (
                        <div key={fp} className="flex items-center justify-between gap-2 font-mono text-[11px] text-text-muted">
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
            </div>
          )}
        </>
      )}

      <ConfirmActionModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        description={confirmModal.description}
        details={confirmModal.details}
        confirmLabel={confirmModal.confirmLabel}
        onClose={() => setConfirmModal((p) => ({ ...p, isOpen: false }))}
        onConfirm={confirmModal.onConfirm}
      />
    </div>
  );
};
