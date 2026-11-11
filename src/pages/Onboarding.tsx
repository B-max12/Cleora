import React from 'react';
import { useAppStore } from '../stores/appStore';
import { HardDrive, ShieldCheck, ArrowRight, Sparkles, RotateCcw } from 'lucide-react';

export const OnboardingPage: React.FC = () => {
  const { setActiveView } = useAppStore();

  return (
    <div className="min-h-screen bg-bg flex flex-col items-center justify-center p-8 select-none">
      <div className="max-w-xl w-full bg-surface border border-border rounded-dialog p-8 space-y-8 shadow-sm">
        {/* Brand */}
        <div className="text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-accent/15 border border-accent/30 text-accent flex items-center justify-center mx-auto">
            <HardDrive className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-text">Cleora</h1>
          <p className="text-sm text-text-muted">
            See what fills your disk and clean it up safely.
          </p>
        </div>

        {/* 3 Pillars */}
        <div className="space-y-3">
          <div className="p-3.5 rounded-card bg-surface-raised border border-border flex items-start gap-3">
            <Sparkles className="w-5 h-5 text-accent shrink-0 mt-0.5" />
            <div className="text-xs">
              <strong className="text-text font-semibold">1. See where space goes</strong>
              <p className="text-text-muted">
                Audit volume partitions, installed desktop applications, large archives, and developer build caches.
              </p>
            </div>
          </div>

          <div className="p-3.5 rounded-card bg-surface-raised border border-border flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-success shrink-0 mt-0.5" />
            <div className="text-xs">
              <strong className="text-text font-semibold">2. Review before anything changes</strong>
              <p className="text-text-muted">
                Every suggestion carries verifiable cryptographic proof and plain English explanations.
              </p>
            </div>
          </div>

          <div className="p-3.5 rounded-card bg-surface-raised border border-border flex items-start gap-3">
            <RotateCcw className="w-5 h-5 text-accent shrink-0 mt-0.5" />
            <div className="text-xs">
              <strong className="text-text font-semibold">3. Recover when supported</strong>
              <p className="text-text-muted">
                Cleanup delegates safely to native OS Trash with conflict safe restore guarantees.
              </p>
            </div>
          </div>
        </div>

        {/* Privacy Note */}
        <div className="text-[11px] text-text-muted text-center">
          100% Offline First. No accounts, no cloud sync, zero telemetry.
        </div>

        {/* Action Choices */}
        <div className="space-y-2 pt-2">
          <button
            onClick={() => setActiveView('overview')}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-input bg-accent text-accent-contrast font-semibold text-xs shadow hover:opacity-95 transition-opacity cursor-pointer"
          >
            <span>Get Started</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
