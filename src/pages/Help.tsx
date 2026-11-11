import React from 'react';
import { ShieldCheck } from 'lucide-react';

export const HelpPage: React.FC = () => {
  return (
    <div className="p-6 md:p-8 max-w-4xl mx-auto space-y-8 select-none">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-text">Help and Storage Glossary</h1>
        <p className="text-sm text-text-muted mt-1">
          Reference guide on file semantics, risk classes, software uninstallation, and safety practices.
        </p>
      </div>

      {/* Prominent Backup Reminder */}
      <div className="p-5 rounded-card bg-surface border border-accent/30 flex items-start gap-3.5 shadow-sm">
        <ShieldCheck className="w-5 h-5 text-accent shrink-0 mt-0.5" />
        <div className="text-xs space-y-1">
          <strong className="text-sm font-semibold text-text">
            Cleora does not replace your regular backups.
          </strong>
          <p className="text-text-muted">
            Always maintain an external backup of your irreplaceable work and documents. Cleora is designed with defensive invariants and OS Trash integration, but human review remains essential before taking any irreversible action.
          </p>
        </div>
      </div>

      {/* Storage Concepts Dictionary */}
      <div className="space-y-4">
        <h2 className="text-sm font-bold text-text uppercase tracking-wider">
          Storage Concept Dictionary
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-5 rounded-card bg-surface border border-border space-y-2">
            <h3 className="text-xs font-bold text-text">Complete Software Uninstallation</h3>
            <p className="text-xs text-text-muted">
              Standard package uninstallers only remove the program binary and leave behind user configuration, cache, and sandbox folders in your Home directory. Use the Installed Apps tab to audit both the application package and its leftover user data folders.
            </p>
          </div>

          <div className="p-5 rounded-card bg-surface border border-border space-y-2">
            <h3 className="text-xs font-bold text-text">Exact Duplicate vs Similar Files</h3>
            <p className="text-xs text-text-muted">
              Files with the same name or modification time are <strong>not</strong> necessarily duplicates. Cleora calculates streaming BLAKE3 cryptographic hashes across the entire file body before verifying duplicate identity.
            </p>
          </div>

          <div className="p-5 rounded-card bg-surface border border-border space-y-2">
            <h3 className="text-xs font-bold text-text">OS Trash vs Immediate Free Space</h3>
            <p className="text-xs text-text-muted">
              Moving files to the Recycle Bin or Trash moves the directory entry to a trash container on the same storage volume. Drive capacity is physically recovered once the Trash is emptied.
            </p>
          </div>

          <div className="p-5 rounded-card bg-surface border border-border space-y-2">
            <h3 className="text-xs font-bold text-text">Symlink Drive Offload</h3>
            <p className="text-xs text-text-muted">
              When your root partition is filling up, heavy folders like Android SDK, Gradle, or Cargo can be moved to a larger secondary drive and replaced with a symbolic link so every tool continues working transparently.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
