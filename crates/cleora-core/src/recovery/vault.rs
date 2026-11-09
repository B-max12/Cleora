use crate::duplicates::DuplicateDetector;
use crate::errors::CoreError;
use crate::recovery::RecoveryManager;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct VaultManifestEntry {
    pub id: String,
    pub original_path: PathBuf,
    pub vault_filename: String,
    pub size_bytes: u64,
    pub blake3_digest: String,
    pub quarantined_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct VaultManifest {
    pub entries: Vec<VaultManifestEntry>,
}

/// Isolated local recovery vault with cryptographic integrity manifests.
pub struct RecoveryVault {
    vault_dir: PathBuf,
}

impl RecoveryVault {
    pub fn new(vault_dir: PathBuf) -> Self {
        Self { vault_dir }
    }

    fn manifest_path(&self) -> PathBuf {
        self.vault_dir.join("vault_manifest.json")
    }

    fn read_manifest(&self) -> VaultManifest {
        let path = self.manifest_path();
        if path.exists()
            && let Ok(content) = fs::read_to_string(&path)
            && let Ok(manifest) = serde_json::from_str::<VaultManifest>(&content)
        {
            return manifest;
        }
        VaultManifest::default()
    }

    fn write_manifest(&self, manifest: &VaultManifest) -> Result<(), CoreError> {
        let content = serde_json::to_string_pretty(manifest)
            .map_err(|e| CoreError::Vault(format!("Failed to serialize manifest: {e}")))?;
        fs::write(self.manifest_path(), content)?;
        Ok(())
    }

    /// Moves a file into the local vault, recording its BLAKE3 hash and original metadata.
    pub fn quarantine_file(&self, source_path: &Path) -> Result<VaultManifestEntry, CoreError> {
        if !source_path.exists() {
            return Err(CoreError::NotFound(format!(
                "Source file does not exist: {}",
                source_path.display()
            )));
        }

        fs::create_dir_all(&self.vault_dir)?;

        let size_bytes = fs::metadata(source_path)?.len();
        let digest = DuplicateDetector::compute_blake3(source_path)
            .map_err(|e| CoreError::Vault(format!("Failed to compute BLAKE3 digest: {e}")))?;

        let id = uuid::Uuid::new_v4().to_string();
        let vault_filename = format!("{id}.vault");
        let dest_path = self.vault_dir.join(&vault_filename);

        // Attempt atomic rename, fallback to copy + delete
        if fs::rename(source_path, &dest_path).is_err() {
            fs::copy(source_path, &dest_path)?;
            fs::remove_file(source_path)?;
        }

        let entry = VaultManifestEntry {
            id: id.clone(),
            original_path: source_path.to_path_buf(),
            vault_filename,
            size_bytes,
            blake3_digest: digest,
            quarantined_at: chrono::Utc::now().to_rfc3339(),
        };

        let mut manifest = self.read_manifest();
        manifest.entries.push(entry.clone());
        self.write_manifest(&manifest)?;

        Ok(entry)
    }

    /// Lists all entries currently quarantined in the vault.
    pub fn list_entries(&self) -> Vec<VaultManifestEntry> {
        self.read_manifest().entries
    }

    /// Restores a quarantined file, verifying BLAKE3 cryptographic integrity and non-overwriting invariant.
    pub fn restore_entry(&self, id: &str, allow_alternative: bool) -> Result<PathBuf, CoreError> {
        let mut manifest = self.read_manifest();
        let pos = manifest
            .entries
            .iter()
            .position(|e| e.id == id)
            .ok_or_else(|| CoreError::NotFound(format!("Vault entry not found: {id}")))?;

        let entry = manifest.entries[pos].clone();
        let vault_file = self.vault_dir.join(&entry.vault_filename);

        if !vault_file.exists() {
            return Err(CoreError::NotFound(format!(
                "Quarantined vault file missing: {}",
                vault_file.display()
            )));
        }

        // Verify cryptographic BLAKE3 integrity
        let current_digest = DuplicateDetector::compute_blake3(&vault_file)
            .map_err(|e| CoreError::Vault(format!("Failed to verify vault file BLAKE3: {e}")))?;

        if current_digest != entry.blake3_digest {
            return Err(CoreError::Vault(format!(
                "Vault cryptographic digest mismatch for {id}: expected {}, found {current_digest}",
                entry.blake3_digest
            )));
        }

        // Restore using RecoveryManager (enforces SB-07 non-overwriting invariant)
        let restored_path = RecoveryManager::restore_file(&vault_file, &entry.original_path, allow_alternative)?;

        // Remove from manifest
        manifest.entries.remove(pos);
        self.write_manifest(&manifest)?;

        Ok(restored_path)
    }

    /// Permanently deletes an item from the vault upon explicit user request.
    pub fn purge_entry(&self, id: &str) -> Result<(), CoreError> {
        let mut manifest = self.read_manifest();
        if let Some(pos) = manifest.entries.iter().position(|e| e.id == id) {
            let entry = manifest.entries.remove(pos);
            let vault_file = self.vault_dir.join(&entry.vault_filename);
            if vault_file.exists() {
                let _ = fs::remove_file(vault_file);
            }
            self.write_manifest(&manifest)?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn test_vault_quarantine_and_verified_restore() {
        let temp = tempdir().unwrap();
        let work_dir = temp.path().join("work");
        let vault_dir = temp.path().join("vault");
        fs::create_dir_all(&work_dir).unwrap();

        let original_file = work_dir.join("important_secret.txt");
        let test_bytes = b"production grade vault content 999";
        fs::write(&original_file, test_bytes).unwrap();

        let vault = RecoveryVault::new(vault_dir);
        let entry = vault.quarantine_file(&original_file).unwrap();

        assert!(!original_file.exists(), "Original file must be moved");
        assert_eq!(vault.list_entries().len(), 1);
        assert_eq!(entry.size_bytes, test_bytes.len() as u64);

        // Restore file
        let restored_path = vault.restore_entry(&entry.id, false).unwrap();
        assert_eq!(restored_path, original_file);
        assert!(original_file.exists());
        assert_eq!(fs::read(&original_file).unwrap(), test_bytes);
        assert_eq!(vault.list_entries().len(), 0);
    }
}
