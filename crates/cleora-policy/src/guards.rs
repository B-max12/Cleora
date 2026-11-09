use std::path::Path;
use std::process::Command;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum GitWorktreeStatus {
    Clean,
    Dirty { modified_count: usize, summary: String },
    NotARepository,
}

/// VCS Dirty Workspace Verification Guard (SB-03).
///
/// Inspects candidate paths to verify whether the enclosing Git worktree
/// is dirty. Deleting build artifacts in a dirty worktree might discard
/// uncommitted working state, so detections are downgraded or flagged.
pub struct GitGuard;

impl GitGuard {
    /// Checks whether the repository enclosing `path` has uncommitted changes.
    /// Non-blocking, fails safe to `Clean` or `NotARepository` on any command failure.
    pub fn check_worktree_status(path: &Path) -> GitWorktreeStatus {
        let mut git_root = None;
        let mut cur = Some(path);
        while let Some(p) = cur {
            if p.join(".git").exists() {
                git_root = Some(p);
                break;
            }
            cur = p.parent();
        }

        let Some(repo_dir) = git_root else {
            return GitWorktreeStatus::NotARepository;
        };

        let output = match Command::new("git")
            .arg("-C")
            .arg(repo_dir)
            .arg("status")
            .arg("--porcelain")
            .output()
        {
            Ok(out) => out,
            Err(_) => return GitWorktreeStatus::Clean,
        };

        if !output.status.success() {
            return GitWorktreeStatus::Clean;
        }

        let stdout = String::from_utf8_lossy(&output.stdout);
        let dirty_lines: Vec<&str> = stdout.lines().filter(|l| !l.trim().is_empty()).collect();

        if dirty_lines.is_empty() {
            GitWorktreeStatus::Clean
        } else {
            GitWorktreeStatus::Dirty {
                modified_count: dirty_lines.len(),
                summary: format!("{} uncommitted modifications in repository", dirty_lines.len()),
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn test_non_repository_returns_not_a_repo() {
        let temp = tempdir().unwrap();
        let status = GitGuard::check_worktree_status(temp.path());
        assert_eq!(status, GitWorktreeStatus::NotARepository);
    }
}

