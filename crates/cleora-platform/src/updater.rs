use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

pub const WEBSITE_RELEASE_MANIFEST_URL: &str = "https://aurlabs.online/cleora/release.json";
pub const GITHUB_OWNER: &str = "B-max12";
pub const GITHUB_REPO: &str = "Cleora";
pub const GITHUB_RELEASES_PAGE_URL: &str = "https://github.com/B-max12/Cleora/releases";
pub const WEBSITE_PRODUCT_URL: &str = "https://aurlabs.online/cleora";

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
    pub recommended_asset_sha256: Option<String>,
    pub recommended_asset_size_bytes: Option<u64>,
    pub source_channel: String,
    pub platform_key: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateDownloadProgress {
    pub version: String,
    pub asset_name: String,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub percent: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VerifiedUpdateArtifact {
    pub version: String,
    pub file_path: String,
    pub asset_name: String,
    pub size_bytes: u64,
    pub sha256_hex: String,
    pub checksum_verified: bool,
}

/// Pure-Rust FIPS 180-4 streaming SHA-256 implementation with zero external dependencies.
#[derive(Clone)]
pub struct Sha256 {
    state: [u32; 8],
    buffer: [u8; 64],
    buffer_len: usize,
    total_len_bits: u64,
}

impl Default for Sha256 {
    fn default() -> Self {
        Self::new()
    }
}

impl Sha256 {
    const H_INIT: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
        0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ];

    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];

    pub fn new() -> Self {
        Self {
            state: Self::H_INIT,
            buffer: [0u8; 64],
            buffer_len: 0,
            total_len_bits: 0,
        }
    }

    pub fn update(&mut self, mut input: &[u8]) {
        self.total_len_bits = self.total_len_bits.wrapping_add((input.len() as u64) * 8);

        if self.buffer_len > 0 {
            let take = (64 - self.buffer_len).min(input.len());
            self.buffer[self.buffer_len..self.buffer_len + take].copy_from_slice(&input[..take]);
            self.buffer_len += take;
            input = &input[take..];
            if self.buffer_len == 64 {
                let block = self.buffer;
                self.compress(&block);
                self.buffer_len = 0;
            }
        }

        while input.len() >= 64 {
            let mut block = [0u8; 64];
            block.copy_from_slice(&input[..64]);
            self.compress(&block);
            input = &input[64..];
        }

        if !input.is_empty() {
            self.buffer[..input.len()].copy_from_slice(input);
            self.buffer_len = input.len();
        }
    }

    fn compress(&mut self, block: &[u8; 64]) {
        let mut w = [0u32; 64];
        for (slot, chunk) in w.iter_mut().zip(block.as_chunks::<4>().0.iter()) {
            *slot = u32::from_be_bytes(*chunk);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }

        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut h] = self.state;

        for (&k, &wi) in Self::K.iter().zip(w.iter()) {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let temp1 = h
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(k)
                .wrapping_add(wi);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(maj);

            h = g;
            g = f;
            f = e;
            e = d.wrapping_add(temp1);
            d = c;
            c = b;
            b = a;
            a = temp1.wrapping_add(temp2);
        }

        self.state[0] = self.state[0].wrapping_add(a);
        self.state[1] = self.state[1].wrapping_add(b);
        self.state[2] = self.state[2].wrapping_add(c);
        self.state[3] = self.state[3].wrapping_add(d);
        self.state[4] = self.state[4].wrapping_add(e);
        self.state[5] = self.state[5].wrapping_add(f);
        self.state[6] = self.state[6].wrapping_add(g);
        self.state[7] = self.state[7].wrapping_add(h);
    }

    pub fn finalize_bytes(mut self) -> [u8; 32] {
        let bit_len = self.total_len_bits;
        self.buffer[self.buffer_len] = 0x80;
        self.buffer_len += 1;

        if self.buffer_len > 56 {
            for b in &mut self.buffer[self.buffer_len..64] {
                *b = 0;
            }
            let block = self.buffer;
            self.compress(&block);
            self.buffer = [0u8; 64];
            self.buffer_len = 0;
        } else {
            for b in &mut self.buffer[self.buffer_len..56] {
                *b = 0;
            }
        }

        self.buffer[56..64].copy_from_slice(&bit_len.to_be_bytes());
        let final_block = self.buffer;
        self.compress(&final_block);

        let mut digest = [0u8; 32];
        for (i, word) in self.state.iter().enumerate() {
            digest[i * 4..i * 4 + 4].copy_from_slice(&word.to_be_bytes());
        }
        digest
    }

    pub fn finalize_hex(self) -> String {
        let bytes = self.finalize_bytes();
        let mut out = String::with_capacity(64);
        for b in bytes {
            use std::fmt::Write as _;
            let _ = write!(&mut out, "{b:02x}");
        }
        out
    }

    pub fn hash_file(path: &Path) -> Result<String, String> {
        let mut file = File::open(path).map_err(|e| format!("Failed to open file for SHA-256: {e}"))?;
        let mut hasher = Self::new();
        let mut buf = [0u8; 65_536];
        loop {
            let n = file
                .read(&mut buf)
                .map_err(|e| format!("Failed to read file for SHA-256: {e}"))?;
            if n == 0 {
                break;
            }
            hasher.update(&buf[..n]);
        }
        Ok(hasher.finalize_hex())
    }
}

