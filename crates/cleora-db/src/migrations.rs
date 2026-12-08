use rusqlite::{Connection, Result};
use tracing::info;

pub struct Migrator;

impl Migrator {
    pub fn run_migrations(conn: &mut Connection) -> Result<()> {
        conn.execute_batch(
            r#"
            PRAGMA foreign_keys = ON;
            PRAGMA journal_mode = WAL;

            CREATE TABLE IF NOT EXISTS schema_migrations (
                version INTEGER PRIMARY KEY,
                applied_at TEXT NOT NULL,
                checksum TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS scan_sessions (
                id TEXT PRIMARY KEY,
                mode TEXT NOT NULL,
                status TEXT NOT NULL,
                started_at TEXT NOT NULL,
                ended_at TEXT,
                scope_json TEXT NOT NULL,
                rule_set_version TEXT NOT NULL,
                files_seen INTEGER NOT NULL DEFAULT 0,
                bytes_seen INTEGER NOT NULL DEFAULT 0,
                skipped_count INTEGER NOT NULL DEFAULT 0,
                error_count INTEGER NOT NULL DEFAULT 0,
                coverage_note TEXT
            );

            CREATE TABLE IF NOT EXISTS volumes (
                id TEXT PRIMARY KEY,
                display_name TEXT NOT NULL,
                mount_point TEXT NOT NULL,
                fs_type TEXT,
                capacity_bytes INTEGER,
                available_bytes INTEGER,
                last_seen_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS file_entries (
                id TEXT PRIMARY KEY,
                scan_id TEXT NOT NULL REFERENCES scan_sessions(id) ON DELETE CASCADE,
                volume_id TEXT NOT NULL,
                parent_id TEXT,
                path_text TEXT NOT NULL,
                kind TEXT NOT NULL,
                logical_bytes INTEGER NOT NULL,
                allocated_bytes INTEGER,
                modified_at TEXT,
                accessed_at TEXT,
                access_reliable INTEGER NOT NULL DEFAULT 0,
                device_id TEXT,
                file_native_id TEXT,
                link_count INTEGER,
                digest_blake3 TEXT,
                scan_stable INTEGER NOT NULL DEFAULT 1,
                skipped_reason TEXT
            );

            CREATE INDEX IF NOT EXISTS idx_files_scan_parent ON file_entries(scan_id, parent_id);
            CREATE INDEX IF NOT EXISTS idx_files_scan_size ON file_entries(scan_id, logical_bytes);
            CREATE INDEX IF NOT EXISTS idx_files_scan_digest ON file_entries(scan_id, digest_blake3);

            CREATE TABLE IF NOT EXISTS suggestions (
                id TEXT PRIMARY KEY,
                scan_id TEXT NOT NULL REFERENCES scan_sessions(id) ON DELETE CASCADE,
                candidate_file_id TEXT,
                rule_id TEXT NOT NULL,
                rule_version TEXT NOT NULL,
                category TEXT NOT NULL,
                risk_level TEXT NOT NULL,
                evidence_json TEXT NOT NULL,
                explanation_key TEXT NOT NULL,
                selected_action TEXT,
                status TEXT NOT NULL,
                confidence_label TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS cleanup_operations (
                id TEXT PRIMARY KEY,
                created_at TEXT NOT NULL,
                kind TEXT NOT NULL,
                state TEXT NOT NULL,
                volume_id TEXT,
                confirmed_at TEXT,
                estimate_bytes INTEGER,
                observed_delta_bytes INTEGER,
                error_code TEXT
            );

            CREATE TABLE IF NOT EXISTS cleanup_items (
                id TEXT PRIMARY KEY,
                operation_id TEXT NOT NULL REFERENCES cleanup_operations(id) ON DELETE CASCADE,
                suggestion_id TEXT,
                original_path TEXT NOT NULL,
                destination_path TEXT,
                original_identity_json TEXT NOT NULL,
                verified_digest TEXT,
                size_bytes INTEGER NOT NULL,
                state TEXT NOT NULL,
                metadata_json TEXT NOT NULL,
                finished_at TEXT
            );

            CREATE TABLE IF NOT EXISTS exclusions (
                id TEXT PRIMARY KEY,
                scope TEXT NOT NULL,
                normalized_pattern TEXT NOT NULL,
                reason TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS software_inventory (
                id TEXT PRIMARY KEY,
                scan_id TEXT NOT NULL REFERENCES scan_sessions(id) ON DELETE CASCADE,
                source TEXT NOT NULL,
                display_name TEXT NOT NULL,
                publisher TEXT,
                version TEXT,
                package_identity TEXT,
                uninstall_supported INTEGER NOT NULL DEFAULT 0,
                evidence_json TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS audit_events (
                id TEXT PRIMARY KEY,
                at TEXT NOT NULL,
                event_type TEXT NOT NULL,
                operation_id TEXT,
                severity TEXT NOT NULL,
                details_redacted_json TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS operation_journal (
                id TEXT PRIMARY KEY,
                operation_type TEXT NOT NULL,
                status TEXT NOT NULL,
                source_path TEXT NOT NULL,
                destination_path TEXT,
                bytes_expected INTEGER NOT NULL DEFAULT 0,
                bytes_verified INTEGER NOT NULL DEFAULT 0,
                recovery_note TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_journal_status ON operation_journal(status);

            CREATE TABLE IF NOT EXISTS user_preferences (
                key TEXT PRIMARY KEY,
                value_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS storage_snapshots (
                id TEXT PRIMARY KEY,
                mount_point TEXT NOT NULL,
                capacity_bytes INTEGER NOT NULL,
                available_bytes INTEGER NOT NULL,
                used_bytes INTEGER NOT NULL,
                recorded_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_snapshots_mount_time ON storage_snapshots(mount_point, recorded_at);

            CREATE TABLE IF NOT EXISTS folder_snapshots (
                id TEXT PRIMARY KEY,
                snapshot_id TEXT NOT NULL,
                folder_path TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                recorded_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_folder_snapshots_path_time ON folder_snapshots(folder_path, recorded_at);

            CREATE TABLE IF NOT EXISTS frozen_projects (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                original_path TEXT NOT NULL,
                archive_path TEXT NOT NULL,
                original_bytes INTEGER NOT NULL,
                archive_bytes INTEGER NOT NULL,
                stripped_caches_json TEXT NOT NULL,
                blake3_hash TEXT NOT NULL,
                frozen_at TEXT NOT NULL,
                status TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS external_drive_catalog (
                id TEXT PRIMARY KEY,
                volume_label TEXT NOT NULL,
                volume_mount TEXT NOT NULL,
                folder_path TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                file_count INTEGER NOT NULL DEFAULT 0,
                cataloged_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_ext_catalog_label ON external_drive_catalog(volume_label);
            "#,
        )?;

        info!("SQLite schema migrations applied successfully");
        Ok(())
    }
}

