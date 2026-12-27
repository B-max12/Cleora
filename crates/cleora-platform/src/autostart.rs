#[cfg(any(target_os = "linux", target_os = "macos"))]
use std::path::PathBuf;

/// Cross-platform "Start at Login" autostart manager.
/// - Linux: `~/.config/autostart/cleora.desktop`
/// - Windows: `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` (`Cleora`)
/// - macOS: `~/Library/LaunchAgents/com.aurlabs.cleora.plist`
pub struct AutostartManager;

impl AutostartManager {
    #[cfg(target_os = "linux")]
    fn desktop_entry_path() -> Result<PathBuf, String> {
        let home = std::env::var("HOME").map_err(|_| "HOME not set".to_string())?;
        Ok(PathBuf::from(home).join(".config/autostart/cleora.desktop"))
    }

    #[cfg(target_os = "macos")]
    fn plist_path() -> Result<PathBuf, String> {
        let home = std::env::var("HOME").map_err(|_| "HOME not set".to_string())?;
        Ok(PathBuf::from(home).join("Library/LaunchAgents/com.aurlabs.cleora.plist"))
    }

    fn current_exe_string() -> String {
        std::env::current_exe()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_else(|_| "cleora".to_string())
    }

    pub fn is_enabled() -> bool {
        #[cfg(target_os = "linux")]
        {
            Self::desktop_entry_path()
                .map(|p| p.is_file())
                .unwrap_or(false)
        }
        #[cfg(target_os = "macos")]
        {
            Self::plist_path().map(|p| p.is_file()).unwrap_or(false)
        }
        #[cfg(target_os = "windows")]
        {
            std::process::Command::new("reg")
                .args([
                    "query",
                    r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                    "/v",
                    "Cleora",
                ])
                .output()
                .map(|o| o.status.success())
                .unwrap_or(false)
        }
        #[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
        {
            false
        }
    }

    pub fn set_enabled(enabled: bool) -> Result<bool, String> {
        let exe = Self::current_exe_string();

        #[cfg(target_os = "linux")]
        {
            let path = Self::desktop_entry_path()?;
            if enabled {
                if let Some(parent) = path.parent() {
                    std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
                }
                let content = format!(
                    "[Desktop Entry]\nType=Application\nName=Cleora\nComment=Offline Storage Advisor & Safe Cleanup Engine\nExec=\"{exe}\" --minimized\nIcon=cleora\nTerminal=false\nX-GNOME-Autostart-enabled=true\n"
                );
                std::fs::write(&path, content).map_err(|e| e.to_string())?;
            } else if path.exists() {
                std::fs::remove_file(&path).map_err(|e| e.to_string())?;
            }
            Ok(Self::is_enabled())
        }

        #[cfg(target_os = "macos")]
        {
            let path = Self::plist_path()?;
            if enabled {
                if let Some(parent) = path.parent() {
                    std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
                }
                let content = format!(
                    r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.aurlabs.cleora</string>
  <key>ProgramArguments</key>
  <array>
    <string>{exe}</string>
    <string>--minimized</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
</dict>
</plist>
"#
                );
                std::fs::write(&path, content).map_err(|e| e.to_string())?;
            } else if path.exists() {
                std::fs::remove_file(&path).map_err(|e| e.to_string())?;
            }
            Ok(Self::is_enabled())
        }

        #[cfg(target_os = "windows")]
        {
            let key = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
            if enabled {
                let val = format!("\"{exe}\" --minimized");
                let status = std::process::Command::new("reg")
                    .args(["add", key, "/v", "Cleora", "/t", "REG_SZ", "/d", &val, "/f"])
                    .status()
                    .map_err(|e| e.to_string())?;
                if !status.success() {
                    return Err("Failed to register Windows Run key".into());
                }
            } else {
                let _ = std::process::Command::new("reg")
                    .args(["delete", key, "/v", "Cleora", "/f"])
                    .status();
            }
            Ok(Self::is_enabled())
        }

        #[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
        {
            let _ = (enabled, exe);
            Ok(false)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_autostart_query_does_not_panic() {
        let _ = AutostartManager::is_enabled();
    }
}
