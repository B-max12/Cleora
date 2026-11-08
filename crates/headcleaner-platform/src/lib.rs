pub mod inventory;
pub mod trash;
pub mod volumes;

pub use inventory::{InstalledSoftware, SoftwareInventoryProvider};
pub use trash::{TrashError, TrashProvider};
pub use volumes::{VolumeInfo, VolumeProvider};

