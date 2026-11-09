use crate::trash::TrashProvider;
use crate::volumes::VolumeProvider;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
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

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AllowlistedActionSpec {
    pub action_id: String,
    pub label: String,
    pub command_display: String,
    pub requires_root: bool,
}

pub struct ToolRunner;

impl ToolRunner {
    pub fn home_dir() -> PathBuf {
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

    /// Single shared source of truth for allow-listed cleanup commands.
    pub fn list_allowlisted_actions() -> Vec<AllowlistedActionSpec> {
        vec![
            AllowlistedActionSpec {
                action_id: "gradle-cache-clean".into(),
                label: "Clean Gradle Caches".into(),
                command_display: "rm -rf ~/.gradle/caches/".into(),
                requires_root: false,
            },
            AllowlistedActionSpec {
                action_id: "user-cache-clean".into(),
                label: "Clean App Caches".into(),
                command_display: "rm -rf ~/.cache/{google-chrome,mozilla,chromium,pip,npm,yarn,thumbnails,go-build,mesa_shader_cache}".into(),
                requires_root: false,
            },
            AllowlistedActionSpec {
                action_id: "flatpak-unused".into(),
                label: "Remove Unused Flatpak Runtimes".into(),
                command_display: "flatpak uninstall --unused -y".into(),
                requires_root: false,
            },
            AllowlistedActionSpec {
                action_id: "flatpak-repair".into(),
                label: "Repair User Flatpak".into(),
                command_display: "flatpak repair --user".into(),
                requires_root: false,
            },
            AllowlistedActionSpec {
                action_id: "cargo-cache-clean".into(),
                label: "Clean Cargo Cache".into(),
                command_display: "rm -rf ~/.cargo/registry/cache/* ~/.cargo/git/db/*".into(),
                requires_root: false,
            },
            AllowlistedActionSpec {
                action_id: "npm-cache-clean".into(),
                label: "Clean npm Cache".into(),
                command_display: "npm cache clean --force".into(),
                requires_root: false,
            },
            AllowlistedActionSpec {
                action_id: "pnpm-store-prune".into(),
                label: "Prune pnpm Store".into(),
                command_display: "pnpm store prune".into(),
                requires_root: false,
            },
            AllowlistedActionSpec {
                action_id: "pub-cache-clean".into(),
                label: "Clean Dart/Pub Cache".into(),
                command_display: "rm -rf ~/.pub-cache ~/.dartServer".into(),
                requires_root: false,
            },
            AllowlistedActionSpec {
                action_id: "android-avd-clean".into(),
                label: "Clean Android Build/AVD Cache".into(),
                command_display: "rm -rf ~/.android/cache ~/.android/build-cache".into(),
                requires_root: false,
            },
            AllowlistedActionSpec {
                action_id: "docker-prune".into(),
                label: "Prune Unused Docker Data".into(),
                command_display: "docker system prune -f".into(),
                requires_root: false,
            },
            AllowlistedActionSpec {
                action_id: "empty-trash".into(),
                label: "Empty Trash Now".into(),
                command_display: "rm -rf ~/.local/share/Trash/{files,info}/*".into(),
                requires_root: false,
            },
            AllowlistedActionSpec {
                action_id: "pacman-clean".into(),
                label: "Clean Pacman Cache (Admin)".into(),
                command_display: "pkexec pacman -Sc --noconfirm".into(),
                requires_root: true,
            },
            AllowlistedActionSpec {
                action_id: "apt-clean".into(),
                label: "Clean APT Cache (Admin)".into(),
                command_display: "pkexec apt-get clean".into(),
                requires_root: true,
            },
            AllowlistedActionSpec {
                action_id: "dnf-clean".into(),
                label: "Clean DNF Cache (Admin)".into(),
                command_display: "pkexec dnf clean packages".into(),
                requires_root: true,
            },
            AllowlistedActionSpec {
                action_id: "journal-vacuum".into(),
                label: "Vacuum Systemd Logs (Admin)".into(),
                command_display: "pkexec journalctl --vacuum-time=2weeks".into(),
                requires_root: true,
            },
        ]
    }

    /// Sends a desktop notification using `notify-send` if available.
    pub fn send_desktop_notification(title: &str, body: &str) -> bool {
        Command::new("notify-send")
            .args(["--app-name=Cleora", title, body])
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
    }

    /// Runs a strictly allow-listed cleanup action. Never accepts arbitrary shell commands.
    /// Measures the target directory before and after execution for accurate reclaimed byte reporting.
    pub fn execute_allowlisted_action(action_id: &str) -> Result<ToolExecutionResult, String> {
        let home = Self::home_dir();

        match action_id {
            "pacman-clean" => Self::run_command_with_target_dir(
                action_id,
                "pkexec pacman -Sc --noconfirm",
                "pkexec",
                &["pacman", "-Sc", "--noconfirm"],
                Some(Path::new("/var/cache/pacman")),
            ),
            "apt-clean" => Self::run_command_with_target_dir(
                action_id,
                "pkexec apt-get clean",
                "pkexec",
                &["apt-get", "clean"],
                Some(Path::new("/var/cache/apt/archives")),
            ),
            "dnf-clean" => Self::run_command_with_target_dir(
                action_id,
                "pkexec dnf clean packages",
                "pkexec",
                &["dnf", "clean", "packages"],
                Some(Path::new("/var/cache/dnf")),
            ),
            "flatpak-unused" => Self::run_command_with_target_dir(
                action_id,
                "flatpak uninstall --unused -y",
                "flatpak",
                &["uninstall", "--unused", "-y"],
                Some(Path::new("/var/lib/flatpak")),
            ),
            "flatpak-repair" => Self::run_command_with_target_dir(
                action_id,
                "flatpak repair --user",
                "flatpak",
                &["repair", "--user"],
                Some(&home.join(".local/share/flatpak")),
            ),
            "journal-vacuum" => Self::run_command_with_target_dir(
                action_id,
                "pkexec journalctl --vacuum-time=2weeks",
                "pkexec",
                &["journalctl", "--vacuum-time=2weeks"],
                Some(Path::new("/var/log/journal")),
            ),
            "npm-cache-clean" => Self::run_command_with_target_dir(
                action_id,
                "npm cache clean --force",
                "npm",
                &["cache", "clean", "--force"],
                Some(&home.join(".npm")),
            ),
            "pnpm-store-prune" => Self::run_command_with_target_dir(
                action_id,
                "pnpm store prune",
                "pnpm",
                &["store", "prune"],
                Some(&home.join(".local/share/pnpm/store")),
            ),
            "docker-prune" => Self::run_command_with_target_dir(
                action_id,
                "docker system prune -f",
                "docker",
                &["system", "prune", "-f"],
                None,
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
            "android-avd-clean" => {
                let android_cache = home.join(".android/cache");
                let android_build_cache = home.join(".android/build-cache");
                Self::move_dirs_to_trash(
                    action_id,
                    "Move ~/.android/cache & build-cache to OS Trash",
                    &[android_cache, android_build_cache],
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
                let trash_root = home.join(".local/share/Trash");
                let before_trash_bytes = Self::estimate_dir_bytes(&trash_root);
                let trash_files = trash_root.join("files");
                let trash_info = trash_root.join("info");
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
                let after_trash_bytes = Self::estimate_dir_bytes(&trash_root);
                Ok(ToolExecutionResult {
                    action_id: action_id.to_string(),
                    command_display: "Empty ~/.local/share/Trash".to_string(),
                    succeeded: true,
                    stdout: format!("Emptied {removed_count} entries from OS Trash."),
                    stderr: String::new(),
                    bytes_freed: before_trash_bytes.saturating_sub(after_trash_bytes),
                })
            }
            _ => Err(format!(
                "Action '{action_id}' is not in the Cleora safe allow-list"
            )),
        }
    }

    fn run_command_with_target_dir(
        action_id: &str,
        display: &str,
        program: &str,
        args: &[&str],
        target_dir: Option<&Path>,
    ) -> Result<ToolExecutionResult, String> {
        let dir_before = target_dir
            .filter(|p| p.exists())
            .map(Self::estimate_dir_bytes);
        let vol_before = Self::total_free_space();

        let output = Command::new(program)
            .args(args)
            .output()
            .map_err(|e| format!("Failed to start '{program}': {e}"))?;

        let succeeded = output.status.success();
        let bytes_freed = if !succeeded {
            0
        } else if let (Some(before), Some(dir)) = (dir_before, target_dir) {
            let after = if dir.exists() {
                Self::estimate_dir_bytes(dir)
            } else {
                0
            };
            before.saturating_sub(after)
        } else {
            let vol_after = Self::total_free_space();
            vol_after.saturating_sub(vol_before)
        };

        let stdout = String::from_utf8_lossy(&output.stdout).to_string();
        let stderr = String::from_utf8_lossy(&output.stderr).to_string();

        Ok(ToolExecutionResult {
            action_id: action_id.to_string(),
            command_display: display.to_string(),
            succeeded,
            stdout,
            stderr,
            bytes_freed,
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

    pub fn estimate_dir_bytes(path: &Path) -> u64 {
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

    #[test]
    fn test_list_allowlisted_actions_contains_core_tools() {
        let list = ToolRunner::list_allowlisted_actions();
        assert!(list.iter().any(|a| a.action_id == "gradle-cache-clean" && !a.requires_root));
        assert!(list.iter().any(|a| a.action_id == "pacman-clean" && a.requires_root));
    }
}
