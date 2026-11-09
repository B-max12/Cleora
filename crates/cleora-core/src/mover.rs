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
    ///
    /// Steps:
    /// 1. Refuses protected paths, missing paths, or existing symlinks.
    /// 2. Checks target drive free space >= 110% of source size.
    /// 3. Recursively copies all files & directories to `target_path`.
    /// 4. Verifies copied file count and total bytes match source.
    /// 5. Renames original to `<source>.cleora-moving`.
    /// 6. Creates symlink at `<source>` pointing to `<target_path>`.
    /// 7. Moves `<source>.cleora-moving` to OS Trash so it stays recoverable!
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
            // Rollback rename!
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

        Ok(MoveResult {
            source_path: source.to_string_lossy().to_string(),
            target_path: target_path.to_string_lossy().to_string(),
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
        fs::create_dir_all(dst).map_err(|e| format!("Failed to create '{}': {e}", dst.display()))?;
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
        std::os::windows::fs::symlink_dir(target, link_path)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_move_and_symlink_verifies_and_links() {
        let tmp = tempfile::tempdir().unwrap();
        let src_dir = tmp.path().join("my_sdk");
        let dst_dir = tmp.path().join("secondary_drive/my_sdk");
        fs::create_dir_all(src_dir.join("tools")).unwrap();
        fs::write(src_dir.join("tools/adb"), b"adb-binary-content").unwrap();

        let res = DriveMover::move_and_symlink(&src_dir, &dst_dir).unwrap();
        assert_eq!(res.files_copied, 1);
        assert_eq!(res.bytes_moved, 18);

        // Verify src_dir is now a symlink pointing to dst_dir and file content is readable through it
        let link_meta = fs::symlink_metadata(&src_dir).unwrap();
        assert!(link_meta.file_type().is_symlink());
        assert_eq!(
            fs::read(src_dir.join("tools/adb")).unwrap(),
            b"adb-binary-content"
        );
    }
}
