use crate::inventory::SoftwareInventoryProvider;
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

    /// Checks whether an executable exists on the current system PATH.
    pub fn has_command(cmd: &str) -> bool {
        let Some(paths) = std::env::var_os("PATH") else {
            return false;
        };
        for dir in std::env::split_paths(&paths) {
            let candidate = dir.join(cmd);
            if candidate.is_file() {
                return true;
            }
            #[cfg(target_os = "windows")]
            {
                let exe = dir.join(format!("{cmd}.exe"));
                if exe.is_file() {
                    return true;
                }
            }
        }
        false
    }

    /// Detects a clean human-readable OS / Linux distribution name at runtime.
    pub fn detect_os_label() -> String {
        if cfg!(target_os = "windows") {
            return "Windows".to_string();
        }
        if cfg!(target_os = "macos") {
            return "macOS".to_string();
        }
        if let Ok(content) = std::fs::read_to_string("/etc/os-release") {
            let mut pretty = None;
            let mut name = None;
            for line in content.lines() {
                if let Some(val) = line.strip_prefix("PRETTY_NAME=") {
                    pretty = Some(val.trim_matches('"').trim().to_string());
                } else if let Some(val) = line.strip_prefix("NAME=") {
                    name = Some(val.trim_matches('"').trim().to_string());
                }
            }
            if let Some(p) = pretty.or(name) {
                let cleaned = SoftwareInventoryProvider::clean_label(&p);
                if !cleaned.is_empty() {
                    return cleaned;
                }
            }
        }
        "Linux".to_string()
    }

    /// Detects active system and application package managers installed on the machine.
    pub fn detect_package_managers() -> Vec<String> {
        let candidates = [
            ("pacman", "Pacman"),
            ("apt-get", "APT"),
            ("dnf", "DNF"),
            ("zypper", "Zypper"),
            ("flatpak", "Flatpak"),
            ("snap", "Snap"),
            ("brew", "Homebrew"),
            ("winget", "Winget"),
        ];
        let mut found = Vec::new();
        for (bin, label) in candidates {
            if Self::has_command(bin) {
                found.push(label.to_string());
            }
        }
        found
    }

    fn total_free_space() -> u64 {
        VolumeProvider::list_volumes()
            .iter()
            .map(|v| v.available_bytes)
            .sum()
    }

    /// Single shared source of truth for allow-listed cleanup commands, adapted to the detected OS.
    pub fn list_allowlisted_actions() -> Vec<AllowlistedActionSpec> {
        let is_win = cfg!(target_os = "windows");
        let is_mac = cfg!(target_os = "macos");

        let gradle_cmd = if is_win {
            "Remove-Item -Recurse -Force \"$env:USERPROFILE\\.gradle\\caches\\*\""
        } else {
            "rm -rf ~/.gradle/caches/"
        };

        let user_cache_cmd = if is_win {
            "Remove-Item -Recurse -Force \"$env:LOCALAPPDATA\\Temp\\*\""
        } else if is_mac {
            "rm -rf ~/Library/Caches/{Google,Firefox,pip,npm,Yarn,go-build}"
        } else {
            "rm -rf ~/.cache/{google-chrome,mozilla,chromium,pip,npm,yarn,thumbnails,go-build,mesa_shader_cache}"
        };

        let cargo_cmd = if is_win {
            "Remove-Item -Recurse -Force \"$env:USERPROFILE\\.cargo\\registry\\cache\\*\", \"$env:USERPROFILE\\.cargo\\git\\db\\*\""
        } else {
            "rm -rf ~/.cargo/registry/cache/* ~/.cargo/git/db/*"
        };

        let pub_cmd = if is_win {
            "Remove-Item -Recurse -Force \"$env:LOCALAPPDATA\\Pub\\Cache\""
        } else {
            "rm -rf ~/.pub-cache ~/.dartServer"
        };

        let android_cmd = if is_win {
            "Remove-Item -Recurse -Force \"$env:USERPROFILE\\.android\\cache\", \"$env:USERPROFILE\\.android\\build-cache\""
        } else {
            "rm -rf ~/.android/cache ~/.android/build-cache"
        };

        let trash_cmd = if is_win {
            "Clear-RecycleBin -Force"
        } else if is_mac {
            "rm -rf ~/.Trash/*"
        } else {
            "rm -rf ~/.local/share/Trash/{files,info}/*"
        };

        vec![
            AllowlistedActionSpec {
                action_id: "gradle-cache-clean".into(),
                label: "Clean Gradle Caches".into(),
                command_display: gradle_cmd.into(),
                requires_root: false,
            },
            AllowlistedActionSpec {
                action_id: "user-cache-clean".into(),
                label: "Clean App Caches".into(),
                command_display: user_cache_cmd.into(),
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
                command_display: cargo_cmd.into(),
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
                label: "Clean Dart and Pub Cache".into(),
                command_display: pub_cmd.into(),
                requires_root: false,
            },
            AllowlistedActionSpec {
                action_id: "android-avd-clean".into(),
                label: "Clean Android Build and AVD Cache".into(),
                command_display: android_cmd.into(),
                requires_root: false,
            },
            AllowlistedActionSpec {
                action_id: "docker-prune".into(),
                label: "Prune Unused Docker Data".into(),
                command_display: "docker system prune -f".into(),
                requires_root: false,
            },
            AllowlistedActionSpec {
                action_id: "brew-clean".into(),
                label: "Clean Homebrew Cache".into(),
                command_display: "brew cleanup --prune=all".into(),
                requires_root: false,
            },
            AllowlistedActionSpec {
                action_id: "xcode-clean".into(),
                label: "Clean Xcode DerivedData".into(),
                command_display: "rm -rf ~/Library/Developer/Xcode/DerivedData/*".into(),
                requires_root: false,
            },
            AllowlistedActionSpec {
                action_id: "empty-trash".into(),
                label: "Empty Trash Now".into(),
                command_display: trash_cmd.into(),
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
                action_id: "zypper-clean".into(),
                label: "Clean Zypper Cache (Admin)".into(),
                command_display: "pkexec zypper clean --all".into(),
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

    /// Sends a desktop notification using the native OS mechanism if available.
    pub fn send_desktop_notification(title: &str, body: &str) -> bool {
        #[cfg(target_os = "macos")]
        {
            let script = format!(
                "display notification \"{}\" with title \"{}\"",
                body.replace('"', "\\\""),
                title.replace('"', "\\\"")
            );
            Command::new("osascript")
                .args(["-e", &script])
                .status()
                .map(|s| s.success())
                .unwrap_or(false)
        }
        #[cfg(target_os = "windows")]
        {
            let safe_title = title.replace('\'', "''");
            let safe_body = body.replace('\'', "''");
            let ps = format!(
                "Add-Type -AssemblyName System.Windows.Forms; \
                 $n = New-Object System.Windows.Forms.NotifyIcon; \
                 $n.Icon = [System.Drawing.SystemIcons]::Information; \
                 $n.BalloonTipTitle = '{safe_title}'; \
                 $n.BalloonTipText = '{safe_body}'; \
                 $n.Visible = $true; \
                 $n.ShowBalloonTip(5000); \
                 Start-Sleep -Milliseconds 1500; \
                 $n.Dispose()"
            );
            Command::new("powershell")
                .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps])
                .status()
                .map(|s| s.success())
                .unwrap_or(false)
        }
        #[cfg(not(any(target_os = "macos", target_os = "windows")))]
        {
            Command::new("notify-send")
                .args(["--app-name=Cleora", title, body])
                .status()
                .map(|s| s.success())
                .unwrap_or(false)
        }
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
            "zypper-clean" => Self::run_command_with_target_dir(
                action_id,
                "pkexec zypper clean --all",
                "pkexec",
                &["zypper", "clean", "--all"],
                Some(Path::new("/var/cache/zypp")),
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
            "brew-clean" => Self::run_command_with_target_dir(
                action_id,
                "brew cleanup --prune=all",
                "brew",
                &["cleanup", "--prune=all"],
                None,
            ),
            "xcode-clean" => {
                let derived = home.join("Library/Developer/Xcode/DerivedData");
                Self::move_dirs_to_trash(
                    action_id,
                    "Move ~/Library/Developer/Xcode/DerivedData to OS Trash",
                    &[derived],
                )
            }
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
                let mut targets = vec![home.join(".pub-cache"), home.join(".dartServer")];
                if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
                    targets.push(PathBuf::from(local_app).join("Pub/Cache"));
                }
                Self::move_dirs_to_trash(
                    action_id,
                    "Move Dart and Pub cache to OS Trash",
                    &targets,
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
                if cfg!(target_os = "macos") {
                    let cache_base = home.join("Library/Caches");
                    let safe_subfolders = [
                        "Google",
                        "Firefox",
                        "com.apple.Safari",
                        "pip",
                        "npm",
                        "Yarn",
                        "go-build",
                        "Homebrew",
                    ];
                    let targets: Vec<PathBuf> = safe_subfolders
                        .iter()
                        .map(|name| cache_base.join(name))
                        .filter(|p| p.exists())
                        .collect();
                    Self::move_dirs_to_trash(
                        action_id,
                        "Move safe browser and tool caches in ~/Library/Caches to OS Trash",
                        &targets,
                    )
                } else if cfg!(target_os = "windows") {
                    let local_app = std::env::var("LOCALAPPDATA")
                        .map(PathBuf::from)
                        .unwrap_or_else(|_| home.join("AppData/Local"));
                    let targets: Vec<PathBuf> = [
                        local_app.join("Google/Chrome/User Data/Default/Cache"),
                        local_app.join("Microsoft/Edge/User Data/Default/Cache"),
                        local_app.join("pip/Cache"),
                        local_app.join("npm-cache"),
                    ]
                    .into_iter()
                    .filter(|p| p.exists())
                    .collect();
                    Self::move_dirs_to_trash(
                        action_id,
                        "Move safe browser and tool caches in AppData Local to Recycle Bin",
                        &targets,
                    )
                } else {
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
            }
            "empty-trash" => {
                #[cfg(target_os = "windows")]
                {
                    Self::run_command_with_target_dir(
                        action_id,
                        "powershell -NoProfile -Command Clear-RecycleBin -Force",
                        "powershell",
                        &["-NoProfile", "-Command", "Clear-RecycleBin -Force"],
                        None,
                    )
                }
                #[cfg(target_os = "macos")]
                {
                    let trash_root = home.join(".Trash");
                    let before_trash_bytes = Self::estimate_dir_bytes(&trash_root);
                    let mut removed_count = 0usize;
                    if let Ok(entries) = std::fs::read_dir(&trash_root) {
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
                    let after_trash_bytes = Self::estimate_dir_bytes(&trash_root);
                    Ok(ToolExecutionResult {
                        action_id: action_id.to_string(),
                        command_display: "Empty ~/.Trash".to_string(),
                        succeeded: true,
                        stdout: format!("Emptied {removed_count} entries from macOS Trash."),
                        stderr: String::new(),
                        bytes_freed: before_trash_bytes.saturating_sub(after_trash_bytes),
                    })
                }
                #[cfg(not(any(target_os = "windows", target_os = "macos")))]
                {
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

    #[test]
    fn test_detect_os_and_package_managers() {
        let os_label = ToolRunner::detect_os_label();
        assert!(!os_label.is_empty());
        assert!(!os_label.contains('-'));
        assert!(!os_label.contains('_'));
    }
}
