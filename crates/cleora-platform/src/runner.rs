use crate::trash::TrashProvider;
use crate::volumes::VolumeProvider;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolExecutionResult {
    pub action_id: String,
    pub command_display: String,
    pub succeeded: bool,
    pub stdout: String,
    pub stderr: String,
    pub bytes_freed: u64,
}

pub struct ToolRunner;

impl ToolRunner {
    fn home_dir() -> PathBuf {
        std::env::var("HOME")
            .or_else(|_| std::env::var("USERPROFILE"))
            .map(PathBuf::from)
            .unwrap_or_else(|_| PathBuf::from("/tmp"))
    }

    fn total_free_space() -> u64 {
        VolumeProvider::list_volumes()
            .iter()
            .map(|v| v.available_bytes)
            .sum()
    }

    /// Runs a strictly allow-listed cleanup action. Never accepts arbitrary shell commands.
    pub fn execute_allowlisted_action(action_id: &str) -> Result<ToolExecutionResult, String> {
        let before_free = Self::total_free_space();
        let home = Self::home_dir();

        match action_id {
            "pacman-clean" => Self::run_command(
                action_id,
                "pkexec pacman -Sc --noconfirm",
                "pkexec",
                &["pacman", "-Sc", "--noconfirm"],
                before_free,
            ),
            "apt-clean" => Self::run_command(
                action_id,
                "pkexec apt-get clean",
                "pkexec",
                &["apt-get", "clean"],
                before_free,
            ),
            "dnf-clean" => Self::run_command(
                action_id,
                "pkexec dnf clean packages",
                "pkexec",
                &["dnf", "clean", "packages"],
                before_free,
            ),
            "flatpak-unused" => Self::run_command(
                action_id,
                "flatpak uninstall --unused -y",
                "flatpak",
                &["uninstall", "--unused", "-y"],
                before_free,
            ),
            "flatpak-repair" => Self::run_command(
                action_id,
                "flatpak repair --user",
                "flatpak",
                &["repair", "--user"],
                before_free,
            ),
            "journal-vacuum" => Self::run_command(
                action_id,
                "pkexec journalctl --vacuum-time=2weeks",
                "pkexec",
                &["journalctl", "--vacuum-time=2weeks"],
                before_free,
            ),
            "npm-cache-clean" => Self::run_command(
                action_id,
                "npm cache clean --force",
                "npm",
                &["cache", "clean", "--force"],
                before_free,
            ),
            "pnpm-store-prune" => Self::run_command(
                action_id,
                "pnpm store prune",
                "pnpm",
                &["store", "prune"],
                before_free,
            ),
            "gradle-cache-clean" => {
                let caches = home.join(".gradle/caches");
                Self::move_dirs_to_trash(
                    action_id,
                    "Move ~/.gradle/caches to OS Trash",
                    &[caches],
                )
            }
            "cargo-cache-clean" => {
                let reg_cache = home.join(".cargo/registry/cache");
                let git_db = home.join(".cargo/git/db");
                Self::move_dirs_to_trash(
                    action_id,
                    "Move ~/.cargo/registry/cache & git/db to OS Trash",
                    &[reg_cache, git_db],
                )
            }
            "pub-cache-clean" => {
                let pub_cache = home.join(".pub-cache");
                let dart_srv = home.join(".dartServer");
                Self::move_dirs_to_trash(
                    action_id,
                    "Move ~/.pub-cache & ~/.dartServer to OS Trash",
                    &[pub_cache, dart_srv],
                )
            }
            "user-cache-clean" => {
                let cache_base = home.join(".cache");
                let safe_subfolders = [
                    "google-chrome",
                    "mozilla",
                    "chromium",
                    "pip",
                    "npm",
                    "yarn",
                    "thumbnails",
                    "go-build",
                    "mesa_shader_cache",
                ];
                let targets: Vec<PathBuf> = safe_subfolders
                    .iter()
                    .map(|name| cache_base.join(name))
                    .filter(|p| p.exists())
                    .collect();
                Self::move_dirs_to_trash(
                    action_id,
                    "Move safe browser & tool caches in ~/.cache to OS Trash",
                    &targets,
                )
            }
            "empty-trash" => {
                let trash_files = home.join(".local/share/Trash/files");
                let trash_info = home.join(".local/share/Trash/info");
                let mut removed_count = 0usize;
                for dir in [&trash_files, &trash_info] {
                    if let Ok(entries) = std::fs::read_dir(dir) {
                        for entry in entries.flatten() {
                            let p = entry.path();
                            let res = if p.is_dir() && !p.is_symlink() {
                                std::fs::remove_dir_all(&p)
                            } else {
                                std::fs::remove_file(&p)
                            };
                            if res.is_ok() {
                                removed_count += 1;
                            }
                        }
                    }
                }
                let after_free = Self::total_free_space();
                Ok(ToolExecutionResult {
                    action_id: action_id.to_string(),
                    command_display: "Empty ~/.local/share/Trash".to_string(),
                    succeeded: true,
                    stdout: format!("Emptied {removed_count} entries from OS Trash."),
                    stderr: String::new(),
                    bytes_freed: after_free.saturating_sub(before_free),
                })
            }
            _ => Err(format!(
                "Action '{action_id}' is not in the Cleora safe allow-list"
            )),
        }
    }

