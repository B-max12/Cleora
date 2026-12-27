use crate::errors::CoreError;
use cleora_policy::ProtectedPathEngine;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::time::UNIX_EPOCH;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlanItem {
    pub candidate_id: String,
    pub path: PathBuf,
    pub size_bytes: u64,
    pub is_dir: bool,
    pub risk_label: String,
    pub action: String, // "trash" | "vault"
    /// Optional TOCTOU identity snapshot (Unix inode / file id) captured at plan time.
    #[serde(default)]
    pub expected_inode: Option<u64>,
    /// Optional TOCTOU modification timestamp (Unix epoch seconds) captured at plan time.
    #[serde(default)]
    pub expected_mtime_secs: Option<i64>,
}

impl PlanItem {
    /// Populates `expected_inode` and `expected_mtime_secs` from current filesystem metadata
    /// if they were not already provided by the caller.
    pub fn capture_identity_if_missing(&mut self) {
        let Ok(meta) = fs::symlink_metadata(&self.path) else {
            return;
        };
        if self.expected_mtime_secs.is_none()
            && let Ok(mod_time) = meta.modified()
            && let Ok(dur) = mod_time.duration_since(UNIX_EPOCH)
        {
            self.expected_mtime_secs = Some(dur.as_secs() as i64);
        }
        #[cfg(unix)]
        if self.expected_inode.is_none() {
            use std::os::unix::fs::MetadataExt;
            self.expected_inode = Some(meta.ino());
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CleanupPlan {
    pub plan_id: String,
    pub items: Vec<PlanItem>,
    pub total_logical_bytes: u64,
    pub estimated_reclaimable_bytes: u64,
    pub blocked_items: Vec<(PathBuf, String)>,
}

pub struct PlanBuilder;

impl PlanBuilder {
    pub fn build_plan(candidates: Vec<PlanItem>) -> Result<CleanupPlan, CoreError> {
        let mut valid_items = Vec::new();
        let mut blocked_items = Vec::new();

        // 1. Invariant: Filter out any protected paths (SB-01)
        for mut item in candidates {
            if ProtectedPathEngine::is_protected(&item.path) {
                blocked_items.push((
                    item.path.clone(),
                    "Item is in a protected system path (R0)".into(),
                ));
            } else {
                item.capture_identity_if_missing();
                valid_items.push(item);
            }
        }

        // 2. Overlap Reduction: Sort by path length so parents come first
        valid_items.sort_by_key(|i| i.path.as_os_str().len());
        let mut deduplicated: Vec<PlanItem> = Vec::new();

        for item in valid_items {
            let is_child_of_existing = deduplicated.iter().any(|existing| {
                existing.is_dir
                    && item.path.starts_with(&existing.path)
                    && item.path != existing.path
            });

            if !is_child_of_existing {
                deduplicated.push(item);
            }
        }

        let total_logical_bytes: u64 = deduplicated.iter().map(|i| i.size_bytes).sum();

        Ok(CleanupPlan {
            plan_id: uuid::Uuid::new_v4().to_string(),
            items: deduplicated,
            total_logical_bytes,
            estimated_reclaimable_bytes: total_logical_bytes,
            blocked_items,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_overlap_reduction_deduplicates_nested_children() {
        let parent = PlanItem {
            candidate_id: "1".into(),
            path: PathBuf::from("/test/node_modules"),
            size_bytes: 1000,
            is_dir: true,
            risk_label: "moderate".into(),
            action: "trash".into(),
            expected_inode: None,
            expected_mtime_secs: None,
        };

        let child = PlanItem {
            candidate_id: "2".into(),
            path: PathBuf::from("/test/node_modules/package/dist/bundle.js"),
            size_bytes: 200,
            is_dir: false,
            risk_label: "moderate".into(),
            action: "trash".into(),
            expected_inode: None,
            expected_mtime_secs: None,
        };

        let plan = PlanBuilder::build_plan(vec![parent, child]).unwrap();
        assert_eq!(
            plan.items.len(),
            1,
            "Child item should be deduplicated inside parent"
        );
        assert_eq!(plan.total_logical_bytes, 1000);
    }
}
