use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstalledSoftware {
    pub id: String,
    pub display_name: String,
    pub publisher: Option<String>,
    pub version: Option<String>,
    pub source: String,
    pub uninstall_supported: bool,
    pub estimated_size_bytes: Option<u64>,
    pub uninstall_command: Option<String>,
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

    #[cfg(target_os = "linux")]
    fn list_linux_software() -> Vec<InstalledSoftware> {
        let mut apps = Vec::new();

        // 1. Query Flatpak apps first (with real version and size if available)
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
                    let name = cols[0].trim();
                    let app_id = cols[1].trim();
                    let version = cols
                        .get(2)
                        .map(|s| s.trim().to_string())
                        .filter(|s| !s.is_empty());
                    let size_str = cols.get(3).map(|s| s.trim()).unwrap_or("");
                    let origin = cols.get(4).map(|s| s.trim().to_string());
                    if !name.is_empty() && !app_id.is_empty() {
                        apps.push(InstalledSoftware {
                            id: app_id.to_string(),
                            display_name: name.to_string(),
                            publisher: origin.or_else(|| Some("Flathub".to_string())),
                            version,
                            source: "Flatpak".to_string(),
                            uninstall_supported: true,
                            estimated_size_bytes: Self::parse_human_size(size_str),
                            uninstall_command: Some(format!("flatpak uninstall {app_id}")),
                        });
                    }
                }
            }
        }

        // 2. Query desktop entries across system, local, user, and flatpak export directories
        let mut app_dirs = vec![
            PathBuf::from("/usr/share/applications"),
            PathBuf::from("/usr/local/share/applications"),
            PathBuf::from("/var/lib/flatpak/exports/share/applications"),
        ];
        if let Ok(home) = std::env::var("HOME") {
            let h = PathBuf::from(home);
            app_dirs.push(h.join(".local/share/applications"));
            app_dirs.push(h.join(".local/share/flatpak/exports/share/applications"));
        }

        for path in app_dirs {
            if let Ok(entries) = std::fs::read_dir(&path) {
                for entry in entries.flatten() {
                    let p = entry.path();
                    if p.extension().is_some_and(|ext| ext == "desktop")
                        && let Ok(content) = std::fs::read_to_string(&p)
                    {
                        let mut name = None;
                        let mut comment = None;
                        let mut no_display = false;
                        let mut is_flatpak = false;

                        for line in content.lines() {
                            if line.starts_with("Name=") && name.is_none() {
                                name = Some(line[5..].trim().to_string());
                            } else if line.starts_with("Comment=") && comment.is_none() {
                                comment = Some(line[8..].trim().to_string());
                            } else if line.trim() == "NoDisplay=true"
                                || line.trim() == "Hidden=true"
                            {
                                no_display = true;
                            } else if line.starts_with("X-Flatpak=") {
                                is_flatpak = true;
                            }
                        }

                        if !no_display
                            && let Some(app_name) = name
                        {
                            let file_stem = p
                                .file_stem()
                                .unwrap_or_default()
                                .to_string_lossy()
                                .to_string();
                            // Avoid duplicating flatpak entries already added above
                            if apps
                                .iter()
                                .any(|a| a.display_name == app_name || a.id == file_stem)
                            {
                                continue;
                            }
                            let source = if is_flatpak {
                                "Flatpak".to_string()
                            } else {
                                "System Package".to_string()
                            };
                            apps.push(InstalledSoftware {
                                id: file_stem.clone(),
                                display_name: app_name,
                                publisher: comment,
                                version: None,
                                source,
                                uninstall_supported: true,
                                estimated_size_bytes: None,
                                uninstall_command: if is_flatpak {
                                    Some(format!("flatpak uninstall {file_stem}"))
                                } else {
                                    None
                                },
                            });
                        }
                    }
                }
            }
        }

        apps.sort_by(|a, b| {
            b.estimated_size_bytes
                .unwrap_or(0)
                .cmp(&a.estimated_size_bytes.unwrap_or(0))
                .then_with(|| a.display_name.to_lowercase().cmp(&b.display_name.to_lowercase()))
        });
        apps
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
            "GB" | "GIB" => 1_000_000_000.0,
            "MB" | "MIB" => 1_000_000.0,
            "KB" | "KIB" => 1_000.0,
            _ => 1.0,
        };
        Some((num * mult) as u64)
    }
}
