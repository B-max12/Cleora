import React, { useState, useEffect } from 'react';
import { formatBytes } from '../../lib/format/bytes';
import { AlertTriangle, Trash2, X, Clock } from 'lucide-react';

interface DangerZoneModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  itemCount: number;
  totalBytes: number;
  countdownSeconds?: number;
}

export const DangerZoneModal: React.FC<DangerZoneModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  itemCount,
  totalBytes,
  countdownSeconds = 3,
}) => {
  const [secondsRemaining, setSecondsRemaining] = useState(countdownSeconds);

  useEffect(() => {
    if (!isOpen) {
      setSecondsRemaining(countdownSeconds);
      return;
    }

    setSecondsRemaining(countdownSeconds);
    const interval = setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      clearInterval(interval);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, countdownSeconds, onClose]);

  if (!isOpen) return null;

  const isReady = secondsRemaining === 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs select-none">
      <div className="bg-surface border border-border rounded-modal shadow-2xl max-w-md w-full overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="p-6 border-b border-border flex items-start justify-between bg-surface-raised/40">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-input bg-danger/10 text-danger border border-danger/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-text">Confirm Storage Cleanup</h3>
              <p className="text-xs text-text-muted">Review destructive action safeguards</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-text-muted hover:text-text p-1 rounded-input hover:bg-surface-raised transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4 text-xs">
          <div className="p-4 rounded-card bg-surface-raised border border-border space-y-2">
            <div className="flex justify-between">
              <span className="text-text-muted">Items to move:</span>
              <span className="font-semibold text-text">{itemCount.toLocaleString()} items</span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-muted">Reclaimable space:</span>
              <span className="font-semibold text-accent font-mono">{formatBytes(totalBytes)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-muted">Destination:</span>
              <span className="font-semibold text-success">OS Trash (Recoverable)</span>
            </div>
          </div>

          <p className="text-text-muted leading-relaxed">
            HeadCleaner will move the selected items to your operating system trash. Items are not permanently deleted and can be restored from the Recovery Center or native file manager.
          </p>

          {!isReady && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[11px] text-text-muted">
                <span className="flex items-center gap-1 text-warning">
                  <Clock className="w-3.5 h-3.5 animate-spin" />
                  Safeguard verification lock
                </span>
                <span className="font-mono font-bold text-text">{secondsRemaining}s</span>
              </div>
              <div className="w-full h-1.5 bg-surface-raised rounded-full overflow-hidden">
                <div
                  className="h-full bg-warning transition-all duration-1000 ease-linear"
                  style={{ width: `${((countdownSeconds - secondsRemaining) / countdownSeconds) * 100}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="p-4 border-t border-border bg-surface-raised/40 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-input bg-surface border border-border hover:bg-surface-raised text-xs font-semibold text-text transition-colors cursor-pointer"
          >
            Cancel (Esc)
          </button>
          <button
            type="button"
            disabled={!isReady}
            onClick={onConfirm}
            className={`flex items-center gap-2 px-4 py-2 rounded-input text-xs font-semibold transition-all ${
              isReady
                ? 'bg-danger text-white shadow-sm hover:opacity-90 cursor-pointer'
                : 'bg-surface-raised border border-border text-text-muted cursor-not-allowed opacity-60'
            }`}
          >
            <Trash2 className="w-4 h-4" />
            <span>
              {isReady ? `Confirm & Move ${itemCount} Items` : `Unlocking in ${secondsRemaining}s...`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
