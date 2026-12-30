export type RiskLevel = 'r0_protected' | 'r1_low' | 'r2_moderate' | 'r3_high' | 'r4_special';

export interface VolumeInfo {
  id: string;
  display_name: string;
  mount_point: string;
  fs_type: string;
  capacity_bytes: number;
  used_bytes?: number;
  available_bytes: number;
  is_removable: boolean;
  is_network: boolean;
  storage_type: string;
  device_model?: string;
  bus_type?: string;
  is_read_only: boolean;
  parent_disk?: string;
}

export interface ReservePolicy {
  min_free_percent: number;
  min_free_bytes: number;
  allow_removable_destinations: boolean;
}

export type StorageClassification =
  | 'safe_to_relocate'
  | 'relocate_with_awareness'
  | 'keep_in_current_location'
  | 'protected';

export interface KnownUserFolder {
  id: string;
  name: string;
  path: string;
  exists: boolean;
  is_symlink: boolean;
  is_on_system_drive: boolean;
  enclosing_mount: string;
  size_bytes: number;
  file_count: number;
  largest_file_name?: string;
  largest_file_bytes: number;
  classification: StorageClassification;
  classification_reason: string;
  usage_profile: string;
}

export interface DriveSuitability {
  volume: VolumeInfo;
  used_bytes: number;
  free_percent: number;
  suitability_score: number;
  suitability_tier: string;
  recommended_for: string[];
  warnings: string[];
  is_system_drive: boolean;
  meets_reserve_policy: boolean;
}

export interface SmartPlacementRecommendation {
  id: string;
  folder_name: string;
  current_location: string;
  proposed_destination: string;
  target_drive_name: string;
  target_storage_type: string;
  data_size_bytes: number;
  expected_dest_free_after_bytes: number;
  expected_dest_free_percent: number;
  reason: string;
  risks: string[];
  required_user_action: string;
  recovery_available: boolean;
  classification: StorageClassification;
}

export interface SmartDriveReport {
  generated_at: string;
  policy: ReservePolicy;
  system_drive_mount: string;
  system_drive_free_percent: number;
  system_drive_low_space: boolean;
  drives: DriveSuitability[];
  user_folders: KnownUserFolder[];
  recommendations: SmartPlacementRecommendation[];
  total_relocatable_bytes: number;
}

export interface SystemOverview {
  app_name: string;
  app_version: string;
  os_name: string;
  detected_os_label: string;
  detected_package_managers: string[];
  home_dir: string;
  volumes_count: number;
  db_status: string;
}

export interface LowDiskAlert {
  has_low_disk: boolean;
  mount_point: string;
  available_bytes: number;
  capacity_bytes: number;
  free_percent: number;
}

export interface ScheduleSettings {
  enabled: boolean;
  frequency_days: number;
  last_run_at?: string;
  last_reclaimed_bytes: number;
}

export interface AllowlistedActionSpec {
  action_id: string;
  label: string;
  command_display: string;
  requires_root: boolean;
}

export interface SpaceHogItem {
  id: string;
  location: string;
  size_bytes: number;
  what_it_is: string;
  tier: 'immediate' | 'medium_term' | 'inspect';
  safety_badge: string;
  action_id?: string;
  action_label?: string;
  requires_root: boolean;
  commands: string[];
  estimated_reclaim_bytes: number;
}

export interface DriveMoveSuggestion {
  id: string;
  title: string;
  source_path: string;
  target_drive: string;
  target_free_bytes: number;
  target_path: string;
  size_bytes: number;
  commands: string[];
}

export interface SymlinkedFolderInfo {
  id: string;
  title: string;
  symlink_path: string;
  target_path: string;
  size_bytes: number;
}

export interface LargeUserItem {
  path: string;
  name: string;
  parent_folder: string;
  is_dir: boolean;
  size_bytes: number;
  days_untouched: number;
  is_installer_or_archive: boolean;
  badge: string;
}

export interface SystemAuditReport {
  detected_os_label: string;
  detected_package_managers: string[];
  home_dir: string;
  generated_at: string;
  space_hogs: SpaceHogItem[];
  move_suggestions: DriveMoveSuggestion[];
  existing_symlinks: SymlinkedFolderInfo[];
  desktop_downloads_items: LargeUserItem[];
  quick_win_script: string;
  quick_win_estimated_bytes: number;
}

export interface ToolExecutionResult {
  action_id: string;
  command_display: string;
  succeeded: boolean;
  stdout: string;
  stderr: string;
  bytes_freed: number;
}

export interface MoveResult {
  source_path: string;
  target_path: string;
  bytes_moved: number;
  files_copied: number;
  backup_trashed: boolean;
}

