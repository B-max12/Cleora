use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RiskLevel {
    /// R0: Protected / blocked. Absolutely cannot be cleaned up.
    R0Protected,
    /// R1: Review: usually regenerable (caches).
    R1Low,
    /// R2: Review: reproducibility-dependent (node_modules, target, .venv).
    R2Moderate,
    /// R3: High consequence (downloads, photos, duplicate documents).
    R3High,
    /// R4: Special operation (uninstallation, permanent deletion).
    R4Special,
}

impl RiskLevel {
    pub fn is_actionable(&self) -> bool {
        !matches!(self, RiskLevel::R0Protected)
    }

    pub fn display_label(&self) -> &'static str {
        match self {
            RiskLevel::R0Protected => "Protected (Blocked)",
            RiskLevel::R1Low => "Low Risk (Regenerable)",
            RiskLevel::R2Moderate => "Moderate Risk (Reproducible)",
            RiskLevel::R3High => "High Consequence (User Files)",
            RiskLevel::R4Special => "Special Operation (System/App)",
        }
    }
}

