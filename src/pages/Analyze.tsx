import React, { useState, useEffect } from 'react';
import { useAppStore } from '../stores/appStore';
import { cleanDisplayText } from '../lib/format/bytes';
import {
  apiStartScan,
  apiPickDirectory,
  apiListSuggestions,
  apiListDuplicates,
  apiGetSystemAudit,
  apiGetSystemOverview,
} from '../lib/ipc/commands';
import { Folder, FolderSearch, Play, ShieldAlert, Cpu, Sparkles } from 'lucide-react';

export const AnalyzePage: React.FC = () => {
  const {
    homeDir,
    setHomeDir,
    selectedScanPath,
    setSelectedScanPath,
    setActiveView,
    setScanResult,
    setScanProgress,
    setSuggestions,
    setDuplicates,
    setAuditReport,
    volumes,
  } = useAppStore();

  const [scanMode, setScanMode] = useState<'quick' | 'deep' | 'custom'>('deep');
  const [stayOnSameMount, setStayOnSameMount] = useState(true);
  const [foldSmallFiles, setFoldSmallFiles] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!homeDir) {
      apiGetSystemOverview()
        .then((ov) => {
          if (ov.home_dir) {
            setHomeDir(ov.home_dir);
            if (!selectedScanPath) setSelectedScanPath(ov.home_dir);
          }
        })
        .catch(() => {});
    }
  }, []);

  const effectiveHome = homeDir || selectedScanPath || '~';
  const secondaryMounts = volumes
    .filter((v) => v.mount_point !== '/' && !v.mount_point.startsWith('/boot'))
    .map((v) => v.mount_point);

  const presets = [
    effectiveHome,
    `${effectiveHome}/Desktop`,
    `${effectiveHome}/Downloads`,
    ...secondaryMounts,
  ].filter(Boolean);

  const handleStartScan = async () => {
    setError(null);
    try {
      // Navigate immediately to Storage Map so the Liquid-Glass Treemap draws live while scanning!
      setActiveView('explorer');
      setScanProgress({
        scan_id: 'pending',
        stage: 'discovering',
        files_seen: 0,
        bytes_indexed: 0,
        skipped_count: 0,
        error_count: 0,
      });

      const result = await apiStartScan(
        selectedScanPath,
        scanMode,
        !stayOnSameMount,
        foldSmallFiles
      );
      setScanResult(result);

      const [sugs, dups, audit] = await Promise.all([
        apiListSuggestions(),
        apiListDuplicates(),
        apiGetSystemAudit(selectedScanPath, true),
      ]);
      setSuggestions(sugs);
      setDuplicates(dups);
      setAuditReport(audit);
    } catch (err: any) {
      setScanProgress(null);
      setError(cleanDisplayText(err?.toString() || 'Scan failed to start'));
      setActiveView('analyze');
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-4xl mx-auto space-y-8 select-none">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-text">Scan Folder or Drive</h1>
        <p className="text-sm text-text-muted mt-1">
          Choose a folder or drive to inspect for project build caches and duplicate files.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-card bg-danger/10 border border-danger/30 text-danger text-xs">
          <strong>Scan Error:</strong> {error}
        </div>
      )}

      {/* Target Directory Selection */}
      <div className="p-6 rounded-card bg-surface border border-border space-y-4">
        <label className="text-xs font-semibold text-text uppercase tracking-wider block">
          Target Folder or Drive
        </label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Folder className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
            <input
              type="text"
              value={selectedScanPath}
              onChange={(e) => setSelectedScanPath(e.target.value)}
              className="w-full bg-surface-raised border border-border rounded-input pl-9 pr-3 py-2 text-xs text-text font-mono focus:outline-none focus:ring-1 focus:ring-accent"
              placeholder={effectiveHome}
            />
          </div>
          <button
            type="button"
            onClick={async () => {
              const picked = await apiPickDirectory();
              if (picked) setSelectedScanPath(picked);
            }}
            className="px-4 py-2 bg-surface-raised hover:bg-border text-text font-medium text-xs rounded-input border border-border flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            <FolderSearch className="w-3.5 h-3.5 text-accent" />
            <span>Browse</span>
          </button>
        </div>

        {/* Dynamic Preset Chips */}
        <div className="flex items-center gap-2 flex-wrap pt-1">
          <span className="text-[11px] text-text-muted">Quick presets:</span>
          {presets.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setSelectedScanPath(preset)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors cursor-pointer ${
                selectedScanPath === preset
                  ? 'bg-accent/15 border-accent text-accent font-semibold'
                  : 'bg-surface-raised border-border text-text-muted hover:text-text'
              }`}
            >
              {preset}
            </button>
          ))}
        </div>

        <p className="text-[11px] text-text-muted">
          Protected system directories and Git repositories are automatically protected and never modified.
        </p>

        {/* Scanner Engine Options */}
        <div className="pt-2 border-t border-border flex flex-wrap items-center gap-5 text-xs text-text-muted">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={stayOnSameMount}
              onChange={(e) => setStayOnSameMount(e.target.checked)}
              className="accent-accent"
            />
            <span className="text-text font-medium">Stay on same filesystem</span>
            <span className="text-[11px]">(skip mounted sub-drives)</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={foldSmallFiles}
              onChange={(e) => setFoldSmallFiles(e.target.checked)}
              className="accent-accent"
            />
            <span className="text-text font-medium">Fold tiny (&lt; 1 MB) files into parent folders</span>
            <span className="text-[11px]">(faster live map)</span>
          </label>
        </div>
      </div>

      {/* Scan Mode Selection */}
      <div className="space-y-3">
        <label className="text-xs font-semibold text-text uppercase tracking-wider block">
          Scan Depth
        </label>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div
            onClick={() => setScanMode('quick')}
            className={`p-5 rounded-card border cursor-pointer transition-all ${
              scanMode === 'quick'
                ? 'bg-accent/10 border-accent text-accent'
                : 'bg-surface border-border text-text hover:border-text-muted'
            }`}
          >
            <div className="flex items-center gap-2 mb-2 font-semibold text-sm">
              <Sparkles className="w-4 h-4" />
              <span>Quick Cache Scan</span>
            </div>
            <p className="text-xs text-text-muted">
              Fast folder and developer build cache detection for Node, Rust, Python, and Gradle.
            </p>
          </div>

          <div
            onClick={() => setScanMode('deep')}
            className={`p-5 rounded-card border cursor-pointer transition-all ${
              scanMode === 'deep'
                ? 'bg-accent/10 border-accent text-accent'
                : 'bg-surface border-border text-text hover:border-text-muted'
            }`}
          >
            <div className="flex items-center gap-2 mb-2 font-semibold text-sm">
              <Cpu className="w-4 h-4" />
              <span>Full Scan and Duplicates</span>
            </div>
            <p className="text-xs text-text-muted">
              Finds temporary caches plus 100% identical duplicate files (100 KB and larger) verified byte-for-byte.
            </p>
          </div>

          <div
            onClick={() => setScanMode('custom')}
            className={`p-5 rounded-card border cursor-pointer transition-all ${
              scanMode === 'custom'
                ? 'bg-accent/10 border-accent text-accent'
                : 'bg-surface border-border text-text hover:border-text-muted'
            }`}
          >
            <div className="flex items-center gap-2 mb-2 font-semibold text-sm">
              <ShieldAlert className="w-4 h-4" />
              <span>Safe Audit Mode</span>
            </div>
            <p className="text-xs text-text-muted">
              Conservative scan skipping dependency trees when checking for user duplicates.
            </p>
          </div>
        </div>
      </div>

      {/* Action Footer */}
      <div className="pt-4 flex justify-end">
        <button
          type="button"
          onClick={handleStartScan}
          disabled={!selectedScanPath.trim()}
          className="flex items-center gap-2 px-6 py-2.5 rounded-input bg-accent text-accent-contrast font-semibold text-xs shadow hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
        >
          <Play className="w-4 h-4 fill-current" />
          <span>Start Read Only Scan</span>
        </button>
      </div>
    </div>
  );
};
