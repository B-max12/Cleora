use crate::catalog::SpaceHogAdvisor;
use cleora_platform::ToolRunner;
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BrowserCacheExposure {
    pub browser_name: String,
    pub cache_path: String,
    pub size_bytes: u64,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProtectedCredentialFolder {
    pub name: String,
    pub path: String,
    pub exists: bool,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PrivacyAuditReport {
    pub telemetry_status: String,
    pub offline_mode: bool,
    pub browser_caches: Vec<BrowserCacheExposure>,
    pub protected_credentials: Vec<ProtectedCredentialFolder>,
    pub secure_deletion_guidance: String,
}

pub struct PrivacyAuditor;

impl PrivacyAuditor {
    pub fn audit() -> PrivacyAuditReport {
        let home = ToolRunner::home_dir();
        Self::audit_with_home(&home)
    }

    pub fn audit_with_home(home: &Path) -> PrivacyAuditReport {
        let mut browser_candidates = vec![
            (
                "Google Chrome Cache",
                home.join(".cache/google-chrome"),
                "Cached web assets only; passwords and bookmarks are untouched.",
            ),
            (
                "Chromium Cache",
                home.join(".cache/chromium"),
                "Cached web assets only; passwords and bookmarks are untouched.",
            ),
            (
                "Mozilla Firefox Cache",
                home.join(".cache/mozilla"),
                "Cached web assets only; profiles and logins are untouched.",
            ),
        ];

        if cfg!(target_os = "windows")
            && let Ok(local_app) = std::env::var("LOCALAPPDATA")
        {
            let la = Path::new(&local_app);
            browser_candidates.push((
                "Google Chrome Cache (Windows)",
                la.join("Google/Chrome/User Data/Default/Cache"),
                "Temporary browser cache only.",
            ));
            browser_candidates.push((
                "Microsoft Edge Cache (Windows)",
                la.join("Microsoft/Edge/User Data/Default/Cache"),
                "Temporary browser cache only.",
            ));
        }

        if cfg!(target_os = "macos") {
            browser_candidates.push((
                "Google Chrome Cache (macOS)",
                home.join("Library/Caches/Google"),
                "Temporary browser cache only.",
            ));
            browser_candidates.push((
                "Safari Cache (macOS)",
                home.join("Library/Caches/com.apple.Safari"),
                "Temporary browser cache only.",
            ));
        }

        let mut browser_caches = Vec::new();
        for (name, path, note) in browser_candidates {
            if path.exists() {
                let sz = SpaceHogAdvisor::fast_dir_size(&path, 30_000);
                if sz > 0 {
                    browser_caches.push(BrowserCacheExposure {
                        browser_name: name.to_string(),
                        cache_path: path.to_string_lossy().to_string(),
                        size_bytes: sz,
                        note: note.to_string(),
                    });
                }
            }
        }

        let cred_specs = [
            ("SSH Keys", home.join(".ssh")),
            ("GPG Keyring", home.join(".gnupg")),
            ("AWS Credentials", home.join(".aws")),
            ("Kubernetes Config", home.join(".kube")),
        ];

        let protected_credentials = cred_specs
            .into_iter()
            .map(|(name, p)| ProtectedCredentialFolder {
                name: name.to_string(),
                path: p.to_string_lossy().to_string(),
                exists: p.exists(),
                status: "Locked by Cleora R0 Policy".to_string(),
            })
            .collect();

        PrivacyAuditReport {
            telemetry_status: "Zero Telemetry (100% Local Processing)".to_string(),
            offline_mode: true,
            browser_caches,
            protected_credentials,
            secure_deletion_guidance: "On modern SSDs, NVMe drives, and copy-on-write filesystems (Btrfs, APFS), overwriting a single file does not guarantee physical erasure due to wear leveling and snapshots. Use full-disk encryption (LUKS, BitLocker, FileVault) for sensitive data at rest.".to_string(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn test_privacy_audit_detects_browser_cache_and_locks_ssh() {
        let tmp = tempfile::tempdir().unwrap();
        let home = tmp.path();
        fs::create_dir_all(home.join(".cache/google-chrome")).unwrap();
        fs::write(home.join(".cache/google-chrome/data_0"), vec![0u8; 4096]).unwrap();
        fs::create_dir_all(home.join(".ssh")).unwrap();

        let report = PrivacyAuditor::audit_with_home(home);
        assert!(report.offline_mode);
        assert_eq!(report.browser_caches.len(), 1);
        assert!(
            report
                .protected_credentials
                .iter()
                .any(|c| c.name == "SSH Keys" && c.exists)
        );
    }
}

