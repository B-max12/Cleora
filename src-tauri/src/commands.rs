use crate::state::AppState;
use headcleaner_core::classification::{Classifier, Suggestion};
use headcleaner_core::cleanup::{CleanupExecutionSummary, CleanupExecutor};
use headcleaner_core::duplicates::{DuplicateDetector, DuplicateGroup};
use headcleaner_core::planning::{CleanupPlan, PlanBuilder, PlanItem};
use headcleaner_core::recovery::RecoveryManager;
use headcleaner_core::scan::{ScanProgress, ScanResult, Scanner};
use headcleaner_platform::{InstalledSoftware, SoftwareInventoryProvider, VolumeInfo, VolumeProvider};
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
        app_name: "HeadCleaner".into(),
        app_version: "0.1.0".into(),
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

    let cancel_token = state.active_scan_cancel.clone();
    let app_handle = app.clone();

    // Run scan in background blocking thread
    let result = tokio::task::spawn_blocking(move || {
        Scanner::scan_directory(&scan_id, &target_path, cancel_token, |prog: ScanProgress| {
            let _ = app_handle.emit("scan:progress", prog);
        })
    })
    .await
    .map_err(|e| e.to_string())?;

    // Classify suggestions and find duplicates
    let classifier = Classifier::new();
    let mut suggestions = Vec::new();
    let mut candidate_file_paths = Vec::new();

    for entry in &result.entries {
        if entry.is_dir {
            if let Some(sug) = classifier.classify_path(&entry.path, entry.size_bytes) {
                suggestions.push(sug);
            }
        } else if !entry.is_symlink && entry.size_bytes > 0 {
            candidate_file_paths.push(entry.path.clone());
        }
    }

    let duplicates = tokio::task::spawn_blocking(move || {
        DuplicateDetector::find_exact_duplicates(&candidate_file_paths)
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

#[tauri::command]
pub fn execute_cleanup_plan(items: Vec<PlanItem>) -> Result<CleanupExecutionSummary, String> {
    CleanupExecutor::execute_plan(&items).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn restore_item(source: String, target: String, allow_alternative: bool) -> Result<String, String> {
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
    // For Linux desktop entries, reveal desktop file or trigger package manager info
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
    headcleaner_platform::reveal_in_file_manager(&path)
}
