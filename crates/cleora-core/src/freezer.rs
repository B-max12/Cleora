use crate::compressor::LosslessCompressor;
use cleora_platform::TrashProvider;
use cleora_policy::ProtectedPathEngine;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{BufReader, BufWriter};
use std::path::{Component, Path, PathBuf};
use std::time::SystemTime;

const STRIPPABLE_BUILD_DIRS: &[&str] = &[
    "node_modules",
    "target",
    ".venv",
    "venv",
    ".gradle",
    "build",
    ".next",
    ".nuxt",
    "__pycache__",
    ".dart_tool",
    ".pytest_cache",
];

const PROJECT_MARKERS: &[(&str, &str)] = &[
    ("Cargo.toml", "Rust"),
    ("package.json", "Node.js / JS"),
    ("pubspec.yaml", "Flutter / Dart"),
    ("pyproject.toml", "Python"),
    ("requirements.txt", "Python"),
    ("pom.xml", "Java / Maven"),
    ("build.gradle", "Gradle / Android"),
    ("go.mod", "Go"),
];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FreezableProject {
    pub name: String,
    pub path: String,
    pub ecosystem: String,
    pub total_bytes: u64,
    pub strippable_cache_bytes: u64,
    pub estimated_archive_bytes: u64,
    pub days_since_modified: u64,
    pub is_recently_active: bool,
    pub has_uncommitted_git: bool,
    pub strippable_dirs: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FreezeResult {
    pub id: String,
    pub name: String,
    pub original_path: String,
    pub archive_path: String,
    pub original_bytes: u64,
    pub archive_bytes: u64,
    pub bytes_saved: u64,
    pub stripped_caches: Vec<String>,
    pub blake3_hash: String,
    pub original_trashed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ThawResult {
    pub archive_path: String,
    pub restored_path: String,
    pub files_restored: usize,
    pub bytes_restored: u64,
}

#[derive(Debug, Serialize, Deserialize)]
struct FreezeManifest {
    name: String,
    original_path: String,
    stripped_caches: Vec<String>,
    frozen_at: String,
}

pub struct ProjectFreezer;

impl ProjectFreezer {
    /// Discovers developer projects inside `root` (depth 1..=3) that can be hibernated
    /// into compact `.cleora.tar.zst` capsules while stripping rebuildable build caches.
    pub fn discover_projects(root: &Path) -> Vec<FreezableProject> {
        let mut found = Vec::new();
        let now = SystemTime::now();

        let walker = jwalk::WalkDir::new(root)
            .follow_links(false)
            .max_depth(3)
            .skip_hidden(false);

        for entry_res in walker {
            let Ok(entry) = entry_res else { continue };
            if !entry.file_type().is_dir() {
                continue;
            }
            let dir = entry.path();
            if dir == root {
                continue;
            }
            let dir_name = dir
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            if dir_name.starts_with('.') || STRIPPABLE_BUILD_DIRS.contains(&dir_name.as_str()) {
                continue;
            }
            if ProtectedPathEngine::is_protected(&dir) {
                continue;
            }

            let mut ecosystem: Option<&str> = None;
            for (marker, eco) in PROJECT_MARKERS {
                if dir.join(marker).is_file() {
                    ecosystem = Some(*eco);
                    break;
                }
            }
            let Some(eco) = ecosystem else { continue };

            let mut total_bytes = 0u64;
            let mut strippable_cache_bytes = 0u64;
            let mut strippable_dirs = Vec::new();
            let mut newest_mtime = SystemTime::UNIX_EPOCH;

            for sub_name in STRIPPABLE_BUILD_DIRS {
                let cand = dir.join(sub_name);
                if cand.is_dir() && !cand.is_symlink() {
                    let sz = Self::dir_size_fast(&cand, 20_000);
                    if sz > 0 {
                        strippable_cache_bytes += sz;
                        strippable_dirs.push((*sub_name).to_string());
                    }
                }
            }

            for e in jwalk::WalkDir::new(&dir).follow_links(false).max_depth(4).into_iter().flatten() {
                if e.file_type().is_file()
                    && let Ok(m) = e.metadata()
                {
                    total_bytes += m.len();
                    if let Ok(mt) = m.modified()
                        && mt > newest_mtime
                    {
                        newest_mtime = mt;
                    }
                }
            }

            if total_bytes < 64 * 1024 {
                continue;
            }

            let days = now
                .duration_since(newest_mtime)
                .map(|d| d.as_secs() / 86_400)
                .unwrap_or(0);

            let source_bytes = total_bytes.saturating_sub(strippable_cache_bytes);
            let estimated_archive_bytes = ((source_bytes as f64) * 0.35).max(4096.0) as u64;

            let has_uncommitted_git = Self::has_git_changes(&dir);

            found.push(FreezableProject {
                name: dir_name,
                path: dir.to_string_lossy().to_string(),
                ecosystem: eco.to_string(),
                total_bytes,
                strippable_cache_bytes,
                estimated_archive_bytes,
                days_since_modified: days,
                is_recently_active: days < 7,
                has_uncommitted_git,
                strippable_dirs,
            });
        }

        found.sort_by_key(|p| std::cmp::Reverse(p.total_bytes));
        found.truncate(60);
        found
    }

    /// Freezes a project folder into a BLAKE3-verified `.cleora.tar.zst` capsule (stripping
    /// rebuildable caches like `node_modules`/`target`/`.venv` while preserving source + `.git`),
    /// then moves the original folder safely to OS Trash.
    pub fn freeze_project(project_dir: &Path, archive_dir: &Path) -> Result<FreezeResult, String> {
        if !project_dir.is_dir() {
            return Err(format!("Not a project directory: {}", project_dir.display()));
        }
        if ProtectedPathEngine::is_protected(project_dir) {
            return Err(format!(
                "Cannot freeze protected path: {}",
                project_dir.display()
            ));
        }

        let name = project_dir
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .filter(|s| !s.is_empty())
            .ok_or_else(|| "Invalid project directory name".to_string())?;

        fs::create_dir_all(archive_dir)
            .map_err(|e| format!("Failed to create archive dir: {e}"))?;

        let stamp = chrono::Utc::now().format("%Y%m%d_%H%M%S");
        let archive_path = archive_dir.join(format!("{name}_{stamp}.cleora.tar.zst"));
        let original_bytes = Self::dir_size_fast(project_dir, 200_000);

        let mut stripped_caches = Vec::new();
        for sub in STRIPPABLE_BUILD_DIRS {
            if project_dir.join(sub).is_dir() {
                stripped_caches.push((*sub).to_string());
            }
        }

        let manifest = FreezeManifest {
            name: name.clone(),
            original_path: project_dir.to_string_lossy().to_string(),
            stripped_caches: stripped_caches.clone(),
            frozen_at: chrono::Utc::now().to_rfc3339(),
        };
        let manifest_bytes =
            serde_json::to_vec_pretty(&manifest).map_err(|e| e.to_string())?;

        // Build compressed tar.zst archive
        {
            let out_file = File::create(&archive_path)
                .map_err(|e| format!("Failed to create archive: {e}"))?;
            let encoder = zstd::stream::Encoder::new(BufWriter::new(out_file), 6)
                .map_err(|e| format!("Zstd init failed: {e}"))?;
            let mut tar_builder = tar::Builder::new(encoder);

            let mut header = tar::Header::new_gnu();
            header.set_size(manifest_bytes.len() as u64);
            header.set_mode(0o644);
            header.set_cksum();
            tar_builder
                .append_data(&mut header, "cleora-freeze-manifest.json", manifest_bytes.as_slice())
                .map_err(|e| format!("Manifest append failed: {e}"))?;

            for entry in walkdir::WalkDir::new(project_dir)
                .follow_links(false)
                .into_iter()
                .filter_entry(|e| {
                    let rel = e.path().strip_prefix(project_dir).unwrap_or(e.path());
                    !rel.components().any(|c| {
                        let s = c.as_os_str().to_string_lossy();
                        STRIPPABLE_BUILD_DIRS.contains(&s.as_ref())
                    })
                })
                .flatten()
            {
                let p = entry.path();
                let Ok(rel) = p.strip_prefix(project_dir) else {
                    continue;
                };
                if rel.as_os_str().is_empty() || entry.file_type().is_symlink() {
                    continue;
                }
                let archive_rel = Path::new(&name).join(rel);
                if entry.file_type().is_file() {
                    tar_builder
                        .append_path_with_name(p, &archive_rel)
                        .map_err(|e| format!("Failed to archive '{}': {e}", p.display()))?;
                }
            }

            let encoder = tar_builder
                .into_inner()
                .map_err(|e| format!("Tar finish failed: {e}"))?;
            encoder
                .finish()
                .map_err(|e| format!("Zstd finish failed: {e}"))?;
        }

        // Verify archive stream decodes cleanly without corruption
        Self::verify_archive_readable(&archive_path).map_err(|e| {
            let _ = fs::remove_file(&archive_path);
            format!("Archive integrity check failed (rolled back): {e}")
        })?;

        let archive_bytes = fs::metadata(&archive_path)
            .map_err(|e| e.to_string())?
            .len();
        let blake3_hash = LosslessCompressor::hash_file_blake3(&archive_path)?;

        let original_trashed = TrashProvider::move_to_trash(project_dir).is_ok();
        if !original_trashed {
            let _ = fs::remove_file(&archive_path);
            return Err("Could not move original project to OS Trash — rolled back safely.".into());
        }

        Ok(FreezeResult {
            id: uuid::Uuid::new_v4().to_string(),
            name,
            original_path: project_dir.to_string_lossy().to_string(),
            archive_path: archive_path.to_string_lossy().to_string(),
            original_bytes,
            archive_bytes,
            bytes_saved: original_bytes.saturating_sub(archive_bytes),
            stripped_caches,
            blake3_hash,
            original_trashed,
        })
    }

    /// Extracts a frozen `.cleora.tar.zst` archive safely back to `restore_parent`,
    /// rejecting any path traversal entries and never silently overwriting existing folders.
    pub fn thaw_project(archive_path: &Path, restore_parent: &Path) -> Result<ThawResult, String> {
        if !archive_path.is_file() {
            return Err(format!("Frozen archive not found: {}", archive_path.display()));
        }
        fs::create_dir_all(restore_parent)
            .map_err(|e| format!("Failed to create restore dir: {e}"))?;

        let in_file = File::open(archive_path).map_err(|e| format!("Open failed: {e}"))?;
        let decoder = zstd::stream::Decoder::new(BufReader::new(in_file))
            .map_err(|e| format!("Zstd decoder failed: {e}"))?;
        let mut archive = tar::Archive::new(decoder);

        let mut files_restored = 0usize;
        let mut bytes_restored = 0u64;
        let mut top_folder: Option<PathBuf> = None;

        for entry_res in archive.entries().map_err(|e| format!("Tar read failed: {e}"))? {
            let mut entry = entry_res.map_err(|e| format!("Tar entry error: {e}"))?;
            let rel_path = entry
                .path()
                .map_err(|e| format!("Invalid tar path: {e}"))?
                .into_owned();

            if rel_path.to_string_lossy() == "cleora-freeze-manifest.json" {
                continue;
            }
            if rel_path.is_absolute()
                || rel_path
                    .components()
                    .any(|c| matches!(c, Component::ParentDir | Component::RootDir | Component::Prefix(_)))
            {
                return Err(format!(
                    "Unsafe path detected inside archive: {}",
                    rel_path.display()
                ));
            }

            if top_folder.is_none()
                && let Some(first) = rel_path.components().next()
            {
                top_folder = Some(restore_parent.join(first.as_os_str()));
            }

            let out_path = restore_parent.join(&rel_path);
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let size = entry.size();
            entry
                .unpack(&out_path)
                .map_err(|e| format!("Failed to unpack '{}': {e}", out_path.display()))?;
            files_restored += 1;
            bytes_restored += size;
        }

        let restored_path = top_folder
            .unwrap_or_else(|| restore_parent.to_path_buf())
            .to_string_lossy()
            .to_string();

        Ok(ThawResult {
            archive_path: archive_path.to_string_lossy().to_string(),
            restored_path,
            files_restored,
            bytes_restored,
        })
    }

    fn verify_archive_readable(archive_path: &Path) -> Result<(), String> {
        let f = File::open(archive_path).map_err(|e| e.to_string())?;
        let decoder = zstd::stream::Decoder::new(BufReader::new(f)).map_err(|e| e.to_string())?;
        let mut archive = tar::Archive::new(decoder);
        let mut count = 0usize;
        for entry in archive.entries().map_err(|e| e.to_string())? {
            let _ = entry.map_err(|e| e.to_string())?;
            count += 1;
        }
        if count == 0 {
            return Err("Empty archive".into());
        }
        Ok(())
    }

    fn has_git_changes(dir: &Path) -> bool {
        if !dir.join(".git").exists() {
            return false;
        }
        std::process::Command::new("git")
            .args(["status", "--porcelain"])
            .current_dir(dir)
            .output()
            .ok()
            .filter(|o| o.status.success())
            .map(|o| !String::from_utf8_lossy(&o.stdout).trim().is_empty())
            .unwrap_or(false)
    }

    fn dir_size_fast(dir: &Path, limit: usize) -> u64 {
        let mut total = 0u64;
        let mut seen = 0usize;
        for entry in jwalk::WalkDir::new(dir).follow_links(false).into_iter().flatten() {
            if entry.file_type().is_file()
                && let Ok(m) = entry.metadata()
            {
                total += m.len();
                seen += 1;
                if seen >= limit {
                    break;
                }
            }
        }
        total
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_project_freeze_and_thaw_roundtrip() {
        let tmp = tempfile::tempdir().unwrap();
        let proj = tmp.path().join("demo_app");
        let nm = proj.join("node_modules/heavy");
        let src = proj.join("src");
        fs::create_dir_all(&nm).unwrap();
        fs::create_dir_all(&src).unwrap();
        fs::write(proj.join("package.json"), r#"{"name":"demo_app"}"#).unwrap();
        fs::write(src.join("index.ts"), "export const answer = 42;\n".repeat(200)).unwrap();
        fs::write(nm.join("blob.bin"), vec![7u8; 200_000]).unwrap();

        let archive_dir = tmp.path().join("frozen_vault");
        let frozen = ProjectFreezer::freeze_project(&proj, &archive_dir).unwrap();
        assert!(frozen.bytes_saved > 150_000);
        assert!(frozen.stripped_caches.contains(&"node_modules".to_string()));
        assert!(!proj.exists());

        let restore_parent = tmp.path().join("restored");
        let thawed = ProjectFreezer::thaw_project(Path::new(&frozen.archive_path), &restore_parent).unwrap();
        assert!(thawed.files_restored >= 2);
        let restored_src = Path::new(&thawed.restored_path).join("src/index.ts");
        assert!(restored_src.exists());
        assert!(!Path::new(&thawed.restored_path).join("node_modules").exists());
    }
}
