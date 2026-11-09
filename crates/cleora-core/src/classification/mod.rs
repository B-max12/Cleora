use crate::scan::walker::ScannedEntry;
use cleora_policy::{GitGuard, GitWorktreeStatus, ProtectedPathEngine, RiskLevel, RuleEngine};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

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
}

pub struct Classifier {
    rule_engine: RuleEngine,
}

impl Default for Classifier {
    fn default() -> Self {
        Self::new()
    }
}

impl Classifier {
    pub fn new() -> Self {
        Self {
            rule_engine: RuleEngine::new(),
        }
    }

    pub fn classify_path(&self, path: &Path, size_bytes: u64) -> Option<Suggestion> {
        // Invariant: Protected paths are R0
        if ProtectedPathEngine::is_protected(path) {
            return None; // Protected files are not cleanup suggestions
        }

        // Never suggest 0-byte empty folders
        if size_bytes == 0 {
            return None;
        }

        if let Some(file_name) = path.file_name().and_then(|n| n.to_str())
            && let Some(rule) = self.rule_engine.evaluate_directory(file_name, path)
        {
            let mut evidence = vec![format!("Matches pattern '{}'", file_name)];
            let mut risk = rule.default_risk;

            // SB-03: VCS Dirty Workspace Verification Guard
            let git_status = GitGuard::check_worktree_status(path);
            if let GitWorktreeStatus::Dirty { summary, .. } = git_status {
                evidence.push(format!(
                    "Warning: {summary}. Uncommitted worktree changes present. Rebuilding could be impacted."
                ));
                if risk == RiskLevel::R1Low {
                    risk = RiskLevel::R2Moderate;
                }
            }

            let project_name = path
                .parent()
                .and_then(|p| p.file_name())
                .and_then(|n| n.to_str())
                .unwrap_or("project");

            return Some(Suggestion {
                id: uuid::Uuid::new_v4().to_string(),
                title: format!("{} ({})", rule.name, project_name),
                path: path.to_path_buf(),
                category: rule.ecosystem.clone(),
                risk,
                logical_bytes: size_bytes,
                explanation: format!(
                    "{} inside '{}' — safe to remove and re-create when needed.",
                    rule.name, project_name
                ),
                rebuild_hint: rule.rebuild_hint.clone(),
                evidence,
            });
        }

        None
    }

    /// Classifies all scanned entries, drops nested child matches (e.g. `node_modules` inside `.pnpm`),
    /// filters out 0-byte entries, and sorts largest-first.
    pub fn classify_entries(&self, entries: &[ScannedEntry]) -> Vec<Suggestion> {
        let mut raw_suggestions: Vec<Suggestion> = entries
            .iter()
            .filter(|e| e.is_dir && e.size_bytes > 0 && !e.is_protected)
            .filter_map(|e| self.classify_path(&e.path, e.size_bytes))
            .collect();

        // Sort by path depth/length ascending so parent folders come before nested folders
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

        // Sort by size descending (largest savings first)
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
                modified_at: None,
                is_protected: false,
            },
            ScannedEntry {
                path: nested_nm,
                is_dir: true,
                is_symlink: false,
                size_bytes: 12_000_000,
                modified_at: None,
                is_protected: false,
            },
        ];

        let classifier = Classifier::new();
        let results = classifier.classify_entries(&entries);

        assert_eq!(results.len(), 1, "Must collapse nested node_modules into parent");
        assert_eq!(results[0].path, root_nm);
    }
}
