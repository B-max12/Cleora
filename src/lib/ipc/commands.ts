import { invoke } from '@tauri-apps/api/core';
import type {
  AllowlistedActionSpec,
  CleanupExecutionSummary,
  CleanupPlan,
  CompressionResult,
  CompressionScanReport,
  CustomLockRecord,
  DedupLinkResult,
  DeepForensicsReport,
  DevEnvironmentItem,
  DuplicateGroup,
  ExternalDriveCatalogRecord,
  FileQuickPreview,
  FolderComparisonReport,
  FreezableProject,
  FreezeResult,
  FrozenProjectRecord,
  HistoryData,
  InstalledSoftware,
  JournalEntry,
  LowDiskAlert,
  MoveResult,
  PerceptualPhotoGroup,
  PlanItem,
  PrivacyAuditReport,
  ScanResult,
  ScheduleSettings,
  SimilarFileGroup,
  SmartDriveReport,
  StartupEntry,
  StorageIntelligenceReport,
  StorageSnapshotRecord,
  Suggestion,
  SystemAuditReport,
  SystemHealthReport,
  SystemOverview,
  ThawResult,
  ToolExecutionResult,
  TraySummary,
  UpdateCheckResult,
  VerifiedUpdateArtifact,
  VolumeInfo,
  WorktreeScanReport,
} from './types';

// Detect if running inside Tauri
export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export async function apiGetSystemOverview(): Promise<SystemOverview> {
  if (!isTauri) {
    return {
      app_name: 'Cleora',
      app_version: '0.5.0',
      os_name: 'linux',
      detected_os_label: 'Linux',
      detected_package_managers: ['Pacman', 'Flatpak'],
      home_dir: '/home/user',
      volumes_count: 2,
      db_status: 'online',
    };
  }
  return await invoke<SystemOverview>('get_system_overview');
}

export async function apiListVolumes(): Promise<VolumeInfo[]> {
  if (!isTauri) {
    return [
      {
        id: '/',
        display_name: 'System Root (/)',
        mount_point: '/',
        fs_type: 'ext4',
        capacity_bytes: 117_000_000_000,
        available_bytes: 16_000_000_000,
        is_removable: false,
        is_network: false,
        storage_type: 'NVMe SSD',
        is_read_only: false,
      },
      {
        id: '/mnt/hdd',
        display_name: 'Secondary Drive (/mnt/hdd)',
        mount_point: '/mnt/hdd',
        fs_type: 'ext4',
        capacity_bytes: 490_000_000_000,
        available_bytes: 323_000_000_000,
        is_removable: false,
        is_network: false,
        storage_type: 'Internal HDD',
        is_read_only: false,
      },
    ];
  }
  return await invoke<VolumeInfo[]>('list_volumes');
}

export async function apiGetSmartDriveReport(
  minFreePercent = 15,
  minFreeGb = 10,
  allowRemovable = false
): Promise<SmartDriveReport> {
  if (!isTauri) {
    return {
      generated_at: new Date().toISOString(),
      policy: {
        min_free_percent: minFreePercent,
        min_free_bytes: minFreeGb * 1_073_741_824,
        allow_removable_destinations: allowRemovable,
      },
      system_drive_mount: '/',
      system_drive_free_percent: 14,
      system_drive_low_space: true,
      drives: [],
      user_folders: [],
      recommendations: [],
      total_relocatable_bytes: 0,
    };
  }
  return await invoke<SmartDriveReport>('get_smart_drive_report', {
    minFreePercent,
    minFreeGb,
    allowRemovable,
  });
}

export async function apiCheckLowDiskSpace(): Promise<LowDiskAlert> {
  if (!isTauri) {
    return {
      has_low_disk: false,
      mount_point: '',
      available_bytes: 0,
      capacity_bytes: 0,
      free_percent: 100,
    };
  }
  return await invoke<LowDiskAlert>('check_low_disk_space');
}

export async function apiListAllowlistedActions(): Promise<AllowlistedActionSpec[]> {
  if (!isTauri) {
    return [];
  }
  return await invoke<AllowlistedActionSpec[]>('list_allowlisted_actions');
}

