import React from 'react';
import { useAppStore } from '../stores/appStore';
import { formatBytes } from '../lib/format/bytes';
import { apiCancelScan } from '../lib/ipc/commands';
import { Loader2, XCircle, FileText } from 'lucide-react';

export const ScanProgressPage: React.FC = () => {
  const { scanProgress, setScanProgress, setActiveView, isScanning } = useAppStore();

  const handleStop = async () => {
    await apiCancelScan();
    setScanProgress(null);
    setActiveView('overview');
  };

  if (!scanProgress && !isScanning) {
    return (
      <div className="p-12 text-center select-none space-y-4">
        <div className="w-12 h-12 rounded-full bg-surface-raised mx-auto flex items-center justify-center text-text-muted">
          <FileText className="w-6 h-6" />
        </div>
        <h2 className="text-base font-semibold text-text">No scan currently running</h2>
        <p className="text-xs text-text-muted">Select a drive or folder to start an analysis.</p>
        <button
          onClick={() => setActiveView('analyze')}
          className="px-4 py-2 rounded-input bg-accent text-accent-contrast font-medium text-xs shadow"
        >
          Go to Scan Setup
        </button>
      </div>
    );
  }

  const files = scanProgress?.files_seen || 0;
  const bytes = scanProgress?.bytes_indexed || 0;
  const stage = scanProgress?.stage || 'Scanning...';
  const currentPath = scanProgress?.current_path || 'Cataloging file hierarchy...';

  return (
    <div className="p-8 max-w-3xl mx-auto space-y-8 select-none">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-text">Analyzing Storage</h1>
        <p className="text-sm text-text-muted mt-1">
          Reading metadata and evaluating safety rules. File contents are never modified.
        </p>
      </div>

      {/* Progress Card */}
      <div className="p-8 rounded-card bg-surface border border-border space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Loader2 className="w-6 h-6 text-accent animate-spin" />
            <div>
              <span className="text-xs text-text-muted uppercase tracking-wider font-semibold">
                Current Stage
              </span>
              <h3 className="text-base font-bold text-text capitalize">{stage}</h3>
            </div>
          </div>
          <button
            onClick={handleStop}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-danger/10 border border-danger/30 text-danger text-xs font-medium hover:bg-danger/20 transition-colors"
          >
            <XCircle className="w-4 h-4" />
            <span>Cancel Scan</span>
          </button>
        </div>

        {/* Indeterminate animated progress bar */}
        <div className="w-full h-2 rounded-full bg-surface-raised overflow-hidden relative">
          <div className="absolute inset-0 bg-accent w-1/3 rounded-full animate-pulse" />
        </div>

        {/* Metrics Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-4 border-t border-border">
          <div>
            <span className="text-[11px] text-text-muted font-medium">Files Cataloged</span>
            <div className="text-lg font-bold text-text mt-0.5">{files.toLocaleString()}</div>
          </div>
          <div>
            <span className="text-[11px] text-text-muted font-medium">Bytes Indexed</span>
            <div className="text-lg font-bold text-text mt-0.5">{formatBytes(bytes)}</div>
          </div>
          <div>
            <span className="text-[11px] text-text-muted font-medium">Skipped Items</span>
            <div className="text-lg font-bold text-text mt-0.5">{scanProgress?.skipped_count || 0}</div>
          </div>
          <div>
            <span className="text-[11px] text-text-muted font-medium">Errors</span>
            <div className="text-lg font-bold text-text mt-0.5">{scanProgress?.error_count || 0}</div>
          </div>
        </div>

        {/* Current Folder Path */}
        <div className="p-3 rounded-input bg-surface-raised border border-border">
          <span className="text-[11px] text-text-muted font-medium block mb-1">Scanning Location</span>
          <div className="font-mono text-xs text-text truncate">{currentPath}</div>
        </div>
      </div>
    </div>
  );
};
