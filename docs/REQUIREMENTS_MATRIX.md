# HeadCleaner — Requirements Traceability Matrix (F-001 to F-025)

**Version:** 1.0  
**Status:** Baseline Established  

| ID | Feature Name | Priority | Risk | Phase | Backend Rust Crate / Module | Frontend Route / View | Verification Test(s) |
|---|---|---|---|---|---|---|---|
| **F-001** | Guided Onboarding | P0 | Low | Phase 6 | `src-tauri/src/services/startup.rs` | `S-00 Onboarding` | UI E2E test, consent state persistence |
| **F-002** | Drive/Volume Selector | P0 | Low | Phase 2 | `headcleaner-platform/src/*/volumes.rs` | `S-02 Scan Setup` | Unit tests for volume enumeration & free space |
| **F-003** | Read-Only Recursive Scan | P0 | Med | Phase 2 | `headcleaner-core/src/scan/` | `S-03 Active Scan` | **SB-11**, Traversal tests, memory limits, cancel speed |
| **F-004** | Storage Category Map | P0 | Low | Phase 2 | `headcleaner-core/src/scan/aggregator.rs` | `S-04 Visual Explorer` | Aggregation accuracy, logical vs allocated tests |
| **F-005** | Exact Duplicate-File Finder | P0 | High | Phase 3 | `headcleaner-core/src/duplicates/` | `S-06 Duplicates Center` | **SB-04**, BLAKE3 streaming, retain-copy invariant |
| **F-006** | Developer Cache Finder | P0 | Med | Phase 3 | `headcleaner-core/src/classification/` | `S-07 Developer Cleanup` | **SB-02**, **SB-03**, negative guard tests |
| **F-007** | Explainable Suggestions | P0 | Low | Phase 3 | `headcleaner-policy/src/risk/` | `S-05 Recommendations` | Risk derivation tests (R0-R4), evidence generation |
| **F-008** | Review Plan | P0 | High | Phase 4 | `headcleaner-core/src/planning/` | `S-09 Review Plan` | **SB-01**, **SB-05**, overlap reduction tests |
| **F-009** | Recoverable Cleanup | P0 | High | Phase 4 | `headcleaner-core/src/cleanup/` | `S-10 Action Progress` | **SB-06**, **SB-07**, **SB-08**, **SB-10**, Trash tests |
| **F-010** | History and Logs | P0 | Low | Phase 4 | `headcleaner-db/src/repositories/audit.rs` | `S-12 History` | Audit event logging and privacy redaction tests |
| **F-011** | Settings & Exclusions | P0 | Low | Phase 6 | `headcleaner-db/src/repositories/exclusions.rs` | `S-13 Settings` | Exclusions parsing and persistence tests |
| **F-012** | Exact Duplicate-Folder Finder | P1 | High | Phase 3 | `headcleaner-core/src/duplicates/folder.rs` | `S-06 Duplicates Center` | Merkle tree fingerprinting tests |
| **F-013** | Dev Environments Inventory | P1 | Med | Phase 3 | `headcleaner-core/src/classification/envs.rs` | `S-07 Developer Cleanup` | Virtualenv & toolchain detection tests |
| **F-014** | Installed-Software Inventory | P1 | Med | Phase 5 | `headcleaner-platform/src/*/inventory.rs` | `S-08 Applications` | **SB-09**, native package registry tests |
| **F-015** | Old-Version Comparison | P1 | Med | Phase 5 | `headcleaner-core/src/inventory/compare.rs` | `S-08 Applications` | Semantic version matching and uninstaller delegation |
| **F-016** | Large/Old Files Explorer | P1 | Low | Phase 2 | `headcleaner-core/src/scan/queries.rs` | `S-04 Visual Explorer` | Sorting, filtering, age-as-modified tests |
| **F-017** | Session Resume & Index | P1 | Med | Phase 2 | `headcleaner-db/src/repositories/scan.rs` | `S-01 Overview Dashboard` | Index cache invalidation and snapshot load tests |
| **F-018** | Accessibility & Theming | P1 | Low | Phase 6 | `src/styles/tokens.css`, `src/lib/theme/` | Global Application Shell | Axe automated accessibility, OKLCH contrast tests |
| **F-019** | Secure Releases & Updater | P1 | High | Phase 7 | `src-tauri/src/services/updater.rs` | `S-13 Settings (About)` | **SB-12**, cryptographic signature verification |
| **F-020** | Optional Scheduled Scans | P2 | Low | Phase 8 | `src-tauri/src/services/scheduler.rs` | `S-13 Settings (Schedules)` | Power policy checks, background scan limits |
| **F-021** | App Use Signals | P2 | Med | Phase 8 | `headcleaner-platform/src/*/usage.rs` | `S-08 Applications` | OS launch receipt parsing with "Unavailable" fallback |
| **F-022** | Package Manager Uninstaller | P2 | High | Phase 8 | `headcleaner-platform/src/common/uninstall.rs`| `S-08 Applications` | Dry-run verification and non-destructive execution |
| **F-023** | Export Analysis Report | P2 | Low | Phase 8 | `src-tauri/src/commands/export.rs` | `S-14 Help (Export)` | JSON/CSV export integrity and redaction tests |
| **F-024** | Advanced Power-User Rules | P2 | High | Phase 8 | `headcleaner-policy/src/rules/custom.rs` | `S-13 Settings (Rules)` | Policy invariant tests (cannot override R0) |
| **F-025** | Local AI Wording | P2 | Low | Phase 8 | `headcleaner-core/src/ai/explanation.rs` | `S-05 Recommendations` | Local deterministic prompt & evidence bounding |

