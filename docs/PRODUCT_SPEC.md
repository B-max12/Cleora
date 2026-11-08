# HeadCleaner — Product Specification

**Version:** 1.0  
**Status:** Approved Specification  
**Product Owner:** Aur Labs  
**Target:** Windows, Linux, macOS desktop platforms  

---

## 1. Product Vision & Promise

HeadCleaner is an offline-first personal storage intelligence and safe cleanup desktop utility. It explains what consumes disk space, verifies candidates using content hashing and contextual metadata, and allows users to make informed cleanup decisions.

**Core Invariant:** HeadCleaner is an advisor, not a blind cleaner. It never automatically deletes user documents, source code, backups, installed applications, or OS directories without explicit review, verified proof, and user consent.

---

## 2. Core Target Users & Use Cases

1. **Everyday Laptop Users:**
   - Understand why disk space is low with clear, visual breakdowns.
   - Find and review large, forgotten downloads, duplicate media files, and redundant backups.
   - Safely move unwanted items to the OS Trash/Recycle Bin.

2. **Software Developers:**
   - Scan projects across polyglot ecosystems (Python, Node.js, Rust, Flutter, Android, Java/Kotlin, Go, CMake).
   - Distinguish active source code from disposable/reproducible build artifacts (`target/`, `.next/cache/`, `build/`, `.venv/`, `__pycache__/`).
   - Understand rebuild costs and dependencies before cleaning.

3. **Digital Creators & Power Users:**
   - Analyze duplicate archives and asset folders using cryptographic BLAKE3 content verification.
   - Compare duplicate file trees side-by-side with metadata preservation flags.
   - Maintain full control over exclusions, mount boundaries, and cleanup policies.

---

## 3. Product Scope & Functional Requirements

The product features are tracked under identifiers `F-001` through `F-025`:

- **F-001: Guided Onboarding (P0)** — First-run permissions, privacy transparency, scan choices, no scan prior to consent.
- **F-002: Drive & Volume Selector (P0)** — Enumerates accessible volumes, filesystem types, capacities, free space, and flags removable/network drives.
- **F-003: Read-Only Recursive Scan (P0)** — State-machine-driven traversal (`IDLE` to `READY`), respecting mount boundaries, symlink no-follow, exclusions, and pause/resume/cancel.
- **F-004: Storage Category Map (P0)** — Drill-down visual tree/explorer, largest items, distinction between logical vs allocated bytes.
- **F-005: Exact Duplicate-File Finder (P0)** — Multi-stage pipeline: size grouping, sampled fingerprinting, streaming BLAKE3 hashing, final byte comparison, and guaranteed retention of at least one verified copy.
- **F-006: Developer Cache Finder (P0)** — Project context detection with negative guards (e.g., never treat `src/` as build artifacts), VCS dirty checks, and rebuild difficulty indicators.
- **F-007: Explainable Suggestions (P0)** — Five-tier risk classification (R0 to R4) with verifiable evidence, risk reasons, and recovery paths.
- **F-008: Review Plan (P0)** — Explicit selection stage, overlap de-duplication, honest space accounting, and clear confirmation.
- **F-009: Recoverable Cleanup (P0)** — Transaction-journaled execution with native OS Trash/Recycle Bin integration and optional same-volume recovery vault.
- **F-010: History & Audit Logs (P0)** — Chronological audit trail of scan summaries, operations, outcomes, and privacy-preserving redacted diagnostics.
- **F-011: Settings & Exclusions (P0)** — Exclusions manager, scan limits, I/O concurrency limits, battery policy, and safety defaults.
- **F-012: Exact Duplicate-Folder Finder (P1)** — Merkle-style tree fingerprinting and content verification for directory trees.
- **F-013: Development Environments Inventory (P1)** — Detection of virtualenvs, toolchains, package caches, with reproducibility assessment.
- **F-014: Installed-Software Inventory (P1)** — Read-only inventory of installed software via native registries and package managers.
- **F-015: Candidate Old-Version Comparison (P1)** — Identification of potential coexisting application versions with official uninstaller delegation.
- **F-016: Large & Old Files Explorer (P1)** — Multi-attribute sorting and filtering without labeling files as "junk" based on age alone.
- **F-017: Session Resume & Incremental Index (P1)** — Cache invalidation on changed identity, size, timestamp, or scan schema.
- **F-018: Accessibility, Theming & Localization (P1)** — OKLCH design tokens (light/dark), WCAG 2.2 AA contrast, full keyboard navigation, screen reader support, reduced-motion support.
- **F-019: Secure Releases & Updater (P1)** — Signed updater with cryptographic verification and strict transport security.
- **F-020: Optional Scheduled Scans (P2)** — Opt-in background monitoring with battery/power constraints, never performing automated deletion.
- **F-021: Application Usage Signals (P2)** — Reliable OS-derived usage evidence where available, or explicit "Usage unavailable" label.
- **F-022: Package Manager Uninstaller Adapters (P2)** — Guarded delegation to system package managers with dry-run support.
- **F-023: Export Analysis Reports (P2)** — Redacted JSON/CSV/PDF exports.
- **F-024: Advanced Power-User Rules (P2)** — Custom matching rules that cannot override global safety blocks.
- **F-025: Privacy-Preserving Local AI Explanations (P2)** — Local LLM rephrasing of evidence without autonomous deletion authority.

---

## 4. UI/UX Screen Inventory

1. **S-00 Onboarding:** Privacy charter, scope picker, theme selection.
2. **S-01 Overview Dashboard:** Volume storage cards, scan summary, top space consumers, quick action triggers.
3. **S-02 Scan Setup:** Quick/Deep/Custom scan mode selector, target selection, exclusions overview.
4. **S-03 Active Scan:** Stage progression, real-time counters, pause/resume/cancel controls, error logs.
5. **S-04 Visual Explorer:** Directory tree, sortable data table, breadcrumbs, detail inspector, file manager reveal.
6. **S-05 Recommendations Hub:** Grouped cards by risk class, verifiable evidence panels, keep/remind/review actions.
7. **S-06 Duplicates Center:** Exact file and directory duplicate groups, side-by-side comparison, retain copy picker.
8. **S-07 Developer Cleanup:** Ecosystem cards, project root detection, build vs cache breakdowns, VCS cleanliness indicators.
9. **S-08 Installed Applications:** Inventory table, source/publisher info, version comparisons, trusted uninstaller launch.
10. **S-09 Review Cleanup Plan:** The primary safety gate. Consolidated candidate list, overlap reduction, realistic reclaim estimate, explicit action approval.
11. **S-10 Action Progress:** Per-item journaled state transitions, real-time space delta readout, completion report.
12. **S-11 Recovery Center:** Vault/Trash recovery entries, one-click restore with conflict detection ("Choose alternative location").
13. **S-12 History:** Chronological records of scans, operations, and audit events.
14. **S-13 Settings:** General preferences, scan rules, concurrency sliders, exclusion lists, safety configurations.
15. **S-14 Help & Diagnostics:** Concept explanations, risk dictionary, troubleshooting guide, diagnostic export.

