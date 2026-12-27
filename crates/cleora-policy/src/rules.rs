use crate::risk::RiskLevel;
use serde::{Deserialize, Serialize};
use std::fs::File;
use std::io::Read;
use std::path::Path;

const CACHEDIR_TAG_SIGNATURE: &str = "Signature: 8a477f597d28d172789f06886806bc55";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClassificationRule {
    pub id: String,
    pub name: String,
    pub ecosystem: String,
    pub target_patterns: Vec<String>,
    pub required_manifests: Vec<String>,
    pub negative_guards: Vec<String>,
    pub default_risk: RiskLevel,
    pub rebuild_hint: String,
}

pub struct RuleEngine {
    rules: Vec<ClassificationRule>,
    cachedir_tag_rule: ClassificationRule,
}

impl Default for RuleEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl RuleEngine {
    pub fn new() -> Self {
        Self {
            rules: Self::default_rules(),
            cachedir_tag_rule: ClassificationRule {
                id: "cachedir-tag".into(),
                name: "Standard Cache Directory (CACHEDIR.TAG)".into(),
                ecosystem: "cache".into(),
                target_patterns: vec![],
                required_manifests: vec![],
                negative_guards: vec![],
                default_risk: RiskLevel::R1Low,
                rebuild_hint: "Explicitly marked as regenerable cache via CACHEDIR.TAG standard."
                    .into(),
            },
        }
    }

