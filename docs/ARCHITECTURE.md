# Cleora Architecture

## System Overview

Cleora is a Tauri 2 + Rust + React/TypeScript + SQLite desktop application organized into a modular Cargo workspace and a React 19 frontend.

```text
Cleora/
├── src/                        # React 19 + TypeScript + Tailwind CSS UI
├── src-tauri/                  # Tauri 2 desktop shell, system tray, IPC commands
└── crates/
    ├── cleora-policy/          # R0-R4 risk levels, protected paths, git guards, classification rules
    ├── cleora-platform/        # OS adapters: volumes, trash, reveal, tool runner, software inventory
    ├── cleora-db/              # SQLite WAL database, migrations, repositories
    ├── cleora-core/            # Scanner, BLAKE3 duplicates, catalog/advisor, planner, mover, recovery
    └── cleora-test-fixtures/   # Synthetic test fixtures
```

## Crate Responsibilities

1. **cleora-policy**
   - `ProtectedPathEngine`: Enforces R0 protected paths (`.git`, `.ssh`, `.gnupg`, OS system directories, boot/registry/pagefile paths, traversal guards).
   - `RuleEngine`: Matches developer and system cache patterns (`target`, `node_modules`, `__pycache__`, etc.) with `RiskLevel` (`R0`-`R4`).
   - `GitGuard`: Checks git worktree cleanliness before recommending destructive developer cleanups.

2. **cleora-platform**
   - `VolumeProvider`: Discovers mounted storage volumes, filesystems, capacity/free space, removable/network status, and hardware media type (NVMe/SATA SSD, HDD, USB, Unknown).
   - `ToolRunner`: Detects OS/distro and package managers (`pacman`, `apt-get`, `dnf`, `zypper`, `flatpak`, `snap`, `brew`, `winget`) and executes strictly allow-listed cleanup actions.
   - `SoftwareInventoryProvider`: Audits installed desktop software (Flatpak, Snap, Pacman, APT, DNF, Winget, macOS `.app` / Homebrew Cask) and user config/cache footprints.
   - `TrashProvider` & `reveal_in_file_manager`: Cross-platform OS Trash and file manager integration.

3. **cleora-db**
   - SQLite in WAL mode with foreign keys enabled (`schema_migrations`, `scan_sessions`, `volumes`, `file_entries`, `suggestions`, `cleanup_operations`, `cleanup_items`, `exclusions`, `software_inventory`, `audit_events`).

4. **cleora-core**
   - `Scanner`: Bounded directory traversal with symlink safety and progress events.
   - `DuplicateDetector`: Streaming BLAKE3 exact duplicate file and folder Merkle matching.
   - `SpaceHogAdvisor`: OS-adaptive system space audit, quick-win scripts, and drive move suggestions.
   - `DriveMover`: Copy-verify-stage-symlink-trash offloading and full undo restoration.
   - `PlanBuilder` / `CleanupExecutor` / `RecoveryManager`: Deduplicated cleanup plans, Trash/Vault execution, and conflict-safe restoration.

