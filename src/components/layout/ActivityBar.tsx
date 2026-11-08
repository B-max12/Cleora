import React from 'react';
import { useAppStore } from '../../stores/appStore';
import { formatBytes } from '../../lib/format/bytes';
import { Loader2, XCircle, ArrowRight } from 'lucide-react';
import { apiCancelScan } from '../../lib/ipc/commands';

export const ActivityBar: React.FC = () => {
  const { isScanning, scanProgress, setActiveView, setScanProgress } = useAppStore();

  if (!isScanning || !scanProgress) {
    return null;
  }

  const handleCancel = async () => {
    await apiCancelScan();
    setScanProgress(null);
  };

  return (
    <div className="h-10 px-5 bg-surface-raised border-t border-border flex items-center justify-between text-xs shrink-0 select-none">
      <div className="flex items-center gap-3">
        <Loader2 className="w-4 h-4 text-accent animate-spin" />
        <span className="font-medium text-text">
          Scanning: <span className="text-text-muted capitalize">{scanProgress.stage}</span>
        </span>
        <span className="text-text-muted">|</span>
        <span className="text-text-muted">
          Files: <strong className="text-text">{scanProgress.files_seen.toLocaleString()}</strong>
        </span>
        <span className="text-text-muted">|</span>
        <span className="text-text-muted">
          Indexed: <strong className="text-text">{formatBytes(scanProgress.bytes_indexed)}</strong>
        </span>
        {scanProgress.current_path && (
          <span className="text-text-muted truncate max-w-sm font-mono text-[11px]">
            {scanProgress.current_path}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={() => setActiveView('scan_progress')}
          className="flex items-center gap-1 text-accent hover:underline font-medium px-2 py-1"
        >
          <span>View Details</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={handleCancel}
          className="flex items-center gap-1 text-danger hover:bg-danger/10 px-2 py-1 rounded-input font-medium"
        >
          <XCircle className="w-3.5 h-3.5" />
          <span>Stop</span>
        </button>
      </div>
    </div>
  );
};

