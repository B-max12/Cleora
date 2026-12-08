use crate::compressor::LosslessCompressor;
use cleora_policy::ProtectedPathEngine;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
#[cfg(unix)]
use std::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DedupLinkResult {
    pub primary_path: String,
    pub duplicate_path: String,
    pub mode: String, // "cow_reflink" | "hardlink"
    pub bytes_saved: u64,
    pub verified_blake3: String,
    pub note: String,
}

pub struct LinkDeduplicator;

impl LinkDeduplicator {
    /// Frees duplicate storage while keeping BOTH file paths intact by replacing `duplicate`
    /// with a Copy-on-Write Reflink (Btrfs/XFS/APFS) or verified Hardlink (when allowed).
    /// Always verifies exact BLAKE3 equality before modifying anything.
    pub fn deduplicate_keep_both(
        primary: &Path,
        duplicate: &Path,
        allow_hardlink_fallback: bool,
    ) -> Result<DedupLinkResult, String> {
        if primary == duplicate {
            return Err("Primary and duplicate paths are identical.".into());
        }
        if ProtectedPathEngine::is_protected(primary) || ProtectedPathEngine::is_protected(duplicate)
        {
            return Err("Refusing to deduplicate a protected path.".into());
        }
        if !primary.is_file() || !duplicate.is_file() {
            return Err("Both paths must be regular files.".into());
        }

        let p_meta = fs::symlink_metadata(primary).map_err(|e| e.to_string())?;
        let d_meta = fs::symlink_metadata(duplicate).map_err(|e| e.to_string())?;
        if p_meta.file_type().is_symlink() || d_meta.file_type().is_symlink() {
            return Err("Cannot link-deduplicate symbolic links.".into());
        }
        if p_meta.len() != d_meta.len() {
            return Err("Files differ in size — cannot deduplicate.".into());
        }

        // Check if already the exact same inode on Unix
        #[cfg(unix)]
        {
            use std::os::unix::fs::MetadataExt;
            if p_meta.dev() == d_meta.dev() && p_meta.ino() == d_meta.ino() {
                return Err("These two paths already share the same underlying disk storage.".into());
            }
        }

        // Mandatory byte-for-byte BLAKE3 verification before touching disk
        let primary_hash = LosslessCompressor::hash_file_blake3(primary)?;
        let dup_hash = LosslessCompressor::hash_file_blake3(duplicate)?;
        if primary_hash != dup_hash {
            return Err("BLAKE3 hash mismatch — files are not identical.".into());
        }

        let bytes_saved = d_meta.len();
        let staging = duplicate.with_file_name(format!(
            ".{}.cleora-dedup",
            duplicate.file_name().unwrap_or_default().to_string_lossy()
        ));
        if staging.exists() {
            let _ = fs::remove_file(&staging);
        }

        // Step 1: Try CoW Reflink first on Unix (Btrfs/XFS/APFS)
        #[cfg(unix)]
        {
            let reflink_ok = Command::new("cp")
                .args([
                    "--reflink=always",
                    &primary.to_string_lossy(),
                    &staging.to_string_lossy(),
                ])
                .status()
                .map(|s| s.success())
                .unwrap_or(false);
            if reflink_ok && staging.exists() {
                fs::rename(&staging, duplicate).map_err(|e| {
                    let _ = fs::remove_file(&staging);
                    format!("Failed to finalize reflink swap: {e}")
                })?;
                return Ok(DedupLinkResult {
                    primary_path: primary.to_string_lossy().to_string(),
                    duplicate_path: duplicate.to_string_lossy().to_string(),
                    mode: "cow_reflink".into(),
                    bytes_saved,
                    verified_blake3: primary_hash,
                    note: "Replaced duplicate with a Copy-on-Write Reflink: both paths remain independent while sharing disk blocks.".into(),
                });
            }
            let _ = fs::remove_file(&staging);
        }

        // Step 2: Verified Hardlink fallback (same volume)
        if !allow_hardlink_fallback {
            return Err(
                "Filesystem does not support CoW reflinks. Enable hardlink fallback to deduplicate on ext4/NTFS."
                    .into(),
            );
        }

        fs::hard_link(primary, &staging).map_err(|e| {
            format!("Hardlink failed (both files must be on the same drive/filesystem): {e}")
        })?;

        if let Err(e) = fs::rename(&staging, duplicate) {
            let _ = fs::remove_file(&staging);
            return Err(format!("Failed to swap hardlink atomically: {e}"));
        }

        Ok(DedupLinkResult {
            primary_path: primary.to_string_lossy().to_string(),
            duplicate_path: duplicate.to_string_lossy().to_string(),
            mode: "hardlink".into(),
            bytes_saved,
            verified_blake3: primary_hash,
            note: "Both paths now point to a single verified copy on disk, reclaiming duplicate space immediately.".into(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_hardlink_dedup_keeps_both_paths_and_rejects_mismatch() {
        let tmp = tempfile::tempdir().unwrap();
        let p1 = tmp.path().join("orig.bin");
        let p2 = tmp.path().join("copy.bin");
        let p3 = tmp.path().join("diff.bin");

        fs::write(&p1, vec![42u8; 8192]).unwrap();
        fs::write(&p2, vec![42u8; 8192]).unwrap();
        fs::write(&p3, vec![99u8; 8192]).unwrap();

        // Must reject mismatched files
        assert!(LinkDeduplicator::deduplicate_keep_both(&p1, &p3, true).is_err());

        // Must succeed on identical files and preserve both paths
        let res = LinkDeduplicator::deduplicate_keep_both(&p1, &p2, true).unwrap();
        assert_eq!(res.bytes_saved, 8192);
        assert!(p1.exists() && p2.exists());
        assert_eq!(fs::read(&p2).unwrap(), vec![42u8; 8192]);
    }
}