export interface ScannedEntry {
  path: string;
  is_dir: boolean;
  is_symlink: boolean;
  size_bytes: number;
  logical_bytes?: number;
  folded_file_count?: number;
  modified_at?: string;
  is_protected: boolean;
  inode?: number;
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

export interface ScanTreeBatch {
  scan_id: string;
  stage: string;
  files_seen: number;
  bytes_indexed: number;
  entries: ScannedEntry[];
}

export interface ScanResult {
  scan_id: string;
  entries: ScannedEntry[];
  total_files: number;
  total_bytes: number;
  total_logical_bytes?: number;
  skipped_count: number;
  error_count: number;
  folded_small_files_count?: number;
  hardlinks_deduped_count?: number;
  dataless_skipped_count?: number;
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
  days_inactive: number;
  is_stale: boolean;
}

export interface DuplicateGroup {
  digest: string;
  size_bytes: number;
  file_paths: string[];
  primary_copy_to_keep: string;
}

export interface SimilarFileGroup {
  normalized_key: string;
  confidence_percent: number;
  match_reason: string;
  file_paths: string[];
  total_bytes: number;
}

export interface PlanItem {
  candidate_id: string;
  path: string;
  size_bytes: number;
  is_dir: boolean;
  risk_label: string;
  action: 'trash' | 'vault' | 'permanent';
  expected_inode?: number;
  expected_mtime_secs?: number;
}

export interface CleanupPlan {
  plan_id: string;
  items: PlanItem[];
  deduplicated_items_count: number;
  total_logical_bytes: number;
  requires_confirmation: boolean;
}

export interface CleanupItemResult {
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

export interface SoftwareDataPath {
  path: string;
  kind: string;
  size_bytes: number;
}

export interface InstalledSoftware {
  id: string;
  display_name: string;
  package_name: string;
  publisher?: string;
  version?: string;
  source: string;
  uninstall_supported: boolean;
  estimated_size_bytes?: number;
  user_data_bytes: number;
  total_footprint_bytes: number;
  desktop_file_path?: string;
  exec_path?: string;
  associated_paths: SoftwareDataPath[];
  uninstall_command?: string;
  complete_uninstall_command: string;
  uninstall_steps: string[];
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

export interface FileTypeBucket {
  category: string;
  file_count: number;
  total_bytes: number;
}

export interface FileAgeBucket {
  label: string;
  file_count: number;
  total_bytes: number;
}

export interface LargeFileEntry {
  path: string;
  name: string;
  extension: string;
  size_bytes: number;
  days_since_modified: number;
}

export interface StorageIntelligenceReport {
  root_path: string;
  total_files: number;
  total_bytes: number;
  file_types: FileTypeBucket[];
  file_ages: FileAgeBucket[];
  largest_files: LargeFileEntry[];
  empty_folders: string[];
}

export interface SystemHealthReport {
  os_label: string;
  architecture: string;
  hostname: string;
  cpu_model: string;
  cpu_cores: number;
  memory_total_bytes: number;
  memory_available_bytes: number;
  memory_used_bytes: number;
  uptime_seconds: number;
  battery_status: string;
  battery_percent?: number;
  thermal_status: string;
  smart_support_note: string;
}

export interface JournalEntry {
  id: string;
  operation_type: string;
  status: string;
  source_path: string;
  destination_path?: string;
  bytes_expected: number;
  bytes_verified: number;
  recovery_note?: string;
  created_at: string;
  updated_at: string;
}

export interface DevEnvironmentItem {
  id: string;
  name: string;
  category: string;
  version?: string;
  path: string;
  size_bytes: number;
  safety_classification: string;
  recommendation: string;
  consequences: string;
  recovery_option: string;
  action_id?: string;
}

export interface BrowserCacheExposure {
  browser_name: string;
  cache_path: string;
  size_bytes: number;
  note: string;
}

export interface ProtectedCredentialFolder {
  name: string;
  path: string;
  exists: boolean;
  status: string;
}

export interface PrivacyAuditReport {
  telemetry_status: string;
  offline_mode: boolean;
  browser_caches: BrowserCacheExposure[];
  protected_credentials: ProtectedCredentialFolder[];
  secure_deletion_guidance: string;
}

export interface StartupEntry {
  name: string;
  command: string;
  location: string;
  source: string;
  enabled: boolean;
}

export interface FolderComparisonReport {
  left_path: string;
  right_path: string;
  left_files: number;
  right_files: number;
  left_bytes: number;
  right_bytes: number;
  only_in_left_count: number;
  only_in_right_count: number;
  common_relative_count: number;
}

export interface StorageSnapshotRecord {
  id: string;
  mount_point: string;
  capacity_bytes: number;
  available_bytes: number;
  used_bytes: number;
  recorded_at: string;
}

export interface CompressibleCandidate {
  path: string;
  name: string;
  extension: string;
  size_bytes: number;
  entropy_bits_per_byte: number;
  estimated_savings_bytes: number;
  estimated_savings_pct: number;
  sparse_zero_bytes: number;
  recommended_method: 'zst_archive' | 'sparse_punch' | 'lossless_png' | 'os_transparent' | 'git_repack' | string;
  explanation: string;
  is_dir: boolean;
}

export interface CompressionScanReport {
  scanned_root: string;
  total_files_checked: number;
  skipped_incompressible_count: number;
  total_candidate_bytes: number;
  total_estimated_savings_bytes: number;
  os_transparent_supported: boolean;
  os_transparent_label: string;
  candidates: CompressibleCandidate[];
}

export interface CompressionResult {
  original_path: string;
  output_path: string;
  method: string;
  original_bytes: number;
  compressed_bytes: number;
  bytes_saved: number;
  verified_blake3: string;
  original_trashed: boolean;
  note: string;
}

export interface DedupLinkResult {
  primary_path: string;
  duplicate_path: string;
  mode: string;
  bytes_saved: number;
  verified_blake3: string;
  note: string;
}

export interface FreezableProject {
  name: string;
  path: string;
  ecosystem: string;
  total_bytes: number;
  strippable_cache_bytes: number;
  estimated_archive_bytes: number;
  days_since_modified: number;
  is_recently_active: boolean;
  has_uncommitted_git: boolean;
  strippable_dirs: string[];
}

export interface FreezeResult {
  id: string;
  name: string;
  original_path: string;
  archive_path: string;
  original_bytes: number;
  archive_bytes: number;
  bytes_saved: number;
  stripped_caches: string[];
  blake3_hash: string;
  original_trashed: boolean;
}

export interface ThawResult {
  archive_path: string;
  restored_path: string;
  files_restored: number;
  bytes_restored: number;
}

export interface FrozenProjectRecord {
  id: string;
  name: string;
  original_path: string;
  archive_path: string;
  original_bytes: number;
  archive_bytes: number;
  stripped_caches_json: string;
  blake3_hash: string;
  frozen_at: string;
  status: string;
}

export interface AiModelItem {
  id: string;
  provider: string;
  model_name: string;
  path: string;
  size_bytes: number;
  modified_days_ago: number;
}

export interface OrphanJunkItem {
  id: string;
  kind: string;
  title: string;
  path: string;
  size_bytes: number;
  explanation: string;
  safe_to_trash: boolean;
  helper_command?: string;
}

export interface FolderGrowthDelta {
  folder_path: string;
  folder_name: string;
  previous_bytes: number;
  current_bytes: number;
  delta_bytes: number;
  previous_at: string;
  current_at: string;
}

export interface DeepForensicsReport {
  ai_models: AiModelItem[];
  total_ai_model_bytes: number;
  orphan_items: OrphanJunkItem[];
  total_orphan_bytes: number;
  growth_deltas: FolderGrowthDelta[];
}

export interface PerceptualPhotoItem {
  path: string;
  name: string;
  width: number;
  height: number;
  size_bytes: number;
  dhash_hex: string;
  thumbnail_data_url: string;
}

export interface PerceptualPhotoGroup {
  group_id: string;
  similarity_pct: number;
  recommended_keep_path: string;
  reclaimable_bytes: number;
  photos: PerceptualPhotoItem[];
}

export interface FileQuickPreview {
  path: string;
  name: string;
  kind: 'image' | 'text' | 'binary' | 'directory' | string;
  size_bytes: number;
  modified_at?: string;
  image_data_url?: string;
  image_width?: number;
  image_height?: number;
  text_excerpt?: string;
}

export interface CustomLockRecord {
  id: string;
  path: string;
  reason?: string;
  created_at: string;
}

export interface ExternalDriveCatalogRecord {
  id: string;
  volume_label: string;
  volume_mount: string;
  folder_path: string;
  size_bytes: number;
  file_count: number;
  cataloged_at: string;
}

export interface GitWorktreeInfo {
  id: string;
  name: string;
  path: string;
  main_repo_path?: string;
  branch: string;
  commit_short: string;
  size_bytes: number;
  dirty_files_count: number;
  has_upstream: boolean;
  unpushed_commits: number;
  pr_state?: string;
  pr_number?: number;
  pr_title?: string;
  pr_url?: string;
  verdict: string;
  verdict_level: 'safe' | 'review' | 'keep' | string;
  is_linked_worktree: boolean;
}

export interface WorktreeScanReport {
  scanned_root: string;
  total_worktrees: number;
  total_bytes: number;
  safe_to_reclaim_bytes: number;
  gh_cli_available: boolean;
  checked_github_prs: boolean;
  worktrees: GitWorktreeInfo[];
}

export interface UpdateCheckResult {
  current_version: string;
  latest_version: string;
  update_available: boolean;
  release_url: string;
  release_notes: string;
  published_at?: string;
  recommended_asset_name?: string;
  recommended_asset_url?: string;
  recommended_asset_sha256?: string;
  recommended_asset_size_bytes?: number;
  source_channel?: string;
  platform_key?: string;
}

export interface UpdateDownloadProgress {
  version: string;
  asset_name: string;
  downloaded_bytes: number;
  total_bytes?: number;
  percent?: number;
}

export interface VerifiedUpdateArtifact {
  version: string;
  file_path: string;
  asset_name: string;
  size_bytes: number;
  sha256_hex: string;
  checksum_verified: boolean;
}

export interface TraySummary {
  app_version: string;
  mount_point: string;
  display_name: string;
  capacity_bytes: number;
  used_bytes: number;
  available_bytes: number;
  reclaimable_bytes: number;
  autostart_enabled: boolean;
  volumes: VolumeInfo[];
}
