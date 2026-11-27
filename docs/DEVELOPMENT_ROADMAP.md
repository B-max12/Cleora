# Cleora Development Roadmap

Following the sequential phases defined in the Master Implementation Blueprint:

- **Phase 0 — Repository Audit (Current):** Audit all crates, frontend pages, SQLite schema, and OS adapters; create `docs/` audit and progress documentation.
- **Phase 1 — Safety Foundation (Current):** Strengthen `ProtectedPathEngine` (path traversal rejection, Windows pagefile/hiberfil/registry/boot protection, multi-drive system path protection), add SQLite migration v2 for operation journaling and drive records, and expand safety tests.
- **Phase 2 — Smart Storage:** Enhance scanner with file-type distribution, file-age buckets, empty folder detection, and incremental scan snapshots.
- **Phase 3 — Smart Drive Advisor (Flagship):** Replace Windows/macOS volume placeholders with real native discovery, detect SSD/NVMe/HDD/USB/SD/Network/Unknown storage types, implement transparent Drive Suitability Scoring + Free Space Reserve Policy + Known User Folder (XDG / Windows / macOS) detection + Storage Classification + Smart Storage Advisor UI.
- **Phase 4 — Smart Relocation Center:** Unify `DriveMover` with persistent SQLite migration journaling, native Known Folder / XDG awareness, removable drive safety warnings, and conflict recovery.
- **Phase 5 — Duplicate Manager:** Enhance exact BLAKE3 duplicate workflows with smart keep-selection and optional perceptual similarity.
- **Phase 6 — System Cleaner & Software Manager:** Expand cleanup rule metadata, startup analysis, and update checks.
- **Phase 7 — Developer Toolbox:** Add dedicated Python, Java/Maven, Flutter, Rust, Node.js, Android, Docker, and Git analyzers.
- **Phase 8 — System Health & Privacy Center:** Read-only CPU/RAM/GPU/SMART/battery monitoring and privacy audit tools.
- **Phase 9 — Automation & Reporting:** Local scheduled tasks, alerts, and HTML/CSV/PDF report generation.
- **Phase 10 — Release:** Cross-platform CI/CD verification, accessibility, checksums, and installers.

