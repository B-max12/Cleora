import { create } from 'zustand';
import type {
  CleanupExecutionSummary,
  CleanupPlan,
  DuplicateGroup,
  InstalledSoftware,
  LowDiskAlert,
  PlanItem,
  ScanProgress,
  ScanResult,
  ScannedEntry,
  Suggestion,
  SystemAuditReport,
  VolumeInfo,
} from '../lib/ipc/types';

export type AppView =
  | 'onboarding'
  | 'overview'
  | 'drive_advisor'
  | 'compressor'
  | 'analyze'
  | 'scan_progress'
  | 'explorer'
  | 'recommendations'
  | 'duplicates'
  | 'developer'
  | 'applications'
  | 'system_health'
  | 'privacy'
  | 'reports'
  | 'review_plan'
  | 'action_progress'
  | 'recovery'
  | 'history'
  | 'community'
  | 'settings'
  | 'help';

export type UiMode = 'simple' | 'pro';
export type ThemePreference = 'dark' | 'light' | 'system';

const UI_MODE_STORAGE_KEY = 'cleora_ui_mode';
const ONBOARDING_STORAGE_KEY = 'cleora_onboarding_done';
const THEME_STORAGE_KEY = 'cleora_theme_pref';
const SIDEBAR_STORAGE_KEY = 'cleora_sidebar_open';

function loadInitialSidebarOpen(): boolean {
  try {
    const saved = localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (saved === 'false') return false;
  } catch {
    // ignore
  }
  return true;
}

function loadInitialUiMode(): UiMode {
  try {
    const saved = localStorage.getItem(UI_MODE_STORAGE_KEY);
    if (saved === 'pro' || saved === 'simple') return saved;
  } catch {
    // ignore storage errors
  }
  return 'simple';
}

function loadInitialOnboardingDone(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function resolveThemeAttr(pref: ThemePreference): 'dark' | 'light' {
  if (pref === 'system') {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches) {
      return 'light';
    }
    return 'dark';
  }
  return pref;
}

function loadInitialTheme(): ThemePreference {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light' || saved === 'system') return saved;
  } catch {
    // ignore
  }
  return 'dark';
}

interface AppStore {
  activeView: AppView;
  setActiveView: (view: AppView) => void;

  uiMode: UiMode;
  setUiMode: (mode: UiMode) => void;

  hasCompletedOnboarding: boolean;
  completeOnboarding: (mode?: UiMode) => void;
  reopenOnboarding: () => void;

  theme: ThemePreference;
  resolvedTheme: 'dark' | 'light';
  setTheme: (theme: ThemePreference) => void;
  toggleTheme: () => void;

  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;

  homeDir: string;
  setHomeDir: (dir: string) => void;

  volumes: VolumeInfo[];
  setVolumes: (v: VolumeInfo[]) => void;

  lowDiskAlert: LowDiskAlert | null;
  setLowDiskAlert: (a: LowDiskAlert | null) => void;

  auditReport: SystemAuditReport | null;
  setAuditReport: (r: SystemAuditReport | null) => void;

  selectedScanPath: string;
  setSelectedScanPath: (p: string) => void;

  isScanning: boolean;
  scanProgress: ScanProgress | null;
  setScanProgress: (p: ScanProgress | null) => void;

  liveScanEntries: ScannedEntry[];
  setLiveScanEntries: (entries: ScannedEntry[]) => void;

  scanResult: ScanResult | null;
  setScanResult: (r: ScanResult | null) => void;

  suggestions: Suggestion[];
  setSuggestions: (s: Suggestion[]) => void;

  duplicates: DuplicateGroup[];
  setDuplicates: (d: DuplicateGroup[]) => void;

  installedSoftware: InstalledSoftware[];
  setInstalledSoftware: (s: InstalledSoftware[]) => void;

  selectedPlanItems: PlanItem[];
  setSelectedPlanItems: (items: PlanItem[]) => void;
  togglePlanItem: (item: PlanItem) => void;
  clearPlanItems: () => void;

  activePlan: CleanupPlan | null;
  setActivePlan: (p: CleanupPlan | null) => void;

  executionSummary: CleanupExecutionSummary | null;
  setExecutionSummary: (s: CleanupExecutionSummary | null) => void;
}

