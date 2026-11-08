use std::path::Path;

pub struct ProtectedPathEngine;

impl ProtectedPathEngine {
    /// Returns true if the path is strictly protected (R0).
    pub fn is_protected<P: AsRef<Path>>(path: P) -> bool {
        let p = path.as_ref();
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

        // 3. Platform specific checks
        #[cfg(target_os = "windows")]
        {
            if Self::is_windows_protected(&normalized) {
                return true;
            }
        }

        #[cfg(target_os = "linux")]
        {
            if Self::is_linux_protected(&normalized) {
                return true;
            }
        }

        #[cfg(target_os = "macos")]
        {
            if Self::is_macos_protected(&normalized) {
                return true;
            }
        }

        // Also cross-check for tests running cross-platform
        Self::is_linux_protected(&normalized) || Self::is_windows_protected(&normalized) || Self::is_macos_protected(&normalized)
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
        let protected_prefixes = [
            "c:/windows",
            "c:/program files",
            "c:/program files (x86)",
            "c:/programdata",
            "c:/$recycle.bin",
            "c:/system volume information",
            "c:/recovery",
        ];

        for prefix in protected_prefixes {
            if lower == prefix || lower.starts_with(&format!("{prefix}/")) {
                return true;
            }
        }

        if lower.ends_with("/ntuser.dat") {
            return true;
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
    fn test_linux_system_paths_protected() {
        assert!(ProtectedPathEngine::is_protected("/etc/shadow"));
        assert!(ProtectedPathEngine::is_protected("/usr/bin/python3"));
        assert!(ProtectedPathEngine::is_protected("/proc/1/status"));
        assert!(ProtectedPathEngine::is_protected("/dev/sda1"));
    }

    #[test]
    fn test_windows_system_paths_protected() {
        assert!(ProtectedPathEngine::is_protected("C:/Windows/System32/kernel32.dll"));
        assert!(ProtectedPathEngine::is_protected("C:\\Windows\\explorer.exe"));
        assert!(ProtectedPathEngine::is_protected("C:/Program Files/Common Files"));
    }

    #[test]
    fn test_user_safe_paths_are_not_protected() {
        assert!(!ProtectedPathEngine::is_protected("/home/user/Projects/Cleora/target"));
        assert!(!ProtectedPathEngine::is_protected("/home/user/Downloads/archive.zip"));
        assert!(!ProtectedPathEngine::is_protected("D:/Work/ReactApp/node_modules"));
    }
}

