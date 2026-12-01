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
  Suggestion,
  SystemAuditReport,
  VolumeInfo,
} from '../lib/ipc/types';

export type AppView =
  | 'onboarding'
  | 'overview'
  | 'drive_advisor'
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
  | 'settings'
  | 'help';

export type UiMode = 'simple' | 'pro';

const UI_MODE_STORAGE_KEY = 'cleora_ui_mode';
const ONBOARDING_STORAGE_KEY = 'cleora_onboarding_done';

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

interface AppStore {
  activeView: AppView;
  setActiveView: (view: AppView) => void;

  uiMode: UiMode;
  setUiMode: (mode: UiMode) => void;

  hasCompletedOnboarding: boolean;
  completeOnboarding: (mode?: UiMode) => void;
  reopenOnboarding: () => void;

  theme: 'dark' | 'light';
  setTheme: (theme: 'dark' | 'light') => void;
  toggleTheme: () => void;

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

  theme: 'dark',
  setTheme: (theme) => {
    document.documentElement.setAttribute('data-theme', theme);
    set({ theme });
  },
  toggleTheme: () =>
    set((state) => {
      const next = state.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      return { theme: next };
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

  scanResult: null,
  setScanResult: (scanResult) => set({ scanResult, isScanning: false }),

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
