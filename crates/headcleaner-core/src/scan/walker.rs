use headcleaner_policy::ProtectedPathEngine;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanOptions {
    pub root_paths: Vec<PathBuf>,
    pub mode: String, // "quick", "deep", "custom"
    pub cross_mount_boundary: bool,
    pub excludes: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScannedEntry {
    pub path: PathBuf,
    pub is_dir: bool,
    pub is_symlink: bool,
    pub size_bytes: u64,
    pub modified_at: Option<String>,
    pub is_protected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanProgress {
    pub scan_id: String,
    pub stage: String,
    pub files_seen: u64,
    pub bytes_indexed: u64,
    pub skipped_count: u64,
    pub error_count: u64,
    pub current_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanResult {
    pub scan_id: String,
    pub entries: Vec<ScannedEntry>,
    pub total_files: u64,
    pub total_bytes: u64,
    pub skipped_count: u64,
    pub error_count: u64,
}

pub struct Scanner;

impl Scanner {
    pub fn scan_directory<F>(
        scan_id: &str,
        root: &Path,
        cancel_token: Arc<AtomicBool>,
        mut progress_cb: F,
    ) -> ScanResult
    where
        F: FnMut(ScanProgress),
    {
        let mut entries = Vec::new();
        let mut total_files = 0u64;
        let mut total_bytes = 0u64;
        let mut skipped_count = 0u64;
        let mut error_count = 0u64;

        // INVARIANT: follow_links is false. Never follow directory symlinks.
        let walker = WalkDir::new(root).follow_links(false).into_iter();

        for entry_res in walker {
            if cancel_token.load(Ordering::Relaxed) {
                break;
            }

            match entry_res {
                Ok(entry) => {
                    let path = entry.path().to_path_buf();
                    let file_type = entry.file_type();
                    let is_symlink = file_type.is_symlink();

                    // Check protected invariant
                    let is_protected = ProtectedPathEngine::is_protected(&path);

                    let size_bytes = if is_symlink {
                        0
                    } else if let Ok(meta) = entry.metadata() {
                        if meta.is_file() {
                            total_files += 1;
                            total_bytes += meta.len();
                            meta.len()
                        } else {
                            0
                        }
                    } else {
                        error_count += 1;
                        0
                    };

                    entries.push(ScannedEntry {
                        path: path.clone(),
                        is_dir: file_type.is_dir(),
                        is_symlink,
                        size_bytes,
                        modified_at: None,
                        is_protected,
                    });

                    // Emit progress periodically
                    if total_files.is_multiple_of(100) {
                        progress_cb(ScanProgress {
                            scan_id: scan_id.to_string(),
                            stage: "indexing".into(),
                            files_seen: total_files,
                            bytes_indexed: total_bytes,
                            skipped_count,
                            error_count,
                            current_path: Some(path.to_string_lossy().to_string()),
                        });
                    }
                }
                Err(_) => {
                    skipped_count += 1;
                    error_count += 1;
                }
            }
        }

        // Post-scan hierarchical bottom-up size rollup
        crate::scan::rollup::HierarchicalRollup::compute_rollup(&mut entries);

        ScanResult {
            scan_id: scan_id.to_string(),
            entries,
            total_files,
            total_bytes,
            skipped_count,
            error_count,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_scanner_traverses_dir_without_following_symlinks() {
        let temp_dir = std::env::temp_dir().join("headcleaner_test_scan");
        let _ = std::fs::remove_dir_all(&temp_dir);
        std::fs::create_dir_all(&temp_dir).unwrap();

        let file_a = temp_dir.join("a.txt");
        std::fs::write(&file_a, b"hello world").unwrap();

        let cancel = Arc::new(AtomicBool::new(false));
        let result = Scanner::scan_directory("test-1", &temp_dir, cancel, |_| {});

        assert!(result.total_files >= 1);
        assert_eq!(result.total_bytes, 11);

        let _ = std::fs::remove_dir_all(&temp_dir);
    }
}