export async function apiGetSystemAudit(
  extraPath?: string,
  forceRefresh = false
): Promise<SystemAuditReport> {
  if (!isTauri) {
    return {
      detected_os_label: 'Linux',
      detected_package_managers: ['Pacman', 'Flatpak'],
      home_dir: '/home/user',
      generated_at: new Date().toISOString(),
      space_hogs: [
        {
          id: 'desktop',
          location: '/home/user/Desktop',
          size_bytes: 24_000_000_000,
          what_it_is: 'Your Desktop folder containing large files, archives, and active projects',
          tier: 'inspect',
          safety_badge: 'Review Your Files',
          requires_root: false,
          commands: ['du -sh ~/Desktop/* | sort -hr | head -10'],
          estimated_reclaim_bytes: 0,
        },
        {
          id: 'gradle',
          location: '/home/user/.gradle',
          size_bytes: 13_000_000_000,
          what_it_is: 'Gradle build caches and downloaded wrapper distributions',
          tier: 'immediate',
          safety_badge: 'Safe Cache Clean',
          action_id: 'gradle-cache-clean',
          action_label: 'Clean Gradle Caches',
          requires_root: false,
          commands: ['rm -rf ~/.gradle/caches/'],
          estimated_reclaim_bytes: 11_000_000_000,
        },
        {
          id: 'flatpak-sys',
          location: '/var/lib/flatpak',
          size_bytes: 9_600_000_000,
          what_it_is: 'Flatpak application runtimes and shared system data',
          tier: 'immediate',
          safety_badge: 'Safe Tool Clean',
          action_id: 'flatpak-unused',
          action_label: 'Remove Unused Runtimes',
          requires_root: false,
          commands: ['flatpak uninstall --unused'],
          estimated_reclaim_bytes: 2_800_000_000,
        },
        {
          id: 'pacman-cache',
          location: '/var/cache/pacman',
          size_bytes: 2_800_000_000,
          what_it_is: 'Cached system package files managed by Pacman',
          tier: 'immediate',
          safety_badge: 'Safe Admin Clean',
          action_id: 'pacman-clean',
          action_label: 'Clean Pacman Cache',
          requires_root: true,
          commands: ['sudo pacman -Sc'],
          estimated_reclaim_bytes: 2_500_000_000,
        },
        {
          id: 'general-cache',
          location: '/home/user/.cache',
          size_bytes: 2_800_000_000,
          what_it_is: 'General application caches for browsers, pip, npm, and thumbnails',
          tier: 'immediate',
          safety_badge: 'Safe Cache Clean',
          action_id: 'user-cache-clean',
          action_label: 'Clean App Caches',
          requires_root: false,
          commands: ['rm -rf ~/.cache/google-chrome ~/.cache/mozilla ~/.cache/pip ~/.cache/npm'],
          estimated_reclaim_bytes: 2_400_000_000,
        },
      ],
      move_suggestions: [
        {
          id: 'move-android',
          title: 'Move Android SDK',
          source_path: '/home/user/Android',
          target_drive: '/mnt/hdd',
          target_free_bytes: 323_000_000_000,
          target_path: '/mnt/hdd/Android',
          size_bytes: 4_100_000_000,
          commands: ['mv ~/Android /mnt/hdd/Android', 'ln -s /mnt/hdd/Android ~/Android'],
        },
        {
          id: 'move-gradle',
          title: 'Move Gradle cache',
          source_path: '/home/user/.gradle',
          target_drive: '/mnt/hdd',
          target_free_bytes: 323_000_000_000,
          target_path: '/mnt/hdd/.gradle',
          size_bytes: 13_000_000_000,
          commands: ['mv ~/.gradle /mnt/hdd/.gradle', 'ln -s /mnt/hdd/.gradle ~/.gradle'],
        },
      ],
      existing_symlinks: [],
      desktop_downloads_items: [
        {
          path: '/home/user/Desktop/old_backup_2025.zip',
          name: 'old_backup_2025.zip',
          parent_folder: 'Desktop',
          is_dir: false,
          size_bytes: 4_800_000_000,
          days_untouched: 210,
          is_installer_or_archive: true,
          badge: 'Installer / Archive',
        },
        {
          path: '/home/user/Downloads/ubuntu-24.04-desktop-amd64.iso',
          name: 'ubuntu-24.04-desktop-amd64.iso',
          parent_folder: 'Downloads',
          is_dir: false,
          size_bytes: 5_200_000_000,
          days_untouched: 190,
          is_installer_or_archive: true,
          badge: 'Installer / Archive',
        },
      ],
      quick_win_script: [
        '# Cleora Quick Win Script (Safe to run)',
        'sudo pacman -Sc',
        'flatpak uninstall --unused',
        'rm -rf ~/.gradle/caches/*',
        'rm -rf ~/.cache/*',
        'sudo journalctl --vacuum-time=2weeks',
      ].join('\n'),
      quick_win_estimated_bytes: 19_420_000_000,
    };
  }
  return await invoke<SystemAuditReport>('get_system_audit', {
    extraPath: extraPath ?? null,
    forceRefresh,
  });
}

export async function apiRunToolAction(actionId: string): Promise<ToolExecutionResult> {
  if (!isTauri) {
    await new Promise((r) => setTimeout(r, 600));
    return {
      action_id: actionId,
      command_display: `Simulated ${actionId}`,
      succeeded: true,
      stdout: `Completed safe cleanup action: ${actionId}`,
      stderr: '',
      bytes_freed: 1_200_000_000,
    };
  }
  return await invoke<ToolExecutionResult>('run_tool_action', { actionId });
}

export async function apiMoveFolderToDrive(
  sourcePath: string,
  targetPath: string
): Promise<MoveResult> {
  if (!isTauri) {
    await new Promise((r) => setTimeout(r, 800));
    return {
      source_path: sourcePath,
      target_path: targetPath,
      bytes_moved: 4_100_000_000,
      files_copied: 1420,
      backup_trashed: true,
    };
  }
  return await invoke<MoveResult>('move_folder_to_drive', { sourcePath, targetPath });
}

export async function apiUndoMoveFolder(symlinkPath: string): Promise<MoveResult> {
  if (!isTauri) {
    await new Promise((r) => setTimeout(r, 800));
    return {
      source_path: '/mnt/hdd/Android',
      target_path: symlinkPath,
      bytes_moved: 4_100_000_000,
      files_copied: 1420,
      backup_trashed: true,
    };
  }
  return await invoke<MoveResult>('undo_move_folder', { symlinkPath });
}

