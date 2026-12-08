import React, { useEffect, useState } from 'react';
import { useAppStore } from '../stores/appStore';
import {
  apiListVolumes,
  apiListSuggestions,
  apiListDuplicates,
  apiGetSystemAudit,
  apiListSoftware,
  apiRunToolAction,
  apiMoveFolderToDrive,
  apiUndoMoveFolder,
  apiRevealPath,
} from '../lib/ipc/commands';
import { formatBytes, cleanDisplayText } from '../lib/format/bytes';
import { StorageRing, type StorageSegment } from '../components/charts/StorageRing';
import { ConfirmActionModal } from '../components/common/ConfirmActionModal';
import { InfoTip } from '../components/common/InfoTip';
import { SafetyBadge } from '../components/common/SafetyBadge';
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
  Layers,
  Compass,
  FolderTree,
  SlidersHorizontal,
  Archive,
} from 'lucide-react';

export const OverviewPage: React.FC = () => {
  const {
    uiMode,
    setUiMode,
    volumes,
    setVolumes,
    suggestions,
    setSuggestions,
    duplicates,
    setDuplicates,
    auditReport,
    setAuditReport,
    installedSoftware,
    setInstalledSoftware,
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
      const [vols, sugs, dups, audit, apps] = await Promise.all([
        apiListVolumes(),
        apiListSuggestions(),
        apiListDuplicates(),
        apiGetSystemAudit(selectedScanPath || undefined, forceRefresh),
        apiListSoftware(),
      ]);
      setVolumes(vols);
      setSuggestions(sugs);
      setDuplicates(dups);
      setAuditReport(audit);
      setInstalledSoftware(apps);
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
      // ignore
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
          ? `${cleanDisplayText(label)} completed (${formatBytes(res.bytes_freed)} reclaimed)`
          : `${cleanDisplayText(label)} finished with notice`,
        detail: cleanDisplayText(res.stdout || res.stderr || res.command_display),
      });
      await loadData(true);
    } catch (err: any) {
      setActionBanner({
        type: 'error',
        title: `Could not run ${cleanDisplayText(label)}`,
        detail: cleanDisplayText(err?.toString() || 'Execution error'),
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
        notes.push(
          `${hog.location}: ${cleanDisplayText(res.stdout || (res.succeeded ? 'Done' : res.stderr))}`
        );
      }
      await loadData(true);
      const freshVols = await apiListVolumes();
      const rootVolAfter = freshVols.find((v) => v.mount_point === '/');
      const freeAfter =
        rootVolAfter?.available_bytes ??
        freshVols.reduce((a, b) => a + b.available_bytes, 0);

      setActionBanner({
        type: 'success',
        title: `Freed ${formatBytes(totalReclaimed)}. Free space went from ${formatBytes(
          freeBefore
        )} to ${formatBytes(Math.max(freeAfter, freeBefore))}`,
        detail:
          notes.join(' | ') ||
          'Cleaned user caches and unused runtimes. Items moved to Trash free disk capacity once Trash is emptied.',
      });
    } catch (err: any) {
      setActionBanner({
        type: 'error',
        title: 'Quick cleanup encountered an issue',
        detail: cleanDisplayText(err?.toString() || 'Error running batch actions'),
      });
    } finally {
      setRunningActionId(null);
    }
  };

  const requestMoveFolder = (sourcePath: string, targetPath: string, label: string) => {
    const cleanLabel = cleanDisplayText(label);
    setConfirmModal({
      isOpen: true,
      title: `Move ${cleanLabel} to Another Drive`,
      description: `Move ${sourcePath} to ${targetPath}? Cleora leaves an automatic shortcut behind so all your apps keep working normally.`,
      details: [
        `From: ${sourcePath}`,
        `To: ${targetPath}`,
        `Shortcut: ${sourcePath} → ${targetPath}`,
      ],
      confirmLabel: 'Move to Secondary Drive',
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        setMovingSource(sourcePath);
        setActionBanner(null);
        try {
          const res = await apiMoveFolderToDrive(sourcePath, targetPath);
          setActionBanner({
            type: 'success',
            title: `Moved ${cleanLabel} to secondary drive (${formatBytes(res.bytes_moved)})`,
            detail: `${res.source_path} is now linked to ${res.target_path}`,
          });
          await loadData(true);
        } catch (err: any) {
          setActionBanner({
            type: 'error',
            title: `Failed to move ${cleanLabel}`,
            detail: cleanDisplayText(err?.toString() || 'Move error'),
          });
        } finally {
          setMovingSource(null);
        }
      },
    });
  };

  const requestUndoMoveFolder = (symlinkPath: string, targetPath: string, label: string) => {
    const cleanLabel = cleanDisplayText(label);
    setConfirmModal({
      isOpen: true,
      title: `Move ${cleanLabel} Back to Original Drive`,
      description: `Copy ${targetPath} back to ${symlinkPath} and remove the shortcut?`,
      details: [`Restore from: ${targetPath}`, `Restore to: ${symlinkPath}`],
      confirmLabel: 'Move Folder Back',
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        setMovingSource(symlinkPath);
        setActionBanner(null);
        try {
          const res = await apiUndoMoveFolder(symlinkPath);
          setActionBanner({
            type: 'success',
            title: `Restored ${cleanLabel} to home directory (${formatBytes(res.bytes_moved)})`,
            detail: `${res.target_path} is now a regular directory again.`,
          });
          await loadData(true);
        } catch (err: any) {
          setActionBanner({
            type: 'error',
            title: `Failed to restore ${cleanLabel}`,
            detail: cleanDisplayText(err?.toString() || 'Restore error'),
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

  const primaryVol =
    volumes.find((v) => v.mount_point === '/') || volumes[0] || null;
  const primaryUsedBytes = primaryVol
    ? primaryVol.capacity_bytes - primaryVol.available_bytes
    : 0;
  const primaryUsedPct =
    primaryVol && primaryVol.capacity_bytes > 0
      ? Math.min(100, Math.round((primaryUsedBytes / primaryVol.capacity_bytes) * 100))
      : 0;

  if (uiMode === 'simple') {
    return (
      <div className="p-6 md:p-8 max-w-5xl mx-auto space-y-6 select-none">
        {/* Friendly Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-text">
              Your Storage at a Glance
            </h1>
            <p className="text-sm text-text-muted mt-1">
              Everything is checked locally on your computer. Nothing is deleted without your OK.
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={loading}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-card bg-surface border border-border hover:bg-surface-raised text-xs font-medium text-text transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-accent' : ''}`} />
            <span>{loading ? 'Checking...' : 'Check Again'}</span>
          </button>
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
            <div className="flex items-start gap-2.5 min-w-0">
              {actionBanner.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
              )}
              <div className="space-y-1 min-w-0">
                <div className="font-semibold">{actionBanner.title}</div>
                <div className="text-text-muted text-[11px] whitespace-pre-wrap break-words">
                  {actionBanner.detail}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActionBanner(null)}
              className="text-text-muted hover:text-text text-xs px-2 py-0.5 shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Main Drive Health Card */}
        {primaryVol && (
          <div className="p-6 rounded-card bg-surface border border-border space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-input bg-accent/15 border border-accent/25 text-accent flex items-center justify-center shrink-0">
                  <HardDrive className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-text">
                    Main Drive ({cleanDisplayText(primaryVol.display_name)})
                  </div>
                  <div className="text-xs text-text-muted">
                    <strong className="text-success">
                      {formatBytes(primaryVol.available_bytes)} free
                    </strong>{' '}
                    of {formatBytes(primaryVol.capacity_bytes)}
                  </div>
                </div>
              </div>
              <span
                className={`text-xs font-semibold px-2.5 py-1 rounded-md ${
                  primaryUsedPct > 85
                    ? 'bg-danger/15 text-danger'
                    : primaryUsedPct > 70
                    ? 'bg-warning/15 text-warning'
                    : 'bg-success/15 text-success'
                }`}
              >
                {primaryUsedPct > 85
                  ? `Running low (${primaryUsedPct}% full)`
                  : primaryUsedPct > 70
                  ? `Getting full (${primaryUsedPct}% used)`
                  : `Healthy (${primaryUsedPct}% used)`}
              </span>
            </div>

            <div className="w-full h-2.5 rounded-full bg-surface-raised overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  primaryUsedPct > 85
                    ? 'bg-danger'
                    : primaryUsedPct > 70
                    ? 'bg-warning'
                    : 'bg-accent'
                }`}
                style={{ width: `${primaryUsedPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Primary 1-Click Safe Clean Hero */}
        <div className="p-6 rounded-card bg-surface border border-accent/40 shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0 flex-1">
            <div className="w-11 h-11 rounded-card bg-accent/15 border border-accent/30 text-accent flex items-center justify-center shrink-0">
              <Zap className="w-6 h-6" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-text">Quick Safe Clean</h2>
                <SafetyBadge level="safe" />
                <InfoTip
                  title="What does Quick Safe Clean remove?"
                  text="Only temporary browser, app, and package caches that your apps recreate automatically. Your documents, photos, and personal folders are never touched."
                />
              </div>
              <p className="text-xs text-text-muted leading-relaxed">
                {quickWinBytes > 0
                  ? `We found ${formatBytes(quickWinBytes)} of temporary junk and caches you can clear safely right now.`
                  : 'Your temporary caches look clean! Check the tools below to find big files, duplicates, or unused apps.'}
              </p>
            </div>
          </div>

          <div className="shrink-0">
            {quickWinBytes > 0 ? (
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
                <span>Free Up {formatBytes(quickWinBytes)}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveView('recommendations')}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-input bg-surface-raised border border-border hover:bg-border text-xs font-semibold text-text transition-colors cursor-pointer"
              >
                <span>Open Clean Up</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Plain-English Goal Launcher */}
        <div className="space-y-3">
          <h2 className="text-sm font-bold text-text">What would you like to do?</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => setActiveView('recommendations')}
              className="text-left p-5 rounded-card bg-surface border border-border hover:border-accent/40 transition-all space-y-2 cursor-pointer group"
            >
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-input bg-accent/15 text-accent flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </div>
                <ArrowRight className="w-4 h-4 text-text-muted group-hover:text-accent transition-colors" />
              </div>
              <div className="text-sm font-bold text-text">Clean Up Junk &amp; Caches</div>
              <p className="text-xs text-text-muted leading-relaxed">
                Review temporary caches, big downloads, and safe one-click cleanups.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveView('explorer')}
              className="text-left p-5 rounded-card bg-surface border border-border hover:border-accent/40 transition-all space-y-2 cursor-pointer group"
            >
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-input bg-accent/15 text-accent flex items-center justify-center">
                  <FolderTree className="w-4 h-4" />
                </div>
                <ArrowRight className="w-4 h-4 text-text-muted group-hover:text-accent transition-colors" />
              </div>
              <div className="text-sm font-bold text-text">See What&apos;s Taking Up Space</div>
              <p className="text-xs text-text-muted leading-relaxed">
                Visual map of your biggest folders, old files, and file types.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveView('duplicates')}
              className="text-left p-5 rounded-card bg-surface border border-border hover:border-accent/40 transition-all space-y-2 cursor-pointer group"
            >
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-input bg-accent/15 text-accent flex items-center justify-center">
                  <Copy className="w-4 h-4" />
                </div>
                <div className="flex items-center gap-2">
                  {duplicatesBytes > 0 && (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-warning/15 text-warning">
                      {formatBytes(duplicatesBytes)}
                    </span>
                  )}
                  <ArrowRight className="w-4 h-4 text-text-muted group-hover:text-accent transition-colors" />
                </div>
              </div>
              <div className="text-sm font-bold text-text">Remove Duplicate Files</div>
              <p className="text-xs text-text-muted leading-relaxed">
                Find 100% identical copies of photos, videos, and documents.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveView('applications')}
              className="text-left p-5 rounded-card bg-surface border border-border hover:border-accent/40 transition-all space-y-2 cursor-pointer group"
            >
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-input bg-accent/15 text-accent flex items-center justify-center">
                  <Layers className="w-4 h-4" />
                </div>
                <div className="flex items-center gap-2">
                  {installedSoftware.length > 0 && (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-surface-raised border border-border text-text-muted">
                      {installedSoftware.length} apps
                    </span>
                  )}
                  <ArrowRight className="w-4 h-4 text-text-muted group-hover:text-accent transition-colors" />
                </div>
              </div>
              <div className="text-sm font-bold text-text">Uninstall Apps Completely</div>
              <p className="text-xs text-text-muted leading-relaxed">
                Remove unused apps along with the hidden leftover folders they leave behind.
              </p>
            </button>
            <button
              type="button"
              onClick={() => setActiveView('compressor')}
              className="text-left p-5 rounded-card bg-surface border border-accent/35 hover:border-accent transition-all space-y-2 cursor-pointer group md:col-span-2"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-input bg-success/15 text-success flex items-center justify-center">
                    <Archive className="w-4 h-4" />
                  </div>
                  <SafetyBadge level="safe" label="0% Data Loss" />
                </div>
                <ArrowRight className="w-4 h-4 text-text-muted group-hover:text-accent transition-colors" />
              </div>
              <div className="text-sm font-bold text-text">
                Shrink Large Files Without Deleting Anything
              </div>
              <p className="text-xs text-text-muted leading-relaxed">
                Losslessly compress logs, SQL dumps, PNGs, and VM disks with BLAKE3 verification — keep 100% of your data while freeing gigabytes of disk space.
              </p>
            </button>
          </div>
        </div>
        <div className="p-4 rounded-card bg-surface border border-border flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-text-muted">
            <SlidersHorizontal className="w-4 h-4 text-accent shrink-0" />
            <span>
              Want detailed drive stats, Developer Caches, or Move to Another Drive?
            </span>
          </div>
          <div className="flex items-center gap-2">
            {volumes.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  setUiMode('pro');
                  setActiveView('drive_advisor');
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-surface-raised border border-border hover:bg-border text-xs font-medium text-text cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5 text-accent" />
                <span>Move to Another Drive</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setUiMode('pro')}
              className="px-3 py-1.5 rounded-input bg-accent/15 border border-accent/30 text-accent text-xs font-semibold hover:bg-accent/25 transition-colors cursor-pointer"
            >
              Switch to Pro Tools
            </button>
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
  }

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-8 select-none">
      {/* Hero Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text">
            See what is filling your computer
          </h1>
          <p className="text-sm text-text-muted mt-1 max-w-2xl">
            Plain English breakdown of your biggest space users, one click safe cache cleanups, Desktop and Downloads inspector, and installed software uninstaller.
          </p>
          {auditReport?.detected_os_label && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-accent/10 border border-accent/25 text-accent text-xs font-medium whitespace-nowrap shrink-0">
                <span>Detected OS: {cleanDisplayText(auditReport.detected_os_label)}</span>
              </span>
              {auditReport.detected_package_managers.map((mgr) => (
                <span
                  key={mgr}
                  className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-surface-raised border border-border text-text-muted text-xs font-medium whitespace-nowrap shrink-0"
                >
                  {cleanDisplayText(mgr)}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {auditReport?.generated_at && (
            <span className="text-[11px] text-text-muted flex items-center gap-1 mr-1">
              <Clock className="w-3 h-3" />
              <span>
                Checked{' '}
                {new Date(auditReport.generated_at).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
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
          <div className="flex items-start gap-2.5 min-w-0">
            {actionBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
            )}
            <div className="space-y-1 min-w-0">
              <div className="font-semibold">{actionBanner.title}</div>
              <div className="text-text-muted font-mono text-[11px] whitespace-pre-wrap break-words">
                {actionBanner.detail}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-text-muted hover:text-text text-xs px-2 py-0.5 shrink-0 cursor-pointer"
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
                    Free Up Space Safe One Click Recovery
                  </h2>
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-md bg-success/15 text-success border border-success/30 whitespace-nowrap">
                    {formatBytes(quickWinBytes)} reclaimable now
                  </span>
                </div>
                <p className="text-xs text-text-muted mt-1">
                  Safely cleans Gradle, Cargo, npm, Dart and Pub, unused Flatpak runtimes, and browser or tool caches without touching your personal files or source code.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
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
                  Copy and paste into your terminal for full system and root cache cleanup:
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyText('quick-script', auditReport.quick_win_script)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded bg-surface border border-border hover:bg-border text-xs font-medium text-text cursor-pointer"
                >
                  {copiedId === 'quick-script' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-success" />
                      <span className="text-success">Copied</span>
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

      {/* Biggest Space Users List (Responsive, No Overlapping or Clipping) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-text">Biggest Space Users on Your System</h2>
            <p className="text-xs text-text-muted">
              Sorted largest first with plain English explanations and safe one click actions.
            </p>
          </div>
          <span className="text-xs text-text-muted">{spaceHogs.length} locations found</span>
        </div>

        <div className="rounded-card border border-border bg-surface divide-y divide-border/60 overflow-hidden">
          {spaceHogs.map((hog) => {
            const isRunning = runningActionId === hog.action_id;
            const firstCmd = hog.commands[0] || '';

            return (
              <div
                key={hog.id}
                className="p-4 hover:bg-surface-raised/30 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                {/* Left Side: Path, Badges, and Description */}
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-xs text-text break-all">
                      {hog.location}
                    </span>
                    <span
                      className={`inline-flex items-center text-[10px] font-semibold px-2.5 py-0.5 rounded-md border whitespace-nowrap shrink-0 ${
                        hog.tier === 'immediate'
                          ? 'bg-success/10 text-success border-success/30'
                          : hog.tier === 'medium_term'
                          ? 'bg-accent/10 text-accent border-accent/30'
                          : 'bg-warning/10 text-warning border-warning/30'
                      }`}
                    >
                      {cleanDisplayText(hog.safety_badge)}
                    </span>
                    {hog.requires_root && (
                      <span className="inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-md bg-warning/15 text-warning border border-warning/30 whitespace-nowrap shrink-0">
                        Admin Prompt
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-text-muted leading-relaxed">
                    {cleanDisplayText(hog.what_it_is)}
                  </p>
                </div>

                {/* Right Side: Size and Action Buttons (Never clipped) */}
                <div className="flex items-center justify-between md:justify-end gap-3 shrink-0 flex-wrap">
                  <div className="text-left md:text-right min-w-[80px]">
                    <div className="font-bold text-sm text-text whitespace-nowrap">
                      {formatBytes(hog.size_bytes)}
                    </div>
                    {hog.estimated_reclaim_bytes > 0 && (
                      <span className="text-[10px] text-success font-medium block whitespace-nowrap">
                        {formatBytes(hog.estimated_reclaim_bytes)} reclaimable
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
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
                        className="px-3 py-1.5 rounded-input bg-accent text-accent-contrast font-semibold text-xs hover:opacity-90 transition-opacity disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        {isRunning && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>{cleanDisplayText(hog.action_label || 'Clean')}</span>
                      </button>
                    )}
                    {hog.tier === 'inspect' && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedScanPath(hog.location);
                          setActiveView('analyze');
                        }}
                        className="px-2.5 py-1.5 rounded-input bg-surface-raised border border-border hover:bg-border text-text font-medium text-xs inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                      >
                        <FolderSearch className="w-3.5 h-3.5 text-accent" />
                        <span>Scan</span>
                      </button>
                    )}
                    {firstCmd && (
                      <button
                        type="button"
                        title="Copy terminal command"
                        onClick={() => handleCopyText(hog.id, firstCmd)}
                        className="px-2.5 py-1.5 rounded-input bg-surface-raised border border-border hover:bg-border text-text-muted hover:text-text text-xs inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                      >
                        {copiedId === hog.id ? (
                          <Check className="w-3.5 h-3.5 text-success" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedId === hog.id ? 'Copied' : 'Copy Cmd'}</span>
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
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Desktop Installed Software Audit & Uninstaller Summary */}
      {installedSoftware.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-text flex items-center gap-2">
                <Layers className="w-4 h-4 text-accent" />
                <span>Desktop Installed Software Audit and Complete Uninstaller</span>
              </h2>
              <p className="text-xs text-text-muted">
                Heaviest installed desktop apps including their hidden user config, cache, and sandbox data footprint.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveView('applications')}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-input bg-accent text-accent-contrast text-xs font-semibold shadow-sm hover:opacity-90 cursor-pointer"
            >
              <span>Audit All {installedSoftware.length} Installed Apps</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {installedSoftware.slice(0, 6).map((app) => (
              <div
                key={app.id}
                className="p-4 rounded-card bg-surface border border-border flex items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-text truncate">
                      {cleanDisplayText(app.display_name)}
                    </span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-surface-raised border border-border text-text-muted whitespace-nowrap">
                      {cleanDisplayText(app.source)}
                    </span>
                  </div>
                  <div className="text-[11px] text-text-muted">
                    App: {formatBytes(app.estimated_size_bytes || 0)} | User Data and Cache:{' '}
                    {formatBytes(app.user_data_bytes)}
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <div className="text-right">
                    <div className="text-sm font-bold text-accent whitespace-nowrap">
                      {formatBytes(app.total_footprint_bytes)}
                    </div>
                    <span className="text-[10px] text-text-muted block">Total Footprint</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveView('applications')}
                    className="px-2.5 py-1.5 rounded-input bg-surface-raised border border-border hover:bg-border text-xs font-semibold text-text cursor-pointer"
                  >
                    Uninstall Guide
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Desktop & Downloads Helper */}
      {desktopDownloads.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-text flex items-center gap-2">
                <FileArchive className="w-4 h-4 text-accent" />
                <span>Desktop and Downloads Helper for Biggest Items and Old Installers</span>
              </h2>
              <p className="text-xs text-text-muted">
                Check large folders, disk image or archive installers, and files untouched for 180 days or more. Select any item to move to OS Trash.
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

          <div className="rounded-card border border-border bg-surface divide-y divide-border/60 overflow-hidden">
            {desktopDownloads.slice(0, 10).map((item) => {
              const isSelected = selectedPlanItems.some((i) => i.path === item.path);
              return (
                <div
                  key={item.path}
                  className="p-3.5 hover:bg-surface-raised/30 transition-colors flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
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
                      className="text-text-muted hover:text-accent shrink-0 cursor-pointer"
                    >
                      {isSelected ? (
                        <CheckSquare className="w-4 h-4 text-accent" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                    {item.is_dir ? (
                      <Folder className="w-4 h-4 text-accent shrink-0" />
                    ) : (
                      <FileText className="w-4 h-4 text-text-muted shrink-0" />
                    )}
                    <div className="min-w-0 flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-text truncate max-w-sm">
                        {cleanDisplayText(item.name)}
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-surface-raised border border-border text-text-muted whitespace-nowrap">
                        {cleanDisplayText(item.parent_folder)}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border whitespace-nowrap ${
                          item.is_installer_or_archive
                            ? 'bg-accent/10 text-accent border-accent/30'
                            : item.days_untouched >= 180
                            ? 'bg-warning/10 text-warning border-warning/30'
                            : 'bg-surface-raised text-text-muted border-border'
                        }`}
                      >
                        {cleanDisplayText(item.badge)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-bold text-text whitespace-nowrap">
                      {formatBytes(item.size_bytes)}
                    </span>
                    <button
                      type="button"
                      onClick={() => apiRevealPath(item.path)}
                      className="p-1.5 rounded-input bg-surface-raised border border-border text-text-muted hover:text-accent cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Move Large Folders to Secondary Drives */}
      {(moveSuggestions.length > 0 || existingSymlinks.length > 0) && (
        <div className="space-y-3">
          <div>
            <h2 className="text-base font-bold text-text flex items-center gap-2">
              <FolderSymlink className="w-4 h-4 text-accent" />
              <span>Move Heavy Folders to Secondary Drive</span>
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
                        <h3 className="text-sm font-bold text-text">
                          {cleanDisplayText(ms.title)}
                        </h3>
                        <p className="text-[11px] font-mono text-text-muted break-all">
                          {ms.source_path} to {ms.target_path}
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
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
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
                          <span>Copy Move Commands</span>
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
                      <span>{isMoving ? 'Moving and Verifying...' : 'Move to Secondary Drive'}</span>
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
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-success/15 text-success">
                        Moved to Secondary Drive
                      </span>
                      <span className="text-xs font-bold text-text">
                        {formatBytes(sym.size_bytes)}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-text">
                      {cleanDisplayText(sym.title)}
                    </h3>
                    <p className="text-[11px] font-mono text-text-muted break-all">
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
                      <span>{isRestoring ? 'Moving Back...' : 'Move Back to Main Drive'}</span>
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
                Disk Capacity and Reclaimable Breakdown
              </h2>
            </div>
            <span className="text-xs text-text-muted">
              {volumes[0].display_name} ({volumes[0].mount_point})
            </span>
          </div>

          {(() => {
            const primary = volumes[0];
            const usedTotal = Math.max(0, primary.capacity_bytes - primary.available_bytes);
            const reclaimable = Math.min(
              usedTotal,
              quickWinBytes + projectCachesBytes + duplicatesBytes
            );
            const systemAndUserFiles = Math.max(0, usedTotal - reclaimable);

            const segments: StorageSegment[] = [
              {
                id: 'system',
                label: 'System and Personal Files',
                value: systemAndUserFiles,
                color: 'oklch(0.62 0.19 255)',
              },
              {
                id: 'quick-wins',
                label: 'Safe Temporary Caches',
                value: quickWinBytes,
                color: 'oklch(0.66 0.17 152)',
              },
              {
                id: 'projects',
                label: 'Project Build Caches',
                value: projectCachesBytes,
                color: 'oklch(0.75 0.16 75)',
              },
              {
                id: 'duplicates',
                label: 'Duplicate Files',
                value: duplicatesBytes,
                color: 'oklch(0.62 0.21 28)',
              },
            ];

            return <StorageRing totalBytes={primary.capacity_bytes} segments={segments} />;
          })()}
        </div>
      )}

      {/* Your Drives */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-text">Your Drives</h2>
          <span className="text-xs text-text-muted">{volumes.length} connected</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {volumes.map((vol) => {
            const usedBytes = vol.capacity_bytes - vol.available_bytes;
            const usedRatio =
              vol.capacity_bytes > 0
                ? Math.min(100, Math.round((usedBytes / vol.capacity_bytes) * 100))
                : 0;

            return (
              <div
                key={vol.id}
                className="p-5 rounded-card bg-surface border border-border space-y-4"
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-input bg-surface-raised border border-border flex items-center justify-center text-accent shrink-0">
                      <HardDrive className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-sm text-text">
                        {cleanDisplayText(vol.display_name)}
                      </h3>
                      <p className="text-xs text-text-muted font-mono">
                        {vol.mount_point} ({cleanDisplayText(vol.fs_type)})
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-xs font-mono font-semibold px-2 py-0.5 rounded-md ${
                      usedRatio > 85
                        ? 'bg-danger/15 text-danger'
                        : usedRatio > 70
                        ? 'bg-warning/15 text-warning'
                        : 'bg-surface-raised text-text-muted'
                    }`}
                  >
                    {usedRatio}% used
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="w-full h-2 rounded-full bg-surface-raised overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        usedRatio > 85
                          ? 'bg-danger'
                          : usedRatio > 70
                          ? 'bg-warning'
                          : 'bg-accent'
                      }`}
                      style={{ width: `${usedRatio}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-xs text-text-muted">
                    <span>{formatBytes(usedBytes)} used</span>
                    <span className="font-semibold text-success">
                      {formatBytes(vol.available_bytes)} free of {formatBytes(vol.capacity_bytes)}
                    </span>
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
