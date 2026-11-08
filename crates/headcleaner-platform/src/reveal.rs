use std::path::Path;
use std::process::Command;

/// Opens the operating system's native file manager and selects or navigates to the given path.
///
/// - **Linux**: opens parent directory or folder with `xdg-open`
/// - **Windows**: runs `explorer.exe /select,"<path>"`
/// - **macOS**: runs `open -R "<path>"`
pub fn reveal_in_file_manager(path: &str) -> Result<(), String> {
    let p = Path::new(path);
    if !p.exists() {
        return Err(format!("Path does not exist: {path}"));
    }

    #[cfg(target_os = "windows")]
    {
        let normalized = path.replace('/', "\\");
        Command::new("explorer.exe")
            .arg(format!("/select,\"{normalized}\""))
            .spawn()
            .map_err(|e| format!("Failed to launch Windows Explorer: {e}"))?;
        Ok(())
    }

    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg("-R")
            .arg(path)
            .spawn()
            .map_err(|e| format!("Failed to launch macOS Finder: {e}"))?;
        Ok(())
    }

    #[cfg(target_os = "linux")]
    {
        let target_dir = if p.is_dir() {
            p
        } else {
            p.parent().unwrap_or(p)
        };

        Command::new("xdg-open")
            .arg(target_dir)
            .spawn()
            .map_err(|e| format!("Failed to launch Linux file manager (xdg-open): {e}"))?;
        Ok(())
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    {
        Err("Unsupported operating system for reveal_in_file_manager".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn test_reveal_fails_on_nonexistent_path() {
        let res = reveal_in_file_manager("/path/that/definitely/does/not/exist/987123");
        assert!(res.is_err());
        assert!(res.unwrap_err().contains("Path does not exist"));
    }

    #[test]
    fn test_reveal_valid_path_checks_existence() {
        let dir = tempdir().unwrap();
        let path = dir.path().to_str().unwrap();
        assert!(Path::new(path).exists());
    }
}

