import React, { useEffect, useState } from 'react';
import { useAppStore } from '../stores/appStore';
import { formatBytes, cleanDisplayText } from '../lib/format/bytes';
import { apiAnalyzeDeveloperEnvironments, apiRunToolAction } from '../lib/ipc/commands';
import type { DevEnvironmentItem } from '../lib/ipc/types';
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
} from 'lucide-react';

export const DeveloperPage: React.FC = () => {
  const { suggestions, selectedPlanItems, togglePlanItem, setActiveView, selectedScanPath } =
    useAppStore();

  const [envItems, setEnvItems] = useState<DevEnvironmentItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    title: string;
    detail: string;
  } | null>(null);

  const loadEnvironments = async () => {
    setLoading(true);
    try {
      const data = await apiAnalyzeDeveloperEnvironments(selectedScanPath || undefined);
      setEnvItems(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEnvironments();
  }, []);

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
      await loadEnvironments();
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

  const devCandidates = suggestions.filter((s) =>
    ['node', 'rust', 'python', 'flutter', 'cmake'].includes(s.category.toLowerCase())
  );

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-8 select-none">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text">Developer Toolbox</h1>
          <p className="text-sm text-text-muted mt-1">
            Inspect Android, Rust, Node.js, Flutter, Python, Java, Docker, and Git footprints with safe cache cleanups.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadEnvironments}
            disabled={loading}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-card bg-surface border border-border hover:bg-surface-raised text-xs font-medium text-text cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-accent' : ''}`} />
            <span>Refresh Toolchains</span>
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

      {/* Safety Notice */}
      <div className="p-4 rounded-card bg-surface border border-border flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-success shrink-0 mt-0.5" />
        <div className="text-xs text-text-muted space-y-1">
          <strong className="text-text font-semibold">Source Code Protection Active:</strong>
          <p>
            Source code folders and Git repositories are unconditionally protected. Only generated build outputs and dependency caches are offered for cleanup review.
          </p>
        </div>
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
              <div className="text-text-muted font-mono text-[11px] break-words">
                {banner.detail}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-text-muted hover:text-text text-xs px-2 py-0.5 shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Detected Toolchain & Cache Environments */}
      <section className="space-y-4">
        <h2 className="text-base font-bold text-text flex items-center gap-2">
          <Code2 className="w-4 h-4 text-accent" />
          <span>Detected Developer Environments and Caches ({envItems.length})</span>
        </h2>

        {envItems.length === 0 ? (
          <div className="p-10 text-center text-text-muted rounded-card bg-surface border border-border text-xs">
            No global developer caches detected in your home directory.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {envItems.map((item) => (
              <div
                key={item.id}
                className="p-5 rounded-card bg-surface border border-border flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-accent bg-accent/10 px-2 py-0.5 rounded-md whitespace-nowrap shrink-0">
                        {cleanDisplayText(item.category)}
                      </span>
                      <span className="text-[11px] px-2 py-0.5 rounded-md bg-surface-raised border border-border text-text-muted whitespace-nowrap shrink-0">
                        {cleanDisplayText(item.safety_classification)}
                      </span>
                    </div>
                    <span className="text-xs font-bold text-text whitespace-nowrap shrink-0">
                      {formatBytes(item.size_bytes)}
                    </span>
                  </div>

                  <h3 className="text-sm font-bold text-text">{cleanDisplayText(item.name)}</h3>
                  {item.version && (
                    <div className="text-[11px] text-text-muted">
                      Version: {cleanDisplayText(item.version)}
                    </div>
                  )}
                  <div className="font-mono text-[11px] text-text-muted break-all">{item.path}</div>
                  <p className="text-xs text-text-muted">{cleanDisplayText(item.recommendation)}</p>
                  <p className="text-[11px] text-text-muted">
                    <strong className="text-text">Impact:</strong>{' '}
                    {cleanDisplayText(item.consequences)}
                  </p>
                </div>

                <div className="pt-3 border-t border-border flex items-center justify-between gap-2">
                  <span className="text-[11px] text-text-muted truncate">
                    {cleanDisplayText(item.recovery_option)}
                  </span>
                  {item.action_id && (
                    <button
                      type="button"
                      disabled={runningId === item.id}
                      onClick={() => handleRunAction(item)}
                      className="px-3 py-1.5 rounded-input bg-accent text-accent-contrast text-xs font-semibold hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
                    >
                      {runningId === item.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>Clean Safely</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Project-Level Scanned Artifacts */}
      {devCandidates.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-base font-bold text-text">
            Scanned Project Build Artifacts ({devCandidates.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {devCandidates.map((cand) => {
              const isSelected = selectedPlanItems.some((i) => i.path === cand.path);
              return (
                <div
                  key={cand.id}
                  className="p-5 rounded-card bg-surface border border-border flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-accent bg-accent/10 px-2 py-0.5 rounded-md">
                        {cleanDisplayText(cand.category)}
                      </span>
                      <span className="text-xs font-bold text-text">
                        {formatBytes(cand.logical_bytes)}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-text">{cleanDisplayText(cand.title)}</h3>
                    <div className="font-mono text-[11px] text-text-muted break-all">
                      {cand.path}
                    </div>
                    <p className="text-xs text-text-muted">
                      {cleanDisplayText(cand.rebuild_hint)}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-border flex items-center justify-between">
                    <span className="text-[11px] text-text-muted flex items-center gap-1">
                      <GitBranch className="w-3.5 h-3.5" />
                      VCS Clean
                    </span>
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
                      className={`px-3 py-1.5 rounded-input text-xs font-semibold transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-accent text-accent-contrast'
                          : 'bg-surface-raised border border-border text-text hover:border-accent'
                      }`}
                    >
                      {isSelected ? 'Added to Plan' : 'Add to Trash Plan'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
