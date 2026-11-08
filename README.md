# HeadCleaner

> **Storage intelligence, without the guesswork.**  
> Offline-first, cross-platform personal storage advisor and safe cleanup desktop application by **Aur Labs**.

---

## Overview

HeadCleaner is built on the philosophy that a system cleaner should be a **careful advisor**, never a blind cleaner. It helps you understand what is consuming disk capacity, discovers exact content duplicates with cryptographic certainty, identifies rebuildable developer caches, inventories installed software, and executes cleanup through reversible, transaction-journaled operations.

---

## Key Safety Invariants

1. **No Automated Deletion:** No file, directory, or software package is ever removed automatically based on age or pattern heuristics.
2. **Cryptographic Proof for Duplicates:** Identical files are proven byte-for-byte using streaming BLAKE3 hashing. At least one authoritative copy is always preserved in every duplicate set.
3. **Source Code & System Inviolability:** Directories like `src/`, `lib/`, `tests/`, and `.git` are strictly protected (Risk Level `R0`).
4. **Honest Space Accounting:** Moving items to OS Trash or same-volume recovery vaults is clearly reported as pending; immediate disk capacity is only freed when the Trash is emptied.
5. **Conflict-Safe Restoration:** Restoring a file never overwrites an existing file silently; conflict resolution options ensure zero data loss.
6. **Offline & Private:** 100% local processing. No user accounts, zero telemetry, zero analytics tracking.

---

## Architecture & Technology Stack

- **Desktop Shell:** Tauri 2.0 (native packaging, secure sandboxed IPC)
- **Core Engine:** Stable Rust (memory safety, high-throughput bounded traversal)
- **Frontend UI:** React 19 + TypeScript + Vite
- **Design Tokens:** Modern OKLCH color spaces supporting full light & dark themes
- **Local Persistence:** Embedded SQLite in WAL mode with foreign-key constraints
- **Platform Integrations:** Linux (Freedesktop Trash, statvfs), Windows (Recycle Bin, NTFS), macOS (APFS, Trash)

---

## Workspace Structure

```
Cleora/
├── Cargo.toml                      # Root Cargo workspace
├── package.json                    # Frontend dependencies & scripts
├── docs/                           # Architecture specifications & charters
│   ├── PRODUCT_SPEC.md
│   ├── SAFETY_POLICY.md
│   ├── THREAT_MODEL.md
│   ├── DECISIONS.md
│   ├── TEST_PLAN.md
│   ├── REQUIREMENTS_MATRIX.md
│   ├── DATA_MODEL.md
│   ├── RELEASE_CHECKLIST.md
│   └── HeadCleaner.drawio
├── crates/
│   ├── headcleaner-core/           # Scanner, duplicates, classification, cleanup, recovery
│   ├── headcleaner-platform/       # Volumes, OS trash, application inventory
│   ├── headcleaner-db/             # SQLite connection, migrations, repositories
│   ├── headcleaner-policy/         # R0-R4 risk levels, rules engine, protected path denylists
│   └── headcleaner-test-fixtures/  # Mock polyglot project fixtures & synthetic trees
├── src-tauri/                      # Tauri 2 app configuration, main window, typed commands
└── src/                            # React 19 UI (15 screens S-00 to S-14)
```

---

## Development Prerequisites

- **Rust:** `1.90+` (`rustup update stable`)
- **Node.js:** `v20+`
- **pnpm:** `v10+`
- **System Libraries (Linux):** `webkit2gtk-4.1` or `webkit2gtk-4.0`, `libssl-dev`, `build-essential`

---

## Commands

### 1. Install Dependencies
```bash
pnpm install
```

### 2. Run Development Server
```bash
pnpm tauri dev
```

### 3. Run Test Suite
```bash
# Run all Rust tests across all 5 workspace crates
cargo test --workspace

# Run TypeScript compilation check
pnpm build
```

### 4. Code Quality & Linting
```bash
# Strict Clippy check
cargo clippy --workspace -- -D warnings

# TypeScript type check
pnpm lint
```

### 5. Build Production Artifacts
```bash
pnpm tauri build
```

---

## License

Dual-licensed under either of:
- Apache License, Version 2.0 ([LICENSE-APACHE](LICENSE-APACHE))
- MIT license ([LICENSE-MIT](LICENSE-MIT))

at your option.

