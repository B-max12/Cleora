import React, { useState } from 'react';
import { useAppStore, type UiMode } from '../stores/appStore';
import {
  HardDrive,
  ShieldCheck,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Code2,
  AlertTriangle,
  Lock,
  Check,
  RotateCcw,
} from 'lucide-react';

export const OnboardingPage: React.FC = () => {
  const { uiMode, completeOnboarding } = useAppStore();
  const [step, setStep] = useState<1 | 2>(1);
  const [chosenMode, setChosenMode] = useState<UiMode>(uiMode);

  return (
    <div className="min-h-screen bg-bg flex flex-col items-center justify-center p-6 select-none">
      <div className="max-w-xl w-full bg-surface border border-border rounded-dialog p-8 space-y-6 shadow-sm">
        {/* Top bar: progress + skip */}
        <div className="flex items-center justify-between text-xs text-text-muted">
          <div className="flex items-center gap-2">
            <span
              className={`h-1.5 w-8 rounded-full transition-colors ${
                step >= 1 ? 'bg-accent' : 'bg-surface-raised'
              }`}
            />
            <span
              className={`h-1.5 w-8 rounded-full transition-colors ${
                step >= 2 ? 'bg-accent' : 'bg-surface-raised'
              }`}
            />
            <span className="ml-1 text-[11px]">Step {step} of 2</span>
          </div>
          <button
            type="button"
            onClick={() => completeOnboarding(chosenMode)}
            className="text-xs text-text-muted hover:text-text transition-colors cursor-pointer"
          >
            Skip
          </button>
        </div>

        {step === 1 ? (
          <>
            {/* Step 1: Welcome + Mode Selection */}
            <div className="text-center space-y-2.5">
              <div className="w-12 h-12 rounded-2xl bg-accent/15 border border-accent/30 text-accent flex items-center justify-center mx-auto">
                <HardDrive className="w-6 h-6" />
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-text">
                Welcome to Cleora
              </h1>
              <p className="text-sm text-text-muted">
                Let&apos;s set up Cleora for how you use your computer. You can switch modes anytime.
              </p>
            </div>

            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setChosenMode('simple')}
                className={`w-full text-left p-4 rounded-card border transition-all cursor-pointer flex items-start gap-3.5 ${
                  chosenMode === 'simple'
                    ? 'bg-accent/10 border-accent shadow-sm'
                    : 'bg-surface-raised border-border hover:border-accent/40'
                }`}
              >
                <div className="w-9 h-9 rounded-input bg-accent/15 text-accent flex items-center justify-center shrink-0 mt-0.5">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-text">
                      Everyday Mode
                    </span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-success/15 text-success border border-success/30">
                      Recommended
                    </span>
                  </div>
                  <p className="text-xs text-text-muted mt-1 leading-relaxed">
                    Clean and simple. Shows one-click safe cleanup, big files, duplicates, installed apps, and undo history — without extra clutter.
                  </p>
                </div>
                {chosenMode === 'simple' && (
                  <Check className="w-4 h-4 text-accent shrink-0 mt-1" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setChosenMode('pro')}
                className={`w-full text-left p-4 rounded-card border transition-all cursor-pointer flex items-start gap-3.5 ${
                  chosenMode === 'pro'
                    ? 'bg-accent/10 border-accent shadow-sm'
                    : 'bg-surface-raised border-border hover:border-accent/40'
                }`}
              >
                <div className="w-9 h-9 rounded-input bg-surface border border-border text-accent flex items-center justify-center shrink-0 mt-0.5">
                  <Code2 className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-text">
                      Developer &amp; Power User Mode
                    </span>
                  </div>
                  <p className="text-xs text-text-muted mt-1 leading-relaxed">
                    Unlocks everything: Developer caches (Docker, Gradle, Rust, npm, Flutter), Drive Advisor, System Health, Privacy Center, and Reports.
                  </p>
                </div>
                {chosenMode === 'pro' && (
                  <Check className="w-4 h-4 text-accent shrink-0 mt-1" />
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setStep(2)}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-input bg-accent text-accent-contrast font-semibold text-xs shadow hover:opacity-95 transition-opacity cursor-pointer"
            >
              <span>Continue</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </>
        ) : (
          <>
            {/* Step 2: How Cleora keeps your files safe */}
            <div className="text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-success/15 border border-success/30 text-success flex items-center justify-center mx-auto">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <h1 className="text-xl font-bold tracking-tight text-text">
                You&apos;re always in control
              </h1>
              <p className="text-xs text-text-muted">
                Cleora uses simple color badges so you always know what&apos;s safe before clicking anything.
              </p>
            </div>

            <div className="space-y-2.5">
              <div className="p-3.5 rounded-card bg-surface-raised border border-border flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-success shrink-0 mt-0.5" />
                <div className="text-xs">
                  <strong className="text-text font-semibold">
                    Safe to Clean (Green)
                  </strong>
                  <p className="text-text-muted mt-0.5">
                    Temporary caches and junk files that apps rebuild automatically. Zero risk to your personal files.
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-card bg-surface-raised border border-border flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-warning shrink-0 mt-0.5" />
                <div className="text-xs">
                  <strong className="text-text font-semibold">
                    Review First (Yellow)
                  </strong>
                  <p className="text-text-muted mt-0.5">
                    Large downloads, duplicates, or older files. Cleora asks you to review them first — nothing is removed without your OK.
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-card bg-surface-raised border border-border flex items-start gap-3">
                <Lock className="w-5 h-5 text-text-muted shrink-0 mt-0.5" />
                <div className="text-xs">
                  <strong className="text-text font-semibold">
                    Protected (Locked)
                  </strong>
                  <p className="text-text-muted mt-0.5">
                    System files, passwords, SSH keys, and Git repos are locked so they can never be deleted by mistake.
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-card bg-accent/5 border border-accent/20 flex items-center gap-2.5 text-[11px] text-text-muted">
                <RotateCcw className="w-4 h-4 text-accent shrink-0" />
                <span>
                  Deleted files go to your computer&apos;s <strong className="text-text">Trash</strong> first, and everything runs <strong className="text-text">100% offline</strong>.
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="flex items-center justify-center gap-1.5 px-4 py-3 rounded-input bg-surface-raised border border-border hover:bg-border text-xs font-semibold text-text transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
              <button
                type="button"
                onClick={() => completeOnboarding(chosenMode)}
                className="flex-1 flex items-center justify-center gap-2 py-3 rounded-input bg-accent text-accent-contrast font-semibold text-xs shadow hover:opacity-95 transition-opacity cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Start Checking My Storage</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
