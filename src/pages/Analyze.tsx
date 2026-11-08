import React, { useState } from 'react';
import { useAppStore } from '../stores/appStore';
import { apiStartScan, apiPickDirectory } from '../lib/ipc/commands';
import { Folder, FolderSearch, Play, ShieldAlert, Cpu, Sparkles } from 'lucide-react';

export const AnalyzePage: React.FC = () => {
  const {
    selectedScanPath,
    setSelectedScanPath,
    setActiveView,
    setScanResult,
    setScanProgress,
  } = useAppStore();

  const [scanMode, setScanMode] = useState<'quick' | 'deep' | 'custom'>('quick');
  const [error, setError] = useState<string | null>(null);

  const handleStartScan = async () => {
    setError(null);
    try {
      setActiveView('scan_progress');
      setScanProgress({
        scan_id: 'pending',
        stage: 'discovering',
        files_seen: 0,
        bytes_indexed: 0,
        skipped_count: 0,
        error_count: 0,
      });

      const result = await apiStartScan(selectedScanPath, scanMode);
      setScanResult(result);
      setActiveView('explorer');
    } catch (err: any) {
      setError(err?.toString() || 'Scan failed to start');
      setActiveView('analyze');
    }
  };

  return (
    <div className="p-8 max-w-4xl mx-auto space-y-8 select-none">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-text">Configure Storage Scan</h1>
        <p className="text-sm text-text-muted mt-1">
          Select target location and scan depth. All scans are read-only and never modify files.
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
          Target Scope
        </label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Folder className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
            <input
              type="text"
              value={selectedScanPath}
              onChange={(e) => setSelectedScanPath(e.target.value)}
              className="w-full bg-surface-raised border border-border rounded-input pl-9 pr-3 py-2 text-xs text-text font-mono focus:outline-none focus:ring-1 focus:ring-accent"
              placeholder="/home/username or C:\Users\..."
            />
          </div>
          <button
            type="button"
            onClick={async () => {
              const picked = await apiPickDirectory();
              if (picked) setSelectedScanPath(picked);
            }}
            className="px-4 py-2 bg-surface-raised hover:bg-border text-text font-medium text-xs rounded-input border border-border flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <FolderSearch className="w-3.5 h-3.5 text-accent" />
            Browse...
          </button>
        </div>
        <p className="text-[11px] text-text-muted">
          Protected system directories (`/etc`, `C:\Windows`) and `.git` trees are protected by default.
        </p>
      </div>

      {/* Scan Mode Selection */}
      <div className="space-y-3">
        <label className="text-xs font-semibold text-text uppercase tracking-wider block">
          Scan Mode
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
              <span>Quick Scan</span>
            </div>
            <p className="text-xs text-text-muted">
              Metadata & known developer project cache detection. Fast, no full content hashing.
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
              <span>Deep Scan</span>
            </div>
            <p className="text-xs text-text-muted">
              Cryptographic BLAKE3 hashing of identical-size files to detect exact content duplicates.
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
              <span>Custom Rules</span>
            </div>
            <p className="text-xs text-text-muted">
              Filter by file sizes, extensions, and custom exclusion lists.
            </p>
          </div>
        </div>
      </div>

      {/* Action Footer */}
      <div className="pt-4 flex justify-end">
        <button
          onClick={handleStartScan}
          disabled={!selectedScanPath.trim()}
          className="flex items-center gap-2 px-6 py-2.5 rounded-input bg-accent text-accent-contrast font-medium text-xs shadow hover:opacity-90 transition-opacity disabled:opacity-50"
        >
          <Play className="w-4 h-4 fill-current" />
          <span>Start Read-Only Scan</span>
        </button>
      </div>
    </div>
  );
};

