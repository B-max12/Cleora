import React, { useEffect, useState } from 'react';
import { useAppStore } from '../../stores/appStore';
import { apiCheckLowDiskSpace, apiGetSystemOverview } from '../../lib/ipc/commands';
import { formatBytes, cleanDisplayText } from '../../lib/format/bytes';
import {
  Sun,
  Moon,
  FolderSearch,
  ShieldCheck,
  ClipboardCheck,
  AlertTriangle,
  Cpu,
} from 'lucide-react';

export const TopBar: React.FC = () => {
  const {
    activeView,
    uiMode,
    resolvedTheme,
    toggleTheme,
    setActiveView,
    isScanning,
    selectedPlanItems,
    lowDiskAlert,
    setLowDiskAlert,
    setHomeDir,
  } = useAppStore();

  const [osBadge, setOsBadge] = useState<string>('');

  useEffect(() => {
    apiGetSystemOverview()
      .then((ov) => {
        if (ov.home_dir) setHomeDir(ov.home_dir);
        if (ov.detected_os_label) {
          const mgrs = ov.detected_package_managers?.length
            ? ` | ${ov.detected_package_managers.join(', ')}`
            : '';
          setOsBadge(cleanDisplayText(`${ov.detected_os_label}${mgrs}`));
        }
      })
      .catch(() => {});
    apiCheckLowDiskSpace()
      .then(setLowDiskAlert)
      .catch(() => {});
  }, []);

  const titleMap: Record<string, string> = {
    overview: 'Home',
    drive_advisor: 'Move Folders to Another Drive',
    compressor: 'Lossless Space Compressor',
    analyze: 'Scan a Folder',
    scan_progress: 'Scanning Storage',
    explorer: 'Storage Map',
    recommendations: 'Clean Up Safe Junk & Caches',
    duplicates: 'Duplicate Files',
    developer: 'Developer Caches',
    applications: 'Installed Apps',
    system_health: 'System Health',
    privacy: 'Privacy & Protected Files',
    reports: 'Storage Reports',
    review_plan: 'Review Selected Items',
    action_progress: 'Cleanup Summary',
    recovery: 'Undo & History',
    history: 'Undo & History',
    settings: 'Settings',
    help: 'Help & Guide',
    onboarding: 'Welcome to Cleora',
  };

  return (
    <header className="h-16 px-6 border-b border-border bg-surface flex items-center justify-between gap-4 shrink-0 select-none">
      <div className="flex items-center gap-3 min-w-0">
        <h2 className="text-sm font-semibold text-text truncate">
          {titleMap[activeView] || 'Cleora'}
        </h2>
        <span className="text-xs text-text-muted px-2.5 py-0.5 rounded-md bg-surface-raised border border-border hidden sm:flex items-center gap-1.5 whitespace-nowrap shrink-0">
          <ShieldCheck className="w-3.5 h-3.5 text-success shrink-0" />
          <span>Safe Mode</span>
        </span>
        {uiMode === 'pro' && osBadge && (
          <span className="text-xs text-text-muted px-2.5 py-0.5 rounded-md bg-surface-raised border border-border hidden lg:flex items-center gap-1.5 whitespace-nowrap shrink-0">
            <Cpu className="w-3.5 h-3.5 text-accent shrink-0" />
            <span>{osBadge}</span>
          </span>
        )}
        {lowDiskAlert?.has_low_disk && (
          <button
            type="button"
            onClick={() => setActiveView('overview')}
            className="text-xs text-danger font-semibold px-2.5 py-0.5 rounded-md bg-danger/10 border border-danger/30 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              Low Disk on {lowDiskAlert.mount_point} ({formatBytes(lowDiskAlert.available_bytes)}{' '}
              free)
            </span>
          </button>
        )}
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        {selectedPlanItems.length > 0 && activeView !== 'review_plan' && (
          <button
            type="button"
            onClick={() => setActiveView('review_plan')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-success/15 border border-success/30 text-success text-xs font-semibold hover:bg-success/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Review Plan ({selectedPlanItems.length})</span>
          </button>
        )}

        {/* Scan Custom Folder Button */}
        {!isScanning && (
          <button
            type="button"
            onClick={() => setActiveView('analyze')}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-input bg-accent text-accent-contrast text-xs font-semibold shadow-sm hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderSearch className="w-3.5 h-3.5 shrink-0" />
            <span>Scan Folder</span>
          </button>
        )}

        {/* Theme Toggle Button */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle theme"
          className="w-8 h-8 rounded-input border border-border bg-surface-raised flex items-center justify-center text-text hover:text-accent transition-colors shrink-0 cursor-pointer"
        >
          {resolvedTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
};
