# Cleora Testing Strategy

## Automated Test Suites

1. **Rust Workspace Unit & Integration Tests (`cargo test --workspace`)**
   - `cleora-policy`: Protected path enforcement (Linux/Windows/macOS, `.git`, traversal), risk rules, git guards.
   - `cleora-platform`: Volume discovery, OS/package manager detection, tool runner allow-list enforcement, Trash roundtrips, software inventory label sanitization.
   - `cleora-db`: In-memory SQLite initialization, schema migrations, foreign-key constraints.
   - `cleora-core`: Directory scanner (no symlink loops), BLAKE3 duplicate detection, folder Merkle matching, cleanup overlap deduplication, execution skipping mutated files, `DriveMover` move + symlink + undo roundtrip, vault quarantine & conflict-safe restore, `SpaceHogAdvisor` probes.

2. **Frontend TypeScript & Build Verification (`pnpm build`, `pnpm lint`)**
   - Strict TypeScript compilation (`tsc`) and Vite production bundle (`vite build`).

3. **Static Analysis (`cargo clippy --workspace -- -D warnings`)**
   - Zero-warning Clippy gate across all workspace crates.

