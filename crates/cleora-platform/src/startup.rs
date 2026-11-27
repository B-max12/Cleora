#[cfg_attr(not(target_os = "linux"), allow(unused_imports))]
use crate::runner::ToolRunner;
use serde::{Deserialize, Serialize};
#[cfg_attr(not(target_os = "linux"), allow(unused_imports))]
use std::fs;
#[cfg_attr(not(target_os = "linux"), allow(unused_imports))]
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StartupEntry {
    pub name: String,
    pub command: String,
    pub location: String,
    pub source: String,
    pub enabled: bool,
}

pub struct StartupMonitor;

impl StartupMonitor {
    /// Lists read-only startup entries using native OS autostart locations.
    pub fn list_startup_items() -> Vec<StartupEntry> {
        #[cfg(target_os = "linux")]
        {
            Self::list_linux_startup()
        }
        #[cfg(target_os = "windows")]
        {
            Self::list_windows_startup()
        }
        #[cfg(target_os = "macos")]
        {
            Self::list_macos_startup()
        }
        #[cfg(not(any(target_os = "linux", target_os = "windows", target_os = "macos")))]
        {
            vec![]
        }
    }

    #[cfg(target_os = "linux")]
    fn list_linux_startup() -> Vec<StartupEntry> {
        let home = ToolRunner::home_dir();
        let mut out = Vec::new();
        let dirs = [
            (home.join(".config/autostart"), "User Autostart"),
            (PathBuf::from("/etc/xdg/autostart"), "System XDG Autostart"),
        ];

        for (dir, source) in dirs {
            if let Ok(entries) = fs::read_dir(&dir) {
                for entry in entries.flatten() {
                    let p = entry.path();
                    if p.extension().is_some_and(|e| e == "desktop")
                        && let Ok(content) = fs::read_to_string(&p)
                    {
                        let mut name = p
                            .file_stem()
                            .map(|s| s.to_string_lossy().to_string())
                            .unwrap_or_default();
                        let mut exec = String::new();
                        let mut enabled = true;
                        for line in content.lines() {
                            let l = line.trim();
                            if let Some(v) = l.strip_prefix("Name=") {
                                name = v.trim().to_string();
                            } else if let Some(v) = l.strip_prefix("Exec=") {
                                exec = v.trim().to_string();
                            } else if l == "Hidden=true" || l == "X-GNOME-Autostart-enabled=false" {
                                enabled = false;
                            }
                        }
                        if !name.is_empty() {
                            out.push(StartupEntry {
                                name,
                                command: exec,
                                location: p.to_string_lossy().to_string(),
                                source: source.to_string(),
                                enabled,
                            });
                        }
                    }
                }
            }
        }
        out.sort_by_key(|a| a.name.to_lowercase());
        out
    }

    #[cfg(target_os = "windows")]
    fn list_windows_startup() -> Vec<StartupEntry> {
        use std::process::Command;
        let mut out = Vec::new();
        let ps = r#"
Get-CimInstance Win32_StartupCommand | Select-Object Name, Command, Location | ConvertTo-Json -Compress
"#;
        if let Ok(output) = Command::new("powershell")
            .args(["-NoProfile", "-Command", ps])
            .output()
            && output.status.success()
        {
            let text = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if !text.is_empty() {
                let parsed: Result<Vec<serde_json::Value>, _> = if text.starts_with('[') {
                    serde_json::from_str(&text)
                } else {
                    serde_json::from_str::<serde_json::Value>(&text).map(|v| vec![v])
                };
                if let Ok(items) = parsed {
                    for item in items {
                        let name = item["Name"].as_str().unwrap_or("").trim().to_string();
                        let command = item["Command"].as_str().unwrap_or("").trim().to_string();
                        let location = item["Location"].as_str().unwrap_or("").trim().to_string();
                        if !name.is_empty() {
                            out.push(StartupEntry {
                                name,
                                command,
                                location,
                                source: "Windows Startup".to_string(),
                                enabled: true,
                            });
                        }
                    }
                }
            }
        }
        out
    }

    #[cfg(target_os = "macos")]
    fn list_macos_startup() -> Vec<StartupEntry> {
        let home = ToolRunner::home_dir();
        let mut out = Vec::new();
        let agents = home.join("Library/LaunchAgents");
        if let Ok(entries) = fs::read_dir(&agents) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.extension().is_some_and(|e| e == "plist") {
                    let name = p
                        .file_stem()
                        .map(|s| s.to_string_lossy().to_string())
                        .unwrap_or_default();
                    out.push(StartupEntry {
                        name,
                        command: p.to_string_lossy().to_string(),
                        location: p.to_string_lossy().to_string(),
                        source: "macOS LaunchAgent".to_string(),
                        enabled: true,
                    });
                }
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_list_startup_items_runs_without_panicking() {
        let items = StartupMonitor::list_startup_items();
        for item in items {
            assert!(!item.name.is_empty());
        }
    }
}