/// Verified desktop updater modeled on Dear Diary's update architecture:
/// - Strict HTTPS trusted-host allowlist (Aur Labs official website + GitHub Releases)
/// - Public metadata only (zero private paths, telemetry, tokens, or device IDs)
/// - Downgrade protection, streaming SHA-256 verification, atomic promotion, explicit user install
pub struct UpdateChecker;

impl UpdateChecker {
    pub fn current_platform_key() -> String {
        format!("{}-{}", std::env::consts::OS, std::env::consts::ARCH)
    }

    pub fn parse_semver(raw: &str) -> (u64, u64, u64) {
        let clean = raw
            .trim()
            .trim_start_matches('v')
            .trim_start_matches('V')
            .split(['-', '+'])
            .next()
            .unwrap_or("0.0.0");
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

    pub fn normalize_sha256(raw: &str) -> Option<String> {
        let trimmed = raw
            .trim()
            .strip_prefix("sha256:")
            .or_else(|| raw.trim().strip_prefix("SHA256:"))
            .unwrap_or(raw.trim())
            .trim()
            .to_ascii_lowercase();
        if trimmed.len() == 64 && trimmed.bytes().all(|b| b.is_ascii_hexdigit()) {
            Some(trimmed)
        } else {
            None
        }
    }

    /// Strict HTTPS host allowlist for official Aur Labs / Cleora update metadata & installers.
    pub fn is_trusted_update_url(raw: &str) -> bool {
        let url = raw.trim();
        if url.is_empty() || url.chars().any(|c| c.is_whitespace() || c.is_control()) {
            return false;
        }
        let rest = match url.strip_prefix("https://").or_else(|| url.strip_prefix("HTTPS://")) {
            Some(r) => r,
            None => return false,
        };
        let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
        if authority.is_empty() || authority.contains('@') {
            return false;
        }
        let host = match authority.split_once(':') {
            Some((h, "443")) => h,
            Some(_) => return false,
            None => authority,
        }
        .to_ascii_lowercase();

        if host.is_empty() || host.starts_with('.') || host.ends_with('.') || host.contains("..") {
            return false;
        }

        matches!(
            host.as_str(),
            "aurlabs.online"
                | "api.github.com"
                | "github.com"
                | "objects.githubusercontent.com"
                | "release-assets.githubusercontent.com"
        ) || host.ends_with(".aurlabs.online")
    }

    fn sanitize_asset_filename(name: &str) -> Result<String, String> {
        let trimmed = name.trim();
        if trimmed.is_empty()
            || trimmed.contains('/')
            || trimmed.contains('\\')
            || trimmed.contains("..")
            || trimmed.starts_with('.')
            || trimmed.len() > 180
        {
            return Err("Invalid update asset filename.".into());
        }
        if !trimmed
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-' | b'+'))
        {
            return Err("Update asset filename contains disallowed characters.".into());
        }
        Ok(trimmed.to_string())
    }

    fn is_allowed_installer_extension(path: &Path) -> bool {
        let lower = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        [
            ".appimage",
            ".deb",
            ".rpm",
            ".exe",
            ".msi",
            ".dmg",
            ".pkg",
            ".tar.gz",
            ".zip",
        ]
        .iter()
        .any(|ext| lower.ends_with(ext))
    }

    fn fetch_trusted_text(url: &str, accept: &str, timeout_secs: u64) -> Result<String, String> {
        if !Self::is_trusted_update_url(url) {
            return Err(format!("Blocked untrusted update URL: {url}"));
        }

        let timeout_str = timeout_secs.to_string();
        let accept_header = format!("Accept: {accept}");
        let curl_res = Command::new("curl")
            .args([
                "-fsSL",
                "--proto",
                "=https",
                "--proto-redir",
                "=https",
                "--tlsv1.2",
                "--max-redirs",
                "5",
                "--connect-timeout",
                "8",
                "--max-time",
                &timeout_str,
                "-H",
                &accept_header,
                "-H",
                "User-Agent: Cleora-Updater",
                url,
            ])
            .output();

        if let Ok(out) = curl_res
            && out.status.success()
        {
            return Ok(String::from_utf8_lossy(&out.stdout).to_string());
        }

        #[cfg(target_os = "windows")]
        {
            let safe_url = url.replace('\'', "''");
            let safe_accept = accept.replace('\'', "''");
            let ps = format!(
                "(Invoke-WebRequest -UseBasicParsing -TimeoutSec {timeout_secs} -Headers @{{'User-Agent'='Cleora-Updater';'Accept'='{safe_accept}'}} -Uri '{safe_url}').Content"
            );
            let out = Command::new("powershell")
                .args(["-NoProfile", "-Command", &ps])
                .output()
                .map_err(|e| format!("Network request failed: {e}"))?;
            if out.status.success() {
                return Ok(String::from_utf8_lossy(&out.stdout).to_string());
            }
        }

        Err(format!("Could not fetch update metadata from {url}."))
    }

    /// Parse standard GNU `sha256sum` text (`<64-hex>  <filename>`) for a specific asset name.
    pub fn parse_sha256sums(sums_text: &str, asset_name: &str) -> Option<String> {
        let target_lower = asset_name.trim().to_ascii_lowercase();
        for line in sums_text.lines() {
            let trimmed = line.trim();
            if trimmed.is_empty() || trimmed.starts_with('#') {
                continue;
            }
            let mut parts = trimmed.split_whitespace();
            let first = parts.next()?;
            let second = parts.next();

            if let Some(raw_hash) = Self::normalize_sha256(first) {
                match second {
                    Some(file_col) => {
                        let cleaned = file_col
                            .trim_start_matches('*')
                            .trim_start_matches("./")
                            .rsplit('/')
                            .next()
                            .unwrap_or(file_col)
                            .to_ascii_lowercase();
                        if cleaned == target_lower {
                            return Some(raw_hash);
                        }
                    }
                    None => {
                        // Single-hash `.sha256` sidecar file
                        return Some(raw_hash);
                    }
                }
            }
        }
        None
    }

    /// Parse Aur Labs official website `release.json` manifest (matching Dear Diary's format).
    pub fn parse_website_manifest_payload(
        current_version: &str,
        json_str: &str,
    ) -> Result<UpdateCheckResult, String> {
        let val: serde_json::Value =
            serde_json::from_str(json_str).map_err(|e| format!("Invalid website manifest JSON: {e}"))?;

        let latest_raw = val
            .get("version")
            .or_else(|| val.get("latest_version"))
            .or_else(|| val.get("tag_name"))
            .and_then(|v| v.as_str())
            .ok_or_else(|| "Website release manifest is missing version.".to_string())?;
        let latest_clean = latest_raw.trim().trim_start_matches('v').trim_start_matches('V').to_string();
        if latest_clean.is_empty() {
            return Err("Website release manifest contains an empty version.".into());
        }

        let release_url_raw = val
            .get("release_url")
            .or_else(|| val.get("html_url"))
            .or_else(|| val.get("page_url"))
            .and_then(|v| v.as_str())
            .unwrap_or(WEBSITE_PRODUCT_URL);
        let release_url = if Self::is_trusted_update_url(release_url_raw) {
            release_url_raw.to_string()
        } else {
            WEBSITE_PRODUCT_URL.to_string()
        };

        let release_notes = val
            .get("release_notes")
            .or_else(|| val.get("notes"))
            .or_else(|| val.get("changelog"))
            .or_else(|| val.get("body"))
            .and_then(|v| v.as_str())
            .unwrap_or("Official release from Aur Labs.")
            .to_string();

        let published_at = val
            .get("published_at")
            .or_else(|| val.get("released_at"))
            .and_then(|v| v.as_str())
            .map(String::from);

        let platform_key = Self::current_platform_key();
        let fallback_os_key = std::env::consts::OS;

        let artifact_obj = val
            .get("artifacts")
            .or_else(|| val.get("downloads"))
            .or_else(|| val.get("platforms"))
            .and_then(|m| {
                m.get(&platform_key)
                    .or_else(|| m.get(fallback_os_key))
            });

        let mut recommended_asset_name: Option<String> = None;
        let mut recommended_asset_url: Option<String> = None;
        let mut recommended_asset_sha256: Option<String> = None;
        let mut recommended_asset_size_bytes: Option<u64> = None;

        let source_obj = artifact_obj.unwrap_or(&val);
        if let Some(url) = source_obj
            .get("url")
            .or_else(|| source_obj.get("download_url"))
            .or_else(|| source_obj.get("asset_url"))
            .and_then(|v| v.as_str())
            && Self::is_trusted_update_url(url)
        {
            recommended_asset_url = Some(url.to_string());
            let name = source_obj
                .get("name")
                .or_else(|| source_obj.get("asset_name"))
                .or_else(|| source_obj.get("filename"))
                .and_then(|v| v.as_str())
                .map(String::from)
                .or_else(|| url.rsplit('/').next().map(|s| s.split('?').next().unwrap_or(s).to_string()));
            if let Some(n) = name
                && let Ok(clean_n) = Self::sanitize_asset_filename(&n)
            {
                recommended_asset_name = Some(clean_n);
            }
            recommended_asset_sha256 = source_obj
                .get("sha256")
                .or_else(|| source_obj.get("sha256_hex"))
                .and_then(|v| v.as_str())
                .and_then(Self::normalize_sha256);
            recommended_asset_size_bytes = source_obj
                .get("size_bytes")
                .or_else(|| source_obj.get("size"))
                .and_then(|v| v.as_u64());
        }

        let update_available = Self::is_newer(current_version, &latest_clean);

        Ok(UpdateCheckResult {
            current_version: current_version.trim().trim_start_matches('v').to_string(),
            latest_version: latest_clean,
            update_available,
            release_url,
            release_notes,
            published_at,
            recommended_asset_name,
            recommended_asset_url,
            recommended_asset_sha256,
            recommended_asset_size_bytes,
            source_channel: "aurlabs_website".to_string(),
            platform_key,
        })
    }

    pub fn parse_release_payload(
        current_version: &str,
        json_str: &str,
    ) -> Result<UpdateCheckResult, String> {
        let (result, _) = Self::parse_github_release_with_checksum_url(current_version, json_str)?;
        Ok(result)
    }

    fn parse_github_release_with_checksum_url(
        current_version: &str,
        json_str: &str,
    ) -> Result<(UpdateCheckResult, Option<String>), String> {
        let val: serde_json::Value =
            serde_json::from_str(json_str).map_err(|e| format!("Invalid release JSON: {e}"))?;

        let latest_tag = val
            .get("tag_name")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "Missing tag_name in release payload".to_string())?;
        let release_url_raw = val
            .get("html_url")
            .and_then(|v| v.as_str())
            .unwrap_or(GITHUB_RELEASES_PAGE_URL);
        let release_url = if Self::is_trusted_update_url(release_url_raw) {
            release_url_raw.to_string()
        } else {
            GITHUB_RELEASES_PAGE_URL.to_string()
        };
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
        let mut recommended_asset_size_bytes = None;
        let mut recommended_asset_sha256 = None;
        let mut checksum_asset_url: Option<String> = None;

        if let Some(assets) = val.get("assets").and_then(|a| a.as_array()) {
            'outer: for suffix in preferred_suffixes {
                for asset in assets {
                    let name = asset.get("name").and_then(|n| n.as_str()).unwrap_or("");
                    let dl = asset
                        .get("browser_download_url")
                        .and_then(|u| u.as_str())
                        .unwrap_or("");
                    if name.ends_with(suffix) && !dl.is_empty() && Self::is_trusted_update_url(dl) {
                        recommended_asset_name = Self::sanitize_asset_filename(name).ok();
                        recommended_asset_url = Some(dl.to_string());
                        recommended_asset_size_bytes = asset.get("size").and_then(|s| s.as_u64());
                        // GitHub Releases API (2025+) sometimes includes a `digest` field ("sha256:...")
                        recommended_asset_sha256 = asset
                            .get("digest")
                            .and_then(|d| d.as_str())
                            .and_then(Self::normalize_sha256);
                        break 'outer;
                    }
                }
            }

            // Look for attached SHA256SUMS.txt or `<asset>.sha256` sidecar on trusted URL
            if recommended_asset_sha256.is_none()
                && let Some(ref target_name) = recommended_asset_name
            {
                let sidecar_name = format!("{}.sha256", target_name.to_ascii_lowercase());
                for asset in assets {
                    let name = asset
                        .get("name")
                        .and_then(|n| n.as_str())
                        .unwrap_or("")
                        .to_ascii_lowercase();
                    let dl = asset
                        .get("browser_download_url")
                        .and_then(|u| u.as_str())
                        .unwrap_or("");
                    if !dl.is_empty()
                        && Self::is_trusted_update_url(dl)
                        && (name == sidecar_name
                            || name == "sha256sums.txt"
                            || name == "sha256sums"
                            || name == "checksums.txt")
                    {
                        checksum_asset_url = Some(dl.to_string());
                        if name == sidecar_name {
                            break;
                        }
                    }
                }
            }
        }