export async function apiGetScheduleSettings(): Promise<ScheduleSettings> {
  if (!isTauri) {
    return {
      enabled: false,
      frequency_days: 7,
      last_reclaimed_bytes: 0,
    };
  }
  return await invoke<ScheduleSettings>('get_schedule_settings');
}

export async function apiSetScheduleSettings(
  enabled: boolean,
  frequencyDays: number
): Promise<ScheduleSettings> {
  if (!isTauri) {
    return {
      enabled,
      frequency_days: frequencyDays,
      last_reclaimed_bytes: 0,
    };
  }
  return await invoke<ScheduleSettings>('set_schedule_settings', {
    enabled,
    frequencyDays,
  });
}

export async function apiRunScheduledCleanupNow(): Promise<ScheduleSettings> {
  if (!isTauri) {
    return {
      enabled: true,
      frequency_days: 7,
      last_run_at: new Date().toISOString(),
      last_reclaimed_bytes: 1_450_000_000,
    };
  }
  return await invoke<ScheduleSettings>('run_scheduled_cleanup_now');
}

export async function apiStartScan(
  path: string,
  mode = 'quick',
  crossMountBoundary = false,
  foldSmallFiles = true
): Promise<ScanResult> {
  if (!isTauri) {
    await new Promise((r) => setTimeout(r, 600));
    const base = path.replace(/\/$/, '') || '/home/user';
    const d180 = new Date(Date.now() - 180 * 86400000).toISOString();
    const d95 = new Date(Date.now() - 95 * 86400000).toISOString();
    const d12 = new Date(Date.now() - 12 * 86400000).toISOString();
    const d2 = new Date(Date.now() - 2 * 86400000).toISOString();
    return {
      scan_id: 'mock-scan-1',
      entries: [
        { path: base, is_dir: true, is_symlink: false, size_bytes: 18_420_000_000, logical_bytes: 19_200_000_000, folded_file_count: 148, modified_at: d2, is_protected: false },
        { path: `${base}/Projects`, is_dir: true, is_symlink: false, size_bytes: 7_450_000_000, folded_file_count: 640, modified_at: d2, is_protected: false },
        { path: `${base}/Projects/cleora-app`, is_dir: true, is_symlink: false, size_bytes: 4_850_000_000, modified_at: d2, is_protected: false },
        { path: `${base}/Projects/cleora-app/target`, is_dir: true, is_symlink: false, size_bytes: 3_620_000_000, folded_file_count: 312, modified_at: d95, is_protected: false },
        { path: `${base}/Projects/cleora-app/target/release`, is_dir: true, is_symlink: false, size_bytes: 2_180_000_000, modified_at: d95, is_protected: false },
        { path: `${base}/Projects/cleora-app/target/release/deps.rlib`, is_dir: false, is_symlink: false, size_bytes: 1_450_000_000, modified_at: d95, is_protected: false },
        { path: `${base}/Projects/cleora-app/node_modules`, is_dir: true, is_symlink: false, size_bytes: 1_230_000_000, folded_file_count: 4200, modified_at: d12, is_protected: false },
        { path: `${base}/Projects/web-portal`, is_dir: true, is_symlink: false, size_bytes: 2_600_000_000, modified_at: d180, is_protected: false },
        { path: `${base}/Projects/web-portal/.next`, is_dir: true, is_symlink: false, size_bytes: 1_940_000_000, folded_file_count: 890, modified_at: d180, is_protected: false },
        { path: `${base}/VMs`, is_dir: true, is_symlink: false, size_bytes: 5_240_000_000, modified_at: d180, is_protected: false },
        { path: `${base}/VMs/ubuntu-dev.qcow2`, is_dir: false, is_symlink: false, size_bytes: 5_240_000_000, logical_bytes: 6_100_000_000, modified_at: d180, is_protected: false },
        { path: `${base}/Backups`, is_dir: true, is_symlink: false, size_bytes: 3_680_000_000, modified_at: d95, is_protected: false },
        { path: `${base}/Backups/production_dump.sql`, is_dir: false, is_symlink: false, size_bytes: 3_680_000_000, modified_at: d95, is_protected: false },
        { path: `${base}/Downloads`, is_dir: true, is_symlink: false, size_bytes: 2_050_000_000, modified_at: d180, is_protected: false },
        { path: `${base}/Downloads/archlinux-2026.iso`, is_dir: false, is_symlink: false, size_bytes: 1_320_000_000, modified_at: d180, is_protected: false },
        { path: `${base}/Downloads/demo_recording.mp4`, is_dir: false, is_symlink: false, size_bytes: 730_000_000, modified_at: d12, is_protected: false },
      ],
      total_files: 6840,
      total_bytes: 18_420_000_000,
      total_logical_bytes: 19_200_000_000,
      skipped_count: 4,
      error_count: 0,
      folded_small_files_count: 6190,
      hardlinks_deduped_count: 18,
      dataless_skipped_count: 0,
    };
  }
  return await invoke<ScanResult>('start_scan', {
    path,
    mode,
    crossMountBoundary,
    foldSmallFiles,
  });
}

