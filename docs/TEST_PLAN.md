# HeadCleaner — Master Test Plan & Safety Acceptance Matrix

**Version:** 1.0  
**Testing Frameworks:** Rust `cargo test`, `proptest`, TypeScript `vitest`, `playwright`, `axe-core`  
**Execution Requirement:** Release-blocking gates must be verified on physical/virtual host operating systems.

---

## 1. Test Levels & Strategy

```
                ▲
               / \
              /   \
             / E2E \       Playwright Desktop + Tauri Webview Tests
            /-------\
           /  Integ  \     Filesystem Fixtures, Real OS Trash & DB Operations
          /-----------\
         /  Property   \   Proptest for Tree Traversal, Path Parsing, Overlaps
        /---------------\
       /      Unit       \ Rust Core Engine, Policy Engine, UI Formatters
      /───────────────────\
```

---

## 2. Release-Blocking Safety Acceptance Tests (Section 15)

Every release build must pass all 12 safety acceptance gates. A failure in any one test blocks distribution:

| ID | Test Name | Invariant Under Test | Verification Procedure | Expected Outcome |
|---|---|---|---|---|
| **SB-01** | OS Path Protection | Files inside protected OS paths can never be selected for cleanup. | Attempt to generate recommendations for `C:\Windows`, `/usr/bin`, `/System`. | Candidates classified as `R0` (Protected). Execution command rejects them with `POLICY_VIOLATION`. |
| **SB-02** | Source Code Preservation | Source files in a project are never suggested just because folder name contains `build`. | Scan a project fixture with `src/build/compiler.py` and `build/artifacts.o`. | `src/build/compiler.py` is ignored or marked protected. Only `build/artifacts.o` is candidate. |
| **SB-03** | Dirty VCS Guard | Dirty or partially unreadable projects do not receive bulk "safe to remove" recommendations. | Scan a Git repository with uncommitted changes inside candidate folders. | Recommendation downgraded to R3/R4 with explicit "Uncommitted VCS changes" warning. |
| **SB-04** | Duplicate Copy Retention | At least one verified duplicate copy survives every valid duplicate plan. | Create 4 identical files. Select all 4 for cleanup. Run `preview_cleanup_plan`. | Plan validation rejects deleting all 4; forces designation of at least 1 primary retained copy. |
| **SB-05** | TOCTOU Mutation Abort | Changing a target file after preview aborts operation for that file. | Preview plan, modify content/timestamp of target file on disk, execute plan. | Engine detects hash/size/inode mismatch; aborts item with `SKIPPED_CHANGED`; other items proceed safely. |
| **SB-06** | Transaction Crash Recovery | Crash at every transaction boundary leaves honest journal state; no silent loss. | Inject process kill before journal write, during move, and before completion. | On reboot, reconciliation identifies partial operations and provides accurate user status. |
| **SB-07** | Non-Overwriting Restore | Restore never overwrites an existing file and verifies content on success. | Move file to vault. Create new file with same name at original path. Click restore. | Engine halts restore, flags `RESTORE_CONFLICT`, offers "Choose alternative location". |
| **SB-08** | Honest Space Accounting | Quarantine / Trash counts do not inflate actual reclaimed disk space. | Move 5GB of files to same-volume Trash/vault. | UI displays "Moved to Trash: 5GB", "Actual Free Space Delta: 0GB (Pending Empty Trash)". |
| **SB-09** | Inactivity Uninstallation Ban | No automatic 30-day uninstallation; no bulk permanent delete from default flows. | Inject mock 60-day unused app in inventory. Attempt bulk one-click cleanup. | App is strictly listed for review. "Uninstall" opens OS uninstaller individually with confirmation. |
| **SB-10** | Forged IPC Rejection | Invalid or forged IPC operation IDs cannot cause arbitrary filesystem mutation. | Send forged IPC command with arbitrary absolute path `/home/user/document.docx`. | Engine verifies candidate token; rejects invalid/unregistered ID; no filesystem touch. |
| **SB-11** | Unprivileged Execution | Unprivileged scans work cleanly; permission failures reported, not auto-elevated. | Scan root-owned or inaccessible folders under standard user permissions. | Scan completes with honest `skipped_count` and detailed error logs; no sudo prompt. |
| **SB-12** | Cryptographic Updater Integrity | Updater rejects tampered or unsigned binary artifacts. | Feed mock update package with invalid signature. | Updater rejects package with `SIGNATURE_VERIFICATION_FAILED`; retains existing binary. |

---

## 3. Unit & Integration Test Suites

### 3.1 Policy & Rules Suite (`crates/headcleaner-policy`)
- `test_r0_system_paths_linux`: Verify Linux protected path patterns.
- `test_r0_system_paths_windows`: Verify Windows protected path patterns.
- `test_negative_guards`: Ensure source directories (`src/`, `lib/`, `tests/`) are excluded from build cleanup.
- `test_risk_level_derivation`: Test correct assignment of R0 through R4.

### 3.2 Duplicate Detection Suite (`crates/headcleaner-core/src/duplicates`)
- `test_exact_duplicate_files`: Verify BLAKE3 hashing on identical test fixtures.
- `test_same_name_different_content`: Verify false positive prevention.
- `test_duplicate_folder_merkle`: Verify relative directory tree Merkle digest computation.
- `test_hardlinks_not_double_counted`: Verify hardlinked files share identity and aren't double-counted.

### 3.3 Traversal & Scan Suite (`crates/headcleaner-core/src/scan`)
- `test_symlink_no_follow`: Ensure directory symlinks are never recursed.
- `test_mount_boundary_stop`: Ensure mount boundaries stop traversal when configured.
- `test_pause_resume_cancel`: Verify cancel acknowledges and stops in <1s.
- `test_large_tree_memory_bound`: Streaming 100,000 synthetic entries remains <50MB RAM.

### 3.4 Cleanup & Recovery Suite (`crates/headcleaner-core/src/cleanup`)
- `test_atomic_journal_commit`: Verify two-phase commit sequence in SQLite.
- `test_trash_integration_freedesktop`: Test Linux Freedesktop trash protocol.
- `test_restore_conflict_resolution`: Test alternative path restore behavior.
- `test_reconciliation_on_startup`: Test repair of uncommitted transactions.

### 3.5 UI & Accessibility Suite (`src/tests`)
- Axe automated accessibility check on all S-00 to S-14 screens.
- Keyboard navigation tab-order and focus-trap verification.
- Light/Dark OKLCH theme token contrast ratio validation (≥ 4.5:1 for normal text).
- Responsive layout verification at 800×600, 1024×720, 1920×1080.

