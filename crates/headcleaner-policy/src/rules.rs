use crate::risk::RiskLevel;
use serde::{Deserialize, Serialize};
use std::path::Path;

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
                rebuild_hint: "Rebuildable with `cargo build`. Recompilation takes time.".into(),
            },
            ClassificationRule {
                id: "node-modules".into(),
                name: "Node.js Dependencies".into(),
                ecosystem: "node".into(),
                target_patterns: vec!["node_modules".into()],
                required_manifests: vec!["package.json".into()],
                negative_guards: vec!["src".into(), "app".into(), "pages".into()],
                default_risk: RiskLevel::R2Moderate,
                rebuild_hint: "Reinstallable with `npm install` or `pnpm install`. Requires network.".into(),
            },
            ClassificationRule {
                id: "python-cache".into(),
                name: "Python Bytecode Cache".into(),
                ecosystem: "python".into(),
                target_patterns: vec!["__pycache__".into(), ".pytest_cache".into(), ".mypy_cache".into(), ".ruff_cache".into()],
                required_manifests: vec![],
                negative_guards: vec![],
                default_risk: RiskLevel::R1Low,
                rebuild_hint: "Regenerates automatically on next python execution.".into(),
            },
            ClassificationRule {
                id: "python-venv".into(),
                name: "Python Virtual Environment".into(),
                ecosystem: "python".into(),
                target_patterns: vec![".venv".into(), "venv".into(), ".tox".into()],
                required_manifests: vec!["requirements.txt".into(), "pyproject.toml".into(), "Pipfile".into()],
                negative_guards: vec!["src".into(), "*.py".into()],
                default_risk: RiskLevel::R2Moderate,
                rebuild_hint: "Rebuildable with `python -m venv` and package installation.".into(),
            },
            ClassificationRule {
                id: "flutter-build".into(),
                name: "Flutter Build Output".into(),
                ecosystem: "flutter".into(),
                target_patterns: vec!["build".into(), ".dart_tool".into()],
                required_manifests: vec!["pubspec.yaml".into()],
                negative_guards: vec!["lib".into(), "android".into(), "ios".into(), "web".into()],
                default_risk: RiskLevel::R2Moderate,
                rebuild_hint: "Rebuildable with `flutter build` or `flutter clean`.".into(),
            },
            ClassificationRule {
                id: "cmake-build".into(),
                name: "CMake Build Directory".into(),
                ecosystem: "cmake".into(),
                target_patterns: vec!["build".into(), "cmake-build-debug".into(), "cmake-build-release".into()],
                required_manifests: vec!["CMakeCache.txt".into(), "CMakeLists.txt".into()],
                negative_guards: vec!["src".into(), "include".into()],
                default_risk: RiskLevel::R2Moderate,
                rebuild_hint: "Rebuildable with `cmake --build .`.".into(),
            },
        ]
    }

    /// Evaluates if a given directory path matches a rule, respecting negative guards.
    pub fn evaluate_directory(&self, dir_name: &str, dir_path: &Path) -> Option<&ClassificationRule> {
        // Negative guard: if this directory itself is a negative guard (e.g. "src", "lib"), NEVER match
        let guards = ["src", "lib", "tests", "include", "components", "pages"];
        if guards.contains(&dir_name) {
            return None;
        }

        for rule in &self.rules {
            if rule.target_patterns.iter().any(|pattern| pattern == dir_name) {
                // If required manifests exist, check parent
                if let Some(parent) = dir_path.parent() {
                    let has_manifest = rule.required_manifests.is_empty()
                        || rule.required_manifests.iter().any(|m| parent.join(m).exists());

                    if has_manifest {
                        return Some(rule);
                    }
                } else if rule.required_manifests.is_empty() {
                    return Some(rule);
                }
            }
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
}