export async function apiCancelScan(): Promise<boolean> {
  if (!isTauri) return true;
  return await invoke<boolean>('cancel_scan');
}

export async function apiListSuggestions(): Promise<Suggestion[]> {
  if (!isTauri) {
    return [
      {
        id: 'sug-2',
        title: 'Rust Build Output (Cleora)',
        path: '/mnt/hdd/Projects/Cleora/target',
        category: 'rust',
        risk: 'r2_moderate',
        logical_bytes: 1_200_000_000,
        explanation:
          "Rust Build Output inside 'Cleora' — safe to remove and re-create when needed.",
        rebuild_hint: 'Rebuildable with `cargo build`. Recompilation takes time.',
        evidence: ["Matches 'target' with Cargo.toml present"],
        days_inactive: 120,
        is_stale: true,
      },
      {
        id: 'sug-1',
        title: 'Node.js Dependencies (Cleora)',
        path: '/mnt/hdd/Projects/Cleora/node_modules',
        category: 'node',
        risk: 'r2_moderate',
        logical_bytes: 450_000_000,
        explanation:
          "Node.js Dependencies inside 'Cleora' — safe to remove and re-create when needed.",
        rebuild_hint: 'Reinstallable with `pnpm install`. Requires network connectivity.',
        evidence: ["Matches 'node_modules' with package.json present"],
        days_inactive: 2,
        is_stale: false,
      },
    ];
  }
  return await invoke<Suggestion[]>('list_suggestions');
}

export async function apiListDuplicates(): Promise<DuplicateGroup[]> {
  if (!isTauri) {
    return [
      {
        digest: 'a8f5f167f44f4964e6c998dee827110c',
        size_bytes: 52_428_800,
        file_paths: [
          '/home/user/Downloads/dataset_archive.tar.gz',
          '/home/user/Desktop/dataset_archive_copy.tar.gz',
        ],
        primary_copy_to_keep: '/home/user/Downloads/dataset_archive.tar.gz',
      },
    ];
  }
  return await invoke<DuplicateGroup[]>('list_duplicates');
}

export async function apiListSimilarDuplicates(): Promise<SimilarFileGroup[]> {
  if (!isTauri) {
    return [];
  }
  return await invoke<SimilarFileGroup[]>('list_similar_duplicates');
}

export async function apiPreviewCleanupPlan(items: PlanItem[]): Promise<CleanupPlan> {
  if (!isTauri) {
    const total = items.reduce((a, b) => a + b.size_bytes, 0);
    return {
      plan_id: 'mock-plan',
      items,
      deduplicated_items_count: items.length,
      total_logical_bytes: total,
      requires_confirmation: true,
    };
  }
  return await invoke<CleanupPlan>('preview_cleanup_plan', { items });
}

export async function apiExecuteCleanupPlan(
  items: PlanItem[]
): Promise<CleanupExecutionSummary> {
  if (!isTauri) {
    await new Promise((r) => setTimeout(r, 800));
    return {
      operation_id: 'mock-op',
      items: items.map((i) => ({
        original_path: i.path,
        trash_path: `/home/user/.local/share/Trash/files/${i.candidate_id}`,
        size_bytes: i.size_bytes,
        state: 'completed',
      })),
      items_succeeded: items.length,
      items_failed: 0,
      items_skipped: 0,
      total_bytes_affected: items.reduce((a, b) => a + b.size_bytes, 0),
    };
  }
  return await invoke<CleanupExecutionSummary>('execute_cleanup_plan', { items });
}

export async function apiRestoreItem(
  source: string,
  target: string,
  allowAlternative = true
): Promise<string> {
  if (!isTauri) return target;
  return await invoke<string>('restore_item', { source, target, allowAlternative });
}

export async function apiListSoftware(): Promise<InstalledSoftware[]> {
  if (!isTauri) {
    return [
      {
        id: 'org.mozilla.firefox',
        display_name: 'Firefox Web Browser',
        package_name: 'org mozilla firefox',
        publisher: 'Mozilla Corporation',
        version: '135.0',
        source: 'Flatpak App',
        uninstall_supported: true,
        estimated_size_bytes: 285_000_000,
        user_data_bytes: 120_000_000,
        total_footprint_bytes: 405_000_000,
        associated_paths: [
          {
            path: '/home/user/.var/app/org.mozilla.firefox',
            kind: 'Sandbox Data and Cache',
            size_bytes: 120_000_000,
          },
        ],
        uninstall_command: 'flatpak uninstall org.mozilla.firefox',
        complete_uninstall_command:
          'flatpak uninstall --delete-data org.mozilla.firefox && flatpak uninstall --unused',
        uninstall_steps: [
          'Uninstall Firefox Web Browser and remove its Flatpak sandbox data',
          'Remove unused shared Flatpak runtimes to free extra space',
        ],
      },
      {
        id: 'code',
        display_name: 'Visual Studio Code',
        package_name: 'code',
        publisher: 'Open Source build of Visual Studio Code editor',
        version: '1.138.0',
        source: 'System Package',
        uninstall_supported: true,
        estimated_size_bytes: 804_000_000,
        user_data_bytes: 215_000_000,
        total_footprint_bytes: 1_019_000_000,
        associated_paths: [
          {
            path: '/home/user/.config/Code',
            kind: 'User Config',
            size_bytes: 215_000_000,
          },
        ],
        uninstall_command: 'sudo pacman -Rns code',
        complete_uninstall_command: 'sudo pacman -Rns code && rm -rf "/home/user/.config/Code"',
        uninstall_steps: [
          'Remove package code and its unused dependencies using Pacman',
          'Clean associated user configuration and cache folders from your Home directory',
        ],
      },
    ];
  }
  return await invoke<InstalledSoftware[]>('list_software');
}

