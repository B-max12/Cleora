use cleora_platform::VolumeProvider;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpaceHogItem {
    pub id: String,
    pub location: String,
    pub size_bytes: u64,
    pub what_it_is: String,
    pub tier: String, // "immediate", "medium_term", "inspect"
    pub safety_badge: String,
    pub action_id: Option<String>,
    pub action_label: Option<String>,
    pub commands: Vec<String>,
    pub estimated_reclaim_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DriveMoveSuggestion {
    pub id: String,
    pub title: String,
    pub source_path: String,
    pub target_drive: String,
    pub target_free_bytes: u64,
    pub target_path: String,
    pub size_bytes: u64,
    pub commands: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemAuditReport {
    pub space_hogs: Vec<SpaceHogItem>,
    pub move_suggestions: Vec<DriveMoveSuggestion>,
    pub quick_win_script: String,
    pub quick_win_estimated_bytes: u64,
}

pub struct SpaceHogAdvisor;

struct ProbeSpec {
    id: &'static str,
    path: PathBuf,
    what_it_is: &'static str,
    tier: &'static str,
    safety_badge: &'static str,
    action_id: Option<&'static str>,
    action_label: Option<&'static str>,
    commands: Vec<String>,
    reclaim_ratio: f64,
}

impl SpaceHogAdvisor {
    fn home_dir() -> PathBuf {
        std::env::var("HOME")
            .or_else(|_| std::env::var("USERPROFILE"))
            .map(PathBuf::from)
            .unwrap_or_else(|_| PathBuf::from("/tmp"))
    }

    /// Computes directory size quickly without following symlinks.
    pub fn fast_dir_size(path: &Path, max_entries: usize) -> u64 {
        if !path.exists() {
            return 0;
        }
        let mut total = 0u64;
        for (idx, entry) in WalkDir::new(path)
            .follow_links(false)
            .into_iter()
            .flatten()
            .enumerate()
        {
            if idx >= max_entries {
                break;
            }
            if entry.file_type().is_file()
                && let Ok(meta) = entry.metadata()
            {
                total += meta.len();
            }
        }
        total
    }

    pub fn analyze_system(extra_root: Option<&Path>) -> SystemAuditReport {
        let home = Self::home_dir();
        let mut specs = vec![
            ProbeSpec {
                id: "desktop",
                path: home.join("Desktop"),
                what_it_is: "Your Desktop folder — likely large files & active projects",
                tier: "inspect",
                safety_badge: "Check first — Your files",
                action_id: None,
                action_label: None,
                commands: vec![
                    "du -sh ~/Desktop/* | sort -hr | head -10  # List biggest items on Desktop"
                        .into(),
                ],
                reclaim_ratio: 0.0,
            },
            ProbeSpec {
                id: "downloads",
                path: home.join("Downloads"),
                what_it_is: "Your Downloads folder — installers, ISOs & archives",
                tier: "inspect",
                safety_badge: "Check first — Your files",
                action_id: None,
                action_label: None,
                commands: vec![
                    "du -sh ~/Downloads/* | sort -hr | head -10  # List biggest downloads".into(),
                ],
                reclaim_ratio: 0.0,
            },
            ProbeSpec {
                id: "gradle",
                path: home.join(".gradle"),
                what_it_is: "Gradle build caches & downloaded wrappers",
                tier: "immediate",
                safety_badge: "Safe — Re-downloads when needed",
                action_id: Some("gradle-cache-clean"),
                action_label: Some("Clean Gradle Caches"),
                commands: vec![
                    "rm -rf ~/.gradle/caches/".into(),
                    "# Or keep only recent (< 30 days):".into(),
                    "find ~/.gradle/caches -type f -mtime +30 -delete".into(),
                ],
                reclaim_ratio: 0.85,
            },
            ProbeSpec {
                id: "flatpak-sys",
                path: PathBuf::from("/var/lib/flatpak"),
                what_it_is: "Flatpak app runtimes & system data",
                tier: "immediate",
                safety_badge: "Safe — Official Flatpak tool",
                action_id: Some("flatpak-unused"),
                action_label: Some("Remove Unused Runtimes"),
                commands: vec![
                    "flatpak uninstall --unused     # Remove unused runtimes".into(),
                    "flatpak repair --user          # Fix user corruptions".into(),
                    "sudo flatpak repair --system   # Fix system corruptions".into(),
                ],
                reclaim_ratio: 0.30,
            },
            ProbeSpec {
                id: "pacman-cache",
                path: PathBuf::from("/var/cache/pacman"),
                what_it_is: "Cached package files (pacman)",
                tier: "immediate",
                safety_badge: "Safe — Admin package clean",
                action_id: Some("pacman-clean"),
                action_label: Some("Clean Pacman Cache"),
                commands: vec![
                    "sudo pacman -Sc   # Keep only installed packages' cache".into(),
                    "# OR remove ALL cached packages:".into(),
                    "sudo pacman -Scc".into(),
                ],
                reclaim_ratio: 0.90,
            },
            ProbeSpec {
                id: "apt-cache",
                path: PathBuf::from("/var/cache/apt/archives"),
                what_it_is: "Cached Debian/Ubuntu package files (apt)",
                tier: "immediate",
                safety_badge: "Safe — Admin package clean",
                action_id: Some("apt-clean"),
                action_label: Some("Clean APT Cache"),
                commands: vec!["sudo apt-get clean".into(), "sudo apt-get autoremove".into()],
                reclaim_ratio: 0.95,
            },
            ProbeSpec {
                id: "android-studio",
                path: PathBuf::from("/opt/android-studio"),
                what_it_is: "Android Studio installation",
                tier: "medium_term",
                safety_badge: "Check first — Installed IDE",
                action_id: None,
                action_label: None,
                commands: vec![
                    "# Remove via package manager if no longer developing for Android".into(),
                ],
                reclaim_ratio: 0.0,
            },
            ProbeSpec {
                id: "android-sdk",
                path: home.join("Android"),
                what_it_is: "Android SDK, platform-tools & system images",
                tier: "medium_term",
                safety_badge: "Move to secondary drive or prune old SDKs",
                action_id: None,
                action_label: None,
                commands: vec![
                    "# Move SDK to secondary drive and symlink:".into(),
                    "mv ~/Android /mnt/hdd/Android && ln -s /mnt/hdd/Android ~/Android".into(),
                    "# Delete unused emulators: ~/.android/avd/".into(),
                ],
                reclaim_ratio: 0.50,
            },
            ProbeSpec {
                id: "flatpak-user",
                path: home.join(".var"),
                what_it_is: "Flatpak user data & per-app caches",
                tier: "medium_term",
                safety_badge: "Check first — App data & caches",
                action_id: None,
                action_label: None,
                commands: vec![
                    "du -sh ~/.var/app/* | sort -hr | head -10  # Inspect biggest Flatpak app data"
                        .into(),
                ],
                reclaim_ratio: 0.35,
            },
            ProbeSpec {
                id: "general-cache",
                path: home.join(".cache"),
                what_it_is: "General app caches (Chrome, Mozilla, pip, npm, thumbnails)",
                tier: "immediate",
                safety_badge: "Safe — Re-created automatically",
                action_id: Some("user-cache-clean"),
                action_label: Some("Clean App Caches"),
                commands: vec![
                    "rm -rf ~/.cache/google-chrome ~/.cache/mozilla ~/.cache/pip ~/.cache/npm"
                        .into(),
                    "# Or clear all user caches:".into(),
                    "rm -rf ~/.cache/*".into(),
                ],
                reclaim_ratio: 0.85,
            },
            ProbeSpec {
                id: "cargo-cache",
                path: home.join(".cargo"),
                what_it_is: "Rust/Cargo registry & git download caches",
                tier: "medium_term",
                safety_badge: "Safe — Re-downloads crates as needed",
                action_id: Some("cargo-cache-clean"),
                action_label: Some("Clean Cargo Cache"),
                commands: vec![
                    "rm -rf ~/.cargo/registry/cache/* ~/.cargo/git/db/*".into(),
                    "cargo clean  # Inside each Rust project".into(),
                ],
                reclaim_ratio: 0.70,
            },
            ProbeSpec {
                id: "npm-cache",
                path: home.join(".npm"),
                what_it_is: "Node/npm downloaded tarball cache",
                tier: "medium_term",
                safety_badge: "Safe — Official npm tool",
                action_id: Some("npm-cache-clean"),
                action_label: Some("Clean npm Cache"),
                commands: vec![
                    "npm cache clean --force".into(),
                    "pnpm store prune".into(),
                ],
                reclaim_ratio: 0.95,
            },
            ProbeSpec {
                id: "pub-cache",
                path: home.join(".pub-cache"),
                what_it_is: "Flutter / Dart pub package cache",
                tier: "medium_term",
                safety_badge: "Safe — Re-downloads on flutter pub get",
                action_id: Some("pub-cache-clean"),
                action_label: Some("Clean Dart/Pub Cache"),
                commands: vec![
                    "rm -rf ~/.pub-cache ~/.dartServer".into(),
                    "flutter clean  # Inside each Flutter project".into(),
                ],
                reclaim_ratio: 0.90,
            },
            ProbeSpec {
                id: "journal-logs",
                path: PathBuf::from("/var/log/journal"),
                what_it_is: "Systemd journal logs (/var/log/journal)",
                tier: "immediate",
                safety_badge: "Safe — Keeps recent 2 weeks of logs",
                action_id: Some("journal-vacuum"),
                action_label: Some("Vacuum Logs (2w)"),
                commands: vec![
                    "sudo journalctl --vacuum-time=2weeks".into(),
                    "sudo journalctl --vacuum-size=100M".into(),
                ],
                reclaim_ratio: 0.80,
            },
            ProbeSpec {
                id: "os-trash",
                path: home.join(".local/share/Trash"),
                what_it_is: "Deleted files sitting in your OS Trash",
                tier: "immediate",
                safety_badge: "Safe — Empties already-deleted Trash items",
                action_id: Some("empty-trash"),
                action_label: Some("Empty Trash Now"),
                commands: vec!["rm -rf ~/.local/share/Trash/files/* ~/.local/share/Trash/info/*".into()],
                reclaim_ratio: 1.0,
            },
        ];

        // If user specified an extra root not already in specs, add it
        if let Some(root) = extra_root
            && !specs.iter().any(|s| s.path == root)
        {
            specs.push(ProbeSpec {
                id: "custom-scope",
                path: root.to_path_buf(),
                what_it_is: "Selected target folder",
                tier: "inspect",
                safety_badge: "Scanned folder",
                action_id: None,
                action_label: None,
                commands: vec![format!("du -sh \"{}\"/* | sort -hr | head -10", root.display())],
                reclaim_ratio: 0.0,
            });
        }

        let mut space_hogs = Vec::new();
        for spec in specs {
            if !spec.path.exists() {
                continue;
            }
            let size = Self::fast_dir_size(&spec.path, 80_000);
            // Include if >= 10 MB or if it's a core system cache dir
            if size >= 10_000_000 || spec.tier == "immediate" {
                let estimated_reclaim_bytes = ((size as f64) * spec.reclaim_ratio) as u64;
                space_hogs.push(SpaceHogItem {
                    id: spec.id.to_string(),
                    location: spec.path.to_string_lossy().to_string(),
                    size_bytes: size,
                    what_it_is: spec.what_it_is.to_string(),
                    tier: spec.tier.to_string(),
                    safety_badge: spec.safety_badge.to_string(),
                    action_id: spec.action_id.map(|s| s.to_string()),
                    action_label: spec.action_label.map(|s| s.to_string()),
                    commands: spec.commands,
                    estimated_reclaim_bytes,
                });
            }
        }

        // Sort largest first (matching page 1 of the user's PDF!)
        space_hogs.sort_by_key(|a| std::cmp::Reverse(a.size_bytes));

        // Build "Move Large Dirs to Secondary Drives" suggestions
        let volumes = VolumeProvider::list_volumes();
        let secondary_drives: Vec<_> = volumes
            .into_iter()
            .filter(|v| {
                v.mount_point != "/"
                    && v.mount_point != "/boot"
                    && v.mount_point != "/boot/efi"
                    && !v.mount_point.starts_with("/snap")
                    && v.available_bytes >= 10_000_000_000
            })
            .collect();

        let mut move_suggestions = Vec::new();
        if let Some(best_drive) = secondary_drives
            .iter()
            .max_by_key(|v| v.available_bytes)
        {
            let movable_candidates = [
                ("move-android", "Move Android SDK", home.join("Android"), "Android"),
                ("move-gradle", "Move Gradle cache", home.join(".gradle"), ".gradle"),
                ("move-flatpak-var", "Move Flatpak user data", home.join(".var"), ".var"),
                ("move-cargo", "Move Cargo cache", home.join(".cargo"), ".cargo"),
            ];

            for (id, title, src_path, folder_name) in movable_candidates {
                if src_path.exists()
                    && !src_path.is_symlink()
                    && !src_path.starts_with(&best_drive.mount_point)
                {
                    let sz = Self::fast_dir_size(&src_path, 60_000);
                    if sz >= 50_000_000 {
                        let dst_path =
                            Path::new(&best_drive.mount_point).join(folder_name);
                        let src_str = src_path.to_string_lossy().to_string();
                        let dst_str = dst_path.to_string_lossy().to_string();
                        move_suggestions.push(DriveMoveSuggestion {
                            id: id.to_string(),
                            title: title.to_string(),
                            source_path: src_str.clone(),
                            target_drive: best_drive.mount_point.clone(),
                            target_free_bytes: best_drive.available_bytes,
                            target_path: dst_str.clone(),
                            size_bytes: sz,
                            commands: vec![
                                format!("mv \"{src_str}\" \"{dst_str}\""),
                                format!("ln -s \"{dst_str}\" \"{src_str}\""),
                            ],
                        });
                    }
                }
            }
        }

        // Build Quick Win Script & total expected immediate recovery
        let mut script_lines = vec!["# Cleora Quick Win Script (Safe to run)".to_string()];
        let mut quick_win_estimated_bytes = 0u64;

        for hog in &space_hogs {
            if hog.tier == "immediate" && hog.size_bytes > 0 {
                quick_win_estimated_bytes += hog.estimated_reclaim_bytes;
                if let Some(first_cmd) = hog.commands.first() {
                    script_lines.push(first_cmd.clone());
                }
            }
        }

        SystemAuditReport {
            space_hogs,
            move_suggestions,
            quick_win_script: script_lines.join("\n"),
            quick_win_estimated_bytes,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_fast_dir_size_calculates_bytes() {
        let tmp = tempfile::tempdir().unwrap();
        std::fs::write(tmp.path().join("a.bin"), vec![0u8; 4096]).unwrap();
        let sz = SpaceHogAdvisor::fast_dir_size(tmp.path(), 1000);
        assert_eq!(sz, 4096);
    }
}

