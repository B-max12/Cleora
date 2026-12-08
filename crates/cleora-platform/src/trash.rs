#[cfg(target_os = "linux")]
use crate::volumes::VolumeProvider;
use std::fs;
use std::path::{Path, PathBuf};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum TrashError {
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Trash directory not found or not writable")]
    TrashUnavailable,
    #[error("File not found: {0}")]
    NotFound(String),
}

pub struct TrashProvider;

impl TrashProvider {
    /// Moves a file or directory from `src` to `dst`, falling back to recursive copy+delete
    /// when `src` and `dst` reside on different mounted filesystems (`EXDEV`).
    pub fn move_path_safe(src: &Path, dst: &Path) -> Result<(), std::io::Error> {
        match fs::rename(src, dst) {
            Ok(()) => Ok(()),
            Err(_rename_err) => {
                let meta = fs::symlink_metadata(src)?;
                if meta.file_type().is_symlink() {
                    #[cfg(unix)]
                    {
                        let target = fs::read_link(src)?;
                        std::os::unix::fs::symlink(&target, dst)?;
                        fs::remove_file(src)?;
                        return Ok(());
                    }
                }
                if meta.is_dir() {
                    Self::copy_dir_recursive(src, dst)?;
                    fs::remove_dir_all(src)?;
                } else {
                    if let Some(parent) = dst.parent() {
                        fs::create_dir_all(parent)?;
                    }
                    fs::copy(src, dst)?;
                    fs::remove_file(src)?;
                }
                Ok(())
            }
        }
    }

    fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<(), std::io::Error> {
        fs::create_dir_all(dst)?;
        for entry_res in fs::read_dir(src)? {
            let entry = entry_res?;
            let ft = entry.file_type()?;
            let src_child = entry.path();
            let dst_child = dst.join(entry.file_name());
            if ft.is_symlink() {
                #[cfg(unix)]
                {
                    let target = fs::read_link(&src_child)?;
                    std::os::unix::fs::symlink(target, &dst_child)?;
                }
            } else if ft.is_dir() {
                Self::copy_dir_recursive(&src_child, &dst_child)?;
            } else if ft.is_file() {
                fs::copy(&src_child, &dst_child)?;
            }
        }
        Ok(())
    }

    /// Moves a file or directory to the OS Trash / Recycle Bin safely.
    pub fn move_to_trash(target_path: &Path) -> Result<PathBuf, TrashError> {
        if !target_path.exists() && fs::symlink_metadata(target_path).is_err() {
            return Err(TrashError::NotFound(
                target_path.to_string_lossy().into(),
            ));
        }

        #[cfg(target_os = "linux")]
        {
            Self::move_to_linux_trash(target_path)
        }
        #[cfg(not(target_os = "linux"))]
        {
            // Prefer native OS Recycle Bin (Windows IFileOperation) / Finder Trash (macOS).
            // Fall back to a collision-safe cleora_trash directory if native trash fails
            // (for example on ephemeral volumes without a Recycle Bin).
            if trash::delete(target_path).is_ok() {
                return Ok(PathBuf::from(format!(
                    "recycle_bin://{}",
                    target_path.to_string_lossy()
                )));
            }
            let file_name = target_path
                .file_name()
                .ok_or(TrashError::TrashUnavailable)?;
            let trash_dir = std::env::temp_dir().join("cleora_trash");
            fs::create_dir_all(&trash_dir)?;
            let mut dest = trash_dir.join(file_name);
            let mut counter = 1u32;
            while dest.exists() || fs::symlink_metadata(&dest).is_ok() {
                let stem = target_path.file_stem().unwrap_or_default().to_string_lossy();
                let ext = target_path
                    .extension()
                    .map(|e| format!(".{}", e.to_string_lossy()))
                    .unwrap_or_default();
                dest = trash_dir.join(format!("{stem}_{counter}{ext}"));
                counter += 1;
            }
            Self::move_path_safe(target_path, &dest)?;
            Ok(dest)
        }
    }