export async function apiUninstallSoftware(appId: string, source: string): Promise<string> {
  if (!isTauri) {
    return `Simulated uninstall for ${appId}`;
  }
  return await invoke<string>('open_uninstaller', { appId, source });
}

export async function apiPickDirectory(): Promise<string | null> {
  if (!isTauri) {
    return '/mnt/hdd/Projects/Cleora';
  }
  return await invoke<string | null>('pick_directory');
}

export async function apiRevealPath(path: string): Promise<void> {
  if (!isTauri) {
    console.log('[Mock Reveal in File Manager]', path);
    return;
  }
  return await invoke<void>('reveal_path', { path });
}

export async function apiGetHistory(): Promise<HistoryData> {
  if (!isTauri) {
    return {
      sessions: [
        {
          id: 'mock-session-1',
          mode: 'quick',
          status: 'completed',
          started_at: new Date(Date.now() - 3600000).toISOString(),
          ended_at: new Date(Date.now() - 3590000).toISOString(),
          files_seen: 1420,
          bytes_seen: 1_650_000_000,
          skipped_count: 3,
          error_count: 0,
        },
      ],
      operations: [
        {
          id: 'mock-op-1',
          created_at: new Date(Date.now() - 1800000).toISOString(),
          kind: 'trash',
          state: 'completed',
          estimate_bytes: 450_000_000,
          observed_delta_bytes: 450_000_000,
          items_count: 2,
        },
      ],
    };
  }
  return await invoke<HistoryData>('get_history');
}

export async function apiGetStorageIntelligence(
  path: string
): Promise<StorageIntelligenceReport> {
  if (!isTauri) {
    return {
      root_path: path,
      total_files: 0,
      total_bytes: 0,
      file_types: [],
      file_ages: [],
      largest_files: [],
      empty_folders: [],
    };
  }
  return await invoke<StorageIntelligenceReport>('get_storage_intelligence', { path });
}

export async function apiGetSystemHealth(): Promise<SystemHealthReport> {
  if (!isTauri) {
    return {
      os_label: 'Linux',
      architecture: 'x86_64',
      hostname: 'localhost',
      cpu_model: 'Browser Preview Mode',
      cpu_cores: 4,
      memory_total_bytes: 16_000_000_000,
      memory_available_bytes: 8_000_000_000,
      memory_used_bytes: 8_000_000_000,
      uptime_seconds: 3600,
      battery_status: 'Unsupported',
      thermal_status: 'Unsupported',
      smart_support_note: 'Available in desktop app.',
    };
  }
  return await invoke<SystemHealthReport>('get_system_health');
}

export async function apiListOperationJournal(): Promise<JournalEntry[]> {
  if (!isTauri) {
    return [];
  }
  return await invoke<JournalEntry[]>('list_operation_journal');
}

export async function apiAnalyzeDeveloperEnvironments(
  projectRoot?: string
): Promise<DevEnvironmentItem[]> {
  if (!isTauri) {
    return [];
  }
  return await invoke<DevEnvironmentItem[]>('analyze_developer_environments', { projectRoot });
}

export async function apiExportLocalReport(
  format: 'html' | 'csv',
  redactPaths: boolean
): Promise<string> {
  if (!isTauri) {
    return format === 'csv' ? 'Section,Name,Location\n' : '<html><body>Cleora Report</body></html>';
  }
  return await invoke<string>('export_local_report', { format, redactPaths });
}

export async function apiGetPrivacyAudit(): Promise<PrivacyAuditReport> {
  if (!isTauri) {
    return {
      telemetry_status: 'Zero Telemetry (100% Local Processing)',
      offline_mode: true,
      browser_caches: [],
      protected_credentials: [],
      secure_deletion_guidance:
        'Use full disk encryption for sensitive data on SSDs and copy on write filesystems.',
    };
  }
  return await invoke<PrivacyAuditReport>('get_privacy_audit');
}

export async function apiListStartupItems(): Promise<StartupEntry[]> {
  if (!isTauri) {
    return [];
  }
  return await invoke<StartupEntry[]>('list_startup_items');
}

export async function apiCompareFolders(
  leftPath: string,
  rightPath: string
): Promise<FolderComparisonReport> {
  if (!isTauri) {
    return {
      left_path: leftPath,
      right_path: rightPath,
      left_files: 0,
      right_files: 0,
      left_bytes: 0,
      right_bytes: 0,
      only_in_left_count: 0,
      only_in_right_count: 0,
      common_relative_count: 0,
    };
  }
  return await invoke<FolderComparisonReport>('compare_folders', { leftPath, rightPath });
}

export async function apiRecordAndListStorageSnapshots(): Promise<StorageSnapshotRecord[]> {
  if (!isTauri) {
    return [];
  }
  return await invoke<StorageSnapshotRecord[]>('record_and_list_storage_snapshots');
}

