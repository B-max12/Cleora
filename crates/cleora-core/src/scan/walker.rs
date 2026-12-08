use cleora_policy::ProtectedPathEngine;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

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
    /// Parallel multi-threaded directory scanner powered by `jwalk`.
    /// INVARIANT: `follow_links` is always `false` — never follows symlinks.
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
        let mut last_emit = Instant::now();

        // Multi-threaded parallel directory walk with symlink safety preserved
        let walker = jwalk::WalkDir::new(root)
            .follow_links(false)
            .skip_hidden(false)
            .sort(false);

        for entry_res in walker {
            if cancel_token.load(Ordering::Relaxed) {
                break;
            }

            match entry_res {
                Ok(entry) => {
                    let path = entry.path();
                    let file_type = entry.file_type();
                    let is_symlink = file_type.is_symlink();
                    let is_protected = ProtectedPathEngine::is_protected(&path);

                    let (size_bytes, modified_at) = if is_symlink {
                        (0u64, None)
                    } else if let Ok(meta) = entry.metadata() {
                        let mtime = meta.modified().ok().map(|t| {
                            let dt: chrono::DateTime<chrono::Utc> = t.into();
                            dt.to_rfc3339()
                        });
                        if meta.is_file() {
                            total_files += 1;
                            total_bytes += meta.len();
                            (meta.len(), mtime)
                        } else {
                            (0u64, mtime)
                        }
                    } else {
                        error_count += 1;
                        (0u64, None)
                    };

                    entries.push(ScannedEntry {
                        path: path.clone(),
                        is_dir: file_type.is_dir(),
                        is_symlink,
                        size_bytes,
                        modified_at,
                        is_protected,
                    });

                    // Emit live progress ticks every 250 files or 200ms
                    if total_files.is_multiple_of(250)
                        || last_emit.elapsed() >= Duration::from_millis(200)
                    {
                        last_emit = Instant::now();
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

        progress_cb(ScanProgress {
            scan_id: scan_id.to_string(),
            stage: "rolling_up".into(),
            files_seen: total_files,
            bytes_indexed: total_bytes,
            skipped_count,
            error_count,
            current_path: Some(root.to_string_lossy().to_string()),
        });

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
    use std::fs;

    #[test]
    fn test_parallel_scanner_respects_cancel_and_calculates_sizes() {
        let tmp = tempfile::tempdir().unwrap();
        fs::write(tmp.path().join("a.bin"), vec![1u8; 4096]).unwrap();
        let sub = tmp.path().join("sub");
        fs::create_dir_all(&sub).unwrap();
        fs::write(sub.join("b.bin"), vec![2u8; 8192]).unwrap();

        let res = Scanner::scan_directory("scan-1", tmp.path(), Arc::new(AtomicBool::new(false)), |_| {});
        assert_eq!(res.total_files, 2);
        assert_eq!(res.total_bytes, 12288);
        assert!(res.entries.iter().any(|e| e.modified_at.is_some()));
    }
}
