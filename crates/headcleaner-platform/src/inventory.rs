use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstalledSoftware {
    pub id: String,
    pub display_name: String,
    pub publisher: Option<String>,
    pub version: Option<String>,
    pub source: String,
    pub uninstall_supported: bool,
    pub estimated_size_bytes: Option<u64>,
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

        // Query desktop entries in standard XDG application dirs
        let app_dirs = [
            "/usr/share/applications",
            "/usr/local/share/applications",
        ];

        for dir in app_dirs {
            let path = std::path::Path::new(dir);
            if let Ok(entries) = std::fs::read_dir(path) {
                for entry in entries.flatten() {
                    let p = entry.path();
                    if p.extension().map_or(false, |ext| ext == "desktop") {
                        if let Ok(content) = std::fs::read_to_string(&p) {
                            let mut name = None;
                            let mut no_display = false;

                            for line in content.lines() {
                                if line.starts_with("Name=") && name.is_none() {
                                    name = Some(line[5..].to_string());
                                }
                                if line.trim() == "NoDisplay=true" {
                                    no_display = true;
                                }
                            }

                            if !no_display {
                                if let Some(app_name) = name {
                                    apps.push(InstalledSoftware {
                                        id: p.file_name().unwrap().to_string_lossy().to_string(),
                                        display_name: app_name,
                                        publisher: None,
                                        version: None,
                                        source: "desktop_entry".into(),
                                        uninstall_supported: true,
                                        estimated_size_bytes: None,
                                    });
                                }
                            }
                        }
                    }
                }
            }
        }

        apps.sort_by(|a, b| a.display_name.cmp(&b.display_name));
        apps.dedup_by(|a, b| a.display_name == b.display_name);
        apps
    }
}

