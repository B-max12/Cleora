import React, { useEffect, useRef, useState } from 'react';
import { HelpCircle } from 'lucide-react';

interface InfoTipProps {
  title?: string;
  text: string;
  align?: 'left' | 'right' | 'center';
}

/**
 * Compact inline "?" button that opens a plain-English explanation popover
 * right next to technical actions or safety concepts.
 */
export const InfoTip: React.FC<InfoTipProps> = ({
  title,
  text,
  align = 'center',
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const alignClass =
    align === 'left'
      ? 'left-0'
      : align === 'right'
      ? 'right-0'
      : 'left-1/2 -translate-x-1/2';

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        aria-label={title || 'More info'}
        aria-expanded={open}
        className="w-4 h-4 rounded-full text-text-muted hover:text-accent transition-colors inline-flex items-center justify-center cursor-pointer focus:outline-none"
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>

      {open && (
        <div
          role="tooltip"
          onClick={(e) => e.stopPropagation()}
          className={`absolute bottom-full mb-2 ${alignClass} z-50 w-64 p-3 rounded-card bg-surface border border-border shadow-lg text-left select-text`}
        >
          {title && (
            <div className="text-[11px] font-bold text-text mb-1">{title}</div>
          )}
          <p className="text-[11px] text-text-muted leading-relaxed">{text}</p>
        </div>
      )}
    </div>
  );
};