    pub fn default_rules() -> Vec<ClassificationRule> {
        vec![
            ClassificationRule {
                id: "rust-target".into(),
                name: "Rust Build Output".into(),
                ecosystem: "rust".into(),
                target_patterns: vec!["target".into()],
                required_manifests: vec!["Cargo.toml".into()],
                negative_guards: vec!["src".into(), "tests".into(), "benches".into()],
                default_risk: RiskLevel::R2Moderate,
                rebuild_hint: "Rebuildable with cargo build when you next compile the project."
                    .into(),
            },
            ClassificationRule {
                id: "node-modules".into(),
                name: "Node.js Dependencies".into(),
                ecosystem: "node".into(),
                target_patterns: vec!["node_modules".into()],
                required_manifests: vec!["package.json".into()],
                negative_guards: vec!["src".into(), "app".into(), "pages".into()],
                default_risk: RiskLevel::R2Moderate,
                rebuild_hint: "Reinstallable with npm install or pnpm install.".into(),
            },
            ClassificationRule {
                id: "web-framework-builds".into(),
                name: "Web Framework Build Cache".into(),
                ecosystem: "web".into(),
                target_patterns: vec![
                    ".next".into(),
                    ".nuxt".into(),
                    ".turbo".into(),
                    ".svelte-kit".into(),
                    ".parcel-cache".into(),
                    ".astro".into(),
                    ".vite".into(),
                ],
                required_manifests: vec!["package.json".into()],
                negative_guards: vec!["src".into(), "app".into(), "pages".into()],
                default_risk: RiskLevel::R1Low,
                rebuild_hint: "Regenerated automatically on your next dev server or production build."
                    .into(),
            },
            ClassificationRule {
                id: "terraform-cache".into(),
                name: "Terraform Provider Cache".into(),
                ecosystem: "terraform".into(),
                target_patterns: vec![".terraform".into()],
                required_manifests: vec![],
                negative_guards: vec!["src".into()],
                default_risk: RiskLevel::R2Moderate,
                rebuild_hint: "Reinstallable anytime with terraform init.".into(),
            },
            ClassificationRule {
                id: "electron-chromium-cache".into(),
                name: "Electron and Chromium App Cache".into(),
                ecosystem: "electron".into(),
                target_patterns: vec![
                    "GPUCache".into(),
                    "Code Cache".into(),
                    "DawnCache".into(),
                    "DawnGraphiteCache".into(),
                    "DawnWebGPUCache".into(),
                    "GrShaderCache".into(),
                    "ShaderCache".into(),
                    "Cache_Data".into(),
                ],
                required_manifests: vec![],
                negative_guards: vec![],
                default_risk: RiskLevel::R1Low,
                rebuild_hint: "Recreated automatically when the desktop app next launches.".into(),
            },
            ClassificationRule {
                id: "python-cache".into(),
                name: "Python Bytecode Cache".into(),
                ecosystem: "python".into(),
                target_patterns: vec![
                    "__pycache__".into(),
                    ".pytest_cache".into(),
                    ".mypy_cache".into(),
                    ".ruff_cache".into(),
                ],
                required_manifests: vec![],
                negative_guards: vec![],
                default_risk: RiskLevel::R1Low,
                rebuild_hint: "Regenerates automatically on next Python execution.".into(),
            },
            ClassificationRule {
                id: "python-venv".into(),
                name: "Python Virtual Environment".into(),
                ecosystem: "python".into(),
                target_patterns: vec![".venv".into(), "venv".into(), ".tox".into()],
                required_manifests: vec![
                    "requirements.txt".into(),
                    "pyproject.toml".into(),
                    "Pipfile".into(),
                ],
                negative_guards: vec!["src".into(), "*.py".into()],
                default_risk: RiskLevel::R2Moderate,
                rebuild_hint: "Rebuildable by creating a fresh Python virtual environment.".into(),
            },
            ClassificationRule {
                id: "flutter-build".into(),
                name: "Flutter Build Output".into(),
                ecosystem: "flutter".into(),
                target_patterns: vec!["build".into(), ".dart_tool".into()],
                required_manifests: vec!["pubspec.yaml".into()],
                negative_guards: vec![
                    "lib".into(),
                    "android".into(),
                    "ios".into(),
                    "web".into(),
                ],
                default_risk: RiskLevel::R2Moderate,
                rebuild_hint: "Rebuildable with flutter build or flutter pub get.".into(),
            },
            ClassificationRule {
                id: "cmake-build".into(),
                name: "CMake Build Directory".into(),
                ecosystem: "cmake".into(),
                target_patterns: vec![
                    "build".into(),
                    "cmake-build-debug".into(),
                    "cmake-build-release".into(),
                ],
                required_manifests: vec!["CMakeCache.txt".into(), "CMakeLists.txt".into()],
                negative_guards: vec!["src".into(), "include".into()],
                default_risk: RiskLevel::R2Moderate,
                rebuild_hint: "Rebuildable with CMake build commands.".into(),
            },
            ClassificationRule {
                id: "go-cache".into(),
                name: "Go Build Cache".into(),
                ecosystem: "go".into(),
                target_patterns: vec!["go-build".into(), "cache".into()],
                required_manifests: vec!["go.mod".into()],
                negative_guards: vec!["cmd".into(), "pkg".into(), "internal".into()],
                default_risk: RiskLevel::R1Low,
                rebuild_hint: "Regenerable with go build or go test.".into(),
            },
            ClassificationRule {
                id: "gradle-cache".into(),
                name: "Gradle Build Cache".into(),
                ecosystem: "gradle".into(),
                target_patterns: vec![".gradle".into(), "caches".into()],
                required_manifests: vec![
                    "build.gradle".into(),
                    "build.gradle.kts".into(),
                    "gradlew".into(),
                ],
                negative_guards: vec!["src".into()],
                default_risk: RiskLevel::R2Moderate,
                rebuild_hint: "Rebuildable with gradlew build.".into(),
            },
            ClassificationRule {
                id: "maven-target".into(),
                name: "Maven Target Output".into(),
                ecosystem: "maven".into(),
                target_patterns: vec!["target".into()],
                required_manifests: vec!["pom.xml".into()],
                negative_guards: vec!["src".into()],
                default_risk: RiskLevel::R2Moderate,
                rebuild_hint: "Rebuildable with mvn clean compile.".into(),
            },
            ClassificationRule {
                id: "xcode-deriveddata".into(),
                name: "Xcode DerivedData".into(),
                ecosystem: "xcode".into(),
                target_patterns: vec!["DerivedData".into()],
                required_manifests: vec![],
                negative_guards: vec![],
                default_risk: RiskLevel::R1Low,
                rebuild_hint: "Regenerated automatically by Xcode on next build.".into(),
            },
            ClassificationRule {
                id: "unity-library".into(),
                name: "Unity Library Cache".into(),
                ecosystem: "unity".into(),
                target_patterns: vec!["Library".into(), "Temp".into(), "Obj".into()],
                required_manifests: vec!["ProjectSettings".into()],
                negative_guards: vec!["Assets".into(), "Packages".into()],
                default_risk: RiskLevel::R2Moderate,
                rebuild_hint: "Reimported by Unity Engine upon opening the project.".into(),
            },
            ClassificationRule {
                id: "unreal-intermediate".into(),
                name: "Unreal Intermediate and Saved".into(),
                ecosystem: "unreal".into(),
                target_patterns: vec!["Intermediate".into(), "Saved".into()],
                required_manifests: vec![],
                negative_guards: vec!["Source".into(), "Content".into(), "Config".into()],
                default_risk: RiskLevel::R2Moderate,
                rebuild_hint: "Regenerated automatically by Unreal Engine during build.".into(),
            },
        ]
    }

