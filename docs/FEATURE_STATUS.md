# Cleora Feature Status Matrix (Phase 0 Audit)

Audit Date: 2026-11-28  
Baseline Commit: `551cb11`

| # | Blueprint Module | Status | Existing Code / Gap Analysis |
| --- | --- | --- | --- |
| 1 | Overview Dashboard | Implemented | `src/pages/Overview.tsx`, `SpaceHogAdvisor` in `cleora-core/src/catalog.rs`. Displays volumes, space hogs, quick-win actions, move suggestions, Desktop/Downloads items, and installed apps. |
| 2 | Storage Intelligence | Partially implemented | `cleora-core/src/scan/`, `src/pages/Explorer.tsx`, `src/pages/Analyze.tsx`, `Treemap.tsx`. Missing empty folder finder, file age/type breakdown, folder comparison, and storage growth tracker. |
| 3 | Smart Drive Advisor | Missing | Needs real cross-platform drive hardware discovery (`cleora-platform/src/volumes.rs` has Linux only; Windows/macOS are placeholders), suitability scoring engine, free space reserve policy, XDG/Known Folder detection, storage classification, and Smart Storage Advisor UI. |
| 4 | Smart Relocation Center | Partially implemented | `cleora-core/src/mover.rs` implements copy-verify-symlink-trash + undo. Missing persistent operation journal in SQLite, native Windows Known Folder / Linux XDG relocation, removable USB warnings, and resumable conflict handling. |
| 5 | Duplicate Manager | Partially implemented | `cleora-core/src/duplicates/`, `src/pages/Duplicates.tsx` implements BLAKE3 exact file & folder duplicates. Missing similar images/audio/video/documents and side-by-side preview. |
| 6 | System Cleaner | Implemented | `cleora-platform/src/runner.rs`, `cleora-core/src/cleanup.rs`, `src/pages/Recommendations.tsx`. Allow-listed multi-OS cache cleaners + Trash cleanup plans. |
| 7 | Software Manager | Partially implemented | `cleora-platform/src/inventory.rs`, `src/pages/Applications.tsx`. Audits Flatpak, Snap, Pacman, APT, DNF, Winget, macOS apps + complete uninstall commands. Missing update availability checks and startup/service dependency overview. |
| 8 | Developer Toolbox | Partially implemented | `cleora-policy/src/rules.rs`, `cleora-core/src/catalog.rs`, `src/pages/Developer.tsx`. Detects Gradle, Cargo, npm, pnpm, Pub/Dart, Android SDK/AVD, Docker. Missing dedicated Python (Poetry/uv/Conda/venv), Maven/JVM, and Git LFS/repo analyzers. |
| 9 | System Health | Missing | No CPU, RAM, GPU, SMART, temperature, battery, or startup monitor yet. |
| 10 | Privacy Center | Missing | No browser privacy audit, sensitive file discovery, or secure deletion explanation/module yet. |
| 11 | Drive Manager | Partially implemented | Basic volume list in `Overview.tsx` and `volumes.rs`. Missing dedicated Drive Manager view, hardware/SMART/mount details, and drive comparison. |
| 12 | Automation Center | Partially implemented | `ScheduleSettings` in `src-tauri/src/state.rs` and `Settings.tsx`. Missing background scheduler execution, storage growth rules, and duplicate reminders. |
| 13 | Recovery Center | Implemented | `cleora-core/src/recovery/`, `src/pages/Recovery.tsx`, `src/pages/History.tsx`. Conflict-safe restore and SQLite operation history. |
| 14 | Reports Center | Missing | No HTML/CSV/PDF report exporter yet. |
| 15 | Settings and Preferences | Implemented | `src/pages/Settings.tsx` (theme, schedules, safety summary, about). Can be expanded with reserve thresholds and exclusions UI. |

