use crate::catalog::SpaceHogAdvisor;
use cleora_platform::{ToolRunner, VolumeInfo, VolumeProvider};
use cleora_policy::ProtectedPathEngine;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReservePolicy {
    pub min_free_percent: u8,
    pub min_free_bytes: u64,
    pub allow_removable_destinations: bool,
}

impl Default for ReservePolicy {
    fn default() -> Self {
        Self {
            min_free_percent: 15,
            min_free_bytes: 10 * 1_073_741_824, // 10 GiB
            allow_removable_destinations: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum StorageClassification {
    SafeToRelocate,
    RelocateWithAwareness,
    KeepInCurrentLocation,
    Protected,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KnownUserFolder {
    pub id: String,
    pub name: String,
    pub path: String,
    pub exists: bool,
    pub is_symlink: bool,
    pub is_on_system_drive: bool,
    pub enclosing_mount: String,
    pub size_bytes: u64,
    pub file_count: usize,
    pub largest_file_name: Option<String>,
    pub largest_file_bytes: u64,
    pub classification: StorageClassification,
    pub classification_reason: String,
    pub usage_profile: String, // "media", "general", "developer", "downloads"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DriveSuitability {
    pub volume: VolumeInfo,
    pub used_bytes: u64,
    pub free_percent: u8,
    pub suitability_score: u8,
    pub suitability_tier: String, // "Ideal", "Suitable", "Caution", "Not Recommended"
    pub recommended_for: Vec<String>,
    pub warnings: Vec<String>,
    pub is_system_drive: bool,
    pub meets_reserve_policy: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SmartPlacementRecommendation {
    pub id: String,
    pub folder_name: String,
    pub current_location: String,
    pub proposed_destination: String,
    pub target_drive_name: String,
    pub target_storage_type: String,
    pub data_size_bytes: u64,
    pub expected_dest_free_after_bytes: u64,
    pub expected_dest_free_percent: u8,
    pub reason: String,
    pub risks: Vec<String>,
    pub required_user_action: String,
    pub recovery_available: bool,
    pub classification: StorageClassification,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SmartDriveReport {
    pub generated_at: String,
    pub policy: ReservePolicy,
    pub system_drive_mount: String,
    pub system_drive_free_percent: u8,
    pub system_drive_low_space: bool,
    pub drives: Vec<DriveSuitability>,
    pub user_folders: Vec<KnownUserFolder>,
    pub recommendations: Vec<SmartPlacementRecommendation>,
    pub total_relocatable_bytes: u64,
}

pub struct SmartDriveAdvisor;

impl SmartDriveAdvisor {
    pub fn analyze(policy: Option<ReservePolicy>) -> SmartDriveReport {
        let policy = policy.unwrap_or_default();
        let volumes = VolumeProvider::list_volumes();
        let home = ToolRunner::home_dir();
        Self::analyze_with_inputs(&home, &volumes, policy)
    }

    pub fn analyze_with_inputs(
        home: &Path,
        volumes: &[VolumeInfo],
        policy: ReservePolicy,
    ) -> SmartDriveReport {
        let system_mount = Self::detect_system_mount(home, volumes);
        let drives: Vec<DriveSuitability> = volumes
            .iter()
            .map(|v| Self::score_drive(v, v.mount_point == system_mount, &policy))
            .collect();

        let sys_drive = drives.iter().find(|d| d.is_system_drive);
        let system_drive_free_percent = sys_drive.map(|d| d.free_percent).unwrap_or(100);
        let system_drive_low_space = system_drive_free_percent <= policy.min_free_percent;

        let user_folders = Self::detect_known_user_folders(home, volumes, &system_mount);

        let mut recommendations = Vec::new();
        for folder in &user_folders {
            if !folder.exists
                || folder.is_symlink
                || !folder.is_on_system_drive
                || folder.size_bytes < 50_000_000
                || matches!(
                    folder.classification,
                    StorageClassification::Protected | StorageClassification::KeepInCurrentLocation
                )
            {
                continue;
            }

            if let Some((best_drive, free_after, free_pct_after)) =
                Self::pick_best_destination(&drives, folder, &policy)
            {
                let dest_path = Path::new(&best_drive.volume.mount_point)
                    .join("CleoraRelocated")
                    .join(&folder.name);

                let mut risks = Vec::new();
                if best_drive.volume.is_removable {
                    risks.push(
                        "Destination is removable storage; folder becomes unavailable if disconnected."
                            .to_string(),
                    );
                }
                if folder.classification == StorageClassification::RelocateWithAwareness {
                    risks.push(
                        "Active apps or sync clients referencing this folder should be closed before relocating."
                            .to_string(),
                    );
                }
                if best_drive.volume.storage_type == "Unknown" {
                    risks.push(
                        "Storage hardware type could not be verified by the operating system."
                            .to_string(),
                    );
                }

                let reason = format!(
                    "{} holds {} on your system drive ({}). {} ({}) has {} available and will retain {}% free space after relocation.",
                    folder.name,
                    Self::fmt_gb(folder.size_bytes),
                    system_mount,
                    best_drive.volume.display_name,
                    best_drive.volume.storage_type,
                    Self::fmt_gb(best_drive.volume.available_bytes),
                    free_pct_after
                );

                recommendations.push(SmartPlacementRecommendation {
                    id: format!("relocate-{}", folder.id),
                    folder_name: folder.name.clone(),
                    current_location: folder.path.clone(),
                    proposed_destination: dest_path.to_string_lossy().to_string(),
                    target_drive_name: best_drive.volume.display_name.clone(),
                    target_storage_type: best_drive.volume.storage_type.clone(),
                    data_size_bytes: folder.size_bytes,
                    expected_dest_free_after_bytes: free_after,
                    expected_dest_free_percent: free_pct_after,
                    reason,
                    risks,
                    required_user_action: "Review destination and confirm relocation in Smart Relocation Center".to_string(),
                    recovery_available: true,
                    classification: folder.classification.clone(),
                });
            }
        }

        recommendations.sort_by_key(|r| std::cmp::Reverse(r.data_size_bytes));
        let total_relocatable_bytes = recommendations.iter().map(|r| r.data_size_bytes).sum();

        SmartDriveReport {
            generated_at: chrono::Utc::now().to_rfc3339(),
            policy,
            system_drive_mount: system_mount,
            system_drive_free_percent,
            system_drive_low_space,
            drives,
            user_folders,
            recommendations,
            total_relocatable_bytes,
        }
    }

    fn detect_system_mount(home: &Path, volumes: &[VolumeInfo]) -> String {
        let home_str = home.to_string_lossy();
        if let Some(v) = volumes
            .iter()
            .filter(|v| home_str.starts_with(&v.mount_point))
            .max_by_key(|v| v.mount_point.len())
        {
            return v.mount_point.clone();
        }
        volumes
            .first()
            .map(|v| v.mount_point.clone())
            .unwrap_or_else(|| "/".to_string())
    }

    pub fn score_drive(
        vol: &VolumeInfo,
        is_system_drive: bool,
        policy: &ReservePolicy,
    ) -> DriveSuitability {
        let used_bytes = if vol.used_bytes > 0 {
            vol.used_bytes
        } else {
            vol.capacity_bytes.saturating_sub(vol.available_bytes)
        };
        let usable_total = used_bytes.saturating_add(vol.available_bytes);
        let free_percent = if usable_total > 0 {
            ((vol.available_bytes as f64 / usable_total as f64) * 100.0).round() as u8
        } else if vol.capacity_bytes > 0 {
            ((vol.available_bytes as f64 / vol.capacity_bytes as f64) * 100.0).round() as u8
        } else {
            0
        };

        let meets_reserve = !vol.is_read_only
            && free_percent >= policy.min_free_percent
            && vol.available_bytes >= policy.min_free_bytes;

        let mut score: i32 = 50;
        let mut warnings = Vec::new();
        let mut recommended_for = Vec::new();

        if vol.is_read_only {
            score = 0;
            warnings.push("Volume is mounted read only and cannot accept relocated data.".into());
        } else if vol.is_network {
            score -= 25;
            warnings.push("Network drive availability depends on network connectivity.".into());
            recommended_for.push("Manual backups and shared archives".into());
        } else if vol.is_removable {
            score -= 20;
            warnings.push(
                "Removable drive: not recommended for permanent system or active app folders."
                    .into(),
            );
            recommended_for.push("Portable transfers and offline media backups".into());
        }

        if !vol.is_read_only && !vol.is_network {
            match vol.storage_type.as_str() {
                "NVMe SSD" | "SATA SSD" | "Internal SSD" => {
                    score += 30;
                    recommended_for.push("Active projects and development SDKs".into());
                    recommended_for.push("Frequently accessed documents and apps".into());
                }
                "External SSD" => {
                    score += 15;
                    recommended_for.push("Portable active data and user selected archives".into());
                }
                "Internal HDD" => {
                    score += 20;
                    recommended_for.push("Videos, movies, music, and photo libraries".into());
                    recommended_for.push("Old installers, backups, and cold archives".into());
                }
                "External HDD" => {
                    score += 5;
                    recommended_for.push("Cold backups and large media archives".into());
                }
                "USB Flash Drive" | "SD Card" => {
                    score -= 10;
                    recommended_for.push("Temporary file transfers only".into());
                }
                _ => {
                    warnings.push(
                        "Hardware type is Unknown; avoiding unverified performance claims.".into(),
                    );
                    recommended_for.push("General storage subject to user review".into());
                }
            }
        }

        if free_percent >= 40 {
            score += 20;
        } else if free_percent >= 20 {
            score += 10;
        } else if free_percent < policy.min_free_percent {
            score -= 25;
            warnings.push(format!(
                "Free space ({free_percent}%) is below the {}% reserve policy.",
                policy.min_free_percent
            ));
        }

        if is_system_drive {
            score -= 15;
        }

        let final_score = score.clamp(0, 100) as u8;
        let suitability_tier = if vol.is_read_only || vol.is_network {
            "Not Recommended"
        } else if vol.is_removable && !policy.allow_removable_destinations {
            "Caution"
        } else if final_score >= 75 && meets_reserve {
            "Ideal"
        } else if final_score >= 50 && meets_reserve {
            "Suitable"
        } else {
            "Caution"
        }
        .to_string();

        DriveSuitability {
            volume: vol.clone(),
            used_bytes,
            free_percent,
            suitability_score: final_score,
            suitability_tier,
            recommended_for,
            warnings,
            is_system_drive,
            meets_reserve_policy: meets_reserve,
        }
    }

    fn pick_best_destination<'a>(
        drives: &'a [DriveSuitability],
        folder: &KnownUserFolder,
        policy: &ReservePolicy,
    ) -> Option<(&'a DriveSuitability, u64, u8)> {
        let mut best: Option<(&DriveSuitability, i32, u64, u8)> = None;

        for d in drives {
            if d.is_system_drive
                || d.volume.mount_point == folder.enclosing_mount
                || d.volume.is_read_only
                || d.volume.is_network
            {
                continue;
            }
            if d.volume.is_removable && !policy.allow_removable_destinations {
                continue;
            }
            if d.volume.available_bytes <= folder.size_bytes {
                continue;
            }

            let free_after = d.volume.available_bytes - folder.size_bytes;
            let free_pct_after = if d.volume.capacity_bytes > 0 {
                ((free_after as f64 / d.volume.capacity_bytes as f64) * 100.0).round() as u8
            } else {
                0
            };

            if free_after < policy.min_free_bytes || free_pct_after < policy.min_free_percent {
                continue;
            }

            let mut rank = d.suitability_score as i32;
            let is_ssd = d.volume.storage_type.contains("SSD");
            let is_hdd = d.volume.storage_type.contains("HDD");

            if (folder.usage_profile == "media" && is_hdd)
                || (folder.usage_profile == "developer" && is_ssd)
            {
                rank += 15;
            }

            if best.is_none_or(|(_, best_rank, _, _)| rank > best_rank) {
                best = Some((d, rank, free_after, free_pct_after));
            }
        }

        best.map(|(d, _, fa, fp)| (d, fa, fp))
    }

    fn detect_known_user_folders(
        home: &Path,
        volumes: &[VolumeInfo],
        system_mount: &str,
    ) -> Vec<KnownUserFolder> {
        #[cfg_attr(not(target_os = "linux"), allow(unused_mut))]
        let mut xdg_overrides: HashMap<String, PathBuf> = HashMap::new();
        #[cfg(target_os = "linux")]
        {
            let user_dirs_file = home.join(".config/user-dirs.dirs");
            if let Ok(content) = fs::read_to_string(&user_dirs_file) {
                for line in content.lines() {
                    let trimmed = line.trim();
                    if trimmed.starts_with('#') || !trimmed.contains('=') {
                        continue;
                    }
                    if let Some((k, v)) = trimmed.split_once('=') {
                        let raw_val = v.trim().trim_matches('"');
                        let resolved = raw_val
                            .replace("$HOME", home.to_string_lossy().as_ref());
                        xdg_overrides.insert(k.trim().to_string(), PathBuf::from(resolved));
                    }
                }
            }
        }

        let specs: Vec<(&str, &str, Option<&str>, &str)> = vec![
            ("videos", "Videos", Some("XDG_VIDEOS_DIR"), "media"),
            ("pictures", "Pictures", Some("XDG_PICTURES_DIR"), "media"),
            ("music", "Music", Some("XDG_MUSIC_DIR"), "media"),
            ("downloads", "Downloads", Some("XDG_DOWNLOAD_DIR"), "downloads"),
            ("documents", "Documents", Some("XDG_DOCUMENTS_DIR"), "general"),
            ("desktop", "Desktop", Some("XDG_DESKTOP_DIR"), "general"),
            ("android-sdk", "Android", None, "developer"),
            ("gradle-cache", ".gradle", None, "developer"),
        ];

        let mut out = Vec::new();
        for (id, default_name, xdg_key, usage_profile) in specs {
            let folder_path = xdg_key
                .and_then(|k| xdg_overrides.get(k).cloned())
                .unwrap_or_else(|| home.join(default_name));

            let exists = folder_path.exists();
            let is_symlink = fs::symlink_metadata(&folder_path)
                .map(|m| m.file_type().is_symlink())
                .unwrap_or(false);

            let path_str = folder_path.to_string_lossy().to_string();
            let resolved_target = if is_symlink && exists {
                fs::canonicalize(&folder_path).ok()
            } else {
                None
            };
            let mount_probe_str = resolved_target
                .as_ref()
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_else(|| path_str.clone());
            let enclosing_mount = volumes
                .iter()
                .filter(|v| mount_probe_str.starts_with(&v.mount_point))
                .max_by_key(|v| v.mount_point.len())
                .map(|v| v.mount_point.clone())
                .unwrap_or_else(|| system_mount.to_string());

            let is_on_system_drive = enclosing_mount == system_mount;

            let (size_bytes, file_count, largest_file_name, largest_file_bytes) = if exists {
                let target_to_walk = resolved_target.as_deref().unwrap_or(&folder_path);
                Self::inspect_folder_summary(target_to_walk, 40_000)
            } else {
                (0, 0, None, 0)
            };

            let (classification, classification_reason) = if ProtectedPathEngine::is_protected(&folder_path) {
                (
                    StorageClassification::Protected,
                    "Protected system or credential path.".to_string(),
                )
            } else if is_symlink && !is_on_system_drive {
                (
                    StorageClassification::KeepInCurrentLocation,
                    format!(
                        "Already linked and offloaded to {enclosing_mount} ({mount_probe_str}). Not consuming space on your system drive."
                    ),
                )
            } else if usage_profile == "media" || usage_profile == "downloads" {
                (
                    StorageClassification::SafeToRelocate,
                    format!(
                        "{default_name} primarily contains user media, archives, or installers that can safely live on a secondary drive."
                    ),
                )
            } else {
                (
                    StorageClassification::RelocateWithAwareness,
                    format!(
                        "{default_name} may be referenced by active apps, IDEs, or sync tools; verify before relocating."
                    ),
                )
            };

            out.push(KnownUserFolder {
                id: id.to_string(),
                name: default_name.trim_start_matches('.').to_string(),
                path: path_str,
                exists,
                is_symlink,
                is_on_system_drive,
                enclosing_mount,
                size_bytes,
                file_count,
                largest_file_name,
                largest_file_bytes,
                classification,
                classification_reason,
                usage_profile: usage_profile.to_string(),
            });
        }

        // Also incorporate SpaceHogAdvisor size calculation sanity
        let _ = SpaceHogAdvisor::home_dir();
        out.sort_by_key(|f| std::cmp::Reverse(f.size_bytes));
        out
    }

    fn inspect_folder_summary(
        path: &Path,
        max_entries: usize,
    ) -> (u64, usize, Option<String>, u64) {
        let mut total_bytes = 0u64;
        let mut file_count = 0usize;
        let mut largest_name: Option<String> = None;
        let mut largest_bytes = 0u64;

        for (idx, entry) in WalkDir::new(path)
            .follow_links(false)
            .into_iter()
            .flatten()
            .enumerate()
        {
            if idx >= max_entries {
                break;
            }
            if entry.file_type().is_file()
                && let Ok(meta) = entry.metadata()
            {
                let sz = meta.len();
                total_bytes += sz;
                file_count += 1;
                if sz > largest_bytes {
                    largest_bytes = sz;
                    largest_name = Some(entry.file_name().to_string_lossy().to_string());
                }
            }
        }

        (total_bytes, file_count, largest_name, largest_bytes)
    }

    fn fmt_gb(bytes: u64) -> String {
        format!("{:.1} GB", (bytes as f64) / 1_000_000_000.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mock_volume(
        mount: &str,
        storage_type: &str,
        cap_gb: u64,
        avail_gb: u64,
        removable: bool,
    ) -> VolumeInfo {
        VolumeInfo {
            id: mount.to_string(),
            display_name: mount.to_string(),
            mount_point: mount.to_string(),
            fs_type: "ext4".to_string(),
            capacity_bytes: cap_gb * 1_073_741_824,
            used_bytes: cap_gb.saturating_sub(avail_gb) * 1_073_741_824,
            available_bytes: avail_gb * 1_073_741_824,
            is_removable: removable,
            is_network: false,
            storage_type: storage_type.to_string(),
            device_model: None,
            bus_type: None,
            is_read_only: false,
            parent_disk: None,
        }
    }

    #[test]
    fn test_reserve_policy_blocks_full_destination() {
        let policy = ReservePolicy {
            min_free_percent: 20,
            min_free_bytes: 10 * 1_073_741_824,
            allow_removable_destinations: false,
        };
        let low_drive = mock_volume("/mnt/almost_full", "Internal HDD", 100, 12, false);
        let scored = SmartDriveAdvisor::score_drive(&low_drive, false, &policy);
        assert!(!scored.meets_reserve_policy);
        assert_eq!(scored.suitability_tier, "Caution");
    }

    #[test]
    fn test_removable_usb_is_not_recommended_by_default() {
        let tmp = tempfile::tempdir().unwrap();
        let home = tmp.path();
        let videos = home.join("Videos");
        fs::create_dir_all(&videos).unwrap();
        fs::write(videos.join("movie.mkv"), vec![0u8; 60_000_000]).unwrap();

        let sys_mount = home.to_string_lossy().to_string();
        let vols = vec![
            mock_volume(&sys_mount, "NVMe SSD", 120, 10, false),
            mock_volume("/media/usb_stick", "USB Flash Drive", 256, 200, true),
        ];

        let report = SmartDriveAdvisor::analyze_with_inputs(home, &vols, ReservePolicy::default());
        assert!(
            report.recommendations.is_empty(),
            "Should never recommend removable USB drive by default"
        );
    }

    #[test]
    fn test_recommends_internal_hdd_for_media_when_reserve_met() {
        let tmp = tempfile::tempdir().unwrap();
        let home = tmp.path();
        let videos = home.join("Videos");
        fs::create_dir_all(&videos).unwrap();
        fs::write(videos.join("movie.mkv"), vec![0u8; 60_000_000]).unwrap();

        let sys_mount = home.to_string_lossy().to_string();
        let vols = vec![
            mock_volume(&sys_mount, "NVMe SSD", 120, 10, false),
            mock_volume("/mnt/hdd", "Internal HDD", 1000, 700, false),
        ];

        let report = SmartDriveAdvisor::analyze_with_inputs(home, &vols, ReservePolicy::default());
        assert_eq!(report.recommendations.len(), 1);
        assert_eq!(report.recommendations[0].folder_name, "Videos");
        assert_eq!(report.recommendations[0].target_storage_type, "Internal HDD");
        assert_eq!(
            report.recommendations[0].classification,
            StorageClassification::SafeToRelocate
        );
    }
}

