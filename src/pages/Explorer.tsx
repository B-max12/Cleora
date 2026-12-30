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
  apiCompressFileLossless,
  apiFreezeProjectFolder,
  apiCancelScan,
} from '../lib/ipc/commands';
import type {
  StorageIntelligenceReport,
  FolderComparisonReport,
  StorageSnapshotRecord,
  FolderGrowthDelta,
  FileQuickPreview,
} from '../lib/ipc/types';
import {
  LiquidTreemap,
  classifyEntryCategory,
  computeAgeDays,
  entryMatchesFilter,
  type LiquidTreeNode,
  type MapCategory,
  type MapFilterConfig,
} from '../components/charts/LiquidTreemap';
import { LayerTrail3D } from '../components/charts/LayerTrail3D';
import { Sunburst } from '../components/charts/Sunburst';
import { QuickPreviewModal } from '../components/common/QuickPreviewModal';
import { ConfirmActionModal } from '../components/common/ConfirmActionModal';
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
  Layers,
  Filter,
  Archive,
  Trash2,
  X,
  ArrowRight,
  Radio,
  Sparkles,
} from 'lucide-react';

const SIZE_PRESETS: Array<{ label: string; bytes: number }> = [
  { label: 'Any', bytes: 0 },
  { label: '10 MB', bytes: 10 * 1_048_576 },
  { label: '100 MB', bytes: 100 * 1_048_576 },
  { label: '1 GB', bytes: 1_073_741_824 },
  { label: '5 GB', bytes: 5 * 1_073_741_824 },
];

const AGE_PRESETS: Array<{ label: string; days: number }> = [
  { label: 'Any', days: 0 },
  { label: '1 mo', days: 30 },
  { label: '3 mo', days: 90 },
  { label: '6 mo', days: 180 },
  { label: '1 yr', days: 365 },
];

const CATEGORY_PILLS: Array<{ id: MapCategory; label: string; dot: string }> = [
  { id: 'cache', label: 'Caches', dot: '#FFBA08' },
  { id: 'ai_model', label: 'AI Models', dot: '#006D77' },
  { id: 'vm_disk', label: 'VMs / ISOs', dot: '#9D0208' },
  { id: 'archive', label: 'Archives / SQL', dot: '#344E41' },
  { id: 'media', label: 'Media', dot: '#83C5BE' },
  { id: 'protected', label: 'Protected', dot: '#9D0208' },
];

