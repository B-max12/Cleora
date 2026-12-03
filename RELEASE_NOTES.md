# Cleora v0.2.0 Release Notes

**Release Date:** 2026-12-04  
**Tag:** `v0.2.0`

Cleora **v0.2.0** brings a major usability overhaul alongside full cross-platform storage intelligence, drive relocation, developer toolchain caches, system health, privacy locks, local reporting, and automated multi-platform CI releases.

---

## What's New in v0.2.0

### 1. User-Friendly Experience (Simple Mode vs. Pro Tools)
- **1-Click Simple / Pro Tools Switcher:** Defaults to **Simple Mode** (6 focused tabs: *Home, Clean Up, Storage Map, Duplicates, Installed Apps, Undo & History*) with a 1-click **Pro Tools** toggle revealing all 5 power-user/developer tools.
- **2-Step First-Run Welcome Wizard:** Lets new users pick *Everyday Mode* or *Developer & Power User Mode* and explains Cleora's 3-color safety badges (**Safe to Clean**, **Review First**, **Protected**).
- **Sticky Bottom Selection Bar:** Shows live item count, total size, *"Moves to your Trash first — you can undo anytime"*, and a direct **Review & Clean** button whenever items are checked.
- **Plain-English UI & Inline `?` Tips:** Replaced technical jargon across Home, Clean Up, Duplicates, Review, and Help with plain-English labels and inline explanations.

### 2. Smart Drive Advisor & Relocation Journal
- Scores connected drives against configurable free-space reserve rules (`%` and `GB`) and optional removable-drive toggle.
- Relocates heavy folders with copy-verify-symlink safety, Linux `xdg-user-dirs-update` & Windows `SHSetKnownFolderPath` known-folder sync, SQLite **Relocation Journal** tracking, and one-click undo.
- **Windows Fix (`16b9543`):** Fixed `undo_move_folder` on Windows to use `fs::remove_dir` for directory symlinks (resolving `Access is denied` errors).

### 3. Storage Intelligence, Folder Comparison & Growth Snapshots
- New **Storage Intelligence** tab in Storage Map (accessible even before running a folder scan): File Type Breakdown, File Age Distribution, Empty Folders, Folder Comparison, and SQLite Storage Growth Snapshots.
- Added **Approximate Similar Files** detection alongside exact BLAKE3 duplicates.

### 4. Developer Caches, System Health, Privacy & Local Reports
- **Developer Caches:** Lazy-probed toolchain cache analyzer for Android, Gradle, Rust/Cargo, Node/npm/pnpm, Flutter/Dart, Python (`pip`/`uv`/`conda`), Docker, and read-only Git inspection.
- **System Health & Startup Monitor:** Read-only CPU, RAM, OS/Uptime, Battery, Thermal sensors, and Linux/Windows startup entries viewer.
- **Privacy & Safety Center:** Read-only credential directory locks (`.ssh`, `.gnupg`, `.aws`, `.kube`) and browser cache audit.
- **Reports Center:** Local HTML, CSV, and Tauri-safe iframe Print/PDF exports with `[HOME]` path redaction enabled by default.

### 5. Automated Multi-Platform Builds & Releases
- GitHub Actions CI (`ci.yml`) verified green across **Linux (`ubuntu-22.04`)**, **Windows (`windows-latest`)**, and **macOS (`macos-latest`)**.
- Automated multi-platform release pipeline (`release.yml`) builds and attaches `.AppImage`, `.deb`, `.rpm`, Windows `.exe`/`.msi`, and macOS Apple Silicon + Intel `.dmg` on every `v*` tag.

---

## Verification Summary
- `pnpm build` (`tsc && vite build`): Passed
- `cargo test --workspace`: 43/43 tests passed across Linux, Windows, and macOS
- `cargo clippy --workspace -- -D warnings`: 0 warnings across Linux, Windows, and macOS
