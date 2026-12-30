use crate::state::{AppState, ScheduleSettings};
use cleora_core::catalog::{SpaceHogAdvisor, SystemAuditReport};
use cleora_core::compressor::{CompressionResult, CompressionScanReport, LosslessCompressor};
use cleora_core::dedup_link::{DedupLinkResult, LinkDeduplicator};
use cleora_core::dev_toolbox::{DevEnvironmentItem, DeveloperToolbox};
use cleora_core::drive_advisor::{ReservePolicy, SmartDriveAdvisor, SmartDriveReport};
use cleora_core::forensics::{DeepForensics, DeepForensicsReport};
use cleora_core::freezer::{FreezableProject, FreezeResult, ProjectFreezer, ThawResult};
use cleora_core::perceptual::{FileQuickPreview, PerceptualAnalyzer, PerceptualPhotoGroup};
use cleora_core::reports::ReportExporter;
use cleora_core::classification::{Classifier, Suggestion};
use cleora_core::cleanup::{CleanupExecutionSummary, CleanupExecutor};
use cleora_core::duplicates::{DuplicateDetector, DuplicateGroup, SimilarFileGroup};
use cleora_core::mover::{DriveMover, MoveResult};
use cleora_core::planning::{CleanupPlan, PlanBuilder, PlanItem};
use cleora_core::privacy::{PrivacyAuditReport, PrivacyAuditor};
use cleora_core::recovery::RecoveryManager;
use cleora_core::scan::{ScanOptions, ScanProgress, ScanResult, ScanTreeBatch, Scanner};
use cleora_core::storage_intel::{
    FolderComparisonReport, StorageIntelligence, StorageIntelligenceReport,
};
use cleora_core::worktrees::{WorktreeInspector, WorktreeScanReport};
use cleora_platform::{
    AllowlistedActionSpec, AutostartManager, InstalledSoftware, SoftwareInventoryProvider,
    StartupEntry, StartupMonitor, SystemHealthProvider, SystemHealthReport, ToolExecutionResult,
    ToolRunner, UpdateCheckResult, UpdateChecker, VerifiedUpdateArtifact, VolumeInfo,
    VolumeProvider,
};
use tauri::Manager;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_dialog::DialogExt;