export const ExplorerPage: React.FC = () => {
  const {
    scanResult,
    isScanning,
    scanProgress,
    liveScanEntries,
    togglePlanItem,
    selectedPlanItems,
    suggestions,
    setActiveView,
    selectedScanPath,
    homeDir,
  } = useAppStore();

  const [viewMode, setViewMode] = useState<'liquid' | 'trail3d' | 'sunburst' | 'table' | 'intel'>(
    'liquid'
  );
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [filterMode, setFilterMode] = useState<'all' | 'matches'>('all');
  const [minSizeBytes, setMinSizeBytes] = useState(0);
  const [minAgeDays, setMinAgeDays] = useState(0);
  const [selectedCategories, setSelectedCategories] = useState<MapCategory[]>([]);
  const [filter, setFilter] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'dirs' | 'files'>('all');
  const [visibleLimit, setVisibleLimit] = useState(100);

  const [trailTargetPath, setTrailTargetPath] = useState<string | null>(null);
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
  const [actionNotice, setActionNotice] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const [busyPath, setBusyPath] = useState<string | null>(null);
  const [freezeConfirmPath, setFreezeConfirmPath] = useState<string | null>(null);

  const activeEntries = useMemo(() => {
    if (isScanning && liveScanEntries.length > 0) return liveScanEntries;
    return scanResult?.entries ?? [];
  }, [isScanning, liveScanEntries, scanResult]);

  const filterConfig = useMemo<MapFilterConfig>(
    () => ({
      mode: filterMode,
      minSizeBytes,
      minAgeDays,
      categories: selectedCategories,
      searchQuery: filter,
    }),
    [filterMode, minSizeBytes, minAgeDays, selectedCategories, filter]
  );

  const selectedPathSet = useMemo(
    () => new Set(selectedPlanItems.map((i) => i.path)),
    [selectedPlanItems]
  );

  const cachePaths = useMemo(
    () => new Set(suggestions.map((s) => s.path.replace(/\\/g, '/'))),
    [suggestions]
  );

  const toggleCategory = (cat: MapCategory) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const resetFilters = () => {
    setFilterMode('all');
    setMinSizeBytes(0);
    setMinAgeDays(0);
    setSelectedCategories([]);
    setFilter('');
  };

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
      setActionNotice({
        kind: 'success',
        text: `Locked "${path}" — protected from all future scans and cleanups.`,
      });
      setPreviewData(null);
    } catch (err: any) {
      setActionNotice({ kind: 'error', text: cleanDisplayText(err?.toString() || 'Lock failed') });
    }
  };

  const handleShrinkFile = async (path: string) => {
    setBusyPath(path);
    setActionNotice(null);
    try {
      const res = await apiCompressFileLossless(path, 'zst_archive', 6);
      setActionNotice({
        kind: 'success',
        text: `Losslessly compressed "${path.split('/').pop()}" — saved ${formatBytes(res.bytes_saved)} (BLAKE3 verified, original moved to OS Trash).`,
      });
    } catch (err: any) {
      setActionNotice({
        kind: 'error',
        text: cleanDisplayText(err?.toString() || 'Compression skipped or failed'),
      });
    } finally {
      setBusyPath(null);
    }
  };

  const handleConfirmFreeze = async () => {
    if (!freezeConfirmPath) return;
    const target = freezeConfirmPath;
    setFreezeConfirmPath(null);
    setBusyPath(target);
    try {
      const res = await apiFreezeProjectFolder(target);
      setActionNotice({
        kind: 'success',
        text: `Frozen "${res.name}" into verified .cleora.tar.zst capsule — saved ${formatBytes(res.bytes_saved)}.`,
      });
    } catch (err: any) {
      setActionNotice({
        kind: 'error',
        text: cleanDisplayText(err?.toString() || 'Could not freeze folder'),
      });
    } finally {
      setBusyPath(null);
    }
  };

  const handleToggleTrashNode = (node: LiquidTreeNode) => {
    if (node.is_protected) return;
    togglePlanItem({
      candidate_id: node.path,
      path: node.path,
      size_bytes: node.size_bytes,
      is_dir: node.is_dir,
      risk_label: node.category === 'cache' ? 'r1_low' : 'r2_moderate',
      action: 'trash',
    });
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
    return activeEntries
      .filter((e) => {
        if (e.size_bytes === 0) return false;
        if (kindFilter === 'dirs' && !e.is_dir) return false;
        if (kindFilter === 'files' && e.is_dir) return false;
        const cat = classifyEntryCategory(e.path.replace(/\\/g, '/'), e.is_protected, cachePaths);
        const ageDays = computeAgeDays(e.modified_at);
        return entryMatchesFilter(
          { path: e.path, size_bytes: e.size_bytes, age_days: ageDays, category: cat },
          filterConfig
        );
      })
      .sort((a, b) => b.size_bytes - a.size_bytes);
  }, [activeEntries, kindFilter, cachePaths, filterConfig]);

  const drawerLargestItems = useMemo(() => {
    return sortedAndFilteredEntries
      .filter((e) => !e.is_dir || activeEntries.every((x) => x.is_dir))
      .slice(0, 14);
  }, [sortedAndFilteredEntries, activeEntries]);

  const hasAnyFilters =
    minSizeBytes > 0 ||
    minAgeDays > 0 ||
    selectedCategories.length > 0 ||
    filter.trim().length > 0 ||
    filterMode === 'matches';

  if (activeEntries.length === 0 && !isScanning && viewMode !== 'intel') {
    return (
      <div className="p-12 text-center text-text-muted space-y-4 select-none">
        <LayoutGrid className="w-12 h-12 mx-auto stroke-1 text-accent" />
        <h3 className="text-base font-bold text-text">Storage Map Ready</h3>
        <p className="text-xs max-w-md mx-auto">
          Run a live-streaming folder scan on your Home, Projects, or secondary drive to explore the interactive Liquid-Glass Treemap and 3D Layer Trail.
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
    <div className="p-5 md:p-6 max-w-[1440px] mx-auto space-y-4 select-none">
      {/* Hero Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold tracking-tight text-text">Storage Map</h1>
            {isScanning && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-accent/15 border border-accent/35 text-[11px] font-bold text-accent">
                <Radio className="w-3 h-3 animate-pulse" />
                Live: {(scanProgress?.files_seen ?? 0).toLocaleString()} files ·{' '}
                {formatBytes(scanProgress?.bytes_indexed ?? 0)}
              </span>
            )}
          </div>
          <p className="text-xs text-text-muted mt-0.5">
            Allocated on-disk block sizes with hardlink deduplication, live streaming, and instant 3D layer tracing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isScanning && (
            <button
              type="button"
              onClick={() => apiCancelScan()}
              className="px-3 py-1.5 rounded-input bg-danger/15 border border-danger/35 text-danger text-xs font-semibold cursor-pointer"
            >
              Stop Scan
            </button>
          )}
          <div className="flex items-center bg-surface-raised border border-border rounded-input p-0.5 text-xs flex-wrap">
            {(
              [
                { id: 'liquid', label: 'Liquid Map', Icon: LayoutGrid },
                { id: 'trail3d', label: '3D Layer Trail', Icon: Layers },
                { id: 'sunburst', label: 'Sunburst', Icon: Disc },
                { id: 'table', label: 'Largest List', Icon: List },
                { id: 'intel', label: 'Intelligence', Icon: BarChart3 },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setViewMode(id)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded font-medium transition-colors cursor-pointer ${
                  viewMode === id
                    ? 'bg-accent text-accent-contrast shadow-sm'
                    : 'text-text-muted hover:text-text'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {viewMode !== 'intel' && (
            <button
              type="button"
              onClick={() => setDrawerOpen((o) => !o)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-input border text-xs font-semibold cursor-pointer ${
                drawerOpen
                  ? 'bg-accent/15 border-accent text-accent'
                  : 'bg-surface border-border text-text hover:bg-surface-raised'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Filters</span>
            </button>
          )}

          {selectedPlanItems.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveView('review_plan')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-warning text-black text-xs font-bold shadow cursor-pointer"
            >
              <span>Review Trash ({selectedPlanItems.length})</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Scanner Accuracy Telemetry Strip */}
      {scanResult && !isScanning && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 px-4 py-2 rounded-input bg-surface border border-border text-[11px] text-text-muted">
          <span>
            <strong className="text-text">{formatBytes(scanResult.total_bytes)}</strong> allocated on disk
          </span>
          {scanResult.total_logical_bytes &&
            scanResult.total_logical_bytes > scanResult.total_bytes && (
              <span className="text-success">
                {formatBytes(scanResult.total_logical_bytes)} logical (sparse/FS-compressed accurate)
              </span>
            )}
          <span>
            <strong className="text-text">{scanResult.total_files.toLocaleString()}</strong> files scanned
          </span>
          {(scanResult.hardlinks_deduped_count ?? 0) > 0 && (
            <span className="text-accent">
              {scanResult.hardlinks_deduped_count?.toLocaleString()} hardlinks deduplicated
            </span>
          )}
          {(scanResult.folded_small_files_count ?? 0) > 0 && (
            <span>
              {scanResult.folded_small_files_count?.toLocaleString()} small (&lt;1 MB) files folded into parent totals
            </span>
          )}
          {(scanResult.dataless_skipped_count ?? 0) > 0 && (
            <span className="text-warning">
              {scanResult.dataless_skipped_count?.toLocaleString()} cloud placeholders skipped
            </span>
          )}
        </div>
      )}

      {actionNotice && (
        <div
          className={`p-3 rounded-card border text-xs text-text flex items-center justify-between gap-2 ${
            actionNotice.kind === 'success'
              ? 'bg-success/10 border-success/30'
              : 'bg-danger/10 border-danger/30'
          }`}
        >
          <span>{actionNotice.text}</span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-text-muted hover:text-text cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Split Workspace: Hero Map Surface + Unified Filter Drawer */}
      {viewMode === 'intel' ? (
        <div className="space-y-6">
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
                      <div className="text-[10px] font-mono text-text-muted truncate">
                        {d.folder_path}
                      </div>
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
      ) : (
        <div className={`grid gap-4 items-start ${drawerOpen ? 'grid-cols-1 xl:grid-cols-[1fr_320px]' : 'grid-cols-1'}`}>
          {/* Left Hero Surface */}
          <div className="min-w-0 space-y-4">
            {viewMode === 'liquid' && (
              <LiquidTreemap
                entries={activeEntries}
                suggestions={suggestions}
                filterConfig={filterConfig}
                selectedPaths={selectedPathSet}
                isLiveScanning={isScanning}
                focusedPath={focusedPath}
                onFocusPath={setFocusedPath}
                onTraceIn3D={(path) => {
                  setTrailTargetPath(path);
                  setViewMode('trail3d');
                }}
                onPreviewFile={openQuickPreview}
                onToggleTrash={handleToggleTrashNode}
                onShrinkFile={handleShrinkFile}
                onFreezeFolder={(path) => setFreezeConfirmPath(path)}
                onLockPath={handleLockPath}
                onRevealPath={(path) => apiRevealPath(path)}
              />
            )}

            {viewMode === 'trail3d' && (
              <LayerTrail3D
                entries={activeEntries}
                suggestions={suggestions}
                filterConfig={filterConfig}
                targetPath={trailTargetPath}
                onSelectTargetPath={(path) => {
                  setTrailTargetPath(path);
                  setFocusedPath(path);
                }}
                onPreviewFile={openQuickPreview}
                onToggleTrash={handleToggleTrashNode}
                onShrinkFile={handleShrinkFile}
                onFreezeFolder={(path) => setFreezeConfirmPath(path)}
                onLockPath={handleLockPath}
                onRevealPath={(path) => apiRevealPath(path)}
                selectedPaths={selectedPathSet}
              />
            )}

            {viewMode === 'sunburst' && (
              <Sunburst
                entries={activeEntries}
                suggestions={suggestions}
                filterConfig={filterConfig}
                onSelectPath={(p) => setFocusedPath(p)}
              />
            )}

            {viewMode === 'table' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 bg-surface border border-border rounded-input p-0.5 text-xs">
                    {(['all', 'dirs', 'files'] as const).map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setKindFilter(k)}
                        className={`px-3 py-1 rounded font-medium capitalize cursor-pointer ${
                          kindFilter === k
                            ? 'bg-surface-raised text-accent font-semibold'
                            : 'text-text-muted hover:text-text'
                        }`}
                      >
                        {k === 'all' ? 'All' : k === 'dirs' ? 'Folders' : 'Files'}
                      </button>
                    ))}
                  </div>
                  <span className="text-xs text-text-muted">
                    {sortedAndFilteredEntries.length.toLocaleString()} matching items
                  </span>
                </div>

                <div className="rounded-card border border-border bg-surface divide-y divide-border/60 overflow-hidden">
                  {sortedAndFilteredEntries.slice(0, visibleLimit).map((entry, idx) => {
                    const isSelected = selectedPathSet.has(entry.path);
                    return (
                      <div
                        key={idx}
                        onMouseEnter={() => setFocusedPath(entry.path)}
                        className="p-3 hover:bg-surface-raised/40 transition-colors flex flex-wrap items-center justify-between gap-2.5 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          {entry.is_protected ? (
                            <span className="text-[10px] text-danger font-semibold px-1.5 py-0.5 rounded bg-danger/10">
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
                                  risk_label: 'r2_moderate',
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

                        <div className="flex items-center gap-1.5 shrink-0">
                          {entry.is_protected && (
                            <span className="inline-flex items-center gap-1 text-[10px] text-danger font-semibold bg-danger/10 px-2 py-0.5 rounded-md">
                              <ShieldCheck className="w-3 h-3" /> Protected
                            </span>
                          )}
                          <span className="font-mono font-bold text-text min-w-[70px] text-right">
                            {formatBytes(entry.size_bytes)}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setTrailTargetPath(entry.path);
                              setViewMode('trail3d');
                            }}
                            title="Trace in 3D Layer Trail"
                            className="p-1.5 rounded bg-surface-raised border border-border text-text-muted hover:text-accent cursor-pointer"
                          >
                            <Layers className="w-3.5 h-3.5" />
                          </button>
                          {!entry.is_dir && (
                            <button
                              type="button"
                              onClick={() => openQuickPreview(entry.path)}
                              title="Quick Preview (Spacebar)"
                              className="p-1.5 rounded bg-surface-raised border border-border text-text-muted hover:text-accent cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {!entry.is_dir && !entry.is_protected && (
                            <button
                              type="button"
                              disabled={busyPath === entry.path}
                              onClick={() => handleShrinkFile(entry.path)}
                              title="Shrink Losslessly (Zstd + BLAKE3)"
                              className="p-1.5 rounded bg-surface-raised border border-border text-text-muted hover:text-success cursor-pointer disabled:opacity-50"
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {!entry.is_protected && (
                            <button
                              type="button"
                              onClick={() => handleLockPath(entry.path)}
                              title="Lock (Never Touch)"
                              className="p-1.5 rounded bg-surface-raised border border-border text-text-muted hover:text-warning cursor-pointer"
                            >
                              <Lock className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => apiRevealPath(entry.path)}
                            title="Open in File Manager"
                            className="p-1.5 rounded bg-surface-raised border border-border text-text-muted hover:text-accent cursor-pointer"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {sortedAndFilteredEntries.length > visibleLimit && (
                  <div className="text-center pt-1">
                    <button
                      type="button"
                      onClick={() => setVisibleLimit((prev) => prev + 100)}
                      className="px-4 py-1.5 rounded-input bg-surface border border-border hover:bg-surface-raised text-xs font-semibold text-text cursor-pointer"
                    >
                      Show 100 More ({sortedAndFilteredEntries.length - visibleLimit} remaining)
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right-Hand Unified Filter & Largest Files Inspector Drawer */}
          {drawerOpen && (
            <aside className="rounded-card bg-surface border border-border p-4 space-y-4 text-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 font-bold text-text">
                  <Sparkles className="w-3.5 h-3.5 text-accent" />
                  <span>Filter &amp; Inspect</span>
                </div>
                {hasAnyFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="flex items-center gap-1 text-[11px] text-accent hover:underline cursor-pointer"
                  >
                    <X className="w-3 h-3" /> Reset
                  </button>
                )}
              </div>

              {/* All files vs Matches only */}
              <div className="grid grid-cols-2 p-0.5 rounded-input bg-surface-raised border border-border text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setFilterMode('all')}
                  className={`py-1 rounded transition-colors cursor-pointer ${
                    filterMode === 'all'
                      ? 'bg-accent text-accent-contrast shadow-sm'
                      : 'text-text-muted hover:text-text'
                  }`}
                >
                  All files
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('matches')}
                  className={`py-1 rounded transition-colors cursor-pointer ${
                    filterMode === 'matches'
                      ? 'bg-accent text-accent-contrast shadow-sm'
                      : 'text-text-muted hover:text-text'
                  }`}
                >
                  Matches only
                </button>
              </div>

              {/* Search */}
              <input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Search folder or file..."
                className="w-full bg-surface-raised border border-border rounded-input px-2.5 py-1.5 text-xs text-text placeholder:text-text-muted focus:outline-none focus:border-accent"
              />

              {/* Minimum Size */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
                  Minimum Size
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SIZE_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setMinSizeBytes(p.bytes)}
                      className={`px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                        minSizeBytes === p.bytes
                          ? 'bg-accent/20 border-accent text-accent font-semibold'
                          : 'bg-surface-raised border-border text-text-muted hover:text-text'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Unchanged For */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
                  Unchanged For At Least
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {AGE_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setMinAgeDays(p.days)}
                      className={`px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                        minAgeDays === p.days
                          ? 'bg-accent/20 border-accent text-accent font-semibold'
                          : 'bg-surface-raised border-border text-text-muted hover:text-text'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Categories */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
                  Categories
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CATEGORY_PILLS.map((c) => {
                    const active = selectedCategories.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => toggleCategory(c.id)}
                        className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                          active
                            ? 'bg-accent/20 border-accent text-text font-semibold'
                            : 'bg-surface-raised border-border text-text-muted hover:text-text'
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: c.dot }}
                        />
                        <span>{c.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Largest Files Quick Inspector */}
              <div className="space-y-2 pt-2 border-t border-border">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-text-muted">
                  <span>Largest Matching Items</span>
                  <span>{drawerLargestItems.length}</span>
                </div>
                <div className="max-h-[260px] overflow-y-auto space-y-1.5 pr-0.5">
                  {drawerLargestItems.length === 0 ? (
                    <div className="text-[11px] text-text-muted py-3 text-center">
                      No matching items.
                    </div>
                  ) : (
                    drawerLargestItems.map((item) => {
                      const name = item.path.replace(/\\/g, '/').split('/').pop() || item.path;
                      const isSel = selectedPathSet.has(item.path);
                      return (
                        <div
                          key={item.path}
                          onMouseEnter={() => setFocusedPath(item.path)}
                          className="p-2 rounded-input bg-surface-raised border border-border/70 hover:border-accent/50 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-text truncate text-[11px]" title={item.path}>
                              {name}
                            </span>
                            <span className="font-mono font-bold text-accent shrink-0 text-[11px]">
                              {formatBytes(item.size_bytes)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setTrailTargetPath(item.path);
                                setViewMode('trail3d');
                              }}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-surface border border-border text-[10px] text-accent hover:border-accent cursor-pointer"
                            >
                              <Layers className="w-2.5 h-2.5" /> 3D
                            </button>
                            <div className="flex items-center gap-1">
                              {!item.is_dir && (
                                <button
                                  type="button"
                                  onClick={() => openQuickPreview(item.path)}
                                  title="Quick Preview"
                                  className="p-1 rounded bg-surface border border-border text-text-muted hover:text-accent cursor-pointer"
                                >
                                  <Eye className="w-3 h-3" />
                                </button>
                              )}
                              {!item.is_dir && !item.is_protected && (
                                <button
                                  type="button"
                                  disabled={busyPath === item.path}
                                  onClick={() => handleShrinkFile(item.path)}
                                  title="Shrink Losslessly"
                                  className="p-1 rounded bg-surface border border-border text-text-muted hover:text-success cursor-pointer disabled:opacity-50"
                                >
                                  <Archive className="w-3 h-3" />
                                </button>
                              )}
                              {!item.is_protected && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    togglePlanItem({
                                      candidate_id: item.path,
                                      path: item.path,
                                      size_bytes: item.size_bytes,
                                      is_dir: item.is_dir,
                                      risk_label: 'r2_moderate',
                                      action: 'trash',
                                    })
                                  }
                                  title={isSel ? 'Remove from Trash Plan' : 'Add to Trash Plan'}
                                  className={`p-1 rounded border cursor-pointer ${
                                    isSel
                                      ? 'bg-warning/20 border-warning text-warning'
                                      : 'bg-surface border-border text-text-muted hover:text-warning'
                                  }`}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </aside>
          )}
        </div>
      )}

      <QuickPreviewModal
        preview={previewData}
        loading={previewLoading}
        onClose={() => setPreviewData(null)}
        onLockPath={handleLockPath}
      />

      <ConfirmActionModal
        isOpen={Boolean(freezeConfirmPath)}
        title="Freeze Folder into Verified Capsule"
        description="Strips rebuildable caches, packs source code & Git history into a BLAKE3-verified .cleora.tar.zst archive, and moves the original safely to OS Trash."
        details={freezeConfirmPath ? [`Target: ${freezeConfirmPath}`] : []}
        confirmLabel="Freeze Safely"
        onClose={() => setFreezeConfirmPath(null)}
        onConfirm={handleConfirmFreeze}
      />
    </div>
  );
};