    /// Restores an item from native Windows Recycle Bin / macOS Trash when tracked with
    /// the `recycle_bin://` URI marker. Returns `Ok(true)` if handled natively.
    pub fn restore_native_recycle_bin(marker: &str) -> Result<bool, TrashError> {
        let Some(orig_str) = marker.strip_prefix("recycle_bin://") else {
            return Ok(false);
        };
        #[cfg(target_os = "windows")]
        {
            let target = PathBuf::from(orig_str);
            let items = trash::os_limited::list().map_err(|_| TrashError::TrashUnavailable)?;
            let matched: Vec<_> = items
                .into_iter()
                .filter(|item| item.original_path() == target)
                .collect();
            if matched.is_empty() {
                return Err(TrashError::NotFound(orig_str.to_string()));
            }
            trash::os_limited::restore_all(matched)
                .map_err(|e| TrashError::Io(std::io::Error::other(e.to_string())))?;
            Ok(true)
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = orig_str;
            Ok(false)
        }
    }

    #[cfg(target_os = "linux")]
    fn select_linux_trash_root(target_path: &Path) -> Result<PathBuf, TrashError> {
        let home = std::env::var("HOME").map_err(|_| TrashError::TrashUnavailable)?;
        let home_trash = PathBuf::from(&home).join(".local/share/Trash");

        // Check if target_path is on a non-root mount where a same-volume .Trash-$UID can be used
        let canonical = target_path
            .canonicalize()
            .unwrap_or_else(|_| target_path.to_path_buf());
        let path_str = canonical.to_string_lossy();
        let home_str = home.as_str();

        if let Some(vol) = VolumeProvider::list_volumes()
            .into_iter()
            .filter(|v| path_str.starts_with(&v.mount_point))
            .max_by_key(|v| v.mount_point.len())
            && !home_str.starts_with(&vol.mount_point)
            && vol.mount_point != "/"
        {
            #[cfg(unix)]
            let uid = unsafe { libc::getuid() };
            #[cfg(not(unix))]
            let uid = 1000;

            let mount_trash = PathBuf::from(&vol.mount_point).join(format!(".Trash-{uid}"));
            if fs::create_dir_all(mount_trash.join("files")).is_ok()
                && fs::create_dir_all(mount_trash.join("info")).is_ok()
            {
                return Ok(mount_trash);
            }
        }

        Ok(home_trash)
    }

    #[cfg(target_os = "linux")]
    fn move_to_linux_trash(target_path: &Path) -> Result<PathBuf, TrashError> {
        let trash_root = Self::select_linux_trash_root(target_path)?;
        let trash_files_dir = trash_root.join("files");
        let trash_info_dir = trash_root.join("info");

        fs::create_dir_all(&trash_files_dir)?;
        fs::create_dir_all(&trash_info_dir)?;

        let original_name = target_path
            .file_name()
            .ok_or(TrashError::TrashUnavailable)?;
        let mut dest_file = trash_files_dir.join(original_name);

        // Handle collision in trash
        let mut counter = 1;
        while dest_file.exists() || fs::symlink_metadata(&dest_file).is_ok() {
            let stem = target_path
                .file_stem()
                .unwrap_or_default()
                .to_string_lossy();
            let ext = target_path
                .extension()
                .map(|e| format!(".{}", e.to_string_lossy()))
                .unwrap_or_default();
            dest_file = trash_files_dir.join(format!("{stem}_{counter}{ext}"));
            counter += 1;
        }

        let info_file_name = format!(
            "{}.trashinfo",
            dest_file.file_name().unwrap().to_string_lossy()
        );
        let info_file_path = trash_info_dir.join(info_file_name);

        // 1. Write Freedesktop .trashinfo
        let now = chrono::Local::now().format("%Y-%m-%dT%H:%M:%S");
        let info_content = format!(
            "[Trash Info]\nPath={}\nDeletionDate={}\n",
            target_path
                .canonicalize()
                .unwrap_or_else(|_| target_path.to_path_buf())
                .to_string_lossy(),
            now
        );
        fs::write(&info_file_path, info_content)?;

        // 2. Move file or directory (with automatic cross-device fallback)
        if let Err(e) = Self::move_path_safe(target_path, &dest_file) {
            let _ = fs::remove_file(&info_file_path);
            return Err(TrashError::Io(e));
        }

        Ok(dest_file)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_move_path_safe_handles_files_and_dirs() {
        let tmp = tempfile::tempdir().unwrap();
        let src_dir = tmp.path().join("src_folder");
        let dst_dir = tmp.path().join("dst_folder");
        fs::create_dir_all(&src_dir).unwrap();
        fs::write(src_dir.join("hello.txt"), b"world").unwrap();

        TrashProvider::move_path_safe(&src_dir, &dst_dir).unwrap();
        assert!(!src_dir.exists());
        assert_eq!(fs::read(dst_dir.join("hello.txt")).unwrap(), b"world");
    }
}