#[derive(Debug, Serialize, Deserialize)]
pub struct SystemOverview {
    pub app_name: String,
    pub app_version: String,
    pub os_name: String,
    pub detected_os_label: String,
    pub detected_package_managers: Vec<String>,
    pub home_dir: String,
    pub volumes_count: usize,
    pub db_status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LowDiskAlert {
    pub has_low_disk: bool,
    pub mount_point: String,
    pub available_bytes: u64,
    pub capacity_bytes: u64,
    pub free_percent: u8,
}

#[tauri::command]
pub fn get_system_overview(_state: State<'_, AppState>) -> SystemOverview {
    let volumes = VolumeProvider::list_volumes();
    let home_dir = SpaceHogAdvisor::home_dir().to_string_lossy().to_string();
    SystemOverview {
        app_name: "Cleora".into(),
        app_version: "0.5.0".into(),
        os_name: std::env::consts::OS.to_string(),
        detected_os_label: ToolRunner::detect_os_label(),
        detected_package_managers: ToolRunner::detect_package_managers(),
        home_dir,
        volumes_count: volumes.len(),
        db_status: "online".into(),
    }
}

#[tauri::command]
pub fn list_volumes() -> Vec<VolumeInfo> {
    VolumeProvider::list_volumes()
}

#[tauri::command]
pub async fn get_smart_drive_report(
    min_free_percent: Option<u8>,
    min_free_gb: Option<u64>,
    allow_removable: Option<bool>,
) -> Result<SmartDriveReport, String> {
    let policy = ReservePolicy {
        min_free_percent: min_free_percent.unwrap_or(15).clamp(5, 50),
        min_free_bytes: min_free_gb.unwrap_or(10) * 1_073_741_824,
        allow_removable_destinations: allow_removable.unwrap_or(false),
    };
    tokio::task::spawn_blocking(move || SmartDriveAdvisor::analyze(Some(policy)))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_allowlisted_actions() -> Vec<AllowlistedActionSpec> {
    ToolRunner::list_allowlisted_actions()
}

#[tauri::command]
pub fn check_low_disk_space(state: State<'_, AppState>) -> LowDiskAlert {
    let volumes = VolumeProvider::list_volumes();
    for vol in volumes {
        if vol.capacity_bytes == 0 || vol.is_network {
            continue;
        }
        let free_pct = ((vol.available_bytes as f64 / vol.capacity_bytes as f64) * 100.0)
            .round() as u8;
        if free_pct <= 10 {
            if !state.low_disk_notified.swap(true, Ordering::Relaxed) {
                let gb = (vol.available_bytes as f64) / 1_073_741_824.0;
                let _ = ToolRunner::send_desktop_notification(
                    "Cleora: Low Disk Space Warning",
                    &format!(
                        "Drive {} has only {:.1} GB ({free_pct}%) free space remaining.",
                        vol.mount_point, gb
                    ),
                );
            }
            return LowDiskAlert {
                has_low_disk: true,
                mount_point: vol.mount_point,
                available_bytes: vol.available_bytes,
                capacity_bytes: vol.capacity_bytes,
                free_percent: free_pct,
            };
        }
    }
    LowDiskAlert {
        has_low_disk: false,
        mount_point: String::new(),
        available_bytes: 0,
        capacity_bytes: 0,
        free_percent: 100,
    }
}

#[tauri::command]
pub async fn get_system_audit(
    extra_path: Option<String>,
    force_refresh: Option<bool>,
    state: State<'_, AppState>,
) -> Result<SystemAuditReport, String> {
    let force = force_refresh.unwrap_or(false);
    if !force
        && let Some((cached_at, cached_extra, report)) =
            state.latest_audit.lock().unwrap().as_ref()
        && cached_at.elapsed() < Duration::from_secs(180)
        && *cached_extra == extra_path
    {
        return Ok(report.clone());
    }

    let extra_clone = extra_path.clone();
    let extra = extra_path.map(PathBuf::from);
    let report = tokio::task::spawn_blocking(move || {
        SpaceHogAdvisor::analyze_system(extra.as_deref())
    })
    .await
    .map_err(|e| e.to_string())?;

    *state.latest_audit.lock().unwrap() = Some((Instant::now(), extra_clone, report.clone()));
    if report.quick_win_estimated_bytes > 0 {
        *state.tray_reclaimable_bytes.lock().unwrap() = report.quick_win_estimated_bytes;
    }
    Ok(report)
}

#[tauri::command]
pub async fn start_scan(
    path: String,
    mode: String,
    cross_mount_boundary: Option<bool>,
    fold_small_files: Option<bool>,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<ScanResult, String> {
    let target_path = PathBuf::from(&path);
    if !target_path.exists() {
        return Err(format!("Target path does not exist: {path}"));
    }

    let scan_id = uuid::Uuid::new_v4().to_string();
    state.active_scan_cancel.store(false, Ordering::Relaxed);

    let _ = cleora_db::ScanRepository::create_session(&state.db, &scan_id, &mode, &path);

    let cancel_token = state.active_scan_cancel.clone();
    let app_handle_prog = app.clone();
    let app_handle_batch = app.clone();
    let scan_id_cloned = scan_id.clone();

    let options = ScanOptions {
        root_paths: vec![target_path.clone()],
        mode,
        cross_mount_boundary: cross_mount_boundary.unwrap_or(false),
        excludes: Vec::new(),
        fold_small_files_under_bytes: if fold_small_files.unwrap_or(true) {
            1_048_576
        } else {
            0
        },
    };

    let mut result = tokio::task::spawn_blocking(move || {
        Scanner::scan_directory_with_options(
            &scan_id_cloned,
            &target_path,
            &options,
            cancel_token,
            |prog: ScanProgress| {
                let _ = app_handle_prog.emit("scan:progress", prog);
            },
            |batch: ScanTreeBatch| {
                let _ = app_handle_batch.emit("scan:batch", batch);
            },
        )
    })
    .await
    .map_err(|e| e.to_string())?;

    result
        .entries
        .sort_by_key(|a| std::cmp::Reverse(a.size_bytes));

    let _ = cleora_db::ScanRepository::complete_session(
        &state.db,
        &scan_id,
        "completed",
        result.total_files as i64,
        result.total_bytes as i64,
        result.skipped_count as i64,
        result.error_count as i64,
    );

    let classifier = Classifier::new();
    let suggestions = classifier.classify_entries(&result.entries);

    let reclaimable_est: u64 = suggestions
        .iter()
        .filter(|s| {
            matches!(
                s.risk,
                cleora_policy::RiskLevel::R1Low | cleora_policy::RiskLevel::R2Moderate
            )
        })
        .map(|s| s.logical_bytes)
        .sum();
    if reclaimable_est > 0 {
        *state.tray_reclaimable_bytes.lock().unwrap() = reclaimable_est;
    }

    let candidate_file_paths: Vec<PathBuf> = if !result.duplicate_candidates.is_empty() {
        result.duplicate_candidates.clone()
    } else {
        result
            .entries
            .iter()
            .filter(|e| !e.is_dir && !e.is_symlink && !e.is_protected && e.size_bytes >= 100 * 1024)
            .map(|e| e.path.clone())
            .collect()
    };

    let duplicates = tokio::task::spawn_blocking(move || {
        DuplicateDetector::find_exact_duplicates_with_min_size(&candidate_file_paths, 100 * 1024)
    })
    .await
    .map_err(|e| e.to_string())?;

    *state.latest_scan.lock().unwrap() = Some(result.clone());
    *state.latest_suggestions.lock().unwrap() = suggestions;
    *state.latest_duplicates.lock().unwrap() = duplicates;

    let _ = app.emit("scan:completed", &result);

    Ok(result)
}

#[tauri::command]
pub fn cancel_scan(state: State<'_, AppState>) -> bool {
    state.active_scan_cancel.store(true, Ordering::Relaxed);
    true
}

#[tauri::command]
pub fn list_suggestions(state: State<'_, AppState>) -> Vec<Suggestion> {
    state.latest_suggestions.lock().unwrap().clone()
}

#[tauri::command]
pub fn list_duplicates(state: State<'_, AppState>) -> Vec<DuplicateGroup> {
    state.latest_duplicates.lock().unwrap().clone()
}

#[tauri::command]
pub fn list_similar_duplicates(state: State<'_, AppState>) -> Vec<SimilarFileGroup> {
    let guard = state.latest_scan.lock().unwrap();
    let Some(scan) = guard.as_ref() else {
        return vec![];
    };
    let paths: Vec<PathBuf> = scan
        .entries
        .iter()
        .filter(|e| !e.is_dir && !e.is_symlink && !e.is_protected && e.size_bytes >= 10_240)
        .map(|e| e.path.clone())
        .collect();
    DuplicateDetector::find_similar_name_candidates(&paths)
}

#[tauri::command]
pub fn preview_cleanup_plan(items: Vec<PlanItem>) -> Result<CleanupPlan, String> {
    PlanBuilder::build_plan(items).map_err(|e| e.to_string())
}

#[derive(Debug, Serialize, Deserialize)]
pub struct HistoryData {
    pub sessions: Vec<cleora_db::ScanSessionRecord>,
    pub operations: Vec<cleora_db::CleanupOperationRecord>,
}

#[tauri::command]
pub fn execute_cleanup_plan(
    items: Vec<PlanItem>,
    state: State<'_, AppState>,
) -> Result<CleanupExecutionSummary, String> {
    let vols_before = VolumeProvider::list_volumes();
    let total_avail_before: u64 = vols_before.iter().map(|v| v.available_bytes).sum();

    let summary = CleanupExecutor::execute_plan(&items).map_err(|e| e.to_string())?;

    let vols_after = VolumeProvider::list_volumes();
    let total_avail_after: u64 = vols_after.iter().map(|v| v.available_bytes).sum();
    let observed_delta = total_avail_after.saturating_sub(total_avail_before) as i64;

    let op_id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();
    let op_record = cleora_db::CleanupOperationRecord {
        id: op_id.clone(),
        created_at: now,
        kind: "Move to Trash".into(),
        state: "completed".into(),
        estimate_bytes: summary.total_bytes_affected as i64,
        observed_delta_bytes: observed_delta.max(summary.total_bytes_affected as i64),
        items_count: summary.items.len(),
    };
    let item_records: Vec<cleora_db::CleanupItemRecord> = summary
        .items
        .iter()
        .map(|i| cleora_db::CleanupItemRecord {
            id: uuid::Uuid::new_v4().to_string(),
            operation_id: op_id.clone(),
            original_path: i.original_path.to_string_lossy().to_string(),
            destination_path: i
                .trash_path
                .as_ref()
                .map(|p| p.to_string_lossy().to_string()),
            size_bytes: i.size_bytes as i64,
            state: format!("{:?}", i.state).to_lowercase(),
        })
        .collect();

    let _ =
        cleora_db::ScanRepository::record_cleanup_operation(&state.db, &op_record, &item_records);
    state.invalidate_audit_cache();

    Ok(summary)
}

#[tauri::command]
pub async fn run_tool_action(
    action_id: String,
    state: State<'_, AppState>,
) -> Result<ToolExecutionResult, String> {
    let aid = action_id.clone();
    let result = tokio::task::spawn_blocking(move || ToolRunner::execute_allowlisted_action(&aid))
        .await
        .map_err(|e| e.to_string())??;

    let op_id = uuid::Uuid::new_v4().to_string();
    let op_record = cleora_db::CleanupOperationRecord {
        id: op_id,
        created_at: chrono::Utc::now().to_rfc3339(),
        kind: format!(
            "Tool Clean {}",
            SoftwareInventoryProvider::clean_label(&action_id)
        ),
        state: if result.succeeded {
            "completed".into()
        } else {
            "failed".into()
        },
        estimate_bytes: result.bytes_freed as i64,
        observed_delta_bytes: result.bytes_freed as i64,
        items_count: 1,
    };
    let _ = cleora_db::ScanRepository::record_cleanup_operation(&state.db, &op_record, &[]);
    state.invalidate_audit_cache();

    Ok(result)
}

#[tauri::command]
pub async fn move_folder_to_drive(
    source_path: String,
    target_path: String,
    state: State<'_, AppState>,
) -> Result<MoveResult, String> {
    let src = PathBuf::from(&source_path);
    let dst = PathBuf::from(&target_path);
    let journal_id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();
    let _ = cleora_db::ScanRepository::record_journal_entry(
        &state.db,
        &cleora_db::JournalEntry {
            id: journal_id.clone(),
            operation_type: "relocate_folder".into(),
            status: "started".into(),
            source_path: source_path.clone(),
            destination_path: Some(target_path.clone()),
            bytes_expected: 0,
            bytes_verified: 0,
            recovery_note: Some("Copy and verification in progress".into()),
            created_at: now.clone(),
            updated_at: now,
        },
    );

    let res = tokio::task::spawn_blocking(move || DriveMover::move_and_symlink(&src, &dst))
        .await
        .map_err(|e| e.to_string())??;

    let done_at = chrono::Utc::now().to_rfc3339();
    let _ = cleora_db::ScanRepository::record_journal_entry(
        &state.db,
        &cleora_db::JournalEntry {
            id: journal_id,
            operation_type: "relocate_folder".into(),
            status: "completed".into(),
            source_path: source_path.clone(),
            destination_path: Some(target_path.clone()),
            bytes_expected: res.bytes_moved as i64,
            bytes_verified: res.bytes_moved as i64,
            recovery_note: Some("Verified copy and symlink committed; undo available".into()),
            created_at: done_at.clone(),
            updated_at: done_at,
        },
    );

    let op_id = uuid::Uuid::new_v4().to_string();
    let op_record = cleora_db::CleanupOperationRecord {
        id: op_id,
        created_at: chrono::Utc::now().to_rfc3339(),
        kind: "Move Folder to Drive".into(),
        state: "completed".into(),
        estimate_bytes: res.bytes_moved as i64,
        observed_delta_bytes: res.bytes_moved as i64,
        items_count: res.files_copied,
    };
    let _ = cleora_db::ScanRepository::record_cleanup_operation(&state.db, &op_record, &[]);
    state.invalidate_audit_cache();

    Ok(res)
}

#[tauri::command]
pub async fn undo_move_folder(
    symlink_path: String,
    state: State<'_, AppState>,
) -> Result<MoveResult, String> {
    let link = PathBuf::from(&symlink_path);
    let res = tokio::task::spawn_blocking(move || DriveMover::undo_move_and_symlink(&link))
        .await
        .map_err(|e| e.to_string())??;

    let op_id = uuid::Uuid::new_v4().to_string();
    let op_record = cleora_db::CleanupOperationRecord {
        id: op_id,
        created_at: chrono::Utc::now().to_rfc3339(),
        kind: "Restore Folder from Drive".into(),
        state: "completed".into(),
        estimate_bytes: res.bytes_moved as i64,
        observed_delta_bytes: res.bytes_moved as i64,
        items_count: res.files_copied,
    };
    let _ = cleora_db::ScanRepository::record_cleanup_operation(&state.db, &op_record, &[]);
    state.invalidate_audit_cache();

    Ok(res)
}

#[tauri::command]
pub fn get_schedule_settings(state: State<'_, AppState>) -> ScheduleSettings {
    state.schedule_settings.lock().unwrap().clone()
}

#[tauri::command]
pub fn set_schedule_settings(
    enabled: bool,
    frequency_days: u32,
    state: State<'_, AppState>,
) -> ScheduleSettings {
    let mut guard = state.schedule_settings.lock().unwrap();
    guard.enabled = enabled;
    guard.frequency_days = frequency_days.max(1);
    let updated = guard.clone();
    state.save_schedule(&updated);
    updated
}

#[tauri::command]
pub async fn run_scheduled_cleanup_now(
    state: State<'_, AppState>,
) -> Result<ScheduleSettings, String> {
    let safe_actions = [
        "user-cache-clean",
        "gradle-cache-clean",
        "cargo-cache-clean",
        "npm-cache-clean",
    ];

    let total_freed = tokio::task::spawn_blocking(move || {
        let mut freed = 0u64;
        for aid in safe_actions {
            if let Ok(res) = ToolRunner::execute_allowlisted_action(aid) {
                freed += res.bytes_freed;
            }
        }
        freed
    })
    .await
    .map_err(|e| e.to_string())?;

    let now_str = chrono::Utc::now().to_rfc3339();
    let op_id = uuid::Uuid::new_v4().to_string();
    let op_record = cleora_db::CleanupOperationRecord {
        id: op_id,
        created_at: now_str.clone(),
        kind: "Scheduled Cache Clean".into(),
        state: "completed".into(),
        estimate_bytes: total_freed as i64,
        observed_delta_bytes: total_freed as i64,
        items_count: safe_actions.len(),
    };
    let _ = cleora_db::ScanRepository::record_cleanup_operation(&state.db, &op_record, &[]);

    let updated = {
        let mut guard = state.schedule_settings.lock().unwrap();
        guard.last_run_at = Some(now_str);
        guard.last_reclaimed_bytes = total_freed;
        guard.clone()
    };
    state.save_schedule(&updated);
    state.invalidate_audit_cache();

    let _ = ToolRunner::send_desktop_notification(
        "Cleora: Scheduled Cleanup Finished",
        &format!("Safely moved {:.1} MB of user caches to Trash.", (total_freed as f64) / 1_048_576.0),
    );

    Ok(updated)
}

#[tauri::command]
pub fn get_history(state: State<'_, AppState>) -> Result<HistoryData, String> {
    let sessions = cleora_db::ScanRepository::list_sessions(&state.db).unwrap_or_default();
    let operations =
        cleora_db::ScanRepository::list_cleanup_operations(&state.db).unwrap_or_default();
    Ok(HistoryData {
        sessions,
        operations,
    })
}

#[tauri::command]
pub fn restore_item(
    source: String,
    target: String,
    allow_alternative: bool,
) -> Result<String, String> {
    RecoveryManager::restore_file(Path::new(&source), Path::new(&target), allow_alternative)
        .map(|p| p.to_string_lossy().to_string())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn list_software() -> Result<Vec<InstalledSoftware>, String> {
    tokio::task::spawn_blocking(SoftwareInventoryProvider::list_software)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn open_uninstaller(app_id: String, source: Option<String>) -> Result<String, String> {
    let src = source.unwrap_or_default().to_lowercase();
    tokio::task::spawn_blocking(move || {
        if src.contains("flatpak") {
            let out = std::process::Command::new("flatpak")
                .args(["uninstall", "-y", "--delete-data", &app_id])
                .output()
                .map_err(|e| e.to_string())?;
            if out.status.success() {
                Ok(format!("Uninstalled Flatpak application {}", app_id))
            } else {
                Err(String::from_utf8_lossy(&out.stderr).to_string())
            }
        } else if src.contains("snap") {
            let out = std::process::Command::new("pkexec")
                .args(["snap", "remove", "--purge", &app_id])
                .output()
                .map_err(|e| e.to_string())?;
            if out.status.success() {
                Ok(format!("Uninstalled Snap package {}", app_id))
            } else {
                Err(String::from_utf8_lossy(&out.stderr).to_string())
            }
        } else if src.contains("winget") {
            let out = std::process::Command::new("winget")
                .args(["uninstall", "--id", &app_id, "--purge", "--silent"])
                .output()
                .map_err(|e| e.to_string())?;
            if out.status.success() {
                Ok(format!("Uninstalled Windows application {}", app_id))
            } else {
                Err(String::from_utf8_lossy(&out.stderr).to_string())
            }
        } else if src.contains("homebrew") {
            let out = std::process::Command::new("brew")
                .args(["uninstall", "--zap", &app_id])
                .output()
                .map_err(|e| e.to_string())?;
            if out.status.success() {
                Ok(format!("Uninstalled Homebrew Cask {}", app_id))
            } else {
                Err(String::from_utf8_lossy(&out.stderr).to_string())
            }
        } else if src.contains("system") {
            let (prog, args): (&str, Vec<&str>) = if ToolRunner::has_command("pacman") {
                ("pkexec", vec!["pacman", "-Rns", "--noconfirm", &app_id])
            } else if ToolRunner::has_command("apt-get") {
                ("pkexec", vec!["apt-get", "purge", "--autoremove", "-y", &app_id])
            } else if ToolRunner::has_command("dnf") {
                ("pkexec", vec!["dnf", "remove", "-y", &app_id])
            } else {
                return Err("No supported system package manager detected.".into());
            };
            let out = std::process::Command::new(prog)
                .args(args)
                .output()
                .map_err(|e| e.to_string())?;
            if out.status.success() {
                Ok(format!("Uninstalled system package {}", app_id))
            } else {
                Err(String::from_utf8_lossy(&out.stderr).to_string())
            }
        } else {
            Err("Use the Complete Uninstall Guide or move associated folders to Trash.".into())
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn pick_directory(app: AppHandle) -> Result<Option<String>, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog().file().pick_folder(move |folder_path| {
        let _ = tx.send(folder_path.map(|p| p.to_string()));
    });
    rx.await.map_err(|e| e.to_string())
}

#[tauri::command]
pub fn reveal_path(path: String) -> Result<(), String> {
    cleora_platform::reveal_in_file_manager(&path)
}

#[tauri::command]
pub async fn get_storage_intelligence(path: String) -> Result<StorageIntelligenceReport, String> {
    let target = PathBuf::from(path);
    tokio::task::spawn_blocking(move || StorageIntelligence::analyze(&target, 100_000))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn get_system_health() -> Result<SystemHealthReport, String> {
    tokio::task::spawn_blocking(SystemHealthProvider::collect)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_operation_journal(
    state: State<'_, AppState>,
) -> Result<Vec<cleora_db::JournalEntry>, String> {
    cleora_db::ScanRepository::list_journal_entries(&state.db).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn analyze_developer_environments(
    project_root: Option<String>,
) -> Result<Vec<DevEnvironmentItem>, String> {
    let root_path = project_root.map(PathBuf::from);
    tokio::task::spawn_blocking(move || DeveloperToolbox::analyze(root_path.as_deref()))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_privacy_audit() -> Result<PrivacyAuditReport, String> {
    tokio::task::spawn_blocking(PrivacyAuditor::audit)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn list_startup_items() -> Result<Vec<StartupEntry>, String> {
    tokio::task::spawn_blocking(StartupMonitor::list_startup_items)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn compare_folders(
    left_path: String,
    right_path: String,
) -> Result<FolderComparisonReport, String> {
    let left = PathBuf::from(left_path);
    let right = PathBuf::from(right_path);
    tokio::task::spawn_blocking(move || StorageIntelligence::compare_folders(&left, &right, 100_000))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn record_and_list_storage_snapshots(
    state: State<'_, AppState>,
) -> Result<Vec<cleora_db::StorageSnapshotRecord>, String> {
    let vols = VolumeProvider::list_volumes();
    let now = chrono::Utc::now().to_rfc3339();
    for v in vols {
        let used = v.capacity_bytes.saturating_sub(v.available_bytes);
        let _ = cleora_db::ScanRepository::record_storage_snapshot(
            &state.db,
            &cleora_db::StorageSnapshotRecord {
                id: uuid::Uuid::new_v4().to_string(),
                mount_point: v.mount_point,
                capacity_bytes: v.capacity_bytes as i64,
                available_bytes: v.available_bytes as i64,
                used_bytes: used as i64,
                recorded_at: now.clone(),
            },
        );
    }
    cleora_db::ScanRepository::list_storage_snapshots(&state.db).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn export_local_report(
    format: String,
    redact_paths: bool,
) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        let audit = SpaceHogAdvisor::analyze_system(None);
        let drives = SmartDriveAdvisor::analyze(None);
        let health = SystemHealthProvider::collect();
        let software = SoftwareInventoryProvider::list_software();
        if format.eq_ignore_ascii_case("csv") {
            ReportExporter::build_csv(&audit, &drives, &software, redact_paths)
        } else {
            ReportExporter::build_html(&audit, &drives, &health, &software, redact_paths)
        }
    })
    .await
    .map_err(|e| e.to_string())
}


#[tauri::command]
pub async fn scan_compressible_files(
    path: String,
    min_size_mb: Option<u64>,
) -> Result<CompressionScanReport, String> {
    let root = PathBuf::from(path);
    if !root.exists() {
        return Err(format!("Path does not exist: {}", root.display()));
    }
    let min_bytes = min_size_mb.unwrap_or(1).max(1) * 1_048_576;
    tokio::task::spawn_blocking(move || LosslessCompressor::scan_compressible(&root, min_bytes))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn compress_file_lossless(
    path: String,
    method: String,
    level: Option<i32>,
    state: State<'_, AppState>,
) -> Result<CompressionResult, String> {
    let target = PathBuf::from(&path);
    let method_clone = method.clone();
    let res = tokio::task::spawn_blocking(move || match method_clone.as_str() {
        "lossless_png" => LosslessCompressor::optimize_png_lossless(&target),
        "sparse_punch" => LosslessCompressor::punch_sparse_holes(&target),
        "os_transparent" => LosslessCompressor::apply_os_transparent_compression(&target),
        _ => LosslessCompressor::compress_file_zst(&target, level.unwrap_or(6)),
    })
    .await
    .map_err(|e| e.to_string())??;

    let now = chrono::Utc::now().to_rfc3339();
    let _ = cleora_db::ScanRepository::record_journal_entry(
        &state.db,
        &cleora_db::JournalEntry {
            id: uuid::Uuid::new_v4().to_string(),
            operation_type: format!("compress_{method}"),
            status: "completed".into(),
            source_path: res.original_path.clone(),
            destination_path: Some(res.output_path.clone()),
            bytes_expected: res.original_bytes as i64,
            bytes_verified: res.bytes_saved as i64,
            recovery_note: Some(res.note.clone()),
            created_at: now.clone(),
            updated_at: now,
        },
    );
    *state.latest_audit.lock().unwrap() = None;
    Ok(res)
}

#[tauri::command]
pub async fn decompress_file_lossless(
    zst_path: String,
    state: State<'_, AppState>,
) -> Result<CompressionResult, String> {
    let target = PathBuf::from(&zst_path);
    let res = tokio::task::spawn_blocking(move || LosslessCompressor::decompress_file_zst(&target))
        .await
        .map_err(|e| e.to_string())??;

    let now = chrono::Utc::now().to_rfc3339();
    let _ = cleora_db::ScanRepository::record_journal_entry(
        &state.db,
        &cleora_db::JournalEntry {
            id: uuid::Uuid::new_v4().to_string(),
            operation_type: "decompress_zst".into(),
            status: "completed".into(),
            source_path: res.original_path.clone(),
            destination_path: Some(res.output_path.clone()),
            bytes_expected: res.original_bytes as i64,
            bytes_verified: res.compressed_bytes as i64,
            recovery_note: Some(res.note.clone()),
            created_at: now.clone(),
            updated_at: now,
        },
    );
    Ok(res)
}

#[tauri::command]
pub async fn deduplicate_keep_both(
    primary_path: String,
    duplicate_path: String,
    allow_hardlink: Option<bool>,
    state: State<'_, AppState>,
) -> Result<DedupLinkResult, String> {
    let p = PathBuf::from(&primary_path);
    let d = PathBuf::from(&duplicate_path);
    let hardlink = allow_hardlink.unwrap_or(true);
    let res = tokio::task::spawn_blocking(move || {
        LinkDeduplicator::deduplicate_keep_both(&p, &d, hardlink)
    })
    .await
    .map_err(|e| e.to_string())??;

    let now = chrono::Utc::now().to_rfc3339();
    let _ = cleora_db::ScanRepository::record_journal_entry(
        &state.db,
        &cleora_db::JournalEntry {
            id: uuid::Uuid::new_v4().to_string(),
            operation_type: res.mode.clone(),
            status: "completed".into(),
            source_path: res.duplicate_path.clone(),
            destination_path: Some(res.primary_path.clone()),
            bytes_expected: res.bytes_saved as i64,
            bytes_verified: res.bytes_saved as i64,
            recovery_note: Some(res.note.clone()),
            created_at: now.clone(),
            updated_at: now,
        },
    );
    Ok(res)
}

#[tauri::command]
pub async fn discover_freezable_projects(
    root_path: Option<String>,
) -> Result<Vec<FreezableProject>, String> {
    let root = root_path
        .map(PathBuf::from)
        .filter(|p| p.is_dir())
        .unwrap_or_else(SpaceHogAdvisor::home_dir);
    tokio::task::spawn_blocking(move || ProjectFreezer::discover_projects(&root))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn freeze_project_folder(
    project_path: String,
    state: State<'_, AppState>,
) -> Result<FreezeResult, String> {
    let proj = PathBuf::from(&project_path);
    let vault_dir = SpaceHogAdvisor::home_dir().join(".local/share/cleora/frozen_projects");
    let res = tokio::task::spawn_blocking(move || ProjectFreezer::freeze_project(&proj, &vault_dir))
        .await
        .map_err(|e| e.to_string())??;

    let now = chrono::Utc::now().to_rfc3339();
    let caches_json = serde_json::to_string(&res.stripped_caches).unwrap_or_else(|_| "[]".into());
    let _ = cleora_db::ScanRepository::record_frozen_project(
        &state.db,
        &cleora_db::FrozenProjectRecord {
            id: res.id.clone(),
            name: res.name.clone(),
            original_path: res.original_path.clone(),
            archive_path: res.archive_path.clone(),
            original_bytes: res.original_bytes as i64,
            archive_bytes: res.archive_bytes as i64,
            stripped_caches_json: caches_json,
            blake3_hash: res.blake3_hash.clone(),
            frozen_at: now.clone(),
            status: "frozen".into(),
        },
    );
    let _ = cleora_db::ScanRepository::record_journal_entry(
        &state.db,
        &cleora_db::JournalEntry {
            id: uuid::Uuid::new_v4().to_string(),
            operation_type: "project_freeze".into(),
            status: "completed".into(),
            source_path: res.original_path.clone(),
            destination_path: Some(res.archive_path.clone()),
            bytes_expected: res.original_bytes as i64,
            bytes_verified: res.bytes_saved as i64,
            recovery_note: Some("Project frozen into verified .cleora.tar.zst capsule.".into()),
            created_at: now.clone(),
            updated_at: now,
        },
    );
    *state.latest_audit.lock().unwrap() = None;
    Ok(res)
}

#[tauri::command]
pub async fn thaw_project_folder(
    id: String,
    archive_path: String,
    restore_parent: String,
    state: State<'_, AppState>,
) -> Result<ThawResult, String> {
    let arch = PathBuf::from(&archive_path);
    let parent = PathBuf::from(&restore_parent);
    let res = tokio::task::spawn_blocking(move || ProjectFreezer::thaw_project(&arch, &parent))
        .await
        .map_err(|e| e.to_string())??;

    let _ = cleora_db::ScanRepository::update_frozen_project_status(&state.db, &id, "thawed");
    Ok(res)
}

#[tauri::command]
pub fn list_frozen_projects(
    state: State<'_, AppState>,
) -> Result<Vec<cleora_db::FrozenProjectRecord>, String> {
    cleora_db::ScanRepository::list_frozen_projects(&state.db).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_deep_forensics(
    state: State<'_, AppState>,
) -> Result<DeepForensicsReport, String> {
    let home = SpaceHogAdvisor::home_dir();
    let home_clone = home.clone();

    // Sample current top-level home folders for delta timeline
    let sampled = tokio::task::spawn_blocking(move || DeepForensics::sample_home_top_folders(&home_clone))
        .await
        .map_err(|e| e.to_string())?;

    let snap_id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();
    let snap_records: Vec<cleora_db::FolderSnapshotRecord> = sampled
        .into_iter()
        .map(|(folder_path, sz)| cleora_db::FolderSnapshotRecord {
            id: uuid::Uuid::new_v4().to_string(),
            snapshot_id: snap_id.clone(),
            folder_path,
            size_bytes: sz as i64,
            recorded_at: now.clone(),
        })
        .collect();
    if !snap_records.is_empty() {
        let _ = cleora_db::ScanRepository::record_folder_snapshots(&state.db, &snap_records);
    }

    let folder_history =
        cleora_db::ScanRepository::list_folder_snapshots(&state.db).unwrap_or_default();

    tokio::task::spawn_blocking(move || DeepForensics::analyze(&home, &[], &folder_history))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn find_similar_photos(path: String) -> Result<Vec<PerceptualPhotoGroup>, String> {
    let root = PathBuf::from(path);
    if !root.exists() {
        return Err(format!("Path does not exist: {}", root.display()));
    }
    tokio::task::spawn_blocking(move || PerceptualAnalyzer::find_similar_photos(&root, 400))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn quick_preview_file(path: String) -> Result<FileQuickPreview, String> {
    let target = PathBuf::from(path);
    tokio::task::spawn_blocking(move || PerceptualAnalyzer::quick_preview(&target))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn list_custom_locks(
    state: State<'_, AppState>,
) -> Result<Vec<cleora_db::CustomLockRecord>, String> {
    cleora_db::ScanRepository::list_custom_locks(&state.db).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn add_custom_lock(
    path: String,
    reason: Option<String>,
    state: State<'_, AppState>,
) -> Result<Vec<cleora_db::CustomLockRecord>, String> {
    let trimmed = path.trim().to_string();
    if trimmed.is_empty() {
        return Err("Folder path cannot be empty".into());
    }
    let rec = cleora_db::CustomLockRecord {
        id: uuid::Uuid::new_v4().to_string(),
        path: trimmed.clone(),
        reason,
        created_at: chrono::Utc::now().to_rfc3339(),
    };
    cleora_db::ScanRepository::add_custom_lock(&state.db, &rec).map_err(|e| e.to_string())?;
    cleora_policy::ProtectedPathEngine::add_custom_protected_path(&trimmed);
    cleora_db::ScanRepository::list_custom_locks(&state.db).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn remove_custom_lock(
    id: String,
    state: State<'_, AppState>,
) -> Result<Vec<cleora_db::CustomLockRecord>, String> {
    let current =
        cleora_db::ScanRepository::list_custom_locks(&state.db).map_err(|e| e.to_string())?;
    if let Some(target) = current.iter().find(|r| r.id == id) {
        cleora_policy::ProtectedPathEngine::remove_custom_protected_path(&target.path);
    }
    cleora_db::ScanRepository::remove_custom_lock(&state.db, &id).map_err(|e| e.to_string())?;
    cleora_db::ScanRepository::list_custom_locks(&state.db).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn catalog_external_drive(
    mount_point: String,
    volume_label: String,
    state: State<'_, AppState>,
) -> Result<Vec<cleora_db::ExternalDriveCatalogRecord>, String> {
    let root = PathBuf::from(&mount_point);
    if !root.is_dir() {
        return Err(format!("Drive mount not accessible: {mount_point}"));
    }
    let label_clone = volume_label.clone();
    let mount_clone = mount_point.clone();

    let records = tokio::task::spawn_blocking(move || {
        let now = chrono::Utc::now().to_rfc3339();
        let mut out = Vec::new();
        if let Ok(entries) = std::fs::read_dir(&root) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.file_name()
                    .map(|n| n.to_string_lossy().starts_with('.'))
                    .unwrap_or(false)
                {
                    continue;
                }
                let (size, count) = if p.is_dir() {
                    let mut s = 0u64;
                    let mut c = 0i64;
                    for sub in jwalk::WalkDir::new(&p).follow_links(false).into_iter().flatten() {
                        if sub.file_type().is_file()
                            && let Ok(m) = sub.metadata()
                        {
                            s += m.len();
                            c += 1;
                            if c >= 30_000 {
                                break;
                            }
                        }
                    }
                    (s, c)
                } else {
                    (entry.metadata().map(|m| m.len()).unwrap_or(0), 1)
                };
                out.push(cleora_db::ExternalDriveCatalogRecord {
                    id: uuid::Uuid::new_v4().to_string(),
                    volume_label: label_clone.clone(),
                    volume_mount: mount_clone.clone(),
                    folder_path: p.to_string_lossy().to_string(),
                    size_bytes: size as i64,
                    file_count: count,
                    cataloged_at: now.clone(),
                });
            }
        }
        out.sort_by_key(|r| std::cmp::Reverse(r.size_bytes));
        out.truncate(100);
        out
    })
    .await
    .map_err(|e| e.to_string())?;

    cleora_db::ScanRepository::upsert_external_drive_catalog(&state.db, &volume_label, &records)
        .map_err(|e| e.to_string())?;
    cleora_db::ScanRepository::list_external_drive_catalog(&state.db, None)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn search_external_drive_catalog(
    query: Option<String>,
    state: State<'_, AppState>,
) -> Result<Vec<cleora_db::ExternalDriveCatalogRecord>, String> {
    cleora_db::ScanRepository::list_external_drive_catalog(&state.db, query.as_deref())
        .map_err(|e| e.to_string())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TraySummary {
    pub app_version: String,
    pub mount_point: String,
    pub display_name: String,
    pub capacity_bytes: u64,
    pub used_bytes: u64,
    pub available_bytes: u64,
    pub reclaimable_bytes: u64,
    pub autostart_enabled: bool,
    pub volumes: Vec<VolumeInfo>,
}

#[tauri::command]
pub async fn scan_git_worktrees(
    root_path: Option<String>,
    check_github_prs: Option<bool>,
) -> Result<WorktreeScanReport, String> {
    let root = root_path
        .map(PathBuf::from)
        .filter(|p| p.is_dir())
        .unwrap_or_else(SpaceHogAdvisor::home_dir);
    let check_prs = check_github_prs.unwrap_or(false);
    tokio::task::spawn_blocking(move || WorktreeInspector::scan_worktrees(&root, check_prs))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn remove_git_worktree(
    worktree_path: String,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let target = PathBuf::from(&worktree_path);
    let msg = tokio::task::spawn_blocking(move || WorktreeInspector::remove_clean_worktree(&target))
        .await
        .map_err(|e| e.to_string())??;

    let now = chrono::Utc::now().to_rfc3339();
    let _ = cleora_db::ScanRepository::record_journal_entry(
        &state.db,
        &cleora_db::JournalEntry {
            id: uuid::Uuid::new_v4().to_string(),
            operation_type: "git_worktree_remove".into(),
            status: "completed".into(),
            source_path: worktree_path,
            destination_path: None,
            bytes_expected: 0,
            bytes_verified: 0,
            recovery_note: Some(msg.clone()),
            created_at: now.clone(),
            updated_at: now,
        },
    );
    state.invalidate_audit_cache();
    Ok(msg)
}

#[tauri::command]
pub fn get_autostart_enabled() -> bool {
    AutostartManager::is_enabled()
}

#[tauri::command]
pub fn set_autostart_enabled(enabled: bool) -> Result<bool, String> {
    AutostartManager::set_enabled(enabled)
}

#[tauri::command]
pub async fn check_for_updates() -> Result<UpdateCheckResult, String> {
    tokio::task::spawn_blocking(|| UpdateChecker::check_for_updates_trusted("0.5.0"))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn download_verified_update(
    version: String,
    asset_name: String,
    asset_url: String,
    expected_sha256: Option<String>,
    expected_size_bytes: Option<u64>,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<VerifiedUpdateArtifact, String> {
    let updates_dir = state.app_dir.join("updates");
    let cancel_token = state.active_update_cancel.clone();
    let app_handle = app.clone();

    tokio::task::spawn_blocking(move || {
        UpdateChecker::download_and_verify_update(
            "0.5.0",
            &version,
            &asset_name,
            &asset_url,
            expected_sha256.as_deref(),
            expected_size_bytes,
            &updates_dir,
            cancel_token,
            move |progress| {
                let _ = app_handle.emit("update:progress", progress);
            },
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn cancel_update_download(state: State<'_, AppState>) -> bool {
    state.active_update_cancel.store(true, Ordering::Relaxed);
    true
}

#[tauri::command]
pub async fn verify_cached_update_file(
    file_path: String,
    expected_sha256: Option<String>,
) -> Result<bool, String> {
    tokio::task::spawn_blocking(move || {
        UpdateChecker::verify_cached_update_file(&file_path, expected_sha256.as_deref())
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn launch_verified_update_installer(
    file_path: String,
    expected_sha256: Option<String>,
) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        UpdateChecker::launch_verified_installer(&file_path, expected_sha256.as_deref())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn open_external_url(url: String) -> Result<(), String> {
    UpdateChecker::open_verified_external_url(&url)
}

#[tauri::command]
pub fn get_tray_summary(state: State<'_, AppState>) -> TraySummary {
    let volumes = VolumeProvider::list_volumes();
    let primary = volumes
        .iter()
        .find(|v| !v.is_network && v.capacity_bytes > 0)
        .or_else(|| volumes.first());

    let (mount_point, display_name, capacity_bytes, used_bytes, available_bytes) = primary
        .map(|v| {
            let used = if v.used_bytes > 0 {
                v.used_bytes
            } else {
                v.capacity_bytes.saturating_sub(v.available_bytes)
            };
            (
                v.mount_point.clone(),
                v.display_name.clone(),
                v.capacity_bytes,
                used,
                v.available_bytes,
            )
        })
        .unwrap_or_else(|| ("/".into(), "Primary Drive".into(), 0, 0, 0));

    let reclaimable_bytes = *state.tray_reclaimable_bytes.lock().unwrap();

    TraySummary {
        app_version: "0.5.0".into(),
        mount_point,
        display_name,
        capacity_bytes,
        used_bytes,
        available_bytes,
        reclaimable_bytes,
        autostart_enabled: AutostartManager::is_enabled(),
        volumes,
    }
}

#[tauri::command]
pub fn open_main_window(view: Option<String>, app: AppHandle) {
    if let Some(popover) = app.get_webview_window("tray-popover") {
        let _ = popover.hide();
    }
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
        if let Some(v) = view {
            let _ = app.emit("tray:navigate", v);
        }
    }
}
