import React, { useState, useMemo, useEffect } from 'react';
import { useAppStore } from '../stores/appStore';
import { formatBytes, cleanDisplayText } from '../lib/format/bytes';
import {
  apiRevealPath,
  apiGetStorageIntelligence,
  apiCompareFolders,
  apiRecordAndListStorageSnapshots,
  apiGetDeepForensics,
  apiQuickPreviewFile,
  apiAddCustomLock,
} from '../lib/ipc/commands';
import type {
  StorageIntelligenceReport,
  FolderComparisonReport,
  StorageSnapshotRecord,
  FolderGrowthDelta,
  FileQuickPreview,
} from '../lib/ipc/types';
import { Treemap } from '../components/charts/Treemap';
import { Sunburst } from '../components/charts/Sunburst';
import { QuickPreviewModal } from '../components/common/QuickPreviewModal';
import {
  Folder,
  FileText,
  ShieldCheck,
  CheckSquare,
  Square,
  ExternalLink,
  LayoutGrid,
  List,
  FolderSearch,
  BarChart3,
  Loader2,
  Disc,
  Eye,
  Lock,
  TrendingUp,
} from 'lucide-react';

export const ExplorerPage: React.FC = () => {
  const {
    scanResult,
    togglePlanItem,
    selectedPlanItems,
    suggestions,
    setActiveView,
    selectedScanPath,
    homeDir,
  } = useAppStore();
  const [filter, setFilter] = useState('');
  const [viewMode, setViewMode] = useState<'table' | 'treemap' | 'sunburst' | 'intel'>('table');
  const [kindFilter, setKindFilter] = useState<'all' | 'dirs' | 'files'>('all');
  const [visibleLimit, setVisibleLimit] = useState(100);
  const [intelReport, setIntelReport] = useState<StorageIntelligenceReport | null>(null);
  const [intelLoading, setIntelLoading] = useState(false);
  const [snapshots, setSnapshots] = useState<StorageSnapshotRecord[]>([]);
  const [growthDeltas, setGrowthDeltas] = useState<FolderGrowthDelta[]>([]);
  const [leftPath, setLeftPath] = useState('');
  const [rightPath, setRightPath] = useState('');
  const [cmpReport, setCmpReport] = useState<FolderComparisonReport | null>(null);
  const [previewData, setPreviewData] = useState<FileQuickPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [focusedPath, setFocusedPath] = useState<string | null>(null);
  const [lockNotice, setLockNotice] = useState<string | null>(null);

  const openQuickPreview = async (path: string) => {
    setPreviewLoading(true);
    try {
      const p = await apiQuickPreviewFile(path);
      setPreviewData(p);
    } catch {
      setPreviewData(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleLockPath = async (path: string) => {
    try {
      await apiAddCustomLock(path, 'Locked from Storage Map');
      setLockNotice(`Locked "${path}" — protected from all future scans and cleanups.`);
      setPreviewData(null);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const onSpace = (e: KeyboardEvent) => {
      if (
        e.key === ' ' &&
        focusedPath &&
        !previewData &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        openQuickPreview(focusedPath);
      }
    };
    window.addEventListener('keydown', onSpace);
    return () => window.removeEventListener('keydown', onSpace);
  }, [focusedPath, previewData]);

  useEffect(() => {
    if (viewMode !== 'intel') return;
    const target = selectedScanPath || homeDir;
    if (!target) return;
    setIntelLoading(true);
    Promise.all([
      apiGetStorageIntelligence(target),
      apiRecordAndListStorageSnapshots(),
      apiGetDeepForensics().catch(() => null),
    ])
      .then(([intel, snaps, forensics]) => {
        setIntelReport(intel);
        setSnapshots(snaps);
        if (forensics?.growth_deltas) setGrowthDeltas(forensics.growth_deltas);
      })
      .finally(() => setIntelLoading(false));
  }, [viewMode, selectedScanPath, homeDir]);

  const handleCompareFolders = async () => {
    if (!leftPath.trim() || !rightPath.trim()) return;
    try {
      const res = await apiCompareFolders(leftPath.trim(), rightPath.trim());
      setCmpReport(res);
    } catch {
      // ignore invalid paths
    }
  };

  const sortedAndFilteredEntries = useMemo(() => {
    if (!scanResult) return [];
    return scanResult.entries
      .filter((e) => {
        if (e.size_bytes === 0) return false;
        if (kindFilter === 'dirs' && !e.is_dir) return false;
        if (kindFilter === 'files' && e.is_dir) return false;
        if (filter && !e.path.toLowerCase().includes(filter.toLowerCase())) return false;
        return true;
      })
      .sort((a, b) => b.size_bytes - a.size_bytes);
  }, [scanResult, filter, kindFilter]);

  if ((!scanResult || scanResult.entries.length === 0) && viewMode !== 'intel') {
    return (
      <div className="p-12 text-center text-text-muted space-y-4 select-none">
        <Folder className="w-12 h-12 mx-auto stroke-1 text-accent" />
        <h3 className="text-sm font-semibold text-text">No folder scan loaded yet</h3>
        <p className="text-xs max-w-md mx-auto">
          Run a folder scan on your Home or Projects directory to explore interactive folder sizes and visual treemap blocks, or open Storage Intelligence directly.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => setActiveView('analyze')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-input bg-accent text-accent-contrast text-xs font-semibold cursor-pointer"
          >
            <FolderSearch className="w-3.5 h-3.5" />
            <span>Scan a Folder</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('intel')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-input bg-surface border border-border hover:bg-surface-raised text-text text-xs font-semibold cursor-pointer"
          >
            <BarChart3 className="w-3.5 h-3.5 text-accent" />
            <span>Open Storage Intelligence</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-6 select-none">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text">
            Storage Map and Largest Items
          </h1>
          <p className="text-sm text-text-muted mt-1">
            Sorted largest first with full recursive folder sizes. Protected Git and system paths are locked.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center bg-surface-raised border border-border rounded-input p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded font-medium transition-colors cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-accent text-accent-contrast shadow-sm'
                  : 'text-text-muted hover:text-text'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Largest List</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('treemap')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded font-medium transition-colors cursor-pointer ${
                viewMode === 'treemap'
                  ? 'bg-accent text-accent-contrast shadow-sm'
                  : 'text-text-muted hover:text-text'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Visual Treemap</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('sunburst')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded font-medium transition-colors cursor-pointer ${
                viewMode === 'sunburst'
                  ? 'bg-accent text-accent-contrast shadow-sm'
                  : 'text-text-muted hover:text-text'
              }`}
            >
              <Disc className="w-3.5 h-3.5" />
              <span>Sunburst Ring</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('intel')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded font-medium transition-colors cursor-pointer ${
                viewMode === 'intel'
                  ? 'bg-accent text-accent-contrast shadow-sm'
                  : 'text-text-muted hover:text-text'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Storage Intelligence</span>
            </button>
          </div>
        </div>
      </div>

      {lockNotice && (
        <div className="p-3 rounded-card bg-success/10 border border-success/30 text-xs text-text flex items-center justify-between gap-2">
          <span>{lockNotice}</span>
          <button type="button" onClick={() => setLockNotice(null)} className="text-text-muted hover:text-text cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {viewMode === 'sunburst' && scanResult ? (
        <Sunburst entries={scanResult.entries} onSelectPath={(p) => setFilter(p)} />
      ) : viewMode === 'intel' ? (
        <div className="space-y-6">
          {/* "Where Did My Space Go?" Delta Timeline */}
          {growthDeltas.length > 0 && (
            <div className="p-5 rounded-card bg-surface border border-accent/30 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-text uppercase tracking-wider">
                <TrendingUp className="w-4 h-4 text-accent" />
                <span>Where Did My Space Go? (Folder Growth Deltas)</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                {growthDeltas.slice(0, 6).map((d) => (
                  <div
                    key={d.folder_path}
                    className="p-3 rounded-input bg-surface-raised border border-border flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-text truncate">{d.folder_name}</div>
                      <div className="text-[10px] font-mono text-text-muted truncate">{d.folder_path}</div>
                    </div>
                    <span
                      className={`font-bold shrink-0 ${
                        d.delta_bytes > 0 ? 'text-warning' : 'text-success'
                      }`}
                    >
                      {d.delta_bytes > 0 ? '+' : '-'}
                      {formatBytes(Math.abs(d.delta_bytes))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {intelLoading ? (
            <div className="p-10 rounded-card bg-surface border border-border flex items-center justify-center gap-2 text-xs text-text-muted">
              <Loader2 className="w-4 h-4 animate-spin text-accent" />
              <span>Analyzing file types, age distribution, and empty folders...</span>
            </div>
          ) : intelReport ? (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-5 rounded-card bg-surface border border-border space-y-3">
                  <h3 className="text-sm font-bold text-text">File Type Breakdown</h3>
                  <div className="space-y-2 text-xs">
                    {intelReport.file_types.map((ft) => (
                      <div key={ft.category} className="flex items-center justify-between">
                        <span className="text-text">{cleanDisplayText(ft.category)}</span>
                        <span className="text-text-muted">
                          {ft.file_count.toLocaleString()} files · {formatBytes(ft.total_bytes)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="p-5 rounded-card bg-surface border border-border space-y-3">
                  <h3 className="text-sm font-bold text-text">File Age Distribution</h3>
                  <div className="space-y-2 text-xs">
                    {intelReport.file_ages.map((fa) => (
                      <div key={fa.label} className="flex items-center justify-between">
                        <span className="text-text">{cleanDisplayText(fa.label)}</span>
                        <span className="text-text-muted">
                          {fa.file_count.toLocaleString()} files · {formatBytes(fa.total_bytes)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {intelReport.empty_folders.length > 0 && (
                <div className="p-5 rounded-card bg-surface border border-border space-y-2">
                  <h3 className="text-sm font-bold text-text">
                    Empty Folders Found ({intelReport.empty_folders.length})
                  </h3>
                  <div className="max-h-48 overflow-y-auto space-y-1 font-mono text-[11px] text-text-muted">
                    {intelReport.empty_folders.map((ef) => (
                      <div key={ef}>{ef}</div>
                    ))}
                  </div>
                </div>
              )}

              {/* Folder Comparison */}
              <div className="p-5 rounded-card bg-surface border border-border space-y-3">
                <h3 className="text-sm font-bold text-text">Folder Comparison</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
                  <input
                    type="text"
                    value={leftPath}
                    onChange={(e) => setLeftPath(e.target.value)}
                    placeholder="First folder path..."
                    className="bg-surface-raised border border-border rounded-input px-3 py-2 text-text"
                  />
                  <input
                    type="text"
                    value={rightPath}
                    onChange={(e) => setRightPath(e.target.value)}
                    placeholder="Second folder path..."
                    className="bg-surface-raised border border-border rounded-input px-3 py-2 text-text"
                  />
                  <button
                    type="button"
                    onClick={handleCompareFolders}
                    className="px-4 py-2 rounded-input bg-accent text-accent-contrast font-semibold cursor-pointer"
                  >
                    Compare Folders
                  </button>
                </div>
                {cmpReport && (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2 text-xs">
                    <div className="p-3 rounded bg-surface-raised border border-border">
                      <div className="text-text-muted">Left</div>
                      <div className="font-bold text-text">
                        {cmpReport.left_files} files ({formatBytes(cmpReport.left_bytes)})
                      </div>
                    </div>
                    <div className="p-3 rounded bg-surface-raised border border-border">
                      <div className="text-text-muted">Right</div>
                      <div className="font-bold text-text">
                        {cmpReport.right_files} files ({formatBytes(cmpReport.right_bytes)})
                      </div>
                    </div>
                    <div className="p-3 rounded bg-surface-raised border border-border">
                      <div className="text-text-muted">Shared Paths</div>
                      <div className="font-bold text-success">{cmpReport.common_relative_count}</div>
                    </div>
                    <div className="p-3 rounded bg-surface-raised border border-border">
                      <div className="text-text-muted">Unique Left / Right</div>
                      <div className="font-bold text-text">
                        {cmpReport.only_in_left_count} / {cmpReport.only_in_right_count}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Storage Growth Snapshots */}
              {snapshots.length > 0 && (
                <div className="p-5 rounded-card bg-surface border border-border space-y-2">
                  <h3 className="text-sm font-bold text-text">
                    Storage Growth Snapshots ({snapshots.length})
                  </h3>
                  <div className="max-h-40 overflow-y-auto divide-y divide-border/50 text-xs">
                    {snapshots.slice(0, 12).map((s) => (
                      <div key={s.id} className="py-1.5 flex items-center justify-between">
                        <span className="font-mono text-text">{s.mount_point}</span>
                        <span className="text-text-muted">
                          {formatBytes(s.used_bytes)} used · {formatBytes(s.available_bytes)} free ·{' '}
                          {new Date(s.recorded_at).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
      ) : viewMode === 'treemap' && scanResult ? (
        <div className="space-y-4">
          <Treemap
            entries={scanResult.entries}
            suggestions={suggestions}
            onSelectPath={(p) => setFilter(p)}
          />
        </div>
      ) : scanResult ? (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter by folder or filename..."
              className="flex-1 min-w-[220px] bg-surface border border-border rounded-input px-3 py-2 text-xs text-text placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-accent"
            />
            <div className="flex items-center gap-1 bg-surface border border-border rounded-input p-0.5 text-xs">
              {(['all', 'dirs', 'files'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKindFilter(k)}
                  className={`px-3 py-1.5 rounded font-medium capitalize cursor-pointer ${
                    kindFilter === k
                      ? 'bg-surface-raised text-accent font-semibold'
                      : 'text-text-muted hover:text-text'
                  }`}
                >
                  {k === 'all' ? 'All' : k === 'dirs' ? 'Folders Only' : 'Files Only'}
                </button>
              ))}
            </div>
            <span className="text-xs text-text-muted whitespace-nowrap">
              {sortedAndFilteredEntries.length.toLocaleString()} items
            </span>
          </div>

          {/* Responsive List */}
          <div className="rounded-card border border-border bg-surface divide-y divide-border/60 overflow-hidden">
            {sortedAndFilteredEntries.slice(0, visibleLimit).map((entry, idx) => {
              const isSelected = selectedPlanItems.some((i) => i.path === entry.path);

              return (
                <div
                  key={idx}
                  onMouseEnter={() => setFocusedPath(entry.path)}
                  className="p-3.5 hover:bg-surface-raised/40 transition-colors flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {entry.is_protected ? (
                      <span
                        title="Protected by safety policy"
                        className="text-[10px] text-text-muted font-semibold px-1.5 py-0.5 rounded bg-surface-raised"
                      >
                        Locked
                      </span>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Select ${entry.path} for Trash`}
                        onClick={() =>
                          togglePlanItem({
                            candidate_id: entry.path,
                            path: entry.path,
                            size_bytes: entry.size_bytes,
                            is_dir: entry.is_dir,
                            risk_label: 'moderate',
                            action: 'trash',
                          })
                        }
                        className="text-text-muted hover:text-accent shrink-0 cursor-pointer"
                      >
                        {isSelected ? (
                          <CheckSquare className="w-4 h-4 text-accent" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    )}

                    {entry.is_dir ? (
                      <Folder className="w-4 h-4 text-accent shrink-0" />
                    ) : (
                      <FileText className="w-4 h-4 text-text-muted shrink-0" />
                    )}

                    <span className="font-mono text-[11px] text-text break-all">
                      {entry.path}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-text-muted whitespace-nowrap">
                      {entry.is_dir ? 'Folder' : entry.is_symlink ? 'Symlink' : 'File'}
                    </span>
                    {entry.is_protected ? (
                      <span className="inline-flex items-center gap-1 text-[10px] text-danger font-semibold bg-danger/10 px-2 py-0.5 rounded-md whitespace-nowrap">
                        <ShieldCheck className="w-3 h-3" />
                        Protected
                      </span>
                    ) : (
                      <span className="inline-flex text-[10px] text-text-muted bg-surface-raised px-2 py-0.5 rounded-md whitespace-nowrap">
                        Selectable
                      </span>
                    )}
                    <span className="font-bold text-text whitespace-nowrap min-w-[72px] text-right">
                      {formatBytes(entry.size_bytes)}
                    </span>
                    {!entry.is_dir && (
                      <button
                        type="button"
                        onClick={() => openQuickPreview(entry.path)}
                        aria-label={`Quick preview ${entry.path}`}
                        title="Quick Preview (Spacebar)"
                        className="p-1.5 rounded bg-surface-raised border border-border text-text-muted hover:text-accent transition-colors inline-flex items-center justify-center cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {!entry.is_protected && (
                      <button
                        type="button"
                        onClick={() => handleLockPath(entry.path)}
                        aria-label={`Lock ${entry.path} permanently`}
                        title="Lock (Never Touch)"
                        className="p-1.5 rounded bg-surface-raised border border-border text-text-muted hover:text-warning transition-colors inline-flex items-center justify-center cursor-pointer"
                      >
                        <Lock className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => apiRevealPath(entry.path)}
                      aria-label={`Reveal ${entry.path} in file manager`}
                      title="Open in File Manager"
                      className="p-1.5 rounded bg-surface-raised border border-border text-text-muted hover:text-accent transition-colors inline-flex items-center justify-center cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {sortedAndFilteredEntries.length > visibleLimit && (
            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + 100)}
                className="px-4 py-2 rounded-input bg-surface border border-border hover:bg-surface-raised text-xs font-semibold text-text cursor-pointer"
              >
                Show 100 More ({sortedAndFilteredEntries.length - visibleLimit} remaining)
              </button>
            </div>
          )}
        </div>
      ) : null}

      <QuickPreviewModal
        preview={previewData}
        loading={previewLoading}
        onClose={() => setPreviewData(null)}
        onLockPath={handleLockPath}
      />
    </div>
  );
};
