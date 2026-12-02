use crate::runner::ToolRunner;
use serde::{Deserialize, Serialize};
#[cfg(target_os = "linux")]
use std::collections::HashMap;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SoftwareDataPath {
    pub path: String,
    pub kind: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstalledSoftware {
    pub id: String,
    pub display_name: String,
    pub package_name: String,
    pub publisher: Option<String>,
    pub version: Option<String>,
    pub source: String,
    pub uninstall_supported: bool,
    pub estimated_size_bytes: Option<u64>,
    pub user_data_bytes: u64,
    pub total_footprint_bytes: u64,
    pub desktop_file_path: Option<String>,
    pub exec_path: Option<String>,
    pub associated_paths: Vec<SoftwareDataPath>,
    pub uninstall_command: Option<String>,
    pub complete_uninstall_command: String,
    pub uninstall_steps: Vec<String>,
}

#[cfg(target_os = "linux")]
#[derive(Debug, Clone)]
struct SystemPkgMeta {
    version: String,
    description: String,
    installed_bytes: u64,
}

#[derive(Debug, Clone)]
#[allow(dead_code)]
struct DesktopEntrySpec {
    file_path: PathBuf,
    file_stem: String,
    name: String,
    comment: Option<String>,
    exec_bin: Option<String>,
    is_flatpak: bool,
}

pub struct SoftwareInventoryProvider;

impl SoftwareInventoryProvider {
    pub fn list_software() -> Vec<InstalledSoftware> {
        #[cfg(target_os = "linux")]
        {
            Self::list_linux_software()
        }
        #[cfg(target_os = "windows")]
        {
            Self::list_windows_software()
        }
        #[cfg(target_os = "macos")]
        {
            Self::list_macos_software()
        }
        #[cfg(not(any(target_os = "linux", target_os = "windows", target_os = "macos")))]
        {
            vec![]
        }
    }

    pub fn clean_label(input: &str) -> String {
        let replaced: String = input
            .chars()
            .map(|c| match c {
                '-' | '_' | '*' | '—' | '–' | '`' => ' ',
                _ => c,
            })
            .collect();
        replaced.split_whitespace().collect::<Vec<_>>().join(" ")
    }

    fn fast_dir_size(path: &Path, max_entries: usize) -> u64 {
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

    fn list_subdirs(root: &Path) -> Vec<(String, PathBuf)> {
        let mut out = Vec::new();
        if let Ok(entries) = fs::read_dir(root) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_dir()
                    && let Some(name) = p.file_name().map(|n| n.to_string_lossy().to_string())
                {
                    out.push((name.to_lowercase(), p));
                }
            }
        }
        out
    }

    fn find_matching_user_dirs(
        display_name: &str,
        pkg_or_id: &str,
        config_dirs: &[(String, PathBuf)],
        cache_dirs: &[(String, PathBuf)],
        share_dirs: &[(String, PathBuf)],
    ) -> Vec<SoftwareDataPath> {
        let mut keywords: Vec<String> = Vec::new();
        let dn_low = display_name.to_lowercase();
        let id_low = pkg_or_id.to_lowercase();

        for candidate in [
            dn_low.replace(' ', ""),
            dn_low.split_whitespace().next().unwrap_or("").to_string(),
            id_low
                .trim_end_matches("-bin")
                .trim_end_matches("-nightly")
                .trim_end_matches("-desktop")
                .to_string(),
            id_low.split('.').next_back().unwrap_or("").to_string(),
        ] {
            if candidate.len() >= 3
                && !matches!(
                    candidate.as_str(),
                    "app" | "bin" | "org" | "com" | "net" | "the" | "gnu" | "gtk" | "gnome"
                )
                && !keywords.contains(&candidate)
            {
                keywords.push(candidate);
            }
        }

        let mut results = Vec::new();
        let mut seen = HashSet::new();

        for (kind, dirs) in [
            ("User Config", config_dirs),
            ("User Cache", cache_dirs),
            ("User App Data", share_dirs),
        ] {
            for (dir_name, path) in dirs {
                if keywords.iter().any(|k| dir_name.contains(k)) {
                    let p_str = path.to_string_lossy().to_string();
                    if seen.insert(p_str.clone()) {
                        let sz = Self::fast_dir_size(path, 10_000);
                        if sz > 0 {
                            results.push(SoftwareDataPath {
                                path: p_str,
                                kind: kind.to_string(),
                                size_bytes: sz,
                            });
                        }
                    }
                }
            }
        }

        results
    }

    #[cfg(target_os = "linux")]
    fn list_linux_software() -> Vec<InstalledSoftware> {
        let home = ToolRunner::home_dir();

        // Pre-index top-level user directories in ~/.config, ~/.cache, ~/.local/share
        let user_config_dirs = Self::list_subdirs(&home.join(".config"));
        let user_cache_dirs = Self::list_subdirs(&home.join(".cache"));
        let user_share_dirs = Self::list_subdirs(&home.join(".local/share"));

        let mut apps: Vec<InstalledSoftware> = Vec::new();
        let mut seen_names: HashSet<String> = HashSet::new();
        let mut seen_pkgs: HashSet<String> = HashSet::new();

        // 1. Flatpak Desktop Applications
        if ToolRunner::has_command("flatpak")
            && let Ok(output) = Command::new("flatpak")
                .args([
                    "list",
                    "--app",
                    "--columns=name,application,version,size,origin",
                ])
                .output()
            && output.status.success()
        {
            let text = String::from_utf8_lossy(&output.stdout);
            for line in text.lines() {
                let cols: Vec<&str> = line.split('\t').collect();
                if cols.len() >= 2 {
                    let raw_name = cols[0].trim();
                    let app_id = cols[1].trim();
                    if raw_name.is_empty() || app_id.is_empty() || raw_name == "Name" {
                        continue;
                    }
                    let display_name = Self::clean_label(raw_name);
                    let version = cols
                        .get(2)
                        .map(|s| Self::clean_label(s.trim()))
                        .filter(|s| !s.is_empty());
                    let size_str = cols.get(3).map(|s| s.trim()).unwrap_or("");
                    let app_size = Self::parse_human_size(size_str).unwrap_or(0);

                    let mut associated_paths = Vec::new();
                    let var_app_dir = home.join(".var/app").join(app_id);
                    if var_app_dir.exists() {
                        let data_size = Self::fast_dir_size(&var_app_dir, 20_000);
                        associated_paths.push(SoftwareDataPath {
                            path: var_app_dir.to_string_lossy().to_string(),
                            kind: "Sandbox Data and Cache".to_string(),
                            size_bytes: data_size,
                        });
                    }

                    let matched_extra = Self::find_matching_user_dirs(
                        &display_name,
                        app_id,
                        &user_config_dirs,
                        &user_cache_dirs,
                        &user_share_dirs,
                    );
                    for p in matched_extra {
                        if !associated_paths.iter().any(|existing| existing.path == p.path) {
                            associated_paths.push(p);
                        }
                    }

                    let user_data_bytes: u64 =
                        associated_paths.iter().map(|p| p.size_bytes).sum();
                    let total_footprint_bytes = app_size + user_data_bytes;

                    let uninstall_cmd = format!("flatpak uninstall {app_id}");
                    let complete_cmd = format!(
                        "flatpak uninstall --delete-data {app_id} && flatpak uninstall --unused"
                    );
                    let steps = vec![
                        format!(
                            "Uninstall {} and remove its Flatpak sandbox data",
                            display_name
                        ),
                        "Remove unused shared Flatpak runtimes to free extra space".to_string(),
                        "Move any remaining user config or cache folders to OS Trash".to_string(),
                    ];

                    seen_names.insert(display_name.to_lowercase());
                    seen_pkgs.insert(app_id.to_lowercase());

                    apps.push(InstalledSoftware {
                        id: app_id.to_string(),
                        display_name,
                        package_name: Self::clean_label(app_id),
                        publisher: Some("Flatpak Application".to_string()),
                        version,
                        source: "Flatpak App".to_string(),
                        uninstall_supported: true,
                        estimated_size_bytes: Some(app_size),
                        user_data_bytes,
                        total_footprint_bytes,
                        desktop_file_path: None,
                        exec_path: None,
                        associated_paths,
                        uninstall_command: Some(uninstall_cmd),
                        complete_uninstall_command: complete_cmd,
                        uninstall_steps: steps,
                    });
                }
            }
        }

        // 2. Snap Applications (Ubuntu / Snapd systems)
        if ToolRunner::has_command("snap")
            && let Ok(output) = Command::new("snap").args(["list"]).output()
            && output.status.success()
        {
            let text = String::from_utf8_lossy(&output.stdout);
            for line in text.lines().skip(1) {
                let cols: Vec<&str> = line.split_whitespace().collect();
                if cols.len() >= 2 {
                    let snap_name = cols[0];
                    if matches!(snap_name, "bare" | "core" | "core18" | "core20" | "core22" | "core24" | "snapd")
                        || snap_name.starts_with("gnome-")
                        || snap_name.starts_with("gtk-")
                    {
                        continue;
                    }
                    let display_name = Self::clean_label(snap_name);
                    if seen_names.contains(&display_name.to_lowercase()) {
                        continue;
                    }
                    let version = Some(Self::clean_label(cols[1]));
                    let mut associated_paths = Vec::new();
                    let snap_user_dir = home.join("snap").join(snap_name);
                    if snap_user_dir.exists() {
                        let sz = Self::fast_dir_size(&snap_user_dir, 20_000);
                        associated_paths.push(SoftwareDataPath {
                            path: snap_user_dir.to_string_lossy().to_string(),
                            kind: "Snap User Data".to_string(),
                            size_bytes: sz,
                        });
                    }
                    let user_data_bytes: u64 =
                        associated_paths.iter().map(|p| p.size_bytes).sum();
                    seen_names.insert(display_name.to_lowercase());
                    seen_pkgs.insert(snap_name.to_lowercase());

                    apps.push(InstalledSoftware {
                        id: snap_name.to_string(),
                        display_name,
                        package_name: Self::clean_label(snap_name),
                        publisher: Some("Snap Package".to_string()),
                        version,
                        source: "Snap App".to_string(),
                        uninstall_supported: true,
                        estimated_size_bytes: None,
                        user_data_bytes,
                        total_footprint_bytes: user_data_bytes,
                        desktop_file_path: None,
                        exec_path: None,
                        associated_paths,
                        uninstall_command: Some(format!("sudo snap remove --purge {snap_name}")),
                        complete_uninstall_command: format!("sudo snap remove --purge {snap_name}"),
                        uninstall_steps: vec![
                            format!("Purge Snap package {} and its snapshots", Self::clean_label(snap_name)),
                            "Remove user configuration inside your Home snap folder".to_string(),
                        ],
                    });
                }
            }
        }

        // 3. Collect Desktop Entries (.desktop)
        let mut desktop_dirs = vec![
            PathBuf::from("/usr/share/applications"),
            PathBuf::from("/usr/local/share/applications"),
        ];
        desktop_dirs.push(home.join(".local/share/applications"));

        let mut desktop_specs: Vec<DesktopEntrySpec> = Vec::new();
        for dir in desktop_dirs {
            if let Ok(entries) = fs::read_dir(&dir) {
                for entry in entries.flatten() {
                    let p = entry.path();
                    if p.extension().is_some_and(|ext| ext == "desktop")
                        && let Some(spec) = Self::parse_desktop_file(&p)
                    {
                        desktop_specs.push(spec);
                    }
                }
            }
        }

        // 4. Detect Linux Package Manager (Pacman vs APT/DPKG vs DNF/RPM)
        let sys_desktop_paths: Vec<String> = desktop_specs
            .iter()
            .filter(|s| s.file_path.starts_with("/usr"))
            .map(|s| s.file_path.to_string_lossy().to_string())
            .collect();

        let (pkg_manager_kind, file_to_pkg, pkg_meta_map) = if ToolRunner::has_command("pacman") {
            let owners = Self::query_pacman_owners(&sys_desktop_paths);
            let unique_pkgs: Vec<String> = owners.values().cloned().collect::<HashSet<_>>().into_iter().collect();
            let meta = Self::query_pacman_metadata(&unique_pkgs);
            ("pacman", owners, meta)
        } else if ToolRunner::has_command("dpkg") {
            let owners = Self::query_dpkg_owners(&sys_desktop_paths);
            let unique_pkgs: Vec<String> = owners.values().cloned().collect::<HashSet<_>>().into_iter().collect();
            let meta = Self::query_dpkg_metadata(&unique_pkgs);
            ("apt", owners, meta)
        } else if ToolRunner::has_command("rpm") {
            let owners = Self::query_rpm_owners(&sys_desktop_paths);
            let unique_pkgs: Vec<String> = owners.values().cloned().collect::<HashSet<_>>().into_iter().collect();
            let meta = Self::query_rpm_metadata(&unique_pkgs);
            ("dnf", owners, meta)
        } else {
            ("none", HashMap::new(), HashMap::new())
        };

        for spec in desktop_specs {
            if spec.is_flatpak {
                continue;
            }
            let clean_name = Self::clean_label(&spec.name);
            if clean_name.is_empty() || seen_names.contains(&clean_name.to_lowercase()) {
                continue;
            }

            let path_str = spec.file_path.to_string_lossy().to_string();
            if let Some(pkg_name) = file_to_pkg.get(&path_str) {
                if seen_pkgs.contains(&pkg_name.to_lowercase()) {
                    continue;
                }
                seen_pkgs.insert(pkg_name.to_lowercase());
                seen_names.insert(clean_name.to_lowercase());

                let meta = pkg_meta_map.get(pkg_name);
                let pkg_size = meta.map(|m| m.installed_bytes).unwrap_or(0);
                let version = meta.map(|m| Self::clean_label(&m.version));
                let publisher = meta
                    .map(|m| Self::clean_label(&m.description))
                    .or_else(|| spec.comment.as_deref().map(Self::clean_label));

                let mut associated_paths = Self::find_matching_user_dirs(
                    &clean_name,
                    pkg_name,
                    &user_config_dirs,
                    &user_cache_dirs,
                    &user_share_dirs,
                );

                if let Some(exec) = &spec.exec_bin
                    && exec.starts_with("/opt/")
                {
                    let parts: Vec<&str> = exec.split('/').collect();
                    if parts.len() >= 3 {
                        let opt_dir = PathBuf::from(format!("/opt/{}", parts[2]));
                        if opt_dir.exists() {
                            let opt_size = Self::fast_dir_size(&opt_dir, 25_000);
                            associated_paths.push(SoftwareDataPath {
                                path: opt_dir.to_string_lossy().to_string(),
                                kind: "Application Folder".to_string(),
                                size_bytes: opt_size,
                            });
                        }
                    }
                }

                let user_data_bytes: u64 = associated_paths
                    .iter()
                    .filter(|p| p.kind != "Application Folder")
                    .map(|p| p.size_bytes)
                    .sum();
                let opt_bytes: u64 = associated_paths
                    .iter()
                    .filter(|p| p.kind == "Application Folder")
                    .map(|p| p.size_bytes)
                    .sum();
                let effective_app_size = pkg_size.max(opt_bytes);
                let total_footprint_bytes = effective_app_size + user_data_bytes;

                let (pkg_uninstall, mgr_label) = match pkg_manager_kind {
                    "pacman" => (format!("sudo pacman -Rns {pkg_name}"), "Pacman"),
                    "apt" => (format!("sudo apt-get purge --autoremove {pkg_name}"), "APT"),
                    "dnf" => (format!("sudo dnf remove {pkg_name}"), "DNF"),
                    _ => (format!("sudo rm -rf \"{path_str}\""), "System"),
                };

                let data_paths_joined: Vec<String> = associated_paths
                    .iter()
                    .filter(|p| p.path.starts_with(home.to_string_lossy().as_ref()))
                    .map(|p| format!("\"{}\"", p.path))
                    .collect();

                let complete_cmd = if data_paths_joined.is_empty() {
                    pkg_uninstall.clone()
                } else {
                    format!("{pkg_uninstall} && rm -rf {}", data_paths_joined.join(" "))
                };

                let mut steps = vec![format!(
                    "Remove package {} and unused dependencies using {}",
                    Self::clean_label(pkg_name),
                    mgr_label
                )];
                if !data_paths_joined.is_empty() {
                    steps.push(
                        "Clean associated user configuration and cache folders from your Home directory"
                            .to_string(),
                    );
                } else {
                    steps.push(
                        "No extra user cache folders were found in your Home directory".to_string(),
                    );
                }

                apps.push(InstalledSoftware {
                    id: pkg_name.clone(),
                    display_name: clean_name,
                    package_name: Self::clean_label(pkg_name),
                    publisher,
                    version,
                    source: "System Package".to_string(),
                    uninstall_supported: true,
                    estimated_size_bytes: Some(effective_app_size),
                    user_data_bytes,
                    total_footprint_bytes,
                    desktop_file_path: Some(path_str),
                    exec_path: spec.exec_bin,
                    associated_paths,
                    uninstall_command: Some(pkg_uninstall),
                    complete_uninstall_command: complete_cmd,
                    uninstall_steps: steps,
                });
            } else {
                // Standalone / User / Opt application
                seen_names.insert(clean_name.to_lowercase());

                let mut associated_paths = Self::find_matching_user_dirs(
                    &clean_name,
                    &spec.file_stem,
                    &user_config_dirs,
                    &user_cache_dirs,
                    &user_share_dirs,
                );

                let mut app_folder_bytes = 0u64;
                let mut app_folder_path: Option<String> = None;

                if let Some(exec) = &spec.exec_bin {
                    let exec_path = PathBuf::from(exec);
                    if exec.starts_with("/opt/") {
                        let parts: Vec<&str> = exec.split('/').collect();
                        if parts.len() >= 3 {
                            let opt_dir = PathBuf::from(format!("/opt/{}", parts[2]));
                            if opt_dir.exists() {
                                app_folder_bytes = Self::fast_dir_size(&opt_dir, 25_000);
                                let p_str = opt_dir.to_string_lossy().to_string();
                                app_folder_path = Some(p_str.clone());
                                associated_paths.push(SoftwareDataPath {
                                    path: p_str,
                                    kind: "Application Folder".to_string(),
                                    size_bytes: app_folder_bytes,
                                });
                            }
                        }
                    } else if exec_path.exists() {
                        if let Some(parent) = exec_path.parent()
                            && parent != Path::new("/usr/bin")
                            && parent != Path::new("/usr/local/bin")
                            && parent != home.join(".local/bin")
                        {
                            let target_dir = if parent.ends_with("bin") {
                                parent.parent().unwrap_or(parent)
                            } else {
                                parent
                            };
                            app_folder_bytes = Self::fast_dir_size(target_dir, 25_000);
                            let p_str = target_dir.to_string_lossy().to_string();
                            app_folder_path = Some(p_str.clone());
                            associated_paths.push(SoftwareDataPath {
                                path: p_str,
                                kind: "Application Folder".to_string(),
                                size_bytes: app_folder_bytes,
                            });
                        } else if let Ok(meta) = exec_path.metadata() {
                            app_folder_bytes = meta.len();
                            let p_str = exec_path.to_string_lossy().to_string();
                            app_folder_path = Some(p_str.clone());
                            associated_paths.push(SoftwareDataPath {
                                path: p_str,
                                kind: "Application Binary".to_string(),
                                size_bytes: app_folder_bytes,
                            });
                        }
                    }
                }

                if spec.file_path.starts_with(&home) {
                    associated_paths.push(SoftwareDataPath {
                        path: path_str.clone(),
                        kind: "Desktop Launcher".to_string(),
                        size_bytes: spec.file_path.metadata().map(|m| m.len()).unwrap_or(0),
                    });
                }

                let user_data_bytes: u64 = associated_paths
                    .iter()
                    .filter(|p| {
                        p.kind != "Application Folder" && p.kind != "Application Binary"
                    })
                    .map(|p| p.size_bytes)
                    .sum();
                let total_footprint_bytes = app_folder_bytes + user_data_bytes;

                let mut rm_targets: Vec<String> = Vec::new();
                if let Some(af) = &app_folder_path {
                    rm_targets.push(format!("\"{af}\""));
                }
                for p in &associated_paths {
                    let quoted = format!("\"{}\"", p.path);
                    if !rm_targets.contains(&quoted) {
                        rm_targets.push(quoted);
                    }
                }

                let complete_cmd = if rm_targets.is_empty() {
                    format!("rm -f \"{path_str}\"")
                } else if rm_targets.iter().any(|t| t.starts_with("\"/opt/")) {
                    format!("sudo rm -rf {}", rm_targets.join(" "))
                } else {
                    format!("rm -rf {}", rm_targets.join(" "))
                };

                let steps = vec![
                    format!("Remove the {} application folder or binary", clean_name),
                    "Delete the desktop launcher entry from your applications directory"
                        .to_string(),
                    "Move associated user configuration and cache folders to OS Trash"
                        .to_string(),
                ];

                apps.push(InstalledSoftware {
                    id: spec.file_stem.clone(),
                    display_name: clean_name,
                    package_name: Self::clean_label(&spec.file_stem),
                    publisher: spec
                        .comment
                        .as_deref()
                        .map(Self::clean_label)
                        .or_else(|| Some("Standalone Desktop App".to_string())),
                    version: None,
                    source: if spec.file_path.starts_with(&home) {
                        "User App".to_string()
                    } else {
                        "Standalone App".to_string()
                    },
                    uninstall_supported: true,
                    estimated_size_bytes: Some(app_folder_bytes),
                    user_data_bytes,
                    total_footprint_bytes,
                    desktop_file_path: Some(path_str),
                    exec_path: spec.exec_bin,
                    associated_paths,
                    uninstall_command: app_folder_path.map(|p| format!("rm -rf \"{p}\"")),
                    complete_uninstall_command: complete_cmd,
                    uninstall_steps: steps,
                });
            }
        }

        apps.sort_by(|a, b| {
            b.total_footprint_bytes
                .cmp(&a.total_footprint_bytes)
                .then_with(|| a.display_name.to_lowercase().cmp(&b.display_name.to_lowercase()))
        });

        apps
    }

    #[cfg(target_os = "windows")]
    fn list_windows_software() -> Vec<InstalledSoftware> {
        let local_app = std::env::var("LOCALAPPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(|_| ToolRunner::home_dir().join("AppData/Local"));
        let roaming_app = std::env::var("APPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(|_| ToolRunner::home_dir().join("AppData/Roaming"));

        let local_dirs = Self::list_subdirs(&local_app);
        let roaming_dirs = Self::list_subdirs(&roaming_app);

        let mut apps = Vec::new();
        let mut seen = HashSet::new();

        if ToolRunner::has_command("winget")
            && let Ok(output) = Command::new("winget")
                .args(["list", "--accept-source-agreements"])
                .output()
            && output.status.success()
        {
            let text = String::from_utf8_lossy(&output.stdout);
            for line in text.lines() {
                let trimmed = line.trim();
                if trimmed.is_empty()
                    || trimmed.starts_with("Name")
                    || trimmed.starts_with("---")
                {
                    continue;
                }
                let cols: Vec<&str> = trimmed.split_whitespace().collect();
                if cols.len() >= 2 {
                    let pkg_id = cols[cols.len() - 2];
                    let raw_name = cols[..cols.len().saturating_sub(2)].join(" ");
                    if raw_name.is_empty() || !pkg_id.contains('.') {
                        continue;
                    }
                    let display_name = Self::clean_label(&raw_name);
                    if !seen.insert(pkg_id.to_lowercase()) {
                        continue;
                    }
                    let associated_paths = Self::find_matching_user_dirs(
                        &display_name,
                        pkg_id,
                        &roaming_dirs,
                        &local_dirs,
                        &[],
                    );
                    let user_data_bytes: u64 =
                        associated_paths.iter().map(|p| p.size_bytes).sum();

                    let uninstall_cmd = format!("winget uninstall --id \"{pkg_id}\" --purge");
                    let complete_cmd = if associated_paths.is_empty() {
                        uninstall_cmd.clone()
                    } else {
                        let ps_paths: Vec<String> = associated_paths
                            .iter()
                            .map(|p| format!("\"{}\"", p.path))
                            .collect();
                        format!(
                            "{uninstall_cmd}; Remove-Item -Recurse -Force {}",
                            ps_paths.join(", ")
                        )
                    };

                    apps.push(InstalledSoftware {
                        id: pkg_id.to_string(),
                        display_name,
                        package_name: Self::clean_label(pkg_id),
                        publisher: Some("Windows Winget Package".to_string()),
                        version: cols.last().map(|s| Self::clean_label(s)),
                        source: "Winget App".to_string(),
                        uninstall_supported: true,
                        estimated_size_bytes: None,
                        user_data_bytes,
                        total_footprint_bytes: user_data_bytes,
                        desktop_file_path: None,
                        exec_path: None,
                        associated_paths,
                        uninstall_command: Some(uninstall_cmd),
                        complete_uninstall_command: complete_cmd,
                        uninstall_steps: vec![
                            "Run Winget uninstall with purge to remove the Windows application"
                                .to_string(),
                            "Remove leftover AppData Roaming and Local folders".to_string(),
                        ],
                    });
                }
            }
        }

        apps.sort_by_key(|a| std::cmp::Reverse(a.total_footprint_bytes));
        apps
    }

    #[cfg(target_os = "macos")]
    fn list_macos_software() -> Vec<InstalledSoftware> {
        let home = ToolRunner::home_dir();
        let app_support = Self::list_subdirs(&home.join("Library/Application Support"));
        let lib_caches = Self::list_subdirs(&home.join("Library/Caches"));
        let lib_prefs = Self::list_subdirs(&home.join("Library/Preferences"));

        let mut brew_casks = HashSet::new();
        if ToolRunner::has_command("brew")
            && let Ok(output) = Command::new("brew").args(["list", "--cask"]).output()
            && output.status.success()
        {
            for line in String::from_utf8_lossy(&output.stdout).lines() {
                brew_casks.insert(line.trim().to_lowercase());
            }
        }

        let mut apps = Vec::new();
        for app_root in [PathBuf::from("/Applications"), home.join("Applications")] {
            if let Ok(entries) = fs::read_dir(&app_root) {
                for entry in entries.flatten() {
                    let path = entry.path();
                    if path.extension().is_some_and(|e| e == "app") {
                        let stem = path
                            .file_stem()
                            .map(|s| s.to_string_lossy().to_string())
                            .unwrap_or_default();
                        if stem.is_empty() {
                            continue;
                        }
                        let display_name = Self::clean_label(&stem);
                        let app_size = Self::fast_dir_size(&path, 25_000);
                        let associated_paths = Self::find_matching_user_dirs(
                            &display_name,
                            &stem,
                            &lib_prefs,
                            &lib_caches,
                            &app_support,
                        );
                        let user_data_bytes: u64 =
                            associated_paths.iter().map(|p| p.size_bytes).sum();
                        let cask_candidate = stem.to_lowercase().replace(' ', "-");
                        let is_brew = brew_casks.contains(&cask_candidate);

                        let uninstall_cmd = if is_brew {
                            format!("brew uninstall --zap {cask_candidate}")
                        } else {
                            format!("rm -rf \"{}\"", path.display())
                        };

                        let mut all_paths = vec![format!("\"{}\"", path.display())];
                        for p in &associated_paths {
                            all_paths.push(format!("\"{}\"", p.path));
                        }
                        let complete_cmd = if is_brew {
                            uninstall_cmd.clone()
                        } else {
                            format!("rm -rf {}", all_paths.join(" "))
                        };

                        apps.push(InstalledSoftware {
                            id: if is_brew { cask_candidate } else { stem.clone() },
                            display_name,
                            package_name: Self::clean_label(&stem),
                            publisher: Some(if is_brew {
                                "Homebrew Cask".to_string()
                            } else {
                                "macOS Application".to_string()
                            }),
                            version: None,
                            source: if is_brew {
                                "Homebrew Cask".to_string()
                            } else {
                                "macOS App".to_string()
                            },
                            uninstall_supported: true,
                            estimated_size_bytes: Some(app_size),
                            user_data_bytes,
                            total_footprint_bytes: app_size + user_data_bytes,
                            desktop_file_path: None,
                            exec_path: Some(path.to_string_lossy().to_string()),
                            associated_paths,
                            uninstall_command: Some(uninstall_cmd),
                            complete_uninstall_command: complete_cmd,
                            uninstall_steps: vec![
                                "Remove the .app bundle from Applications".to_string(),
                                "Clean associated Library Application Support and Caches folders"
                                    .to_string(),
                            ],
                        });
                    }
                }
            }
        }

        apps.sort_by_key(|a| std::cmp::Reverse(a.total_footprint_bytes));
        apps
    }

    #[cfg(target_os = "linux")]
    fn parse_desktop_file(path: &Path) -> Option<DesktopEntrySpec> {
        let content = fs::read_to_string(path).ok()?;
        let file_stem = path.file_stem()?.to_string_lossy().to_string();
        let stem_low = file_stem.to_lowercase();

        if stem_low.ends_with("url-handler")
            || stem_low.ends_with("-panel")
            || stem_low.starts_with("gnome-") && stem_low.ends_with("panel")
        {
            return None;
        }

        let mut in_main_section = false;
        let mut name = None;
        let mut comment = None;
        let mut exec_bin = None;
        let mut no_display = false;
        let mut is_flatpak = false;

        for raw_line in content.lines() {
            let line = raw_line.trim();
            if line.starts_with('[') {
                in_main_section = line == "[Desktop Entry]";
                continue;
            }
            if !in_main_section {
                continue;
            }
            if let Some(val) = line.strip_prefix("Name=") {
                if name.is_none() {
                    name = Some(val.trim().to_string());
                }
            } else if let Some(val) = line.strip_prefix("Comment=") {
                if comment.is_none() {
                    comment = Some(val.trim().to_string());
                }
            } else if let Some(val) = line.strip_prefix("Exec=") {
                if exec_bin.is_none() {
                    exec_bin = Self::extract_exec_binary(val.trim());
                }
            } else if line == "NoDisplay=true" || line == "Hidden=true" {
                no_display = true;
            } else if line.starts_with("X-Flatpak=") {
                is_flatpak = true;
            }
        }

        if no_display {
            return None;
        }

        Some(DesktopEntrySpec {
            file_path: path.to_path_buf(),
            file_stem,
            name: name?,
            comment,
            exec_bin,
            is_flatpak,
        })
    }

    #[cfg(target_os = "linux")]
    fn extract_exec_binary(exec_line: &str) -> Option<String> {
        let trimmed = exec_line.trim();
        if trimmed.is_empty() {
            return None;
        }
        if let Some(rest) = trimmed.strip_prefix('"')
            && let Some(end_quote) = rest.find('"')
        {
            return Some(rest[..end_quote].to_string());
        }
        trimmed
            .split_whitespace()
            .find(|tok| !tok.contains('='))
            .map(|s| s.to_string())
    }

    #[cfg(target_os = "linux")]
    fn query_pacman_owners(desktop_paths: &[String]) -> HashMap<String, String> {
        let mut map = HashMap::new();
        if desktop_paths.is_empty() {
            return map;
        }
        if let Ok(output) = Command::new("pacman")
            .arg("-Qo")
            .args(desktop_paths)
            .output()
        {
            let stdout = String::from_utf8_lossy(&output.stdout);
            for line in stdout.lines() {
                if let Some((file_part, owner_part)) = line.split_once(" is owned by ") {
                    let pkg = owner_part.split_whitespace().next().unwrap_or("").trim();
                    if !pkg.is_empty() {
                        map.insert(file_part.trim().to_string(), pkg.to_string());
                    }
                }
            }
        }
        map
    }

    #[cfg(target_os = "linux")]
    fn query_pacman_metadata(packages: &[String]) -> HashMap<String, SystemPkgMeta> {
        let mut map = HashMap::new();
        if packages.is_empty() {
            return map;
        }
        if let Ok(output) = Command::new("pacman").arg("-Qi").args(packages).output() {
            let stdout = String::from_utf8_lossy(&output.stdout);
            let mut cur_name = String::new();
            let mut cur_ver = String::new();
            let mut cur_desc = String::new();
            let mut cur_size = 0u64;

            for line in stdout.lines() {
                if line.trim().is_empty() {
                    if !cur_name.is_empty() {
                        map.insert(
                            cur_name.clone(),
                            SystemPkgMeta {
                                version: cur_ver.clone(),
                                description: cur_desc.clone(),
                                installed_bytes: cur_size,
                            },
                        );
                    }
                    cur_name.clear();
                    cur_ver.clear();
                    cur_desc.clear();
                    cur_size = 0;
                    continue;
                }
                if let Some((k, v)) = line.split_once(':') {
                    let key = k.trim();
                    let val = v.trim();
                    match key {
                        "Name" => cur_name = val.to_string(),
                        "Version" => cur_ver = val.to_string(),
                        "Description" => cur_desc = val.to_string(),
                        "Installed Size" => {
                            cur_size = Self::parse_human_size(val).unwrap_or(0);
                        }
                        _ => {}
                    }
                }
            }
            if !cur_name.is_empty() {
                map.insert(
                    cur_name,
                    SystemPkgMeta {
                        version: cur_ver,
                        description: cur_desc,
                        installed_bytes: cur_size,
                    },
                );
            }
        }
        map
    }

    #[cfg(target_os = "linux")]
    fn query_dpkg_owners(desktop_paths: &[String]) -> HashMap<String, String> {
        let mut map = HashMap::new();
        if desktop_paths.is_empty() {
            return map;
        }
        if let Ok(output) = Command::new("dpkg").arg("-S").args(desktop_paths).output() {
            let stdout = String::from_utf8_lossy(&output.stdout);
            for line in stdout.lines() {
                if let Some((pkg_part, file_part)) = line.split_once(':') {
                    let pkg = pkg_part.split(',').next().unwrap_or("").trim();
                    if !pkg.is_empty() {
                        map.insert(file_part.trim().to_string(), pkg.to_string());
                    }
                }
            }
        }
        map
    }

    #[cfg(target_os = "linux")]
    fn query_dpkg_metadata(packages: &[String]) -> HashMap<String, SystemPkgMeta> {
        let mut map = HashMap::new();
        if packages.is_empty() {
            return map;
        }
        if let Ok(output) = Command::new("dpkg-query")
            .args([
                "-W",
                "-f=${Package}\t${Version}\t${Installed-Size}\t${binary:Summary}\n",
            ])
            .args(packages)
            .output()
        {
            let stdout = String::from_utf8_lossy(&output.stdout);
            for line in stdout.lines() {
                let cols: Vec<&str> = line.split('\t').collect();
                if cols.len() >= 3 {
                    let pkg = cols[0].trim().to_string();
                    let ver = cols[1].trim().to_string();
                    let kb: u64 = cols[2].trim().parse().unwrap_or(0);
                    let desc = cols.get(3).map(|s| s.trim()).unwrap_or("").to_string();
                    if !pkg.is_empty() {
                        map.insert(
                            pkg,
                            SystemPkgMeta {
                                version: ver,
                                description: desc,
                                installed_bytes: kb * 1024,
                            },
                        );
                    }
                }
            }
        }
        map
    }

    #[cfg(target_os = "linux")]
    fn query_rpm_owners(desktop_paths: &[String]) -> HashMap<String, String> {
        let mut map = HashMap::new();
        for p in desktop_paths {
            if let Ok(output) = Command::new("rpm")
                .args(["-qf", "--qf", "%{NAME}", p])
                .output()
                && output.status.success()
            {
                let pkg = String::from_utf8_lossy(&output.stdout).trim().to_string();
                if !pkg.is_empty() && !pkg.contains("not owned") {
                    map.insert(p.clone(), pkg);
                }
            }
        }
        map
    }

    #[cfg(target_os = "linux")]
    fn query_rpm_metadata(packages: &[String]) -> HashMap<String, SystemPkgMeta> {
        let mut map = HashMap::new();
        if packages.is_empty() {
            return map;
        }
        if let Ok(output) = Command::new("rpm")
            .args(["-q", "--qf", "%{NAME}\t%{VERSION}\t%{SIZE}\t%{SUMMARY}\n"])
            .args(packages)
            .output()
        {
            let stdout = String::from_utf8_lossy(&output.stdout);
            for line in stdout.lines() {
                let cols: Vec<&str> = line.split('\t').collect();
                if cols.len() >= 3 {
                    let pkg = cols[0].trim().to_string();
                    let ver = cols[1].trim().to_string();
                    let bytes: u64 = cols[2].trim().parse().unwrap_or(0);
                    let desc = cols.get(3).map(|s| s.trim()).unwrap_or("").to_string();
                    if !pkg.is_empty() {
                        map.insert(
                            pkg,
                            SystemPkgMeta {
                                version: ver,
                                description: desc,
                                installed_bytes: bytes,
                            },
                        );
                    }
                }
            }
        }
        map
    }

    #[cfg(target_os = "linux")]
    fn parse_human_size(s: &str) -> Option<u64> {
        let cleaned = s.replace('\u{a0}', " ");
        let parts: Vec<&str> = cleaned.split_whitespace().collect();
        if parts.is_empty() {
            return None;
        }
        let num: f64 = parts[0].replace(',', ".").parse().ok()?;
        let unit = parts.get(1).map(|u| u.to_uppercase()).unwrap_or_default();
        let mult = match unit.as_str() {
            "GB" | "GIB" => 1_073_741_824.0,
            "MB" | "MIB" => 1_048_576.0,
            "KB" | "KIB" => 1_024.0,
            _ => 1.0,
        };
        Some((num * mult) as u64)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_clean_label_removes_dashes_underscores_asterisks() {
        let raw = "Safe — Re-downloads_when*needed `code`";
        let cleaned = SoftwareInventoryProvider::clean_label(raw);
        assert_eq!(cleaned, "Safe Re downloads when needed code");
        assert!(!cleaned.contains('-'));
        assert!(!cleaned.contains('_'));
        assert!(!cleaned.contains('*'));
        assert!(!cleaned.contains('—'));
    }

    #[test]
    fn test_list_software_runs_cleanly() {
        let list = SoftwareInventoryProvider::list_software();
        for app in &list {
            assert!(!app.display_name.contains('-'));
            assert!(!app.display_name.contains('_'));
            assert!(!app.display_name.contains('*'));
        }
    }
}
