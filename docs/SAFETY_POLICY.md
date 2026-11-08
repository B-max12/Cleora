# HeadCleaner — Safety Policy & Operational Invariants

**Version:** 1.0  
**Authority:** Aur Labs Architecture & Safety Council  
**Enforcement:** Rust Engine Core & Policy Layer (Release-Blocking)  

---

## 1. Non-Negotiable Safety Principles

1. **Zero Blind Automated Deletion:**
   No file, directory, or software package may ever be deleted automatically based on age, name, size, or heuristics. Every action requires human review and confirmation.

2. **Defense Against TOCTOU (Time-of-Check to Time-of-Use):**
   Scanned paths are never trusted blindly at execution time. Immediately before any filesystem operation:
   - File identity must be revalidated (device ID, inode / Windows file ID, permissions, size, modified timestamp).
   - If a file changed or was replaced between scan and execution, the action is aborted immediately and marked `SKIPPED_CHANGED`.

3. **No Symlink / Junction Traversal During Deletion:**
   Symlinks, junctions, reparse points, and hardlink cycles must never be recursively followed during deletion operations. Only the link entry itself may be unlinked if explicitly approved.

4. **Cryptographic Proof for Duplicates:**
   Two files are duplicates only when byte-for-byte content identity is mathematically and authoritative proven:
   - Size match → Sampled fingerprint → Streaming BLAKE3 → Pre-action byte comparison.
   - At least one proven primary copy must be retained in every duplicate group. It is strictly prohibited to recommend deleting all copies in a duplicate group.

5. **Honest Space Accounting:**
   - Logical size vs Allocated size vs Actual reclaimable space must be clearly separated.
   - Moving items to OS Trash or same-volume recovery vault does **not** immediately reclaim disk capacity. UI must never advertise false immediate savings.
   - Overlapping nested directories (e.g. parent folder and child file) must be de-duplicated in candidate plans to prevent double-counting savings.

6. **Restoration Integrity:**
   - Any action not verifiable as restorable cannot display a guaranteed "Restore" button.
   - Restoring a file must never silently overwrite an existing file at the target path. Conflicts must prompt for user direction ("Choose another location" or "Cancel").

---

## 2. Risk Classification Model

| Level | Risk Class | Semantics | Examples | Action Policy |
|---|---|---|---|---|
| **R0** | **Protected / Blocked** | Fundamental OS files, personal data, active databases, VCS internals, HeadCleaner's own files. | `C:\Windows`, `/usr`, `/etc`, `~/.ssh`, `.git/`, user documents, photos. | **Strictly blocked.** No cleanup action may be offered or executed under any circumstances. |
| **R1** | **Low Risk (Regenerable)** | Purely ephemeral caches created by tools; regenerated automatically on demand without user intervention. | `__pycache__/`, `*.pyc`, `.pytest_cache/`, editor scratch caches. | Review required; clear explanation of side effects. |
| **R2** | **Moderate Risk (Reproducible)** | Rebuildable or reinstallable project artifacts that require time, network, or tools to recreate. | `node_modules/`, `.venv/`, Rust `target/`, Flutter `build/`, `.next/cache/`. | Detailed context required: display project root, lockfile presence, rebuild instructions. Never auto-selected. |
| **R3** | **High Consequence** | User-created files, downloads, archives, duplicate media, untracked project files. | Duplicate video/photo collections, `~/Downloads` archives. | Explicit granular confirmation required; verify multiple copies; mandatory retention of primary copy. |
| **R4** | **Special System Operation** | Software uninstallation, system-wide package changes, irreversible permanent deletion. | Installed applications, registered system packages. | Dedicated workflow, warning screen, and delegation to official OS/vendor uninstaller. Never grouped in bulk cleanup. |

---

## 3. Protected Path Denylist (R0 Invariants)

The scanner and cleanup planner enforce hardcoded system protection rules:

### Windows:
- Windows System root: `%SystemRoot%` (`C:\Windows`), `C:\Windows\System32`, `WinSxS`
- Program installation anchors: `C:\Program Files`, `C:\Program Files (x86)`, `C:\ProgramData` (generic recursive cleanup blocked)
- System Volume Information, `$Recycle.Bin`, Recovery directories
- User Profile core roots: `NTUSER.DAT`, AppData root system databases
- Developer secrets: `.ssh`, `.gnupg`, `.aws`, `.azure`, `.kube`

### Linux:
- System roots: `/bin`, `/sbin`, `/usr`, `/lib`, `/lib64`, `/etc`, `/var/lib`, `/boot`
- Pseudo filesystems: `/proc`, `/sys`, `/dev`, `/run`
- User sensitive paths: `~/.ssh`, `~/.gnupg`, `~/.config/systemd`
- Package manager databases: `/var/lib/dpkg`, `/var/lib/rpm`, `/var/lib/pacman`

### macOS:
- System volumes & roots: `/System`, `/Library`, `/usr`, `/bin`, `/sbin`
- Core storage & snapshots: `/.Spotlight-V100`, `/.MobileBackups`
- User security roots: `~/Library/Keychains`, `~/.ssh`, `~/.gnupg`

### Universal:
- Any directory named `.git` or located inside a `.git` structure
- HeadCleaner's own application data, SQLite databases, and journal directories

---

## 4. Transaction Journal & Crash Recovery Protocol

Every cleanup operation follows an immutable journal state machine:

```
[PROPOSED] 
    │ (User selection)
[SELECTED]
    │ (Validation & policy check)
[VALIDATING] ──(Violation)──> [BLOCKED]
    │ (All valid)
[READY_FOR_CONFIRMATION]
    │ (User explicit consent)
[CONFIRMED]
    │ (Journal write: PREPARED manifest synced to disk)
[PREPARED]
    │ (Begin OS Trash / Vault move)
[EXECUTING] ──(IO / Permission failure)──> [FAILED_RETRYABLE] / [FAILED_IRRECOVERABLE]
    │ (All items moved and verified)
[VERIFIED]
    │ (Record actual free-space delta)
[COMPLETED]
```

### Crash Recovery Guarantee:
On every application startup:
1. Scan the transaction journal for any operations left in `PREPARED` or `EXECUTING` state.
2. Reconcile each item against filesystem state:
   - If item is in original path, mark as not completed.
   - If item is safely in Trash/Vault, verify and mark finished.
   - Never leave orphaned state or assume deletion without physical verification.
3. Inform user of recovered session before allowing new cleanup actions.

