use thiserror::Error;

#[derive(Debug, Error)]
pub enum CoreError {
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Database error: {0}")]
    Db(#[from] headcleaner_db::db::DbError),
    #[error("Policy violation: {0}")]
    PolicyViolation(String),
    #[error("Operation cancelled by user")]
    Cancelled,
    #[error("File changed during operation (TOCTOU violation): {0}")]
    FileMutated(String),
    #[error("Item not found: {0}")]
    NotFound(String),
    #[error("Restore conflict at path: {0}")]
    RestoreConflict(String),
    #[error("Vault error: {0}")]
    Vault(String),
}

