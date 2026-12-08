use cleora_db::FolderSnapshotRecord;
#[cfg(target_os = "linux")]
use cleora_platform::ToolRunner;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiModelItem {
    pub id: String,
    pub provider: String, // "Ollama" | "HuggingFace" | "LM Studio" | "PyTorch"
    pub model_name: String,
    pub path: String,
    pub size_bytes: u64,
    pub modified_days_ago: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OrphanJunkItem {
    pub id: String,
    pub kind: String, // "incomplete_download" | "redundant_installer" | "orphaned_app_data" | "wsl_vhdx"
    pub title: String,
    pub path: String,
    pub size_bytes: u64,
    pub explanation: String,
    pub safe_to_trash: bool,
    pub helper_command: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FolderGrowthDelta {
    pub folder_path: String,
    pub folder_name: String,
    pub previous_bytes: u64,
    pub current_bytes: u64,
    pub delta_bytes: i64,
    pub previous_at: String,
    pub current_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeepForensicsReport {
    pub ai_models: Vec<AiModelItem>,
    pub total_ai_model_bytes: u64,
    pub orphan_items: Vec<OrphanJunkItem>,
    pub total_orphan_bytes: u64,
    pub growth_deltas: Vec<FolderGrowthDelta>,
}

pub struct DeepForensics;

impl DeepForensics {
    /// Audits local AI/LLM model caches, abandoned downloads, orphaned Flatpak/app configs,
    /// and Windows WSL2 virtual disks.
    pub fn analyze(
        home: &Path,
        installed_app_names: &[String],
        folder_history: &[FolderSnapshotRecord],
    ) -> DeepForensicsReport {
        let ai_models = Self::detect_ai_models(home);
        let total_ai_model_bytes: u64 = ai_models.iter().map(|m| m.size_bytes).sum();

        let orphan_items = Self::detect_orphan_junk(home, installed_app_names);
        let total_orphan_bytes: u64 = orphan_items.iter().map(|o| o.size_bytes).sum();

        let growth_deltas = Self::compute_growth_deltas(folder_history);

        DeepForensicsReport {
            ai_models,
            total_ai_model_bytes,
            orphan_items,
            total_orphan_bytes,
            growth_deltas,
        }
    }

    /// Measures top-level directories under `home` to record folder-level growth snapshots.
    pub fn sample_home_top_folders(home: &Path) -> Vec<(String, u64)> {
        let mut results = Vec::new();
        let candidates = [
            home.join("Downloads"),
            home.join("Desktop"),
            home.join("Documents"),
            home.join("Videos"),
            home.join("Pictures"),
            home.join(".cache"),
            home.join(".cache/huggingface"),
            home.join(".ollama/models"),
            home.join(".local/share"),
            home.join(".cargo"),
            home.join(".gradle"),
            home.join(".var/app"),
        ];

        for p in candidates {
            if p.is_dir() && !p.is_symlink() {
                let sz = Self::fast_dir_size(&p, 15_000);
                if sz > 0 {
                    results.push((p.to_string_lossy().to_string(), sz));
                }
            }
        }
        results
    }

    pub fn compute_growth_deltas(history: &[FolderSnapshotRecord]) -> Vec<FolderGrowthDelta> {
        let mut by_folder: HashMap<&str, Vec<&FolderSnapshotRecord>> = HashMap::new();
        for rec in history {
            by_folder
                .entry(rec.folder_path.as_str())
                .or_default()
                .push(rec);
        }

        let mut deltas = Vec::new();
        for (folder_path, mut recs) in by_folder {
            recs.sort_by(|a, b| a.recorded_at.cmp(&b.recorded_at));
            if recs.len() < 2 {
                continue;
            }
            let first = recs[0];
            let latest = recs[recs.len() - 1];
            let delta = latest.size_bytes - first.size_bytes;
            if delta == 0 {
                continue;
            }
            let folder_name = Path::new(folder_path)
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| folder_path.to_string());
            deltas.push(FolderGrowthDelta {
                folder_path: folder_path.to_string(),
                folder_name,
                previous_bytes: first.size_bytes.max(0) as u64,
                current_bytes: latest.size_bytes.max(0) as u64,
                delta_bytes: delta,
                previous_at: first.recorded_at.clone(),
                current_at: latest.recorded_at.clone(),
            });
        }

        deltas.sort_by_key(|d| std::cmp::Reverse(d.delta_bytes.unsigned_abs()));
        deltas.truncate(20);
        deltas
    }

    fn detect_ai_models(home: &Path) -> Vec<AiModelItem> {
        let mut models = Vec::new();
        let now = SystemTime::now();

        let roots: Vec<(&str, PathBuf)> = vec![
            ("Ollama", home.join(".ollama/models/blobs")),
            ("HuggingFace", home.join(".cache/huggingface/hub")),
            ("LM Studio", home.join(".cache/lm-studio/models")),
            ("LM Studio", home.join(".lmstudio/models")),
            ("PyTorch", home.join(".cache/torch/hub")),
        ];

        for (provider, root) in roots {
            if !root.is_dir() {
                continue;
            }
            let Ok(entries) = fs::read_dir(&root) else { continue };
            for entry in entries.flatten() {
                let path = entry.path();
                let name = entry.file_name().to_string_lossy().to_string();
                let (size_bytes, mtime) = if path.is_dir() {
                    let sz = Self::fast_dir_size(&path, 20_000);
                    let mt = fs::metadata(&path)
                        .ok()
                        .and_then(|m| m.modified().ok())
                        .unwrap_or(SystemTime::UNIX_EPOCH);
                    (sz, mt)
                } else if let Ok(m) = entry.metadata() {
                    (m.len(), m.modified().unwrap_or(SystemTime::UNIX_EPOCH))
                } else {
                    continue;
                };

                if size_bytes < 10 * 1024 * 1024 {
                    continue;
                }

                let pretty_name = name
                    .strip_prefix("models--")
                    .map(|s| s.replace("--", "/"))
                    .unwrap_or(name);

                let days = now
                    .duration_since(mtime)
                    .map(|d| d.as_secs() / 86_400)
                    .unwrap_or(0);

                models.push(AiModelItem {
                    id: format!("ai-{}", uuid::Uuid::new_v4()),
                    provider: provider.to_string(),
                    model_name: pretty_name,
                    path: path.to_string_lossy().to_string(),
                    size_bytes,
                    modified_days_ago: days,
                });
            }
        }

        models.sort_by_key(|m| std::cmp::Reverse(m.size_bytes));
        models
    }

    fn detect_orphan_junk(home: &Path, installed_app_names: &[String]) -> Vec<OrphanJunkItem> {
        let mut items = Vec::new();
        let now = SystemTime::now();

        // 1. Incomplete downloads & leftover installers in ~/Downloads
        let downloads = home.join("Downloads");
        if downloads.is_dir()
            && let Ok(entries) = fs::read_dir(&downloads)
        {
            for entry in entries.flatten() {
                let path = entry.path();
                if !path.is_file() {
                    continue;
                }
                let Ok(meta) = entry.metadata() else { continue };
                let size = meta.len();
                if size < 1_048_576 {
                    continue;
                }
                let ext = path
                    .extension()
                    .map(|e| e.to_string_lossy().to_lowercase())
                    .unwrap_or_default();
                let name = entry.file_name().to_string_lossy().to_string();
                let days = meta
                    .modified()
                    .ok()
                    .and_then(|m| now.duration_since(m).ok())
                    .map(|d| d.as_secs() / 86_400)
                    .unwrap_or(0);

                if matches!(ext.as_str(), "crdownload" | "part" | "aria2") && days >= 2 {
                    items.push(OrphanJunkItem {
                        id: format!("inc-{}", uuid::Uuid::new_v4()),
                        kind: "incomplete_download".into(),
                        title: format!("Incomplete Download: {name}"),
                        path: path.to_string_lossy().to_string(),
                        size_bytes: size,
                        explanation: format!(
                            "Unfinished browser download untouched for {days} days — safe to move to Trash."
                        ),
                        safe_to_trash: true,
                        helper_command: None,
                    });
                } else if matches!(ext.as_str(), "deb" | "rpm" | "msi" | "dmg") && days >= 7 {
                    items.push(OrphanJunkItem {
                        id: format!("inst-{}", uuid::Uuid::new_v4()),
                        kind: "redundant_installer".into(),
                        title: format!("Old Installer Package: {name}"),
                        path: path.to_string_lossy().to_string(),
                        size_bytes: size,
                        explanation: format!(
                            "Installer archive sitting in Downloads for {days} days — usually unneeded once installed."
                        ),
                        safe_to_trash: true,
                        helper_command: None,
                    });
                }
            }
        }

        // 2. Orphaned Flatpak ~/.var/app/<app-id> data folders on Linux
        #[cfg(target_os = "linux")]
        {
            let flatpak_data = home.join(".var/app");
            if flatpak_data.is_dir() && ToolRunner::has_command("flatpak") {
                let installed_fp: Vec<String> = std::process::Command::new("flatpak")
                    .args(["list", "--app", "--columns=application"])
                    .output()
                    .ok()
                    .filter(|o| o.status.success())
                    .map(|o| {
                        String::from_utf8_lossy(&o.stdout)
                            .lines()
                            .map(|l| l.trim().to_lowercase())
                            .collect()
                    })
                    .unwrap_or_default();

                if !installed_fp.is_empty()
                    && let Ok(entries) = fs::read_dir(&flatpak_data)
                {
                    for entry in entries.flatten() {
                        let path = entry.path();
                        if !path.is_dir() {
                            continue;
                        }
                        let app_id = entry.file_name().to_string_lossy().to_string();
                        if !installed_fp.contains(&app_id.to_lowercase()) {
                            let sz = Self::fast_dir_size(&path, 15_000);
                            if sz >= 5 * 1024 * 1024 {
                                items.push(OrphanJunkItem {
                                    id: format!("fp-orphan-{}", uuid::Uuid::new_v4()),
                                    kind: "orphaned_app_data".into(),
                                    title: format!("Orphaned Flatpak Data: {app_id}"),
                                    path: path.to_string_lossy().to_string(),
                                    size_bytes: sz,
                                    explanation: "Leftover sandbox folder from a Flatpak app that is no longer installed.".into(),
                                    safe_to_trash: true,
                                    helper_command: None,
                                });
                            }
                        }
                    }
                }
            }
        }

        // 3. Windows WSL2 Virtual Disk (ext4.vhdx) Bloat Detector
        #[cfg(target_os = "windows")]
        {
            let _ = installed_app_names;
            if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
                let pkgs = PathBuf::from(local_app).join("Packages");
                if let Ok(entries) = fs::read_dir(&pkgs) {
                    for entry in entries.flatten() {
                        let vhdx = entry.path().join("LocalState").join("ext4.vhdx");
                        if vhdx.is_file()
                            && let Ok(meta) = fs::metadata(&vhdx)
                            && meta.len() >= 1_073_741_824
                        {
                            let vstr = vhdx.to_string_lossy().to_string();
                            items.push(OrphanJunkItem {
                                id: format!("wsl-{}", uuid::Uuid::new_v4()),
                                kind: "wsl_vhdx".into(),
                                title: format!(
                                    "WSL2 Virtual Disk ({})",
                                    entry.file_name().to_string_lossy()
                                ),
                                path: vstr.clone(),
                                size_bytes: meta.len(),
                                explanation: "WSL2 ext4.vhdx disks grow automatically and never shrink until compacted.".into(),
                                safe_to_trash: false,
                                helper_command: Some(format!(
                                    "wsl --shutdown && Optimize-VHD -Path \"{vstr}\" -Mode Full"
                                )),
                            });
                        }
                    }
                }
            }
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = installed_app_names;
        }

        items.sort_by_key(|i| std::cmp::Reverse(i.size_bytes));
        items.truncate(50);
        items
    }

    fn fast_dir_size(dir: &Path, limit: usize) -> u64 {
        let mut total = 0u64;
        let mut count = 0usize;
        for entry in jwalk::WalkDir::new(dir).follow_links(false).into_iter().flatten() {
            if entry.file_type().is_file()
                && let Ok(m) = entry.metadata()
            {
                total += m.len();
                count += 1;
                if count >= limit {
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
    fn test_growth_delta_and_ai_model_detection() {
        let tmp = tempfile::tempdir().unwrap();
        let hf = tmp.path().join(".cache/huggingface/hub/models--meta-llama--Llama-3-8B");
        fs::create_dir_all(&hf).unwrap();
        fs::write(hf.join("weights.bin"), vec![1u8; 11 * 1024 * 1024]).unwrap();

        let history = vec![
            FolderSnapshotRecord {
                id: "1".into(),
                snapshot_id: "s1".into(),
                folder_path: "/home/demo/.ollama/models".into(),
                size_bytes: 1_000_000,
                recorded_at: "2026-12-01T00:00:00Z".into(),
            },
            FolderSnapshotRecord {
                id: "2".into(),
                snapshot_id: "s2".into(),
                folder_path: "/home/demo/.ollama/models".into(),
                size_bytes: 5_000_000,
                recorded_at: "2026-12-08T00:00:00Z".into(),
            },
        ];

        let report = DeepForensics::analyze(tmp.path(), &[], &history);
        assert_eq!(report.ai_models.len(), 1);
        assert_eq!(report.ai_models[0].provider, "HuggingFace");
        assert_eq!(report.ai_models[0].model_name, "meta-llama/Llama-3-8B");
        assert_eq!(report.growth_deltas.len(), 1);
        assert_eq!(report.growth_deltas[0].delta_bytes, 4_000_000);
    }
}
