use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VolumeInfo {
    pub id: String,
    pub display_name: String,
    pub mount_point: String,
    pub fs_type: String,
    pub capacity_bytes: u64,
    pub available_bytes: u64,
    pub is_removable: bool,
    pub is_network: bool,
}

pub struct VolumeProvider;

impl VolumeProvider {
    pub fn list_volumes() -> Vec<VolumeInfo> {
        #[cfg(target_os = "linux")]
        {
            Self::list_linux_volumes()
        }
        #[cfg(target_os = "windows")]
        {
            Self::list_windows_volumes()
        }
        #[cfg(target_os = "macos")]
        {
            Self::list_macos_volumes()
        }
        #[cfg(not(any(target_os = "linux", target_os = "windows", target_os = "macos")))]
        {
            vec![]
        }
    }

    #[cfg(target_os = "linux")]
    fn list_linux_volumes() -> Vec<VolumeInfo> {
        use std::fs;
        let mut volumes = Vec::new();
        let content = match fs::read_to_string("/proc/mounts") {
            Ok(c) => c,
            Err(_) => return volumes,
        };

        let physical_fs = ["ext4", "ext3", "ext2", "btrfs", "xfs", "vfat", "ntfs", "fuseblk", "zfs", "f2fs"];

        for line in content.lines() {
            let parts: Vec<&str> = line.split_whitespace().collect();
            if parts.len() >= 3 {
                let device = parts[0];
                let mount = parts[1];
                let fs_type = parts[2];

                if physical_fs.contains(&fs_type) && device.starts_with('/') {
                    let (capacity, available) = Self::get_fs_space(mount).unwrap_or((0, 0));
                    if capacity > 0 {
                        volumes.push(VolumeInfo {
                            id: mount.to_string(),
                            display_name: if mount == "/" { "System Root (/)".into() } else { format!("{mount} ({fs_type})") },
                            mount_point: mount.to_string(),
                            fs_type: fs_type.to_string(),
                            capacity_bytes: capacity,
                            available_bytes: available,
                            is_removable: mount.starts_with("/media") || mount.starts_with("/run/media"),
                            is_network: fs_type == "nfs" || fs_type == "cifs",
                        });
                    }
                }
            }
        }

        // Deduplicate by mount_point
        volumes.sort_by(|a, b| a.mount_point.cmp(&b.mount_point));
        volumes.dedup_by(|a, b| a.mount_point == b.mount_point);
        volumes
    }

    #[cfg(target_os = "linux")]
    fn get_fs_space(mount: &str) -> Option<(u64, u64)> {
        use std::ffi::CString;
        let c_mount = CString::new(mount).ok()?;
        unsafe {
            let mut stat: libc::statvfs = std::mem::zeroed();
            if libc::statvfs(c_mount.as_ptr(), &mut stat) == 0 {
                let block_size = stat.f_frsize as u64;
                let capacity = (stat.f_blocks as u64) * block_size;
                let available = (stat.f_bavail as u64) * block_size;
                Some((capacity, available))
            } else {
                None
            }
        }
    }

    #[cfg(target_os = "windows")]
    fn list_windows_volumes() -> Vec<VolumeInfo> {
        // Fallback placeholder for Windows compilation
        vec![VolumeInfo {
            id: "C:".into(),
            display_name: "Local Disk (C:)".into(),
            mount_point: "C:\\".into(),
            fs_type: "NTFS".into(),
            capacity_bytes: 512_000_000_000,
            available_bytes: 128_000_000_000,
            is_removable: false,
            is_network: false,
        }]
    }

    #[cfg(target_os = "macos")]
    fn list_macos_volumes() -> Vec<VolumeInfo> {
        // Fallback placeholder for macOS compilation
        vec![VolumeInfo {
            id: "/".into(),
            display_name: "Macintosh HD".into(),
            mount_point: "/".into(),
            fs_type: "APFS".into(),
            capacity_bytes: 512_000_000_000,
            available_bytes: 150_000_000_000,
            is_removable: false,
            is_network: false,
        }]
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_list_volumes_returns_non_empty_on_supported_os() {
        let vols = VolumeProvider::list_volumes();
        assert!(!vols.is_empty(), "Should enumerate at least one volume");
    }
}