    fn run_command(
        action_id: &str,
        display: &str,
        program: &str,
        args: &[&str],
        before_free: u64,
    ) -> Result<ToolExecutionResult, String> {
        let output = Command::new(program)
            .args(args)
            .output()
            .map_err(|e| format!("Failed to start '{program}': {e}"))?;

        let after_free = Self::total_free_space();
        let stdout = String::from_utf8_lossy(&output.stdout).to_string();
        let stderr = String::from_utf8_lossy(&output.stderr).to_string();

        Ok(ToolExecutionResult {
            action_id: action_id.to_string(),
            command_display: display.to_string(),
            succeeded: output.status.success(),
            stdout,
            stderr,
            bytes_freed: after_free.saturating_sub(before_free),
        })
    }

    fn move_dirs_to_trash(
        action_id: &str,
        display: &str,
        paths: &[PathBuf],
    ) -> Result<ToolExecutionResult, String> {
        let mut moved = Vec::new();
        let mut errors = Vec::new();
        let mut bytes_reclaimed = 0u64;

        for p in paths {
            if !p.exists() {
                continue;
            }
            let dir_size = Self::estimate_dir_bytes(p);
            match TrashProvider::move_to_trash(p) {
                Ok(dest) => {
                    bytes_reclaimed += dir_size;
                    moved.push(format!("Moved {} -> {}", p.display(), dest.display()));
                }
                Err(e) => {
                    errors.push(format!("{}: {e}", p.display()));
                }
            }
        }

        let succeeded = errors.is_empty();
        let stdout = if moved.is_empty() {
            "Nothing to clean (already clean).".to_string()
        } else {
            moved.join("\n")
        };

        Ok(ToolExecutionResult {
            action_id: action_id.to_string(),
            command_display: display.to_string(),
            succeeded,
            stdout,
            stderr: errors.join("\n"),
            bytes_freed: bytes_reclaimed,
        })
    }

    fn estimate_dir_bytes(path: & std::path::Path) -> u64 {
        if path.is_file() {
            return path.metadata().map(|m| m.len()).unwrap_or(0);
        }
        let mut sum = 0u64;
        if let Ok(rd) = std::fs::read_dir(path) {
            for entry in rd.flatten() {
                let p = entry.path();
                if let Ok(ft) = entry.file_type() {
                    if ft.is_file() {
                        sum += entry.metadata().map(|m| m.len()).unwrap_or(0);
                    } else if ft.is_dir() && !ft.is_symlink() {
                        sum += Self::estimate_dir_bytes(&p);
                    }
                }
            }
        }
        sum
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_runner_rejects_unlisted_command() {
        let res = ToolRunner::execute_allowlisted_action("rm -rf /");
        assert!(res.is_err());
        assert!(res.unwrap_err().contains("not in the Cleora safe allow-list"));
    }
}

