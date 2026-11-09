use cleora_platform::VolumeProvider;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::SystemTime;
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
    pub requires_root: bool,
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
pub struct SymlinkedFolderInfo {
    pub id: String,
    pub title: String,
    pub symlink_path: String,
    pub target_path: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LargeUserItem {
    pub path: String,
    pub name: String,
    pub parent_folder: String, // "Desktop" or "Downloads"
    pub is_dir: bool,
    pub size_bytes: u64,
    pub days_untouched: u64,
    pub is_installer_or_archive: bool,
    pub badge: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemAuditReport {
    pub home_dir: String,
    pub generated_at: String,
    pub space_hogs: Vec<SpaceHogItem>,
    pub move_suggestions: Vec<DriveMoveSuggestion>,
    pub existing_symlinks: Vec<SymlinkedFolderInfo>,
    pub desktop_downloads_items: Vec<LargeUserItem>,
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
    requires_root: bool,
    commands: Vec<String>,
    reclaim_ratio: f64,
}

impl SpaceHogAdvisor {
    pub fn home_dir() -> PathBuf {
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
        if path.is_file() {
            return path.metadata().map(|m| m.len()).unwrap_or(0);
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
        Self::analyze_with_home(&home, extra_root)
    }

    pub fn analyze_with_home(home: &Path, extra_root: Option<&Path>) -> SystemAuditReport {
        let mut specs = vec![
            ProbeSpec {
                id: "desktop",
                path: home.join("Desktop"),
                what_it_is: "Your Desktop folder — large files, archives & active projects",
                tier: "inspect",
                safety_badge: "Check first — Your files",
                action_id: None,
                action_label: None,
                requires_root: false,
                commands: vec![
                    "du -sh ~/Desktop/* | sort -hr | head -10  # List biggest items on Desktop"
                        .into(),
                ],
                reclaim_ratio: 0.0,
            },
            ProbeSpec {
                id: "downloads",
                path: home.join("Downloads"),
                what_it_is: "Your Downloads folder — installers (.iso, .AppImage) & archives",
                tier: "inspect",
                safety_badge: "Check first — Your files",
                action_id: None,
                action_label: None,
                requires_root: false,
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
                requires_root: false,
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
                requires_root: false,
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
                safety_badge: "Safe — Admin package clean (pkexec)",
                action_id: Some("pacman-clean"),
                action_label: Some("Clean Pacman Cache"),
                requires_root: true,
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
                safety_badge: "Safe — Admin package clean (pkexec)",
                action_id: Some("apt-clean"),
                action_label: Some("Clean APT Cache"),
                requires_root: true,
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
                requires_root: false,
                commands: vec![
                    "# Remove via package manager if no longer developing for Android".into(),
                ],
                reclaim_ratio: 0.0,
            },
            ProbeSpec {
                id: "android-sdk",
                path: home.join("Android"),
                what_it_is: "Android SDK, platform-tools & emulator system images",
                tier: "medium_term",
                safety_badge: "Move to secondary drive or prune old SDKs",
                action_id: None,
                action_label: None,
                requires_root: false,
                commands: vec![
                    "# Move SDK to secondary drive and symlink:".into(),
                    "mv ~/Android /mnt/hdd/Android && ln -s /mnt/hdd/Android ~/Android".into(),
                    "# Delete unused emulators: ~/.android/avd/".into(),
                ],
                reclaim_ratio: 0.50,
            },
            ProbeSpec {
                id: "android-avd",
                path: home.join(".android"),
                what_it_is: "Android Virtual Devices (AVD emulators) & build caches",
                tier: "medium_term",
                safety_badge: "Safe cache clean — Keep active AVDs",
                action_id: Some("android-avd-clean"),
                action_label: Some("Clean Android Cache"),
                requires_root: false,
                commands: vec![
                    "rm -rf ~/.android/cache ~/.android/build-cache".into(),
                    "du -sh ~/.android/avd/*  # Check emulator disk images".into(),
                ],
                reclaim_ratio: 0.40,
            },
            ProbeSpec {
                id: "flatpak-user",
                path: home.join(".var"),
                what_it_is: "Flatpak user data & per-app caches",
                tier: "medium_term",
                safety_badge: "Check first — App data & caches",
                action_id: None,
                action_label: None,
                requires_root: false,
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
                requires_root: false,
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
                tier: "immediate",
                safety_badge: "Safe — Re-downloads crates as needed",
                action_id: Some("cargo-cache-clean"),
                action_label: Some("Clean Cargo Cache"),
                requires_root: false,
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
                tier: "immediate",
                safety_badge: "Safe — Official npm tool",
                action_id: Some("npm-cache-clean"),
                action_label: Some("Clean npm Cache"),
                requires_root: false,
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
                tier: "immediate",
                safety_badge: "Safe — Re-downloads on flutter pub get",
                action_id: Some("pub-cache-clean"),
                action_label: Some("Clean Dart/Pub Cache"),
                requires_root: false,
                commands: vec![
                    "rm -rf ~/.pub-cache ~/.dartServer".into(),
                    "flutter clean  # Inside each Flutter project".into(),
                ],
                reclaim_ratio: 0.90,
            },
            ProbeSpec {
                id: "docker-data",
                path: home.join(".local/share/docker"),
                what_it_is: "Docker rootless images, containers & build cache",
                tier: "medium_term",
                safety_badge: "Safe — Removes unused containers & dangling images",
                action_id: Some("docker-prune"),
                action_label: Some("Prune Docker"),
                requires_root: false,
                commands: vec![
                    "docker system prune -f".into(),
                    "docker builder prune -f".into(),
                ],
                reclaim_ratio: 0.50,
            },
            ProbeSpec {
                id: "journal-logs",
                path: PathBuf::from("/var/log/journal"),
                what_it_is: "Systemd journal logs (/var/log/journal)",
                tier: "immediate",
                safety_badge: "Safe — Keeps recent 2 weeks of logs (pkexec)",
                action_id: Some("journal-vacuum"),
                action_label: Some("Vacuum Logs (2w)"),
                requires_root: true,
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
                requires_root: false,
                commands: vec![
                    "rm -rf ~/.local/share/Trash/files/* ~/.local/share/Trash/info/*".into(),
                ],
                reclaim_ratio: 1.0,
            },
        ];

        // If user specified an extra root not already in specs, add it
        if let Some(root) = extra_root
            && root != home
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
                requires_root: false,
                commands: vec![format!(
                    "du -sh \"{}\"/* | sort -hr | head -10",
                    root.display()
                )],
                reclaim_ratio: 0.0,
            });
        }

        let mut space_hogs = Vec::new();
        for spec in specs {
            if !spec.path.exists() {
                continue;
            }
            let size = Self::fast_dir_size(&spec.path, 80_000);
            if size >= 10_000_000 || (spec.tier == "immediate" && size > 0) {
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
                    requires_root: spec.requires_root,
                    commands: spec.commands,
                    estimated_reclaim_bytes,
                });
            }
        }

        // Sort largest first (matching page 1 of the user's PDF!)
        space_hogs.sort_by_key(|a| std::cmp::Reverse(a.size_bytes));

        // Build "Move Large Dirs to Secondary Drives" suggestions & detect existing symlinks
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

        let movable_candidates = [
            (
                "move-android",
                "Android SDK",
                home.join("Android"),
                "Android",
            ),
            (
                "move-gradle",
                "Gradle cache",
                home.join(".gradle"),
                ".gradle",
            ),
            (
                "move-flatpak-var",
                "Flatpak user data",
                home.join(".var"),
                ".var",
            ),
            ("move-cargo", "Cargo cache", home.join(".cargo"), ".cargo"),
        ];

        let mut existing_symlinks = Vec::new();
        for (id, title, src_path, _) in &movable_candidates {
            if let Ok(meta) = fs::symlink_metadata(src_path)
                && meta.file_type().is_symlink()
                && let Ok(target) = fs::read_link(src_path)
            {
                let sz = Self::fast_dir_size(&target, 60_000);
                existing_symlinks.push(SymlinkedFolderInfo {
                    id: id.to_string(),
                    title: title.to_string(),
                    symlink_path: src_path.to_string_lossy().to_string(),
                    target_path: target.to_string_lossy().to_string(),
                    size_bytes: sz,
                });
            }
        }

        let mut move_suggestions = Vec::new();
        if let Some(best_drive) = secondary_drives
            .iter()
            .max_by_key(|v| v.available_bytes)
        {
            for (id, title, src_path, folder_name) in &movable_candidates {
                if src_path.exists()
                    && !src_path.is_symlink()
                    && !src_path.starts_with(&best_drive.mount_point)
                {
                    let sz = Self::fast_dir_size(src_path, 60_000);
                    if sz >= 50_000_000 {
                        let dst_path = Path::new(&best_drive.mount_point).join(folder_name);
                        let src_str = src_path.to_string_lossy().to_string();
                        let dst_str = dst_path.to_string_lossy().to_string();
                        move_suggestions.push(DriveMoveSuggestion {
                            id: id.to_string(),
                            title: format!("Move {title}"),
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

        // Inspect Desktop & Downloads for large files, installers, and untouched items
        let desktop_downloads_items = Self::inspect_desktop_and_downloads(home);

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
            home_dir: home.to_string_lossy().to_string(),
            generated_at: chrono::Utc::now().to_rfc3339(),
            space_hogs,
            move_suggestions,
            existing_symlinks,
            desktop_downloads_items,
            quick_win_script: script_lines.join("\n"),
            quick_win_estimated_bytes,
        }
    }

    fn inspect_desktop_and_downloads(home: &Path) -> Vec<LargeUserItem> {
        let mut items = Vec::new();
        let now = SystemTime::now();
        let installer_exts = [
            "iso", "appimage", "deb", "rpm", "zip", "gz", "xz", "tgz", "7z", "rar", "dmg", "exe",
            "apk", "tar", "zst",
        ];

        for folder_label in ["Desktop", "Downloads"] {
            let dir = home.join(folder_label);
            if !dir.exists() {
                continue;
            }
            if let Ok(entries) = fs::read_dir(&dir) {
                for entry in entries.flatten() {
                    let path = entry.path();
                    let name = entry.file_name().to_string_lossy().to_string();
                    if name.starts_with('.') {
                        continue;
                    }
                    let Ok(meta) = fs::symlink_metadata(&path) else {
                        continue;
                    };
                    if meta.file_type().is_symlink() {
                        continue;
                    }
                    let is_dir = meta.is_dir();
                    let size_bytes = if is_dir {
                        Self::fast_dir_size(&path, 25_000)
                    } else {
                        meta.len()
                    };

                    let lower_name = name.to_lowercase();
                    let is_installer_or_archive = !is_dir
                        && installer_exts
                            .iter()
                            .any(|ext| lower_name.ends_with(&format!(".{ext}")));

                    // Include items >= 5 MB, or installer/archive files >= 1 MB
                    if size_bytes < 5_000_000 && (!is_installer_or_archive || size_bytes < 1_000_000)
                    {
                        continue;
                    }

                    let days_untouched = meta
                        .modified()
                        .ok()
                        .and_then(|m| now.duration_since(m).ok())
                        .map(|d| d.as_secs() / 86_400)
                        .unwrap_or(0);

                    let badge = if is_installer_or_archive {
                        "Installer / Archive".to_string()
                    } else if days_untouched >= 180 {
                        format!("Untouched {}d", days_untouched)
                    } else if is_dir {
                        format!("{folder_label} Folder")
                    } else {
                        format!("{folder_label} File")
                    };

                    items.push(LargeUserItem {
                        path: path.to_string_lossy().to_string(),
                        name,
                        parent_folder: folder_label.to_string(),
                        is_dir,
                        size_bytes,
                        days_untouched,
                        is_installer_or_archive,
                        badge,
                    });
                }
            }
        }

        items.sort_by_key(|a| std::cmp::Reverse(a.size_bytes));
        items.truncate(25);
        items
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

    #[test]
    fn test_analyze_with_fake_home_discovers_hogs_and_desktop_items() {
        let tmp = tempfile::tempdir().unwrap();
        let home = tmp.path();

        // Create fake ~/.gradle with 2 MB and ~/Downloads with a 2 MB .iso installer
        fs::create_dir_all(home.join(".gradle/caches")).unwrap();
        fs::write(home.join(".gradle/caches/test.bin"), vec![0u8; 2_000_000]).unwrap();

        fs::create_dir_all(home.join("Downloads")).unwrap();
        fs::write(home.join("Downloads/linux.iso"), vec![0u8; 2_500_000]).unwrap();

        let report = SpaceHogAdvisor::analyze_with_home(home, None);
        assert_eq!(report.home_dir, home.to_string_lossy().to_string());
        assert!(report.space_hogs.iter().any(|h| h.id == "gradle"));
        assert_eq!(report.desktop_downloads_items.len(), 1);
        assert_eq!(report.desktop_downloads_items[0].name, "linux.iso");
        assert!(report.desktop_downloads_items[0].is_installer_or_archive);
    }
}
