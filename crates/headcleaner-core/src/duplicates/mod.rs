pub mod folder;

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::File;
use std::io::{BufReader, Read};
use std::path::{Path, PathBuf};

pub use folder::{FolderDuplicateDetector, FolderDuplicateGroup};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DuplicateGroup {
    pub digest: String,
    pub size_bytes: u64,
    pub file_paths: Vec<PathBuf>,
    pub primary_copy_to_keep: PathBuf,
}

pub struct DuplicateDetector;

impl DuplicateDetector {
    /// Computes full streaming BLAKE3 digest of a file.
    pub fn compute_blake3<P: AsRef<Path>>(path: P) -> std::io::Result<String> {
        let file = File::open(path)?;
        let mut reader = BufReader::with_capacity(64 * 1024, file);
        let mut hasher = blake3::Hasher::new();
        let mut buffer = [0u8; 64 * 1024];

        loop {
            let bytes_read = reader.read(&mut buffer)?;
            if bytes_read == 0 {
                break;
            }
            hasher.update(&buffer[..bytes_read]);
        }

        Ok(hasher.finalize().to_hex().to_string())
    }

    /// Finds exact duplicates among a list of file candidates.
    pub fn find_exact_duplicates(paths: &[PathBuf]) -> Vec<DuplicateGroup> {
        // Step 1: Group by file size
        let mut size_map: HashMap<u64, Vec<PathBuf>> = HashMap::new();
        for p in paths {
            if let Ok(meta) = p.metadata()
                && meta.is_file() && meta.len() > 0 {
                    size_map.entry(meta.len()).or_default().push(p.clone());
                }
        }

        let mut groups = Vec::new();

        // Step 2: For groups with > 1 file, compute BLAKE3 hash
        for (size, candidate_paths) in size_map {
            if candidate_paths.len() <= 1 {
                continue;
            }

            let mut hash_map: HashMap<String, Vec<PathBuf>> = HashMap::new();
            for path in candidate_paths {
                if let Ok(digest) = Self::compute_blake3(&path) {
                    hash_map.entry(digest).or_default().push(path);
                }
            }

            for (digest, matching_paths) in hash_map {
                if matching_paths.len() > 1 {
                    // INVARIANT: At least one copy is designated as primary to keep
                    let primary = matching_paths[0].clone();
                    groups.push(DuplicateGroup {
                        digest,
                        size_bytes: size,
                        file_paths: matching_paths,
                        primary_copy_to_keep: primary,
                    });
                }
            }
        }

        groups
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_duplicate_detector_identifies_identical_files() {
        let temp_dir = std::env::temp_dir().join("headcleaner_test_dup");
        let _ = std::fs::remove_dir_all(&temp_dir);
        std::fs::create_dir_all(&temp_dir).unwrap();

        let file1 = temp_dir.join("orig.txt");
        let file2 = temp_dir.join("copy.txt");
        let file3 = temp_dir.join("different.txt");

        std::fs::write(&file1, b"identical content 12345").unwrap();
        std::fs::write(&file2, b"identical content 12345").unwrap();
        std::fs::write(&file3, b"different content 67890").unwrap();

        let dups = DuplicateDetector::find_exact_duplicates(&[file1.clone(), file2.clone(), file3.clone()]);
        assert_eq!(dups.len(), 1, "Should identify exactly 1 duplicate group");
        assert_eq!(dups[0].file_paths.len(), 2);
        assert_eq!(dups[0].primary_copy_to_keep, file1);

        let _ = std::fs::remove_dir_all(&temp_dir);
    }
}

