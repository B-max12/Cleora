use crate::catalog::SpaceHogAdvisor;
use cleora_platform::ToolRunner;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DevEnvironmentItem {
    pub id: String,
    pub name: String,
    pub category: String,
    pub version: Option<String>,
    pub path: String,
    pub size_bytes: u64,
    pub safety_classification: String,
    pub recommendation: String,
    pub consequences: String,
    pub recovery_option: String,
    pub action_id: Option<String>,
}

pub struct DeveloperToolbox;

impl DeveloperToolbox {
    pub fn analyze(project_root: Option<&Path>) -> Vec<DevEnvironmentItem> {
        let home = ToolRunner::home_dir();
        Self::analyze_with_home(&home, project_root)
    }

    pub fn analyze_with_home(home: &Path, project_root: Option<&Path>) -> Vec<DevEnvironmentItem> {
        let mut items = Vec::new();

        struct Spec<'a> {
            id: &'a str,
            name: &'a str,
            category: &'a str,
            bin: Option<&'a str>,
            ver_args: &'a [&'a str],
            path: PathBuf,
            safety: &'a str,
            rec: &'a str,
            conseq: &'a str,
            recovery: &'a str,
            action_id: Option<&'a str>,
        }

        let candidates = vec![
            Spec {
                id: "android-sdk",
                name: "Android SDK and Emulators",
                category: "Android",
                bin: None,
                ver_args: &[],
                path: home.join("Android"),
                safety: "Relocate with Awareness",
                rec: "Move SDK and system images to a secondary SSD or HDD if system drive is low.",
                conseq: "Moving via verified symlink keeps Android Studio and Gradle working.",
                recovery: "Undo symlink move at any time from Overview or Smart Drive Advisor.",
                action_id: None,
            },
            Spec {
                id: "android-avd",
                name: "Android AVD and Build Cache",
                category: "Android",
                bin: None,
                ver_args: &[],
                path: home.join(".android"),
                safety: "Safe Cache Clean",
                rec: "Clean AVD and Android build cache directories.",
                conseq: "Emulator snapshots and build caches regenerate automatically on next run.",
                recovery: "Moved to OS Trash via allow listed cleaner.",
                action_id: Some("android-avd-clean"),
            },
            Spec {
                id: "gradle-cache",
                name: "Gradle Cache and Wrappers",
                category: "Java and Android",
                bin: Some("java"),
                ver_args: &["-version"],
                path: home.join(".gradle"),
                safety: "Safe Cache Clean",
                rec: "Clean ~/.gradle/caches to reclaim downloaded JARs and wrapper zips.",
                conseq: "Next Gradle build will re download required dependencies.",
                recovery: "Moved to OS Trash via allow listed cleaner.",
                action_id: Some("gradle-cache-clean"),
            },
            Spec {
                id: "maven-repo",
                name: "Maven Local Repository",
                category: "Java",
                bin: Some("java"),
                ver_args: &["-version"],
                path: home.join(".m2/repository"),
                safety: "Relocate with Awareness",
                rec: "Review old dependency versions inside ~/.m2/repository.",
                conseq: "Maven will re download artifacts on next offline/online build.",
                recovery: "Move unused folders to Trash.",
                action_id: None,
            },
            Spec {
                id: "rust-cargo",
                name: "Rust Cargo Registry and Git Cache",
                category: "Rust",
                bin: Some("rustc"),
                ver_args: &["--version"],
                path: home.join(".cargo"),
                safety: "Safe Cache Clean",
                rec: "Clean Cargo registry cache and git db archives.",
                conseq: "Cargo will re fetch crate archives when building new projects.",
                recovery: "Moved to OS Trash via allow listed cleaner.",
                action_id: Some("cargo-cache-clean"),
            },
            Spec {
                id: "node-npm",
                name: "Node npm Package Cache",
                category: "Node.js",
                bin: Some("node"),
                ver_args: &["--version"],
                path: home.join(".npm"),
                safety: "Safe Tool Clean",
                rec: "Run npm cache clean to purge cached tarballs.",
                conseq: "Zero impact on existing node_modules folders.",
                recovery: "Packages are re downloaded automatically from npm registry.",
                action_id: Some("npm-cache-clean"),
            },
            Spec {
                id: "node-pnpm",
                name: "pnpm Content Addressable Store",
                category: "Node.js",
                bin: Some("node"),
                ver_args: &["--version"],
                path: home.join(".local/share/pnpm/store"),
                safety: "Safe Tool Clean",
                rec: "Prune unreferenced packages from the pnpm store.",
                conseq: "Only unreferenced package versions are removed.",
                recovery: "Packages are re fetched on next pnpm install.",
                action_id: Some("pnpm-store-prune"),
            },
            Spec {
                id: "flutter-pub",
                name: "Flutter and Dart Pub Cache",
                category: "Flutter",
                bin: Some("dart"),
                ver_args: &["--version"],
                path: home.join(".pub-cache"),
                safety: "Safe Cache Clean",
                rec: "Clean ~/.pub-cache and ~/.dartServer.",
                conseq: "Run flutter pub get in active projects to restore packages.",
                recovery: "Moved to OS Trash via allow listed cleaner.",
                action_id: Some("pub-cache-clean"),
            },
            Spec {
                id: "python-pip",
                name: "Python pip Wheel Cache",
                category: "Python",
                bin: Some("python3"),
                ver_args: &["--version"],
                path: home.join(".cache/pip"),
                safety: "Safe Cache Clean",
                rec: "Clean pip wheel and HTTP download cache.",
                conseq: "Active virtual environments remain untouched.",
                recovery: "Re downloaded automatically on next pip install.",
                action_id: Some("user-cache-clean"),
            },
            Spec {
                id: "python-uv",
                name: "Python uv Package Cache",
                category: "Python",
                bin: Some("python3"),
                ver_args: &["--version"],
                path: home.join(".cache/uv"),
                safety: "Safe Cache Clean",
                rec: "Clean uv cached wheels and archives if disk space is tight.",
                conseq: "Active virtual environments remain intact.",
                recovery: "Re downloaded automatically on next uv sync.",
                action_id: None,
            },
            Spec {
                id: "python-conda",
                name: "Conda Environments and Packages",
                category: "Python",
                bin: Some("python3"),
                ver_args: &["--version"],
                path: home.join(".conda"),
                safety: "Keep or Inspect Carefully",
                rec: "Inspect unused Conda environments before removing.",
                conseq: "Removing active environments breaks projects relying on them.",
                recovery: "Recreate from environment.yml.",
                action_id: None,
            },
            Spec {
                id: "docker-rootless",
                name: "Docker Rootless Images and Volumes",
                category: "Docker",
                bin: Some("docker"),
                ver_args: &["--version"],
                path: home.join(".local/share/docker"),
                safety: "Safe Tool Clean",
                rec: "Prune dangling images and stopped containers.",
                conseq: "Unused images and build cache are reclaimed; running containers stay intact.",
                recovery: "Images can be re pulled from registry.",
                action_id: Some("docker-prune"),
            },
        ];

        for spec in candidates {
            if spec.path.exists() {
                let sz = SpaceHogAdvisor::fast_dir_size(&spec.path, 60_000);
                if sz > 0 {
                    let version = spec
                        .bin
                        .and_then(|b| Self::probe_version(b, spec.ver_args));
                    items.push(DevEnvironmentItem {
                        id: spec.id.to_string(),
                        name: spec.name.to_string(),
                        category: spec.category.to_string(),
                        version,
                        path: spec.path.to_string_lossy().to_string(),
                        size_bytes: sz,
                        safety_classification: spec.safety.to_string(),
                        recommendation: spec.rec.to_string(),
                        consequences: spec.conseq.to_string(),
                        recovery_option: spec.recovery.to_string(),
                        action_id: spec.action_id.map(|s| s.to_string()),
                    });
                }
            }
        }

        if let Some(root) = project_root {
            let git_dir = root.join(".git");
            if git_dir.exists() {
                let git_sz = SpaceHogAdvisor::fast_dir_size(&git_dir, 50_000);
                let git_ver = Self::probe_version("git", &["--version"]);
                items.push(DevEnvironmentItem {
                    id: "git-repo".to_string(),
                    name: "Git Repository History (Protected)".to_string(),
                    category: "Git".to_string(),
                    version: git_ver,
                    path: git_dir.to_string_lossy().to_string(),
                    size_bytes: git_sz,
                    safety_classification: "Protected (R0)".to_string(),
                    recommendation: "Read only inspection. Never delete .git directories."
                        .to_string(),
                    consequences: "Deleting .git destroys commit history and local branches."
                        .to_string(),
                    recovery_option: "Protected by Cleora Policy Engine.".to_string(),
                    action_id: None,
                });
            }
        }

        items.sort_by_key(|i| std::cmp::Reverse(i.size_bytes));
        items
    }

    fn probe_version(bin: &str, args: &[&str]) -> Option<String> {
        if !ToolRunner::has_command(bin) {
            return None;
        }
        let out = Command::new(bin).args(args).output().ok()?;
        let combined = if out.stdout.is_empty() {
            String::from_utf8_lossy(&out.stderr).to_string()
        } else {
            String::from_utf8_lossy(&out.stdout).to_string()
        };
        combined
            .lines()
            .next()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn test_developer_toolbox_detects_python_and_protected_git() {
        let tmp = tempfile::tempdir().unwrap();
        let home = tmp.path();
        fs::create_dir_all(home.join(".cache/pip")).unwrap();
        fs::write(home.join(".cache/pip/wheel.whl"), vec![0u8; 4096]).unwrap();

        let proj = home.join("my_project");
        fs::create_dir_all(proj.join(".git/objects")).unwrap();
        fs::write(proj.join(".git/objects/pack"), vec![0u8; 2048]).unwrap();

        let items = DeveloperToolbox::analyze_with_home(home, Some(&proj));
        assert!(items.iter().any(|i| i.id == "python-pip"));
        assert!(
            items
                .iter()
                .any(|i| i.id == "git-repo" && i.safety_classification.contains("Protected"))
        );
    }
}

