import React, { useState } from 'react';
import {
  formatSourceChannel,
  useUpdateStore,
} from '../../stores/updateStore';
import { useAppStore } from '../../stores/appStore';
import { apiOpenExternalUrl } from '../../lib/ipc/commands';
import { formatBytes } from '../../lib/format/bytes';
import {
  Download,
  ShieldCheck,
  X,
  ExternalLink,
  Sparkles,
  CheckCircle2,
  Loader2,
  PackageCheck,
} from 'lucide-react';

export const InstallUpdateModal: React.FC = () => {
  const {
    installConfirmOpen,
    closeInstallConfirm,
    verifiedArtifact,
    availableRelease,
    launchVerifiedInstall,
  } = useUpdateStore();
  const [launching, setLaunching] = useState(false);

  if (!installConfirmOpen || !verifiedArtifact) return null;

  const handleConfirm = async () => {
    setLaunching(true);
    try {
      await launchVerifiedInstall();
    } finally {
      setLaunching(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm select-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-update-title"
    >
      <div className="w-full max-w-md rounded-card glass-bar border border-border p-6 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-input bg-success/15 text-success border border-success/30 flex items-center justify-center shrink-0">
              <PackageCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 id="install-update-title" className="text-sm font-bold text-text">
                Install Cleora v{verifiedArtifact.version}?
              </h3>
              <p className="text-[11px] text-text-muted mt-0.5">
                Explicit installer handoff — never installed silently
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeInstallConfirm}
            aria-label="Close install confirmation"
            className="w-7 h-7 rounded-input glass-btn flex items-center justify-center text-text-muted hover:text-text cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 rounded-input glass-track space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-text-muted">Package</span>
            <span className="font-mono font-semibold text-text truncate max-w-[230px]">
              {verifiedArtifact.asset_name}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-text-muted">Size</span>
            <span className="font-semibold text-text">
              {formatBytes(verifiedArtifact.size_bytes)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-text-muted">SHA-256</span>
            <span className="font-mono text-[11px] text-text">
              {verifiedArtifact.sha256_hex.slice(0, 16)}…
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-text-muted">Integrity</span>
            <span className="inline-flex items-center gap-1 text-success font-semibold">
              <ShieldCheck className="w-3.5 h-3.5" />
              {verifiedArtifact.checksum_verified
                ? 'SHA-256 Checksum Verified'
                : 'Trusted HTTPS Verified'}
            </span>
          </div>
        </div>

        <p className="text-xs text-text-muted leading-relaxed">
          Cleora will hand off this verified package to your operating system installer. Your local
          history, custom locks, and preferences stay untouched on your PC.
        </p>

        {availableRelease?.release_notes && (
          <div className="p-3 rounded-input bg-surface-raised/60 border border-border/70 text-[11px] text-text-muted max-h-24 overflow-y-auto whitespace-pre-line">
            {availableRelease.release_notes}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={launching}
            onClick={closeInstallConfirm}
            className="px-3.5 py-2 rounded-input glass-btn text-xs font-semibold text-text cursor-pointer disabled:opacity-50"
          >
            Not Now
          </button>
          <button
            type="button"
            disabled={launching}
            onClick={handleConfirm}
            className="flex items-center gap-1.5 px-4 py-2 rounded-input glass-btn-primary text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {launching ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5" />
            )}
            <span>{launching ? 'Opening Installer...' : 'Launch Verified Installer'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const UpdateBanner: React.FC = () => {
  const {
    phase,
    availableRelease,
    verifiedArtifact,
    downloadProgress,
    shouldShowBanner,
    dismissCurrentNotice,
    downloadAvailableRelease,
    cancelDownload,
    openInstallConfirm,
  } = useUpdateStore();
  const { setActiveView } = useAppStore();

  const visible = shouldShowBanner();
  if (!visible) {
    return <InstallUpdateModal />;
  }

  const versionLabel = verifiedArtifact?.version ?? availableRelease?.latest_version ?? '';
  const hasDirectAsset = Boolean(
    availableRelease?.recommended_asset_url && availableRelease?.recommended_asset_name
  );
  const progressPct =
    downloadProgress?.percent !== undefined
      ? Math.max(0, Math.min(100, Math.round(downloadProgress.percent)))
      : null;

  return (
    <>
      <div className="px-5 py-2.5 border-b glass-bar flex flex-col gap-2 shrink-0 select-none">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-8 h-8 rounded-input flex items-center justify-center shrink-0 border ${
                phase === 'ready_to_install'
                  ? 'bg-success/15 text-success border-success/30'
                  : 'bg-accent/15 text-accent border-accent/30'
              }`}
            >
              {phase === 'downloading' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : phase === 'ready_to_install' ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-text">
                  {phase === 'downloading'
                    ? `Downloading Cleora v${versionLabel}...`
                    : phase === 'ready_to_install'
                      ? `Cleora v${versionLabel} Verified & Ready to Install`
                      : `Cleora v${versionLabel} Update Available`}
                </span>
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded glass-track text-text-muted">
                  {formatSourceChannel(availableRelease?.source_channel)}
                </span>
                {verifiedArtifact?.checksum_verified && (
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-success/15 text-success border border-success/25">
                    SHA-256 Verified
                  </span>
                )}
              </div>

              <p className="text-[11px] text-text-muted truncate max-w-xl">
                {phase === 'downloading' && downloadProgress
                  ? `${formatBytes(downloadProgress.downloaded_bytes)}${
                      downloadProgress.total_bytes
                        ? ` of ${formatBytes(downloadProgress.total_bytes)} (${progressPct ?? 0}%)`
                        : ''
                    } — streaming SHA-256 verification active`
                  : phase === 'ready_to_install' && verifiedArtifact
                    ? `${verifiedArtifact.asset_name} (${formatBytes(verifiedArtifact.size_bytes)}) — ready when you confirm.`
                    : availableRelease?.release_notes
                      ? availableRelease.release_notes.split('\n')[0]
                      : 'A verified newer release of Cleora is ready to download.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {phase === 'downloading' ? (
              <button
                type="button"
                onClick={cancelDownload}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-input glass-btn text-xs font-semibold text-danger cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
            ) : phase === 'ready_to_install' ? (
              <>
                <button
                  type="button"
                  onClick={openInstallConfirm}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-input glass-btn-primary text-xs font-semibold cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Install v{versionLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={dismissCurrentNotice}
                  className="px-2.5 py-1.5 rounded-input glass-btn text-xs font-medium text-text-muted hover:text-text cursor-pointer"
                >
                  Later
                </button>
              </>
            ) : (
              <>
                {hasDirectAsset ? (
                  <button
                    type="button"
                    onClick={downloadAvailableRelease}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-input glass-btn-primary text-xs font-semibold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </button>
                ) : (
                  availableRelease?.release_url && (
                    <button
                      type="button"
                      onClick={() => apiOpenExternalUrl(availableRelease.release_url).catch(() => {})}
                      className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-input glass-btn-primary text-xs font-semibold cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>View Release</span>
                    </button>
                  )
                )}
                <button
                  type="button"
                  onClick={() => setActiveView('community')}
                  className="px-2.5 py-1.5 rounded-input glass-btn text-xs font-medium text-text hover:text-accent cursor-pointer"
                >
                  Details
                </button>
                <button
                  type="button"
                  onClick={dismissCurrentNotice}
                  title="Hide notice for 24 hours"
                  className="px-2.5 py-1.5 rounded-input glass-btn text-xs font-medium text-text-muted hover:text-text cursor-pointer"
                >
                  Later
                </button>
              </>
            )}
          </div>
        </div>

        {phase === 'downloading' && (
          <div className="w-full h-1.5 rounded-full glass-track overflow-hidden">
            <div
              className={`h-full bg-accent transition-all duration-150 ${
                progressPct === null ? 'w-1/2 animate-pulse' : ''
              }`}
              style={progressPct !== null ? { width: `${progressPct}%` } : undefined}
            />
          </div>
        )}
      </div>

      <InstallUpdateModal />
    </>
  );
};
