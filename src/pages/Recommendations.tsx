import React, { useEffect, useState } from 'react';
import { useAppStore } from '../stores/appStore';
import { formatBytes } from '../lib/format/bytes';
import {
  apiRevealPath,
  apiGetSystemAudit,
  apiListSuggestions,
  apiRunToolAction,
  apiMoveFolderToDrive,
  apiUndoMoveFolder,
} from '../lib/ipc/commands';
import { BatchToolbar } from '../components/common/BatchToolbar';
import { ConfirmActionModal } from '../components/common/ConfirmActionModal';
import type { PlanItem } from '../lib/ipc/types';
import {
  Sparkles,
  ShieldCheck,
  CheckSquare,
  Square,
  ArrowRight,
  Layers,
  ExternalLink,
  Terminal,
  Copy,
  Check,
  FolderSymlink,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Zap,
  FileArchive,
  RotateCcw,
  Clock,
} from 'lucide-react';

export const RecommendationsPage: React.FC = () => {
  const {
    suggestions,
    setSuggestions,
    auditReport,
    setAuditReport,
    selectedScanPath,
    selectedPlanItems,
    togglePlanItem,
    setSelectedPlanItems,
    clearPlanItems,
    setActiveView,
  } = useAppStore();

  const [activeTab, setActiveTab] = useState<'system' | 'projects' | 'desktop' | 'move'>('system');
  const [visibleLimit, setVisibleLimit] = useState(40);
  const [runningActionId, setRunningActionId] = useState<string | null>(null);
  const [movingSource, setMovingSource] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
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

  const refreshHub = async (forceRefresh = false) => {
    const [audit, sugs] = await Promise.all([
      apiGetSystemAudit(selectedScanPath || undefined, forceRefresh),
      apiListSuggestions(),
    ]);
    setAuditReport(audit);
    setSuggestions(sugs);
  };

  useEffect(() => {
    if (!auditReport || suggestions.length === 0) {
      refreshHub(false);
    }
  }, []);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore
    }
  };

  const handleRunAction = async (actionId: string, title: string) => {
    setRunningActionId(actionId);
    setStatusBanner(null);
    try {
      const res = await apiRunToolAction(actionId);
      setStatusBanner({
        type: res.succeeded ? 'success' : 'error',
        title: res.succeeded
          ? `${title} finished (${formatBytes(res.bytes_freed)} reclaimed)`
          : `${title} notice`,
        detail: res.stdout || res.stderr || res.command_display,
      });
      await refreshHub(true);
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        title: `Action failed: ${title}`,
        detail: err?.toString() || 'Unknown error',
      });
    } finally {
      setRunningActionId(null);
    }
  };

  const requestMoveFolder = (sourcePath: string, targetPath: string, label: string) => {
    setConfirmModal({
      isOpen: true,
      title: `Move & Symlink: ${label}`,
      description: `Move "${sourcePath}" to "${targetPath}" and replace the original with a symbolic link?`,
      details: [`Source: ${sourcePath}`, `Destination: ${targetPath}`],
      confirmLabel: 'Move & Symlink Safely',
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        setMovingSource(sourcePath);
        setStatusBanner(null);
        try {
          const res = await apiMoveFolderToDrive(sourcePath, targetPath);
          setStatusBanner({
            type: 'success',
            title: `Moved ${label} (${formatBytes(res.bytes_moved)})`,
            detail: `${res.source_path} → ${res.target_path}`,
          });
          await refreshHub(true);
        } catch (err: any) {
          setStatusBanner({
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

  const requestUndoMove = (symlinkPath: string, targetPath: string, label: string) => {
    setConfirmModal({
      isOpen: true,
      title: `Undo Symlink Move: ${label}`,
      description: `Copy "${targetPath}" back to "${symlinkPath}" and remove the symlink?`,
      details: [`Restore from: ${targetPath}`, `Restore to: ${symlinkPath}`],
      confirmLabel: 'Restore Original Folder',
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        setMovingSource(symlinkPath);
        setStatusBanner(null);
        try {
          const res = await apiUndoMoveFolder(symlinkPath);
          setStatusBanner({
            type: 'success',
            title: `Restored ${label} (${formatBytes(res.bytes_moved)})`,
            detail: `${res.target_path} is a regular directory again.`,
          });
          await refreshHub(true);
        } catch (err: any) {
          setStatusBanner({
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

  const handleSelectStale = () => {
    const items: PlanItem[] = suggestions
      .filter((sug) => sug.is_stale)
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
      .filter((sug) => sug.logical_bytes > 100_000_000)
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

  const systemHogs = auditReport?.space_hogs || [];
  const moveSuggestions = auditReport?.move_suggestions || [];
  const existingSymlinks = auditReport?.existing_symlinks || [];
  const desktopItems = auditReport?.desktop_downloads_items || [];
  const visibleSuggestions = suggestions.slice(0, visibleLimit);

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-6 select-none">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text">Clean Up Hub</h1>
          <p className="text-sm text-text-muted mt-1">
            Safe 1-click cache cleanups, project `node_modules` / `target` pruning, Desktop & Downloads helper, and drive offloads.
          </p>
        </div>
        {selectedPlanItems.length > 0 && (
          <button
            type="button"
            onClick={() => setActiveView('review_plan')}
            className="flex items-center gap-2 px-4 py-2 rounded-card bg-accent text-accent-contrast font-semibold text-xs shadow hover:opacity-90 transition-opacity cursor-pointer"
          >
            <span>Review Trash Plan ({selectedPlanItems.length} selected)</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Live Status Banner */}
      {statusBanner && (
        <div
          className={`p-4 rounded-card border flex items-start justify-between gap-4 text-xs ${
            statusBanner.type === 'success'
              ? 'bg-success/10 border-success/30 text-text'
              : 'bg-warning/10 border-warning/30 text-text'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {statusBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <div className="font-semibold">{statusBanner.title}</div>
              <div className="text-text-muted font-mono text-[11px] whitespace-pre-wrap">
                {statusBanner.detail}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-text-muted hover:text-text text-xs px-2 py-0.5 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('system')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-input text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'system'
              ? 'bg-accent text-accent-contrast shadow-sm'
              : 'bg-surface border border-border text-text hover:bg-surface-raised'
          }`}
        >
          <Zap className="w-3.5 h-3.5" />
          <span>1. System & Tool Caches ({systemHogs.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('projects')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-input text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'projects'
              ? 'bg-accent text-accent-contrast shadow-sm'
              : 'bg-surface border border-border text-text hover:bg-surface-raised'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>2. Project Build Caches ({suggestions.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('desktop')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-input text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'desktop'
              ? 'bg-accent text-accent-contrast shadow-sm'
              : 'bg-surface border border-border text-text hover:bg-surface-raised'
          }`}
        >
          <FileArchive className="w-3.5 h-3.5" />
          <span>3. Desktop & Downloads ({desktopItems.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('move')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-input text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'move'
              ? 'bg-accent text-accent-contrast shadow-sm'
              : 'bg-surface border border-border text-text hover:bg-surface-raised'
          }`}
        >
          <FolderSymlink className="w-3.5 h-3.5" />
          <span>
            4. Secondary Drive ({moveSuggestions.length + existingSymlinks.length})
          </span>
        </button>
      </div>

      {/* TAB 1: System & Tool Caches */}
      {activeTab === 'system' && (
        <div className="space-y-4">
          {systemHogs.map((hog) => {
            const isRunning = runningActionId === hog.action_id;

            return (
              <div
                key={hog.id}
                className="p-6 rounded-card bg-surface border border-border space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-bold font-mono text-text">{hog.location}</h3>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                          hog.tier === 'immediate'
                            ? 'bg-success/10 text-success border-success/30'
                            : hog.tier === 'medium_term'
                            ? 'bg-accent/10 text-accent border-accent/30'
                            : 'bg-warning/10 text-warning border-warning/30'
                        }`}
                      >
                        {hog.safety_badge}
                      </span>
                      {hog.requires_root && (
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-warning/15 text-warning border border-warning/30">
                          Admin Prompt (pkexec)
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-base font-bold text-text">
                      {formatBytes(hog.size_bytes)}
                    </div>
                    {hog.estimated_reclaim_bytes > 0 && (
                      <span className="text-[11px] text-success font-medium block">
                        ~{formatBytes(hog.estimated_reclaim_bytes)} reclaimable
                      </span>
                    )}
                  </div>
                </div>

                <p className="text-xs text-text-muted leading-relaxed">{hog.what_it_is}</p>

                {hog.commands.length > 0 && (
                  <div className="p-3 rounded-input bg-surface-raised border border-border space-y-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-text-muted">
                      <Terminal className="w-3.5 h-3.5 text-accent" />
                      <span>Recommended Commands:</span>
                    </div>
                    <div className="space-y-1.5">
                      {hog.commands.map((cmd, cIdx) => {
                        const cmdKey = `${hog.id}-cmd-${cIdx}`;
                        return (
                          <div
                            key={cIdx}
                            className="flex items-center justify-between gap-2 bg-bg px-3 py-1.5 rounded border border-border/60 font-mono text-[11px] text-text"
                          >
                            <span className="truncate">{cmd}</span>
                            <button
                              type="button"
                              onClick={() => handleCopy(cmdKey, cmd)}
                              className="flex items-center gap-1 text-[11px] text-accent hover:underline shrink-0 cursor-pointer font-sans font-medium"
                            >
                              {copiedId === cmdKey ? (
                                <>
                                  <Check className="w-3 h-3 text-success" />
                                  <span className="text-success">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => apiRevealPath(hog.location)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-surface-raised border border-border hover:bg-border text-xs font-medium text-text-muted hover:text-text cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Folder in File Manager</span>
                  </button>

                  {hog.action_id && (
                    <button
                      type="button"
                      disabled={runningActionId !== null}
                      onClick={() =>
                        handleRunAction(hog.action_id!, hog.action_label || hog.location)
                      }
                      className="flex items-center gap-1.5 px-4 py-1.5 rounded-input bg-accent text-accent-contrast text-xs font-semibold shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                      {isRunning ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>{hog.action_label || 'Clean Now'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 2: Project Build Caches */}
      {activeTab === 'projects' && (
        <div className="space-y-4">
          {suggestions.length === 0 ? (
            <div className="p-12 text-center text-text-muted space-y-3 rounded-card border border-border bg-surface">
              <Sparkles className="w-10 h-10 mx-auto stroke-1 text-accent" />
              <h3 className="text-sm font-semibold text-text">
                No project build caches scanned yet
              </h3>
              <p className="text-xs max-w-md mx-auto">
                Click "Scan Folder..." in the top bar to scan your projects directory for `node_modules`, Rust `target`, and Python `.venv` folders.
              </p>
              <button
                type="button"
                onClick={() => setActiveView('analyze')}
                className="px-4 py-2 rounded-input bg-accent text-accent-contrast text-xs font-semibold cursor-pointer"
              >
                Scan a Project Folder
              </button>
            </div>
          ) : (
            <>
              <BatchToolbar
                totalCount={suggestions.length}
                selectedCount={selectedPlanItems.length}
                onSelectAll={handleSelectAll}
                onDeselectAll={clearPlanItems}
                onInvert={handleInvert}
                onSelectStale={handleSelectStale}
                onSelectLowRisk={handleSelectLowRisk}
                onFilterLarge={handleFilterLarge}
              />

              <div className="space-y-3">
                {visibleSuggestions.map((sug) => {
                  const isSelected = selectedPlanItems.some((i) => i.path === sug.path);

                  return (
                    <div
                      key={sug.id}
                      className={`p-5 rounded-card border transition-all ${
                        isSelected
                          ? 'bg-accent/5 border-accent'
                          : 'bg-surface border-border hover:border-text-muted'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-start gap-3.5 min-w-0">
                          <button
                            type="button"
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
                            className="mt-0.5 text-text-muted hover:text-accent shrink-0 cursor-pointer"
                          >
                            {isSelected ? (
                              <CheckSquare className="w-5 h-5 text-accent" />
                            ) : (
                              <Square className="w-5 h-5" />
                            )}
                          </button>
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm font-bold text-text">{sug.title}</h3>
                              <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-surface-raised border border-border text-text-muted">
                                {sug.category}
                              </span>
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-success/10 text-success border border-success/20">
                                {sug.risk === 'r1_low'
                                  ? 'Safe — Re-created automatically'
                                  : 'Safe — Re-installable with package manager'}
                              </span>
                              {sug.is_stale && (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-warning/15 text-warning border border-warning/30 flex items-center gap-1">
                                  <Clock className="w-3 h-3" />
                                  <span>Stale ({sug.days_inactive}d untouched)</span>
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-xs text-text-muted truncate">
                              {sug.path}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-base font-bold text-text">
                            {formatBytes(sug.logical_bytes)}
                          </div>
                          <span className="text-[11px] text-text-muted block">
                            Reclaimable
                          </span>
                        </div>
                      </div>

                      <div className="mt-3 p-3 rounded-input bg-surface-raised border border-border/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 text-text-muted">
                          <ShieldCheck className="w-4 h-4 text-accent shrink-0" />
                          <span>{sug.rebuild_hint}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => apiRevealPath(sug.path)}
                            className="px-2.5 py-1 rounded bg-surface border border-border text-text-muted hover:text-text flex items-center gap-1 cursor-pointer"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Open</span>
                          </button>
                          <button
                            type="button"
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
                            className={`px-3 py-1 rounded font-semibold transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-accent text-accent-contrast'
                                : 'bg-surface border border-border text-text hover:bg-border'
                            }`}
                          >
                            {isSelected ? 'Selected for Trash' : 'Select for Trash'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {suggestions.length > visibleLimit && (
                <div className="text-center pt-2">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((prev) => prev + 40)}
                    className="px-4 py-2 rounded-input bg-surface border border-border hover:bg-surface-raised text-xs font-semibold text-text cursor-pointer"
                  >
                    Show More ({suggestions.length - visibleLimit} remaining)
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 3: Desktop & Downloads Inspector */}
      {activeTab === 'desktop' && (
        <div className="space-y-4">
          {desktopItems.length === 0 ? (
            <div className="p-12 text-center text-text-muted space-y-2 rounded-card border border-border bg-surface">
              <FileArchive className="w-10 h-10 mx-auto stroke-1 text-accent" />
              <h3 className="text-sm font-semibold text-text">
                No large files or installers found in Desktop or Downloads
              </h3>
              <p className="text-xs">
                Items larger than 5 MB or installer files (`.iso`, `.AppImage`, `.zip`, `.deb`) will appear here automatically.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {desktopItems.map((item) => {
                const isSelected = selectedPlanItems.some((i) => i.path === item.path);
                return (
                  <div
                    key={item.path}
                    className={`p-4 rounded-card border flex items-center justify-between gap-4 ${
                      isSelected
                        ? 'bg-accent/5 border-accent'
                        : 'bg-surface border-border hover:border-text-muted'
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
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
                          <CheckSquare className="w-5 h-5 text-accent" />
                        ) : (
                          <Square className="w-5 h-5" />
                        )}
                      </button>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-text truncate">
                            {item.name}
                          </span>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-raised border border-border text-text-muted">
                            {item.parent_folder}
                          </span>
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
                        </div>
                        <div className="font-mono text-xs text-text-muted truncate mt-0.5">
                          {item.path}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-sm font-bold text-text">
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
          )}
        </div>
      )}

      {/* TAB 4: Move Heavy Folders to Secondary Drive + Undo */}
      {activeTab === 'move' && (
        <div className="space-y-4">
          {moveSuggestions.length === 0 && existingSymlinks.length === 0 ? (
            <div className="p-12 text-center text-text-muted space-y-2 rounded-card border border-border bg-surface">
              <FolderSymlink className="w-10 h-10 mx-auto stroke-1 text-accent" />
              <h3 className="text-sm font-semibold text-text">
                No unlinked heavy folders detected for offload
              </h3>
              <p className="text-xs">
                Heavy folders (`~/Android`, `~/.gradle`, `~/.var`, `~/.cargo`) are smaller than 50 MB or no secondary drive is mounted.
              </p>
            </div>
          ) : (
            <>
              {moveSuggestions.map((ms, idx) => {
                const isMoving = movingSource === ms.source_path;
                const copyKey = `hub-move-${idx}`;
                const cmdPreview = ms.commands.join('\n');

                return (
                  <div
                    key={ms.id}
                    className="p-6 rounded-card bg-surface border border-border space-y-4"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h3 className="text-sm font-bold text-text">{ms.title}</h3>
                        <p className="font-mono text-xs text-text-muted mt-0.5">
                          {ms.source_path} → {ms.target_path}
                        </p>
                      </div>
                      <div className="text-right">
                        <div className="text-base font-bold text-accent">
                          {formatBytes(ms.size_bytes)}
                        </div>
                        <span className="text-[11px] text-success block">
                          {formatBytes(ms.target_free_bytes)} free on {ms.target_drive}
                        </span>
                      </div>
                    </div>

                    <div className="p-3 rounded-input bg-surface-raised border border-border font-mono text-xs text-text overflow-x-auto whitespace-pre-wrap">
                      {cmdPreview}
                    </div>

                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => handleCopy(copyKey, cmdPreview)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-surface-raised border border-border hover:bg-border text-xs font-medium text-text cursor-pointer"
                      >
                        {copiedId === copyKey ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-success" />
                            <span>Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 text-accent" />
                            <span>Copy Terminal Commands</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={movingSource !== null}
                        onClick={() =>
                          requestMoveFolder(ms.source_path, ms.target_path, ms.title)
                        }
                        className="flex items-center gap-1.5 px-4 py-2 rounded-input bg-accent text-accent-contrast text-xs font-semibold shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer"
                      >
                        {isMoving ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <FolderSymlink className="w-3.5 h-3.5" />
                        )}
                        <span>{isMoving ? 'Moving & Verifying...' : 'Move & Symlink Safely'}</span>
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
                    className="p-6 rounded-card bg-surface border border-success/30 flex items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-success/15 text-success">
                          Active Symlink
                        </span>
                        <h3 className="text-sm font-bold text-text">{sym.title}</h3>
                      </div>
                      <p className="font-mono text-xs text-text-muted">
                        {sym.symlink_path} → {sym.target_path} ({formatBytes(sym.size_bytes)})
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={movingSource !== null}
                      onClick={() =>
                        requestUndoMove(sym.symlink_path, sym.target_path, sym.title)
                      }
                      className="flex items-center gap-1.5 px-4 py-2 rounded-input bg-surface-raised border border-border hover:bg-border text-xs font-semibold text-text cursor-pointer"
                    >
                      {isRestoring ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="w-3.5 h-3.5 text-accent" />
                      )}
                      <span>{isRestoring ? 'Restoring...' : 'Undo Symlink Move'}</span>
                    </button>
                  </div>
                );
              })}
            </>
          )}
        </div>
      )}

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
