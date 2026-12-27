import React, { useEffect, useState } from 'react';
import { useAppStore } from '../stores/appStore';
import { formatBytes, cleanDisplayText } from '../lib/format/bytes';
import {
  apiAnalyzeDeveloperEnvironments,
  apiDiscoverFreezableProjects,
  apiFreezeProjectFolder,
  apiGetDeepForensics,
  apiListFrozenProjects,
  apiPickDirectory,
  apiRevealPath,
  apiRunToolAction,
  apiThawProjectFolder,
  apiScanGitWorktrees,
  apiRemoveGitWorktree,
} from '../lib/ipc/commands';
import type {
  DeepForensicsReport,
  DevEnvironmentItem,
  FreezableProject,
  FrozenProjectRecord,
  GitWorktreeInfo,
  WorktreeScanReport,
} from '../lib/ipc/types';
import { ConfirmActionModal } from '../components/common/ConfirmActionModal';
import {
  Code2,
  GitBranch,
  ArrowRight,
  ShieldCheck,
  RefreshCw,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Snowflake,
  Flame,
  Brain,
  FolderOpen,
  ExternalLink,
  Copy,
  Trash2,
  GitPullRequest,
} from 'lucide-react';

export const DeveloperPage: React.FC = () => {
  const {
    suggestions,
    selectedPlanItems,
    togglePlanItem,
    setActiveView,
    selectedScanPath,
    homeDir,
  } = useAppStore();

  const [activeTab, setActiveTab] = useState<'toolchains' | 'worktrees' | 'freezer' | 'ai_forensics'>('toolchains');
  const [envItems, setEnvItems] = useState<DevEnvironmentItem[]>([]);
  const [projectsRoot, setProjectsRoot] = useState(selectedScanPath || homeDir || '');
  const [freezable, setFreezable] = useState<FreezableProject[]>([]);
  const [frozenList, setFrozenList] = useState<FrozenProjectRecord[]>([]);
  const [worktreeReport, setWorktreeReport] = useState<WorktreeScanReport | null>(null);
  const [checkGithubPrs, setCheckGithubPrs] = useState(false);
  const [scanningWorktrees, setScanningWorktrees] = useState(false);
  const [forensics, setForensics] = useState<DeepForensicsReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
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

  const loadAll = async () => {
    setLoading(true);
    try {
      const [envs, frozen, deep] = await Promise.all([
        apiAnalyzeDeveloperEnvironments(selectedScanPath || undefined),
        apiListFrozenProjects(),
        apiGetDeepForensics(),
      ]);
      setEnvItems(envs);
      setFrozenList(frozen);
      setForensics(deep);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!projectsRoot && (selectedScanPath || homeDir)) {
      setProjectsRoot(selectedScanPath || homeDir);
    }
    loadAll();
  }, [selectedScanPath, homeDir]);

  const handleDiscoverProjects = async () => {
    setLoading(true);
    try {
      const found = await apiDiscoverFreezableProjects(projectsRoot || undefined);
      setFreezable(found);
    } finally {
      setLoading(false);
    }
  };

  const handleScanWorktrees = async (includePrs = checkGithubPrs) => {
    setScanningWorktrees(true);
    try {
      const rep = await apiScanGitWorktrees(projectsRoot || undefined, includePrs);
      setWorktreeReport(rep);
    } finally {
      setScanningWorktrees(false);
    }
  };

  const requestFreezeWorktree = (wt: GitWorktreeInfo) => {
    setConfirmModal({
      isOpen: true,
      title: `Freeze Git Worktree "${wt.name}"`,
      description:
        'Hibernates this worktree (preserving all code and uncommitted changes!) into a BLAKE3-verified .cleora.tar.zst capsule while stripping rebuildable caches, then moves the worktree directory safely to OS Trash.',
      details: [
        `Worktree: ${wt.path}`,
        `Branch: ${wt.branch} (${wt.commit_short})`,
        `Current size: ${formatBytes(wt.size_bytes)}`,
        wt.dirty_files_count > 0
          ? `Includes ${wt.dirty_files_count} uncommitted file(s) — safely preserved inside capsule`
          : 'Working tree is clean',
      ],
      confirmLabel: 'Freeze Worktree Safely',
      onConfirm: async () => {
        setConfirmModal((p) => ({ ...p, isOpen: false }));
        setRunningId(wt.id);
        setBanner(null);
        try {
          const res = await apiFreezeProjectFolder(wt.path);
          setBanner({
            type: 'success',
            title: `Frozen worktree "${wt.name}" — saved ${formatBytes(res.bytes_saved)}`,
            detail: `Verified capsule saved to ${res.archive_path}`,
          });
          await Promise.all([loadAll(), handleScanWorktrees()]);
        } catch (err: any) {
          setBanner({
            type: 'error',
            title: `Could not freeze worktree "${wt.name}"`,
            detail: cleanDisplayText(err?.toString() || 'Freeze error'),
          });
        } finally {
          setRunningId(null);
        }
      },
    });
  };

  const requestRemoveCleanWorktree = (wt: GitWorktreeInfo) => {
    setConfirmModal({
      isOpen: true,
      title: `Remove Clean Worktree "${wt.name}"`,
      description:
        'Runs hardened `git worktree remove` on this clean linked worktree after re-verifying there are zero uncommitted files. Dirty worktrees are strictly blocked.',
      details: [
        `Worktree: ${wt.path}`,
        `Main repo: ${wt.main_repo_path || 'Detected via gitdir'}`,
        `Branch: ${wt.branch} · Size: ${formatBytes(wt.size_bytes)}`,
      ],
      confirmLabel: 'Remove Clean Worktree',
      onConfirm: async () => {
        setConfirmModal((p) => ({ ...p, isOpen: false }));
        setRunningId(wt.id);
        setBanner(null);
        try {
          const msg = await apiRemoveGitWorktree(wt.path);
          setBanner({
            type: 'success',
            title: `Removed worktree "${wt.name}"`,
            detail: msg,
          });
          await handleScanWorktrees();
        } catch (err: any) {
          setBanner({
            type: 'error',
            title: `Blocked removing "${wt.name}"`,
            detail: cleanDisplayText(err?.toString() || 'Removal failed'),
          });
        } finally {
          setRunningId(null);
        }
      },
    });
  };

  const handleRunAction = async (item: DevEnvironmentItem) => {
    if (!item.action_id) return;
    setRunningId(item.id);
    setBanner(null);
    try {
      const res = await apiRunToolAction(item.action_id);
      setBanner({
        type: res.succeeded ? 'success' : 'error',
        title: res.succeeded
          ? `Cleaned ${cleanDisplayText(item.name)} (${formatBytes(res.bytes_freed)} freed)`
          : `Action failed for ${cleanDisplayText(item.name)}`,
        detail: cleanDisplayText(res.stdout || res.stderr || res.command_display),
      });
      await loadAll();
    } catch (err: any) {
      setBanner({
        type: 'error',
        title: `Failed to clean ${cleanDisplayText(item.name)}`,
        detail: cleanDisplayText(err?.toString() || 'Error'),
      });
    } finally {
      setRunningId(null);
    }
  };

  const requestFreeze = (proj: FreezableProject) => {
    setConfirmModal({
      isOpen: true,
      title: `Freeze Project "${proj.name}"`,
      description:
        'Strips rebuildable caches (like node_modules / target / .venv), packs all source code + Git history into a BLAKE3-verified .cleora.tar.zst capsule, and moves the original folder safely to OS Trash.',
      details: [
        `Project: ${proj.path}`,
        `Current size: ${formatBytes(proj.total_bytes)}`,
        `Estimated frozen capsule: ~${formatBytes(proj.estimated_archive_bytes)}`,
        `Rebuildable caches stripped: ${proj.strippable_dirs.join(', ') || 'None'}`,
      ],
      confirmLabel: 'Freeze Project Safely',
      onConfirm: async () => {
        setConfirmModal((p) => ({ ...p, isOpen: false }));
        setRunningId(proj.path);
        setBanner(null);
        try {
          const res = await apiFreezeProjectFolder(proj.path);
          setBanner({
            type: 'success',
            title: `Frozen "${res.name}" — saved ${formatBytes(res.bytes_saved)}`,
            detail: `Verified capsule saved to ${res.archive_path}`,
          });
          await Promise.all([loadAll(), handleDiscoverProjects()]);
        } catch (err: any) {
          setBanner({
            type: 'error',
            title: `Could not freeze "${proj.name}"`,
            detail: cleanDisplayText(err?.toString() || 'Freeze error'),
          });
        } finally {
          setRunningId(null);
        }
      },
    });
  };

  const handleThaw = async (rec: FrozenProjectRecord) => {
    setRunningId(rec.id);
    setBanner(null);
    try {
      const parent =
        rec.original_path.replace(/\\/g, '/').split('/').slice(0, -1).join('/') || homeDir;
      const res = await apiThawProjectFolder(rec.id, rec.archive_path, parent);
      setBanner({
        type: 'success',
        title: `Thawed "${rec.name}" (${res.files_restored} files restored)`,
        detail: `Restored to ${res.restored_path}`,
      });
      await loadAll();
    } catch (err: any) {
      setBanner({
        type: 'error',
        title: `Could not thaw "${rec.name}"`,
        detail: cleanDisplayText(err?.toString() || 'Thaw error'),
      });
    } finally {
      setRunningId(null);
    }
  };

  const devCandidates = suggestions.filter((s) =>
    ['node', 'rust', 'python', 'flutter', 'cmake'].includes(s.category.toLowerCase())
  );

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-6 select-none">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text">Developer Caches &amp; Tools</h1>
          <p className="text-sm text-text-muted mt-1">
            Toolchain caches, cold project Freeze &amp; Thaw capsules, local AI/LLM models, and orphaned leftovers.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-card bg-surface border border-border hover:bg-surface-raised text-xs font-medium text-text cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-accent' : ''}`} />
            <span>Refresh</span>
          </button>
          {selectedPlanItems.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveView('review_plan')}
              className="flex items-center gap-2 px-4 py-2 rounded-card bg-accent text-accent-contrast font-medium text-xs shadow hover:opacity-90 cursor-pointer"
            >
              <span>Review Plan ({selectedPlanItems.length})</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('toolchains')}
          className={`flex items-center gap-1.5 px-3.5 py-2 rounded-input text-xs font-semibold border cursor-pointer ${
            activeTab === 'toolchains'
              ? 'bg-accent text-accent-contrast border-accent'
              : 'bg-surface border-border text-text-muted hover:text-text'
          }`}
        >
          <Code2 className="w-3.5 h-3.5" />
          <span>Toolchains ({envItems.length})</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('worktrees');
            if (!worktreeReport) handleScanWorktrees();
          }}
          className={`flex items-center gap-1.5 px-3.5 py-2 rounded-input text-xs font-semibold border cursor-pointer ${
            activeTab === 'worktrees'
              ? 'bg-accent text-accent-contrast border-accent'
              : 'bg-surface border-border text-text-muted hover:text-text'
          }`}
        >
          <GitBranch className="w-3.5 h-3.5" />
          <span>Git Worktrees ({worktreeReport?.total_worktrees ?? 0})</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('freezer');
            if (freezable.length === 0) handleDiscoverProjects();
          }}
          className={`flex items-center gap-1.5 px-3.5 py-2 rounded-input text-xs font-semibold border cursor-pointer ${
            activeTab === 'freezer'
              ? 'bg-accent text-accent-contrast border-accent'
              : 'bg-surface border-border text-text-muted hover:text-text'
          }`}
        >
          <Snowflake className="w-3.5 h-3.5" />
          <span>Project Freeze &amp; Thaw ({frozenList.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('ai_forensics')}
          className={`flex items-center gap-1.5 px-3.5 py-2 rounded-input text-xs font-semibold border cursor-pointer ${
            activeTab === 'ai_forensics'
              ? 'bg-accent text-accent-contrast border-accent'
              : 'bg-surface border-border text-text-muted hover:text-text'
          }`}
        >
          <Brain className="w-3.5 h-3.5" />
          <span>
            AI Models &amp; Orphans ({(forensics?.ai_models.length || 0) + (forensics?.orphan_items.length || 0)})
          </span>
        </button>
      </div>

      {banner && (
        <div
          className={`p-4 rounded-card border flex items-start justify-between gap-4 text-xs ${
            banner.type === 'success'
              ? 'bg-success/10 border-success/30 text-text'
              : 'bg-danger/10 border-danger/30 text-text'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
            )}
            <div className="space-y-1 min-w-0">
              <div className="font-semibold">{banner.title}</div>
              <div className="text-text-muted font-mono text-[11px] break-words">{banner.detail}</div>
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

      {/* TAB 1: Toolchains */}
      {activeTab === 'toolchains' && (
        <div className="space-y-6">
          <div className="p-4 rounded-card bg-surface border border-border flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-success shrink-0 mt-0.5" />
            <div className="text-xs text-text-muted">
              <strong className="text-text">Source Code Protection Active:</strong> Source files and `.git` repositories are locked. Only generated build caches are offered.
            </div>
          </div>

          {envItems.length === 0 ? (
            <div className="p-10 text-center rounded-card bg-surface border border-border text-xs text-text-muted">
              No global developer caches detected in your home directory.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {envItems.map((item) => {
                const isRunning = runningId === item.id;
                return (
                  <div
                    key={item.id}
                    className="p-5 rounded-card bg-surface border border-border flex flex-col justify-between space-y-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-text">{item.name}</span>
                        <span className="text-xs font-bold text-accent">
                          {formatBytes(item.size_bytes)}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-text-muted break-all">{item.path}</div>
                      <p className="text-xs text-text-muted">{item.recommendation}</p>
                    </div>
                    {item.action_id && (
                      <div className="pt-2 border-t border-border flex justify-end">
                        <button
                          type="button"
                          disabled={isRunning}
                          onClick={() => handleRunAction(item)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-accent text-accent-contrast text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {isRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                          <span>Clean Safely</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {devCandidates.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-text">
                Scanned Project Build Artifacts ({devCandidates.length})
              </h2>
              <div className="rounded-card bg-surface border border-border divide-y divide-border/60">
                {devCandidates.map((cand) => {
                  const isSel = selectedPlanItems.some((i) => i.path === cand.path);
                  return (
                    <div key={cand.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-text">{cand.title}</div>
                        <div className="text-[11px] font-mono text-text-muted break-all">{cand.path}</div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-bold text-text">{formatBytes(cand.logical_bytes)}</span>
                        <button
                          type="button"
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
                          className={`px-3 py-1.5 rounded-input font-semibold border cursor-pointer ${
                            isSel
                              ? 'bg-accent text-accent-contrast border-accent'
                              : 'bg-surface-raised border-border text-text'
                          }`}
                        >
                          {isSel ? 'Added to Plan' : 'Add to Trash Plan'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB: Git Worktrees & PR Inspector */}
      {activeTab === 'worktrees' && (
        <div className="space-y-5">
          <div className="p-4 rounded-card bg-surface border border-border space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={projectsRoot}
                onChange={(e) => setProjectsRoot(e.target.value)}
                placeholder="Projects root to inspect for linked Git worktrees..."
                className="flex-1 min-w-[220px] px-3 py-2 rounded-input bg-surface-raised border border-border text-xs font-mono text-text focus:outline-none focus:border-accent"
              />
              <button
                type="button"
                onClick={async () => {
                  const p = await apiPickDirectory();
                  if (p) setProjectsRoot(p);
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-input bg-surface-raised border border-border text-xs font-medium text-text cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5 text-accent" />
                <span>Browse</span>
              </button>
              <button
                type="button"
                disabled={scanningWorktrees}
                onClick={() => handleScanWorktrees(checkGithubPrs)}
                className="flex items-center gap-1.5 px-4 py-2 rounded-input bg-accent text-accent-contrast text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {scanningWorktrees ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <GitBranch className="w-3.5 h-3.5" />
                )}
                <span>Scan Worktrees</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border text-xs text-text-muted">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={checkGithubPrs}
                  onChange={(e) => setCheckGithubPrs(e.target.checked)}
                  className="accent-accent"
                />
                <span className="text-text font-medium">Check GitHub PR status via `gh` CLI</span>
                <span className="text-[11px]">(opt-in; off by default for 100% offline runs)</span>
              </label>
              <span className="text-[11px] flex items-center gap-1 text-success">
                <ShieldCheck className="w-3.5 h-3.5" />
                Hardened git (`core.hooksPath=/dev/null`, no lazy fetch, 5s timeout)
              </span>
            </div>
          </div>

          {worktreeReport && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-4 rounded-card bg-surface border border-border">
                <div className="text-text-muted">Linked Worktrees Found</div>
                <div className="text-xl font-bold text-text mt-1">
                  {worktreeReport.total_worktrees}
                </div>
              </div>
              <div className="p-4 rounded-card bg-surface border border-border">
                <div className="text-text-muted">Total Worktree Footprint</div>
                <div className="text-xl font-bold text-accent mt-1">
                  {formatBytes(worktreeReport.total_bytes)}
                </div>
              </div>
              <div className="p-4 rounded-card bg-surface border border-border">
                <div className="text-text-muted">Clean / Safe to Reclaim</div>
                <div className="text-xl font-bold text-success mt-1">
                  {formatBytes(worktreeReport.safe_to_reclaim_bytes)}
                </div>
              </div>
            </div>
          )}

          {!worktreeReport || worktreeReport.worktrees.length === 0 ? (
            <div className="p-10 rounded-card bg-surface border border-border text-center text-xs text-text-muted space-y-2">
              <GitBranch className="w-8 h-8 mx-auto text-accent opacity-60" />
              <div className="font-semibold text-text">No linked Git worktrees found</div>
              <p className="max-w-md mx-auto">
                Cleora detects linked worktrees (`gitdir: .../worktrees/...`), including stale AI coding-agent worktrees, evaluates clean/dirty/merged-PR status, and lets you 1-click Freeze or safely remove them.
              </p>
            </div>
          ) : (
            <div className="rounded-card bg-surface border border-border divide-y divide-border/60">
              {worktreeReport.worktrees.map((wt) => {
                const isSafe = wt.verdict_level === 'safe';
                const isKeep = wt.verdict_level === 'keep';
                return (
                  <div
                    key={wt.id}
                    className="p-4 flex flex-wrap items-start justify-between gap-4 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-text text-sm">{wt.name}</span>
                        <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-surface-raised border border-border text-accent">
                          {wt.branch} · {wt.commit_short}
                        </span>
                        <span
                          className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                            isSafe
                              ? 'bg-success/15 text-success'
                              : isKeep
                                ? 'bg-danger/15 text-danger'
                                : 'bg-warning/15 text-warning'
                          }`}
                        >
                          {wt.dirty_files_count > 0
                            ? `${wt.dirty_files_count} Dirty`
                            : wt.unpushed_commits > 0
                              ? `${wt.unpushed_commits} Unpushed`
                              : 'Clean'}
                        </span>
                        {wt.pr_state && (
                          <span
                            className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded ${
                              wt.pr_state === 'MERGED'
                                ? 'bg-violet-500/20 text-violet-300'
                                : 'bg-cyan-500/15 text-cyan-300'
                            }`}
                          >
                            <GitPullRequest className="w-3 h-3" />
                            PR #{wt.pr_number} {wt.pr_state}
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[11px] text-text-muted break-all">
                        {wt.path}
                      </div>
                      <div className="text-[11px] text-text-muted">
                        <strong className="text-text">Verdict:</strong> {wt.verdict}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <span className="font-mono font-bold text-text mr-1">
                        {formatBytes(wt.size_bytes)}
                      </span>
                      <button
                        type="button"
                        onClick={() => apiRevealPath(wt.path)}
                        title="Open in File Manager"
                        className="p-1.5 rounded-input bg-surface-raised border border-border text-text-muted hover:text-accent cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={runningId !== null}
                        onClick={() => requestFreezeWorktree(wt)}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-input bg-accent text-accent-contrast font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <Snowflake className="w-3.5 h-3.5" />
                        <span>Freeze Worktree</span>
                      </button>
                      <button
                        type="button"
                        disabled={runningId !== null || wt.dirty_files_count > 0}
                        title={
                          wt.dirty_files_count > 0
                            ? 'Blocked: worktree has uncommitted changes. Freeze it instead.'
                            : 'Safely remove clean linked worktree'
                        }
                        onClick={() => requestRemoveCleanWorktree(wt)}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-input bg-surface-raised border border-border hover:border-danger text-text font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-danger" />
                        <span>Remove Clean</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Project Freeze & Thaw */}
      {activeTab === 'freezer' && (
        <div className="space-y-6">
          <div className="p-4 rounded-card bg-surface border border-border flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={projectsRoot}
              onChange={(e) => setProjectsRoot(e.target.value)}
              placeholder="Projects folder to scan (e.g. /mnt/hdd/Projects)..."
              aria-label="Projects folder to discover freezable projects"
              className="flex-1 min-w-[220px] px-3 py-2 rounded-input bg-surface-raised border border-border text-xs font-mono text-text focus:outline-none focus:border-accent"
            />
            <button
              type="button"
              onClick={async () => {
                const p = await apiPickDirectory();
                if (p) setProjectsRoot(p);
              }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-input bg-surface-raised border border-border text-xs font-medium text-text cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5 text-accent" />
              <span>Browse</span>
            </button>
            <button
              type="button"
              onClick={handleDiscoverProjects}
              disabled={loading}
              className="flex items-center gap-1.5 px-4 py-2 rounded-input bg-accent text-accent-contrast text-xs font-semibold cursor-pointer"
            >
              <Snowflake className="w-3.5 h-3.5" />
              <span>Scan Cold Projects</span>
            </button>
          </div>

          {frozenList.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-text">
                Frozen Capsules ({frozenList.length})
              </h2>
              <div className="rounded-card bg-surface border border-success/30 divide-y divide-border/60">
                {frozenList.map((rec) => (
                  <div key={rec.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-text">{rec.name}</span>
                        <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-accent/15 text-accent">
                          {rec.status}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-text-muted break-all">{rec.archive_path}</div>
                      <div className="text-[11px] text-success">
                        Shrank {formatBytes(rec.original_bytes)} → {formatBytes(rec.archive_bytes)}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={runningId !== null}
                      onClick={() => handleThaw(rec)}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-input bg-surface-raised border border-border hover:bg-border text-xs font-semibold text-text cursor-pointer"
                    >
                      <Flame className="w-3.5 h-3.5 text-warning" />
                      <span>Thaw Project</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-3">
            <h2 className="text-sm font-bold text-text">
              Discovered Projects ({freezable.length})
            </h2>
            {freezable.length === 0 ? (
              <div className="p-8 rounded-card bg-surface border border-border text-center text-xs text-text-muted">
                Pick a Projects directory and click <strong>Scan Cold Projects</strong> to hibernate old projects into compact `.cleora.tar.zst` capsules.
              </div>
            ) : (
              <div className="rounded-card bg-surface border border-border divide-y divide-border/60">
                {freezable.map((proj) => (
                  <div key={proj.path} className="p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-text">{proj.name}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-surface-raised border border-border text-text-muted">
                          {proj.ecosystem}
                        </span>
                        {proj.is_recently_active ? (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-warning/15 text-warning">
                            Active ({proj.days_since_modified}d ago)
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-success/15 text-success">
                            Cold ({proj.days_since_modified}d untouched)
                          </span>
                        )}
                        {proj.has_uncommitted_git && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-danger/15 text-danger flex items-center gap-1">
                            <GitBranch className="w-3 h-3" /> Uncommitted Git changes
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-text-muted break-all">{proj.path}</div>
                      <div className="text-[11px] text-text-muted">
                        Size: <strong className="text-text">{formatBytes(proj.total_bytes)}</strong> → Est. Capsule:{' '}
                        <strong className="text-success">~{formatBytes(proj.estimated_archive_bytes)}</strong>
                        {proj.strippable_dirs.length > 0 && ` (strips ${proj.strippable_dirs.join(', ')})`}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={runningId !== null}
                      onClick={() => requestFreeze(proj)}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-input bg-accent text-accent-contrast text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <Snowflake className="w-3.5 h-3.5" />
                      <span>Freeze Project</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Local AI/LLM Models & Orphaned Leftovers */}
      {activeTab === 'ai_forensics' && forensics && (
        <div className="space-y-6">
          {/* AI Models */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-text">
                Local AI / LLM Models ({forensics.ai_models.length})
              </h2>
              <span className="text-xs font-bold text-accent">
                Total: {formatBytes(forensics.total_ai_model_bytes)}
              </span>
            </div>
            {forensics.ai_models.length === 0 ? (
              <div className="p-6 rounded-card bg-surface border border-border text-xs text-text-muted">
                No large Ollama, HuggingFace, LM Studio, or PyTorch model weights detected.
              </div>
            ) : (
              <div className="rounded-card bg-surface border border-border divide-y divide-border/60">
                {forensics.ai_models.map((m) => {
                  const isSel = selectedPlanItems.some((i) => i.path === m.path);
                  return (
                    <div key={m.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-accent/15 text-accent">
                            {m.provider}
                          </span>
                          <span className="font-bold text-text">{m.model_name}</span>
                          <span className="text-[11px] text-text-muted">({m.modified_days_ago}d ago)</span>
                        </div>
                        <div className="text-[11px] font-mono text-text-muted break-all mt-0.5">{m.path}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-bold text-text">{formatBytes(m.size_bytes)}</span>
                        <button
                          type="button"
                          onClick={() => apiRevealPath(m.path)}
                          aria-label={`Reveal ${m.model_name}`}
                          className="p-1.5 text-text-muted hover:text-text cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            togglePlanItem({
                              candidate_id: m.id,
                              path: m.path,
                              size_bytes: m.size_bytes,
                              is_dir: true,
                              risk_label: 'moderate',
                              action: 'trash',
                            })
                          }
                          className={`px-3 py-1.5 rounded-input font-semibold border cursor-pointer ${
                            isSel
                              ? 'bg-accent text-accent-contrast border-accent'
                              : 'bg-surface-raised border-border text-text'
                          }`}
                        >
                          {isSel ? 'Selected' : 'Select for Trash'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Orphaned Leftovers, Incomplete Downloads & WSL2 VHDX */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-text">
                Orphaned App Data, Incomplete Downloads &amp; Virtual Disks ({forensics.orphan_items.length})
              </h2>
              <span className="text-xs font-bold text-warning">
                Total: {formatBytes(forensics.total_orphan_bytes)}
              </span>
            </div>
            {forensics.orphan_items.length === 0 ? (
              <div className="p-6 rounded-card bg-surface border border-border text-xs text-text-muted">
                No abandoned downloads, orphaned Flatpak sandboxes, or bloated WSL2 virtual disks found.
              </div>
            ) : (
              <div className="rounded-card bg-surface border border-border divide-y divide-border/60">
                {forensics.orphan_items.map((item) => {
                  const isSel = selectedPlanItems.some((i) => i.path === item.path);
                  return (
                    <div key={item.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="font-bold text-text">{item.title}</div>
                        <div className="text-[11px] font-mono text-text-muted break-all">{item.path}</div>
                        <div className="text-[11px] text-text-muted">{item.explanation}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-bold text-text">{formatBytes(item.size_bytes)}</span>
                        {item.helper_command ? (
                          <button
                            type="button"
                            onClick={() => navigator.clipboard?.writeText(item.helper_command!)}
                            className="flex items-center gap-1 px-3 py-1.5 rounded-input bg-surface-raised border border-border text-xs font-semibold text-text cursor-pointer"
                          >
                            <Copy className="w-3 h-3 text-accent" />
                            <span>Copy Compact Cmd</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              togglePlanItem({
                                candidate_id: item.id,
                                path: item.path,
                                size_bytes: item.size_bytes,
                                is_dir: item.kind === 'orphaned_app_data',
                                risk_label: 'moderate',
                                action: 'trash',
                              })
                            }
                            className={`px-3 py-1.5 rounded-input font-semibold border cursor-pointer ${
                              isSel
                                ? 'bg-accent text-accent-contrast border-accent'
                                : 'bg-surface-raised border-border text-text'
                            }`}
                          >
                            {isSel ? 'Selected' : 'Select for Trash'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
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
