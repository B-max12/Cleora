import React, { useState } from 'react';
import { useAppStore } from '../stores/appStore';
import {
  CURRENT_APP_VERSION,
  formatSourceChannel,
  formatUpdateTimestamp,
  useUpdateStore,
} from '../stores/updateStore';
import { apiOpenExternalUrl, apiRevealPath } from '../lib/ipc/commands';
import { formatBytes } from '../lib/format/bytes';
import { CleoraLogo } from '../components/common/CleoraLogo';
import {
  HeartHandshake,
  Share2,
  Star,
  Mail,
  Globe,
  Code2,
  Bug,
  ShieldCheck,
  FileText,
  PlayCircle,
  Download,
  RefreshCw,
  CheckCircle2,
  Loader2,
  X,
  Copy,
  Check,
  ExternalLink,
  FolderOpen,
  Lock,
  Sparkles,
  AlertCircle,
} from 'lucide-react';

export const COMMUNITY_DESTINATIONS = {
  supportEmail: 'awabbhammad8@gmail.com',
  websiteUrl: 'https://aurlabs.online/',
  productUrl: 'https://aurlabs.online/cleora',
  githubRepoUrl: 'https://github.com/B-max12/Cleora',
  githubIssuesUrl: 'https://github.com/B-max12/Cleora/issues',
  githubReleasesUrl: 'https://github.com/B-max12/Cleora/releases',
} as const;

const SHARE_MESSAGE =
  'I use Cleora by Aur Labs to free up disk space safely with lossless compression, visual storage maps, and zero telemetry.\n\n' +
  `Website: ${COMMUNITY_DESTINATIONS.productUrl}\n` +
  `Source & Releases: ${COMMUNITY_DESTINATIONS.githubRepoUrl}`;

const STAR_LABELS: Record<number, string> = {
  1: 'Needs work — tell us what broke or felt confusing',
  2: 'Below expectations — share what we should improve',
  3: 'Solid start — what would make Cleora a daily favorite?',
  4: 'Great experience — any final polish you want to see?',
  5: 'Love it! Thank you for supporting Aur Labs',
};

const OPEN_SOURCE_LICENSES = [
  { name: 'Cleora (Aur Labs)', license: 'MIT OR Apache-2.0', role: 'Core storage engine & UI' },
  { name: 'Tauri v2', license: 'MIT / Apache-2.0', role: 'Cross-platform desktop runtime' },
  { name: 'React & React DOM', license: 'MIT', role: 'Declarative user interface' },
  { name: 'Zustand', license: 'MIT', role: 'Lightweight client state stores' },
  { name: 'Tailwind CSS', license: 'MIT', role: 'Design tokens & glassmorphism styles' },
  { name: 'Lucide Icons', license: 'ISC', role: 'Crisp vector iconography' },
  { name: 'SQLite / rusqlite', license: 'Public Domain / MIT', role: 'Local history & lock database' },
  { name: 'BLAKE3 & Zstandard', license: 'CC0 / Apache-2.0 / BSD-3', role: 'Lossless verified compression' },
  { name: 'jwalk / WalkDir', license: 'MIT / Unlicense', role: 'Parallel filesystem indexing' },
];

type ActiveModal = 'none' | 'share' | 'rate' | 'privacy' | 'licenses';