const initialOnboardingDone = loadInitialOnboardingDone();
const initialTheme = loadInitialTheme();

export const useAppStore = create<AppStore>((set) => ({
  activeView: initialOnboardingDone ? 'overview' : 'onboarding',
  setActiveView: (view) => set({ activeView: view }),

  uiMode: loadInitialUiMode(),
  setUiMode: (uiMode) => {
    try {
      localStorage.setItem(UI_MODE_STORAGE_KEY, uiMode);
    } catch {
      // ignore
    }
    set({ uiMode });
  },

  hasCompletedOnboarding: initialOnboardingDone,
  completeOnboarding: (mode) => {
    try {
      localStorage.setItem(ONBOARDING_STORAGE_KEY, 'true');
      if (mode) {
        localStorage.setItem(UI_MODE_STORAGE_KEY, mode);
      }
    } catch {
      // ignore
    }
    set((state) => ({
      hasCompletedOnboarding: true,
      uiMode: mode ?? state.uiMode,
      activeView: 'overview',
    }));
  },
  reopenOnboarding: () => set({ activeView: 'onboarding' }),

  theme: initialTheme,
  resolvedTheme: resolveThemeAttr(initialTheme),
  setTheme: (theme) => {
    const resolved = resolveThemeAttr(theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
    document.documentElement.setAttribute('data-theme', resolved);
    set({ theme, resolvedTheme: resolved });
  },
  toggleTheme: () =>
    set((state) => {
      const next: ThemePreference = state.resolvedTheme === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // ignore
      }
      document.documentElement.setAttribute('data-theme', next);
      return { theme: next, resolvedTheme: next };
    }),

  sidebarOpen: loadInitialSidebarOpen(),
  setSidebarOpen: (sidebarOpen) => {
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(sidebarOpen));
    } catch {
      // ignore
    }
    set({ sidebarOpen });
  },
  toggleSidebar: () =>
    set((state) => {
      const next = !state.sidebarOpen;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // ignore
      }
      return { sidebarOpen: next };
    }),

  homeDir: '',
  setHomeDir: (homeDir) =>
    set((state) => ({
      homeDir,
      selectedScanPath: state.selectedScanPath || homeDir,
    })),

  volumes: [],
  setVolumes: (volumes) => set({ volumes }),

  lowDiskAlert: null,
  setLowDiskAlert: (lowDiskAlert) => set({ lowDiskAlert }),

  auditReport: null,
  setAuditReport: (auditReport) =>
    set((state) => ({
      auditReport,
      homeDir: auditReport?.home_dir || state.homeDir,
      selectedScanPath: state.selectedScanPath || auditReport?.home_dir || '',
    })),

  selectedScanPath: '',
  setSelectedScanPath: (selectedScanPath) => set({ selectedScanPath }),

  isScanning: false,
  scanProgress: null,
  setScanProgress: (scanProgress) => set({ scanProgress, isScanning: !!scanProgress }),

  liveScanEntries: [],
  setLiveScanEntries: (liveScanEntries) => set({ liveScanEntries }),

  scanResult: null,
  setScanResult: (scanResult) => set({ scanResult, liveScanEntries: [], isScanning: false }),

  suggestions: [],
  setSuggestions: (suggestions) => set({ suggestions }),

  duplicates: [],
  setDuplicates: (duplicates) => set({ duplicates }),

  installedSoftware: [],
  setInstalledSoftware: (installedSoftware) => set({ installedSoftware }),

  selectedPlanItems: [],
  setSelectedPlanItems: (selectedPlanItems) => set({ selectedPlanItems }),
  togglePlanItem: (item) =>
    set((state) => {
      const exists = state.selectedPlanItems.some((i) => i.candidate_id === item.candidate_id);
      if (exists) {
        return {
          selectedPlanItems: state.selectedPlanItems.filter(
            (i) => i.candidate_id !== item.candidate_id
          ),
        };
      } else {
        return { selectedPlanItems: [...state.selectedPlanItems, item] };
      }
    }),
  clearPlanItems: () => set({ selectedPlanItems: [] }),

  activePlan: null,
  setActivePlan: (activePlan) => set({ activePlan }),

  executionSummary: null,
  setExecutionSummary: (executionSummary) => set({ executionSummary }),
}));
