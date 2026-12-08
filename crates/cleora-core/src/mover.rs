use cleora_platform::{TrashProvider, VolumeProvider};
use cleora_policy::ProtectedPathEngine;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MoveResult {
    pub source_path: String,
    pub target_path: String,
    pub bytes_moved: u64,
    pub files_copied: usize,
    pub backup_trashed: bool,
}

pub struct DriveMover;

impl DriveMover {
    /// Safely moves a directory to another drive/location and replaces the original with a symlink.
    pub fn move_and_symlink(source: &Path, target_path: &Path) -> Result<MoveResult, String> {
        if ProtectedPathEngine::is_protected(source) {
            return Err(format!(
                "Cannot move protected path: {}",
                source.display()
            ));
        }

        let meta = fs::symlink_metadata(source)
            .map_err(|e| format!("Cannot read source '{}': {e}", source.display()))?;
        if meta.file_type().is_symlink() {
            return Err(format!(
                "Source '{}' is already a symbolic link",
                source.display()
            ));
        }
        if !meta.is_dir() {
            return Err(format!(
                "Source '{}' is not a directory",
                source.display()
            ));
        }
        if target_path.exists() {
            return Err(format!(
                "Destination '{}' already exists",
                target_path.display()
            ));
        }

        let (src_files, src_bytes) = Self::count_files_and_bytes(source)?;

        // Check destination free space if volume info matches
        if let Some(vol) = Self::find_enclosing_volume(target_path) {
            let required = ((src_bytes as f64) * 1.10) as u64;
            if vol.available_bytes < required {
                return Err(format!(
                    "Insufficient space on {}: need {} bytes (110%), available {}",
                    vol.mount_point, required, vol.available_bytes
                ));
            }
        }

        // Copy tree
        Self::copy_dir_recursive(source, target_path)?;

        // Verify destination matches source
        let (dst_files, dst_bytes) = Self::count_files_and_bytes(target_path)?;
        if dst_files != src_files || dst_bytes != src_bytes {
            let _ = fs::remove_dir_all(target_path);
            return Err(format!(
                "Verification failed after copy (source: {src_files} files/{src_bytes} B, target: {dst_files} files/{dst_bytes} B). Original untouched."
            ));
        }

        // Rename original to temporary backup in the same parent dir
        let backup_path = source.with_file_name(format!(
            "{}.cleora-moving",
            source
                .file_name()
                .unwrap_or_default()
                .to_string_lossy()
        ));
        if backup_path.exists() {
            let _ = fs::remove_dir_all(&backup_path);
        }

        fs::rename(source, &backup_path).map_err(|e| {
            let _ = fs::remove_dir_all(target_path);
            format!("Failed to stage original folder: {e}")
        })?;

        // Create symlink at original path pointing to target_path
        if let Err(e) = Self::create_dir_symlink(target_path, source) {
            let _ = fs::rename(&backup_path, source);
            let _ = fs::remove_dir_all(target_path);
            return Err(format!("Failed to create symlink (rolled back safely): {e}"));
        }

        // Move the backup to Trash (or remove if Trash fails on same mount)
        let backup_trashed = if TrashProvider::move_to_trash(&backup_path).is_ok() {
            true
        } else {
            let _ = fs::remove_dir_all(&backup_path);
            false
        };

        Self::sync_xdg_known_folder(source, target_path);
        Self::sync_windows_known_folder(source, target_path);

        Ok(MoveResult {
            source_path: source.to_string_lossy().to_string(),
            target_path: target_path.to_string_lossy().to_string(),
            bytes_moved: dst_bytes,
            files_copied: dst_files,
            backup_trashed,
        })
    }

