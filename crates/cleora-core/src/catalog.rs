use cleora_platform::{ToolRunner, VolumeProvider};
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
    pub detected_os_label: String,
    pub detected_package_managers: Vec<String>,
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
        ToolRunner::home_dir()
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
        let detected_os_label = ToolRunner::detect_os_label();
        let detected_package_managers = ToolRunner::detect_package_managers();

        let is_win = cfg!(target_os = "windows");
        let is_mac = cfg!(target_os = "macos");

        let mut specs = vec![
            ProbeSpec {
                id: "desktop",
                path: home.join("Desktop"),
                what_it_is: "Your Desktop folder containing large files, archives, and active projects",
                tier: "inspect",
                safety_badge: "Review Your Files",
                action_id: None,
                action_label: None,
                requires_root: false,
                commands: if is_win {
                    vec!["Get-ChildItem \"$env:USERPROFILE\\Desktop\" | Sort-Object Length -Descending | Select-Object -First 10 Name, Length".into()]
                } else {
                    vec!["du -sh ~/Desktop/* | sort -hr | head -10".into()]
                },
                reclaim_ratio: 0.0,
            },
            ProbeSpec {
                id: "downloads",
                path: home.join("Downloads"),
                what_it_is: "Your Downloads folder containing installers, disk images, and archives",
                tier: "inspect",
                safety_badge: "Review Your Files",
                action_id: None,
                action_label: None,
                requires_root: false,
                commands: if is_win {
                    vec!["Get-ChildItem \"$env:USERPROFILE\\Downloads\" | Sort-Object Length -Descending | Select-Object -First 10 Name, Length".into()]
                } else {
                    vec!["du -sh ~/Downloads/* | sort -hr | head -10".into()]
                },
                reclaim_ratio: 0.0,
            },
            ProbeSpec {
                id: "gradle",
                path: home.join(".gradle"),
                what_it_is: "Gradle build caches and downloaded wrapper distributions",
                tier: "immediate",
                safety_badge: "Safe Cache Clean",
                action_id: Some("gradle-cache-clean"),
                action_label: Some("Clean Gradle Caches"),
                requires_root: false,
                commands: if is_win {
                    vec!["Remove-Item -Recurse -Force \"$env:USERPROFILE\\.gradle\\caches\\*\"".into()]
                } else {
                    vec![
                        "rm -rf ~/.gradle/caches/".into(),
                        "find ~/.gradle/caches -type f -mtime +30 -delete".into(),
                    ]
                },
                reclaim_ratio: 0.85,
            },
            ProbeSpec {
                id: "cargo-cache",
                path: home.join(".cargo"),
                what_it_is: "Rust and Cargo registry and git download caches",
                tier: "immediate",
                safety_badge: "Safe Cache Clean",
                action_id: Some("cargo-cache-clean"),
                action_label: Some("Clean Cargo Cache"),
                requires_root: false,
                commands: if is_win {
                    vec!["Remove-Item -Recurse -Force \"$env:USERPROFILE\\.cargo\\registry\\cache\\*\", \"$env:USERPROFILE\\.cargo\\git\\db\\*\"".into()]
                } else {
                    vec!["rm -rf ~/.cargo/registry/cache/* ~/.cargo/git/db/*".into()]
                },
                reclaim_ratio: 0.70,
            },
            ProbeSpec {
                id: "npm-cache",
                path: home.join(".npm"),
                what_it_is: "Node and npm downloaded package tarball cache",
                tier: "immediate",
                safety_badge: "Safe Tool Clean",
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
                id: "android-avd",
                path: home.join(".android"),
                what_it_is: "Android Virtual Devices emulators and build caches",
                tier: "medium_term",
                safety_badge: "Safe Cache Clean",
                action_id: Some("android-avd-clean"),
                action_label: Some("Clean Android Cache"),
                requires_root: false,
                commands: if is_win {
                    vec!["Remove-Item -Recurse -Force \"$env:USERPROFILE\\.android\\cache\", \"$env:USERPROFILE\\.android\\build-cache\"".into()]
                } else {
                    vec!["rm -rf ~/.android/cache ~/.android/build-cache".into()]
                },
                reclaim_ratio: 0.40,
            },
        ];

        if is_win {
            let local_app = std::env::var("LOCALAPPDATA")
                .map(PathBuf::from)
                .unwrap_or_else(|_| home.join("AppData/Local"));

            specs.extend([
                ProbeSpec {
                    id: "win-temp",
                    path: local_app.join("Temp"),
                    what_it_is: "Windows temporary files and installer leftovers",
                    tier: "immediate",
                    safety_badge: "Safe Cache Clean",
                    action_id: Some("user-cache-clean"),
                    action_label: Some("Clean App Caches"),
                    requires_root: false,
                    commands: vec![
                        "Remove-Item -Recurse -Force \"$env:LOCALAPPDATA\\Temp\\*\"".into(),
                        "Clear-RecycleBin -Force".into(),
                    ],
                    reclaim_ratio: 0.90,
                },
                ProbeSpec {
                    id: "pub-cache",
                    path: local_app.join("Pub/Cache"),
                    what_it_is: "Flutter and Dart pub package cache",
                    tier: "immediate",
                    safety_badge: "Safe Cache Clean",
                    action_id: Some("pub-cache-clean"),
                    action_label: Some("Clean Pub Cache"),
                    requires_root: false,
                    commands: vec!["Remove-Item -Recurse -Force \"$env:LOCALAPPDATA\\Pub\\Cache\"".into()],
                    reclaim_ratio: 0.90,
                },
                ProbeSpec {
                    id: "android-sdk",
                    path: local_app.join("Android/Sdk"),
                    what_it_is: "Android SDK platform tools and emulator system images",
                    tier: "medium_term",
                    safety_badge: "Safe Drive Move",
                    action_id: None,
                    action_label: None,
                    requires_root: false,
                    commands: vec!["Move-Item \"$env:LOCALAPPDATA\\Android\" \"D:\\Android\"; cmd /c mklink /J \"$env:LOCALAPPDATA\\Android\" \"D:\\Android\"".into()],
                    reclaim_ratio: 0.50,
                },
            ]);
        } else if is_mac {
            specs.extend([
                ProbeSpec {
                    id: "mac-caches",
                    path: home.join("Library/Caches"),
                    what_it_is: "macOS application, browser, and developer caches",
                    tier: "immediate",
                    safety_badge: "Safe Cache Clean",
                    action_id: Some("user-cache-clean"),
                    action_label: Some("Clean App Caches"),
                    requires_root: false,
                    commands: vec!["rm -rf ~/Library/Caches/Google ~/Library/Caches/pip ~/Library/Caches/npm".into()],
                    reclaim_ratio: 0.85,
                },
                ProbeSpec {
                    id: "xcode-derived",
                    path: home.join("Library/Developer/Xcode/DerivedData"),
                    what_it_is: "Xcode build intermediates and index data",
                    tier: "immediate",
                    safety_badge: "Safe Cache Clean",
                    action_id: Some("xcode-clean"),
                    action_label: Some("Clean Xcode DerivedData"),
                    requires_root: false,
                    commands: vec!["rm -rf ~/Library/Developer/Xcode/DerivedData/*".into()],
                    reclaim_ratio: 0.95,
                },
                ProbeSpec {
                    id: "brew-cache",
                    path: home.join("Library/Caches/Homebrew"),
                    what_it_is: "Homebrew downloaded formula and cask archives",
                    tier: "immediate",
                    safety_badge: "Safe Tool Clean",
                    action_id: Some("brew-clean"),
                    action_label: Some("Clean Homebrew Cache"),
                    requires_root: false,
                    commands: vec!["brew cleanup --prune=all".into()],
                    reclaim_ratio: 0.90,
                },
                ProbeSpec {
                    id: "pub-cache",
                    path: home.join(".pub-cache"),
                    what_it_is: "Flutter and Dart pub package cache",
                    tier: "immediate",
                    safety_badge: "Safe Cache Clean",
                    action_id: Some("pub-cache-clean"),
                    action_label: Some("Clean Pub Cache"),
                    requires_root: false,
                    commands: vec!["rm -rf ~/.pub-cache ~/.dartServer".into()],
                    reclaim_ratio: 0.90,
                },
                ProbeSpec {
                    id: "os-trash",
                    path: home.join(".Trash"),
                    what_it_is: "Deleted files waiting in your macOS Trash",
                    tier: "immediate",
                    safety_badge: "Safe Trash Empty",
                    action_id: Some("empty-trash"),
                    action_label: Some("Empty Trash Now"),
                    requires_root: false,
                    commands: vec!["rm -rf ~/.Trash/*".into()],
                    reclaim_ratio: 1.0,
                },
            ]);
        } else {
            // Linux: probe common user caches + detected distro package caches
            specs.extend([
                ProbeSpec {
                    id: "flatpak-sys",
                    path: PathBuf::from("/var/lib/flatpak"),
                    what_it_is: "Flatpak application runtimes and shared system data",
                    tier: "immediate",
                    safety_badge: "Safe Tool Clean",
                    action_id: Some("flatpak-unused"),
                    action_label: Some("Remove Unused Runtimes"),
                    requires_root: false,
                    commands: vec![
                        "flatpak uninstall --unused".into(),
                        "flatpak repair --user".into(),
                    ],
                    reclaim_ratio: 0.30,
                },
                ProbeSpec {
                    id: "pacman-cache",
                    path: PathBuf::from("/var/cache/pacman"),
                    what_it_is: "Cached system package files managed by Pacman",
                    tier: "immediate",
                    safety_badge: "Safe Admin Clean",
                    action_id: Some("pacman-clean"),
                    action_label: Some("Clean Pacman Cache"),
                    requires_root: true,
                    commands: vec![
                        "sudo pacman -Sc".into(),
                        "sudo pacman -Scc".into(),
                    ],
                    reclaim_ratio: 0.90,
                },
                ProbeSpec {
                    id: "apt-cache",
                    path: PathBuf::from("/var/cache/apt/archives"),
                    what_it_is: "Cached system package archives managed by APT",
                    tier: "immediate",
                    safety_badge: "Safe Admin Clean",
                    action_id: Some("apt-clean"),
                    action_label: Some("Clean APT Cache"),
                    requires_root: true,
                    commands: vec!["sudo apt-get clean".into(), "sudo apt-get autoremove".into()],
                    reclaim_ratio: 0.95,
                },
                ProbeSpec {
                    id: "dnf-cache",
                    path: PathBuf::from("/var/cache/dnf"),
                    what_it_is: "Cached system package metadata and RPM files managed by DNF",
                    tier: "immediate",
                    safety_badge: "Safe Admin Clean",
                    action_id: Some("dnf-clean"),
                    action_label: Some("Clean DNF Cache"),
                    requires_root: true,
                    commands: vec!["sudo dnf clean packages".into()],
                    reclaim_ratio: 0.90,
                },
                ProbeSpec {
                    id: "zypper-cache",
                    path: PathBuf::from("/var/cache/zypp"),
                    what_it_is: "Cached repository packages managed by Zypper",
                    tier: "immediate",
                    safety_badge: "Safe Admin Clean",
                    action_id: Some("zypper-clean"),
                    action_label: Some("Clean Zypper Cache"),
                    requires_root: true,
                    commands: vec!["sudo zypper clean --all".into()],
                    reclaim_ratio: 0.90,
                },
                ProbeSpec {
                    id: "snap-cache",
                    path: PathBuf::from("/var/lib/snapd"),
                    what_it_is: "Snap application packages and retained revision snapshots",
                    tier: "medium_term",
                    safety_badge: "Review Snap Revisions",
                    action_id: None,
                    action_label: None,
                    requires_root: true,
                    commands: vec!["snap list --all".into()],
                    reclaim_ratio: 0.25,
                },
                ProbeSpec {
                    id: "android-studio",
                    path: PathBuf::from("/opt/android-studio"),
                    what_it_is: "Android Studio IDE installation directory",
                    tier: "medium_term",
                    safety_badge: "Installed IDE",
                    action_id: None,
                    action_label: None,
                    requires_root: false,
                    commands: vec!["sudo rm -rf /opt/android-studio".into()],
                    reclaim_ratio: 0.0,
                },
                ProbeSpec {
                    id: "android-sdk",
                    path: home.join("Android"),
                    what_it_is: "Android SDK platform tools and emulator system images",
                    tier: "medium_term",
                    safety_badge: "Safe Drive Move",
                    action_id: None,
                    action_label: None,
                    requires_root: false,
                    commands: vec!["mv ~/Android /mnt/hdd/Android && ln -s /mnt/hdd/Android ~/Android".into()],
                    reclaim_ratio: 0.50,
                },
                ProbeSpec {
                    id: "flatpak-user",
                    path: home.join(".var"),
                    what_it_is: "Flatpak user data and per application sandbox caches",
                    tier: "medium_term",
                    safety_badge: "Review App Data",
                    action_id: None,
                    action_label: None,
                    requires_root: false,
                    commands: vec!["du -sh ~/.var/app/* | sort -hr | head -10".into()],
                    reclaim_ratio: 0.35,
                },
                ProbeSpec {
                    id: "general-cache",
                    path: home.join(".cache"),
                    what_it_is: "General application caches for browsers, pip, npm, and thumbnails",
                    tier: "immediate",
                    safety_badge: "Safe Cache Clean",
                    action_id: Some("user-cache-clean"),
                    action_label: Some("Clean App Caches"),
                    requires_root: false,
                    commands: vec![
                        "rm -rf ~/.cache/google-chrome ~/.cache/mozilla ~/.cache/pip ~/.cache/npm".into(),
                    ],
                    reclaim_ratio: 0.85,
                },
                ProbeSpec {
                    id: "pub-cache",
                    path: home.join(".pub-cache"),
                    what_it_is: "Flutter and Dart pub package cache",
                    tier: "immediate",
                    safety_badge: "Safe Cache Clean",
                    action_id: Some("pub-cache-clean"),
                    action_label: Some("Clean Pub Cache"),
                    requires_root: false,
                    commands: vec!["rm -rf ~/.pub-cache ~/.dartServer".into()],
                    reclaim_ratio: 0.90,
                },
                ProbeSpec {
                    id: "docker-data",
                    path: home.join(".local/share/docker"),
                    what_it_is: "Docker rootless images, containers, and build cache",
                    tier: "medium_term",
                    safety_badge: "Safe Tool Clean",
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
                    what_it_is: "Systemd journal diagnostic logs",
                    tier: "immediate",
                    safety_badge: "Safe Log Clean",
                    action_id: Some("journal-vacuum"),
                    action_label: Some("Vacuum Logs"),
                    requires_root: true,
                    commands: vec!["sudo journalctl --vacuum-time=2weeks".into()],
                    reclaim_ratio: 0.80,
                },
                ProbeSpec {
                    id: "os-trash",
                    path: home.join(".local/share/Trash"),
                    what_it_is: "Deleted files waiting in your OS Trash",
                    tier: "immediate",
                    safety_badge: "Safe Trash Empty",
                    action_id: Some("empty-trash"),
                    action_label: Some("Empty Trash Now"),
                    requires_root: false,
                    commands: vec!["rm -rf ~/.local/share/Trash/files/* ~/.local/share/Trash/info/*".into()],
                    reclaim_ratio: 1.0,
                },
            ]);
        }

        if let Some(root) = extra_root
            && root != home
            && !specs.iter().any(|s| s.path == root)
        {
            let inspect_cmd = if is_win {
                format!(
                    "Get-ChildItem \"{}\" | Sort-Object Length -Descending | Select-Object -First 10 Name, Length",
                    root.display()
                )
            } else {
                format!("du -sh \"{}\"/* | sort -hr | head -10", root.display())
            };
            specs.push(ProbeSpec {
                id: "custom-scope",
                path: root.to_path_buf(),
                what_it_is: "Selected target folder",
                tier: "inspect",
                safety_badge: "Scanned Folder",
                action_id: None,
                action_label: None,
                requires_root: false,
                commands: vec![inspect_cmd],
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

        space_hogs.sort_by_key(|a| std::cmp::Reverse(a.size_bytes));

        let volumes = VolumeProvider::list_volumes();
        let secondary_drives: Vec<_> = volumes
            .into_iter()
            .filter(|v| {
                v.mount_point != "/"
                    && v.mount_point != "C:\\"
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
                "Gradle Cache",
                home.join(".gradle"),
                ".gradle",
            ),
            (
                "move-flatpak-var",
                "Flatpak User Data",
                home.join(".var"),
                ".var",
            ),
            ("move-cargo", "Cargo Cache", home.join(".cargo"), ".cargo"),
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
                        let move_cmds = if is_win {
                            vec![
                                format!("Move-Item \"{src_str}\" \"{dst_str}\""),
                                format!("cmd /c mklink /J \"{src_str}\" \"{dst_str}\""),
                            ]
                        } else {
                            vec![
                                format!("mv \"{src_str}\" \"{dst_str}\""),
                                format!("ln -s \"{dst_str}\" \"{src_str}\""),
                            ]
                        };
                        move_suggestions.push(DriveMoveSuggestion {
                            id: id.to_string(),
                            title: format!("Move {title}"),
                            source_path: src_str.clone(),
                            target_drive: best_drive.mount_point.clone(),
                            target_free_bytes: best_drive.available_bytes,
                            target_path: dst_str.clone(),
                            size_bytes: sz,
                            commands: move_cmds,
                        });
                    }
                }
            }
        }

        let desktop_downloads_items = Self::inspect_desktop_and_downloads(home);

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
            detected_os_label,
            detected_package_managers,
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
            "msi", "pkg", "apk", "tar", "zst",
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
                        "Installer or Archive".to_string()
                    } else if days_untouched >= 180 {
                        format!("Untouched {} days", days_untouched)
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

        fs::create_dir_all(home.join(".gradle/caches")).unwrap();
        fs::write(home.join(".gradle/caches/test.bin"), vec![0u8; 2_000_000]).unwrap();

        fs::create_dir_all(home.join("Downloads")).unwrap();
        fs::write(home.join("Downloads/linux.iso"), vec![0u8; 2_500_000]).unwrap();

        let report = SpaceHogAdvisor::analyze_with_home(home, None);
        assert!(!report.detected_os_label.is_empty());
        assert_eq!(report.home_dir, home.to_string_lossy().to_string());
        assert!(report.space_hogs.iter().any(|h| h.id == "gradle"));
        for hog in &report.space_hogs {
            assert!(!hog.what_it_is.contains('-'));
            assert!(!hog.what_it_is.contains('—'));
            assert!(!hog.safety_badge.contains('-'));
            assert!(!hog.safety_badge.contains('—'));
        }
        assert_eq!(report.desktop_downloads_items.len(), 1);
        assert_eq!(report.desktop_downloads_items[0].name, "linux.iso");
        assert!(report.desktop_downloads_items[0].is_installer_or_archive);
    }
}
