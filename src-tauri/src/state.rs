use cleora_core::catalog::SystemAuditReport;
use cleora_core::classification::Suggestion;
use cleora_core::duplicates::DuplicateGroup;
use cleora_core::scan::ScanResult;
use cleora_db::Database;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};

#[derive(Clone)]
pub struct AppState {
    pub db: Database,
    pub active_scan_cancel: Arc<AtomicBool>,
    pub latest_scan: Arc<Mutex<Option<ScanResult>>>,
    pub latest_suggestions: Arc<Mutex<Vec<Suggestion>>>,
    pub latest_duplicates: Arc<Mutex<Vec<DuplicateGroup>>>,
    pub latest_audit: Arc<Mutex<Option<SystemAuditReport>>>,
}

impl Default for AppState {
    fn default() -> Self {
        Self::new()
    }
}

impl AppState {
    pub fn new() -> Self {
        let app_dir = dirs_or_fallback();
        std::fs::create_dir_all(&app_dir).unwrap_or_default();
        let db_path = app_dir.join("cleora.db");

        // One-time migration from legacy HeadCleaner DB if present
        if !db_path.exists()
            && let Some(legacy_db) = legacy_db_path()
            && legacy_db.exists()
        {
            let _ = std::fs::copy(&legacy_db, &db_path);
        }

        let db = Database::open(&db_path).unwrap_or_else(|_| Database::in_memory().unwrap());

        Self {
            db,
            active_scan_cancel: Arc::new(AtomicBool::new(false)),
            latest_scan: Arc::new(Mutex::new(None)),
            latest_suggestions: Arc::new(Mutex::new(Vec::new())),
            latest_duplicates: Arc::new(Mutex::new(Vec::new())),
            latest_audit: Arc::new(Mutex::new(None)),
        }
    }
}

fn dirs_or_fallback() -> std::path::PathBuf {
    if let Ok(home) = std::env::var("HOME") {
        std::path::PathBuf::from(home).join(".local/share/cleora")
    } else if let Ok(appdata) = std::env::var("APPDATA") {
        std::path::PathBuf::from(appdata).join("cleora")
    } else {
        std::env::temp_dir().join("cleora")
    }
}

fn legacy_db_path() -> Option<std::path::PathBuf> {
    if let Ok(home) = std::env::var("HOME") {
        Some(std::path::PathBuf::from(home).join(".local/share/headcleaner/headcleaner.db"))
    } else if let Ok(appdata) = std::env::var("APPDATA") {
        Some(std::path::PathBuf::from(appdata).join("headcleaner/headcleaner.db"))
    } else {
        None
    }
}
