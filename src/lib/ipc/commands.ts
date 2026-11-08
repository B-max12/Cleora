import { invoke } from '@tauri-apps/api/core';
import type {
  CleanupExecutionSummary,
  CleanupPlan,
  DuplicateGroup,
  InstalledSoftware,
  HistoryData,
  PlanItem,
  ScanResult,
  Suggestion,
  SystemOverview,
  VolumeInfo,
} from './types';

// Detect if running inside Tauri
const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export async function apiGetSystemOverview(): Promise<SystemOverview> {
  if (!isTauri) {
    return {
      app_name: 'HeadCleaner (Web Preview)',
      app_version: '0.1.0',
      os_name: 'linux',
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
        capacity_bytes: 512_000_000_000,
        available_bytes: 184_000_000_000,
        is_removable: false,
        is_network: false,
      },
      {
        id: '/mnt/hdd',
        display_name: 'Secondary Storage (/mnt/hdd)',
        mount_point: '/mnt/hdd',
        fs_type: 'ext4',
        capacity_bytes: 2_000_000_000_000,
        available_bytes: 750_000_000_000,
        is_removable: false,
        is_network: false,
      },
    ];
  }
  return await invoke<VolumeInfo[]>('list_volumes');
}

export async function apiStartScan(path: string, mode = 'quick'): Promise<ScanResult> {
  if (!isTauri) {
    // Simulated browser response
    await new Promise((r) => setTimeout(r, 1200));
    return {
      scan_id: 'mock-scan-1',
      entries: [
        { path: `${path}/src`, is_dir: true, is_symlink: false, size_bytes: 4096, is_protected: false },
        { path: `${path}/node_modules`, is_dir: true, is_symlink: false, size_bytes: 450_000_000, is_protected: false },
        { path: `${path}/target`, is_dir: true, is_symlink: false, size_bytes: 1_200_000_000, is_protected: false },
      ],
      total_files: 1420,
      total_bytes: 1_650_000_000,
      skipped_count: 3,
      error_count: 0,
    };
  }
  return await invoke<ScanResult>('start_scan', { path, mode });
}

export async function apiCancelScan(): Promise<boolean> {
  if (!isTauri) return true;
  return await invoke<boolean>('cancel_scan');
}

export async function apiListSuggestions(): Promise<Suggestion[]> {
  if (!isTauri) {
    return [
      {
        id: 'sug-1',
        title: 'Node.js Dependencies',
        path: '/mnt/hdd/Projects/Cleora/node_modules',
        category: 'node',
        risk: 'r2_moderate',
        logical_bytes: 450_000_000,
        explanation: 'Installed node_modules packages for development dependencies',
        rebuild_hint: 'Reinstallable with `pnpm install`. Requires network connectivity.',
        evidence: ["Matches 'node_modules' with package.json present"],
      },
      {
        id: 'sug-2',
        title: 'Rust Build Output',
        path: '/mnt/hdd/Projects/Cleora/target',
        category: 'rust',
        risk: 'r2_moderate',
        logical_bytes: 1_200_000_000,
        explanation: 'Compiled binaries and intermediate object files from cargo build',
        rebuild_hint: 'Rebuildable with `cargo build`. Takes CPU time.',
        evidence: ["Matches 'target' with Cargo.toml present"],
      },
    ];
  }
  return await invoke<Suggestion[]>('list_suggestions');
}

export async function apiListDuplicates(): Promise<DuplicateGroup[]> {
  if (!isTauri) {
    return [
      {
        digest: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        size_bytes: 124_000_000,
        file_paths: [
          '/mnt/hdd/Downloads/dataset_v1.tar.gz',
          '/mnt/hdd/Backups/dataset_v1.tar.gz',
        ],
        primary_copy_to_keep: '/mnt/hdd/Backups/dataset_v1.tar.gz',
      },
    ];
  }
  return await invoke<DuplicateGroup[]>('list_duplicates');
}

export async function apiPreviewCleanupPlan(items: PlanItem[]): Promise<CleanupPlan> {
  if (!isTauri) {
    const total = items.reduce((acc, i) => acc + i.size_bytes, 0);
    return {
      plan_id: 'mock-plan-1',
      items,
      total_logical_bytes: total,
      estimated_reclaimable_bytes: total,
      blocked_items: [],
    };
  }
  return await invoke<CleanupPlan>('preview_cleanup_plan', { items });
}

export async function apiExecuteCleanupPlan(items: PlanItem[]): Promise<CleanupExecutionSummary> {
  if (!isTauri) {
    return {
      operation_id: 'mock-op-1',
      items: items.map((i) => ({
        candidate_id: i.candidate_id,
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

export async function apiRestoreItem(source: string, target: string, allowAlternative = true): Promise<string> {
  if (!isTauri) return target;
  return await invoke<string>('restore_item', { source, target, allowAlternative });
}

export async function apiListSoftware(): Promise<InstalledSoftware[]> {
  if (!isTauri) {
    return [
      {
        id: 'org.mozilla.firefox',
        display_name: 'Firefox Web Browser',
        publisher: 'Mozilla Corporation',
        version: '135.0',
        source: 'desktop_entry',
        uninstall_supported: true,
      },
      {
        id: 'com.visualstudio.code',
        display_name: 'Visual Studio Code',
        publisher: 'Microsoft',
        version: '1.97.2',
        source: 'desktop_entry',
        uninstall_supported: true,
      },
    ];
  }
  return await invoke<InstalledSoftware[]>('list_software');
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


