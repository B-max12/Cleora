use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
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

#[derive(Debug, Clone)]
struct PacmanPkgMeta {
    version: String,
    description: String,
    installed_bytes: u64,
}

#[derive(Debug, Clone)]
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
        #[cfg(not(target_os = "linux"))]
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

    #[cfg(target_os = "linux")]
    fn list_linux_software() -> Vec<InstalledSoftware> {
        let home = std::env::var("HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|_| PathBuf::from("/tmp"));

        // Pre-index top-level user directories in ~/.config, ~/.cache, ~/.local/share
        let user_config_dirs = Self::list_subdirs(&home.join(".config"));
        let user_cache_dirs = Self::list_subdirs(&home.join(".cache"));
        let user_share_dirs = Self::list_subdirs(&home.join(".local/share"));

        let mut apps: Vec<InstalledSoftware> = Vec::new();
        let mut seen_names: HashSet<String> = HashSet::new();
        let mut seen_pkgs: HashSet<String> = HashSet::new();

        // 1. Flatpak Desktop Applications
        if let Ok(output) = Command::new("flatpak")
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

        // 2. Collect Desktop Entries (.desktop)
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

        // 3. Batch-query Pacman ownership for system .desktop files
        let sys_desktop_paths: Vec<String> = desktop_specs
            .iter()
            .filter(|s| s.file_path.starts_with("/usr"))
            .map(|s| s.file_path.to_string_lossy().to_string())
            .collect();

        let file_to_pkg = Self::query_pacman_owners(&sys_desktop_paths);
        let unique_pkgs: Vec<String> = file_to_pkg
            .values()
            .cloned()
            .collect::<HashSet<_>>()
            .into_iter()
            .collect();
        let pkg_meta_map = Self::query_pacman_metadata(&unique_pkgs);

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
                // Skip duplicate entries from the same system package (e.g. multiple sub-launchers)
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

                // Also check if Exec points into /opt/<folder>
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

                let pkg_uninstall = format!("sudo pacman -Rns {pkg_name}");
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
                    "Remove package {} and its unused dependencies using Pacman",
                    Self::clean_label(pkg_name)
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
                // Standalone / User / Opt application not owned by Pacman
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

                // Include the user .desktop launcher file if inside ~/.local/share/applications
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

        // Sort by total footprint largest first so heaviest desktop software is at the top
        apps.sort_by(|a, b| {
            b.total_footprint_bytes
                .cmp(&a.total_footprint_bytes)
                .then_with(|| a.display_name.to_lowercase().cmp(&b.display_name.to_lowercase()))
        });

        apps
    }

    #[cfg(target_os = "linux")]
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

    #[cfg(target_os = "linux")]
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

        for (dir_name, path) in config_dirs {
            if keywords.iter().any(|k| dir_name.contains(k)) {
                let p_str = path.to_string_lossy().to_string();
                if seen.insert(p_str.clone()) {
                    let sz = Self::fast_dir_size(path, 10_000);
                    if sz > 0 {
                        results.push(SoftwareDataPath {
                            path: p_str,
                            kind: "User Config".to_string(),
                            size_bytes: sz,
                        });
                    }
                }
            }
        }

        for (dir_name, path) in cache_dirs {
            if keywords.iter().any(|k| dir_name.contains(k)) {
                let p_str = path.to_string_lossy().to_string();
                if seen.insert(p_str.clone()) {
                    let sz = Self::fast_dir_size(path, 10_000);
                    if sz > 0 {
                        results.push(SoftwareDataPath {
                            path: p_str,
                            kind: "User Cache".to_string(),
                            size_bytes: sz,
                        });
                    }
                }
            }
        }

        for (dir_name, path) in share_dirs {
            if keywords.iter().any(|k| dir_name.contains(k)) {
                let p_str = path.to_string_lossy().to_string();
                if seen.insert(p_str.clone()) {
                    let sz = Self::fast_dir_size(path, 10_000);
                    if sz > 0 {
                        results.push(SoftwareDataPath {
                            path: p_str,
                            kind: "User App Data".to_string(),
                            size_bytes: sz,
                        });
                    }
                }
            }
        }

        results
    }

    #[cfg(target_os = "linux")]
    fn parse_desktop_file(path: &Path) -> Option<DesktopEntrySpec> {
        let content = fs::read_to_string(path).ok()?;
        let file_stem = path.file_stem()?.to_string_lossy().to_string();
        let stem_low = file_stem.to_lowercase();

        // Filter out internal URL handlers and GNOME settings sub-panels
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
    fn query_pacman_metadata(packages: &[String]) -> HashMap<String, PacmanPkgMeta> {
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
                            PacmanPkgMeta {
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
                    PacmanPkgMeta {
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
