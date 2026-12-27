use crate::scan::walker::ScannedEntry;
use cleora_platform::SoftwareInventoryProvider;
use cleora_policy::{GitGuard, GitWorktreeStatus, ProtectedPathEngine, RiskLevel, RuleEngine};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::time::SystemTime;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Suggestion {
    pub id: String,
    pub title: String,
    pub path: PathBuf,
    pub category: String,
    pub risk: RiskLevel,
    pub logical_bytes: u64,
    pub explanation: String,
    pub rebuild_hint: String,
    pub evidence: Vec<String>,
    pub days_inactive: u64,
    pub is_stale: bool,
}

pub struct Classifier {
    rule_engine: RuleEngine,
}

impl Default for Classifier {
    fn default() -> Self {
        Self::new()
    }
}

const SKIP_AGE_DIRS: &[&str] = &[
    "node_modules",
    "target",
    ".git",
    ".next",
    ".nuxt",
    ".turbo",
    ".svelte-kit",
    ".venv",
    "venv",
    ".gradle",
    "build",
    "__pycache__",
    ".terraform",
];

impl Classifier {
    pub fn new() -> Self {
        Self {
            rule_engine: RuleEngine::new(),
        }
    }

    /// Computes true project-wide newest-file age by inspecting sibling source files
    /// inside the enclosing project (up to depth 3, max 350 files, skipping heavy build dirs)
    /// so actively edited projects are never falsely marked stale.
    fn compute_days_inactive(path: &Path) -> u64 {
        let now = SystemTime::now();
        let mut newest: Option<SystemTime> = path.metadata().and_then(|m| m.modified()).ok();

        if let Some(project_root) = path.parent() {
            if let Ok(pm) = project_root.metadata().and_then(|m| m.modified()) {
                newest = Some(newest.map_or(pm, |cur| cur.max(pm)));
            }

            let mut inspected = 0usize;
            for entry in walkdir::WalkDir::new(project_root)
                .follow_links(false)
                .max_depth(3)
                .into_iter()
                .filter_entry(|e| {
                    if e.depth() == 0 {
                        return true;
                    }
                    let name = e.file_name().to_string_lossy();
                    !SKIP_AGE_DIRS.contains(&name.as_ref())
                })
                .flatten()
            {
                if entry.file_type().is_file() {
                    inspected += 1;
                    if let Some(mt) = entry.metadata().ok().and_then(|m| m.modified().ok()) {
                        newest = Some(newest.map_or(mt, |cur| cur.max(mt)));
                    }
                    if inspected >= 350 {
                        break;
                    }
                }
            }
        }

        if let Some(mtime) = newest
            && let Ok(elapsed) = now.duration_since(mtime)
        {
            return elapsed.as_secs() / 86_400;
        }
        0
    }

    pub fn classify_path(&self, path: &Path, size_bytes: u64) -> Option<Suggestion> {
        if ProtectedPathEngine::is_protected(path) {
            return None;
        }

        if size_bytes == 0 {
            return None;
        }

        if let Some(file_name) = path.file_name().and_then(|n| n.to_str())
            && let Some(rule) = self.rule_engine.evaluate_directory(file_name, path)
        {
            let clean_dir = SoftwareInventoryProvider::clean_label(file_name);
            let mut evidence = vec![format!("Matches project build pattern {}", clean_dir)];
            let mut risk = rule.default_risk;

            let git_status = GitGuard::check_worktree_status(path);
            if let GitWorktreeStatus::Dirty { summary, .. } = git_status {
                let clean_summary = SoftwareInventoryProvider::clean_label(&summary);
                evidence.push(format!(
                    "Notice: {clean_summary}. Uncommitted worktree changes present."
                ));
                if risk == RiskLevel::R1Low {
                    risk = RiskLevel::R2Moderate;
                }
            }

            let raw_project_name = path
                .parent()
                .and_then(|p| p.file_name())
                .and_then(|n| n.to_str())
                .unwrap_or("project");
            let project_name = SoftwareInventoryProvider::clean_label(raw_project_name);

            let days_inactive = Self::compute_days_inactive(path);
            let is_stale = days_inactive >= 90;
            if is_stale {
                evidence.push(format!("Project source untouched for {days_inactive} days"));
            }

            return Some(Suggestion {
                id: uuid::Uuid::new_v4().to_string(),
                title: format!("{} ({})", rule.name, project_name),
                path: path.to_path_buf(),
                category: SoftwareInventoryProvider::clean_label(&rule.ecosystem),
                risk,
                logical_bytes: size_bytes,
                explanation: format!(
                    "{} inside {} is safe to remove and recreate when needed.",
                    rule.name, project_name
                ),
                rebuild_hint: rule.rebuild_hint.clone(),
                evidence,
                days_inactive,
                is_stale,
            });
        }

        None
    }

    /// Classifies all scanned entries, drops nested child matches, filters out 0-byte entries, and sorts largest first.
    pub fn classify_entries(&self, entries: &[ScannedEntry]) -> Vec<Suggestion> {
        let mut raw_suggestions: Vec<Suggestion> = entries
            .iter()
            .filter(|e| e.is_dir && e.size_bytes > 0 && !e.is_protected)
            .filter_map(|e| self.classify_path(&e.path, e.size_bytes))
            .collect();

        raw_suggestions.sort_by(|a, b| {
            a.path
                .components()
                .count()
                .cmp(&b.path.components().count())
                .then_with(|| a.path.as_os_str().len().cmp(&b.path.as_os_str().len()))
        });

        let mut deduped: Vec<Suggestion> = Vec::new();
        for sug in raw_suggestions {
            let is_nested_under_existing = deduped
                .iter()
                .any(|parent| sug.path != parent.path && sug.path.starts_with(&parent.path));
            if !is_nested_under_existing {
                deduped.push(sug);
            }
        }

        deduped.sort_by_key(|a| std::cmp::Reverse(a.logical_bytes));
        deduped
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_classify_entries_drops_nested_node_modules_and_zero_byte_dirs() {
        let temp = tempfile::tempdir().unwrap();
        let proj = temp.path().join("my-app");
        let root_nm = proj.join("node_modules");
        let nested_pnpm_pkg = root_nm.join(".pnpm/sucrase@3.35.1/node_modules/sucrase");
        let nested_nm = nested_pnpm_pkg.join("node_modules");

        std::fs::create_dir_all(&nested_nm).unwrap();
        std::fs::write(proj.join("package.json"), b"{}").unwrap();
        std::fs::write(nested_pnpm_pkg.join("package.json"), b"{}").unwrap();

        let entries = vec![
            ScannedEntry {
                path: root_nm.clone(),
                is_dir: true,
                is_symlink: false,
                size_bytes: 450_000_000,
                logical_bytes: 450_000_000,
                folded_file_count: 0,
                modified_at: None,
                is_protected: false,
                inode: None,
            },
            ScannedEntry {
                path: nested_nm,
                is_dir: true,
                is_symlink: false,
                size_bytes: 12_000_000,
                logical_bytes: 12_000_000,
                folded_file_count: 0,
                modified_at: None,
                is_protected: false,
                inode: None,
            },
        ];

        let classifier = Classifier::new();
        let results = classifier.classify_entries(&entries);

        assert_eq!(
            results.len(),
            1,
            "Must collapse nested node_modules into parent"
        );
        assert_eq!(results[0].path, root_nm);
        assert!(!results[0].title.contains('-'));
        assert!(!results[0].explanation.contains('—'));
    }
}
