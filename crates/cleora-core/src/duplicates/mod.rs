pub mod folder;

use cleora_policy::ProtectedPathEngine;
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

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SimilarFileGroup {
    pub normalized_key: String,
    pub confidence_percent: u8,
    pub match_reason: String,
    pub file_paths: Vec<PathBuf>,
    pub total_bytes: u64,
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

    /// Returns true if a path resides inside a build output, package cache, or protected tree
    /// that should never be split up into individual file duplicates.
    pub fn is_excluded_from_file_duplicates(path: &Path) -> bool {
        if ProtectedPathEngine::is_protected(path) {
            return true;
        }

        let normalized = path.to_string_lossy().replace('\\', "/");
        let noise_segments = [
            "/node_modules/",
            "/.pnpm/",
            "/target/debug/",
            "/target/release/",
            "/target/doc/",
            "/.gradle/",
            "/.cargo/",
            "/__pycache__/",
            "/.pytest_cache/",
            "/.mypy_cache/",
            "/.ruff_cache/",
            "/.venv/",
            "/venv/",
            "/.tox/",
            "/.cache/",
            "/.dart_tool/",
            "/DerivedData/",
            "/.local/share/Trash/",
            "/.cleora_vault/",
        ];

        noise_segments.iter().any(|seg| normalized.contains(seg))
    }

    /// Finds exact duplicates among a list of file candidates.
    pub fn find_exact_duplicates(paths: &[PathBuf]) -> Vec<DuplicateGroup> {
        Self::find_exact_duplicates_with_min_size(paths, 1)
    }

    /// Finds exact duplicates among file candidates with a minimum size threshold.
    pub fn find_exact_duplicates_with_min_size(
        paths: &[PathBuf],
        min_size_bytes: u64,
    ) -> Vec<DuplicateGroup> {
        // Step 1: Filter out protected/cache noise and group by file size
        let mut size_map: HashMap<u64, Vec<PathBuf>> = HashMap::new();
        for p in paths {
            if Self::is_excluded_from_file_duplicates(p) {
                continue;
            }
            if let Ok(meta) = p.metadata()
                && meta.is_file()
                && meta.len() >= min_size_bytes
                && meta.len() > 0
            {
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

            for (digest, mut matching_paths) in hash_map {
                if matching_paths.len() > 1 {
                    // Pick the cleanest primary copy to keep (prefer non-backup/non-copy/shortest)
                    matching_paths.sort_by(|a, b| {
                        let a_str = a.to_string_lossy().to_lowercase();
                        let b_str = b.to_string_lossy().to_lowercase();
                        let a_is_copy = a_str.contains("copy")
                            || a_str.contains("backup")
                            || a_str.contains("/downloads/");
                        let b_is_copy = b_str.contains("copy")
                            || b_str.contains("backup")
                            || b_str.contains("/downloads/");
                        a_is_copy
                            .cmp(&b_is_copy)
                            .then_with(|| a.as_os_str().len().cmp(&b.as_os_str().len()))
                            .then_with(|| a.cmp(b))
                    });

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

        // Sort by wasted bytes descending (largest savings first)
        groups.sort_by(|a, b| {
            let wasted_a = a.size_bytes * (a.file_paths.len().saturating_sub(1) as u64);
            let wasted_b = b.size_bytes * (b.file_paths.len().saturating_sub(1) as u64);
            wasted_b.cmp(&wasted_a)
        });

        groups
    }

    /// Detects approximate duplicate/versioned files (e.g. `report.pdf` and `report (1).pdf` or `photo copy.jpg`)
    /// with explicit confidence scores and explanations, separate from exact BLAKE3 matches.
    pub fn find_similar_name_candidates(paths: &[PathBuf]) -> Vec<SimilarFileGroup> {
        let mut buckets: HashMap<String, Vec<(PathBuf, u64)>> = HashMap::new();

        for p in paths {
            if Self::is_excluded_from_file_duplicates(p) {
                continue;
            }
            let Ok(meta) = p.metadata() else {
                continue;
            };
            if !meta.is_file() || meta.len() < 10_240 {
                continue;
            }
            let ext = p
                .extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            let stem = p
                .file_stem()
                .map(|s| s.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            let norm_stem = Self::normalize_stem(&stem);
            if norm_stem.len() < 3 {
                continue;
            }
            let key = if ext.is_empty() {
                norm_stem
            } else {
                format!("{norm_stem}.{ext}")
            };
            buckets.entry(key).or_default().push((p.clone(), meta.len()));
        }

        let mut out = Vec::new();
        for (key, entries) in buckets {
            if entries.len() < 2 {
                continue;
            }
            let total_bytes: u64 = entries.iter().map(|(_, s)| *s).sum();
            let file_paths: Vec<PathBuf> = entries.into_iter().map(|(p, _)| p).collect();
            out.push(SimilarFileGroup {
                normalized_key: key,
                confidence_percent: 78,
                match_reason: "Approximate filename and extension match (numbered copy or backup suffix); verify content before removing.".to_string(),
                file_paths,
                total_bytes,
            });
        }

        out.sort_by_key(|g| std::cmp::Reverse(g.total_bytes));
        out.truncate(30);
        out
    }

    fn normalize_stem(stem: &str) -> String {
        let mut s = stem.trim().to_string();
        for suffix in [" - copy", "_copy", " copy", " backup", "_backup", " (1)", " (2)", " (3)"] {
            if let Some(stripped) = s.strip_suffix(suffix) {
                s = stripped.trim().to_string();
            }
        }
        s
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_duplicate_detector_identifies_identical_files() {
        let temp_dir = std::env::temp_dir().join("cleora_test_dup");
        let _ = std::fs::remove_dir_all(&temp_dir);
        std::fs::create_dir_all(&temp_dir).unwrap();

        let file1 = temp_dir.join("orig.txt");
        let file2 = temp_dir.join("copy.txt");
        let file3 = temp_dir.join("different.txt");

        std::fs::write(&file1, b"identical content 12345").unwrap();
        std::fs::write(&file2, b"identical content 12345").unwrap();
        std::fs::write(&file3, b"different content 67890").unwrap();

        let dups =
            DuplicateDetector::find_exact_duplicates(&[file1.clone(), file2.clone(), file3.clone()]);
        assert_eq!(dups.len(), 1, "Should identify exactly 1 duplicate group");
        assert_eq!(dups[0].file_paths.len(), 2);
        assert_eq!(dups[0].primary_copy_to_keep, file1);

        let _ = std::fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn test_duplicate_detector_excludes_git_and_node_modules() {
        let temp_dir = std::env::temp_dir().join("cleora_test_dup_safety");
        let _ = std::fs::remove_dir_all(&temp_dir);
        let git_hooks = temp_dir.join("repo/.git/hooks");
        let nm_dir = temp_dir.join("repo/node_modules/pkg");
        std::fs::create_dir_all(&git_hooks).unwrap();
        std::fs::create_dir_all(&nm_dir).unwrap();

        let f1 = git_hooks.join("pre-commit.sample");
        let f2 = nm_dir.join("index.js");
        let f3 = temp_dir.join("user_file.js");

        std::fs::write(&f1, b"same bytes 123456").unwrap();
        std::fs::write(&f2, b"same bytes 123456").unwrap();
        std::fs::write(&f3, b"same bytes 123456").unwrap();

        let dups = DuplicateDetector::find_exact_duplicates(&[f1, f2, f3]);
        assert!(
            dups.is_empty(),
            ".git and node_modules files must never be offered as file duplicates"
        );

        let _ = std::fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn test_similar_name_candidates_detects_numbered_copies() {
        let tmp = tempfile::tempdir().unwrap();
        let f1 = tmp.path().join("invoice.pdf");
        let f2 = tmp.path().join("invoice (1).pdf");
        std::fs::write(&f1, vec![1u8; 16_384]).unwrap();
        std::fs::write(&f2, vec![2u8; 16_384]).unwrap();

        let similar = DuplicateDetector::find_similar_name_candidates(&[f1, f2]);
        assert_eq!(similar.len(), 1);
        assert_eq!(similar[0].normalized_key, "invoice.pdf");
        assert_eq!(similar[0].confidence_percent, 78);
    }
}