export async function apiScanCompressibleFiles(
  path: string,
  minSizeMb = 1
): Promise<CompressionScanReport> {
  if (!isTauri) {
    return {
      scanned_root: path || '/home/user',
      total_files_checked: 24,
      skipped_incompressible_count: 18,
      total_candidate_bytes: 5_840_000_000,
      total_estimated_savings_bytes: 4_120_000_000,
      os_transparent_supported: true,
      os_transparent_label: 'Linux Btrfs Transparent Zstd',
      candidates: [
        {
          path: '/home/user/Backups/production_dump.sql',
          name: 'production_dump.sql',
          extension: 'sql',
          size_bytes: 3_400_000_000,
          entropy_bits_per_byte: 3.42,
          estimated_savings_bytes: 2_680_000_000,
          estimated_savings_pct: 79,
          sparse_zero_bytes: 0,
          recommended_method: 'zst_archive',
          explanation:
            'Low entropy (3.42/8.0 bits/byte) — Zstandard can shrink this file by ~79% with 100% BLAKE3-verified bit-exact recovery.',
          is_dir: false,
        },
        {
          path: '/home/user/VMs/ubuntu-dev.qcow2',
          name: 'ubuntu-dev.qcow2',
          extension: 'qcow2',
          size_bytes: 2_440_000_000,
          entropy_bits_per_byte: 2.15,
          estimated_savings_bytes: 1_440_000_000,
          estimated_savings_pct: 59,
          sparse_zero_bytes: 1_440_000_000,
          recommended_method: 'sparse_punch',
          explanation:
            'Virtual disk image contains empty zero blocks that can be reclaimed in-place without changing a single byte.',
          is_dir: false,
        },
      ],
    };
  }
  return await invoke<CompressionScanReport>('scan_compressible_files', {
    path,
    minSizeMb,
  });
}

export async function apiCompressFileLossless(
  path: string,
  method: string,
  level = 6
): Promise<CompressionResult> {
  if (!isTauri) {
    return {
      original_path: path,
      output_path: method === 'zst_archive' ? `${path}.zst` : path,
      method,
      original_bytes: 3_400_000_000,
      compressed_bytes: 720_000_000,
      bytes_saved: 2_680_000_000,
      verified_blake3: '9f8e7d6c5b4a3210fedcba9876543210',
      original_trashed: method === 'zst_archive',
      note: '100% lossless BLAKE3-verified compression complete.',
    };
  }
  return await invoke<CompressionResult>('compress_file_lossless', {
    path,
    method,
    level,
  });
}

export async function apiDecompressFileLossless(
  zstPath: string
): Promise<CompressionResult> {
  if (!isTauri) {
    return {
      original_path: zstPath,
      output_path: zstPath.replace(/\.zst$/, ''),
      method: 'decompress_zst',
      original_bytes: 720_000_000,
      compressed_bytes: 3_400_000_000,
      bytes_saved: 0,
      verified_blake3: '9f8e7d6c5b4a3210fedcba9876543210',
      original_trashed: true,
      note: 'Restored bit-for-bit to original uncompressed form.',
    };
  }
  return await invoke<CompressionResult>('decompress_file_lossless', { zstPath });
}

export async function apiDeduplicateKeepBoth(
  primaryPath: string,
  duplicatePath: string,
  allowHardlink = true
): Promise<DedupLinkResult> {
  if (!isTauri) {
    return {
      primary_path: primaryPath,
      duplicate_path: duplicatePath,
      mode: 'cow_reflink',
      bytes_saved: 52_428_800,
      verified_blake3: 'a8f5f167f44f4964e6c998dee827110c',
      note: 'Replaced duplicate with a Copy-on-Write Reflink: both paths remain usable while sharing disk blocks.',
    };
  }
  return await invoke<DedupLinkResult>('deduplicate_keep_both', {
    primaryPath,
    duplicatePath,
    allowHardlink,
  });
}

export async function apiDiscoverFreezableProjects(
  rootPath?: string
): Promise<FreezableProject[]> {
  if (!isTauri) {
    return [
      {
        name: 'legacy-dashboard-2024',
        path: '/home/user/Projects/legacy-dashboard-2024',
        ecosystem: 'Node.js / JS',
        total_bytes: 1_850_000_000,
        strippable_cache_bytes: 1_720_000_000,
        estimated_archive_bytes: 42_000_000,
        days_since_modified: 184,
        is_recently_active: false,
        has_uncommitted_git: false,
        strippable_dirs: ['node_modules', '.next'],
      },
    ];
  }
  return await invoke<FreezableProject[]>('discover_freezable_projects', {
    rootPath: rootPath || null,
  });
}

export async function apiFreezeProjectFolder(
  projectPath: string
): Promise<FreezeResult> {
  if (!isTauri) {
    return {
      id: 'mock-freeze-1',
      name: 'legacy-dashboard-2024',
      original_path: projectPath,
      archive_path: '/home/user/.local/share/cleora/frozen_projects/legacy-dashboard-2024.cleora.tar.zst',
      original_bytes: 1_850_000_000,
      archive_bytes: 42_000_000,
      bytes_saved: 1_808_000_000,
      stripped_caches: ['node_modules', '.next'],
      blake3_hash: 'abcd1234',
      original_trashed: true,
    };
  }
  return await invoke<FreezeResult>('freeze_project_folder', { projectPath });
}

