use std::collections::HashMap;
use std::path::PathBuf;
use crate::scan::walker::ScannedEntry;

/// Bottom-up hierarchical size rollup engine.
///
/// Ensures directory entries reflect the true aggregate recursive footprint
/// of all their descendant files, rather than zero or inode metadata bytes.
pub struct HierarchicalRollup;

impl HierarchicalRollup {
    /// Computes bottom-up recursive size rollup for all entries.
    /// Updates each directory's `size_bytes` with the sum of all descendant files.
    pub fn compute_rollup(entries: &mut [ScannedEntry]) {
        // Map of directory path -> total recursive bytes
        let mut dir_sizes: HashMap<PathBuf, u64> = HashMap::new();

        // 1. Accumulate each regular non-symlink file's size to all of its ancestor directories
        for entry in entries.iter() {
            if !entry.is_dir && !entry.is_symlink && entry.size_bytes > 0 {
                let mut current = entry.path.parent();
                while let Some(parent) = current {
                    *dir_sizes.entry(parent.to_path_buf()).or_insert(0) += entry.size_bytes;
                    current = parent.parent();
                }
            }
        }

        // 2. Assign the accumulated size to each directory entry present in the scan
        for entry in entries.iter_mut() {
            if entry.is_dir
                && let Some(&total_size) = dir_sizes.get(&entry.path)
            {
                entry.size_bytes = total_size;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_hierarchical_rollup_accumulates_descendant_sizes() {
        let mut entries = vec![
            ScannedEntry {
                path: PathBuf::from("/projects"),
                is_dir: true,
                is_symlink: false,
                size_bytes: 0,
                logical_bytes: 0,
                folded_file_count: 0,
                modified_at: None,
                is_protected: false,
                inode: None,
            },
            ScannedEntry {
                path: PathBuf::from("/projects/app"),
                is_dir: true,
                is_symlink: false,
                size_bytes: 0,
                logical_bytes: 0,
                folded_file_count: 0,
                modified_at: None,
                is_protected: false,
                inode: None,
            },
            ScannedEntry {
                path: PathBuf::from("/projects/app/target"),
                is_dir: true,
                is_symlink: false,
                size_bytes: 0,
                logical_bytes: 0,
                folded_file_count: 0,
                modified_at: None,
                is_protected: false,
                inode: None,
            },
            ScannedEntry {
                path: PathBuf::from("/projects/app/target/binary"),
                is_dir: false,
                is_symlink: false,
                size_bytes: 5_000_000,
                logical_bytes: 5_000_000,
                folded_file_count: 0,
                modified_at: None,
                is_protected: false,
                inode: None,
            },
            ScannedEntry {
                path: PathBuf::from("/projects/app/src"),
                is_dir: true,
                is_symlink: false,
                size_bytes: 0,
                logical_bytes: 0,
                folded_file_count: 0,
                modified_at: None,
                is_protected: false,
                inode: None,
            },
            ScannedEntry {
                path: PathBuf::from("/projects/app/src/main.rs"),
                is_dir: false,
                is_symlink: false,
                size_bytes: 10_000,
                logical_bytes: 10_000,
                folded_file_count: 0,
                modified_at: None,
                is_protected: false,
                inode: None,
            },
        ];

        HierarchicalRollup::compute_rollup(&mut entries);

        let by_path: HashMap<PathBuf, u64> = entries
            .into_iter()
            .map(|e| (e.path, e.size_bytes))
            .collect();

        assert_eq!(by_path.get(&PathBuf::from("/projects/app/target/binary")), Some(&5_000_000));
        assert_eq!(by_path.get(&PathBuf::from("/projects/app/src/main.rs")), Some(&10_000));
        assert_eq!(by_path.get(&PathBuf::from("/projects/app/target")), Some(&5_000_000));
        assert_eq!(by_path.get(&PathBuf::from("/projects/app/src")), Some(&10_000));
        assert_eq!(by_path.get(&PathBuf::from("/projects/app")), Some(&5_010_000));
        assert_eq!(by_path.get(&PathBuf::from("/projects")), Some(&5_010_000));
    }
}
