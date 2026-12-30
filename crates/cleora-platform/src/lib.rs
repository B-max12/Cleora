pub mod autostart;
pub mod health;
pub mod inventory;
pub mod reveal;
pub mod runner;
pub mod startup;
pub mod trash;
pub mod updater;
pub mod volumes;

pub use autostart::AutostartManager;
pub use health::{SystemHealthProvider, SystemHealthReport};
pub use inventory::{InstalledSoftware, SoftwareDataPath, SoftwareInventoryProvider};
pub use reveal::reveal_in_file_manager;
pub use runner::{AllowlistedActionSpec, ToolExecutionResult, ToolRunner};
pub use startup::{StartupEntry, StartupMonitor};
pub use trash::{TrashError, TrashProvider};
pub use updater::{
    UpdateCheckResult, UpdateChecker, UpdateDownloadProgress, VerifiedUpdateArtifact,
};
pub use volumes::{VolumeInfo, VolumeProvider};
