use crate::db::Database;
use rusqlite::params;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanSessionRecord {
    pub id: String,
    pub mode: String,
    pub status: String,
    pub started_at: String,
    pub ended_at: Option<String>,
    pub files_seen: i64,
    pub bytes_seen: i64,
    pub skipped_count: i64,
    pub error_count: i64,
}

pub struct ScanRepository;

impl ScanRepository {
    pub fn create_session(db: &Database, id: &str, mode: &str, scope_json: &str) -> Result<(), rusqlite::Error> {
        let now = chrono::Utc::now().to_rfc3339();
        db.with_conn(|conn| {
            conn.execute(
                "INSERT INTO scan_sessions (id, mode, status, started_at, scope_json, rule_set_version) VALUES (?1, ?2, 'discovering', ?3, ?4, '1.0')",
                params![id, mode, now, scope_json],
            )?;
            Ok(())
        })
        .map_err(|e| match e {
            crate::db::DbError::Sqlite(err) => err,
            _ => rusqlite::Error::QueryReturnedNoRows,
        })
    }

    pub fn complete_session(db: &Database, id: &str, status: &str, files: i64, bytes: i64, skipped: i64, errors: i64) -> Result<(), rusqlite::Error> {
        let now = chrono::Utc::now().to_rfc3339();
        db.with_conn(|conn| {
            conn.execute(
                "UPDATE scan_sessions SET status = ?1, ended_at = ?2, files_seen = ?3, bytes_seen = ?4, skipped_count = ?5, error_count = ?6 WHERE id = ?7",
                params![status, now, files, bytes, skipped, errors, id],
            )?;
            Ok(())
        })
        .map_err(|e| match e {
            crate::db::DbError::Sqlite(err) => err,
            _ => rusqlite::Error::QueryReturnedNoRows,
        })
    }

    pub fn get_latest_session(db: &Database) -> Result<Option<ScanSessionRecord>, rusqlite::Error> {
        db.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, mode, status, started_at, ended_at, files_seen, bytes_seen, skipped_count, error_count FROM scan_sessions ORDER BY started_at DESC LIMIT 1"
            )?;
            let mut rows = stmt.query([])?;
            if let Some(row) = rows.next()? {
                Ok(Some(ScanSessionRecord {
                    id: row.get(0)?,
                    mode: row.get(1)?,
                    status: row.get(2)?,
                    started_at: row.get(3)?,
                    ended_at: row.get(4)?,
                    files_seen: row.get(5)?,
                    bytes_seen: row.get(6)?,
                    skipped_count: row.get(7)?,
                    error_count: row.get(8)?,
                }))
            } else {
                Ok(None)
            }
        })
        .map_err(|e| match e {
            crate::db::DbError::Sqlite(err) => err,
            _ => rusqlite::Error::QueryReturnedNoRows,
        })
    }
}

