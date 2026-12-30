import { create } from 'zustand';
import {
  apiCancelUpdateDownload,
  apiCheckForUpdates,
  apiDownloadVerifiedUpdate,
  apiLaunchVerifiedUpdateInstaller,
  apiVerifyCachedUpdateFile,
  isTauri,
} from '../lib/ipc/commands';
import type {
  UpdateCheckResult,
  UpdateDownloadProgress,
  VerifiedUpdateArtifact,
} from '../lib/ipc/types';

export const CURRENT_APP_VERSION = '0.5.0';

const STORAGE_KEY = 'cleora_update_coordinator_v1';
const AUTO_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours
const AUTO_RETRY_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes between silent retries when offline
const DISMISS_SUPPRESSION_MS = 24 * 60 * 60 * 1000; // 24 hours suppression after clicking "Later"

export type UpdatePhase =
  | 'idle'
  | 'checking'
  | 'available'
  | 'up_to_date'
  | 'downloading'
  | 'ready_to_install'
  | 'error';

interface PersistedUpdateState {
  autoCheckEnabled: boolean;
  lastAttemptAtUtc: string | null;
  lastSuccessfulCheckAtUtc: string | null;
  dismissedVersion: string | null;
  dismissedAtUtc: string | null;
  availableRelease: UpdateCheckResult | null;
  verifiedArtifact: VerifiedUpdateArtifact | null;
}

