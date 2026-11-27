use cleora_policy::ProtectedPathEngine;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::time::SystemTime;
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileTypeBucket {
    pub category: String,
    pub file_count: usize,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileAgeBucket {
    pub label: String,
    pub file_count: usize,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LargeFileEntry {
    pub path: String,
    pub name: String,
    pub extension: String,
    pub size_bytes: u64,
    pub days_since_modified: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FolderComparisonReport {
    pub left_path: String,
    pub right_path: String,
    pub left_files: usize,
    pub right_files: usize,
    pub left_bytes: u64,
    pub right_bytes: u64,
    pub only_in_left_count: usize,
    pub only_in_right_count: usize,
    pub common_relative_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StorageIntelligenceReport {
    pub root_path: String,
    pub total_files: usize,
    pub total_bytes: u64,
    pub file_types: Vec<FileTypeBucket>,
    pub file_ages: Vec<FileAgeBucket>,
    pub largest_files: Vec<LargeFileEntry>,
    pub empty_folders: Vec<String>,
}

pub struct StorageIntelligence;

impl StorageIntelligence {
    pub fn analyze(root: &Path, max_entries: usize) -> Result<StorageIntelligenceReport, String> {
        if !root.exists() {
            return Err(format!("Path does not exist: {}", root.display()));
        }

        let now = SystemTime::now();
        let mut total_files = 0usize;
        let mut total_bytes = 0u64;

        let mut type_map: HashMap<&'static str, (usize, u64)> = HashMap::new();
        let mut age_recent = (0usize, 0u64); // 0-7d
        let mut age_month = (0usize, 0u64); // 8-30d
        let mut age_half_year = (0usize, 0u64); // 31-180d
        let mut age_old = (0usize, 0u64); // 180+d

        let mut largest_files: Vec<LargeFileEntry> = Vec::new();
        let mut empty_folders: Vec<String> = Vec::new();

        for (idx, entry) in WalkDir::new(root)
            .follow_links(false)
            .into_iter()
            .flatten()
            .enumerate()
        {
            if idx >= max_entries {
                break;
            }
            let p = entry.path();
            if ProtectedPathEngine::is_protected(p) {
                continue;
            }

            if entry.file_type().is_dir() && p != root {
                if empty_folders.len() < 100
                    && let Ok(mut rd) = fs::read_dir(p)
                    && rd.next().is_none()
                {
                    empty_folders.push(p.to_string_lossy().to_string());
                }
                continue;
            }

            if !entry.file_type().is_file() {
                continue;
            }
            let Ok(meta) = entry.metadata() else {
                continue;
            };

            let sz = meta.len();
            total_files += 1;
            total_bytes += sz;

            let ext = p
                .extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            let category = Self::classify_extension(&ext);
            let t_entry = type_map.entry(category).or_insert((0, 0));
            t_entry.0 += 1;
            t_entry.1 += sz;

            let days = meta
                .modified()
                .ok()
                .and_then(|m| now.duration_since(m).ok())
                .map(|d| d.as_secs() / 86_400)
                .unwrap_or(0);

            if days <= 7 {
                age_recent.0 += 1;
                age_recent.1 += sz;
            } else if days <= 30 {
                age_month.0 += 1;
                age_month.1 += sz;
            } else if days <= 180 {
                age_half_year.0 += 1;
                age_half_year.1 += sz;
            } else {
                age_old.0 += 1;
                age_old.1 += sz;
            }

            if sz >= 1_048_576 {
                largest_files.push(LargeFileEntry {
                    path: p.to_string_lossy().to_string(),
                    name: entry.file_name().to_string_lossy().to_string(),
                    extension: ext,
                    size_bytes: sz,
                    days_since_modified: days,
                });
            }
        }

        largest_files.sort_by_key(|f| std::cmp::Reverse(f.size_bytes));
        largest_files.truncate(50);

        let mut file_types: Vec<FileTypeBucket> = type_map
            .into_iter()
            .map(|(cat, (count, bytes))| FileTypeBucket {
                category: cat.to_string(),
                file_count: count,
                total_bytes: bytes,
            })
            .collect();
        file_types.sort_by_key(|b| std::cmp::Reverse(b.total_bytes));

        let file_ages = vec![
            FileAgeBucket {
                label: "Last 7 Days".to_string(),
                file_count: age_recent.0,
                total_bytes: age_recent.1,
            },
            FileAgeBucket {
                label: "8 to 30 Days".to_string(),
                file_count: age_month.0,
                total_bytes: age_month.1,
            },
            FileAgeBucket {
                label: "31 to 180 Days".to_string(),
                file_count: age_half_year.0,
                total_bytes: age_half_year.1,
            },
            FileAgeBucket {
                label: "Over 180 Days".to_string(),
                file_count: age_old.0,
                total_bytes: age_old.1,
            },
        ];

        Ok(StorageIntelligenceReport {
            root_path: root.to_string_lossy().to_string(),
            total_files,
            total_bytes,
            file_types,
            file_ages,
            largest_files,
            empty_folders,
        })
    }

    fn classify_extension(ext: &str) -> &'static str {
        match ext {
            "mp4" | "mkv" | "avi" | "mov" | "webm" | "flv" => "Videos",
            "jpg" | "jpeg" | "png" | "webp" | "gif" | "svg" | "heic" | "raw" => "Images",
            "mp3" | "wav" | "flac" | "ogg" | "m4a" | "aac" => "Audio",
            "zip" | "tar" | "gz" | "xz" | "7z" | "rar" | "zst" | "iso" | "deb" | "rpm"
            | "appimage" | "exe" | "msi" | "dmg" => "Archives and Installers",
            "pdf" | "doc" | "docx" | "xls" | "xlsx" | "ppt" | "pptx" | "txt" | "md" | "csv" => {
                "Documents"
            }
            "rs" | "ts" | "tsx" | "js" | "jsx" | "py" | "java" | "kt" | "dart" | "c" | "cpp"
            | "go" | "json" | "toml" | "yaml" | "yml" | "lock" | "wasm" => "Code and Config",
            _ => "Other Files",
        }
    }

    /// Compares two directories by relative file paths, file counts, and byte totals.
    pub fn compare_folders(
        left: &Path,
        right: &Path,
        max_entries: usize,
    ) -> Result<FolderComparisonReport, String> {
        if !left.exists() || !left.is_dir() {
            return Err(format!("Left path is not a directory: {}", left.display()));
        }
        if !right.exists() || !right.is_dir() {
            return Err(format!("Right path is not a directory: {}", right.display()));
        }

        let collect = |root: &Path| -> (std::collections::HashSet<String>, u64) {
            let mut set = std::collections::HashSet::new();
            let mut bytes = 0u64;
            for (idx, entry) in WalkDir::new(root)
                .follow_links(false)
                .into_iter()
                .flatten()
                .enumerate()
            {
                if idx >= max_entries {
                    break;
                }
                if entry.file_type().is_file()
                    && let Ok(rel) = entry.path().strip_prefix(root)
                {
                    set.insert(rel.to_string_lossy().replace('\\', "/"));
                    if let Ok(m) = entry.metadata() {
                        bytes += m.len();
                    }
                }
            }
            (set, bytes)
        };

        let (left_set, left_bytes) = collect(left);
        let (right_set, right_bytes) = collect(right);

        let common_relative_count = left_set.intersection(&right_set).count();
        let only_in_left_count = left_set.difference(&right_set).count();
        let only_in_right_count = right_set.difference(&left_set).count();

        Ok(FolderComparisonReport {
            left_path: left.to_string_lossy().to_string(),
            right_path: right.to_string_lossy().to_string(),
            left_files: left_set.len(),
            right_files: right_set.len(),
            left_bytes,
            right_bytes,
            only_in_left_count,
            only_in_right_count,
            common_relative_count,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_storage_intelligence_classifies_types_and_empty_folders() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        fs::create_dir_all(root.join("empty_sub")).unwrap();
        fs::write(root.join("movie.mkv"), vec![0u8; 2_000_000]).unwrap();
        fs::write(root.join("notes.md"), b"hello").unwrap();

        let report = StorageIntelligence::analyze(root, 10_000).unwrap();
        assert_eq!(report.total_files, 2);
        assert_eq!(report.empty_folders.len(), 1);
        assert!(report.file_types.iter().any(|t| t.category == "Videos"));
        assert_eq!(report.largest_files.len(), 1);
        assert_eq!(report.largest_files[0].name, "movie.mkv");
    }

    #[test]
    fn test_compare_folders_identifies_common_and_unique_files() {
        let tmp = tempfile::tempdir().unwrap();
        let left = tmp.path().join("left");
        let right = tmp.path().join("right");
        fs::create_dir_all(&left).unwrap();
        fs::create_dir_all(&right).unwrap();
        fs::write(left.join("shared.txt"), b"123").unwrap();
        fs::write(left.join("left_only.txt"), b"12345").unwrap();
        fs::write(right.join("shared.txt"), b"123").unwrap();

        let cmp = StorageIntelligence::compare_folders(&left, &right, 1000).unwrap();
        assert_eq!(cmp.common_relative_count, 1);
        assert_eq!(cmp.only_in_left_count, 1);
        assert_eq!(cmp.only_in_right_count, 0);
    }
}