    /// Reverses a previous symlink offload: copies the directory from the symlink target
    /// back to the original location, verifies every file & byte, removes the symlink,
    /// puts the real folder back in place, and moves the secondary drive copy to Trash.
    pub fn undo_move_and_symlink(symlink_path: &Path) -> Result<MoveResult, String> {
        let meta = fs::symlink_metadata(symlink_path).map_err(|e| {
            format!(
                "Cannot read symlink '{}': {e}",
                symlink_path.display()
            )
        })?;
        if !meta.file_type().is_symlink() {
            return Err(format!(
                "'{}' is not a symbolic link",
                symlink_path.display()
            ));
        }

        let target_dir = fs::read_link(symlink_path)
            .map_err(|e| format!("Failed to read symlink target: {e}"))?;
        if !target_dir.exists() || !target_dir.is_dir() {
            return Err(format!(
                "Symlink target '{}' does not exist or is not a directory",
                target_dir.display()
            ));
        }

        let (src_files, src_bytes) = Self::count_files_and_bytes(&target_dir)?;

        if let Some(parent) = symlink_path.parent()
            && let Some(vol) = Self::find_enclosing_volume(parent)
        {
            let required = ((src_bytes as f64) * 1.10) as u64;
            if vol.available_bytes < required {
                return Err(format!(
                    "Insufficient space on {} to restore folder: need {} bytes, available {}",
                    vol.mount_point, required, vol.available_bytes
                ));
            }
        }

        let staging_dir = symlink_path.with_file_name(format!(
            "{}.cleora-restoring",
            symlink_path
                .file_name()
                .unwrap_or_default()
                .to_string_lossy()
        ));
        if staging_dir.exists() {
            let _ = fs::remove_dir_all(&staging_dir);
        }

        Self::copy_dir_recursive(&target_dir, &staging_dir)?;

        let (dst_files, dst_bytes) = Self::count_files_and_bytes(&staging_dir)?;
        if dst_files != src_files || dst_bytes != src_bytes {
            let _ = fs::remove_dir_all(&staging_dir);
            return Err(format!(
                "Verification failed while restoring symlink (target: {src_files} files/{src_bytes} B, staged: {dst_files} files/{dst_bytes} B)."
            ));
        }

        // Remove symlink and rename staging_dir into symlink_path
        Self::remove_dir_symlink(symlink_path)
            .map_err(|e| format!("Failed to remove symlink '{}': {e}", symlink_path.display()))?;

        if let Err(e) = fs::rename(&staging_dir, symlink_path) {
            let _ = Self::create_dir_symlink(&target_dir, symlink_path);
            let _ = fs::remove_dir_all(&staging_dir);
            return Err(format!("Failed to finalize restored directory: {e}"));
        }

        let backup_trashed = if TrashProvider::move_to_trash(&target_dir).is_ok() {
            true
        } else {
            let _ = fs::remove_dir_all(&target_dir);
            false
        };

        // Re-sync Linux XDG / Windows Known Folder pointers back to the restored location
        Self::sync_xdg_known_folder(symlink_path, symlink_path);
        Self::sync_windows_known_folder(symlink_path, symlink_path);

        Ok(MoveResult {
            source_path: target_dir.to_string_lossy().to_string(),
            target_path: symlink_path.to_string_lossy().to_string(),
            bytes_moved: dst_bytes,
            files_copied: dst_files,
            backup_trashed,
        })
    }

    fn count_files_and_bytes(dir: &Path) -> Result<(usize, u64), String> {
        let mut files = 0usize;
        let mut bytes = 0u64;
        for entry_res in WalkDir::new(dir).follow_links(false) {
            let entry = entry_res.map_err(|e| format!("Walk error: {e}"))?;
            if entry.file_type().is_file() {
                let m = entry
                    .metadata()
                    .map_err(|e| format!("Metadata error: {e}"))?;
                files += 1;
                bytes += m.len();
            }
        }
        Ok((files, bytes))
    }

    fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<(), String> {
        fs::create_dir_all(dst)
            .map_err(|e| format!("Failed to create '{}': {e}", dst.display()))?;
        for entry_res in fs::read_dir(src).map_err(|e| e.to_string())? {
            let entry = entry_res.map_err(|e| e.to_string())?;
            let ft = entry.file_type().map_err(|e| e.to_string())?;
            let src_child = entry.path();
            let dst_child = dst.join(entry.file_name());

            if ft.is_dir() && !ft.is_symlink() {
                Self::copy_dir_recursive(&src_child, &dst_child)?;
            } else if ft.is_file() {
                fs::copy(&src_child, &dst_child)
                    .map_err(|e| format!("Failed to copy '{}': {e}", src_child.display()))?;
            }
        }
        Ok(())
    }

    fn find_enclosing_volume(path: &Path) -> Option<cleora_platform::VolumeInfo> {
        let path_str = path.to_string_lossy();
        VolumeProvider::list_volumes()
            .into_iter()
            .filter(|v| path_str.starts_with(&v.mount_point))
            .max_by_key(|v| v.mount_point.len())
    }

    #[cfg(unix)]
    fn create_dir_symlink(target: &Path, link_path: &Path) -> std::io::Result<()> {
        std::os::unix::fs::symlink(target, link_path)
    }

    #[cfg(windows)]
    fn create_dir_symlink(target: &Path, link_path: &Path) -> std::io::Result<()> {
        // First try NTFS directory symlink; if Developer Mode / SeCreateSymbolicLinkPrivilege
        // is unavailable, automatically fall back to a permissionless NTFS directory junction!
        match std::os::windows::fs::symlink_dir(target, link_path) {
            Ok(()) => Ok(()),
            Err(symlink_err) => {
                let status = std::process::Command::new("cmd")
                    .args([
                        "/C",
                        "mklink",
                        "/J",
                        &link_path.to_string_lossy(),
                        &target.to_string_lossy(),
                    ])
                    .status();
                if status.map(|s| s.success()).unwrap_or(false) {
                    Ok(())
                } else {
                    Err(symlink_err)
                }
            }
        }
    }

    #[cfg(unix)]
    fn remove_dir_symlink(link_path: &Path) -> std::io::Result<()> {
        fs::remove_file(link_path)
    }

