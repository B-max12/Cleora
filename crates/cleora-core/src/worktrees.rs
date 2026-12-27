use cleora_policy::{GitGuard, ProtectedPathEngine};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

const SKIP_SCAN_DIRS: &[&str] = &[
    "node_modules",
    "target",
    ".venv",
    "venv",
    ".gradle",
    "build",
    ".next",
    ".nuxt",
    ".turbo",
    ".svelte-kit",
    "__pycache__",
    ".cache",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GitWorktreeInfo {
    pub id: String,
    pub name: String,
    pub path: String,
    pub main_repo_path: Option<String>,
    pub branch: String,
    pub commit_short: String,
    pub size_bytes: u64,
    pub dirty_files_count: usize,
    pub has_upstream: bool,
    pub unpushed_commits: usize,
    pub pr_state: Option<String>, // "MERGED" | "OPEN" | "CLOSED"
    pub pr_number: Option<u64>,
    pub pr_title: Option<String>,
    pub pr_url: Option<String>,
    pub verdict: String,
    pub verdict_level: String, // "safe" | "review" | "keep"
    pub is_linked_worktree: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorktreeScanReport {
    pub scanned_root: String,
    pub total_worktrees: usize,
    pub total_bytes: u64,
    pub safe_to_reclaim_bytes: u64,
    pub gh_cli_available: bool,
    pub checked_github_prs: bool,
    pub worktrees: Vec<GitWorktreeInfo>,
}

pub struct WorktreeInspector;

impl WorktreeInspector {
    /// Runs a command with a strict wall-clock timeout so hung/untrusted repos never stall Cleora.
    fn run_with_timeout(mut cmd: Command, timeout: Duration) -> Option<String> {
        cmd.stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());

        let mut child = cmd.spawn().ok()?;
        let start = Instant::now();

        loop {
            match child.try_wait() {
                Ok(Some(status)) => {
                    if !status.success() {
                        return None;
                    }
                    let out = child.wait_with_output().ok()?;
                    return Some(String::from_utf8_lossy(&out.stdout).trim().to_string());
                }
                Ok(None) => {
                    if start.elapsed() >= timeout {
                        let _ = child.kill();
                        let _ = child.wait();
                        return None;
                    }
                    std::thread::sleep(Duration::from_millis(20));
                }
                Err(_) => {
                    let _ = child.kill();
                    return None;
                }
            }
        }
    }

    fn git_hardened_output(repo_dir: &Path, args: &[&str]) -> Option<String> {
        let cmd = GitGuard::hardened_git_command(repo_dir, args);
        Self::run_with_timeout(cmd, Duration::from_secs(5))
    }

    /// Parses a linked worktree's `.git` file (`gitdir: /path/to/repo/.git/worktrees/<name>`)
    /// and returns the enclosing main repository root if it is a linked worktree.
    pub fn parse_linked_worktree_gitfile(dir: &Path) -> Option<PathBuf> {
        let dot_git = dir.join(".git");
        let meta = fs::symlink_metadata(&dot_git).ok()?;
        if !meta.is_file() {
            return None;
        }
        let content = fs::read_to_string(&dot_git).ok()?;
        let first_line = content.lines().next()?.trim();
        let raw_gitdir = first_line.strip_prefix("gitdir:")?.trim();
        let normalized = raw_gitdir.replace('\\', "/");
        if !normalized.contains("/worktrees/") {
            return None;
        }

        let resolved = if Path::new(raw_gitdir).is_absolute() {
            PathBuf::from(raw_gitdir)
        } else {
            dir.join(raw_gitdir)
        };

        // `<main_repo>/.git/worktrees/<name>` -> walk up 3 components to `<main_repo>`
        let worktrees_dir = resolved.parent()?;
        let dot_git_dir = worktrees_dir.parent()?;
        let main_repo = dot_git_dir.parent()?;
        Some(main_repo.to_path_buf())
    }

    fn fast_dir_size(dir: &Path, limit: usize) -> u64 {
        let mut total = 0u64;
        let mut seen = 0usize;
        for entry in jwalk::WalkDir::new(dir)
            .follow_links(false)
            .into_iter()
            .flatten()
        {
            if entry.file_type().is_file()
                && let Ok(m) = entry.metadata()
            {
                total += crate::scan::Scanner::allocated_file_bytes(&entry.path(), &m);
                seen += 1;
                if seen >= limit {
                    break;
                }
            }
        }
        total
    }

    /// Optional read-only GitHub PR lookup via authenticated `gh` CLI.
    /// Never fetches, pushes, or mutates any repository state.
    fn lookup_github_pr(
        repo_dir: &Path,
        branch: &str,
    ) -> Option<(String, u64, String, String)> {
        if branch.is_empty() || branch == "HEAD" || branch == "main" || branch == "master" {
            return None;
        }
        let mut cmd = Command::new("gh");
        cmd.current_dir(repo_dir).args([
            "pr",
            "list",
            "--head",
            branch,
            "--state",
            "all",
            "--limit",
            "1",
            "--json",
            "state,number,title,url",
        ]);
        let stdout = Self::run_with_timeout(cmd, Duration::from_secs(6))?;
        let parsed: serde_json::Value = serde_json::from_str(&stdout).ok()?;
        let first = parsed.as_array()?.first()?;
        let state = first.get("state")?.as_str()?.to_string();
        let number = first.get("number")?.as_u64()?;
        let title = first.get("title")?.as_str().unwrap_or("").to_string();
        let url = first.get("url")?.as_str().unwrap_or("").to_string();
        Some((state, number, title, url))
    }

    /// Scans `root` (depth <= 4) for linked Git worktrees (`gitdir: .../worktrees/...`),
    /// runs hardened read-only Git inspection, and optionally checks GitHub PR status via `gh`.
    pub fn scan_worktrees(root: &Path, check_github_prs: bool) -> WorktreeScanReport {
        let gh_available = cleora_platform::ToolRunner::has_command("gh");
        let mut discovered: Vec<(PathBuf, PathBuf)> = Vec::new();

        for entry in walkdir::WalkDir::new(root)
            .follow_links(false)
            .max_depth(4)
            .into_iter()
            .filter_entry(|e| {
                if e.depth() == 0 {
                    return true;
                }
                let name = e.file_name().to_string_lossy();
                if name == ".git" || SKIP_SCAN_DIRS.contains(&name.as_ref()) {
                    return false;
                }
                true
            })
            .flatten()
        {
            if !entry.file_type().is_dir() {
                continue;
            }
            let dir = entry.path();
            if let Some(main_repo) = Self::parse_linked_worktree_gitfile(dir) {
                discovered.push((dir.to_path_buf(), main_repo));
            }
        }

        let mut worktrees = Vec::new();
        for (wt_path, main_repo) in discovered {
            let name = wt_path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| "worktree".into());

            let branch = Self::git_hardened_output(&wt_path, &["rev-parse", "--abbrev-ref", "HEAD"])
                .unwrap_or_else(|| "detached".into());
            let commit_short = Self::git_hardened_output(&wt_path, &["rev-parse", "--short", "HEAD"])
                .unwrap_or_else(|| "unknown".into());

            let dirty_files_count = Self::git_hardened_output(&wt_path, &["status", "--porcelain"])
                .map(|s| s.lines().filter(|l| !l.trim().is_empty()).count())
                .unwrap_or(0);

            let has_upstream = Self::git_hardened_output(
                &wt_path,
                &["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"],
            )
            .is_some();

            let unpushed_commits = if has_upstream {
                Self::git_hardened_output(&wt_path, &["rev-list", "--count", "@{u}..HEAD"])
                    .and_then(|s| s.parse::<usize>().ok())
                    .unwrap_or(0)
            } else {
                0
            };

            let pr_info = if check_github_prs && gh_available {
                Self::lookup_github_pr(&wt_path, &branch)
            } else {
                None
            };

            let (pr_state, pr_number, pr_title, pr_url) = match pr_info {
                Some((st, num, title, url)) => (Some(st), Some(num), Some(title), Some(url)),
                None => (None, None, None, None),
            };

            let (verdict, verdict_level) = if dirty_files_count > 0 {
                (
                    format!("Keep · {dirty_files_count} uncommitted local change(s)"),
                    "keep".to_string(),
                )
            } else if unpushed_commits > 0 {
                (
                    format!("Keep · {unpushed_commits} unpushed commit(s)"),
                    "keep".to_string(),
                )
            } else if pr_state.as_deref() == Some("MERGED") {
                (
                    "Safe to Freeze or Remove · PR Merged".to_string(),
                    "safe".to_string(),
                )
            } else if pr_state.as_deref() == Some("CLOSED") {
                (
                    "Safe to Freeze or Remove · PR Closed".to_string(),
                    "safe".to_string(),
                )
            } else if has_upstream {
                (
                    "Clean & Pushed · Safe to Freeze or Remove".to_string(),
                    "safe".to_string(),
                )
            } else {
                (
                    "Review · No upstream tracking branch".to_string(),
                    "review".to_string(),
                )
            };

            let size_bytes = Self::fast_dir_size(&wt_path, 40_000);

            worktrees.push(GitWorktreeInfo {
                id: uuid::Uuid::new_v4().to_string(),
                name,
                path: wt_path.to_string_lossy().to_string(),
                main_repo_path: Some(main_repo.to_string_lossy().to_string()),
                branch,
                commit_short,
                size_bytes,
                dirty_files_count,
                has_upstream,
                unpushed_commits,
                pr_state,
                pr_number,
                pr_title,
                pr_url,
                verdict,
                verdict_level,
                is_linked_worktree: true,
            });
        }

        worktrees.sort_by_key(|w| std::cmp::Reverse(w.size_bytes));
        let total_bytes: u64 = worktrees.iter().map(|w| w.size_bytes).sum();
        let safe_to_reclaim_bytes: u64 = worktrees
            .iter()
            .filter(|w| w.verdict_level == "safe")
            .map(|w| w.size_bytes)
            .sum();

        WorktreeScanReport {
            scanned_root: root.to_string_lossy().to_string(),
            total_worktrees: worktrees.len(),
            total_bytes,
            safe_to_reclaim_bytes,
            gh_cli_available: gh_available,
            checked_github_prs: check_github_prs && gh_available,
            worktrees,
        }
    }

    /// Safely removes a CLEAN linked git worktree via hardened `git worktree remove`.
    /// Unconditionally refuses if protected, not a linked worktree, or has dirty uncommitted files.
    pub fn remove_clean_worktree(worktree_path: &Path) -> Result<String, String> {
        if ProtectedPathEngine::is_protected(worktree_path) {
            return Err(format!(
                "Cannot remove protected path: {}",
                worktree_path.display()
            ));
        }

        let main_repo = Self::parse_linked_worktree_gitfile(worktree_path).ok_or_else(|| {
            "Refused: target is not a linked Git worktree (main repositories are never removed here)."
                .to_string()
        })?;

        let dirty = Self::git_hardened_output(worktree_path, &["status", "--porcelain"])
            .map(|s| s.lines().filter(|l| !l.trim().is_empty()).count())
            .unwrap_or(1);
        if dirty > 0 {
            return Err(format!(
                "Refused: worktree has {dirty} uncommitted change(s). Commit, stash, or use Freeze Worktree instead."
            ));
        }

        let mut cmd = GitGuard::hardened_git_command(
            &main_repo,
            &["worktree", "remove", &worktree_path.to_string_lossy()],
        );
        let out = cmd
            .output()
            .map_err(|e| format!("Failed to invoke git worktree remove: {e}"))?;
        if !out.status.success() {
            return Err(format!(
                "git worktree remove failed: {}",
                String::from_utf8_lossy(&out.stderr).trim()
            ));
        }

        Ok(format!(
            "Cleanly detached and removed linked worktree {}",
            worktree_path.display()
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_detects_linked_worktree_and_blocks_dirty_removal() {
        if !cleora_platform::ToolRunner::has_command("git") {
            return;
        }
        let tmp = tempfile::tempdir().unwrap();
        let main_repo = tmp.path().join("repo-main");
        let linked_wt = tmp.path().join("repo-wt-feature");
        fs::create_dir_all(&main_repo).unwrap();

        let run_git = |dir: &Path, args: &[&str]| {
            Command::new("git")
                .current_dir(dir)
                .env("GIT_AUTHOR_NAME", "Cleora Test")
                .env("GIT_AUTHOR_EMAIL", "test@cleora.local")
                .env("GIT_COMMITTER_NAME", "Cleora Test")
                .env("GIT_COMMITTER_EMAIL", "test@cleora.local")
                .args(args)
                .status()
                .unwrap()
        };

        assert!(run_git(&main_repo, &["init", "-b", "main"]).success());
        fs::write(main_repo.join("README.md"), b"hello cleora\n").unwrap();
        assert!(run_git(&main_repo, &["add", "."]).success());
        assert!(run_git(&main_repo, &["commit", "-m", "init"]).success());
        assert!(
            run_git(
                &main_repo,
                &[
                    "worktree",
                    "add",
                    "-b",
                    "feat-test",
                    &linked_wt.to_string_lossy()
                ]
            )
            .success()
        );

        // Dirty file in linked worktree must produce "keep" verdict and block removal
        fs::write(linked_wt.join("dirty.txt"), b"uncommitted").unwrap();
        let report = WorktreeInspector::scan_worktrees(tmp.path(), false);
        assert_eq!(report.total_worktrees, 1);
        assert_eq!(report.worktrees[0].branch, "feat-test");
        assert_eq!(report.worktrees[0].dirty_files_count, 1);
        assert_eq!(report.worktrees[0].verdict_level, "keep");
        assert!(WorktreeInspector::remove_clean_worktree(&linked_wt).is_err());

        // Cleaning the dirty file allows safe removal
        fs::remove_file(linked_wt.join("dirty.txt")).unwrap();
        let msg = WorktreeInspector::remove_clean_worktree(&linked_wt).unwrap();
        assert!(msg.contains("removed"));
        assert!(!linked_wt.exists());
    }
}
