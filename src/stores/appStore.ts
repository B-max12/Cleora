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

interface AppStore {
  activeView: AppView;
  setActiveView: (view: AppView) => void;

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

export const useAppStore = create<AppStore>((set) => ({
  activeView: 'overview',
  setActiveView: (view) => set({ activeView: view }),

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
