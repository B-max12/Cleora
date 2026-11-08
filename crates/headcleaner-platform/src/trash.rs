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
    /// Moves a file to the OS Trash / Recycle Bin safely.
    pub fn move_to_trash(target_path: &Path) -> Result<PathBuf, TrashError> {
        if !target_path.exists() {
            return Err(TrashError::NotFound(target_path.to_string_lossy().into()));
        }

        #[cfg(target_os = "linux")]
        {
            Self::move_to_linux_trash(target_path)
        }
        #[cfg(not(target_os = "linux"))]
        {
            // Generic safe fallback for non-linux in early phases
            let file_name = target_path.file_name().ok_or(TrashError::TrashUnavailable)?;
            let trash_dir = std::env::temp_dir().join("headcleaner_trash");
            fs::create_dir_all(&trash_dir)?;
            let dest = trash_dir.join(file_name);
            fs::rename(target_path, &dest)?;
            Ok(dest)
        }
    }

    #[cfg(target_os = "linux")]
    fn move_to_linux_trash(target_path: &Path) -> Result<PathBuf, TrashError> {
        let home = std::env::var("HOME").map_err(|_| TrashError::TrashUnavailable)?;
        let trash_files_dir = PathBuf::from(home).join(".local/share/Trash/files");
        let trash_info_dir = PathBuf::from(&trash_files_dir).parent().unwrap().join("info");

        fs::create_dir_all(&trash_files_dir)?;
        fs::create_dir_all(&trash_info_dir)?;

        let original_name = target_path.file_name().ok_or(TrashError::TrashUnavailable)?;
        let mut dest_file = trash_files_dir.join(original_name);

        // Handle collision in trash
        let mut counter = 1;
        while dest_file.exists() {
            let stem = target_path.file_stem().unwrap_or_default().to_string_lossy();
            let ext = target_path.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
            dest_file = trash_files_dir.join(format!("{stem}_{counter}{ext}"));
            counter += 1;
        }

        let info_file_name = format!("{}.trashinfo", dest_file.file_name().unwrap().to_string_lossy());
        let info_file_path = trash_info_dir.join(info_file_name);

        // 1. Write Freedesktop .trashinfo
        let now = chrono::Local::now().format("%Y-%m-%dT%H:%M:%S");
        let info_content = format!(
            "[Trash Info]\nPath={}\nDeletionDate={}\n",
            target_path.canonicalize().unwrap_or_else(|_| target_path.to_path_buf()).to_string_lossy(),
            now
        );
        fs::write(&info_file_path, info_content)?;

        // 2. Move file
        if let Err(e) = fs::rename(target_path, &dest_file) {
            // Clean up info file on move failure
            let _ = fs::remove_file(&info_file_path);
            return Err(TrashError::Io(e));
        }

        Ok(dest_file)
    }
}

