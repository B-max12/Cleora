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

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CleanupOperationRecord {
    pub id: String,
    pub created_at: String,
    pub kind: String,
    pub state: String,
    pub estimate_bytes: i64,
    pub observed_delta_bytes: i64,
    pub items_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CleanupItemRecord {
    pub id: String,
    pub operation_id: String,
    pub original_path: String,
    pub destination_path: Option<String>,
    pub size_bytes: i64,
    pub state: String,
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

    pub fn list_sessions(db: &Database) -> Result<Vec<ScanSessionRecord>, rusqlite::Error> {
        db.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, mode, status, started_at, ended_at, files_seen, bytes_seen, skipped_count, error_count FROM scan_sessions ORDER BY started_at DESC LIMIT 50"
            )?;
            let rows = stmt.query_map([], |row| {
                Ok(ScanSessionRecord {
                    id: row.get(0)?,
                    mode: row.get(1)?,
                    status: row.get(2)?,
                    started_at: row.get(3)?,
                    ended_at: row.get(4)?,
                    files_seen: row.get(5)?,
                    bytes_seen: row.get(6)?,
                    skipped_count: row.get(7)?,
                    error_count: row.get(8)?,
                })
            })?;

            let mut results = Vec::new();
            for r in rows {
                results.push(r?);
            }
            Ok(results)
        })
        .map_err(|e| match e {
            crate::db::DbError::Sqlite(err) => err,
            _ => rusqlite::Error::QueryReturnedNoRows,
        })
    }

    pub fn record_cleanup_operation(
        db: &Database,
        op: &CleanupOperationRecord,
        items: &[CleanupItemRecord],
    ) -> Result<(), rusqlite::Error> {
        db.with_conn(|conn| {
            let tx = conn.transaction()?;

            tx.execute(
                "INSERT INTO cleanup_operations (id, created_at, kind, state, confirmed_at, estimate_bytes, observed_delta_bytes) VALUES (?1, ?2, ?3, ?4, ?2, ?5, ?6)",
                params![op.id, op.created_at, op.kind, op.state, op.estimate_bytes, op.observed_delta_bytes],
            )?;

            for item in items {
                tx.execute(
                    "INSERT INTO cleanup_items (id, operation_id, original_path, destination_path, logical_bytes, state) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                    params![item.id, item.operation_id, item.original_path, item.destination_path, item.size_bytes, item.state],
                )?;
            }

            tx.commit()?;
            Ok(())
        })
        .map_err(|e| match e {
            crate::db::DbError::Sqlite(err) => err,
            _ => rusqlite::Error::QueryReturnedNoRows,
        })
    }

    pub fn list_cleanup_operations(db: &Database) -> Result<Vec<CleanupOperationRecord>, rusqlite::Error> {
        db.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT c.id, c.created_at, c.kind, c.state, c.estimate_bytes, c.observed_delta_bytes, COUNT(i.id) FROM cleanup_operations c LEFT JOIN cleanup_items i ON c.id = i.operation_id GROUP BY c.id ORDER BY c.created_at DESC LIMIT 50"
            )?;
            let rows = stmt.query_map([], |row| {
                Ok(CleanupOperationRecord {
                    id: row.get(0)?,
                    created_at: row.get(1)?,
                    kind: row.get(2)?,
                    state: row.get(3)?,
                    estimate_bytes: row.get(4)?,
                    observed_delta_bytes: row.get(5)?,
                    items_count: row.get::<_, usize>(6).unwrap_or(0),
                })
            })?;

            let mut results = Vec::new();
            for r in rows {
                results.push(r?);
            }
            Ok(results)
        })
        .map_err(|e| match e {
            crate::db::DbError::Sqlite(err) => err,
            _ => rusqlite::Error::QueryReturnedNoRows,
        })
    }

    pub fn record_journal_entry(db: &Database, entry: &JournalEntry) -> rusqlite::Result<()> {
        db.with_conn(|conn| {
            conn.execute(
                "INSERT OR REPLACE INTO operation_journal (id, operation_type, status, source_path, destination_path, bytes_expected, bytes_verified, recovery_note, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    entry.id,
                    entry.operation_type,
                    entry.status,
                    entry.source_path,
                    entry.destination_path,
                    entry.bytes_expected,
                    entry.bytes_verified,
                    entry.recovery_note,
                    entry.created_at,
                    entry.updated_at,
                ],
            )?;
            Ok(())
        })
        .map_err(|e| match e {
            crate::db::DbError::Sqlite(err) => err,
            _ => rusqlite::Error::QueryReturnedNoRows,
        })
    }

    pub fn list_journal_entries(db: &Database) -> rusqlite::Result<Vec<JournalEntry>> {
        db.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, operation_type, status, source_path, destination_path, bytes_expected, bytes_verified, recovery_note, created_at, updated_at
                 FROM operation_journal ORDER BY created_at DESC LIMIT 50",
            )?;
            let rows = stmt.query_map([], |row| {
                Ok(JournalEntry {
                    id: row.get(0)?,
                    operation_type: row.get(1)?,
                    status: row.get(2)?,
                    source_path: row.get(3)?,
                    destination_path: row.get(4)?,
                    bytes_expected: row.get(5)?,
                    bytes_verified: row.get(6)?,
                    recovery_note: row.get(7)?,
                    created_at: row.get(8)?,
                    updated_at: row.get(9)?,
                })
            })?;
            let mut out = Vec::new();
            for r in rows {
                out.push(r?);
            }
            Ok(out)
        })
        .map_err(|e| match e {
            crate::db::DbError::Sqlite(err) => err,
            _ => rusqlite::Error::QueryReturnedNoRows,
        })
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JournalEntry {
    pub id: String,
    pub operation_type: String,
    pub status: String,
    pub source_path: String,
    pub destination_path: Option<String>,
    pub bytes_expected: i64,
    pub bytes_verified: i64,
    pub recovery_note: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StorageSnapshotRecord {
    pub id: String,
    pub mount_point: String,
    pub capacity_bytes: i64,
    pub available_bytes: i64,
    pub used_bytes: i64,
    pub recorded_at: String,
}

impl ScanRepository {
    pub fn record_storage_snapshot(
        db: &Database,
        snap: &StorageSnapshotRecord,
    ) -> rusqlite::Result<()> {
        db.with_conn(|conn| {
            conn.execute(
                "INSERT INTO storage_snapshots (id, mount_point, capacity_bytes, available_bytes, used_bytes, recorded_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![
                    snap.id,
                    snap.mount_point,
                    snap.capacity_bytes,
                    snap.available_bytes,
                    snap.used_bytes,
                    snap.recorded_at,
                ],
            )?;
            Ok(())
        })
        .map_err(|e| match e {
            crate::db::DbError::Sqlite(err) => err,
            _ => rusqlite::Error::QueryReturnedNoRows,
        })
    }

    pub fn list_storage_snapshots(db: &Database) -> rusqlite::Result<Vec<StorageSnapshotRecord>> {
        db.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, mount_point, capacity_bytes, available_bytes, used_bytes, recorded_at
                 FROM storage_snapshots ORDER BY recorded_at DESC LIMIT 60",
            )?;
            let rows = stmt.query_map([], |row| {
                Ok(StorageSnapshotRecord {
                    id: row.get(0)?,
                    mount_point: row.get(1)?,
                    capacity_bytes: row.get(2)?,
                    available_bytes: row.get(3)?,
                    used_bytes: row.get(4)?,
                    recorded_at: row.get(5)?,
                })
            })?;
            let mut out = Vec::new();
            for r in rows {
                out.push(r?);
            }
            Ok(out)
        })
        .map_err(|e| match e {
            crate::db::DbError::Sqlite(err) => err,
            _ => rusqlite::Error::QueryReturnedNoRows,
        })
    }
}


