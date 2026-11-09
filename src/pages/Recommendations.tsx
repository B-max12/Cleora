import React, { useEffect, useState } from 'react';
import { useAppStore } from '../stores/appStore';
import { formatBytes } from '../lib/format/bytes';
import {
  apiRevealPath,
  apiGetSystemAudit,
  apiListSuggestions,
  apiRunToolAction,
  apiMoveFolderToDrive,
} from '../lib/ipc/commands';
import { BatchToolbar } from '../components/common/BatchToolbar';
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

  const [activeTab, setActiveTab] = useState<'system' | 'projects' | 'move'>('system');
  const [visibleLimit, setVisibleLimit] = useState(40);
  const [runningActionId, setRunningActionId] = useState<string | null>(null);
  const [movingSource, setMovingSource] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error';
    title: string;
    detail: string;
  } | null>(null);

  const refreshHub = async () => {
    const [audit, sugs] = await Promise.all([
      apiGetSystemAudit(selectedScanPath),
      apiListSuggestions(),
    ]);
    setAuditReport(audit);
    setSuggestions(sugs);
  };

  useEffect(() => {
    if (!auditReport || suggestions.length === 0) {
      refreshHub();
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
      await refreshHub();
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

  const handleMoveFolder = async (sourcePath: string, targetPath: string, label: string) => {
    const ok = window.confirm(
      `Move "${sourcePath}" to "${targetPath}" and replace the original with a symlink?\n\nCleora will copy all files, verify byte counts, create a symlink, and move the old copy to OS Trash.`
    );
    if (!ok) return;

    setMovingSource(sourcePath);
    setStatusBanner(null);
    try {
      const res = await apiMoveFolderToDrive(sourcePath, targetPath);
      setStatusBanner({
        type: 'success',
        title: `Moved ${label} (${formatBytes(res.bytes_moved)})`,
        detail: `${res.source_path} → ${res.target_path}`,
      });
      await refreshHub();
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        title: `Failed to move ${label}`,
        detail: err?.toString() || 'Move error',
      });
    } finally {
      setMovingSource(null);
    }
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
  const visibleSuggestions = suggestions.slice(0, visibleLimit);

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-6 select-none">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text">Clean Up Hub</h1>
          <p className="text-sm text-text-muted mt-1">
            Safe 1-click cache cleanups, project `node_modules` / `target` pruning, and secondary drive symlink offloads.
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
      <div className="flex items-center gap-2 border-b border-border pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('system')}
          className={`flex items-center gap-2 px-4 py-2 rounded-input text-xs font-semibold transition-colors cursor-pointer ${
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
          className={`flex items-center gap-2 px-4 py-2 rounded-input text-xs font-semibold transition-colors cursor-pointer ${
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
          onClick={() => setActiveTab('move')}
          className={`flex items-center gap-2 px-4 py-2 rounded-input text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'move'
              ? 'bg-accent text-accent-contrast shadow-sm'
              : 'bg-surface border border-border text-text hover:bg-surface-raised'
          }`}
        >
          <FolderSymlink className="w-3.5 h-3.5" />
          <span>3. Move to Secondary Drive ({moveSuggestions.length})</span>
        </button>
      </div>

      {/* TAB 1: System & Tool Caches (Immediate & Medium-Term Actions from PDF) */}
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
                      <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-surface-raised border border-border text-text-muted">
                        {hog.tier === 'immediate'
                          ? 'Immediate Safe Win'
                          : hog.tier === 'medium_term'
                          ? 'Medium-Term Action'
                          : 'Inspect Manually'}
                      </span>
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

                {/* Terminal Commands Box */}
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

                {/* Action Footer */}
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

      {/* TAB 2: Project Build Caches (`node_modules`, `target`, `.gradle`, etc.) */}
      {activeTab === 'projects' && (
        <div className="space-y-4">
          {suggestions.length === 0 ? (
            <div className="p-12 text-center text-text-muted space-y-3 rounded-card border border-border bg-surface">
              <Sparkles className="w-10 h-10 mx-auto stroke-1 text-accent" />
              <h3 className="text-sm font-semibold text-text">
                No project build caches scanned yet
              </h3>
              <p className="text-xs max-w-md mx-auto">
                Click "Scan Folder..." in the top bar to scan your `/home/awab` or `/mnt/hdd/Projects` directory for `node_modules`, Rust `target`, and Python `.venv` folders.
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

      {/* TAB 3: Move Heavy Folders to Secondary Drive */}
      {activeTab === 'move' && (
        <div className="space-y-4">
          {moveSuggestions.length === 0 ? (
            <div className="p-12 text-center text-text-muted space-y-2 rounded-card border border-border bg-surface">
              <FolderSymlink className="w-10 h-10 mx-auto stroke-1 text-accent" />
              <h3 className="text-sm font-semibold text-text">
                No unlinked heavy folders detected for offload
              </h3>
              <p className="text-xs">
                Heavy folders (`~/Android`, `~/.gradle`, `~/.var`, `~/.cargo`) are either already symlinked or smaller than 250 MB.
              </p>
            </div>
          ) : (
            moveSuggestions.map((ms, idx) => {
              const isMoving = movingSource === ms.source_path;
              const copyKey = `hub-move-${idx}`;
              const cmdPreview = ms.commands.join('\n');

              return (
                <div
                  key={idx}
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
                        handleMoveFolder(ms.source_path, ms.target_path, ms.title)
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
            })
          )}
        </div>
      )}
    </div>
  );
};
