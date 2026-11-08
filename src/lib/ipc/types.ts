export type RiskLevel = 'r0_protected' | 'r1_low' | 'r2_moderate' | 'r3_high' | 'r4_special';

export interface VolumeInfo {
  id: string;
  display_name: string;
  mount_point: string;
  fs_type: string;
  capacity_bytes: number;
  available_bytes: number;
  is_removable: boolean;
  is_network: boolean;
}

export interface SystemOverview {
  app_name: string;
  app_version: string;
  os_name: string;
  volumes_count: number;
  db_status: string;
}

export interface ScannedEntry {
  path: string;
  is_dir: boolean;
  is_symlink: boolean;
  size_bytes: number;
  modified_at?: string;
  is_protected: boolean;
}

export interface ScanProgress {
  scan_id: string;
  stage: string;
  files_seen: number;
  bytes_indexed: number;
  skipped_count: number;
  error_count: number;
  current_path?: string;
}

export interface ScanResult {
  scan_id: string;
  entries: ScannedEntry[];
  total_files: number;
  total_bytes: number;
  skipped_count: number;
  error_count: number;
}

export interface Suggestion {
  id: string;
  title: string;
  path: string;
  category: string;
  risk: RiskLevel;
  logical_bytes: number;
  explanation: string;
  rebuild_hint: string;
  evidence: string[];
}

export interface DuplicateGroup {
  digest: string;
  size_bytes: number;
  file_paths: string[];
  primary_copy_to_keep: string;
}

export interface PlanItem {
  candidate_id: string;
  path: string;
  size_bytes: number;
  is_dir: boolean;
  risk_label: string;
  action: 'trash' | 'vault';
}

export interface CleanupPlan {
  plan_id: string;
  items: PlanItem[];
  total_logical_bytes: number;
  estimated_reclaimable_bytes: number;
  blocked_items: [string, string][];
}

export interface CleanupItemResult {
  candidate_id: string;
  original_path: string;
  trash_path?: string;
  size_bytes: number;
  state: 'prepared' | 'executing' | 'verified' | 'completed' | 'skipped_changed' | 'failed';
  error_message?: string;
}

export interface CleanupExecutionSummary {
  operation_id: string;
  items: CleanupItemResult[];
  items_succeeded: number;
  items_failed: number;
  items_skipped: number;
  total_bytes_affected: number;
}

export interface InstalledSoftware {
  id: string;
  display_name: string;
  publisher?: string;
  version?: string;
  source: string;
  uninstall_supported: boolean;
  estimated_size_bytes?: number;
}

export interface ScanSessionRecord {
  id: string;
  mode: string;
  status: string;
  started_at: string;
  ended_at?: string;
  files_seen: number;
  bytes_seen: number;
  skipped_count: number;
  error_count: number;
}

export interface CleanupOperationRecord {
  id: string;
  created_at: string;
  kind: string;
  state: string;
  estimate_bytes: number;
  observed_delta_bytes: number;
  items_count: number;
}

export interface HistoryData {
  sessions: ScanSessionRecord[];
  operations: CleanupOperationRecord[];
}