export const CommunityPage: React.FC = () => {
  const { reopenOnboarding } = useAppStore();
  const {
    autoCheckEnabled,
    setAutoCheckEnabled,
    lastAttemptAtUtc,
    lastSuccessfulCheckAtUtc,
    availableRelease,
    verifiedArtifact,
    phase,
    downloadProgress,
    statusMessage,
    errorMessage,
    isSupportedBuild,
    checkManually,
    downloadAvailableRelease,
    cancelDownload,
    openInstallConfirm,
    dismissCurrentNotice,
  } = useUpdateStore();

  const [activeModal, setActiveModal] = useState<ActiveModal>('none');
  const [selectedStars, setSelectedStars] = useState<number>(5);
  const [hoverStars, setHoverStars] = useState<number>(0);
  const [ratingNote, setRatingNote] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [fallbackCopyTarget, setFallbackCopyTarget] = useState<{
    label: string;
    value: string;
  } | null>(null);

  const copyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  const openDestination = async (url: string, fallbackLabel: string, fallbackValue = url) => {
    setFallbackCopyTarget(null);
    try {
      await apiOpenExternalUrl(url);
    } catch {
      setFallbackCopyTarget({ label: fallbackLabel, value: fallbackValue });
    }
  };

  const buildRatingMailto = () => {
    const subject = encodeURIComponent(`Cleora Feedback (${selectedStars}/5 stars)`);
    const bodyLines = [
      `Rating: ${selectedStars}/5 stars`,
      `Version: Cleora v${CURRENT_APP_VERSION}`,
      '',
      ratingNote.trim()
        ? `Feedback:\n${ratingNote.trim()}`
        : 'What I like / what could be improved:\n',
    ];
    const body = encodeURIComponent(bodyLines.join('\n'));
    return `mailto:${COMMUNITY_DESTINATIONS.supportEmail}?subject=${subject}&body=${body}`;
  };

  const progressPct =
    downloadProgress?.percent !== undefined
      ? Math.max(0, Math.min(100, Math.round(downloadProgress.percent)))
      : null;

  const hasDirectAsset = Boolean(
    availableRelease?.recommended_asset_url && availableRelease?.recommended_asset_name
  );

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto space-y-6 select-none">
      {/* Hero Banner */}
      <div className="p-6 rounded-card bg-surface border border-border flex flex-wrap items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          <CleoraLogo size={54} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-text">
                Cleora Community &amp; Updates
              </h1>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-md glass-btn text-accent">
                v{CURRENT_APP_VERSION}
              </span>
            </div>
            <p className="text-xs text-text-muted mt-1 max-w-2xl">
              Built by <strong>Aur Labs</strong> — share feedback, verify official releases, review
              our privacy commitment, and help shape Cleora without giving up your privacy.
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-3">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-input bg-success/15 text-success border border-success/25">
                <ShieldCheck className="w-3.5 h-3.5" />
                Zero Telemetry
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-input glass-track text-text-muted">
                <Lock className="w-3.5 h-3.5 text-accent" />
                Local-First Storage
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-input glass-track text-text-muted">
                <Sparkles className="w-3.5 h-3.5 text-accent" />
                SHA-256 Verified Updates
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setActiveModal('share')}
          className="flex items-center gap-2 px-4 py-2.5 rounded-input glass-btn-primary text-xs font-semibold cursor-pointer shrink-0"
        >
          <Share2 className="w-4 h-4" />
          <span>Share Cleora</span>
        </button>
      </div>

      {/* Fallback Copy Bar if OS Mail/Browser Handler is Unavailable */}
      {fallbackCopyTarget && (
        <div className="p-4 rounded-card glass-bar border border-warning/40 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 text-warning shrink-0" />
            <div className="min-w-0">
              <div className="font-semibold text-text">
                Could not open {fallbackCopyTarget.label} automatically
              </div>
              <div className="text-[11px] text-text-muted font-mono truncate max-w-xl">
                {fallbackCopyTarget.value}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => copyText(fallbackCopyTarget.value, 'fallback')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-input glass-btn-primary text-xs font-semibold cursor-pointer"
            >
              {copiedId === 'fallback' ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedId === 'fallback' ? 'Copied' : 'Copy Link'}</span>
            </button>
            <button
              type="button"
              onClick={() => setFallbackCopyTarget(null)}
              aria-label="Dismiss copy fallback"
              className="p-1.5 rounded-input glass-btn text-text-muted hover:text-text cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Synchronized Desktop App Updates Card */}
      <div className="p-6 rounded-card bg-surface border border-border space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-input bg-accent/15 text-accent flex items-center justify-center shrink-0">
              <Download className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-text">Official Desktop Updates</h2>
              <p className="text-xs text-text-muted mt-0.5">
                Checks public metadata on <strong>aurlabs.online</strong> and{' '}
                <strong>GitHub Releases</strong> with strict HTTPS allowlist &amp; SHA-256
                verification. Downloads and installs happen only when you click.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={phase === 'checking' || phase === 'downloading'}
              onClick={checkManually}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-input glass-btn-primary text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {phase === 'checking' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>{phase === 'checking' ? 'Checking...' : 'Check for Updates'}</span>
            </button>
          </div>
        </div>

        {/* Auto-check toggle & timestamps */}
        <div className="p-3.5 rounded-input glass-track flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="space-y-0.5">
            <div className="font-semibold text-text">Automatic Daily Update Checks (24h)</div>
            <div className="text-[11px] text-text-muted">
              {isSupportedBuild
                ? 'Checks public release metadata at most once every 24 hours. Never downloads automatically.'
                : 'Automatic checks are active in the installed Cleora desktop app.'}
            </div>
          </div>

          <button
            type="button"
            disabled={!isSupportedBuild}
            onClick={() => setAutoCheckEnabled(!autoCheckEnabled)}
            className={`px-3.5 py-1.5 rounded-input text-xs font-semibold border transition-all cursor-pointer disabled:opacity-50 ${
              autoCheckEnabled
                ? 'bg-success/15 text-success border-success/30'
                : 'glass-btn text-text-muted'
            }`}
          >
            {autoCheckEnabled ? 'Enabled' : 'Disabled'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11px]">
          <div className="p-3 rounded-input glass-track">
            <div className="text-text-muted">Installed Version</div>
            <div className="font-bold text-text mt-0.5">Cleora v{CURRENT_APP_VERSION}</div>
          </div>
          <div className="p-3 rounded-input glass-track">
            <div className="text-text-muted">Last Verified Check</div>
            <div className="font-semibold text-text mt-0.5">
              {formatUpdateTimestamp(lastSuccessfulCheckAtUtc)}
            </div>
          </div>
          <div className="p-3 rounded-input glass-track">
            <div className="text-text-muted">Last Attempt</div>
            <div className="font-semibold text-text mt-0.5">
              {formatUpdateTimestamp(lastAttemptAtUtc)}
            </div>
          </div>
        </div>

        {/* Status / Error Feedback */}
        {errorMessage && (
          <div className="p-3.5 rounded-input bg-danger/10 border border-danger/30 text-xs text-danger flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {statusMessage && !errorMessage && phase !== 'available' && phase !== 'ready_to_install' && (
          <div className="p-3.5 rounded-input bg-success/10 border border-success/25 text-xs text-success flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        {/* Active Download Progress */}
        {phase === 'downloading' && downloadProgress && (
          <div className="p-4 rounded-input glass-track space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-semibold text-text">
                <Loader2 className="w-4 h-4 text-accent animate-spin" />
                <span>Downloading {downloadProgress.asset_name}</span>
              </div>
              <button
                type="button"
                onClick={cancelDownload}
                className="flex items-center gap-1 px-2.5 py-1 rounded-input glass-btn text-danger text-xs font-semibold cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
            </div>
            <div className="w-full h-2 rounded-full bg-surface-raised overflow-hidden">
              <div
                className={`h-full bg-accent transition-all duration-150 ${
                  progressPct === null ? 'w-1/2 animate-pulse' : ''
                }`}
                style={progressPct !== null ? { width: `${progressPct}%` } : undefined}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-text-muted">
              <span>
                {formatBytes(downloadProgress.downloaded_bytes)}
                {downloadProgress.total_bytes
                  ? ` / ${formatBytes(downloadProgress.total_bytes)}`
                  : ''}
              </span>
              <span>
                {progressPct !== null ? `${progressPct}%` : 'Streaming SHA-256 verification...'}
              </span>
            </div>
          </div>
        )}

        {/* Verified Ready-to-Install Card */}
        {phase === 'ready_to_install' && verifiedArtifact && (
          <div className="p-4 rounded-input bg-success/10 border border-success/30 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-xs font-bold text-text">
                  <CheckCircle2 className="w-4 h-4 text-success" />
                  <span>Cleora v{verifiedArtifact.version} Verified &amp; Ready to Install</span>
                </div>
                <div className="text-[11px] text-text-muted font-mono">
                  {verifiedArtifact.asset_name} · {formatBytes(verifiedArtifact.size_bytes)} ·
                  SHA-256 {verifiedArtifact.sha256_hex.slice(0, 14)}…
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => apiRevealPath(verifiedArtifact.file_path).catch(() => {})}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-input glass-btn text-xs font-medium text-text cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-accent" />
                  <span>Show File</span>
                </button>
                <button
                  type="button"
                  onClick={openInstallConfirm}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-input glass-btn-primary text-xs font-semibold cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Install v{verifiedArtifact.version}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Pending Update Available Card */}
        {phase === 'available' && availableRelease?.update_available && (
          <div className="p-4 rounded-input glass-track space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-text">
                    Cleora v{availableRelease.latest_version} Available
                  </span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded glass-btn text-accent">
                    {formatSourceChannel(availableRelease.source_channel)}
                  </span>
                  {availableRelease.recommended_asset_sha256 && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-success/15 text-success border border-success/25">
                      SHA-256 Published
                    </span>
                  )}
                </div>
                {availableRelease.recommended_asset_name && (
                  <div className="text-[11px] text-text-muted font-mono">
                    {availableRelease.recommended_asset_name}
                    {availableRelease.recommended_asset_size_bytes
                      ? ` (${formatBytes(availableRelease.recommended_asset_size_bytes)})`
                      : ''}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                {hasDirectAsset && (
                  <button
                    type="button"
                    onClick={downloadAvailableRelease}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-input glass-btn-primary text-xs font-semibold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Verified Update</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    openDestination(availableRelease.release_url, 'Release Page')
                  }
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-input glass-btn text-xs font-medium text-text cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-accent" />
                  <span>Release Notes</span>
                </button>
                <button
                  type="button"
                  onClick={dismissCurrentNotice}
                  className="px-2.5 py-1.5 rounded-input glass-btn text-xs text-text-muted hover:text-text cursor-pointer"
                >
                  Later
                </button>
              </div>
            </div>

            {availableRelease.release_notes && (
              <p className="text-[11px] text-text-muted whitespace-pre-line line-clamp-5 border-t border-border/50 pt-2.5">
                {availableRelease.release_notes}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Community Actions Grid */}
      <div className="space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-text-muted px-1">
          Connect &amp; Support Aur Labs
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Share Cleora */}
          <button
            type="button"
            onClick={() => setActiveModal('share')}
            className="p-5 rounded-card bg-surface border border-border hover:border-accent/60 text-left flex items-start gap-3.5 transition-all cursor-pointer"
          >
            <div className="w-10 h-10 rounded-input bg-accent/15 text-accent flex items-center justify-center shrink-0">
              <Share2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-text">Share Cleora</div>
              <p className="text-xs text-text-muted mt-1 leading-relaxed">
                Copy a clean recommendation link for friends and teammates — zero private paths or
                tracking parameters.
              </p>
            </div>
          </button>

          {/* Rate Us */}
          <button
            type="button"
            onClick={() => setActiveModal('rate')}
            className="p-5 rounded-card bg-surface border border-border hover:border-accent/60 text-left flex items-start gap-3.5 transition-all cursor-pointer"
          >
            <div className="w-10 h-10 rounded-input bg-warning/15 text-warning flex items-center justify-center shrink-0">
              <Star className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-text">Rate Us (1–5 Stars)</div>
              <p className="text-xs text-text-muted mt-1 leading-relaxed">
                Tell Aur Labs how Cleora feels on your machine and send direct 5-star feedback.
              </p>
            </div>
          </button>

          {/* Feedback & Bug Reports */}
          <div className="p-5 rounded-card bg-surface border border-border flex flex-col justify-between gap-3">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-input bg-accent/15 text-accent flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-text">Feedback &amp; Bug Reports</div>
                <p className="text-xs text-text-muted mt-1 leading-relaxed">
                  Reach the developer directly at{' '}
                  <span className="font-mono text-text">{COMMUNITY_DESTINATIONS.supportEmail}</span>{' '}
                  or open a GitHub issue.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pl-[54px]">
              <button
                type="button"
                onClick={() =>
                  openDestination(
                    `mailto:${COMMUNITY_DESTINATIONS.supportEmail}?subject=${encodeURIComponent(
                      `Cleora v${CURRENT_APP_VERSION} Feedback`
                    )}`,
                    'Email Client',
                    COMMUNITY_DESTINATIONS.supportEmail
                  )
                }
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-input glass-btn-primary text-xs font-semibold cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Send Email</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  openDestination(COMMUNITY_DESTINATIONS.githubIssuesUrl, 'GitHub Issues')
                }
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-input glass-btn text-xs font-medium text-text cursor-pointer"
              >
                <Bug className="w-3.5 h-3.5 text-accent" />
                <span>Report on GitHub</span>
              </button>
            </div>
          </div>

          {/* Support Us & Website */}
          <div className="p-5 rounded-card bg-surface border border-border flex flex-col justify-between gap-3">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-input bg-success/15 text-success flex items-center justify-center shrink-0">
                <HeartHandshake className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-text">Support Aur Labs &amp; Source Code</div>
                <p className="text-xs text-text-muted mt-1 leading-relaxed">
                  Visit the official Aur Labs website or inspect Cleora&apos;s open-source
                  repository and releases on GitHub.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pl-[54px]">
              <button
                type="button"
                onClick={() =>
                  openDestination(COMMUNITY_DESTINATIONS.websiteUrl, 'Aur Labs Website')
                }
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-input glass-btn-primary text-xs font-semibold cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>aurlabs.online</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  openDestination(COMMUNITY_DESTINATIONS.githubRepoUrl, 'GitHub Repository')
                }
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-input glass-btn text-xs font-medium text-text cursor-pointer"
              >
                <Code2 className="w-3.5 h-3.5 text-accent" />
                <span>GitHub Repo</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Transparency, Privacy & Setup */}
      <div className="space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-text-muted px-1">
          Transparency &amp; App Info
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => setActiveModal('privacy')}
            className="p-4 rounded-card bg-surface border border-border hover:border-accent/60 text-left space-y-2 transition-all cursor-pointer"
          >
            <div className="w-9 h-9 rounded-input bg-success/15 text-success flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="text-xs font-bold text-text">Privacy Commitment</div>
            <p className="text-[11px] text-text-muted leading-relaxed">
              Learn exactly what stays local and what optional update checks access.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveModal('licenses')}
            className="p-4 rounded-card bg-surface border border-border hover:border-accent/60 text-left space-y-2 transition-all cursor-pointer"
          >
            <div className="w-9 h-9 rounded-input bg-accent/15 text-accent flex items-center justify-center">
              <FileText className="w-4 h-4" />
            </div>
            <div className="text-xs font-bold text-text">Open-Source Licenses</div>
            <p className="text-[11px] text-text-muted leading-relaxed">
              MIT / Apache-2.0 license and credits for Rust, Tauri, React, and core crates.
            </p>
          </button>

          <button
            type="button"
            onClick={reopenOnboarding}
            className="p-4 rounded-card bg-surface border border-border hover:border-accent/60 text-left space-y-2 transition-all cursor-pointer"
          >
            <div className="w-9 h-9 rounded-input bg-accent/15 text-accent flex items-center justify-center">
              <PlayCircle className="w-4 h-4" />
            </div>
            <div className="text-xs font-bold text-text">Replay Welcome &amp; Setup</div>
            <p className="text-[11px] text-text-muted leading-relaxed">
              Revisit the 2-step welcome tour and Simple / Pro mode chooser anytime.
            </p>
          </button>
        </div>
      </div>

      {/* Footer */}
      <div className="pt-2 pb-4 text-center text-[11px] text-text-muted">
        Crafted with care by <strong>Aur Labs</strong> · Cleora v{CURRENT_APP_VERSION} ·{' '}
        <button
          type="button"
          onClick={() => openDestination(COMMUNITY_DESTINATIONS.websiteUrl, 'Aur Labs Website')}
          className="text-accent font-semibold hover:underline cursor-pointer"
        >
          aurlabs.online
        </button>
      </div>

      {/* ==================== MODALS ==================== */}

      {/* Share Cleora Modal */}
      {activeModal === 'share' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="share-modal-title"
        >
          <div className="w-full max-w-md rounded-card glass-bar border border-border p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-input bg-accent/15 text-accent flex items-center justify-center">
                  <Share2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 id="share-modal-title" className="text-sm font-bold text-text">
                    Share Cleora
                  </h3>
                  <p className="text-[11px] text-text-muted">
                    Clean public link preview — zero personal files or tracking IDs
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                aria-label="Close Share modal"
                className="w-7 h-7 rounded-input glass-btn flex items-center justify-center text-text-muted hover:text-text cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-input glass-track text-xs text-text whitespace-pre-line leading-relaxed select-text">
              {SHARE_MESSAGE}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                className="px-3.5 py-2 rounded-input glass-btn text-xs font-semibold text-text cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => copyText(SHARE_MESSAGE, 'share')}
                className="flex items-center gap-1.5 px-4 py-2 rounded-input glass-btn-primary text-xs font-semibold cursor-pointer"
              >
                {copiedId === 'share' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedId === 'share' ? 'Copied to Clipboard!' : 'Copy Share Message'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rate Us 5-Star Modal */}
      {activeModal === 'rate' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rate-modal-title"
        >
          <div className="w-full max-w-md rounded-card glass-bar border border-border p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-input bg-warning/15 text-warning flex items-center justify-center">
                  <Star className="w-4 h-4" />
                </div>
                <div>
                  <h3 id="rate-modal-title" className="text-sm font-bold text-text">
                    Rate Your Cleora Experience
                  </h3>
                  <p className="text-[11px] text-text-muted">
                    Sent directly to Aur Labs via your email app — zero hidden tracking
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                aria-label="Close Rate Us modal"
                className="w-7 h-7 rounded-input glass-btn flex items-center justify-center text-text-muted hover:text-text cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-input glass-track flex flex-col items-center gap-2.5">
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((star) => {
                  const active = star <= (hoverStars || selectedStars);
                  return (
                    <button
                      key={star}
                      type="button"
                      onMouseEnter={() => setHoverStars(star)}
                      onMouseLeave={() => setHoverStars(0)}
                      onClick={() => setSelectedStars(star)}
                      aria-label={`Rate ${star} out of 5 stars`}
                      className="p-1.5 rounded-input hover:scale-110 transition-transform cursor-pointer"
                    >
                      <Star
                        className="w-7 h-7 transition-colors"
                        style={{
                          color: active ? '#FFBA08' : 'var(--text-muted)',
                          fill: active ? '#FFBA08' : 'transparent',
                        }}
                      />
                    </button>
                  );
                })}
              </div>
              <p className="text-xs font-medium text-text text-center">
                {STAR_LABELS[hoverStars || selectedStars]}
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="rate-note" className="text-[11px] font-semibold text-text-muted">
                Optional Note
              </label>
              <textarea
                id="rate-note"
                rows={3}
                value={ratingNote}
                onChange={(e) => setRatingNote(e.target.value)}
                placeholder="Share a quick thought, feature request, or bug..."
                className="w-full px-3 py-2 rounded-input bg-surface-raised/70 border border-border text-xs text-text placeholder:text-text-muted focus:outline-none focus:border-accent resize-none select-text"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  copyText(
                    `Cleora v${CURRENT_APP_VERSION} Rating: ${selectedStars}/5 stars\nTo: ${COMMUNITY_DESTINATIONS.supportEmail}\n${ratingNote.trim()}`,
                    'rating'
                  )
                }
                className="flex items-center gap-1.5 px-3 py-2 rounded-input glass-btn text-xs font-medium text-text cursor-pointer"
              >
                {copiedId === 'rating' ? (
                  <Check className="w-3.5 h-3.5 text-success" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedId === 'rating' ? 'Copied' : 'Copy Text'}</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveModal('none')}
                  className="px-3.5 py-2 rounded-input glass-btn text-xs font-semibold text-text cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    openDestination(
                      buildRatingMailto(),
                      'Feedback Email',
                      COMMUNITY_DESTINATIONS.supportEmail
                    );
                    setActiveModal('none');
                  }}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-input glass-btn-primary text-xs font-semibold cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Send Feedback</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Privacy Commitment Modal */}
      {activeModal === 'privacy' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="privacy-modal-title"
        >
          <div className="w-full max-w-lg rounded-card glass-bar border border-border p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-input bg-success/15 text-success flex items-center justify-center">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 id="privacy-modal-title" className="text-sm font-bold text-text">
                    Aur Labs Privacy Commitment
                  </h3>
                  <p className="text-[11px] text-text-muted">
                    How Cleora protects your files, privacy, and update channel
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                aria-label="Close Privacy modal"
                className="w-7 h-7 rounded-input glass-btn flex items-center justify-center text-text-muted hover:text-text cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-text-muted leading-relaxed">
              <div className="p-3.5 rounded-input glass-track space-y-1">
                <div className="font-bold text-text">1. Offline-First Storage Engine</div>
                <p>
                  All disk scans, duplicate hashes, compression runs, locks, and history stay
                  strictly inside your local SQLite database. Cleora collects zero analytics,
                  telemetry, crash dumps, or file paths.
                </p>
              </div>
              <div className="p-3.5 rounded-input glass-track space-y-1">
                <div className="font-bold text-text">2. Public-Only Update Checks</div>
                <p>
                  Optional daily update checks request only public release metadata from official
                  HTTPS hosts (<code>aurlabs.online</code> and <code>github.com/B-max12/Cleora</code>
                  ) with zero user identifiers, tokens, cookies, or disk details. You can turn off
                  automatic checks anytime in Settings or Community.
                </p>
              </div>
              <div className="p-3.5 rounded-input glass-track space-y-1">
                <div className="font-bold text-text">3. User-Controlled Verified Installs</div>
                <p>
                  Cleora never downloads or installs updates silently. Every download runs only when
                  you click, verifies its SHA-256 checksum fail-closed, blocks version downgrades,
                  and asks for explicit confirmation before opening the OS installer.
                </p>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                className="px-4 py-2 rounded-input glass-btn-primary text-xs font-semibold cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Open-Source Licenses Modal */}
      {activeModal === 'licenses' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="licenses-modal-title"
        >
          <div className="w-full max-w-lg rounded-card glass-bar border border-border p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-input bg-accent/15 text-accent flex items-center justify-center">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <h3 id="licenses-modal-title" className="text-sm font-bold text-text">
                    Open-Source Licenses
                  </h3>
                  <p className="text-[11px] text-text-muted">
                    Cleora v{CURRENT_APP_VERSION} is dual-licensed under MIT or Apache-2.0
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                aria-label="Close Licenses modal"
                className="w-7 h-7 rounded-input glass-btn flex items-center justify-center text-text-muted hover:text-text cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-input glass-track divide-y divide-border/50 max-h-72 overflow-y-auto">
              {OPEN_SOURCE_LICENSES.map((item) => (
                <div key={item.name} className="p-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-text">{item.name}</div>
                    <div className="text-[11px] text-text-muted">{item.role}</div>
                  </div>
                  <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded glass-btn text-accent shrink-0">
                    {item.license}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  openDestination(COMMUNITY_DESTINATIONS.githubRepoUrl, 'GitHub Repository')
                }
                className="flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline cursor-pointer"
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>View Full Source on GitHub</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                className="px-4 py-2 rounded-input glass-btn-primary text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
