pub mod guards;
pub mod protected_paths;
pub mod risk;
pub mod rules;

pub use guards::{GitGuard, GitWorktreeStatus};
pub use protected_paths::ProtectedPathEngine;
pub use risk::RiskLevel;
pub use rules::{ClassificationRule, RuleEngine};