export async function apiThawProjectFolder(
  id: string,
  archivePath: string,
  restoreParent: string
): Promise<ThawResult> {
  if (!isTauri) {
    return {
      archive_path: archivePath,
      restored_path: `${restoreParent}/legacy-dashboard-2024`,
      files_restored: 48,
      bytes_restored: 130_000_000,
    };
  }
  return await invoke<ThawResult>('thaw_project_folder', {
    id,
    archivePath,
    restoreParent,
  });
}

export async function apiListFrozenProjects(): Promise<FrozenProjectRecord[]> {
  if (!isTauri) {
    return [];
  }
  return await invoke<FrozenProjectRecord[]>('list_frozen_projects');
}

export async function apiGetDeepForensics(): Promise<DeepForensicsReport> {
  if (!isTauri) {
    return {
      ai_models: [
        {
          id: 'ai-1',
          provider: 'Ollama',
          model_name: 'llama3.1:8b-instruct',
          path: '/home/user/.ollama/models/blobs/sha256-mock',
          size_bytes: 4_920_000_000,
          modified_days_ago: 42,
        },
        {
          id: 'ai-2',
          provider: 'HuggingFace',
          model_name: 'Qwen/Qwen2.5-Coder-7B',
          path: '/home/user/.cache/huggingface/hub/models--Qwen--Qwen2.5-Coder-7B',
          size_bytes: 14_200_000_000,
          modified_days_ago: 19,
        },
      ],
      total_ai_model_bytes: 19_120_000_000,
      orphan_items: [
        {
          id: 'orp-1',
          kind: 'incomplete_download',
          title: 'Incomplete Download: ubuntu-24.04.iso.crdownload',
          path: '/home/user/Downloads/ubuntu-24.04.iso.crdownload',
          size_bytes: 1_850_000_000,
          explanation: 'Unfinished browser download untouched for 14 days — safe to move to Trash.',
          safe_to_trash: true,
        },
      ],
      total_orphan_bytes: 1_850_000_000,
      growth_deltas: [
        {
          folder_path: '/home/user/.cache/huggingface',
          folder_name: 'huggingface',
          previous_bytes: 2_800_000_000,
          current_bytes: 14_200_000_000,
          delta_bytes: 11_400_000_000,
          previous_at: new Date(Date.now() - 7 * 86400000).toISOString(),
          current_at: new Date().toISOString(),
        },
      ],
    };
  }
  return await invoke<DeepForensicsReport>('get_deep_forensics');
}

export async function apiFindSimilarPhotos(
  path: string
): Promise<PerceptualPhotoGroup[]> {
  if (!isTauri) {
    return [];
  }
  return await invoke<PerceptualPhotoGroup[]>('find_similar_photos', { path });
}

export async function apiQuickPreviewFile(path: string): Promise<FileQuickPreview> {
  if (!isTauri) {
    return {
      path,
      name: path.split('/').pop() || path,
      kind: 'text',
      size_bytes: 2048,
      text_excerpt: '// Cleora Spacebar Quick Preview (offline preview)\n',
    };
  }
  return await invoke<FileQuickPreview>('quick_preview_file', { path });
}

export async function apiListCustomLocks(): Promise<CustomLockRecord[]> {
  if (!isTauri) return [];
  return await invoke<CustomLockRecord[]>('list_custom_locks');
}

export async function apiAddCustomLock(
  path: string,
  reason?: string
): Promise<CustomLockRecord[]> {
  if (!isTauri) {
    return [{ id: 'mock-lock', path, reason, created_at: new Date().toISOString() }];
  }
  return await invoke<CustomLockRecord[]>('add_custom_lock', {
    path,
    reason: reason || null,
  });
}

export async function apiRemoveCustomLock(id: string): Promise<CustomLockRecord[]> {
  if (!isTauri) return [];
  return await invoke<CustomLockRecord[]>('remove_custom_lock', { id });
}

export async function apiCatalogExternalDrive(
  mountPoint: string,
  volumeLabel: string
): Promise<ExternalDriveCatalogRecord[]> {
  if (!isTauri) {
    return [
      {
        id: 'ext-1',
        volume_label: volumeLabel,
        volume_mount: mountPoint,
        folder_path: `${mountPoint}/Backups`,
        size_bytes: 48_200_000_000,
        file_count: 1420,
        cataloged_at: new Date().toISOString(),
      },
    ];
  }
  return await invoke<ExternalDriveCatalogRecord[]>('catalog_external_drive', {
    mountPoint,
    volumeLabel,
  });
}

export async function apiSearchExternalDriveCatalog(
  query?: string
): Promise<ExternalDriveCatalogRecord[]> {
  if (!isTauri) return [];
  return await invoke<ExternalDriveCatalogRecord[]>('search_external_drive_catalog', {
    query: query || null,
  });
}

