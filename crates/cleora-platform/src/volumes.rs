use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VolumeInfo {
    pub id: String,
    pub display_name: String,
    pub mount_point: String,
    pub fs_type: String,
    pub capacity_bytes: u64,
    #[serde(default)]
    pub used_bytes: u64,
    pub available_bytes: u64,
    pub is_removable: bool,
    pub is_network: bool,
    pub storage_type: String,
    pub device_model: Option<String>,
    pub bus_type: Option<String>,
    pub is_read_only: bool,
    pub parent_disk: Option<String>,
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

        let physical_fs = [
            "ext4", "ext3", "ext2", "btrfs", "xfs", "vfat", "ntfs", "ntfs3", "fuseblk", "exfat",
            "zfs", "f2fs",
        ];
        let network_fs = ["nfs", "nfs4", "cifs", "smb3", "sshfs"];

        for line in content.lines() {
            let parts: Vec<&str> = line.split_whitespace().collect();
            if parts.len() >= 4 {
                let device = parts[0];
                let mount = parts[1].replace("\\040", " ");
                let fs_type = parts[2];
                let options = parts[3];

                let is_network = network_fs.contains(&fs_type);
                let is_physical = physical_fs.contains(&fs_type) && device.starts_with('/');

                if !is_physical && !is_network {
                    continue;
                }
                if mount.starts_with("/snap/") || mount == "/boot" || mount == "/boot/efi" {
                    continue;
                }

                let (capacity, used, available) = Self::get_fs_space(&mount).unwrap_or((0, 0, 0));
                if capacity == 0 {
                    continue;
                }

                let is_read_only = options.split(',').any(|opt| opt == "ro");
                let (storage_type, device_model, bus_type, sys_removable, parent_disk) =
                    if is_network {
                        ("Network Drive".to_string(), None, Some("Network".to_string()), false, None)
                    } else {
                        Self::inspect_linux_block_device(device)
                    };

                let is_removable = sys_removable
                    || mount.starts_with("/media")
                    || mount.starts_with("/run/media");

                volumes.push(VolumeInfo {
                    id: mount.clone(),
                    display_name: if mount == "/" {
                        "System Root (/)".into()
                    } else {
                        format!("{mount} ({fs_type})")
                    },
                    mount_point: mount,
                    fs_type: fs_type.to_string(),
                    capacity_bytes: capacity,
                    used_bytes: used,
                    available_bytes: available,
                    is_removable,
                    is_network,
                    storage_type,
                    device_model,
                    bus_type,
                    is_read_only,
                    parent_disk,
                });
            }
        }

        volumes.sort_by(|a, b| a.mount_point.cmp(&b.mount_point));
        volumes.dedup_by(|a, b| a.mount_point == b.mount_point);
        volumes
    }

    /// Maps a Linux partition path (e.g. `/dev/nvme0n1p2` or `/dev/sda1`) to `/sys/block/<disk>`
    /// and reads rotational/removable/model attributes without fabricating unknown properties.
    #[cfg(target_os = "linux")]
    fn inspect_linux_block_device(
        device: &str,
    ) -> (String, Option<String>, Option<String>, bool, Option<String>) {
        use std::fs;
        use std::path::Path;

        let dev_name = device.rsplit('/').next().unwrap_or("");
        if dev_name.is_empty() {
            return ("Unknown".into(), None, None, false, None);
        }

        if dev_name.starts_with("dm-") || dev_name.starts_with("loop") || dev_name.starts_with("md") {
            let kind = if dev_name.starts_with("loop") {
                "Virtual Disk"
            } else {
                "Unknown"
            };
            return (kind.into(), None, None, false, Some(dev_name.to_string()));
        }

        let base_disk = if dev_name.starts_with("nvme") || dev_name.starts_with("mmcblk") {
            if let Some(pos) = dev_name.rfind('p') {
                if dev_name[pos + 1..].chars().all(|c| c.is_ascii_digit()) {
                    &dev_name[..pos]
                } else {
                    dev_name
                }
            } else {
                dev_name
            }
        } else {
            dev_name.trim_end_matches(|c: char| c.is_ascii_digit())
        };

        let sys_block = Path::new("/sys/block").join(base_disk);
        if !sys_block.exists() {
            return ("Unknown".into(), None, None, false, Some(base_disk.to_string()));
        }

        let removable = fs::read_to_string(sys_block.join("removable"))
            .ok()
            .map(|s| s.trim() == "1")
            .unwrap_or(false);

        let rotational = fs::read_to_string(sys_block.join("queue/rotational"))
            .ok()
            .and_then(|s| s.trim().parse::<u8>().ok());

        let model = fs::read_to_string(sys_block.join("device/model"))
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());

        let uevent = fs::read_to_string(sys_block.join("uevent")).unwrap_or_default();
        let dev_link = fs::canonicalize(sys_block.join("device"))
            .ok()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default();

        let is_usb = dev_link.contains("/usb") || uevent.contains("USB");
        let is_nvme = base_disk.starts_with("nvme");
        let is_sd = base_disk.starts_with("mmcblk");

        let bus_type = if is_nvme {
            Some("NVMe".to_string())
        } else if is_usb {
            Some("USB".to_string())
        } else if is_sd {
            Some("SD".to_string())
        } else if dev_link.contains("/ata") || base_disk.starts_with("sd") {
            Some("SATA".to_string())
        } else {
            None
        };

        let storage_type = if is_sd {
            "SD Card".to_string()
        } else if is_usb && removable {
            match rotational {
                Some(0) => "External SSD".to_string(),
                Some(1) => "External HDD".to_string(),
                _ => "USB Flash Drive".to_string(),
            }
        } else if is_usb {
            match rotational {
                Some(0) => "External SSD".to_string(),
                Some(1) => "External HDD".to_string(),
                _ => "Unknown".to_string(),
            }
        } else if is_nvme {
            "NVMe SSD".to_string()
        } else {
            match rotational {
                Some(0) => "SATA SSD".to_string(),
                Some(1) => "Internal HDD".to_string(),
                _ => "Unknown".to_string(),
            }
        };

        (
            storage_type,
            model,
            bus_type,
            removable,
            Some(base_disk.to_string()),
        )
    }

    #[cfg(target_os = "linux")]
    fn get_fs_space(mount: &str) -> Option<(u64, u64, u64)> {
        use std::ffi::CString;
        let c_mount = CString::new(mount).ok()?;
        unsafe {
            let mut stat: libc::statvfs = std::mem::zeroed();
            if libc::statvfs(c_mount.as_ptr(), &mut stat) == 0 {
                let block_size = if stat.f_frsize > 0 {
                    stat.f_frsize as u64
                } else {
                    stat.f_bsize as u64
                };
                let capacity = (stat.f_blocks as u64).saturating_mul(block_size);
                // Matches `df` / GNOME Files: actual used excludes root-reserved blocks (`f_bfree`),
                // while user-available free space is `f_bavail`.
                let used = (stat.f_blocks as u64)
                    .saturating_sub(stat.f_bfree as u64)
                    .saturating_mul(block_size);
                let available = (stat.f_bavail as u64).saturating_mul(block_size);
                Some((capacity, used, available))
            } else {
                None
            }
        }
    }

    /// Queries real Windows volumes and physical disk media types via PowerShell CIM/Storage APIs.
    #[cfg(target_os = "windows")]
    fn list_windows_volumes() -> Vec<VolumeInfo> {
        use std::process::Command;

        let ps_script = r#"
$vols = Get-Volume | Where-Object { $_.DriveLetter -and $_.Size -gt 0 } | ForEach-Object {
  $dl = $_.DriveLetter
  $part = Get-Partition -DriveLetter $dl -ErrorAction SilentlyContinue | Select-Object -First 1
  $disk = $null
  if ($part) { $disk = Get-PhysicalDisk -DeviceNumber $part.DiskNumber -ErrorAction SilentlyContinue | Select-Object -First 1 }
  [PSCustomObject]@{
    DriveLetter = "$dl`:"
    MountPoint = "$dl`:\"
    Label = $_.FileSystemLabel
    FileSystem = $_.FileSystem
    Size = [uint64]$_.Size
    SizeRemaining = [uint64]$_.SizeRemaining
    DriveType = "$($_.DriveType)"
    MediaType = if ($disk) { "$($disk.MediaType)" } else { "Unspecified" }
    BusType = if ($disk) { "$($disk.BusType)" } else { "Unknown" }
    Model = if ($disk) { "$($disk.FriendlyName)" } else { "" }
    DiskNumber = if ($part) { "$($part.DiskNumber)" } else { "" }
  }
}
$vols | ConvertTo-Json -Compress
"#;

        if let Ok(out) = Command::new("powershell")
            .args(["-NoProfile", "-Command", ps_script])
            .output()
            && out.status.success()
        {
            let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if !text.is_empty() {
                let parsed: Result<Vec<serde_json::Value>, _> = if text.starts_with('[') {
                    serde_json::from_str(&text)
                } else {
                    serde_json::from_str::<serde_json::Value>(&text).map(|v| vec![v])
                };

                if let Ok(items) = parsed {
                    let mut out_vols = Vec::new();
                    for item in items {
                        let dl = item["DriveLetter"].as_str().unwrap_or("").to_string();
                        let mount = item["MountPoint"].as_str().unwrap_or("").to_string();
                        if mount.is_empty() {
                            continue;
                        }
                        let label = item["Label"].as_str().unwrap_or("").trim();
                        let fs = item["FileSystem"].as_str().unwrap_or("Unknown").to_string();
                        let cap = item["Size"].as_u64().unwrap_or(0);
                        let avail = item["SizeRemaining"].as_u64().unwrap_or(0);
                        let dtype = item["DriveType"].as_str().unwrap_or("");
                        let media = item["MediaType"].as_str().unwrap_or("Unspecified");
                        let bus = item["BusType"].as_str().unwrap_or("Unknown");
                        let model = item["Model"]
                            .as_str()
                            .map(|s| s.trim().to_string())
                            .filter(|s| !s.is_empty());
                        let disk_num = item["DiskNumber"]
                            .as_str()
                            .map(|s| format!("Disk {s}"))
                            .filter(|s| s != "Disk ");

                        let is_removable = dtype == "Removable" || bus == "USB" || bus == "SD";
                        let is_network = dtype == "Network";

                        let storage_type = if is_network {
                            "Network Drive".to_string()
                        } else if bus == "SD" {
                            "SD Card".to_string()
                        } else if bus == "USB" && dtype == "Removable" {
                            if media == "SSD" {
                                "External SSD".to_string()
                            } else {
                                "USB Flash Drive".to_string()
                            }
                        } else if bus == "USB" {
                            match media {
                                "SSD" => "External SSD".to_string(),
                                "HDD" => "External HDD".to_string(),
                                _ => "Unknown".to_string(),
                            }
                        } else if bus == "NVMe" {
                            "NVMe SSD".to_string()
                        } else {
                            match media {
                                "SSD" => "Internal SSD".to_string(),
                                "HDD" => "Internal HDD".to_string(),
                                _ => "Unknown".to_string(),
                            }
                        };

                        let display_name = if label.is_empty() {
                            format!("Local Disk ({dl})")
                        } else {
                            format!("{label} ({dl})")
                        };

                        out_vols.push(VolumeInfo {
                            id: dl,
                            display_name,
                            mount_point: mount,
                            fs_type: fs,
                            capacity_bytes: cap,
                            used_bytes: cap.saturating_sub(avail),
                            available_bytes: avail,
                            is_removable,
                            is_network,
                            storage_type,
                            device_model: model,
                            bus_type: if bus == "Unknown" {
                                None
                            } else {
                                Some(bus.to_string())
                            },
                            is_read_only: false,
                            parent_disk: disk_num,
                        });
                    }
                    if !out_vols.is_empty() {
                        return out_vols;
                    }
                }
            }
        }

        vec![]
    }

    /// Queries real macOS mounted volumes via `df -Pk`.
    #[cfg(target_os = "macos")]
    fn list_macos_volumes() -> Vec<VolumeInfo> {
        use std::process::Command;

        let mut vols = Vec::new();
        if let Ok(out) = Command::new("df").args(["-Pk"]).output()
            && out.status.success()
        {
            let text = String::from_utf8_lossy(&out.stdout);
            for line in text.lines().skip(1) {
                let cols: Vec<&str> = line.split_whitespace().collect();
                if cols.len() >= 6 {
                    let dev = cols[0];
                    if !dev.starts_with("/dev/") {
                        continue;
                    }
                    let total_kb: u64 = cols[1].parse().unwrap_or(0);
                    let avail_kb: u64 = cols[3].parse().unwrap_or(0);
                    let mount = cols[5..].join(" ");
                    if total_kb == 0 || mount.starts_with("/System/Volumes/") {
                        continue;
                    }
                    let is_removable = mount.starts_with("/Volumes/");
                    vols.push(VolumeInfo {
                        id: mount.clone(),
                        display_name: if mount == "/" {
                            "Macintosh HD".to_string()
                        } else {
                            mount.clone()
                        },
                        mount_point: mount,
                        fs_type: "APFS".to_string(),
                        capacity_bytes: total_kb * 1024,
                        used_bytes: total_kb.saturating_sub(avail_kb) * 1024,
                        available_bytes: avail_kb * 1024,
                        is_removable,
                        is_network: false,
                        storage_type: if is_removable {
                            "External Storage".to_string()
                        } else {
                            "Internal SSD".to_string()
                        },
                        device_model: None,
                        bus_type: None,
                        is_read_only: false,
                        parent_disk: Some(dev.to_string()),
                    });
                }
            }
        }
        vols
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_list_volumes_returns_non_empty_on_supported_os() {
        let vols = VolumeProvider::list_volumes();
        assert!(!vols.is_empty(), "Should enumerate at least one volume");
        for v in &vols {
            assert!(!v.storage_type.is_empty());
        }
    }
}
