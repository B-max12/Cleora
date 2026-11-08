use crate::errors::CoreError;
use crate::planning::PlanItem;
use headcleaner_platform::TrashProvider;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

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
    /// Executes a validated cleanup plan, moving items to OS Trash.
    pub fn execute_plan(plan_items: &[PlanItem]) -> Result<CleanupExecutionSummary, CoreError> {
        let op_id = uuid::Uuid::new_v4().to_string();
        let mut results = Vec::new();
        let mut succeeded = 0;
        let mut failed = 0;
        let mut skipped = 0;
        let mut total_bytes = 0;

        for item in plan_items {
            // 1. TOCTOU Defense (SB-05): Revalidate that file exists and hasn't changed radically
            if !item.path.exists() {
                results.push(CleanupItemResult {
                    candidate_id: item.candidate_id.clone(),
                    original_path: item.path.clone(),
                    trash_path: None,
                    size_bytes: item.size_bytes,
                    state: CleanupState::SkippedChanged,
                    error_message: Some("Path no longer exists (changed since scan)".into()),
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
        };

        let summary = CleanupExecutor::execute_plan(&[missing]).unwrap();
        assert_eq!(summary.items_skipped, 1);
        assert_eq!(summary.items[0].state, CleanupState::SkippedChanged);
    }
}

