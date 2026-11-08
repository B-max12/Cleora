import React from 'react';
import { ShieldCheck } from 'lucide-react';

export const HelpPage: React.FC = () => {
  return (
    <div className="p-8 max-w-4xl mx-auto space-y-8 select-none">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-text">Help & Storage Glossary</h1>
        <p className="text-sm text-text-muted mt-1">
          Reference guide on file semantics, risk classes, and safety practices.
        </p>
      </div>

      {/* Prominent Backup Reminder */}
      <div className="p-5 rounded-card bg-surface border border-accent/30 flex items-start gap-3.5 shadow-sm">
        <ShieldCheck className="w-5 h-5 text-accent shrink-0 mt-0.5" />
        <div className="text-xs space-y-1">
          <strong className="text-sm font-semibold text-text">
            HeadCleaner does not replace your regular backups.
          </strong>
          <p className="text-text-muted">
            Always maintain an off-site or external backup of your irreplaceable work and documents. HeadCleaner is designed with defensive invariants and OS Trash integration, but human review remains essential before taking any irreversible action.
          </p>
        </div>
      </div>

      {/* Storage Concepts Dictionary */}
      <div className="space-y-4">
        <h2 className="text-sm font-bold text-text uppercase tracking-wider">Storage Concept Dictionary</h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-5 rounded-card bg-surface border border-border space-y-2">
            <h3 className="text-xs font-bold text-text">Logical Size vs Allocated Size</h3>
            <p className="text-xs text-text-muted">
              <strong>Logical size</strong> is the raw number of bytes inside a file. <strong>Allocated size</strong> is the actual disk cluster blocks reserved by the filesystem. On SSDs and modern filesystems (Btrfs, APFS, ReFS), sparse files or deduplication can cause these two numbers to differ significantly.
            </p>
          </div>

          <div className="p-5 rounded-card bg-surface border border-border space-y-2">
            <h3 className="text-xs font-bold text-text">Exact Duplicate vs Similar Files</h3>
            <p className="text-xs text-text-muted">
              Files with the same name or modification time are <strong>not</strong> necessarily duplicates. HeadCleaner calculates streaming BLAKE3 cryptographic hashes across the entire file body before verifying duplicate identity.
            </p>
          </div>

          <div className="p-5 rounded-card bg-surface border border-border space-y-2">
            <h3 className="text-xs font-bold text-text">OS Trash vs Immediate Free Space</h3>
            <p className="text-xs text-text-muted">
              Moving files to the Recycle Bin or Trash moves the directory entry to a trash container on the same storage volume. Drive capacity is not physically recovered until the Trash is emptied.
            </p>
          </div>

          <div className="p-5 rounded-card bg-surface border border-border space-y-2">
            <h3 className="text-xs font-bold text-text">Modified Time vs Last Used</h3>
            <p className="text-xs text-text-muted">
              A file modified a year ago may still be actively read every day. HeadCleaner never treats an old modification date as proof that a document or application is abandoned.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
