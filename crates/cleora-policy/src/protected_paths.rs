use std::path::{Component, Path};

pub struct ProtectedPathEngine;

impl ProtectedPathEngine {
    /// Returns true if the path contains parent-directory traversal (`..`).
    pub fn has_path_traversal<P: AsRef<Path>>(path: P) -> bool {
        let p = path.as_ref();
        if p.components().any(|c| matches!(c, Component::ParentDir)) {
            return true;
        }
        let normalized = p.to_string_lossy().replace('\\', "/");
        normalized.split('/').any(|seg| seg == "..")
    }

    /// Returns true if the path is strictly protected (R0).
    pub fn is_protected<P: AsRef<Path>>(path: P) -> bool {
        let p = path.as_ref();
        if Self::has_path_traversal(p) {
            return true;
        }

        let s = p.to_string_lossy();
        let normalized = s.replace('\\', "/");

        // 1. Universal rule: Never touch .git or contents inside .git
        if normalized == ".git"
            || normalized.starts_with(".git/")
            || normalized.ends_with("/.git")
            || normalized.contains("/.git/")
        {
            return true;
        }

        // 2. Sensitive user credentials & configurations
        if normalized.contains("/.ssh")
            || normalized.contains("/.gnupg")
            || normalized.contains("/.aws")
            || normalized.contains("/.azure")
            || normalized.contains("/.kube")
            || normalized.contains("/.docker/config.json")
        {
            return true;
        }

        // 3. Cross-check all platform critical paths
        Self::is_linux_protected(&normalized)
            || Self::is_windows_protected(&normalized)
            || Self::is_macos_protected(&normalized)
    }

    pub fn is_linux_protected(path: &str) -> bool {
        let protected_roots = [
            "/bin",
            "/sbin",
            "/usr",
            "/lib",
            "/lib64",
            "/etc",
            "/boot",
            "/efi",
            "/dev",
            "/proc",
            "/sys",
            "/run",
            "/var/lib/dpkg",
            "/var/lib/rpm",
            "/var/lib/pacman",
        ];

        for root in protected_roots {
            if path == root || path.starts_with(&format!("{root}/")) {
                return true;
            }
        }
        false
    }

    pub fn is_windows_protected(path: &str) -> bool {
        let lower = path.to_lowercase();

        // Protect critical Windows system files on any drive root (pagefile, hiberfil, swapfile, registry hives)
        if lower.ends_with("/pagefile.sys")
            || lower.ends_with("/hiberfil.sys")
            || lower.ends_with("/swapfile.sys")
            || lower.ends_with("/ntuser.dat")
            || lower.contains("/windows/system32/config")
        {
            return true;
        }

        // Match drive-letter prefixed system folders (e.g. C:/Windows, D:/$Recycle.Bin, etc.)
        let after_drive = if lower.len() >= 2 && lower.as_bytes()[1] == b':' {
            &lower[2..]
        } else {
            lower.as_str()
        };

        let drive_root_protected = [
            "/$recycle.bin",
            "/system volume information",
            "/recovery",
            "/boot",
            "/efi",
        ];
        for suffix in drive_root_protected {
            if after_drive == suffix || after_drive.starts_with(&format!("{suffix}/")) {
                return true;
            }
        }

        let protected_prefixes = [
            "c:/windows",
            "c:/program files",
            "c:/program files (x86)",
            "c:/programdata",
        ];

        for prefix in protected_prefixes {
            if lower == prefix || lower.starts_with(&format!("{prefix}/")) {
                return true;
            }
        }

        false
    }

    pub fn is_macos_protected(path: &str) -> bool {
        let protected_roots = [
            "/system",
            "/library",
            "/usr",
            "/bin",
            "/sbin",
            "/.spotlight-v100",
            "/.mobilebackups",
        ];

        let lower = path.to_lowercase();
        for root in protected_roots {
            if lower == root || lower.starts_with(&format!("{root}/")) {
                return true;
            }
        }

        if lower.contains("/library/keychains") {
            return true;
        }

        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_git_directory_is_always_protected() {
        assert!(ProtectedPathEngine::is_protected("/home/user/project/.git"));
        assert!(ProtectedPathEngine::is_protected("/home/user/project/.git/objects/123"));
        assert!(ProtectedPathEngine::is_protected("C:\\repos\\my-app\\.git\\config"));
    }

    #[test]
    fn test_path_traversal_is_always_protected() {
        assert!(ProtectedPathEngine::is_protected("/home/user/Downloads/../../etc/passwd"));
        assert!(ProtectedPathEngine::is_protected("C:\\Users\\test\\..\\Windows\\System32"));
    }

    #[test]
    fn test_linux_system_paths_protected() {
        assert!(ProtectedPathEngine::is_protected("/etc/shadow"));
        assert!(ProtectedPathEngine::is_protected("/usr/bin/python3"));
        assert!(ProtectedPathEngine::is_protected("/proc/1/status"));
        assert!(ProtectedPathEngine::is_protected("/dev/sda1"));
        assert!(ProtectedPathEngine::is_protected("/boot/vmlinuz-linux"));
    }

    #[test]
    fn test_windows_system_paths_protected() {
        assert!(ProtectedPathEngine::is_protected("C:/Windows/System32/kernel32.dll"));
        assert!(ProtectedPathEngine::is_protected("C:\\Windows\\explorer.exe"));
        assert!(ProtectedPathEngine::is_protected("C:/Program Files/Common Files"));
        assert!(ProtectedPathEngine::is_protected("C:\\pagefile.sys"));
        assert!(ProtectedPathEngine::is_protected("D:\\System Volume Information"));
        assert!(ProtectedPathEngine::is_protected("D:\\$Recycle.Bin"));
    }

    #[test]
    fn test_user_safe_paths_are_not_protected() {
        assert!(!ProtectedPathEngine::is_protected("/home/user/Projects/Cleora/target"));
        assert!(!ProtectedPathEngine::is_protected("/home/user/Downloads/archive.zip"));
        assert!(!ProtectedPathEngine::is_protected("D:/Work/ReactApp/node_modules"));
    }
}
