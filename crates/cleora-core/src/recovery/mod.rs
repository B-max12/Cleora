pub mod vault;

use crate::errors::CoreError;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

pub use vault::{RecoveryVault, VaultManifestEntry};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecoveryItem {
    pub id: String,
    pub original_path: PathBuf,
    pub trash_path: PathBuf,
    pub size_bytes: u64,
    pub removed_at: String,
}

pub struct RecoveryManager;

impl RecoveryManager {
    /// Restores a file from trash/vault to its original path or an alternative location.
    /// INVARIANT (SB-07): Never silently overwrite an existing file.
    pub fn restore_file(
        source_path: &Path,
        target_path: &Path,
        allow_alternative: bool,
    ) -> Result<PathBuf, CoreError> {
        let source_str = source_path.to_string_lossy();
        if source_str.starts_with("recycle_bin://") {
            let restored = cleora_platform::TrashProvider::restore_native_recycle_bin(&source_str)
                .map_err(|e| CoreError::NotFound(e.to_string()))?;
            if restored {
                return Ok(target_path.to_path_buf());
            }
            return Err(CoreError::NotFound(format!(
                "Native Recycle Bin item could not be restored: {}",
                target_path.display()
            )));
        }

        if !source_path.exists() {
            return Err(CoreError::NotFound(format!(
                "Recovery source does not exist: {}",
                source_path.display()
            )));
        }

        let mut final_target = target_path.to_path_buf();

        if final_target.exists() {
            if !allow_alternative {
                return Err(CoreError::RestoreConflict(format!(
                    "Target file already exists at original path: {}",
                    target_path.display()
                )));
            }

            // Create collision-safe restored filename
            let parent = target_path.parent().unwrap_or_else(|| Path::new("."));
            let stem = target_path
                .file_stem()
                .unwrap_or_default()
                .to_string_lossy();
            let ext = target_path
                .extension()
                .map(|e| format!(".{}", e.to_string_lossy()))
                .unwrap_or_default();

            let mut counter = 1;
            loop {
                let candidate = parent.join(format!("{stem}_restored_{counter}{ext}"));
                if !candidate.exists() {
                    final_target = candidate;
                    break;
                }
                counter += 1;
            }
        }

        if let Some(parent) = final_target.parent() {
            fs::create_dir_all(parent)?;
        }

        cleora_platform::TrashProvider::move_path_safe(source_path, &final_target)?;

        Ok(final_target)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_restore_refuses_to_overwrite_existing_file() {
        let temp_dir = std::env::temp_dir().join("cleora_test_restore");
        let _ = fs::remove_dir_all(&temp_dir);
        fs::create_dir_all(&temp_dir).unwrap();

        let source = temp_dir.join("source.txt");
        let target = temp_dir.join("target.txt");

        fs::write(&source, b"restored content").unwrap();
        fs::write(&target, b"existing occupied file").unwrap();

        // Attempt restore without allow_alternative
        let res = RecoveryManager::restore_file(&source, &target, false);
        assert!(res.is_err(), "Must reject overwrite");

        // Attempt restore with allow_alternative
        let restored_path = RecoveryManager::restore_file(&source, &target, true).unwrap();
        assert_ne!(restored_path, target);
        assert!(restored_path.exists());
        assert_eq!(fs::read(&target).unwrap(), b"existing occupied file");

        let _ = fs::remove_dir_all(&temp_dir);
    }
}

