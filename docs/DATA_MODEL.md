# HeadCleaner — SQLite Data Model Specification

**Engine:** SQLite 3 (Bundled via `rusqlite`, WAL Mode Enabled)  
**Location:** OS standard user app data directory (e.g. `~/.local/share/headcleaner/headcleaner.db` or `%APPDATA%\headcleaner\headcleaner.db`).  

---

## 1. Schema DDL & Tables

```sql
-- Migration Tracking
CREATE TABLE schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at TEXT NOT NULL,
  checksum TEXT NOT NULL
);

-- Scan Sessions (Immutable Snapshot Summaries)
CREATE TABLE scan_sessions (
  id TEXT PRIMARY KEY,
  mode TEXT NOT NULL,             -- 'quick' | 'deep' | 'custom'
  status TEXT NOT NULL,           -- 'ready' | 'partial' | 'failed' | 'cancelled'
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

-- Mounted Volumes & Storage Partitions
CREATE TABLE volumes (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  mount_point TEXT NOT NULL,
  fs_type TEXT,
  capacity_bytes INTEGER,
  available_bytes INTEGER,
  last_seen_at TEXT NOT NULL
);

-- Discovered File & Directory Metadata
CREATE TABLE file_entries (
  id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL REFERENCES scan_sessions(id) ON DELETE CASCADE,
  volume_id TEXT NOT NULL,
  parent_id TEXT,
  path_text TEXT NOT NULL,
  kind TEXT NOT NULL,             -- 'file' | 'directory' | 'symlink' | 'other'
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

CREATE INDEX idx_files_scan_parent ON file_entries(scan_id, parent_id);
CREATE INDEX idx_files_scan_size ON file_entries(scan_id, logical_bytes);
CREATE INDEX idx_files_scan_digest ON file_entries(scan_id, digest_blake3);

-- Policy-Evaluated Recommendations / Cleanup Opportunities
CREATE TABLE suggestions (
  id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL REFERENCES scan_sessions(id) ON DELETE CASCADE,
  candidate_file_id TEXT,
  rule_id TEXT NOT NULL,
  rule_version TEXT NOT NULL,
  category TEXT NOT NULL,         -- 'duplicate' | 'dev_cache' | 'old_large' | 'software'
  risk_level TEXT NOT NULL,       -- 'R0' | 'R1' | 'R2' | 'R3' | 'R4'
  evidence_json TEXT NOT NULL,
  explanation_key TEXT NOT NULL,
  selected_action TEXT,
  status TEXT NOT NULL,           -- 'proposed' | 'dismissed' | 'approved'
  confidence_label TEXT NOT NULL
);

-- Two-Phase Cleanup Operations Journal
CREATE TABLE cleanup_operations (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  kind TEXT NOT NULL,             -- 'trash' | 'vault' | 'permanent'
  state TEXT NOT NULL,            -- 'prepared' | 'executing' | 'completed' | 'failed'
  volume_id TEXT,
  confirmed_at TEXT,
  estimate_bytes INTEGER,
  observed_delta_bytes INTEGER,
  error_code TEXT
);

-- Individual Items in an Operation
CREATE TABLE cleanup_items (
  id TEXT PRIMARY KEY,
  operation_id TEXT NOT NULL REFERENCES cleanup_operations(id) ON DELETE CASCADE,
  suggestion_id TEXT,
  original_path TEXT NOT NULL,
  destination_path TEXT,
  original_identity_json TEXT NOT NULL,
  verified_digest TEXT,
  size_bytes INTEGER NOT NULL,
  state TEXT NOT NULL,            -- 'prepared' | 'moving' | 'verified' | 'skipped' | 'failed'
  metadata_json TEXT NOT NULL,
  finished_at TEXT
);

-- User-Configured Exclusions
CREATE TABLE exclusions (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL,            -- 'global' | 'volume' | 'folder'
  normalized_pattern TEXT NOT NULL,
  reason TEXT,
  created_at TEXT NOT NULL
);

-- Installed Software Inventory
CREATE TABLE software_inventory (
  id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL REFERENCES scan_sessions(id) ON DELETE CASCADE,
  source TEXT NOT NULL,           -- 'registry' | 'dpkg' | 'rpm' | 'flatpak' | 'brew'
  display_name TEXT NOT NULL,
  publisher TEXT,
  version TEXT,
  package_identity TEXT,
  uninstall_supported INTEGER NOT NULL DEFAULT 0,
  evidence_json TEXT NOT NULL
);

-- Audit Trail
CREATE TABLE audit_events (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  event_type TEXT NOT NULL,
  operation_id TEXT,
  severity TEXT NOT NULL,
  details_redacted_json TEXT NOT NULL
);
```