function parseSemver(raw: string): [number, number, number] {
  const clean = raw.trim().replace(/^[vV]/, '').split(/[-+]/)[0] || '0.0.0';
  const parts = clean.split('.').map((p) => Number.parseInt(p, 10) || 0);
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

export function isNewerVersion(current: string, latest: string): boolean {
  const [cMaj, cMin, cPat] = parseSemver(current);
  const [lMaj, lMin, lPat] = parseSemver(latest);
  if (lMaj !== cMaj) return lMaj > cMaj;
  if (lMin !== cMin) return lMin > cMin;
  return lPat > cPat;
}

function loadPersistedState(): PersistedUpdateState {
  const defaults: PersistedUpdateState = {
    autoCheckEnabled: isTauri,
    lastAttemptAtUtc: null,
    lastSuccessfulCheckAtUtc: null,
    dismissedVersion: null,
    dismissedAtUtc: null,
    availableRelease: null,
    verifiedArtifact: null,
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedUpdateState>;
    return {
      autoCheckEnabled:
        typeof parsed.autoCheckEnabled === 'boolean'
          ? parsed.autoCheckEnabled
          : defaults.autoCheckEnabled,
      lastAttemptAtUtc:
        typeof parsed.lastAttemptAtUtc === 'string' ? parsed.lastAttemptAtUtc : null,
      lastSuccessfulCheckAtUtc:
        typeof parsed.lastSuccessfulCheckAtUtc === 'string'
          ? parsed.lastSuccessfulCheckAtUtc
          : null,
      dismissedVersion:
        typeof parsed.dismissedVersion === 'string' ? parsed.dismissedVersion : null,
      dismissedAtUtc:
        typeof parsed.dismissedAtUtc === 'string' ? parsed.dismissedAtUtc : null,
      availableRelease: parsed.availableRelease ?? null,
      verifiedArtifact: parsed.verifiedArtifact ?? null,
    };
  } catch {
    return defaults;
  }
}

function savePersistedState(state: PersistedUpdateState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function formatUpdateTimestamp(iso: string | null): string {
  if (!iso) return 'Never';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Never';
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatSourceChannel(channel?: string): string {
  if (channel === 'aurlabs_website') return 'Aur Labs Official';
  if (channel === 'github_releases') return 'GitHub Releases';
  return 'Official Channel';
}

interface UpdateStore extends PersistedUpdateState {
  phase: UpdatePhase;
  downloadProgress: UpdateDownloadProgress | null;
  statusMessage: string | null;
  errorMessage: string | null;
  hydrated: boolean;
  isSupportedBuild: boolean;
  installConfirmOpen: boolean;

  hydrate: () => Promise<void>;
  setAutoCheckEnabled: (enabled: boolean) => void;
  isAutomaticCheckOverdue: () => boolean;
  runAutomaticCheckIfDue: () => Promise<void>;
  checkManually: () => Promise<void>;
  dismissCurrentNotice: () => void;
  shouldShowBanner: () => boolean;
  setDownloadProgress: (progress: UpdateDownloadProgress | null) => void;
  downloadAvailableRelease: () => Promise<void>;
  cancelDownload: () => Promise<void>;
  openInstallConfirm: () => void;
  closeInstallConfirm: () => void;
  launchVerifiedInstall: () => Promise<string | null>;
}

const initialPersisted = loadPersistedState();

function persistSnapshot(s: PersistedUpdateState) {
  savePersistedState({
    autoCheckEnabled: s.autoCheckEnabled,
    lastAttemptAtUtc: s.lastAttemptAtUtc,
    lastSuccessfulCheckAtUtc: s.lastSuccessfulCheckAtUtc,
    dismissedVersion: s.dismissedVersion,
    dismissedAtUtc: s.dismissedAtUtc,
    availableRelease: s.availableRelease,
    verifiedArtifact: s.verifiedArtifact,
  });
}

export const useUpdateStore = create<UpdateStore>((set, get) => ({
  ...initialPersisted,
  phase: initialPersisted.verifiedArtifact
    ? 'ready_to_install'
    : initialPersisted.availableRelease?.update_available
      ? 'available'
      : 'idle',
  downloadProgress: null,
  statusMessage: null,
  errorMessage: null,
  hydrated: false,
  isSupportedBuild: isTauri,
  installConfirmOpen: false,

  hydrate: async () => {
    if (get().hydrated) return;

    let { availableRelease, verifiedArtifact, dismissedVersion, dismissedAtUtc } = get();
    let changed = false;

    // Auto-clear stale pending notices once the installed version catches up
    if (availableRelease && !isNewerVersion(CURRENT_APP_VERSION, availableRelease.latest_version)) {
      availableRelease = null;
      verifiedArtifact = null;
      dismissedVersion = null;
      dismissedAtUtc = null;
      changed = true;
    }

    // Re-verify any previously cached update file on restart
    if (verifiedArtifact) {
      if (!isNewerVersion(CURRENT_APP_VERSION, verifiedArtifact.version)) {
        verifiedArtifact = null;
        changed = true;
      } else if (isTauri) {
        const stillValid = await apiVerifyCachedUpdateFile(
          verifiedArtifact.file_path,
          verifiedArtifact.sha256_hex
        ).catch(() => false);
        if (!stillValid) {
          verifiedArtifact = null;
          changed = true;
        }
      }
    }

    const nextPhase: UpdatePhase = verifiedArtifact
      ? 'ready_to_install'
      : availableRelease?.update_available
        ? 'available'
        : 'idle';

    set((state) => {
      const next = {
        ...state,
        availableRelease,
        verifiedArtifact,
        dismissedVersion,
        dismissedAtUtc,
        phase: nextPhase,
        hydrated: true,
      };
      if (changed) persistSnapshot(next);
      return next;
    });
  },

  setAutoCheckEnabled: (enabled) => {
    set((state) => {
      const next = { ...state, autoCheckEnabled: enabled };
      persistSnapshot(next);
      return next;
    });
  },

  isAutomaticCheckOverdue: () => {
    const state = get();
    if (!state.isSupportedBuild || !state.autoCheckEnabled) return false;

    const now = Date.now();
    // Avoid retrying rapidly within 10 min if the machine is offline
    if (state.lastAttemptAtUtc) {
      const lastAttemptMs = Date.parse(state.lastAttemptAtUtc);
      if (!Number.isNaN(lastAttemptMs) && now - lastAttemptMs < AUTO_RETRY_COOLDOWN_MS) {
        return false;
      }
    }

    // Do NOT burn the 24-hour window on failed offline attempts; gate on lastSuccessfulCheckAtUtc
    if (!state.lastSuccessfulCheckAtUtc) return true;
    const lastSuccessMs = Date.parse(state.lastSuccessfulCheckAtUtc);
    if (Number.isNaN(lastSuccessMs)) return true;
    return now - lastSuccessMs >= AUTO_CHECK_INTERVAL_MS;
  },

  runAutomaticCheckIfDue: async () => {
    const state = get();
    if (!state.hydrated) {
      await state.hydrate();
    }
    const fresh = get();
    if (
      !fresh.isSupportedBuild ||
      !fresh.autoCheckEnabled ||
      fresh.phase === 'checking' ||
      fresh.phase === 'downloading'
    ) {
      return;
    }
    if (!fresh.isAutomaticCheckOverdue()) return;

    const attemptIso = new Date().toISOString();
    set((s) => {
      const next = { ...s, lastAttemptAtUtc: attemptIso };
      persistSnapshot(next);
      return next;
    });

    try {
      const result = await apiCheckForUpdates();
      const successIso = new Date().toISOString();
      const isAvailable =
        result.update_available && isNewerVersion(CURRENT_APP_VERSION, result.latest_version);

      set((s) => {
        const keepArtifact =
          isAvailable &&
          s.verifiedArtifact &&
          s.verifiedArtifact.version === result.latest_version
            ? s.verifiedArtifact
            : null;
        const nextPhase: UpdatePhase = keepArtifact
          ? 'ready_to_install'
          : isAvailable
            ? 'available'
            : 'idle';
        const next: UpdateStore = {
          ...s,
          lastSuccessfulCheckAtUtc: successIso,
          availableRelease: isAvailable ? result : null,
          verifiedArtifact: keepArtifact,
          phase: nextPhase,
          errorMessage: null,
        };
        persistSnapshot(next);
        return next;
      });
    } catch {
      // Silent failure for background check: keep lastSuccessfulCheckAtUtc untouched
      // so the next online session retries naturally without annoying offline errors.
    }
  },

  checkManually: async () => {
    const current = get();
    if (current.phase === 'checking' || current.phase === 'downloading') return;

    const attemptIso = new Date().toISOString();
    set((s) => {
      const next = {
        ...s,
        phase: 'checking' as UpdatePhase,
        errorMessage: null,
        statusMessage: 'Checking official Aur Labs & GitHub release channels...',
        lastAttemptAtUtc: attemptIso,
      };
      persistSnapshot(next);
      return next;
    });

    try {
      const result = await apiCheckForUpdates();
      const successIso = new Date().toISOString();
      const isAvailable =
        result.update_available && isNewerVersion(CURRENT_APP_VERSION, result.latest_version);

      set((s) => {
        const keepArtifact =
          isAvailable &&
          s.verifiedArtifact &&
          s.verifiedArtifact.version === result.latest_version
            ? s.verifiedArtifact
            : null;

        const nextPhase: UpdatePhase = keepArtifact
          ? 'ready_to_install'
          : isAvailable
            ? 'available'
            : 'up_to_date';

        const next: UpdateStore = {
          ...s,
          lastSuccessfulCheckAtUtc: successIso,
          availableRelease: isAvailable ? result : null,
          verifiedArtifact: keepArtifact,
          // Reset dismissal when user explicitly checks manually so they see the available update
          dismissedVersion: isAvailable ? null : s.dismissedVersion,
          dismissedAtUtc: isAvailable ? null : s.dismissedAtUtc,
          phase: nextPhase,
          errorMessage: null,
          statusMessage: isAvailable
            ? `Cleora v${result.latest_version} is available via ${formatSourceChannel(result.source_channel)}.`
            : `You are up to date on Cleora v${CURRENT_APP_VERSION}.`,
        };
        persistSnapshot(next);
        return next;
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'string'
            ? err
            : 'Could not reach update servers. Check your internet connection and try again.';
      set((s) => ({
        ...s,
        phase: s.verifiedArtifact
          ? 'ready_to_install'
          : s.availableRelease?.update_available
            ? 'available'
            : 'error',
        errorMessage: msg,
        statusMessage: null,
      }));
    }
  },

  dismissCurrentNotice: () => {
    const rel = get().availableRelease;
    const version = rel?.latest_version ?? get().verifiedArtifact?.version ?? null;
    if (!version) return;
    const nowIso = new Date().toISOString();
    set((s) => {
      const next = {
        ...s,
        dismissedVersion: version,
        dismissedAtUtc: nowIso,
      };
      persistSnapshot(next);
      return next;
    });
  },

  shouldShowBanner: () => {
    const s = get();
    if (s.phase === 'downloading') return true;
    const targetVersion = s.verifiedArtifact?.version ?? s.availableRelease?.latest_version;
    if (!targetVersion || !isNewerVersion(CURRENT_APP_VERSION, targetVersion)) {
      return false;
    }
    if (s.dismissedVersion === targetVersion && s.dismissedAtUtc) {
      const dismissedMs = Date.parse(s.dismissedAtUtc);
      if (!Number.isNaN(dismissedMs) && Date.now() - dismissedMs < DISMISS_SUPPRESSION_MS) {
        return false;
      }
    }
    return s.phase === 'ready_to_install' || Boolean(s.availableRelease?.update_available);
  },

  setDownloadProgress: (progress) => {
    set({ downloadProgress: progress });
  },

  downloadAvailableRelease: async () => {
    const s = get();
    const rel = s.availableRelease;
    if (!rel || !rel.update_available) return;
    if (!rel.recommended_asset_url || !rel.recommended_asset_name) {
      set({
        errorMessage:
          'No direct installer package was attached for this OS. Use "View Release" to open the release page.',
      });
      return;
    }

    set({
      phase: 'downloading',
      errorMessage: null,
      statusMessage: `Downloading ${rel.recommended_asset_name}...`,
      downloadProgress: {
        version: rel.latest_version,
        asset_name: rel.recommended_asset_name,
        downloaded_bytes: 0,
        total_bytes: rel.recommended_asset_size_bytes,
        percent: 0,
      },
    });

    try {
      const artifact = await apiDownloadVerifiedUpdate({
        version: rel.latest_version,
        assetName: rel.recommended_asset_name,
        assetUrl: rel.recommended_asset_url,
        expectedSha256: rel.recommended_asset_sha256,
        expectedSizeBytes: rel.recommended_asset_size_bytes,
      });

      set((prev) => {
        const next: UpdateStore = {
          ...prev,
          verifiedArtifact: artifact,
          phase: 'ready_to_install',
          downloadProgress: null,
          errorMessage: null,
          statusMessage: artifact.checksum_verified
            ? `Verified SHA-256 for v${artifact.version}. Ready to install when you confirm.`
            : `Downloaded verified HTTPS installer v${artifact.version}. Ready to install when you confirm.`,
        };
        persistSnapshot(next);
        return next;
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'string'
            ? err
            : 'Update download failed.';
      const wasCancelled = msg.toLowerCase().includes('cancelled');
      set((prev) => ({
        ...prev,
        phase: prev.availableRelease?.update_available ? 'available' : 'error',
        downloadProgress: null,
        errorMessage: wasCancelled ? null : msg,
        statusMessage: wasCancelled ? 'Update download cancelled.' : null,
      }));
    }
  },

  cancelDownload: async () => {
    await apiCancelUpdateDownload().catch(() => false);
  },

  openInstallConfirm: () => set({ installConfirmOpen: true }),
  closeInstallConfirm: () => set({ installConfirmOpen: false }),

  launchVerifiedInstall: async () => {
    const artifact = get().verifiedArtifact;
    if (!artifact) return null;
    try {
      const resultMsg = await apiLaunchVerifiedUpdateInstaller(
        artifact.file_path,
        artifact.sha256_hex
      );
      set({
        installConfirmOpen: false,
        errorMessage: null,
        statusMessage: resultMsg,
      });
      return resultMsg;
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'string'
            ? err
            : 'Failed to launch verified installer.';
      set({
        installConfirmOpen: false,
        errorMessage: msg,
        statusMessage: null,
      });
      return null;
    }
  },
}));