#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FolderSnapshotRecord {
    pub id: String,
    pub snapshot_id: String,
    pub folder_path: String,
    pub size_bytes: i64,
    pub recorded_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FrozenProjectRecord {
    pub id: String,
    pub name: String,
    pub original_path: String,
    pub archive_path: String,
    pub original_bytes: i64,
    pub archive_bytes: i64,
    pub stripped_caches_json: String,
    pub blake3_hash: String,
    pub frozen_at: String,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CustomLockRecord {
    pub id: String,
    pub path: String,
    pub reason: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExternalDriveCatalogRecord {
    pub id: String,
    pub volume_label: String,
    pub volume_mount: String,
    pub folder_path: String,
    pub size_bytes: i64,
    pub file_count: i64,
    pub cataloged_at: String,
}

impl ScanRepository {
    pub fn record_folder_snapshots(
        db: &Database,
        items: &[FolderSnapshotRecord],
    ) -> rusqlite::Result<()> {
        db.with_conn(|conn| {
            let tx = conn.transaction()?;
            for item in items {
                tx.execute(
                    "INSERT INTO folder_snapshots (id, snapshot_id, folder_path, size_bytes, recorded_at)
                     VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![
                        item.id,
                        item.snapshot_id,
                        item.folder_path,
                        item.size_bytes,
                        item.recorded_at,
                    ],
                )?;
            }
            tx.commit()?;
            Ok(())
        })
        .map_err(|e| match e {
            crate::db::DbError::Sqlite(err) => err,
            _ => rusqlite::Error::QueryReturnedNoRows,
        })
    }

    pub fn list_folder_snapshots(db: &Database) -> rusqlite::Result<Vec<FolderSnapshotRecord>> {
        db.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, snapshot_id, folder_path, size_bytes, recorded_at
                 FROM folder_snapshots ORDER BY recorded_at DESC LIMIT 300",
            )?;
            let rows = stmt.query_map([], |row| {
                Ok(FolderSnapshotRecord {
                    id: row.get(0)?,
                    snapshot_id: row.get(1)?,
                    folder_path: row.get(2)?,
                    size_bytes: row.get(3)?,
                    recorded_at: row.get(4)?,
                })
            })?;
            let mut out = Vec::new();
            for r in rows {
                out.push(r?);
            }
            Ok(out)
        })
        .map_err(|e| match e {
            crate::db::DbError::Sqlite(err) => err,
            _ => rusqlite::Error::QueryReturnedNoRows,
        })
    }

    pub fn record_frozen_project(
        db: &Database,
        rec: &FrozenProjectRecord,
    ) -> rusqlite::Result<()> {
        db.with_conn(|conn| {
            conn.execute(
                "INSERT OR REPLACE INTO frozen_projects
                 (id, name, original_path, archive_path, original_bytes, archive_bytes, stripped_caches_json, blake3_hash, frozen_at, status)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    rec.id,
                    rec.name,
                    rec.original_path,
                    rec.archive_path,
                    rec.original_bytes,
                    rec.archive_bytes,
                    rec.stripped_caches_json,
                    rec.blake3_hash,
                    rec.frozen_at,
                    rec.status,
                ],
            )?;
            Ok(())
        })
        .map_err(|e| match e {
            crate::db::DbError::Sqlite(err) => err,
            _ => rusqlite::Error::QueryReturnedNoRows,
        })
    }

    pub fn update_frozen_project_status(
        db: &Database,
        id: &str,
        status: &str,
    ) -> rusqlite::Result<()> {
        db.with_conn(|conn| {
            conn.execute(
                "UPDATE frozen_projects SET status = ?1 WHERE id = ?2",
                params![status, id],
            )?;
            Ok(())
        })
        .map_err(|e| match e {
            crate::db::DbError::Sqlite(err) => err,
            _ => rusqlite::Error::QueryReturnedNoRows,
        })
    }

    pub fn list_frozen_projects(db: &Database) -> rusqlite::Result<Vec<FrozenProjectRecord>> {
        db.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, name, original_path, archive_path, original_bytes, archive_bytes, stripped_caches_json, blake3_hash, frozen_at, status
                 FROM frozen_projects ORDER BY frozen_at DESC LIMIT 100",
            )?;
            let rows = stmt.query_map([], |row| {
                Ok(FrozenProjectRecord {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    original_path: row.get(2)?,
                    archive_path: row.get(3)?,
                    original_bytes: row.get(4)?,
                    archive_bytes: row.get(5)?,
                    stripped_caches_json: row.get(6)?,
                    blake3_hash: row.get(7)?,
                    frozen_at: row.get(8)?,
                    status: row.get(9)?,
                })
            })?;
            let mut out = Vec::new();
            for r in rows {
                out.push(r?);
            }
            Ok(out)
        })
        .map_err(|e| match e {
            crate::db::DbError::Sqlite(err) => err,
            _ => rusqlite::Error::QueryReturnedNoRows,
        })
    }

    pub fn add_custom_lock(db: &Database, rec: &CustomLockRecord) -> rusqlite::Result<()> {
        db.with_conn(|conn| {
            conn.execute(
                "INSERT OR REPLACE INTO exclusions (id, scope, normalized_pattern, reason, created_at)
                 VALUES (?1, 'user_lock', ?2, ?3, ?4)",
                params![rec.id, rec.path, rec.reason, rec.created_at],
            )?;
            Ok(())
        })
        .map_err(|e| match e {
            crate::db::DbError::Sqlite(err) => err,
            _ => rusqlite::Error::QueryReturnedNoRows,
        })
    }

    pub fn remove_custom_lock(db: &Database, id: &str) -> rusqlite::Result<()> {
        db.with_conn(|conn| {
            conn.execute(
                "DELETE FROM exclusions WHERE id = ?1 AND scope = 'user_lock'",
                params![id],
            )?;
            Ok(())
        })
        .map_err(|e| match e {
            crate::db::DbError::Sqlite(err) => err,
            _ => rusqlite::Error::QueryReturnedNoRows,
        })
    }

    pub fn list_custom_locks(db: &Database) -> rusqlite::Result<Vec<CustomLockRecord>> {
        db.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, normalized_pattern, reason, created_at
                 FROM exclusions WHERE scope = 'user_lock' ORDER BY created_at DESC",
            )?;
            let rows = stmt.query_map([], |row| {
                Ok(CustomLockRecord {
                    id: row.get(0)?,
                    path: row.get(1)?,
                    reason: row.get(2)?,
                    created_at: row.get(3)?,
                })
            })?;
            let mut out = Vec::new();
            for r in rows {
                out.push(r?);
            }
            Ok(out)
        })
        .map_err(|e| match e {
            crate::db::DbError::Sqlite(err) => err,
            _ => rusqlite::Error::QueryReturnedNoRows,
        })
    }

    pub fn upsert_external_drive_catalog(
        db: &Database,
        volume_label: &str,
        items: &[ExternalDriveCatalogRecord],
    ) -> rusqlite::Result<()> {
        db.with_conn(|conn| {
            let tx = conn.transaction()?;
            tx.execute(
                "DELETE FROM external_drive_catalog WHERE volume_label = ?1",
                params![volume_label],
            )?;
            for item in items {
                tx.execute(
                    "INSERT INTO external_drive_catalog (id, volume_label, volume_mount, folder_path, size_bytes, file_count, cataloged_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                    params![
                        item.id,
                        item.volume_label,
                        item.volume_mount,
                        item.folder_path,
                        item.size_bytes,
                        item.file_count,
                        item.cataloged_at,
                    ],
                )?;
            }
            tx.commit()?;
            Ok(())
        })
        .map_err(|e| match e {
            crate::db::DbError::Sqlite(err) => err,
            _ => rusqlite::Error::QueryReturnedNoRows,
        })
    }

    pub fn list_external_drive_catalog(
        db: &Database,
        query: Option<&str>,
    ) -> rusqlite::Result<Vec<ExternalDriveCatalogRecord>> {
        db.with_conn(|conn| {
            let mut out = Vec::new();
            if let Some(q) = query.map(str::trim).filter(|s| !s.is_empty()) {
                let pattern = format!("%{}%", q.to_lowercase());
                let mut stmt = conn.prepare(
                    "SELECT id, volume_label, volume_mount, folder_path, size_bytes, file_count, cataloged_at
                     FROM external_drive_catalog
                     WHERE LOWER(folder_path) LIKE ?1 OR LOWER(volume_label) LIKE ?1
                     ORDER BY size_bytes DESC LIMIT 200",
                )?;
                let rows = stmt.query_map(params![pattern], |row| {
                    Ok(ExternalDriveCatalogRecord {
                        id: row.get(0)?,
                        volume_label: row.get(1)?,
                        volume_mount: row.get(2)?,
                        folder_path: row.get(3)?,
                        size_bytes: row.get(4)?,
                        file_count: row.get(5)?,
                        cataloged_at: row.get(6)?,
                    })
                })?;
                for r in rows {
                    out.push(r?);
                }
            } else {
                let mut stmt = conn.prepare(
                    "SELECT id, volume_label, volume_mount, folder_path, size_bytes, file_count, cataloged_at
                     FROM external_drive_catalog ORDER BY cataloged_at DESC, size_bytes DESC LIMIT 200",
                )?;
                let rows = stmt.query_map([], |row| {
                    Ok(ExternalDriveCatalogRecord {
                        id: row.get(0)?,
                        volume_label: row.get(1)?,
                        volume_mount: row.get(2)?,
                        folder_path: row.get(3)?,
                        size_bytes: row.get(4)?,
                        file_count: row.get(5)?,
                        cataloged_at: row.get(6)?,
                    })
                })?;
                for r in rows {
                    out.push(r?);
                }
            }
            Ok(out)
        })
        .map_err(|e| match e {
            crate::db::DbError::Sqlite(err) => err,
            _ => rusqlite::Error::QueryReturnedNoRows,
        })
    }
}