        let latest_clean = latest_tag
            .trim()
            .trim_start_matches('v')
            .trim_start_matches('V')
            .to_string();
        let update_available = Self::is_newer(current_version, &latest_clean);

        Ok((
            UpdateCheckResult {
                current_version: current_version.trim().trim_start_matches('v').to_string(),
                latest_version: latest_clean,
                update_available,
                release_url,
                release_notes,
                published_at,
                recommended_asset_name,
                recommended_asset_url,
                recommended_asset_sha256,
                recommended_asset_size_bytes,
                source_channel: "github_releases".to_string(),
                platform_key: Self::current_platform_key(),
            },
            checksum_asset_url,
        ))
    }

    pub fn check_github_release(
        current_version: &str,
        owner: &str,
        repo: &str,
    ) -> Result<UpdateCheckResult, String> {
        let url = format!("https://api.github.com/repos/{owner}/{repo}/releases/latest");
        let json = Self::fetch_trusted_text(&url, "application/vnd.github+json", 12)?;
        let (mut parsed, checksum_url) =
            Self::parse_github_release_with_checksum_url(current_version, &json)?;

        if parsed.recommended_asset_sha256.is_none()
            && let (Some(c_url), Some(asset_name)) =
                (checksum_url.as_deref(), parsed.recommended_asset_name.as_deref())
            && let Ok(sums_text) = Self::fetch_trusted_text(c_url, "text/plain", 8)
        {
            parsed.recommended_asset_sha256 = Self::parse_sha256sums(&sums_text, asset_name);
        }

        Ok(parsed)
    }

    /// Dual-source trusted public release lookup:
    /// 1) Official Aur Labs website manifest (`https://aurlabs.online/cleora/release.json`)
    /// 2) Official GitHub Releases fallback (`https://api.github.com/repos/B-max12/Cleora/releases/latest`)
    pub fn check_for_updates_trusted(current_version: &str) -> Result<UpdateCheckResult, String> {
        if let Ok(manifest_json) =
            Self::fetch_trusted_text(WEBSITE_RELEASE_MANIFEST_URL, "application/json", 8)
            && let Ok(parsed) = Self::parse_website_manifest_payload(current_version, &manifest_json)
        {
            return Ok(parsed);
        }

        Self::check_github_release(current_version, GITHUB_OWNER, GITHUB_REPO).map_err(|_| {
            "Could not reach Aur Labs or GitHub Releases. Check your internet connection and try again."
                .to_string()
        })
    }

    /// Inspects curl's dumped response headers to verify every HTTP redirect stayed on trusted hosts
    /// and optionally extracts the final response Content-Length.
    fn validate_redirect_headers(headers_text: &str) -> Result<Option<u64>, String> {
        let mut final_content_length: Option<u64> = None;
        for line in headers_text.lines() {
            let trimmed = line.trim();
            if let Some((key, val)) = trimmed.split_once(':') {
                let k = key.trim().to_ascii_lowercase();
                let v = val.trim();
                if k == "location" {
                    // Relative redirects keep the current trusted origin; absolute ones must pass allowlist.
                    if !v.starts_with('/') && !Self::is_trusted_update_url(v) {
                        return Err(format!(
                            "Blocked untrusted update redirect destination: {v}"
                        ));
                    }
                } else if k == "content-length"
                    && let Ok(len) = v.parse::<u64>()
                {
                    final_content_length = Some(len);
                }
            }
        }
        Ok(final_content_length)
    }

    /// User-initiated streaming download to `.part`, live progress + cancellation,
    /// fail-closed SHA-256 & redirect validation, and atomic promote into `updates_dir`.
    #[allow(clippy::too_many_arguments)]
    pub fn download_and_verify_update<F>(
        current_version: &str,
        target_version: &str,
        asset_name: &str,
        asset_url: &str,
        expected_sha256: Option<&str>,
        expected_size_bytes: Option<u64>,
        updates_dir: &Path,
        cancel_token: Arc<AtomicBool>,
        mut on_progress: F,
    ) -> Result<VerifiedUpdateArtifact, String>
    where
        F: FnMut(UpdateDownloadProgress),
    {
        if !Self::is_newer(current_version, target_version) {
            return Err(format!(
                "Downgrade protection blocked update v{target_version} (installed: v{current_version})."
            ));
        }

        if !Self::is_trusted_update_url(asset_url) {
            return Err("Blocked download from untrusted update host.".into());
        }

        let safe_name = Self::sanitize_asset_filename(asset_name)?;
        let clean_ver = target_version
            .trim()
            .trim_start_matches('v')
            .trim_start_matches('V');

        let normalized_expected_sha = match expected_sha256 {
            Some(raw) if !raw.trim().is_empty() => Some(
                Self::normalize_sha256(raw)
                    .ok_or_else(|| "Invalid SHA-256 checksum in release metadata.".to_string())?,
            ),
            _ => None,
        };

        fs::create_dir_all(updates_dir)
            .map_err(|e| format!("Failed to prepare updates directory: {e}"))?;

        let final_name = format!("cleora-v{clean_ver}-{safe_name}");
        let final_path = updates_dir.join(&final_name);
        if !Self::is_allowed_installer_extension(&final_path) {
            return Err(format!("Unsupported installer file type: {safe_name}"));
        }

        let part_path = updates_dir.join(format!("{final_name}.part"));
        let headers_path = updates_dir.join(format!("{final_name}.headers.tmp"));
        let _ = fs::remove_file(&part_path);
        let _ = fs::remove_file(&headers_path);

        cancel_token.store(false, Ordering::Relaxed);

        let headers_path_str = headers_path.to_string_lossy().to_string();
        let mut child = Command::new("curl")
            .args([
                "-fsSL",
                "--proto",
                "=https",
                "--proto-redir",
                "=https",
                "--tlsv1.2",
                "--max-redirs",
                "5",
                "--connect-timeout",
                "15",
                "--max-time",
                "600",
                "-D",
                &headers_path_str,
                "-H",
                "User-Agent: Cleora-Updater",
                asset_url,
            ])
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("Could not start verified update download: {e}"))?;

        let mut stdout = child
            .stdout
            .take()
            .ok_or_else(|| "Failed to attach download stream.".to_string())?;
        let mut part_file = File::create(&part_path)
            .map_err(|e| format!("Failed to create temporary update file: {e}"))?;

        let mut hasher = Sha256::new();
        let mut buf = [0u8; 65_536];
        let mut downloaded: u64 = 0;
        let mut last_emit = Instant::now() - Duration::from_secs(1);

        let stream_result: Result<(), String> = (|| {
            loop {
                if cancel_token.load(Ordering::Relaxed) {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err("Update download cancelled.".into());
                }

                let n = stdout
                    .read(&mut buf)
                    .map_err(|e| format!("Download stream interrupted: {e}"))?;
                if n == 0 {
                    break;
                }

                part_file
                    .write_all(&buf[..n])
                    .map_err(|e| format!("Failed writing update artifact: {e}"))?;
                hasher.update(&buf[..n]);
                downloaded += n as u64;

                if last_emit.elapsed() >= Duration::from_millis(80) {
                    let percent = expected_size_bytes
                        .filter(|&tot| tot > 0)
                        .map(|tot| ((downloaded as f64 / tot as f64) * 100.0).min(99.5));
                    on_progress(UpdateDownloadProgress {
                        version: clean_ver.to_string(),
                        asset_name: safe_name.clone(),
                        downloaded_bytes: downloaded,
                        total_bytes: expected_size_bytes,
                        percent,
                    });
                    last_emit = Instant::now();
                }
            }
            Ok(())
        })();

        if let Err(err) = stream_result {
            drop(part_file);
            let _ = fs::remove_file(&part_path);
            let _ = fs::remove_file(&headers_path);
            return Err(err);
        }

        let status = child
            .wait()
            .map_err(|e| format!("Download process wait failed: {e}"))?;
        if !status.success() {
            let mut err_text = String::new();
            if let Some(mut stderr) = child.stderr.take() {
                let _ = stderr.read_to_string(&mut err_text);
            }
            drop(part_file);
            let _ = fs::remove_file(&part_path);
            let _ = fs::remove_file(&headers_path);
            let detail = err_text.trim();
            return Err(if detail.is_empty() {
                "Update download failed. Check your connection and try again.".into()
            } else {
                format!("Update download failed: {detail}")
            });
        }

        // Validate every redirect header stayed strictly on trusted HTTPS hosts
        let headers_content = fs::read_to_string(&headers_path).unwrap_or_default();
        let _ = fs::remove_file(&headers_path);
        if let Err(redirect_err) = Self::validate_redirect_headers(&headers_content) {
            drop(part_file);
            let _ = fs::remove_file(&part_path);
            return Err(redirect_err);
        }

        if downloaded == 0 {
            drop(part_file);
            let _ = fs::remove_file(&part_path);
            return Err("Downloaded update file was empty and discarded.".into());
        }

        if let Some(expected_len) = expected_size_bytes
            && expected_len > 0
            && downloaded != expected_len
        {
            drop(part_file);
            let _ = fs::remove_file(&part_path);
            return Err(format!(
                "Update size verification failed (expected {expected_len} bytes, got {downloaded} bytes). File discarded."
            ));
        }

        let computed_sha256 = hasher.finalize_hex();
        let mut checksum_verified = false;
        if let Some(expected_hex) = normalized_expected_sha {
            if computed_sha256 != expected_hex {
                drop(part_file);
                let _ = fs::remove_file(&part_path);
                return Err(format!(
                    "SHA-256 integrity verification failed (expected {}, got {}). Unverified file deleted.",
                    &expected_hex[..12],
                    &computed_sha256[..12]
                ));
            }
            checksum_verified = true;
        }

        part_file
            .flush()
            .and_then(|_| part_file.sync_all())
            .map_err(|e| format!("Failed flushing verified update artifact: {e}"))?;
        drop(part_file);

        // Atomically promote verified `.part` file to final path
        let _ = fs::remove_file(&final_path);
        fs::rename(&part_path, &final_path).map_err(|e| {
            let _ = fs::remove_file(&part_path);
            format!("Failed to promote verified update artifact: {e}")
        })?;

        on_progress(UpdateDownloadProgress {
            version: clean_ver.to_string(),
            asset_name: safe_name.clone(),
            downloaded_bytes: downloaded,
            total_bytes: Some(downloaded),
            percent: Some(100.0),
        });

        Ok(VerifiedUpdateArtifact {
            version: clean_ver.to_string(),
            file_path: final_path.to_string_lossy().to_string(),
            asset_name: safe_name,
            size_bytes: downloaded,
            sha256_hex: computed_sha256,
            checksum_verified,
        })
    }

    /// Re-verifies a cached local update artifact on restart or before install handoff.
    pub fn verify_cached_update_file(file_path: &str, expected_sha256: Option<&str>) -> bool {
        let path = PathBuf::from(file_path);
        let Ok(meta) = fs::symlink_metadata(&path) else {
            return false;
        };
        if !meta.is_file() || meta.len() == 0 || !Self::is_allowed_installer_extension(&path) {
            return false;
        }
        if let Some(raw_expected) = expected_sha256
            && !raw_expected.trim().is_empty()
        {
            let Some(expected_hex) = Self::normalize_sha256(raw_expected) else {
                return false;
            };
            match Sha256::hash_file(&path) {
                Ok(actual) => actual == expected_hex,
                Err(_) => false,
            }
        } else {
            true
        }
    }

    /// Hands off an already-verified downloaded installer to the native OS installer / launcher.
    /// Never performs silent background installation or wipes user data.
    pub fn launch_verified_installer(
        file_path: &str,
        expected_sha256: Option<&str>,
    ) -> Result<String, String> {
        if !Self::verify_cached_update_file(file_path, expected_sha256) {
            return Err(
                "Cached update installer is missing or failed SHA-256 verification. Please download it again."
                    .into(),
            );
        }

        let path = PathBuf::from(file_path);
        let file_name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("installer")
            .to_string();

        #[cfg(target_os = "linux")]
        {
            if file_name.to_ascii_lowercase().ends_with(".appimage") {
                use std::os::unix::fs::PermissionsExt;
                if let Ok(meta) = fs::metadata(&path) {
                    let mut perms = meta.permissions();
                    perms.set_mode(perms.mode() | 0o755);
                    let _ = fs::set_permissions(&path, perms);
                }
                if Command::new(&path).spawn().is_ok() {
                    return Ok(format!(
                        "Launched verified AppImage {file_name}. You can close this window once the new version opens."
                    ));
                }
                // Fallback: open containing folder if FUSE/AppImage runtime isn't available
                let _ = crate::reveal_in_file_manager(file_path);
                return Ok(format!(
                    "Verified {file_name} is marked executable and revealed in your file manager."
                ));
            }

            if Command::new("xdg-open").arg(&path).spawn().is_ok() {
                return Ok(format!(
                    "Handed off {file_name} to your system package installer."
                ));
            }
            let _ = crate::reveal_in_file_manager(file_path);
            return Ok(format!(
                "Revealed verified installer {file_name} in your file manager."
            ));
        }

        #[cfg(target_os = "windows")]
        {
            Command::new("cmd")
                .args(["/C", "start", "", file_path])
                .spawn()
                .map_err(|e| format!("Failed to launch Windows installer: {e}"))?;
            return Ok(format!(
                "Launched verified Windows installer {file_name}. Follow the installer prompts to finish updating."
            ));
        }

        #[cfg(target_os = "macos")]
        {
            Command::new("open")
                .arg(&path)
                .spawn()
                .map_err(|e| format!("Failed to open macOS installer: {e}"))?;
            return Ok(format!(
                "Opened verified installer {file_name}. Drag Cleora to Applications to finish updating."
            ));
        }

        #[allow(unreachable_code)]
        Err("Installer handoff is not supported on this operating system.".into())
    }

    /// Safely opens a verified `https://` or `mailto:` destination via the native OS handler.
    pub fn open_verified_external_url(raw_url: &str) -> Result<(), String> {
        let url = raw_url.trim();
        if url.is_empty() || url.chars().any(|c| c.is_control()) {
            return Err("Invalid external link.".into());
        }
        let lower = url.to_ascii_lowercase();
        if !(lower.starts_with("https://") || lower.starts_with("mailto:")) {
            return Err("Only HTTPS and mailto links are permitted.".into());
        }

        #[cfg(target_os = "linux")]
        {
            if Command::new("xdg-open").arg(url).spawn().is_ok() {
                return Ok(());
            }
            if Command::new("gio").args(["open", url]).spawn().is_ok() {
                return Ok(());
            }
            return Err("Could not open link on this system.".into());
        }

        #[cfg(target_os = "windows")]
        {
            Command::new("cmd")
                .args(["/C", "start", "", url])
                .spawn()
                .map_err(|e| format!("Could not open link: {e}"))?;
            return Ok(());
        }

        #[cfg(target_os = "macos")]
        {
            Command::new("open")
                .arg(url)
                .spawn()
                .map_err(|e| format!("Could not open link: {e}"))?;
            return Ok(());
        }

        #[allow(unreachable_code)]
        Err("External link handler is not supported on this platform.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_sha256_nist_vectors() {
        let empty = Sha256::new().finalize_hex();
        assert_eq!(
            empty,
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );

        let mut h_abc = Sha256::new();
        h_abc.update(b"abc");
        assert_eq!(
            h_abc.finalize_hex(),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );

        let mut h_two_blocks = Sha256::new();
        h_two_blocks.update(b"abcdbcdecdefdefgefghfghighijhijk");
        h_two_blocks.update(b"ijkljklmklmnlmnomnopnopq");
        assert_eq!(
            h_two_blocks.finalize_hex(),
            "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"
        );
    }

    #[test]
    fn test_trusted_host_allowlist() {
        assert!(UpdateChecker::is_trusted_update_url(
            "https://aurlabs.online/cleora/release.json"
        ));
        assert!(UpdateChecker::is_trusted_update_url(
            "https://releases.aurlabs.online/cleora/Cleora.AppImage"
        ));
        assert!(UpdateChecker::is_trusted_update_url(
            "https://api.github.com/repos/B-max12/Cleora/releases/latest"
        ));
        assert!(UpdateChecker::is_trusted_update_url(
            "https://github.com/B-max12/Cleora/releases/download/v0.5.0/Cleora.AppImage"
        ));
        assert!(UpdateChecker::is_trusted_update_url(
            "https://objects.githubusercontent.com/github-production-release-asset/123"
        ));
        assert!(UpdateChecker::is_trusted_update_url(
            "https://release-assets.githubusercontent.com/github-production-release-asset/123"
        ));

        // Reject HTTP, spoofed subdomains, credentials, non-443 ports, and third-party hosts
        assert!(!UpdateChecker::is_trusted_update_url(
            "http://aurlabs.online/cleora/release.json"
        ));
        assert!(!UpdateChecker::is_trusted_update_url(
            "https://evil-aurlabs.online/cleora/release.json"
        ));
        assert!(!UpdateChecker::is_trusted_update_url(
            "https://aurlabs.online.evil.com/release.json"
        ));
        assert!(!UpdateChecker::is_trusted_update_url(
            "https://aurlabs.online@evil.com/release.json"
        ));
        assert!(!UpdateChecker::is_trusted_update_url(
            "https://aurlabs.online:8443/release.json"
        ));
        assert!(!UpdateChecker::is_trusted_update_url(
            "https://example.com/cleora.AppImage"
        ));
    }

    #[test]
    fn test_semver_comparison_and_github_payload_parse() {
        assert!(UpdateChecker::is_newer("0.3.0", "0.4.0"));
        assert!(UpdateChecker::is_newer("0.4.0", "v0.5.0"));
        assert!(!UpdateChecker::is_newer("0.4.0", "0.4.0"));
        assert!(!UpdateChecker::is_newer("0.4.0", "0.3.9"));

        let sample = r#"{
            "tag_name": "v0.5.0",
            "html_url": "https://github.com/B-max12/Cleora/releases/tag/v0.5.0",
            "body": "Faster scans & Community Hub",
            "published_at": "2026-12-27T00:00:00Z",
            "assets": [
                {"name": "Cleora_0.5.0_amd64.AppImage", "size": 42000000, "browser_download_url": "https://github.com/B-max12/Cleora/releases/download/v0.5.0/Cleora_0.5.0_amd64.AppImage"},
                {"name": "Cleora_0.5.0_x64-setup.exe", "size": 38000000, "browser_download_url": "https://github.com/B-max12/Cleora/releases/download/v0.5.0/Cleora_0.5.0_x64-setup.exe"},
                {"name": "Cleora_0.5.0_aarch64.dmg", "size": 36000000, "browser_download_url": "https://github.com/B-max12/Cleora/releases/download/v0.5.0/Cleora_0.5.0_aarch64.dmg"}
            ]
        }"#;
        let parsed = UpdateChecker::parse_release_payload("0.4.0", sample).unwrap();
        assert!(parsed.update_available);
        assert_eq!(parsed.latest_version, "0.5.0");
        assert_eq!(parsed.source_channel, "github_releases");
        assert!(parsed.recommended_asset_url.is_some());
        assert!(parsed.recommended_asset_size_bytes.is_some());
    }

    #[test]
    fn test_website_manifest_and_sha256sums_parse() {
        let valid_hash = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
        let platform_key = UpdateChecker::current_platform_key();
        let manifest = format!(
            r#"{{
                "version": "0.5.0",
                "release_url": "https://aurlabs.online/cleora",
                "release_notes": "Official Aur Labs release",
                "published_at": "2026-12-28T00:00:00Z",
                "artifacts": {{
                    "{platform_key}": {{
                        "name": "Cleora_0.5.0.AppImage",
                        "url": "https://aurlabs.online/downloads/Cleora_0.5.0.AppImage",
                        "sha256": "{valid_hash}",
                        "size_bytes": 123456
                    }}
                }}
            }}"#
        );

        let parsed = UpdateChecker::parse_website_manifest_payload("0.4.0", &manifest).unwrap();
        assert!(parsed.update_available);
        assert_eq!(parsed.source_channel, "aurlabs_website");
        assert_eq!(parsed.recommended_asset_sha256.as_deref(), Some(valid_hash));
        assert_eq!(parsed.recommended_asset_size_bytes, Some(123456));

        let sums = format!(
            "# checksums\n{valid_hash}  Cleora_0.5.0_amd64.AppImage\n0000000000000000000000000000000000000000000000000000000000000000  other.deb\n"
        );
        assert_eq!(
            UpdateChecker::parse_sha256sums(&sums, "Cleora_0.5.0_amd64.AppImage").as_deref(),
            Some(valid_hash)
        );
        assert_eq!(UpdateChecker::parse_sha256sums(&sums, "missing.deb"), None);
    }

    #[test]
    fn test_cached_file_verification_and_downgrade_rejection() {
        let dir = tempfile::tempdir().unwrap();
        let artifact = dir.path().join("cleora-v0.5.0-Cleora.AppImage");
        fs::write(&artifact, b"abc").unwrap();

        let expected = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
        let wrong = "0000000000000000000000000000000000000000000000000000000000000000";

        assert!(UpdateChecker::verify_cached_update_file(
            artifact.to_str().unwrap(),
            Some(expected)
        ));
        assert!(!UpdateChecker::verify_cached_update_file(
            artifact.to_str().unwrap(),
            Some(wrong)
        ));

        // Downgrade protection must block downloading equal/older versions
        let res = UpdateChecker::download_and_verify_update(
            "0.4.0",
            "0.4.0",
            "Cleora.AppImage",
            "https://aurlabs.online/Cleora.AppImage",
            Some(expected),
            Some(3),
            dir.path(),
            Arc::new(AtomicBool::new(false)),
            |_| {},
        );
        assert!(res.is_err());

        // Redirect header validation must reject untrusted host redirects
        assert!(
            UpdateChecker::validate_redirect_headers(
                "HTTP/2 302\r\nlocation: https://objects.githubusercontent.com/file\r\ncontent-length: 42\r\n"
            )
            .is_ok()
        );
        assert!(
            UpdateChecker::validate_redirect_headers(
                "HTTP/2 302\r\nlocation: https://evil.example.com/malware.exe\r\n"
            )
            .is_err()
        );
    }
}