    #[cfg(windows)]
    fn remove_dir_symlink(link_path: &Path) -> std::io::Result<()> {
        fs::remove_dir(link_path)
    }

    pub fn xdg_key_for_folder_name(name: &str) -> Option<&'static str> {
        match name {
            "Desktop" => Some("DESKTOP"),
            "Documents" => Some("DOCUMENTS"),
            "Downloads" => Some("DOWNLOAD"),
            "Music" => Some("MUSIC"),
            "Pictures" => Some("PICTURES"),
            "Videos" => Some("VIDEOS"),
            _ => None,
        }
    }

    fn sync_xdg_known_folder(source: &Path, target: &Path) {
        #[cfg(target_os = "linux")]
        {
            if let Some(name) = source.file_name().and_then(|n| n.to_str())
                && let Some(key) = Self::xdg_key_for_folder_name(name)
                && cleora_platform::ToolRunner::has_command("xdg-user-dirs-update")
            {
                let _ = std::process::Command::new("xdg-user-dirs-update")
                    .args(["--set", key, &target.to_string_lossy()])
                    .status();
            }
        }
        #[cfg(not(target_os = "linux"))]
        {
            let _ = (source, target);
        }
    }

    pub fn windows_known_folder_guid(name: &str) -> Option<&'static str> {
        match name {
            "Desktop" => Some("B4BFCC3A-DB2C-424C-B029-7FE99A87C641"),
            "Documents" => Some("FDD39AD0-238F-46AF-ADB4-6C85480369C7"),
            "Downloads" => Some("374DE290-123F-4565-9164-39C4925E467B"),
            "Music" => Some("4BD8D571-6D19-48D3-BE97-422220080E43"),
            "Pictures" => Some("33E28130-4E1E-4676-835A-98395C3BC3BB"),
            "Videos" => Some("18989B1D-99B5-455B-841C-AB7C74E4DDFC"),
            _ => None,
        }
    }

    fn sync_windows_known_folder(source: &Path, target: &Path) {
        #[cfg(target_os = "windows")]
        {
            if let Some(name) = source.file_name().and_then(|n| n.to_str())
                && let Some(guid) = Self::windows_known_folder_guid(name)
            {
                let target_str = target.to_string_lossy().replace('\'', "''");
                let ps = format!(
                    r#"
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class KnownFolderApi {{
  [DllImport("shell32.dll")]
  public static extern int SHSetKnownFolderPath(ref Guid rfid, uint dwFlags, IntPtr hToken, [MarshalAs(UnmanagedType.LPWStr)] string pszPath);
}}
"@
$g = [Guid]::Parse('{guid}')
[void][KnownFolderApi]::SHSetKnownFolderPath([ref]$g, 0, [IntPtr]::Zero, '{target_str}')
"#
                );
                let _ = std::process::Command::new("powershell")
                    .args(["-NoProfile", "-Command", &ps])
                    .status();
            }
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = (source, target);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_move_and_symlink_and_undo_roundtrip() {
        let tmp = tempfile::tempdir().unwrap();
        let src_dir = tmp.path().join("my_sdk");
        let dst_dir = tmp.path().join("secondary_drive/my_sdk");
        fs::create_dir_all(src_dir.join("tools")).unwrap();
        fs::write(src_dir.join("tools/adb"), b"adb-binary-content").unwrap();

        let res = DriveMover::move_and_symlink(&src_dir, &dst_dir).unwrap();
        assert_eq!(res.files_copied, 1);
        assert_eq!(res.bytes_moved, 18);

        // Verify src_dir is now a symlink pointing to dst_dir
        let link_meta = fs::symlink_metadata(&src_dir).unwrap();
        assert!(link_meta.file_type().is_symlink());
        assert_eq!(
            fs::read(src_dir.join("tools/adb")).unwrap(),
            b"adb-binary-content"
        );

        // Now undo the move & symlink!
        let undo_res = DriveMover::undo_move_and_symlink(&src_dir).unwrap();
        assert_eq!(undo_res.files_copied, 1);
        assert_eq!(undo_res.bytes_moved, 18);

        // Verify src_dir is a real directory again and dst_dir was cleaned up
        let restored_meta = fs::symlink_metadata(&src_dir).unwrap();
        assert!(!restored_meta.file_type().is_symlink());
        assert!(restored_meta.is_dir());
        assert_eq!(
            fs::read(src_dir.join("tools/adb")).unwrap(),
            b"adb-binary-content"
        );
    }

    #[test]
    fn test_xdg_key_for_folder_name() {
        assert_eq!(DriveMover::xdg_key_for_folder_name("Videos"), Some("VIDEOS"));
        assert_eq!(DriveMover::xdg_key_for_folder_name("Downloads"), Some("DOWNLOAD"));
        assert_eq!(DriveMover::xdg_key_for_folder_name("RandomDir"), None);
    }
}
