use crate::errors::CoreError;
use crate::planning::PlanItem;
use cleora_platform::TrashProvider;
use cleora_policy::ProtectedPathEngine;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::time::UNIX_EPOCH;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CleanupState {
    Prepared,
    Executing,
    Verified,
    Completed,
    SkippedChanged,
    Failed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CleanupItemResult {
    pub candidate_id: String,
    pub original_path: PathBuf,
    pub trash_path: Option<PathBuf>,
    pub size_bytes: u64,
    pub state: CleanupState,
    pub error_message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CleanupExecutionSummary {
    pub operation_id: String,
    pub items: Vec<CleanupItemResult>,
    pub items_succeeded: usize,
    pub items_failed: usize,
    pub items_skipped: usize,
    pub total_bytes_affected: u64,
}

pub struct CleanupExecutor;

impl CleanupExecutor {
    /// Verifies TOCTOU invariants (SB-05): path still exists, is not protected, did not swap
    /// file type / turn into a symlink, and matches expected inode + mtime when provided.
    fn verify_toctou(item: &PlanItem) -> Result<(), String> {
        if ProtectedPathEngine::is_protected(&item.path) {
            return Err("Path is protected by safety policy (R0)".into());
        }

        let meta = fs::symlink_metadata(&item.path)
            .map_err(|_| "Path no longer exists (changed since scan)".to_string())?;

        if meta.file_type().is_symlink() {
            return Err("TOCTOU guard: target turned into a symbolic link since scan".into());
        }

        if meta.is_dir() != item.is_dir {
            return Err("TOCTOU guard: target file type changed between scan and cleanup".into());
        }

        #[cfg(unix)]
        if let Some(expected_ino) = item.expected_inode {
            use std::os::unix::fs::MetadataExt;
            let actual_ino = meta.ino();
            if actual_ino != expected_ino {
                return Err(format!(
                    "TOCTOU guard: inode changed ({expected_ino} -> {actual_ino}) since scan"
                ));
            }
        }

        if let Some(expected_mtime) = item.expected_mtime_secs
            && let Ok(mod_time) = meta.modified()
            && let Ok(dur) = mod_time.duration_since(UNIX_EPOCH)
        {
            let actual_mtime = dur.as_secs() as i64;
            if actual_mtime != expected_mtime {
                return Err(format!(
                    "TOCTOU guard: modification timestamp changed ({expected_mtime} -> {actual_mtime}) since scan"
                ));
            }
        }

        Ok(())
    }

    /// Executes a validated cleanup plan, moving items to OS Trash.
    pub fn execute_plan(plan_items: &[PlanItem]) -> Result<CleanupExecutionSummary, CoreError> {
        let op_id = uuid::Uuid::new_v4().to_string();
        let mut results = Vec::new();
        let mut succeeded = 0;
        let mut failed = 0;
        let mut skipped = 0;
        let mut total_bytes = 0;

        for item in plan_items {
            // 1. TOCTOU Defense (SB-05): verify existence, type, inode, and mtime before touching disk
            if let Err(reason) = Self::verify_toctou(item) {
                results.push(CleanupItemResult {
                    candidate_id: item.candidate_id.clone(),
                    original_path: item.path.clone(),
                    trash_path: None,
                    size_bytes: item.size_bytes,
                    state: CleanupState::SkippedChanged,
                    error_message: Some(reason),
                });
                skipped += 1;
                continue;
            }

            // 2. Perform recoverable move via TrashProvider
            match TrashProvider::move_to_trash(&item.path) {
                Ok(trash_dest) => {
                    results.push(CleanupItemResult {
                        candidate_id: item.candidate_id.clone(),
                        original_path: item.path.clone(),
                        trash_path: Some(trash_dest),
                        size_bytes: item.size_bytes,
                        state: CleanupState::Completed,
                        error_message: None,
                    });
                    succeeded += 1;
                    total_bytes += item.size_bytes;
                }
                Err(e) => {
                    results.push(CleanupItemResult {
                        candidate_id: item.candidate_id.clone(),
                        original_path: item.path.clone(),
                        trash_path: None,
                        size_bytes: item.size_bytes,
                        state: CleanupState::Failed,
                        error_message: Some(e.to_string()),
                    });
                    failed += 1;
                }
            }
        }

        Ok(CleanupExecutionSummary {
            operation_id: op_id,
            items: results,
            items_succeeded: succeeded,
            items_failed: failed,
            items_skipped: skipped,
            total_bytes_affected: total_bytes,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_execute_plan_skips_mutated_or_missing_files() {
        let missing = PlanItem {
            candidate_id: "test-missing".into(),
            path: PathBuf::from("/non/existent/path/12345.tmp"),
            size_bytes: 100,
            is_dir: false,
            risk_label: "low".into(),
            action: "trash".into(),
            expected_inode: None,
            expected_mtime_secs: None,
        };

        let summary = CleanupExecutor::execute_plan(&[missing]).unwrap();
        assert_eq!(summary.items_skipped, 1);
        assert_eq!(summary.items[0].state, CleanupState::SkippedChanged);
    }

    #[test]
    fn test_execute_plan_blocks_toctou_inode_and_mtime_mismatch() {
        let tmp = tempfile::tempdir().unwrap();
        let f = tmp.path().join("sample.log");
        fs::write(&f, b"original content").unwrap();

        let item = PlanItem {
            candidate_id: "toctou-1".into(),
            path: f.clone(),
            size_bytes: 16,
            is_dir: false,
            risk_label: "low".into(),
            action: "trash".into(),
            expected_inode: Some(999_999_999),
            expected_mtime_secs: Some(1_000_000),
        };

        let summary = CleanupExecutor::execute_plan(&[item]).unwrap();
        assert_eq!(summary.items_skipped, 1);
        assert_eq!(summary.items_succeeded, 0);
        assert_eq!(summary.items[0].state, CleanupState::SkippedChanged);
        assert!(f.exists(), "Mutated file must remain untouched");
    }
}
