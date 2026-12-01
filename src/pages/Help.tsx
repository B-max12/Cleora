import React from 'react';
import { useAppStore } from '../stores/appStore';
import { SafetyBadge } from '../components/common/SafetyBadge';
import {
  ShieldCheck,
  Sparkles,
  FolderTree,
  RotateCcw,
  Compass,
  PlayCircle,
} from 'lucide-react';

export const HelpPage: React.FC = () => {
  const { reopenOnboarding, setActiveView } = useAppStore();

  return (
    <div className="p-6 md:p-8 max-w-4xl mx-auto space-y-8 select-none">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text">
            Quick Start Guide
          </h1>
          <p className="text-sm text-text-muted mt-1">
            Everything you need to know in plain English — no technical background needed.
          </p>
        </div>
        <button
          type="button"
          onClick={reopenOnboarding}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-input bg-accent text-accent-contrast text-xs font-semibold shadow-sm hover:opacity-90 transition-opacity cursor-pointer"
        >
          <PlayCircle className="w-4 h-4" />
          <span>Replay Welcome Guide</span>
        </button>
      </div>

      {/* 3-Step Quick Start */}
      <div className="space-y-3">
        <h2 className="text-sm font-bold text-text uppercase tracking-wider">
          How to free up space in 3 easy steps
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => setActiveView('overview')}
            className="text-left p-5 rounded-card bg-surface border border-border hover:border-accent/40 transition-colors space-y-2 cursor-pointer"
          >
            <div className="w-8 h-8 rounded-input bg-accent/15 text-accent flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <h3 className="text-xs font-bold text-text">1. Start on Home</h3>
            <p className="text-xs text-text-muted leading-relaxed">
              Click <strong>Quick Safe Clean</strong> to clear temporary junk and caches right away without touching personal files.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('explorer')}
            className="text-left p-5 rounded-card bg-surface border border-border hover:border-accent/40 transition-colors space-y-2 cursor-pointer"
          >
            <div className="w-8 h-8 rounded-input bg-accent/15 text-accent flex items-center justify-center">
              <FolderTree className="w-4 h-4" />
            </div>
            <h3 className="text-xs font-bold text-text">2. Check Big Files</h3>
            <p className="text-xs text-text-muted leading-relaxed">
              Open <strong>Storage Map</strong> or <strong>Duplicates</strong> to spot large files or exact copies you no longer need.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('recovery')}
            className="text-left p-5 rounded-card bg-surface border border-border hover:border-accent/40 transition-colors space-y-2 cursor-pointer"
          >
            <div className="w-8 h-8 rounded-input bg-success/15 text-success flex items-center justify-center">
              <RotateCcw className="w-4 h-4" />
            </div>
            <h3 className="text-xs font-bold text-text">3. Undo Anytime</h3>
            <p className="text-xs text-text-muted leading-relaxed">
              Files go to your computer&apos;s Trash first. Visit <strong>Undo &amp; History</strong> to bring back anything you changed your mind on.
            </p>
          </button>
        </div>
      </div>

      {/* Color Safety Legend */}
      <div className="p-5 rounded-card bg-surface border border-border space-y-3">
        <h2 className="text-sm font-bold text-text">What the safety badges mean</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="space-y-1.5">
            <SafetyBadge level="safe" />
            <p className="text-text-muted leading-relaxed">
              Temporary caches and app junk that rebuild automatically if needed. Always safe.
            </p>
          </div>
          <div className="space-y-1.5">
            <SafetyBadge level="review" />
            <p className="text-text-muted leading-relaxed">
              Personal downloads, big videos, or duplicate files. Check them first so you only remove what you don&apos;t need.
            </p>
          </div>
          <div className="space-y-1.5">
            <SafetyBadge level="protected" />
            <p className="text-text-muted leading-relaxed">
              Operating system files, passwords, keys, and code repositories. Cleora locks these so they can never be touched.
            </p>
          </div>
        </div>
      </div>

      {/* Plain-English FAQ */}
      <div className="space-y-4">
        <h2 className="text-sm font-bold text-text uppercase tracking-wider">
          Common Questions
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-5 rounded-card bg-surface border border-border space-y-2">
            <h3 className="text-xs font-bold text-text">
              Why didn&apos;t my free space jump right after deleting?
            </h3>
            <p className="text-xs text-text-muted leading-relaxed">
              For your safety, Cleora moves files to your computer&apos;s <strong>Trash / Recycle Bin</strong> instead of permanently erasing them. Your drive space updates once you empty your Trash.
            </p>
          </div>

          <div className="p-5 rounded-card bg-surface border border-border space-y-2">
            <h3 className="text-xs font-bold text-text flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5 text-accent" />
              <span>What does &ldquo;Move to Another Drive&rdquo; do?</span>
            </h3>
            <p className="text-xs text-text-muted leading-relaxed">
              If your main drive is full, Cleora moves a heavy folder to a larger second drive and leaves an invisible shortcut behind — so all your apps keep working normally without noticing.
            </p>
          </div>

          <div className="p-5 rounded-card bg-surface border border-border space-y-2">
            <h3 className="text-xs font-bold text-text">
              How does Cleora know two files are exact duplicates?
            </h3>
            <p className="text-xs text-text-muted leading-relaxed">
              It doesn&apos;t guess by file name. Cleora compares the exact contents of each file byte-for-byte so you only see <strong>100% identical copies</strong>.
            </p>
          </div>

          <div className="p-5 rounded-card bg-surface border border-border space-y-2">
            <h3 className="text-xs font-bold text-text">
              What&apos;s the difference between Simple and Pro Tools?
            </h3>
            <p className="text-xs text-text-muted leading-relaxed">
              <strong>Simple Mode</strong> hides technical developer tools so the sidebar stays clean. Switch to <strong>Pro Tools</strong> anytime in the sidebar to access Developer Caches, Drive Advisor, System Health, and Reports.
            </p>
          </div>
        </div>
      </div>

      {/* Backup Reminder */}
      <div className="p-5 rounded-card bg-surface border border-accent/30 flex items-start gap-3.5 shadow-sm">
        <ShieldCheck className="w-5 h-5 text-accent shrink-0 mt-0.5" />
        <div className="text-xs space-y-1">
          <strong className="text-sm font-semibold text-text">
            Quick reminder about backups
          </strong>
          <p className="text-text-muted leading-relaxed">
            Cleora sends deleted files to Trash and protects important folders, but it&apos;s still smart to keep backups of irreplaceable photos and documents on an external drive or cloud storage.
          </p>
        </div>
      </div>
    </div>
  );
};
