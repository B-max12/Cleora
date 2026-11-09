use crate::state::AppState;
use cleora_core::catalog::{SpaceHogAdvisor, SystemAuditReport};
use cleora_core::classification::{Classifier, Suggestion};
use cleora_core::cleanup::{CleanupExecutionSummary, CleanupExecutor};
use cleora_core::duplicates::{DuplicateDetector, DuplicateGroup};
use cleora_core::mover::{DriveMover, MoveResult};
use cleora_core::planning::{CleanupPlan, PlanBuilder, PlanItem};
use cleora_core::recovery::RecoveryManager;
use cleora_core::scan::{ScanProgress, ScanResult, Scanner};
use cleora_platform::{
    InstalledSoftware, SoftwareInventoryProvider, ToolExecutionResult, ToolRunner, VolumeInfo,
    VolumeProvider,
};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_dialog::DialogExt;

#[derive(Debug, Serialize, Deserialize)]
pub struct SystemOverview {
    pub app_name: String,
    pub app_version: String,
    pub os_name: String,
    pub volumes_count: usize,
    pub db_status: String,
}

#[tauri::command]
pub fn get_system_overview(_state: State<'_, AppState>) -> SystemOverview {
    let volumes = VolumeProvider::list_volumes();
    SystemOverview {
        app_name: "Cleora".into(),
        app_version: "0.2.0".into(),
        os_name: std::env::consts::OS.to_string(),
        volumes_count: volumes.len(),
        db_status: "online".into(),
    }
}

#[tauri::command]
pub fn list_volumes() -> Vec<VolumeInfo> {
    VolumeProvider::list_volumes()
}

#[tauri::command]
pub async fn get_system_audit(
    extra_path: Option<String>,
    state: State<'_, AppState>,
) -> Result<SystemAuditReport, String> {
    let extra = extra_path.map(PathBuf::from);
    let report = tokio::task::spawn_blocking(move || {
        SpaceHogAdvisor::analyze_system(extra.as_deref())
    })
    .await
    .map_err(|e| e.to_string())?;

    *state.latest_audit.lock().unwrap() = Some(report.clone());
    Ok(report)
}

#[tauri::command]
pub async fn start_scan(
    path: String,
    _mode: String,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<ScanResult, String> {
    let target_path = PathBuf::from(&path);
    if !target_path.exists() {
        return Err(format!("Target path does not exist: {path}"));
    }

    let scan_id = uuid::Uuid::new_v4().to_string();
    state.active_scan_cancel.store(false, Ordering::Relaxed);

    let _ = cleora_db::ScanRepository::create_session(&state.db, &scan_id, &_mode, &path);

    let cancel_token = state.active_scan_cancel.clone();
    let app_handle = app.clone();
    let scan_id_cloned = scan_id.clone();

    // Run scan in background blocking thread
    let mut result = tokio::task::spawn_blocking(move || {
        Scanner::scan_directory(&scan_id_cloned, &target_path, cancel_token, |prog: ScanProgress| {
            let _ = app_handle.emit("scan:progress", prog);
        })
    })
    .await
    .map_err(|e| e.to_string())?;

    // Sort entries by size descending so largest folders & files appear first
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

    // Classify suggestions (deduplicating nested node_modules and dropping 0-byte items)
    let classifier = Classifier::new();
    let suggestions = classifier.classify_entries(&result.entries);

    // Collect eligible user files for duplicate detection (min 100 KB, excluding .git/node_modules/caches)
    let candidate_file_paths: Vec<PathBuf> = result
        .entries
        .iter()
        .filter(|e| !e.is_dir && !e.is_symlink && !e.is_protected && e.size_bytes >= 100 * 1024)
        .map(|e| e.path.clone())
        .collect();

    let duplicates = tokio::task::spawn_blocking(move || {
        DuplicateDetector::find_exact_duplicates_with_min_size(&candidate_file_paths, 100 * 1024)
    })
    .await
    .map_err(|e| e.to_string())?;

    // Store in state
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

    // Record in SQLite
    let op_id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();
    let op_record = cleora_db::CleanupOperationRecord {
        id: op_id.clone(),
        created_at: now,
        kind: "trash".into(),
        state: "completed".into(),
        estimate_bytes: summary.total_bytes_affected as i64,
        observed_delta_bytes: observed_delta,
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

    let _ = cleora_db::ScanRepository::record_cleanup_operation(&state.db, &op_record, &item_records);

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

    // Record in SQLite audit log
    let op_id = uuid::Uuid::new_v4().to_string();
    let op_record = cleora_db::CleanupOperationRecord {
        id: op_id,
        created_at: chrono::Utc::now().to_rfc3339(),
        kind: format!("tool:{action_id}"),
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
    let res = tokio::task::spawn_blocking(move || DriveMover::move_and_symlink(&src, &dst))
        .await
        .map_err(|e| e.to_string())??;

    let op_id = uuid::Uuid::new_v4().to_string();
    let op_record = cleora_db::CleanupOperationRecord {
        id: op_id,
        created_at: chrono::Utc::now().to_rfc3339(),
        kind: "move_to_drive".into(),
        state: "completed".into(),
        estimate_bytes: res.bytes_moved as i64,
        observed_delta_bytes: res.bytes_moved as i64,
        items_count: res.files_copied,
    };
    let _ = cleora_db::ScanRepository::record_cleanup_operation(&state.db, &op_record, &[]);

    Ok(res)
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
pub fn list_software() -> Vec<InstalledSoftware> {
    SoftwareInventoryProvider::list_software()
}

#[tauri::command]
pub fn open_uninstaller(app_id: String) -> Result<bool, String> {
    tracing::info!("Requested uninstaller delegation for {}", app_id);
    Ok(true)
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
