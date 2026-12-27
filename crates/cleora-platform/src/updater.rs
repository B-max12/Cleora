use serde::{Deserialize, Serialize};
use std::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub update_available: bool,
    pub release_url: String,
    pub release_notes: String,
    pub published_at: Option<String>,
    pub recommended_asset_name: Option<String>,
    pub recommended_asset_url: Option<String>,
}

/// Strictly user-initiated update checker against GitHub Releases.
/// Never runs in the background to honor Cleora's 100% offline-by-default guarantee.
pub struct UpdateChecker;

impl UpdateChecker {
    pub fn parse_semver(raw: &str) -> (u64, u64, u64) {
        let clean = raw.trim().trim_start_matches('v').split('-').next().unwrap_or("0.0.0");
        let mut parts = clean.split('.').map(|s| s.parse::<u64>().unwrap_or(0));
        (
            parts.next().unwrap_or(0),
            parts.next().unwrap_or(0),
            parts.next().unwrap_or(0),
        )
    }

    pub fn is_newer(current: &str, latest: &str) -> bool {
        Self::parse_semver(latest) > Self::parse_semver(current)
    }

    fn fetch_latest_release_json(owner: &str, repo: &str) -> Result<String, String> {
        let url = format!("https://api.github.com/repos/{owner}/{repo}/releases/latest");

        let curl_res = Command::new("curl")
            .args([
                "-fsSL",
                "--max-time",
                "10",
                "-H",
                "Accept: application/vnd.github+json",
                "-H",
                "User-Agent: Cleora-Updater",
                &url,
            ])
            .output();

        if let Ok(out) = curl_res
            && out.status.success()
        {
            return Ok(String::from_utf8_lossy(&out.stdout).to_string());
        }

        #[cfg(target_os = "windows")]
        {
            let ps = format!(
                "(Invoke-WebRequest -UseBasicParsing -TimeoutSec 10 -Headers @{{'User-Agent'='Cleora-Updater'}} -Uri '{url}').Content"
            );
            let out = Command::new("powershell")
                .args(["-NoProfile", "-Command", &ps])
                .output()
                .map_err(|e| format!("Network request failed: {e}"))?;
            if out.status.success() {
                return Ok(String::from_utf8_lossy(&out.stdout).to_string());
            }
        }

        Err("Could not reach GitHub Releases API. Check your internet connection and try again.".into())
    }

    pub fn parse_release_payload(
        current_version: &str,
        json_str: &str,
    ) -> Result<UpdateCheckResult, String> {
        let val: serde_json::Value =
            serde_json::from_str(json_str).map_err(|e| format!("Invalid release JSON: {e}"))?;

        let latest_tag = val
            .get("tag_name")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "Missing tag_name in release payload".to_string())?;
        let release_url = val
            .get("html_url")
            .and_then(|v| v.as_str())
            .unwrap_or("https://github.com/B-max12/Cleora/releases")
            .to_string();
        let release_notes = val
            .get("body")
            .and_then(|v| v.as_str())
            .unwrap_or("See GitHub Releases for changelog.")
            .to_string();
        let published_at = val
            .get("published_at")
            .and_then(|v| v.as_str())
            .map(String::from);

        let preferred_suffixes: &[&str] = match std::env::consts::OS {
            "windows" => &["-setup.exe", ".msi", ".exe"],
            "macos" => {
                if std::env::consts::ARCH == "aarch64" {
                    &["aarch64.dmg", ".dmg"]
                } else {
                    &["x64.dmg", ".dmg"]
                }
            }
            _ => &[".AppImage", ".deb", ".rpm"],
        };

        let mut recommended_asset_name = None;
        let mut recommended_asset_url = None;

        if let Some(assets) = val.get("assets").and_then(|a| a.as_array()) {
            'outer: for suffix in preferred_suffixes {
                for asset in assets {
                    let name = asset.get("name").and_then(|n| n.as_str()).unwrap_or("");
                    let dl = asset
                        .get("browser_download_url")
                        .and_then(|u| u.as_str())
                        .unwrap_or("");
                    if name.ends_with(suffix) && !dl.is_empty() {
                        recommended_asset_name = Some(name.to_string());
                        recommended_asset_url = Some(dl.to_string());
                        break 'outer;
                    }
                }
            }
        }

        let latest_clean = latest_tag.trim_start_matches('v').to_string();
        let update_available = Self::is_newer(current_version, &latest_clean);

        Ok(UpdateCheckResult {
            current_version: current_version.trim_start_matches('v').to_string(),
            latest_version: latest_clean,
            update_available,
            release_url,
            release_notes,
            published_at,
            recommended_asset_name,
            recommended_asset_url,
        })
    }

    pub fn check_github_release(
        current_version: &str,
        owner: &str,
        repo: &str,
    ) -> Result<UpdateCheckResult, String> {
        let json = Self::fetch_latest_release_json(owner, repo)?;
        Self::parse_release_payload(current_version, &json)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_semver_comparison_and_payload_parse() {
        assert!(UpdateChecker::is_newer("0.3.0", "0.4.0"));
        assert!(!UpdateChecker::is_newer("0.4.0", "0.4.0"));
        assert!(!UpdateChecker::is_newer("0.4.0", "0.3.9"));

        let sample = r#"{
            "tag_name": "v0.5.0",
            "html_url": "https://github.com/B-max12/Cleora/releases/tag/v0.5.0",
            "body": "Faster scans",
            "published_at": "2026-12-27T00:00:00Z",
            "assets": [
                {"name": "Cleora_0.5.0_amd64.AppImage", "browser_download_url": "https://example.com/appimage"},
                {"name": "Cleora_0.5.0_x64-setup.exe", "browser_download_url": "https://example.com/setup.exe"},
                {"name": "Cleora_0.5.0_aarch64.dmg", "browser_download_url": "https://example.com/mac.dmg"}
            ]
        }"#;
        let parsed = UpdateChecker::parse_release_payload("0.4.0", sample).unwrap();
        assert!(parsed.update_available);
        assert_eq!(parsed.latest_version, "0.5.0");
        assert!(parsed.recommended_asset_url.is_some());
    }
}
