import React, { useEffect } from 'react';
import type { FileQuickPreview } from '../../lib/ipc/types';
import { formatBytes } from '../../lib/format/bytes';
import { apiRevealPath } from '../../lib/ipc/commands';
import { X, ExternalLink, Lock, FileText, Image as ImageIcon, File, Folder } from 'lucide-react';

interface QuickPreviewModalProps {
  preview: FileQuickPreview | null;
  loading?: boolean;
  onClose: () => void;
  onLockPath?: (path: string) => void;
}

export const QuickPreviewModal: React.FC<QuickPreviewModalProps> = ({
  preview,
  loading,
  onClose,
  onLockPath,
}) => {
  useEffect(() => {
    if (!preview && !loading) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [preview, loading, onClose]);

  if (!preview && !loading) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="max-w-2xl w-full bg-surface border border-border rounded-dialog shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-border flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            {preview?.kind === 'image' ? (
              <ImageIcon className="w-4 h-4 text-accent shrink-0" />
            ) : preview?.kind === 'text' ? (
              <FileText className="w-4 h-4 text-accent shrink-0" />
            ) : preview?.kind === 'directory' ? (
              <Folder className="w-4 h-4 text-accent shrink-0" />
            ) : (
              <File className="w-4 h-4 text-text-muted shrink-0" />
            )}
            <span className="text-sm font-bold text-text truncate">
              {loading ? 'Loading Quick Preview...' : preview?.name}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick preview"
            className="p-1 rounded text-text-muted hover:text-text hover:bg-surface-raised cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
          {preview && (
            <>
              <div className="text-[11px] font-mono text-text-muted break-all">
                {preview.path}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-text-muted">
                <span>
                  Size: <strong className="text-text">{formatBytes(preview.size_bytes)}</strong>
                </span>
                {preview.image_width && preview.image_height && (
                  <span>
                    Dimensions:{' '}
                    <strong className="text-text">
                      {preview.image_width} × {preview.image_height}
                    </strong>
                  </span>
                )}
                {preview.modified_at && (
                  <span>
                    Modified:{' '}
                    <strong className="text-text">
                      {new Date(preview.modified_at).toLocaleDateString()}
                    </strong>
                  </span>
                )}
              </div>

              {preview.image_data_url && (
                <div className="p-3 rounded-card bg-surface-raised border border-border flex justify-center">
                  <img
                    src={preview.image_data_url}
                    alt={preview.name}
                    className="max-h-[380px] object-contain rounded"
                  />
                </div>
              )}

              {preview.text_excerpt !== undefined && preview.text_excerpt !== null && (
                <pre className="p-3 rounded-card bg-bg border border-border text-[11px] font-mono text-text-muted overflow-x-auto max-h-[340px] whitespace-pre-wrap">
                  {preview.text_excerpt}
                </pre>
              )}

              {preview.kind === 'binary' && (
                <div className="p-4 rounded-card bg-surface-raised border border-border text-xs text-text-muted">
                  Binary file preview is disabled for safety. Use Reveal in File Manager to inspect with its native app.
                </div>
              )}
            </>
          )}
        </div>

        {preview && (
          <div className="px-5 py-3 border-t border-border bg-surface-raised/40 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-text-muted">
              Press <kbd className="px-1.5 py-0.5 rounded bg-surface border border-border">Space</kbd> or{' '}
              <kbd className="px-1.5 py-0.5 rounded bg-surface border border-border">Esc</kbd> to close
            </span>
            <div className="flex items-center gap-2">
              {onLockPath && (
                <button
                  type="button"
                  onClick={() => onLockPath(preview.path)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-surface border border-border hover:bg-border text-xs font-medium text-text cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5 text-accent" />
                  <span>Never Touch (Lock)</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => apiRevealPath(preview.path)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-accent text-accent-contrast text-xs font-semibold cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open in File Manager</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