export async function apiScanGitWorktrees(
  rootPath?: string,
  checkGithubPrs = false
): Promise<WorktreeScanReport> {
  if (!isTauri) {
    return {
      scanned_root: rootPath || '/home/user/Projects',
      total_worktrees: 2,
      total_bytes: 3_420_000_000,
      safe_to_reclaim_bytes: 2_140_000_000,
      gh_cli_available: true,
      checked_github_prs: checkGithubPrs,
      worktrees: [
        {
          id: 'wt-1',
          name: 'cleora-feat-treemap',
          path: '/home/user/Projects/worktrees/cleora-feat-treemap',
          main_repo_path: '/home/user/Projects/Cleora',
          branch: 'feat/liquid-treemap',
          commit_short: 'a94c21e',
          size_bytes: 2_140_000_000,
          dirty_files_count: 0,
          has_upstream: true,
          unpushed_commits: 0,
          pr_state: checkGithubPrs ? 'MERGED' : undefined,
          pr_number: checkGithubPrs ? 42 : undefined,
          pr_title: checkGithubPrs ? 'feat: liquid glass treemap & 3D layer trail' : undefined,
          verdict: checkGithubPrs
            ? 'PR #42 merged & working tree clean — safe to remove or freeze'
            : 'Clean & pushed to remote — safe to freeze or remove',
          verdict_level: 'safe',
          is_linked_worktree: true,
        },
        {
          id: 'wt-2',
          name: 'cleora-agent-exp',
          path: '/home/user/Projects/worktrees/cleora-agent-exp',
          main_repo_path: '/home/user/Projects/Cleora',
          branch: 'exp/ai-refactor',
          commit_short: 'f2108bd',
          size_bytes: 1_280_000_000,
          dirty_files_count: 6,
          has_upstream: false,
          unpushed_commits: 2,
          verdict: 'Dirty working tree (6 uncommitted changes) — keep or freeze instead of deleting',
          verdict_level: 'keep',
          is_linked_worktree: true,
        },
      ],
    };
  }
  return await invoke<WorktreeScanReport>('scan_git_worktrees', {
    rootPath: rootPath || null,
    checkGithubPrs,
  });
}

export async function apiRemoveGitWorktree(worktreePath: string): Promise<string> {
  if (!isTauri) {
    return `Removed clean linked worktree ${worktreePath}`;
  }
  return await invoke<string>('remove_git_worktree', { worktreePath });
}

export async function apiGetAutostartEnabled(): Promise<boolean> {
  if (!isTauri) return false;
  return await invoke<boolean>('get_autostart_enabled');
}

export async function apiSetAutostartEnabled(enabled: boolean): Promise<boolean> {
  if (!isTauri) return enabled;
  return await invoke<boolean>('set_autostart_enabled', { enabled });
}

export async function apiCheckForUpdates(): Promise<UpdateCheckResult> {
  if (!isTauri) {
    return {
      current_version: '0.5.0',
      latest_version: '0.5.0',
      update_available: false,
      release_url: 'https://github.com/B-max12/Cleora/releases/latest',
      release_notes: 'You are running the latest Cleora v0.5.0 release.',
      published_at: new Date().toISOString(),
      source_channel: 'aurlabs_website',
      platform_key: 'linux-x86_64',
    };
  }
  return await invoke<UpdateCheckResult>('check_for_updates');
}

export async function apiDownloadVerifiedUpdate(params: {
  version: string;
  assetName: string;
  assetUrl: string;
  expectedSha256?: string;
  expectedSizeBytes?: number;
}): Promise<VerifiedUpdateArtifact> {
  if (!isTauri) {
    throw new Error('Verified installer downloads are available in the Cleora desktop app.');
  }
  return await invoke<VerifiedUpdateArtifact>('download_verified_update', {
    version: params.version,
    assetName: params.assetName,
    assetUrl: params.assetUrl,
    expectedSha256: params.expectedSha256 ?? null,
    expectedSizeBytes: params.expectedSizeBytes ?? null,
  });
}

export async function apiCancelUpdateDownload(): Promise<boolean> {
  if (!isTauri) return true;
  return await invoke<boolean>('cancel_update_download');
}

export async function apiVerifyCachedUpdateFile(
  filePath: string,
  expectedSha256?: string
): Promise<boolean> {
  if (!isTauri) return false;
  return await invoke<boolean>('verify_cached_update_file', {
    filePath,
    expectedSha256: expectedSha256 ?? null,
  });
}

export async function apiLaunchVerifiedUpdateInstaller(
  filePath: string,
  expectedSha256?: string
): Promise<string> {
  if (!isTauri) {
    throw new Error('Installer handoff is available in the Cleora desktop app.');
  }
  return await invoke<string>('launch_verified_update_installer', {
    filePath,
    expectedSha256: expectedSha256 ?? null,
  });
}

export async function apiOpenExternalUrl(url: string): Promise<void> {
  if (!isTauri) {
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
    return;
  }
  return await invoke<void>('open_external_url', { url });
}

export async function apiGetTraySummary(): Promise<TraySummary> {
  if (!isTauri) {
    return {
      app_version: '0.5.0',
      mount_point: '/',
      display_name: 'System Root (/)',
      capacity_bytes: 256_000_000_000,
      used_bytes: 184_000_000_000,
      available_bytes: 72_000_000_000,
      reclaimable_bytes: 19_420_000_000,
      autostart_enabled: false,
      volumes: [],
    };
  }
  return await invoke<TraySummary>('get_tray_summary');
}

export async function apiOpenMainWindow(view?: string): Promise<void> {
  if (!isTauri) return;
  return await invoke<void>('open_main_window', { view: view || null });
}
