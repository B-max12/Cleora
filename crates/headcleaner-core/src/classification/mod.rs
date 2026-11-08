use headcleaner_policy::{GitGuard, GitWorktreeStatus, ProtectedPathEngine, RiskLevel, RuleEngine};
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

        if let Some(file_name) = path.file_name().and_then(|n| n.to_str())
            && let Some(rule) = self.rule_engine.evaluate_directory(file_name, path) {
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

                return Some(Suggestion {
                    id: uuid::Uuid::new_v4().to_string(),
                    title: rule.name.clone(),
                    path: path.to_path_buf(),
                    category: rule.ecosystem.clone(),
                    risk,
                    logical_bytes: size_bytes,
                    explanation: format!("Detected {} in directory {}", rule.name, path.display()),
                    rebuild_hint: rule.rebuild_hint.clone(),
                    evidence,
                });
            }

        None
    }
}

