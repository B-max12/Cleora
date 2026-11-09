import React, { useEffect, useState } from 'react';
import { useAppStore } from '../stores/appStore';
import {
  apiListVolumes,
  apiListSuggestions,
  apiListDuplicates,
  apiGetSystemAudit,
  apiRunToolAction,
  apiMoveFolderToDrive,
  apiUndoMoveFolder,
  apiRevealPath,
} from '../lib/ipc/commands';
import { formatBytes } from '../lib/format/bytes';
import { StorageRing, type StorageSegment } from '../components/charts/StorageRing';
import { ConfirmActionModal } from '../components/common/ConfirmActionModal';
import {
  HardDrive,
  Sparkles,
  ArrowRight,
  RefreshCw,
  PieChart,
  Terminal,
  Copy,
  Check,
  ExternalLink,
  Zap,
  FolderSymlink,
  CheckCircle2,
  AlertCircle,
  Loader2,
  FolderSearch,
  RotateCcw,
  FileArchive,
  Folder,
  FileText,
  CheckSquare,
  Square,
  Clock,
} from 'lucide-react';

export const OverviewPage: React.FC = () => {
  const {
    volumes,
    setVolumes,
    suggestions,
    setSuggestions,
    duplicates,
    setDuplicates,
    auditReport,
    setAuditReport,
    selectedScanPath,
    setSelectedScanPath,
    selectedPlanItems,
    togglePlanItem,
    setActiveView,
  } = useAppStore();

  const [loading, setLoading] = useState(false);
  const [runningActionId, setRunningActionId] = useState<string | null>(null);
  const [movingSource, setMovingSource] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showQuickScript, setShowQuickScript] = useState(false);
  const [actionBanner, setActionBanner] = useState<{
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

  const loadData = async (forceRefresh = false) => {
    setLoading(true);
    try {
      const [vols, sugs, dups, audit] = await Promise.all([
        apiListVolumes(),
        apiListSuggestions(),
        apiListDuplicates(),
        apiGetSystemAudit(selectedScanPath || undefined, forceRefresh),
      ]);
      setVolumes(vols);
      setSuggestions(sugs);
      setDuplicates(dups);
      setAuditReport(audit);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(false);
  }, []);

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Fallback
    }
  };

  const handleRunAction = async (actionId: string, label: string) => {
    setRunningActionId(actionId);
    setActionBanner(null);
    try {
      const res = await apiRunToolAction(actionId);
      setActionBanner({
        type: res.succeeded ? 'success' : 'error',
        title: res.succeeded
          ? `${label} completed (${formatBytes(res.bytes_freed)} reclaimed)`
          : `${label} finished with notice`,
        detail: res.stdout || res.stderr || `Command: ${res.command_display}`,
      });
      await loadData(true);
    } catch (err: any) {
      setActionBanner({
        type: 'error',
        title: `Could not run ${label}`,
        detail: err?.toString() || 'Execution error',
      });
    } finally {
      setRunningActionId(null);
    }
  };

  const handleRunQuickWins = async () => {
    if (!auditReport) return;
    setRunningActionId('quick-wins-batch');
    setActionBanner(null);

    const rootVolBefore = volumes.find((v) => v.mount_point === '/');
    const freeBefore =
      rootVolBefore?.available_bytes ??
      volumes.reduce((a, b) => a + b.available_bytes, 0);

    let totalReclaimed = 0;
    const notes: string[] = [];

    const safeActions = auditReport.space_hogs.filter(
      (h) => h.tier === 'immediate' && h.action_id && !h.requires_root
    );

    try {
      for (const hog of safeActions) {
        if (!hog.action_id) continue;
        const res = await apiRunToolAction(hog.action_id);
        totalReclaimed += res.bytes_freed;
        notes.push(`${hog.location}: ${res.stdout || (res.succeeded ? 'Done' : res.stderr)}`);
      }
      await loadData(true);
      const freshVols = await apiListVolumes();
      const rootVolAfter = freshVols.find((v) => v.mount_point === '/');
      const freeAfter =
        rootVolAfter?.available_bytes ??
        freshVols.reduce((a, b) => a + b.available_bytes, 0);

      setActionBanner({
        type: 'success',
        title: `Freed ${formatBytes(totalReclaimed)} — Free space: ${formatBytes(
          freeBefore
        )} → ${formatBytes(Math.max(freeAfter, freeBefore))}`,
        detail:
          notes.join(' • ') ||
          'Cleaned user caches and unused runtimes. (Items moved to Trash free disk capacity once Trash is emptied.)',
      });
    } catch (err: any) {
      setActionBanner({
        type: 'error',
        title: 'Quick Win encountered an issue',
        detail: err?.toString() || 'Error running batch actions',
      });
    } finally {
      setRunningActionId(null);
    }
  };

  const requestMoveFolder = (sourcePath: string, targetPath: string, label: string) => {
    setConfirmModal({
      isOpen: true,
      title: `Move & Symlink: ${label}`,
      description: `Move "${sourcePath}" to "${targetPath}" and replace the original path with a transparent symbolic link?`,
      details: [
        `Source: ${sourcePath}`,
        `Destination: ${targetPath}`,
        `Link: ${sourcePath} -> ${targetPath}`,
      ],
      confirmLabel: 'Move & Symlink Now',
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        setMovingSource(sourcePath);
        setActionBanner(null);
        try {
          const res = await apiMoveFolderToDrive(sourcePath, targetPath);
          setActionBanner({
            type: 'success',
            title: `Moved ${label} to secondary drive (${formatBytes(res.bytes_moved)})`,
            detail: `${res.source_path} is now a symlink → ${res.target_path}`,
          });
          await loadData(true);
        } catch (err: any) {
          setActionBanner({
            type: 'error',
            title: `Failed to move ${label}`,
            detail: err?.toString() || 'Move error',
          });
        } finally {
          setMovingSource(null);
        }
      },
    });
  };

  const requestUndoMoveFolder = (symlinkPath: string, targetPath: string, label: string) => {
    setConfirmModal({
      isOpen: true,
      title: `Undo Symlink Move: ${label}`,
      description: `Copy "${targetPath}" back to "${symlinkPath}" and remove the symbolic link?`,
      details: [`Restore from: ${targetPath}`, `Restore to: ${symlinkPath}`],
      confirmLabel: 'Restore Original Folder',
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        setMovingSource(symlinkPath);
        setActionBanner(null);
        try {
          const res = await apiUndoMoveFolder(symlinkPath);
          setActionBanner({
            type: 'success',
            title: `Restored ${label} to home directory (${formatBytes(res.bytes_moved)})`,
            detail: `${res.target_path} is now a regular directory again.`,
          });
          await loadData(true);
        } catch (err: any) {
          setActionBanner({
            type: 'error',
            title: `Failed to restore ${label}`,
            detail: err?.toString() || 'Restore error',
          });
        } finally {
          setMovingSource(null);
        }
      },
    });
  };

  const spaceHogs = auditReport?.space_hogs || [];
  const moveSuggestions = auditReport?.move_suggestions || [];
  const existingSymlinks = auditReport?.existing_symlinks || [];
  const desktopDownloads = auditReport?.desktop_downloads_items || [];
  const quickWinBytes = auditReport?.quick_win_estimated_bytes || 0;
  const projectCachesBytes = suggestions.reduce((a, b) => a + b.logical_bytes, 0);
  const duplicatesBytes = duplicates.reduce(
    (a, b) => a + b.size_bytes * Math.max(0, b.file_paths.length - 1),
    0
  );

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-8 select-none">
      {/* Hero Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text">
            See what is filling your computer
          </h1>
          <p className="text-sm text-text-muted mt-1 max-w-2xl">
            Plain-English breakdown of your biggest space users, 1-click safe cache cleanups, Desktop & Downloads inspector, and secondary drive offload.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {auditReport?.generated_at && (
            <span className="text-[11px] text-text-muted flex items-center gap-1 mr-1">
              <Clock className="w-3 h-3" />
              <span>
                Checked {new Date(auditReport.generated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </span>
          )}
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={loading}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-card bg-surface border border-border hover:bg-surface-raised text-xs font-medium text-text transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-accent' : ''}`} />
            <span>Refresh Audit</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveView('recommendations')}
            className="flex items-center gap-2 px-4 py-2 rounded-card bg-accent text-accent-contrast font-semibold text-xs shadow-sm hover:opacity-90 transition-opacity cursor-pointer"
          >
            <span>Open Clean Up Hub</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Live Action Outcome Banner */}
      {actionBanner && (
        <div
          className={`p-4 rounded-card border flex items-start justify-between gap-4 text-xs ${
            actionBanner.type === 'success'
              ? 'bg-success/10 border-success/30 text-text'
              : 'bg-warning/10 border-warning/30 text-text'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {actionBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <div className="font-semibold">{actionBanner.title}</div>
              <div className="text-text-muted font-mono text-[11px] whitespace-pre-wrap">
                {actionBanner.detail}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-text-muted hover:text-text text-xs px-2 py-0.5 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* One Big "Free Up Space" Hero Card */}
      {auditReport && quickWinBytes > 0 && (
        <div className="p-6 rounded-card bg-surface border border-accent/40 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-card bg-accent/15 border border-accent/30 text-accent flex items-center justify-center shrink-0">
                <Zap className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-bold text-text">
                    Free Up Space — Safe 1-Click Recovery
                  </h2>
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-success/15 text-success border border-success/30">
                    ~{formatBytes(quickWinBytes)} reclaimable now
                  </span>
                </div>
                <p className="text-xs text-text-muted mt-1">
                  Safely cleans Gradle, Cargo, npm, Dart/Pub, unused Flatpak runtimes, and browser/tool caches without touching your personal files or source code.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowQuickScript((prev) => !prev)}
                className="flex items-center gap-1.5 px-3 py-2.5 rounded-input bg-surface-raised border border-border hover:bg-border text-xs font-medium text-text transition-colors cursor-pointer"
              >
                <Terminal className="w-3.5 h-3.5 text-accent" />
                <span>{showQuickScript ? 'Hide Script' : 'Terminal Script'}</span>
              </button>
              <button
                type="button"
                disabled={runningActionId !== null}
                onClick={handleRunQuickWins}
                className="flex items-center gap-2 px-5 py-2.5 rounded-input bg-accent text-accent-contrast text-xs font-bold shadow-sm hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
              >
                {runningActionId === 'quick-wins-batch' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>Free Up Space Now</span>
              </button>
            </div>
          </div>

          {showQuickScript && (
            <div className="p-4 rounded-input bg-surface-raised border border-border space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-text">
                  Copy & paste into your terminal for full system + root cache cleanup:
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyText('quick-script', auditReport.quick_win_script)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded bg-surface border border-border hover:bg-border text-xs font-medium text-text cursor-pointer"
                >
                  {copiedId === 'quick-script' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-success" />
                      <span className="text-success">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-accent" />
                      <span>Copy Script</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="text-[11px] font-mono text-text-muted overflow-x-auto p-3 rounded bg-bg border border-border/60 leading-relaxed">
                {auditReport.quick_win_script}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* Biggest Space Users Table (Matches Page 1 of User PDF) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-text">Biggest Space Users on Your System</h2>
            <p className="text-xs text-text-muted">
              Sorted largest-first with plain-English explanations and safe actions.
            </p>
          </div>
          <span className="text-xs text-text-muted">{spaceHogs.length} locations found</span>
        </div>

        <div className="rounded-card border border-border bg-surface overflow-hidden">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-border bg-surface-raised/60 text-text-muted font-semibold">
                <th className="py-3 px-4">Location</th>
                <th className="py-3 px-4 w-28 text-right">Size</th>
                <th className="py-3 px-4">What it is</th>
                <th className="py-3 px-4 w-48">Safety</th>
                <th className="py-3 px-4 w-56 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {spaceHogs.map((hog) => {
                const isRunning = runningActionId === hog.action_id;
                const firstCmd = hog.commands[0] || '';

                return (
                  <tr key={hog.id} className="hover:bg-surface-raised/30 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-mono font-semibold text-xs text-text">
                        {hog.location}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-sm text-text whitespace-nowrap">
                      {formatBytes(hog.size_bytes)}
                    </td>
                    <td className="py-3 px-4 text-text-muted leading-relaxed">
                      <div>{hog.what_it_is}</div>
                      {firstCmd && (
                        <div className="mt-1 font-mono text-[10px] text-accent bg-accent/5 border border-accent/20 rounded px-2 py-0.5 inline-block">
                          {firstCmd}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                          hog.tier === 'immediate'
                            ? 'bg-success/10 text-success border-success/30'
                            : hog.tier === 'medium_term'
                            ? 'bg-accent/10 text-accent border-accent/30'
                            : 'bg-warning/10 text-warning border-warning/30'
                        }`}
                      >
                        {hog.safety_badge}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5 justify-end">
                        {hog.action_id && (
                          <button
                            type="button"
                            disabled={runningActionId !== null}
                            onClick={() =>
                              handleRunAction(
                                hog.action_id!,
                                hog.action_label || hog.location
                              )
                            }
                            className="px-2.5 py-1.5 rounded-input bg-accent text-accent-contrast font-semibold text-[11px] hover:opacity-90 transition-opacity disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
                          >
                            {isRunning && <Loader2 className="w-3 h-3 animate-spin" />}
                            <span>{hog.action_label || 'Clean'}</span>
                          </button>
                        )}
                        {firstCmd && (
                          <button
                            type="button"
                            title={`Copy command: ${firstCmd}`}
                            onClick={() => handleCopyText(hog.id, firstCmd)}
                            className="px-2 py-1.5 rounded-input bg-surface-raised border border-border hover:bg-border text-text-muted hover:text-text text-[11px] inline-flex items-center gap-1 cursor-pointer"
                          >
                            {copiedId === hog.id ? (
                              <Check className="w-3 h-3 text-success" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedId === hog.id ? 'Copied' : 'Cmd'}</span>
                          </button>
                        )}
                        {hog.tier === 'inspect' && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedScanPath(hog.location);
                              setActiveView('analyze');
                            }}
                            className="px-2.5 py-1.5 rounded-input bg-surface-raised border border-border hover:bg-border text-text font-medium text-[11px] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <FolderSearch className="w-3 h-3 text-accent" />
                            <span>Scan</span>
                          </button>
                        )}
                        <button
                          type="button"
                          title="Open in File Manager"
                          onClick={() => apiRevealPath(hog.location)}
                          className="p-1.5 rounded-input bg-surface-raised border border-border hover:bg-border text-text-muted hover:text-accent cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Desktop & Downloads Helper (Inspect Largest Files, Old Installers & Untouched Items) */}
      {desktopDownloads.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-text flex items-center gap-2">
                <FileArchive className="w-4 h-4 text-accent" />
                <span>Desktop & Downloads Helper — Biggest Items & Old Installers</span>
              </h2>
              <p className="text-xs text-text-muted">
                Check large folders, `.iso`/`.AppImage`/`.zip` archives, and files untouched for 6+ months. Select any item to move to OS Trash.
              </p>
            </div>
            {selectedPlanItems.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveView('review_plan')}
                className="px-3 py-1.5 rounded-input bg-accent text-accent-contrast text-xs font-semibold cursor-pointer"
              >
                Review Selected ({selectedPlanItems.length})
              </button>
            )}
          </div>

          <div className="rounded-card border border-border bg-surface overflow-hidden">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-border bg-surface-raised/60 text-text-muted font-semibold">
                  <th className="py-2.5 px-4 w-10">Trash</th>
                  <th className="py-2.5 px-4">Item</th>
                  <th className="py-2.5 px-4 w-28">Location</th>
                  <th className="py-2.5 px-4 w-36">Category</th>
                  <th className="py-2.5 px-4 w-28 text-right">Size</th>
                  <th className="py-2.5 px-4 w-16 text-center">Open</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {desktopDownloads.slice(0, 10).map((item) => {
                  const isSelected = selectedPlanItems.some((i) => i.path === item.path);
                  return (
                    <tr key={item.path} className="hover:bg-surface-raised/30 transition-colors">
                      <td className="py-2.5 px-4">
                        <button
                          type="button"
                          onClick={() =>
                            togglePlanItem({
                              candidate_id: item.path,
                              path: item.path,
                              size_bytes: item.size_bytes,
                              is_dir: item.is_dir,
                              risk_label: 'moderate',
                              action: 'trash',
                            })
                          }
                          className="text-text-muted hover:text-accent cursor-pointer"
                        >
                          {isSelected ? (
                            <CheckSquare className="w-4 h-4 text-accent" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2">
                          {item.is_dir ? (
                            <Folder className="w-4 h-4 text-accent shrink-0" />
                          ) : (
                            <FileText className="w-4 h-4 text-text-muted shrink-0" />
                          )}
                          <span className="font-medium text-text truncate max-w-sm">
                            {item.name}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-text-muted">{item.parent_folder}</td>
                      <td className="py-2.5 px-4">
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                            item.is_installer_or_archive
                              ? 'bg-accent/10 text-accent border-accent/30'
                              : item.days_untouched >= 180
                              ? 'bg-warning/10 text-warning border-warning/30'
                              : 'bg-surface-raised text-text-muted border-border'
                          }`}
                        >
                          {item.badge}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-bold text-text whitespace-nowrap">
                        {formatBytes(item.size_bytes)}
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => apiRevealPath(item.path)}
                          className="p-1 rounded text-text-muted hover:text-accent cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Move Large Folders to Secondary Drives (Matches Pages 5–7 of User PDF) */}
      {(moveSuggestions.length > 0 || existingSymlinks.length > 0) && (
        <div className="space-y-3">
          <div>
            <h2 className="text-base font-bold text-text flex items-center gap-2">
              <FolderSymlink className="w-4 h-4 text-accent" />
              <span>Move Heavy Folders to Secondary Drive (Symlink Offload)</span>
            </h2>
            <p className="text-xs text-text-muted">
              Free up root partition space by moving heavy SDKs or caches to a larger drive and linking them transparently.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {moveSuggestions.map((ms, idx) => {
              const isMoving = movingSource === ms.source_path;
              const copyKey = `move-${idx}`;
              const cmdPreview = ms.commands.join('\n');

              return (
                <div
                  key={ms.id}
                  className="p-5 rounded-card bg-surface border border-border flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-text">{ms.title}</h3>
                        <p className="text-[11px] font-mono text-text-muted">
                          {ms.source_path} → {ms.target_path}
                        </p>
                      </div>
                      <span className="text-sm font-bold text-accent whitespace-nowrap">
                        {formatBytes(ms.size_bytes)}
                      </span>
                    </div>

                    <p className="text-xs text-text-muted">
                      Destination drive <strong>{ms.target_drive}</strong> has{' '}
                      <strong className="text-success">{formatBytes(ms.target_free_bytes)}</strong>{' '}
                      free space available.
                    </p>

                    <div className="p-2.5 rounded bg-surface-raised border border-border font-mono text-[10px] text-text-muted overflow-x-auto whitespace-pre-wrap">
                      {cmdPreview}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-border">
                    <button
                      type="button"
                      onClick={() => handleCopyText(copyKey, cmdPreview)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-surface-raised border border-border hover:bg-border text-xs font-medium text-text cursor-pointer"
                    >
                      {copiedId === copyKey ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-success" />
                          <span>Copied Commands</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-text-muted" />
                          <span>Copy mv + ln Commands</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={movingSource !== null}
                      onClick={() =>
                        requestMoveFolder(ms.source_path, ms.target_path, ms.title)
                      }
                      className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-input bg-accent text-accent-contrast text-xs font-semibold shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                      {isMoving ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <FolderSymlink className="w-3.5 h-3.5" />
                      )}
                      <span>{isMoving ? 'Moving & Verifying...' : 'Move & Symlink Now'}</span>
                    </button>
                  </div>
                </div>
              );
            })}

            {existingSymlinks.map((sym) => {
              const isRestoring = movingSource === sym.symlink_path;
              return (
                <div
                  key={sym.id}
                  className="p-5 rounded-card bg-surface border border-success/30 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-success/15 text-success">
                        Active Symlink Offload
                      </span>
                      <span className="text-xs font-bold text-text">
                        {formatBytes(sym.size_bytes)}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-text">{sym.title}</h3>
                    <p className="text-[11px] font-mono text-text-muted">
                      {sym.symlink_path} → {sym.target_path}
                    </p>
                  </div>

                  <div className="flex items-center justify-end pt-2 border-t border-border">
                    <button
                      type="button"
                      disabled={movingSource !== null}
                      onClick={() =>
                        requestUndoMoveFolder(sym.symlink_path, sym.target_path, sym.title)
                      }
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-surface-raised border border-border hover:bg-border text-xs font-semibold text-text cursor-pointer"
                    >
                      {isRestoring ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="w-3.5 h-3.5 text-accent" />
                      )}
                      <span>{isRestoring ? 'Restoring...' : 'Undo Symlink Move'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Storage Ring Visual Intelligence */}
      {volumes.length > 0 && (
        <div className="p-6 rounded-card bg-surface border border-border space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <PieChart className="w-4 h-4 text-accent" />
              <h2 className="text-sm font-semibold text-text">
                Disk Capacity & Reclaimable Breakdown
              </h2>
            </div>
            <span className="text-xs text-text-muted">
              {formatBytes(volumes.reduce((a, b) => a + b.capacity_bytes, 0))} Total Capacity
            </span>
          </div>

          {(() => {
            const totalCapacity = volumes.reduce((a, b) => a + b.capacity_bytes, 0);
            const totalAvailable = volumes.reduce((a, b) => a + b.available_bytes, 0);
            const usedBytes = Math.max(0, totalCapacity - totalAvailable);
            const reclaimableSystem = quickWinBytes + projectCachesBytes;
            const otherUsedBytes = Math.max(
              0,
              usedBytes - reclaimableSystem - duplicatesBytes
            );

            const segments: StorageSegment[] = [
              {
                id: 'available',
                label: 'Free Space',
                value: totalAvailable,
                color: 'oklch(0.65 0.15 150)',
              },
              {
                id: 'other_used',
                label: 'System & Personal Files',
                value: otherUsedBytes,
                color: 'oklch(0.45 0.05 240)',
              },
              {
                id: 'dev_caches',
                label: 'Reclaimable Caches & Build Artifacts',
                value: reclaimableSystem,
                color: 'oklch(0.60 0.18 290)',
              },
              {
                id: 'duplicates',
                label: 'Duplicate Files',
                value: duplicatesBytes,
                color: 'oklch(0.70 0.16 55)',
              },
            ];

            return (
              <StorageRing
                totalBytes={totalCapacity}
                segments={segments}
                centerSubtitle="Capacity Used"
                centerTitle={`${
                  totalCapacity > 0 ? Math.round((usedBytes / totalCapacity) * 100) : 0
                }%`}
              />
            );
          })()}
        </div>
      )}

      {/* Connected Drives */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-text">Connected Drives & Partitions</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {volumes.map((vol) => {
            const used = vol.capacity_bytes - vol.available_bytes;
            const pct =
              vol.capacity_bytes > 0 ? Math.round((used / vol.capacity_bytes) * 100) : 0;

            return (
              <div
                key={vol.id}
                className="p-5 rounded-card bg-surface border border-border flex flex-col justify-between space-y-4"
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-input bg-surface-raised border border-border flex items-center justify-center text-text">
                      <HardDrive className="w-5 h-5 text-accent" />
                    </div>
                    <div>
                      <h3 className="text-sm font-medium text-text">{vol.display_name}</h3>
                      <p className="text-xs text-text-muted">
                        {vol.mount_point} • {vol.fs_type.toUpperCase()}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-text">{pct}% used</span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedScanPath(vol.mount_point);
                        setActiveView('analyze');
                      }}
                      className="px-2.5 py-1 rounded-input bg-surface-raised border border-border hover:bg-border text-[11px] font-medium text-text cursor-pointer"
                    >
                      Scan Drive
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="w-full h-2 rounded-full bg-surface-raised overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        pct > 90 ? 'bg-danger' : pct > 75 ? 'bg-warning' : 'bg-accent'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-text-muted">
                    <span className="font-semibold text-success">
                      {formatBytes(vol.available_bytes)} free
                    </span>
                    <span>{formatBytes(vol.capacity_bytes)} total</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <ConfirmActionModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        description={confirmModal.description}
        details={confirmModal.details}
        confirmLabel={confirmModal.confirmLabel}
        onClose={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={confirmModal.onConfirm}
      />
    </div>
  );
};
