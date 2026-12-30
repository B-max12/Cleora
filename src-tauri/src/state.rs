use cleora_core::catalog::SystemAuditReport;
use cleora_core::classification::Suggestion;
use cleora_core::duplicates::DuplicateGroup;
use cleora_core::scan::ScanResult;
use cleora_db::Database;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};
use std::time::Instant;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScheduleSettings {
    pub enabled: bool,
    pub frequency_days: u32,
    pub last_run_at: Option<String>,
    pub last_reclaimed_bytes: u64,
}

impl Default for ScheduleSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            frequency_days: 7,
            last_run_at: None,
            last_reclaimed_bytes: 0,
        }
    }
}

pub type AuditCacheEntry = (Instant, Option<String>, SystemAuditReport);

#[derive(Clone)]
pub struct AppState {
    pub db: Database,
    pub app_dir: PathBuf,
    pub active_scan_cancel: Arc<AtomicBool>,
    pub active_update_cancel: Arc<AtomicBool>,
    pub low_disk_notified: Arc<AtomicBool>,
    pub latest_scan: Arc<Mutex<Option<ScanResult>>>,
    pub latest_suggestions: Arc<Mutex<Vec<Suggestion>>>,
    pub latest_duplicates: Arc<Mutex<Vec<DuplicateGroup>>>,
    pub latest_audit: Arc<Mutex<Option<AuditCacheEntry>>>,
    pub schedule_settings: Arc<Mutex<ScheduleSettings>>,
    pub last_tray_free_bytes: Arc<Mutex<Option<u64>>>,
    pub tray_reclaimable_bytes: Arc<Mutex<u64>>,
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

        let schedule_path = app_dir.join("schedule.json");
        let schedule_settings = std::fs::read_to_string(&schedule_path)
            .ok()
            .and_then(|s| serde_json::from_str::<ScheduleSettings>(&s).ok())
            .unwrap_or_default();

        Self {
            db,
            app_dir,
            active_scan_cancel: Arc::new(AtomicBool::new(false)),
            active_update_cancel: Arc::new(AtomicBool::new(false)),
            low_disk_notified: Arc::new(AtomicBool::new(false)),
            latest_scan: Arc::new(Mutex::new(None)),
            latest_suggestions: Arc::new(Mutex::new(Vec::new())),
            latest_duplicates: Arc::new(Mutex::new(Vec::new())),
            latest_audit: Arc::new(Mutex::new(None)),
            schedule_settings: Arc::new(Mutex::new(schedule_settings)),
            last_tray_free_bytes: Arc::new(Mutex::new(None)),
            tray_reclaimable_bytes: Arc::new(Mutex::new(0)),
        }
    }

    pub fn save_schedule(&self, settings: &ScheduleSettings) {
        let schedule_path = self.app_dir.join("schedule.json");
        if let Ok(json) = serde_json::to_string_pretty(settings) {
            let _ = std::fs::write(schedule_path, json);
        }
    }

    pub fn invalidate_audit_cache(&self) {
        *self.latest_audit.lock().unwrap() = None;
    }
}

fn dirs_or_fallback() -> PathBuf {
    if let Ok(home) = std::env::var("HOME") {
        PathBuf::from(home).join(".local/share/cleora")
    } else if let Ok(appdata) = std::env::var("APPDATA") {
        PathBuf::from(appdata).join("cleora")
    } else {
        std::env::temp_dir().join("cleora")
    }
}

fn legacy_db_path() -> Option<PathBuf> {
    if let Ok(home) = std::env::var("HOME") {
        Some(PathBuf::from(home).join(".local/share/headcleaner/headcleaner.db"))
    } else if let Ok(appdata) = std::env::var("APPDATA") {
        Some(PathBuf::from(appdata).join("headcleaner/headcleaner.db"))
    } else {
        None
    }
}
