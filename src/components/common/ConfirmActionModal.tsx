import React, { useEffect } from 'react';
import { FolderSymlink, X, ShieldCheck } from 'lucide-react';

interface ConfirmActionModalProps {
  isOpen: boolean;
  title: string;
  description: string;
  details?: string[];
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: () => void;
}

export const ConfirmActionModal: React.FC<ConfirmActionModalProps> = ({
  isOpen,
  title,
  description,
  details = [],
  confirmLabel = 'Confirm & Proceed',
  onClose,
  onConfirm,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs select-none">
      <div className="bg-surface border border-border rounded-modal shadow-2xl max-w-md w-full overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="p-5 border-b border-border flex items-start justify-between bg-surface-raised/40">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-input bg-accent/15 text-accent border border-accent/30 flex items-center justify-center shrink-0">
              <FolderSymlink className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-text">{title}</h3>
              <p className="text-[11px] text-text-muted">Verified safe storage operation</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-text-muted hover:text-text p-1 rounded-input hover:bg-surface-raised transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <p className="text-text leading-relaxed">{description}</p>

          {details.length > 0 && (
            <div className="p-3.5 rounded-card bg-surface-raised border border-border space-y-1.5 font-mono text-[11px] text-text-muted">
              {details.map((line, i) => (
                <div key={i} className="truncate">
                  {line}
                </div>
              ))}
            </div>
          )}

          <div className="flex items-start gap-2 text-[11px] text-text-muted bg-success/5 border border-success/20 p-3 rounded-input">
            <ShieldCheck className="w-4 h-4 text-success shrink-0 mt-0.5" />
            <span>
              Cleora verifies every copied file and byte count before switching links, and keeps the original copy recoverable in OS Trash.
            </span>
          </div>
        </div>

        <div className="p-4 border-t border-border bg-surface-raised/40 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-input bg-surface border border-border hover:bg-surface-raised text-xs font-semibold text-text transition-colors cursor-pointer"
          >
            Cancel (Esc)
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex items-center gap-1.5 px-4 py-2 rounded-input bg-accent text-accent-contrast text-xs font-semibold shadow-sm hover:opacity-90 transition-opacity cursor-pointer"
          >
            <FolderSymlink className="w-3.5 h-3.5" />
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

