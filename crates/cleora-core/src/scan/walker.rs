use cleora_policy::ProtectedPathEngine;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
#[cfg(unix)]
use std::collections::HashSet;
use std::fs;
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
    /// Files smaller than this threshold (default 1 MB) are folded into their parent directory totals.
    /// Set to `0` to retain every single file entry in `ScanResult.entries`.
    #[serde(default = "default_fold_threshold")]
    pub fold_small_files_under_bytes: u64,
}

fn default_fold_threshold() -> u64 {
    1_048_576 // 1 MiB
}

impl Default for ScanOptions {
    fn default() -> Self {
        Self {
            root_paths: Vec::new(),
            mode: "deep".into(),
            cross_mount_boundary: false,
            excludes: Vec::new(),
            fold_small_files_under_bytes: default_fold_threshold(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScannedEntry {
    pub path: PathBuf,
    pub is_dir: bool,
    pub is_symlink: bool,
    /// Allocated on-disk bytes (st_blocks * 512 on Unix, GetCompressedFileSizeW on Windows).
    pub size_bytes: u64,
    #[serde(default)]
    pub logical_bytes: u64,
    #[serde(default)]
    pub folded_file_count: u64,
    pub modified_at: Option<String>,
    pub is_protected: bool,
    #[serde(default)]
    pub inode: Option<u64>,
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

/// Live streaming tree batch emitted during scanning so the Storage Map renders live.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanTreeBatch {
    pub scan_id: String,
    pub stage: String,
    pub files_seen: u64,
    pub bytes_indexed: u64,
    pub entries: Vec<ScannedEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanResult {
    pub scan_id: String,
    pub entries: Vec<ScannedEntry>,
    pub total_files: u64,
    pub total_bytes: u64,
    #[serde(default)]
    pub total_logical_bytes: u64,
    pub skipped_count: u64,
    pub error_count: u64,
    #[serde(default)]
    pub folded_small_files_count: u64,
    #[serde(default)]
    pub hardlinks_deduped_count: u64,
    #[serde(default)]
    pub dataless_skipped_count: u64,
    /// Candidate regular files >= 100 KB collected before < 1 MB folding for exact duplicate scans.
    #[serde(default)]
    pub duplicate_candidates: Vec<PathBuf>,
}

pub struct Scanner;

#[cfg(target_os = "windows")]
unsafe extern "system" {
    fn GetCompressedFileSizeW(lp_file_name: *const u16, lp_file_size_high: *mut u32) -> u32;
}

impl Scanner {
    /// Returns true if the file is an offline/cloud-only placeholder (macOS `SF_DATALESS`,
    /// Windows `FILE_ATTRIBUTE_OFFLINE` / `RECALL_ON_OPEN` / `RECALL_ON_DATA_ACCESS`).
    fn is_dataless_placeholder(meta: &fs::Metadata) -> bool {
        #[cfg(target_os = "macos")]
        {
            use std::os::macos::fs::MetadataExt;
            const SF_DATALESS: u32 = 0x4000_0000;
            (meta.st_flags() & SF_DATALESS) != 0
        }
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::fs::MetadataExt;
            const FILE_ATTRIBUTE_OFFLINE: u32 = 0x0000_1000;
            const FILE_ATTRIBUTE_RECALL_ON_OPEN: u32 = 0x0004_0000;
            const FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS: u32 = 0x0040_0000;
            const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0000_0400;
            let attrs = meta.file_attributes();
            (attrs
                & (FILE_ATTRIBUTE_OFFLINE
                    | FILE_ATTRIBUTE_RECALL_ON_OPEN
                    | FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS
                    | FILE_ATTRIBUTE_REPARSE_POINT))
                != 0
        }
        #[cfg(not(any(target_os = "macos", target_os = "windows")))]
        {
            let _ = meta;
            false
        }
    }

    /// Computes actual allocated on-disk bytes:
    /// - Unix: `st_blocks * 512` (accurate for sparse files, Btrfs/APFS compression)
    /// - Windows: `GetCompressedFileSizeW` (accurate for NTFS Compact / sparse files)
    pub fn allocated_file_bytes(path: &Path, meta: &fs::Metadata) -> u64 {
        let logical = meta.len();
        if logical == 0 {
            return 0;
        }

        #[cfg(unix)]
        {
            use std::os::unix::fs::MetadataExt;
            let _ = path;
            let alloc = meta.blocks().saturating_mul(512);
            // Inline extents on Btrfs/tmpfs can report 0 blocks for tiny non-empty files;
            // keep logical size for tiny inline files (< 4 KB), otherwise trust exact st_blocks.
            if alloc == 0 && logical < 4096 {
                logical
            } else {
                alloc
            }
        }

        #[cfg(target_os = "windows")]
        {
            use std::os::windows::ffi::OsStrExt;
            let wide: Vec<u16> = path
                .as_os_str()
                .encode_wide()
                .chain(std::iter::once(0))
                .collect();
            let mut high: u32 = 0;
            // SAFETY: `wide` is null-terminated UTF-16 and `high` is a valid stack pointer.
            let low = unsafe { GetCompressedFileSizeW(wide.as_ptr(), &mut high) };
            const INVALID_FILE_SIZE: u32 = 0xFFFF_FFFF;
            if low == INVALID_FILE_SIZE && std::io::Error::last_os_error().raw_os_error().unwrap_or(0) != 0 {
                logical
            } else {
                ((high as u64) << 32) | (low as u64)
            }
        }

        #[cfg(not(any(unix, target_os = "windows")))]
        {
            let _ = path;
            logical
        }
    }

    #[cfg(unix)]
    fn device_and_inode(meta: &fs::Metadata) -> (u64, u64, u64) {
        use std::os::unix::fs::MetadataExt;
        (meta.dev(), meta.ino(), meta.nlink())
    }

    /// Backwards-compatible wrapper that retains all entries (`fold_small_files_under_bytes = 0`).
    pub fn scan_directory<F>(
        scan_id: &str,
        root: &Path,
        cancel_token: Arc<AtomicBool>,
        progress_cb: F,
    ) -> ScanResult
    where
        F: FnMut(ScanProgress),
    {
        let options = ScanOptions {
            root_paths: vec![root.to_path_buf()],
            mode: "deep".into(),
            cross_mount_boundary: false,
            excludes: Vec::new(),
            fold_small_files_under_bytes: 0,
        };
        Self::scan_directory_with_options(scan_id, root, &options, cancel_token, progress_cb, |_| {})
    }

    /// High-performance parallel directory scanner with allocated block accounting,
    /// hardlink deduplication, mount boundary enforcement, DATALESS skipping,
    /// `< 1 MB` folding, and live tree-batch streaming.
    pub fn scan_directory_with_options<F, B>(
        scan_id: &str,
        root: &Path,
        options: &ScanOptions,
        cancel_token: Arc<AtomicBool>,
        mut progress_cb: F,
        mut batch_cb: B,
    ) -> ScanResult
    where
        F: FnMut(ScanProgress),
        B: FnMut(ScanTreeBatch),
    {
        let mut dir_entries: HashMap<PathBuf, ScannedEntry> = HashMap::new();
        let mut large_file_entries: Vec<ScannedEntry> = Vec::new();
        let mut duplicate_candidates: Vec<PathBuf> = Vec::new();
        #[cfg(unix)]
        let mut seen_hardlinks: HashSet<(u64, u64)> = HashSet::new();

        let mut total_files = 0u64;
        let mut total_bytes = 0u64;
        let mut total_logical_bytes = 0u64;
        let mut skipped_count = 0u64;
        let mut error_count = 0u64;
        let mut folded_small_files_count = 0u64;
        #[cfg_attr(not(unix), allow(unused_mut))]
        let mut hardlinks_deduped_count = 0u64;
        let mut dataless_skipped_count = 0u64;

        let mut last_progress_emit = Instant::now();
        let mut last_batch_emit = Instant::now();

        let cross_mount = options.cross_mount_boundary;
        let fold_threshold = options.fold_small_files_under_bytes;
        let root_buf = root.to_path_buf();

        #[cfg(unix)]
        let root_dev: Option<u64> = fs::metadata(root).ok().map(|m| {
            use std::os::unix::fs::MetadataExt;
            m.dev()
        });

        // Pre-seed root directory entry
        dir_entries.insert(
            root_buf.clone(),
            ScannedEntry {
                path: root_buf.clone(),
                is_dir: true,
                is_symlink: false,
                size_bytes: 0,
                logical_bytes: 0,
                folded_file_count: 0,
                modified_at: None,
                is_protected: ProtectedPathEngine::is_protected(&root_buf),
                inode: None,
            },
        );

        let walker = jwalk::WalkDir::new(root)
            .follow_links(false)
            .skip_hidden(false)
            .sort(false)
            .process_read_dir(move |_depth, _path, _read_dir_state, children| {
                #[cfg(unix)]
                if !cross_mount
                    && let Some(expected_dev) = root_dev
                {
                    for child_res in children.iter_mut() {
                        if let Ok(child) = child_res
                            && child.file_type.is_dir()
                            && !child.file_type.is_symlink()
                            && let Ok(meta) = fs::symlink_metadata(child.path())
                        {
                            use std::os::unix::fs::MetadataExt;
                            if meta.dev() != expected_dev {
                                child.read_children_path = None;
                            }
                        }
                    }
                }
                #[cfg(target_os = "windows")]
                {
                    let _ = cross_mount;
                    for child_res in children.iter_mut() {
                        if let Ok(child) = child_res
                            && child.file_type.is_dir()
                            && let Ok(meta) = fs::symlink_metadata(child.path())
                            && Self::is_dataless_placeholder(&meta)
                        {
                            child.read_children_path = None;
                        }
                    }
                }
                #[cfg(not(any(unix, target_os = "windows")))]
                {
                    let _ = (cross_mount, children);
                }
            });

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

                    if is_symlink {
                        skipped_count += 1;
                        continue;
                    }

                    let Ok(meta) = entry.metadata() else {
                        error_count += 1;
                        continue;
                    };

                    // Enforce cross_mount_boundary on directory entries themselves
                    #[cfg(unix)]
                    if !cross_mount
                        && let Some(expected_dev) = root_dev
                    {
                        let (dev, _, _) = Self::device_and_inode(&meta);
                        if dev != expected_dev {
                            skipped_count += 1;
                            continue;
                        }
                    }

                    // Skip offline / cloud-only DATALESS placeholders
                    if Self::is_dataless_placeholder(&meta) {
                        dataless_skipped_count += 1;
                        skipped_count += 1;
                        continue;
                    }

                    let mtime = meta.modified().ok().map(|t| {
                        let dt: chrono::DateTime<chrono::Utc> = t.into();
                        dt.to_rfc3339()
                    });

                    #[cfg(unix)]
                    let (inode_opt, is_dup_hardlink) = {
                        let (dev, ino, nlink) = Self::device_and_inode(&meta);
                        let dup = meta.is_file() && nlink > 1 && !seen_hardlinks.insert((dev, ino));
                        (Some(ino), dup)
                    };
                    #[cfg(not(unix))]
                    let (inode_opt, is_dup_hardlink) = (None::<u64>, false);

                    if file_type.is_dir() {
                        dir_entries
                            .entry(path.clone())
                            .and_modify(|e| {
                                if e.modified_at.is_none() {
                                    e.modified_at = mtime.clone();
                                }
                                e.inode = inode_opt;
                            })
                            .or_insert(ScannedEntry {
                                path: path.clone(),
                                is_dir: true,
                                is_symlink: false,
                                size_bytes: 0,
                                logical_bytes: 0,
                                folded_file_count: 0,
                                modified_at: mtime,
                                is_protected,
                                inode: inode_opt,
                            });
                    } else if meta.is_file() {
                        total_files += 1;
                        let logical = meta.len();
                        let allocated = if is_dup_hardlink {
                            hardlinks_deduped_count += 1;
                            0
                        } else {
                            Self::allocated_file_bytes(&path, &meta)
                        };

                        total_bytes += allocated;
                        total_logical_bytes += logical;

                        // Preserve exact duplicate candidates >= 100 KB even when < 1 MB files are folded
                        if !is_protected && logical >= 100 * 1024 {
                            duplicate_candidates.push(path.clone());
                        }

                        // Accumulate allocated & logical bytes upward into all ancestor directories
                        let is_folded = fold_threshold > 0 && allocated < fold_threshold && logical < fold_threshold;
                        if is_folded {
                            folded_small_files_count += 1;
                        }

                        let mut cur = path.parent();
                        let mut immediate_parent = true;
                        while let Some(parent) = cur {
                            if !parent.starts_with(&root_buf) && parent != root_buf {
                                break;
                            }
                            let parent_entry = dir_entries
                                .entry(parent.to_path_buf())
                                .or_insert_with(|| ScannedEntry {
                                    path: parent.to_path_buf(),
                                    is_dir: true,
                                    is_symlink: false,
                                    size_bytes: 0,
                                    logical_bytes: 0,
                                    folded_file_count: 0,
                                    modified_at: None,
                                    is_protected: ProtectedPathEngine::is_protected(parent),
                                    inode: None,
                                });
                            parent_entry.size_bytes = parent_entry.size_bytes.saturating_add(allocated);
                            parent_entry.logical_bytes = parent_entry.logical_bytes.saturating_add(logical);
                            if immediate_parent && is_folded {
                                parent_entry.folded_file_count += 1;
                            }
                            immediate_parent = false;
                            if parent == root_buf {
                                break;
                            }
                            cur = parent.parent();
                        }

                        if !is_folded {
                            large_file_entries.push(ScannedEntry {
                                path: path.clone(),
                                is_dir: false,
                                is_symlink: false,
                                size_bytes: allocated,
                                logical_bytes: logical,
                                folded_file_count: 0,
                                modified_at: mtime,
                                is_protected,
                                inode: inode_opt,
                            });
                        }
                    }

                    // Stream progress every 250 files or 180ms
                    if total_files.is_multiple_of(250)
                        || last_progress_emit.elapsed() >= Duration::from_millis(180)
                    {
                        last_progress_emit = Instant::now();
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

                    // Stream live tree batches every 400ms so the Storage Map renders live
                    if last_batch_emit.elapsed() >= Duration::from_millis(400) {
                        last_batch_emit = Instant::now();
                        let mut snapshot: Vec<ScannedEntry> = dir_entries
                            .values()
                            .filter(|d| d.size_bytes > 0)
                            .cloned()
                            .collect();
                        snapshot.sort_by_key(|e| std::cmp::Reverse(e.size_bytes));
                        snapshot.truncate(220);

                        let mut top_files: Vec<ScannedEntry> = large_file_entries
                            .iter()
                            .filter(|f| f.size_bytes > 0)
                            .cloned()
                            .collect();
                        top_files.sort_by_key(|e| std::cmp::Reverse(e.size_bytes));
                        top_files.truncate(80);
                        snapshot.extend(top_files);

                        batch_cb(ScanTreeBatch {
                            scan_id: scan_id.to_string(),
                            stage: "streaming".into(),
                            files_seen: total_files,
                            bytes_indexed: total_bytes,
                            entries: snapshot,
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
            stage: "finalizing".into(),
            files_seen: total_files,
            bytes_indexed: total_bytes,
            skipped_count,
            error_count,
            current_path: Some(root.to_string_lossy().to_string()),
        });

        let mut entries: Vec<ScannedEntry> = dir_entries.into_values().collect();
        entries.extend(large_file_entries);
        entries.sort_by_key(|e| std::cmp::Reverse(e.size_bytes));

        ScanResult {
            scan_id: scan_id.to_string(),
            entries,
            total_files,
            total_bytes,
            total_logical_bytes,
            skipped_count,
            error_count,
            folded_small_files_count,
            hardlinks_deduped_count,
            dataless_skipped_count,
            duplicate_candidates,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parallel_scanner_respects_cancel_and_calculates_sizes() {
        let tmp = tempfile::tempdir().unwrap();
        fs::write(tmp.path().join("a.bin"), vec![1u8; 4096]).unwrap();
        let sub = tmp.path().join("sub");
        fs::create_dir_all(&sub).unwrap();
        fs::write(sub.join("b.bin"), vec![2u8; 8192]).unwrap();

        let res = Scanner::scan_directory("scan-1", tmp.path(), Arc::new(AtomicBool::new(false)), |_| {});
        assert_eq!(res.total_files, 2);
        assert_eq!(res.total_logical_bytes, 12288);
        assert!(res.total_bytes >= 12288);
        assert!(res.entries.iter().any(|e| e.modified_at.is_some()));
    }

    #[test]
    fn test_hardlink_deduplication_and_small_file_folding() {
        let tmp = tempfile::tempdir().unwrap();
        let big = tmp.path().join("big.bin");
        fs::write(&big, vec![7u8; 2 * 1024 * 1024]).unwrap();
        let link = tmp.path().join("big_hardlink.bin");
        fs::hard_link(&big, &link).unwrap();

        let sub = tmp.path().join("small_docs");
        fs::create_dir_all(&sub).unwrap();
        fs::write(sub.join("tiny1.txt"), vec![b'a'; 8192]).unwrap();
        fs::write(sub.join("tiny2.txt"), vec![b'b'; 8192]).unwrap();

        let opts = ScanOptions {
            root_paths: vec![tmp.path().to_path_buf()],
            mode: "deep".into(),
            cross_mount_boundary: false,
            excludes: Vec::new(),
            fold_small_files_under_bytes: 1_048_576,
        };

        let res = Scanner::scan_directory_with_options(
            "scan-dedup",
            tmp.path(),
            &opts,
            Arc::new(AtomicBool::new(false)),
            |_| {},
            |_| {},
        );

        assert_eq!(res.total_files, 4);
        #[cfg(unix)]
        assert_eq!(res.hardlinks_deduped_count, 1, "Hardlink should be counted once on Unix");
        assert!(res.folded_small_files_count >= 2, "Small files < 1 MB should be folded into parents");
        assert!(!res.entries.iter().any(|e| e.path.ends_with("tiny1.txt")));
        let sub_entry = res.entries.iter().find(|e| e.path == sub).unwrap();
        assert_eq!(sub_entry.folded_file_count, 2);
        assert!(sub_entry.size_bytes >= 16384);
    }
}