    /// Checks whether `dir_path` contains a valid Freedesktop `CACHEDIR.TAG` marker file.
    pub fn has_valid_cachedir_tag(dir_path: &Path) -> bool {
        let tag_path = dir_path.join("CACHEDIR.TAG");
        let Ok(mut f) = File::open(&tag_path) else {
            return false;
        };
        let mut buf = [0u8; 64];
        let Ok(n) = f.read(&mut buf) else {
            return false;
        };
        std::str::from_utf8(&buf[..n])
            .map(|s| s.starts_with(CACHEDIR_TAG_SIGNATURE))
            .unwrap_or(false)
    }

    /// Evaluates if a given directory path matches a rule, respecting negative guards
    /// and standard `CACHEDIR.TAG` cache markers.
    pub fn evaluate_directory(&self, dir_name: &str, dir_path: &Path) -> Option<&ClassificationRule> {
        let guards = ["src", "lib", "tests", "include", "components", "pages"];
        if guards.contains(&dir_name) {
            return None;
        }

        // First match explicit named rules
        for rule in &self.rules {
            if rule.target_patterns.iter().any(|pattern| pattern == dir_name) {
                if let Some(parent) = dir_path.parent() {
                    let has_manifest = rule.required_manifests.is_empty()
                        || rule
                            .required_manifests
                            .iter()
                            .any(|m| parent.join(m).exists());

                    if has_manifest {
                        return Some(rule);
                    }
                } else if rule.required_manifests.is_empty() {
                    return Some(rule);
                }
            }
        }

        // Fallback: standard CACHEDIR.TAG directory marker
        if Self::has_valid_cachedir_tag(dir_path) {
            return Some(&self.cachedir_tag_rule);
        }

        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_src_is_never_classified_as_cache() {
        let engine = RuleEngine::new();
        let path = Path::new("/projects/app/src");
        assert!(engine.evaluate_directory("src", path).is_none());
    }

    #[test]
    fn test_python_cache_is_r1() {
        let engine = RuleEngine::new();
        let path = Path::new("/projects/app/__pycache__");
        let rule = engine.evaluate_directory("__pycache__", path).unwrap();
        assert_eq!(rule.default_risk, RiskLevel::R1Low);
    }

    #[test]
    fn test_cachedir_tag_and_modern_web_and_electron_rules() {
        let tmp = tempfile::tempdir().unwrap();
        let engine = RuleEngine::new();

        // 1. CACHEDIR.TAG detection
        let custom_cache = tmp.path().join("my_tool_cache");
        std::fs::create_dir_all(&custom_cache).unwrap();
        std::fs::write(
            custom_cache.join("CACHEDIR.TAG"),
            "Signature: 8a477f597d28d172789f06886806bc55\n# Created by Cleora test\n",
        )
        .unwrap();
        let tag_rule = engine
            .evaluate_directory("my_tool_cache", &custom_cache)
            .unwrap();
        assert_eq!(tag_rule.id, "cachedir-tag");
        assert_eq!(tag_rule.default_risk, RiskLevel::R1Low);

        // 2. Web framework (.next, .turbo, .svelte-kit, .nuxt)
        let web_app = tmp.path().join("webapp");
        std::fs::create_dir_all(web_app.join(".next")).unwrap();
        std::fs::write(web_app.join("package.json"), b"{}").unwrap();
        let next_rule = engine
            .evaluate_directory(".next", &web_app.join(".next"))
            .unwrap();
        assert_eq!(next_rule.ecosystem, "web");

        // 3. Terraform & Electron GPUCache
        let tf = tmp.path().join("infra/.terraform");
        std::fs::create_dir_all(&tf).unwrap();
        assert_eq!(
            engine.evaluate_directory(".terraform", &tf).unwrap().ecosystem,
            "terraform"
        );
        let gpu = tmp.path().join("app/GPUCache");
        std::fs::create_dir_all(&gpu).unwrap();
        assert_eq!(
            engine.evaluate_directory("GPUCache", &gpu).unwrap().ecosystem,
            "electron"
        );
    }
}
