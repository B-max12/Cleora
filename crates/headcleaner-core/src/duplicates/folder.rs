use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use crate::duplicates::DuplicateDetector;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct FolderDuplicateGroup {
    pub merkle_hash: String,
    pub total_bytes: u64,
    pub file_count: usize,
    pub folder_paths: Vec<PathBuf>,
    pub primary_folder_to_keep: PathBuf,
}

pub struct FolderDuplicateDetector;

impl FolderDuplicateDetector {
    /// Discovers identical folder hierarchies across candidate directories using Merkle tree hashing.
    ///
    /// For every candidate folder:
    /// - Collects relative file paths and computes/hashes their BLAKE3 digests.
    /// - Sorts relative entries deterministically.
    /// - Computes composite Merkle digest.
    /// - Designates the authoritative primary copy (safest/shortest path).
    pub fn find_folder_duplicates(root_dirs: &[PathBuf]) -> Vec<FolderDuplicateGroup> {
        let mut merkle_groups: HashMap<String, (u64, usize, Vec<PathBuf>)> = HashMap::new();

        for dir in root_dirs {
            if !dir.is_dir() {
                continue;
            }

            if let Some((merkle_hash, total_bytes, file_count)) = Self::compute_directory_merkle(dir) {
                if file_count > 0 && total_bytes > 0 {
                    let entry = merkle_groups
                        .entry(merkle_hash)
                        .or_insert((total_bytes, file_count, Vec::new()));
                    entry.2.push(dir.clone());
                }
            }
        }

        let mut result = Vec::new();

        for (merkle_hash, (total_bytes, file_count, paths)) in merkle_groups {
            if paths.len() > 1 {
                // Ensure disjoint folders (no nested parent/child duplicates in same group)
                let mut valid_paths = Vec::new();
                for p in &paths {
                    let is_nested = paths.iter().any(|other| other != p && p.starts_with(other));
                    if !is_nested {
                        valid_paths.push(p.clone());
                    }
                }

                if valid_paths.len() > 1 {
                    // Sort deterministically: shortest path length first, then alphabetical
                    valid_paths.sort_by(|a, b| {
                        let len_cmp = a.as_os_str().len().cmp(&b.as_os_str().len());
                        if len_cmp != std::cmp::Ordering::Equal {
                            len_cmp
                        } else {
                            a.cmp(b)
                        }
                    });

                    // INVARIANT: Authoritative primary copy is retained
                    let primary = valid_paths[0].clone();

                    result.push(FolderDuplicateGroup {
                        merkle_hash,
                        total_bytes,
                        file_count,
                        folder_paths: valid_paths,
                        primary_folder_to_keep: primary,
                    });
                }
            }
        }

        result
    }

    /// Computes the deterministic Merkle digest of a directory's relative files and file contents.
    pub fn compute_directory_merkle(dir: &Path) -> Option<(String, u64, usize)> {
        let mut relative_entries: Vec<(String, u64, String)> = Vec::new();
        let mut total_bytes = 0u64;

        // Walk without following symlinks
        let walker = walkdir::WalkDir::new(dir).follow_links(false).into_iter();

        for item_res in walker {
            let item = item_res.ok()?;
            let file_type = item.file_type();

            if file_type.is_file() {
                let full_path = item.path();
                let rel_path = full_path.strip_prefix(dir).ok()?.to_string_lossy().to_string();
                let meta = item.metadata().ok()?;
                let file_size = meta.len();

                if let Ok(file_digest) = DuplicateDetector::compute_blake3(full_path) {
                    total_bytes += file_size;
                    relative_entries.push((rel_path, file_size, file_digest));
                }
            }
        }

        if relative_entries.is_empty() {
            return None;
        }

        // Sort relative entries deterministically by relative path
        relative_entries.sort_by(|a, b| a.0.cmp(&b.0));

        let mut hasher = blake3::Hasher::new();
        for (rel_path, size, digest) in &relative_entries {
            hasher.update(rel_path.as_bytes());
            hasher.update(&size.to_le_bytes());
            hasher.update(digest.as_bytes());
        }

        let merkle_hash = hasher.finalize().to_hex().to_string();
        Some((merkle_hash, total_bytes, relative_entries.len()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn test_folder_duplicates_merkle_matching() {
        let temp = tempdir().unwrap();
        let base = temp.path();

        let dir1 = base.join("project_original");
        let dir2 = base.join("project_backup");
        let dir3 = base.join("project_different");

        std::fs::create_dir_all(dir1.join("src")).unwrap();
        std::fs::create_dir_all(dir2.join("src")).unwrap();
        std::fs::create_dir_all(dir3.join("src")).unwrap();

        // Matching files in dir1 and dir2
        std::fs::write(dir1.join("src/lib.rs"), b"pub fn code() {}").unwrap();
        std::fs::write(dir1.join("README.md"), b"# Project").unwrap();

        std::fs::write(dir2.join("src/lib.rs"), b"pub fn code() {}").unwrap();
        std::fs::write(dir2.join("README.md"), b"# Project").unwrap();

        // Different file in dir3
        std::fs::write(dir3.join("src/lib.rs"), b"pub fn different() {}").unwrap();
        std::fs::write(dir3.join("README.md"), b"# Project").unwrap();

        let groups = FolderDuplicateDetector::find_folder_duplicates(&[
            dir1.clone(),
            dir2.clone(),
            dir3.clone(),
        ]);

        assert_eq!(groups.len(), 1, "Should find exactly 1 folder duplicate group");
        assert_eq!(groups[0].folder_paths.len(), 2);
        assert_eq!(groups[0].file_count, 2);
        assert!(groups[0].folder_paths.contains(&groups[0].primary_folder_to_keep));
        assert_eq!(groups[0].primary_folder_to_keep, dir2); // Shorter name is prioritized
    }
}
