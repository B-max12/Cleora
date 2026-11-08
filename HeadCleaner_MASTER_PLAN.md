# HeadCleaner — Complete Product, Architecture & Implementation Master Plan

**Version:** 1.0 — specification / not an assertion of implemented features  
**Date:** 2026-11-06  
**Product owner:** Aur Labs  
**Inputs:** `HeadCleaner.drawio`, and its existing experimental Python v0.1 prototype  
**Primary target:** a reliable, beautiful, offline-first desktop application for Windows, Linux and macOS.

> **Product promise:** HeadCleaner explains what occupies disk space, identifies evidence-backed cleanup opportunities, and lets users act confidently—without losing code, documents, applications or recoverable data through careless automation.

## 0. What the original diagram demands — and how we interpret it

| Diagram idea | Engineering requirement | Critical constraint |
|---|---|---|
| Analyze all of the Windows C drive, similarly Linux/macOS | Show volume map, categorized storage, deep scans, permission/skip status | Don't bypass OS permissions or blindly traverse all mounts |
| Programming Folder → Forgex / Dear Diary → build | Recognize build outputs, framework caches, artifacts, dependency trees | `build/`, `dist/`, `.venv/`, etc. are **candidates**, not automatically disposable |
| Same-name backup/project folders | Compare actual contents; find exact duplicate files and folder trees | Same name is not proof; preserve a primary copy and metadata distinctions |
| Environments and unnecessary language packages | Identify Python/Node/Rust/Java ecosystems and candidate caches | Do not delete environments or uninstall packages without evidence and consent |
| Older and newer software versions installed | Inventory apps and show verifiable potential duplicates | Names/versions alone cannot establish uninstall safety |
| Software not used in 30 days | Show an inactivity *signal* when trustworthy | Never auto-delete installed apps based solely on 30-day inactivity |
| Tell the user what they can remove in human language | Explain “what,” “why,” “risk,” “will it come back,” and “how to restore” | Rule-based, verifiable explanations first; no invented AI certainty |
| Delete now / later / bring back | Review plan, confirm actions, schedule reminders, move to trash/vault, restore | Vault on same disk **does not free disk space** |
| Live on PC and keep checking | Optional, resource-limited scheduled scans with tray status | Off by default until onboarding consent, pause on battery, no covert background work |
| Build everything in Assembly | Pursue speed, native platform access and precise resource control | Use safe Rust core; Assembly only if benchmarking justifies a tiny isolated hotspot |

### Scope vocabulary

- **Analyze:** read metadata; optionally read content to compute fingerprints; never modify target files.
- **Recommendation:** a reasoned suggestion, not a determination that deletion is safe.
- **Recoverable removal:** put eligible files into OS Trash/Recycle Bin or a HeadCleaner vault; recovery availability depends on the mechanism and retained contents.
- **Permanent deletion:** irreversible removal after explicit separate confirmation; never pretend the result can be undone.
- **Uninstall:** invoke an application's trusted OS/package-manager uninstallation mechanism where available; never implement by simply deleting `Program Files`, `/Applications`, or package-managed directories.
- **Logical size:** apparent sum of file byte lengths. **Allocated size:** occupied filesystem blocks, potentially differing due to sparse files, compression, hardlinks, snapshots, or deduplication. **Reclaimable space:** conservative, volume-specific estimate; must not add overlapping candidates twice.

## 1. Product definition and release scope

### Mission

Build an offline-first personal storage advisor for everyday people and developers. It should feel like a trustworthy system utility, not a flashy “one-click optimizer” that makes unsupported promises.

### Audience

1. Everyday laptop users needing clear storage explanations, duplicate photos/downloads reviews and safe cleaning.
2. Developers with multiple repositories, dependencies, cached builds, virtual environments and toolchains.
3. Creators managing large archives and project copies, where falsely classifying work as junk is unacceptable.
4. Technical users wanting transparent reports and exact control over exclusions and actions.

### Release promises

- **MVP v0.5 (Windows):** drive and folder scans, top consumers, proven duplicate files, conservative dev-build suggestions, manual deletion to Recycle Bin, histories and restore status.
- **Beta v0.8:** folder duplicates, multi-volume recovery, app inventory read-only, dashboard polish, resilient background/partial scans, cross-platform adapters in test.
- **v1.0:** Windows production-quality, Linux and macOS *only if platform acceptance gates pass*; installation/signing, tested rollback, documentation, accessibility and privacy review.
- **v1.1+:** optional scheduling, detailed package/environment audit, guarded app uninstall integrations, exportable reports and richer historical analytics.

### Deliberate non-goals for v1.0

- Automatic uninstallation based on idle days.
- Generic “RAM booster,” registry cleaner, antivirus, disk defragmenter or boot optimizer.
- Root-required whole-system deletion or tampering with OS update data.
- Claims that file deletion always increases free space immediately (snapshots/hardlinks/compression can change outcome).
- Automatic deletion of `node_modules`, virtual environments, git worktrees, user backups or package-managed directories.
- Mandatory sign-in, online LLM calls or cloud sync.

## 2. Technology selection and engineering boundaries

| Layer | Chosen solution | Rationale |
|---|---|---|
| App shell | Tauri 2 | Native desktop packaging; Rust–webview IPC; cross-platform |
| Core | Stable Rust, MSRV pinned per release | Memory-safety foundation and native filesystem facilities |
| UI | React + TypeScript + Vite | Rich desktop UX with strict types |
| Components | Accessible Radix primitives + shadcn/ui patterns | Keyboard interactions, dialog semantics, composability |
| Styles | Tailwind + CSS custom properties in OKLCH | Precise light/dark theming |
| State | TanStack Query for request state; small Zustand store for view/session state | Clear ownership; avoid shared mutable global state |
| Database | SQLite via `rusqlite` (bundled SQLite version audited) | Zero-server local persistence; transactions |
| Hashing | Streaming BLAKE3 + final byte comparison for deletion-grade duplicate proof | Fast fingerprinting with defensive verification |
| Traversal | `walkdir`/`ignore` where appropriate, plus custom platform metadata checks | Correct handling of exclusions and platform edge cases |
| Background jobs | Tokio coordination + bounded blocking IO workers; explicit cancellation | Keeps UI responsive without uncontrolled concurrency |
| Errors/logging | `thiserror`, structured `tracing`; redacted local logs | Typed failures and useful diagnostics |
| Testing | Rust unit/integration/proptest; Vitest/React Testing Library; Playwright for UI; real-OS filesystem tests | Multiple layers of validation |
| Updates | Tauri signed updater; optional, clearly disclosed network access | Verified artifacts |
| Packaging | Windows NSIS/MSI, macOS signed/notarized DMG, Linux AppImage/deb/rpm as validated | Native end-user install experience |

**Version policy:** Resolve exact versions when implementation starts, commit lockfiles, require compatible dependencies, monitor advisories and avoid inventing version constraints. Do not treat a package as production-ready without auditing maintainers/licenses and validating on real target platforms.

**Assembly:** Do **not** construct the program wholesale in x86/ARM assembly. Cross-platform filesystem APIs, security checks, GUI and installer work require maintainable abstractions. Use intrinsics or highly constrained assembly only after a benchmark proves a portable Rust implementation inadequate, and retain a pure-Rust fallback.

**Architecture:** Native shell → typed IPC boundary → Rust application service layer → scan/planning/cleanup policy engine → platform adapters → operating-system APIs and SQLite. Frontend never receives general arbitrary filesystem-write authority.

## 3. Platform support matrix

| Capability | Windows | Linux | macOS |
|---|---|---|---|
| Volumes and free-space figures | Drive letters/NTFS/ReFS as supported | Mount points and filesystems | APFS/HFS+ as supported |
| Deep user-folder scan | Yes, access-controlled | Yes, access-controlled | Yes, access-controlled / privacy prompts |
| Safe recoverable removal | Recycle Bin via platform APIs | Freedesktop Trash where supported | Trash via approved platform integration |
| Installed software inventory | Uninstall registry, provisioned package metadata as permitted | Package manager and desktop integration adapters | Application bundles, receipts, package managers |
| App uninstall | Native registered uninstaller, explicit user initiation | Package-manager adapter, opt-in and authorization | Authorized app/package removal only |
| Elevated actions | Separate, signed, minimal helper *if ever necessary* | Polkit-backed helper *if necessary* | OS-approved authorization *if necessary* |
| Background/tray | Supported after opt-in | Desktop-dependent | Supported after opt-in |
| Special filesystem features | Junctions, reparse points, hardlinks, compressed files | Symlinks, hardlinks, mount boundaries, ACLs | APFS clones/snapshots, aliases, protected locations |

**Supported OS policy:** Initial Windows targets are Windows 10 and 11 (current supported patch levels); test x64, and ARM64 when the toolchain/build is available. Linux support begins with validated current Ubuntu/Fedora distributions and desktop environments, with explicit feature differences. macOS support begins with versions supported by the chosen Tauri toolchain; validate both Intel and Apple Silicon. Do not claim blanket support for all old distros or macOS releases.

## 4. Complete feature inventory and priority

Priority shorthand: **P0 = essential**, **P1 = important for v1**, **P2 = post-v1**.

| ID | Feature | Priority | Completion definition |
|---|---|---|---|
| F-001 | Guided onboarding | P0 | Explains access, privacy, what scans do, deletion safety; no scan before consent |
| F-002 | Drive/volume selector | P0 | Enumerates accessible volumes, capacity and used/free; labels removable/network volumes |
| F-003 | Read-only recursive scan | P0 | Accurate progress/skip accounting; pause/cancel; bounded resource use |
| F-004 | Storage category map | P0 | Folder/file drill-down, largest items, logical/allocated semantics |
| F-005 | Duplicate-file finder | P0 | Strong content verification and at least one retained copy |
| F-006 | Developer cache finder | P0 | Project-aware classification, exclusions, and rebuild cost |
| F-007 | Explainable suggestions | P0 | Clear evidence/risk/recovery label per candidate |
| F-008 | Review plan | P0 | Selection, overlap de-duplication, estimate, final confirmation |
| F-009 | Recoverable cleanup | P0 | OS Trash/Recycle Bin or validated vault; journal, restore flow |
| F-010 | History and logs | P0 | Real action/status/restore records; diagnostics with opt-in export |
| F-011 | Settings/exclusions | P0 | Per-volume, per-directory, symlink/mount policy and limits |
| F-012 | Exact duplicate-folder finder | P1 | Relative tree/content comparison, boundary/metadata handling |
| F-013 | Development environments inventory | P1 | Detect Python/Node/Rust etc. and explain reproducibility |
| F-014 | Installed-software inventory | P1 | Read-only inventory, publisher/version/source, confidence flags |
| F-015 | Candidate old-version comparison | P1 | Version evidence and safe uninstaller launch, not blind delete |
| F-016 | Large/old files explorer | P1 | Sort/filter as review categories, never automatically “junk” |
| F-017 | Session resume and incremental index | P1 | Cache invalidation on changed identity, size, timestamp and scan version |
| F-018 | Accessibility/theme/localization | P1 | Keyboard and screen-reader paths, reduced motion, high contrast |
| F-019 | Secure releases/updater | P1 | Signed/notarized binaries; tested verified update process |
| F-020 | Optional scheduled scans | P2 | Off by default; idle/power limits; no background deletion |
| F-021 | App use signals | P2 | Optional only, explicitly qualified for reliability; never auto uninstall |
| F-022 | Package manager uninstaller adapters | P2 | Verified invocation, privilege/exit logging, dry-run where provided |
| F-023 | Export analysis report | P2 | JSON/CSV/PDF export with redaction options |
| F-024 | Advanced power-user rules | P2 | Local policy rules cannot bypass global safety protections |
| F-025 | Privacy-preserving optional local AI wording | P2 | Only restates evidence; never becomes deletion authority |

## 5. File classification and evidence model

### Five risk classes

| Class | Label | Example | UI/action policy |
|---|---|---|---|
| R0 | Protected / blocked | OS files, active app databases, HeadCleaner's own metadata, git internals, private system directories | No cleanup action available |
| R1 | Review: usually regenerable | Ordinary generated `__pycache__`, editor caches within trusted scope | Explain side effects; explicit confirmation |
| R2 | Review: reproducibility-dependent | `node_modules`, `.venv`, Rust `target`, Flutter `build`, `.next` | Needs project and rebuild evidence; explicit confirmation, preferably Trash |
| R3 | High consequence | Downloads, photos, videos, archives, backup copies, git-untracked build artifacts | Require very explicit choice, identity verification and recovery path |
| R4 | Special operation | Software uninstallation, package manager actions, permanent deletion | Dedicated workflow, warning and re-confirmation; never multi-select into default cleanup |

**A candidate must carry:** stable candidate ID; scan ID; canonical path; display path; device/volume ID; file type; logical/allocated bytes; evidence list; classification rule ID/version; risk; why found; whether regenerable; rebuild instructions (where reliable); why-it-might-be-needed; permissions; proposed action; recoverability; last modified and last accessed with explicit reliability label; project root; confidence score derived from evidence; any overlapping candidate IDs; and permission/IO errors.

**Language examples:**

- “This `target/` folder looks like a Rust build output. It may be rebuilt by Cargo, but rebuilding requires time and dependencies. Your source code is outside this selection.”
- “These two files have matching size and verified contents. Keep one copy; review file locations before removing the other.”
- “This app's version appears older than another installed version. They may serve different projects. Review the publisher and supported uninstaller.”
- “This file was last **modified** 14 months ago. That does not mean it has not been used.”
- “Move to Recycle Bin: typically recoverable until the bin is emptied. Space recovered may differ until removal is permanent.”

**Rule format (internal):** `id`, `version`, `platforms`, `match_conditions`, `project_context`, `negative_guards`, `evidence`, `risk`, `rebuild_hint`, `savings_method`, `required_confirmation`, `proposed_operation`. Changes require tests and a schema version.

### Developer paths: initial classifier set

| Ecosystem | Candidate patterns | Safeguards |
|---|---|---|
| Python | `__pycache__/`, `*.pyc`, `.pytest_cache/`, `.mypy_cache/`, `.ruff_cache/`, `.tox/`, `.venv/` | `.venv` and `.tox` R2; verify project metadata and rebuild requirements; never delete source `.py` |
| Node | `node_modules/`, `.next/cache/`, `.nuxt/`, Vite caches, npm/pnpm/yarn download caches | Do not assume project uses lockfile or has internet; Node module dirs R2 |
| Rust | `target/` with `Cargo.toml`, toolchain caches separately | `target/` may include user binaries; classify carefully |
| Flutter/Dart | `build/`, `.dart_tool/` with `pubspec.yaml` | Never remove `lib/`, `android/`, `ios/`, or source assets |
| Android/Gradle | `.gradle/` caches, module `build/` with Gradle context | Some artifacts and generated files may have local-only value |
| Java/Kotlin | Maven/Gradle output directories | Never treat `src/` as generated |
| C/C++ | CMake outputs only with generated manifest evidence | Generic `build/` often contains custom code; no broad rule without proof |
| Go | module/build caches from toolchain metadata | Do not conflate project source and module cache |
| IDE | known disposable indexes (VS Code/JetBrains etc.) | Warn that next launch may be slow; respect active processes |
| OS/browser | User-level app caches only with verified vendor-specific adapters | Do not touch browser profiles, passwords, cookies, session state, or OS update files in v1 |

### Exact-duplicate file algorithm

1. Enumerate regular files inside authorized scan scope; exclude symlinks/reparse-point targets, protected paths, hardlink duplicates and inaccessible items.
2. Group by size. Singletons are not duplicates.
3. For same-size groups compute a cheap sampled fingerprint for ranking only (e.g. first and last blocks); **never use the sampled fingerprint alone to recommend deletion**.
4. Stream full BLAKE3 digests for candidates in bounded workers, with throttling and cancellation checks.
5. Re-stat/reopen files after hashing to detect change during read; discard unstable entries.
6. For items selected for deletion, verify exact byte equality again before performing operation; include file identity checks (device/inode/Windows file ID, link count where available), reject changed files.
7. Designate at least one retained item per exact content group; do not default-pick the last existing copy, a backup or the only accessible copy.
8. Flag metadata and location differences (permissions, tags, xattrs, timestamps, source control, ownership) even if content matches.
9. Compute conservative savings without double-counting hardlinks or overlapping folder selections.

**Duplicate folders:** compare normalized relative entries, file type and **full file contents**; use a Merkle-style tree fingerprint to find candidates, then perform authoritative per-file verification. Compare symlink types/targets as metadata but do not follow them. Reject directories with unreadable members, mutation during scan or excluded descendants if a “100% identical” claim is sought. Call merely size/name-alike trees **similar**, not identical.

### Old software and “unused 30 days”

- Inventory executable/install metadata separately from filesystem scanning.
- Windows: 32/64-bit per-machine and per-user uninstall registry entries plus additional approved packaging adapters; identity by publisher, product code or signed package identifier where available.
- Linux: dpkg/rpm/Flatpak/Snap read-only adapters as installed/supported; clearly distinguish package-managed vs unpacked apps.
- macOS: application bundles/metadata, installed receipts and detected package managers; do not assume an `.app` bundle is isolated from user data.
- Mark “potential version overlap” only with defensible package identity; offer **View details** and **Open official uninstaller**.
- “Not opened in 30 days” requires trustworthy OS-sourced launch evidence and explicit privacy permission; no source → display **Usage unavailable**. mtime/atime are not reliable app-use evidence.
- **Never auto-remove apps** or uninstall dependent packages because of inactivity. Inactivity can drive an optional review notification, not an automatic action.

## 6. Scan-engine design

### State machine

`IDLE → DISCOVERING → INDEXING → CLASSIFYING → HASHING (if requested) → AGGREGATING → READY`

Each active stage may go to `PAUSING → PAUSED → RESUMING` or `CANCELLING → CANCELLED`; failures go to `PARTIAL` if useful results survive, or `FAILED` with clear reason. Scans are immutable snapshots with a completion coverage indicator.

### Pipeline

1. User selects explicit scope or predefined allowed drive; user confirms if it includes protected/system paths.
2. Collect volume capabilities, block size, mount points, permissions and exclusion set.
3. Traverse iteratively with bounded directory descriptor/handle usage; never follow symlinks, junctions, bind mounts or reparse points by default.
4. Record metadata and directory size rollups, per-file identities, errors, changed entries and skip reasons.
5. Apply policy rules and project detection with negative guards.
6. Compute hashes only for eligible duplicate candidates; fast/storage modes configurable.
7. Aggregate per-volume metrics with logical and allocated size separated.
8. Persist finished/partial snapshot transactionally, mark coverage and stale status.
9. Emit rate-limited structured progress to UI; keep cancel responsive.

### Mandatory scan behavior

- Every scan has max time/bytes/entries options, sensible defaults and explicit “partial results” state.
- Limit concurrent random reads on HDDs; support SSD-aware tuning without assuming hardware.
- Never cross filesystem boundaries unless explicitly enabled; never silently traverse NAS, mounted cloud drives, external devices, WSL volumes or Docker mounts.
- Respect denylisted OS paths and user exclusions; an exclusion cannot override certain protected write-policy blocks.
- Use native access and canonicalization checks at both scan and action time; detect cyclic references and path identity changes.
- Pause/resume consistently; cancellation discards uncommitted operations, not prior completed actions.
- Scan errors are data: show number/paths/error kinds, not fake “100% analyzed.”
- Handle case-insensitive/Unicode normalization, Windows long paths, Windows alternate data streams, xattrs, sparse files, hardlinks, compressed/cloned data, removable drives, locked files, permissions and active modifications.
- Don't read file contents for general storage overview unless hashing is explicitly part of the selected scan mode.
- If battery/thermal pressure is detected, reduce concurrency/pause when user enabled these behaviors.

### Scan modes

- **Quick:** metadata-only and known project/cache detection; estimated opportunity labels, no exact duplicate promises.
- **Deep:** full eligible duplicate hashes and exact folder comparison; can be slow.
- **Custom:** include/exclude folders, types, files over minimum size, project types and mounted volumes.

### Performance targets (to validate, not guaranteed claims)

- Idle daemon/service use ~0% CPU; background check not running unless opted in.
- Responsive UI during full scan; user action feedback within 150 ms on representative test hardware.
- Cancel acknowledged within 1 second under typical IO and completed at a safe boundary.
- Throughput benchmarks on at least HDD, SATA SSD and NVMe with mixed small/large files; record tested hardware and environment.
- Target memory ceiling <= 300 MB for a test containing 1 million file metadata entries using streaming/paging; adjust only when benchmark shows a defensible need.
- No uncontrolled thread spawning, whole-file memory loading, browser-side file content hashing or unbounded IPC results.
- No loss/corruption across app termination, machine sleep, drive removal and filesystem errors.

## 7. Cleanup execution and undo guarantees

### Review-to-action state machine

`PROPOSED → SELECTED → VALIDATING → READY_FOR_CONFIRMATION → CONFIRMED → PREPARED → EXECUTING → VERIFIED → COMPLETED`

Alternative paths: `BLOCKED`, `SKIPPED_CHANGED`, `CANCELLED_BEFORE_ACTION`, `FAILED_RETRYABLE`, `FAILED_IRRECOVERABLE`, `RESTORING`, `RESTORED`, `RESTORE_CONFLICT`, `PURGED`.

**Never** run an operation solely because the UI checked a box; the Rust policy engine validates every item again by immutable candidate ID and up-to-date file identity.

### Options per candidate

1. **Keep:** no change; optional “do not suggest again” rule.
2. **Later:** snooze recommendation, not a deferred automatic delete.
3. **Move to Trash/Recycle Bin:** preferred recoverable action if supported and capacity allows.
4. **Move to HeadCleaner Vault:** opt-in secondary recovery mode; secure per-volume directory and journal; same-volume moves do **not** reclaim disk space.
5. **Delete permanently:** advanced and off by default; only supported for safe classes and individual explicit selections after separate irreversible confirmation; no automatic execution.
6. **Open location:** reveal with OS file manager; never auto-run executable files.
7. **Open uninstaller:** delegates to registered, authenticated package/application uninstall mechanisms, with separate prompts and logs.

### Correct accounting

Display distinct metrics: **Selected logical size**, **Estimated reclaimable**, **Moved to Trash**, **Vault storage still occupied**, **Permanently removed bytes**, **Actual before/after volume free-space delta**, and **Uncertain due to snapshots/compression/hardlinks**. An extra copy moved to the same-volume vault can free its *original pathname* but **not** the occupied blocks. Recycle Bin is generally on the same volume, so movement there typically doesn't reclaim capacity immediately. Cross-volume vault transfers still consume destination storage and may require slow copy/verify/delete workflows; reject by default, and never call it a simple atomic move.

### Transaction protocol for vault operations

1. Create an operation ID, authorized target descriptor and destination on the correct volume.
2. Persist `PREPARED` manifest with original path, file identity, size, content digest where possible, timestamp, metadata capabilities and operation type.
3. Reserve destination with collision-safe random name and strict permissions. Reject symlink targets at vault boundary.
4. Check path/identity under handle-based defenses to limit TOCTOU attacks.
5. Move within same filesystem with a no-overwrite primitive; record per-platform semantics. If moves cannot be made safely, refuse.
6. Sync manifest and affected directory data where platform allows; update operation journal to `COMPLETED`; always verify actual destination exists.
7. On startup reconcile `PREPARED/EXECUTING` records against filesystem state before accepting new cleanup jobs.
8. Restore via original location only if target absent and parent/location trustworthy. If conflict, show **Choose another location**; never overwrite.
9. Preserve file ACLs/permissions/extended attributes where achievable, and disclose when cannot; don't promise exact restoration if not verified.
10. Never silently purge the vault. Require explicit retention policy consent and show space/recovery tradeoffs.

**Crash recovery test cases:** before manifest write, after manifest write, after move before commit, after commit, during restore, power failure, database corruption, detached drive, destination filled, item renamed by user and multiple instances opening the DB.

**Trash/Recycle Bin support:** native platform adapters own the API and report actual success; Windows use Shell `IFileOperation` with appropriate recycle flags; Linux implement specification-compliant freedesktop Trash behavior or use carefully vetted maintained native library; macOS use approved Trash integration. Do not create misleading “restored” buttons for OS Trash items when there is no reliable programmatic restore mechanism; instead offer **Open Recycle Bin/Trash**, plus an explicit tested restoration path where supported.

**Permanent deletion:** never imply secure erasure. SSD wear-leveling, snapshots and backups make guaranteed erasure impossible for ordinary deletion. For high-consequence personal files, prefer the operating system's own deletion workflows; disable mass permanent deletion in early releases.

## 8. Security architecture and threat model

### Assets and threats

Assets: user files, secrets in repositories, browser profiles, credentials, recovery journal, app binary, update keys, privacy of scan results. Threats: malicious directory names, symlink/junction swaps, hostile file permissions, untrusted archive paths, crafted package metadata, DLL/library injection, race conditions, compromised updater, arbitrary IPC invocations, privilege escalation and path spoofing.

### Required controls

- Entire delete policy and filesystem mutations reside in Rust; frontend cannot pass arbitrary shell commands or broad write permissions.
- Give Tauri capabilities only to required windows and only required commands; strict Content Security Policy, no remote webpage embedding in privileged webviews.
- Validate typed command payloads and lengths; candidate references must belong to current user/scan/session and be allowed by current policy.
- Path operations must use platform-native no-follow and identity checks as far as available; do not trust pre-scanned pathname alone.
- Use secure per-user app data directories and private permissions; protect SQLite DB, vault and logs; exclude app data from its own scans/actions.
- One cleanup operation queue per volume; lock database for multiple processes; concurrency policy documented.
- Never ask for or store sudo/admin passwords. Prefer user privileges. If elevated capabilities become necessary, ship a signed, tiny task-scoped helper with auditable allowlisted operations.
- Parameterize SQL; validate migrations; backups before irreversible schema changes; limit on-disk log retention.
- No uploading file paths, hashes, app inventory or telemetry; diagnose reports are user-reviewed and redacted by default.
- Offline works with no sign-in or connectivity. Network permitted only for explicit update checks or opted-in future features.
- Sign binaries and updates; updater public key pinned in app; private signing key kept in CI secret store; no insecure TLS exceptions.
- Pin dependencies; supply dependency audit, license compliance and software bill of materials (SBOM); reproduce artifacts where feasible.
- Accessibility applies to risk prompts: unambiguous button labels, focus management and high-contrast warning states.

## 9. Platform adapters — actual implementation responsibilities

### Windows adapter

- Volume enumeration and NTFS/ReFS properties; drive type flags (fixed, removable, network).
- Proper wide-character paths, long paths, junction/reparse checks, ACL and file identity handles.
- Scan user areas (`Downloads`, Documents, Desktop, user profile) based on Known Folder API, not hardcoded `C:\Users\NAME`.
- Read appropriate 32/64-bit registry uninstall views (per-user/per-machine), identify Microsoft Store/MSIX separately when supported, and explicitly flag ambiguous entries.
- Send recoverable removals via Shell recycle APIs when supported; handle UAC/permissions without bypass.
- Never delete `Windows`, `Program Files`, `ProgramData`, component store, system restore points, user secrets or Windows updates with generic scanner rules.
- No WMI heavy inventory as default loop; no silent PowerShell removal; no registry cleaning.

### Linux adapter

- Enumerate `/proc/self/mountinfo` and stable device IDs; don't traverse pseudo filesystems (`/proc`, `/sys`, `/dev`, `/run`) or arbitrary mount points by default.
- Use XDG home/data/cache directories; differentiate user caches and application-state directories.
- Support freedesktop Trash semantics with mount-specific folders and permission constraints.
- Read-only adapter modules for supported package managers (dpkg/rpm, Flatpak/Snap etc.) as available, without relying on one distro tool.
- Respect permissions, user IDs, SELinux/AppArmor and filesystem mount behavior.
- Never use `sudo rm -rf`, `rm -rf` shell templates or unattended package removal.

### macOS adapter

- Enumerate APFS volumes; account for snapshots/clones and “purgeable” reporting differences.
- Use Apple-standard home locations; ask for required folder access through OS pathways; never work around TCC privacy protections.
- Native Trash path with tested restore behavior; do not treat `/Library`, `/System`, other users' profiles or app containers as disposable.
- Inventory apps/bundles/receipts where allowed; distinguish duplicate names from separate architectures/licenses/data directories.
- Distribute signed and notarized builds with hardened runtime; investigate macOS sandbox restrictions and entitlement design.

## 10. Data model and SQLite architecture

**Location:** OS-standard private per-user application data path. Use SQLite transactions, foreign keys, schema migrations and local backups. WAL can improve reader concurrency, but use an audited current SQLite release and sync mode appropriate for recovery metadata. The SQLite WAL-reset issue fixed in 2026 illustrates why dependency version audits matter; pin a patched version. Never put DB on a network filesystem.

### Tables / minimum fields

```sql
CREATE TABLE schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at TEXT NOT NULL,
  checksum TEXT NOT NULL
);
CREATE TABLE scan_sessions (
  id TEXT PRIMARY KEY,
  mode TEXT NOT NULL,
  status TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  scope_json TEXT NOT NULL,
  rule_set_version TEXT NOT NULL,
  files_seen INTEGER NOT NULL DEFAULT 0,
  bytes_seen INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0,
  error_count INTEGER NOT NULL DEFAULT 0,
  coverage_note TEXT
);
CREATE TABLE volumes (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  mount_point TEXT NOT NULL,
  fs_type TEXT,
  capacity_bytes INTEGER,
  available_bytes INTEGER,
  last_seen_at TEXT NOT NULL
);
CREATE TABLE file_entries (
  id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL REFERENCES scan_sessions(id) ON DELETE CASCADE,
  volume_id TEXT NOT NULL,
  parent_id TEXT,
  path_text TEXT NOT NULL,
  kind TEXT NOT NULL,
  logical_bytes INTEGER NOT NULL,
  allocated_bytes INTEGER,
  modified_at TEXT,
  accessed_at TEXT,
  access_reliable INTEGER NOT NULL DEFAULT 0,
  device_id TEXT,
  file_native_id TEXT,
  link_count INTEGER,
  digest_blake3 TEXT,
  scan_stable INTEGER NOT NULL DEFAULT 1,
  skipped_reason TEXT
);
CREATE INDEX idx_files_scan_parent ON file_entries(scan_id, parent_id);
CREATE INDEX idx_files_scan_size ON file_entries(scan_id, logical_bytes);
CREATE INDEX idx_files_scan_digest ON file_entries(scan_id, digest_blake3);
CREATE TABLE suggestions (
  id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL REFERENCES scan_sessions(id) ON DELETE CASCADE,
  candidate_file_id TEXT,
  rule_id TEXT NOT NULL,
  rule_version TEXT NOT NULL,
  category TEXT NOT NULL,
  risk_level TEXT NOT NULL,
  evidence_json TEXT NOT NULL,
  explanation_key TEXT NOT NULL,
  selected_action TEXT,
  status TEXT NOT NULL,
  confidence_label TEXT NOT NULL
);
CREATE TABLE cleanup_operations (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  kind TEXT NOT NULL,
  state TEXT NOT NULL,
  volume_id TEXT,
  confirmed_at TEXT,
  estimate_bytes INTEGER,
  observed_delta_bytes INTEGER,
  error_code TEXT
);
CREATE TABLE cleanup_items (
  id TEXT PRIMARY KEY,
  operation_id TEXT NOT NULL REFERENCES cleanup_operations(id),
  suggestion_id TEXT,
  original_path TEXT NOT NULL,
  destination_path TEXT,
  original_identity_json TEXT NOT NULL,
  verified_digest TEXT,
  size_bytes INTEGER NOT NULL,
  state TEXT NOT NULL,
  metadata_json TEXT NOT NULL,
  finished_at TEXT
);
CREATE TABLE exclusions (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  normalized_pattern TEXT NOT NULL,
  reason TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE software_inventory (
  id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL REFERENCES scan_sessions(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  display_name TEXT NOT NULL,
  publisher TEXT,
  version TEXT,
  package_identity TEXT,
  uninstall_supported INTEGER NOT NULL DEFAULT 0,
  evidence_json TEXT NOT NULL
);
CREATE TABLE job_schedules (
  id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 0,
  cron_or_interval TEXT NOT NULL,
  power_policy TEXT NOT NULL,
  last_run_at TEXT
);
CREATE TABLE audit_events (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  event_type TEXT NOT NULL,
  operation_id TEXT,
  severity TEXT NOT NULL,
  details_redacted_json TEXT NOT NULL
);
```

**Schema rules:** path display and native path representation may differ; do not assume UTF-8 availability on all OSes. Use platform-appropriate lossless encoding at Rust boundary. Large scan indexes may require paging/retention and separate scan-job temporary tables. Actual migration scripts should add constraints, cascade behavior, indexes, and integrity policies after testing. Never store file contents in database. Transactions must not be mistaken for atomicity of filesystem moves and SQLite writes together—that requires an explicit reconciliation journal.

## 11. Typed IPC and API contracts

Frontend calls only narrow native commands. Suggested contract (conceptual TypeScript types; exact transport to be implemented using Tauri commands/events):

```ts
type Risk = 'protected' | 'low' | 'moderate' | 'high' | 'special';
type ScanMode = 'quick' | 'deep' | 'custom';
type ScanStatus = 'idle' | 'discovering' | 'indexing' | 'classifying' |
  'hashing' | 'aggregating' | 'paused' | 'cancelled' |
  'partial' | 'failed' | 'ready';

type ScanScope = {
  volumeIds: string[];
  selectedDirectoryTokens: string[]; // generated by native picker, not arbitrary strings
  includeExternal: boolean;
  crossMountBoundary: boolean;
  excludes: string[];
};

type ScanProgress = {
  scanId: string; stage: ScanStatus; filesSeen: number;
  bytesIndexed: number; errors: number; skipped: number;
  currentFolderDisplay?: string; percent?: number; // optional, never fabricated
};

type Recommendation = {
  id: string; scanId: string; category: string; risk: Risk;
  explanation: string; evidence: string[];
  logicalBytes: number; allocatedBytes?: number;
  estimatedReclaimableBytes?: number; estimateConfidence: string;
  recoveryMode: 'trash' | 'vault' | 'none' | 'unsupported';
  policyRuleId: string; conflictIds: string[];
};

type ReviewPlan = {
  id: string; selectedIds: string[]; selectedAction: string;
  totalLogicalBytes: number; estimatedReclaimableBytes?: number;
  blocked: { id: string; reason: string }[];
  conflicts: { items: string[]; reason: string }[];
};

type Result<T> = { ok: true; value: T } | {
  ok: false; error: { code: string; message: string; recoverable: boolean };
};
```

**Commands:** `get_system_overview`, `list_volumes`, `pick_scan_directory`, `start_scan`, `pause_scan`, `resume_scan`, `cancel_scan`, `get_scan`, `get_scan_progress`, `list_scan_entries` (paginated), `list_suggestions` (filter/sort/paginate), `get_suggestion`, `preview_cleanup_plan`, `confirm_cleanup_plan`, `execute_cleanup_plan`, `list_cleanup_history`, `list_recovery_items`, `restore_item`, `open_recovery_location`, `list_software`, `get_software_details`, `open_trusted_uninstaller`, `get_settings`, `update_settings`, `get_exclusions`, `add_exclusion`, `remove_exclusion`, `export_diagnostics`.

**Events:** `scan:progress`, `scan:completed`, `scan:failed`, `cleanup:item-progress`, `cleanup:completed`, `restore:completed`, `volume:disconnected`, `job:paused`, `app:update-available`. Event streams rate limited; once-only operations protected by idempotency keys.

**IPC guarantees:** no untrusted `path`-based delete command, no raw shell command transport, no single generic `run_command`, no secrets in logs. Native permission picker returns opaque scan-directory tokens bound to user and session where practical.

## 12. UI/UX screen-by-screen master specification

### Navigation and shell

Desktop shell with 252px collapsible sidebar, top omnibar/search and utility actions, 20–28px content padding, resizable minimum 1024×720 **target** (also support smaller 800px windows without clipping core controls). Use native window controls on each OS. Sidebar: **Overview, Analyze, Recommendations, Duplicates, Developer Cleanup, Applications, Recovery, History, Reports (v1.1), Settings, Help & About**. Always expose active scan in persistent bottom activity bar. Right click and keyboard access for item actions; no hover-only critical actions.

### Screen S-00 — Splash and first-run permission onboarding

- Logo, name, one-sentence promise. Detect platform, file-access readiness, database migration health.
- Three short screens: “See where space goes”, “Review before cleaning”, “Recover when supported”.
- Choices: **Scan a folder**, **Choose a drive**, **Explore without scanning**.
- Clearly explain files read for full hashing and offline processing; no forced sign-in; never prompt admin permissions during basic onboarding.
- Initial theme/system preference, update-check consent, background-scan consent (default off).

### S-01 — Overview dashboard

- Hero: “Understand your storage.” Subcopy: “Find large folders, duplicate files, and rebuildable caches—then choose what stays.”
- Drive cards: drive label, mount, used/available, capacity, accessible status and last scan date.
- Summary: **Analyzed**, **Possible savings**, **Needs review**, **Last scan**; show “estimate” or “not measured” labels.
- Treemap or horizontal category bars based only on scanned items, with “Coverage 82%” label if partial.
- Top 10 space consumers; “What changed since last scan” if comparable snapshots; recent actions; recovery status; primary **Analyze storage** button.
- Empty state: “No scans yet. Start with a folder you know.”

### S-02 — Analyze / scan setup

- OS-native volume/folder picker. Quick/Deep/Custom segmented modes, estimated scan effort with caveats.
- Toggle for removable drives and mount crossing (default off); exclusions; scan rules and permissions explanation.
- **Start scan** disabled if no valid scope; do not permit protected write scope to become a cleanup scope.
- Inline messages for low power, disconnected drive, insufficient permissions.

### S-03 — Active scan details

- Current stage, elapsed time, files/folders indexed, bytes analyzed, hashes computed, skipped/failed counts, current folder (abbreviated and privacy-safe by default).
- Progress bar only when denominator known; otherwise indeterminate with meaningful stage counts.
- **Pause**, **Resume**, **Cancel**, **Run in background**, **View scan errors**; no fictional percentages or savings.
- Closing the window: explicit choice to continue background work (only if opted in) or stop safely.

### S-04 — Scan results / visual explorer

- Breadcrumb and tree view, storage bars, sortable columns (Name, Logical Size, Allocated Size, Modified, Kind, Risk, Evidence).
- Filters: file/folder type, size, age-as-modified, duplicates, likely regenerateable, protected, needs review.
- Right detail panel showing path, category, identity, why it is large, exclusions and warnings.
- Reveal in file manager; never execute scanned executables.

### S-05 — Recommendations hub

- Group by **Low risk review**, **Developer builds**, **Duplicate content**, **Old/large files**, **Software review**.
- Card: title, exact path, logical bytes, estimated reclaimable, evidence, risk label, “Why this is here”, “What happens if removed”, rebuild steps, recovery mode.
- Actions: **Keep**, **Remind me later**, **Review cleanup**; never one-click delete from the first result without review.
- Clear selection overlap/ancestor warnings.

### S-06 — Duplicates center

- Modes: **Files / Folders / Similar names (not verified)**.
- Group card shows verified count, same-content evidence, differing locations and dates.
- Compare split view; choose copy to keep (mandatory); preserve one verified copy; mark source-controlled/backup copies.
- **Review selected copies** leads to cleanup plan, never automatic duplicate deletion.

### S-07 — Developer cleanup

- Project detector list: Python, Node, Rust, Flutter, Android, Java, CMake and other known ecosystems.
- Project card: root, language, total files, build footprint, cache footprint, dependencies, rebuild risk, VCS state if available.
- Breakdown with exact path and rebuild explanation. **Open project**, **View files**, **Review regenerable files**.
- `node_modules`/`.venv` labeled **Reinstall required**; no automatic deletion.
- Git-aware safety: prevent deleting .git, detect dirty/untracked files inside candidate paths and downgrade or block as needed.

### S-08 — Installed applications

- Inventory list: icon/name, publisher, installed version, source, estimated installed size (only if trustworthy), verified last-opened signal or **Unavailable**, duplicate-version review flag.
- “You may have two versions” only when product identity supports comparison. Side-by-side path/architecture/product-code evidence.
- **Open official uninstall options**, not a generic cleanup button; explicit system confirmation.
- OS and package-manager adapters can report “unsupported” honestly.

### S-09 — Review cleanup plan (most critical screen)

- Sticky header: **Review before anything changes**.
- Every selected item with location, intended operation, risk, size, recovery route, protection status and overlap check.
- Display selected logical, realistically recoverable estimate, vault impact, before/after free-space uncertainty.
- Explain “Trash/Recycle Bin does not necessarily reclaim space until emptied.”
- **Back**, **Cancel**, **Confirm and move to Trash** (specific label). Separate dedicated permanent delete modal where allowed, including exact path review; never default highlighted.
- Keyboard focus trap and screen-reader live warnings.

### S-10 — Action progress and results

- Each item: Prepared → Moving → Verified → Done/Skipped/Error. No uninterruptible spinner. Cancel only when safe.
- Final summary: successful count, skipped/changed/blocked count, logical bytes affected, actual measured free-space delta, recovery pathway.
- **Open Recovery**, **Review failures**, **Done**.

### S-11 — Recovery center

- Filter by operation date, source volume, recoverability, Trash/Vault, item type and expiration policy.
- **Restore** button only where HeadCleaner can implement and verify restoration; otherwise **Open Trash**.
- Conflict resolution: **Choose another location** / **Cancel**, never overwrite by default.
- Lost/unmounted volume, corrupt manifest and permanent deletion shown as explicit non-recoverable states.

### S-12 — History

- Chronological scans, recommendations accepted/dismissed, cleanup runs and restores.
- Audit trail with redacted paths where user opts for privacy; details can show real path locally.
- One-click **Repeat scan** (new scan, not a repeat deletion), **View previous results**, **Export diagnostics**.

### S-13 — Settings

- General: theme, language, launch at startup (default off), update checking consent.
- Scanning: exclusions, mode defaults, I/O concurrency slider, battery rules, never cross mounts default.
- Safety: preferred Trash vs Vault, permanent deletion locked behind advanced enablement, vault retention and capacity indicators, backup reminder.
- Privacy: offline processing; no telemetry by default; redacted diagnostics export.
- Notifications/scheduling: off by default, no automated deletion even when schedule active.
- Accessibility: reduced motion, font scaling, keyboard shortcuts.
- About: build/version, platform details, licenses, release notes, issue reporting.

### S-14 — Help / Explain a recommendation

- Mini glossary: cache vs project source, duplicate vs similar, Trash vs Vault, modified vs used, logical vs allocated bytes.
- Troubleshooting: permission denied, mounted drive gone, startup restore, app uninstall unsupported.
- Prominent “HeadCleaner does not replace your backups.”

### Global behaviors

- Back/forward keyboard shortcuts where expected; Esc closes modal; Enter only confirms non-destructive operations unless focused on explicitly dangerous action.
- Commands and hotkeys documented; search debounced, cancelable and keyboard navigable.
- Loading, offline, empty, error, success, partial, blocked and permission-denied states for *every* data view.
- Toasts never sole place for critical warning; system notifications need opt-in and click opens relevant page.
- App remembers last safe route and size; preserve ongoing work across page changes.
- Right-to-left support architecture; ship English first, add Urdu translations after review without compromising native file paths.

## 13. Visual design system (implementation-ready)

**Direction:** premium, calm, precise desktop utility; readable, subdued color; 8px spacing grid; no neon fake optimization aesthetics. Avoid generic AI dashboard gradients, confetti on deletion or unsupported “100% safe” badges.

### Brand details

- Wordmark: **HeadCleaner**. Descriptor: “Storage intelligence, without the guesswork.”
- Logo: abstract stack of disks/folder layers with a precise clearing stroke; monochrome first, scalable SVG and native app icons.
- Typography: system-first humanist sans; e.g. Inter if appropriately licensed; Windows Segoe UI, macOS SF Pro via system fonts, Linux Noto Sans fallback. Monospace for paths.
- Icons: Lucide, consistent 18–20px, 1.75–2px stroke.
- Radii: 8px for inputs, 12px cards, 14px dialogs. Shadows sparing; 1px separators.
- Grid: 8, 12, 16, 24, 32px rhythm; touch targets >= 40px; focus rings >= 2px visible.

### CSS design tokens

```css
:root {
  color-scheme: light;
  --bg: oklch(0.982 0.003 255);
  --surface: oklch(1 0 0);
  --surface-raised: oklch(0.965 0.006 255);
  --text: oklch(0.22 0.025 260);
  --text-muted: oklch(0.47 0.02 260);
  --border: oklch(0.89 0.01 255);
  --accent: oklch(0.55 0.16 245);
  --accent-contrast: oklch(1 0 0);
  --success: oklch(0.49 0.13 153);
  --warning: oklch(0.57 0.12 75);
  --danger: oklch(0.55 0.19 27);
  --focus: oklch(0.60 0.17 250);
}
[data-theme="dark"] {
  color-scheme: dark;
  --bg: oklch(0.15 0.015 260);
  --surface: oklch(0.19 0.015 260);
  --surface-raised: oklch(0.24 0.016 260);
  --text: oklch(0.94 0.008 255);
  --text-muted: oklch(0.73 0.013 255);
  --border: oklch(0.32 0.013 260);
  --accent: oklch(0.74 0.13 245);
  --accent-contrast: oklch(0.13 0.015 260);
  --success: oklch(0.73 0.13 153);
  --warning: oklch(0.80 0.12 80);
  --danger: oklch(0.73 0.15 27);
  --focus: oklch(0.78 0.13 250);
}
```

**Color accessibility:** these are design *starting values*, not a claim of audited contrast. Automated and manual contrast checks must verify WCAG 2.2 AA for normal/large text, focus states, icon meaning, disabled and overlay states; adjust values when necessary. Never convey risk with color alone.

### Motion

- 120–180ms hover/focus transitions; 180–240ms panel transitions; low-motion scan progress; skeletons short-lived and meaningful.
- Respect `prefers-reduced-motion`; minimize blur/translucency on low-end hardware and in accessibility modes.
- No blocking cinematic loading screens, animated fake stats or dramatic success effects after deletion.

## 14. Error handling and edge-case catalog

Cases must have a designated error code, UX copy, audit policy and automated test:

- Missing or changed directory; deleted file during scan; replaced file between review and execute.
- Permission denied/read-only/volume locked; file in use; antivirus locks; cloud placeholder/offline-only file.
- Symlink/reparse/junction cycle; hardlink; cross-filesystem path; UNC share; inaccessible NAS; external drive removed.
- Disk full while journal/vault write; same-volume vault capacity; invalid quota; out-of-memory prevention.
- Two HeadCleaner instances; two cleanup plans selecting same item; cancellation at any state; process crash/power failure.
- Duplicate groups containing one item after an earlier action; no canonical copy remains; overlapping ancestor/child suggestions.
- Corrupted data/index; hash mismatch; Unicode/case collisions; non-UTF8 paths; oversized paths; null bytes rejected.
- Snapshot/APFS clone/COW and compressed-file reclaim mismatch; Windows dedup/reparse and Linux sparse files.
- No reliable last-run data; software app removed outside HeadCleaner; package-manager unavailable.
- Daylight-saving/clock jumps; locale/units; huge item counts; file count >32-bit; mass millions of tiny files.
- Privilege prompt rejected; updater unavailable/signature bad; permissions revoked during scan.
- Restore original path now occupied; restored parent missing; vault item corrupt; backup volume disconnected.
- User closes while scanning; user closes while moving files; sleep/resume; app crashes midway.

Error UX convention: **What happened** → **What was/wasn't changed** → **What to do now** → **Technical details** collapsible. No raw stack traces in normal UI.

## 15. Testing and acceptance matrix

### Unit tests

- Rule matching and negative guards; risk resolution, protected path denylist; size/savings accounting; overlap reduction.
- Same-name/different-content and different-name/same-content files; empty and nested duplicate directories.
- Hash streaming, cancellation, unstable file re-stat, hardlink counting, sparse/compressed reporting.
- Candidate revalidation and no-follow behavior; state machine illegal transitions rejected.
- Schema migrations, settings/exclusions validation, diagnostics redaction and app inventory parsing.

### Property-based/fuzz tests

- Adversarial Unicode/path strings; tree traversal invariants; serialization; permissions; parser inputs from software metadata.
- Every operation plan must preserve at least one exact verified duplicate copy.
- No protected R0 candidate can be emitted as executable cleanup even if UI payload forged.
- Recovery journal reconciliation must never silently overwrite a path and must be idempotent.

### Integration tests

- Workspaces: clean/dirty Git repos, Python, Node, Flutter, Rust, CMake, mono-repo, nested project, multi-version app fixture.
- File systems: NTFS, ext4, APFS; representative removable/readonly filesystems, virtual machines when necessary.
- Recycle/Trash/Vault: perform, verify moved, restart app, restore, conflict resolution, verify full bytes and metadata.
- OS permissions; symlink/junction swaps; file mutation race; power interruption simulation.
- No-network run; offline installation; browser-view crash/UI reload mid-scan; updates and rollback tests.

### UI and accessibility

- Test all S-00...S-14 views and states, back/forward, focus, keyboard-only workflow, keyboard traps, tooltip disclosure.
- Test bright/dark/high contrast and reduced-motion themes; native monitor scaling at 100/125/150/200%.
- Test 800px, 1024px, 1280px, ultra-wide; no horizontal clipping on destructive confirmation.
- Automated axe-style checks plus manual screen-reader pass on Windows/macOS/Linux tools where applicable.
- UI acceptance snapshots and flows run in CI; no fake/canned numbers in production components.

### Release-blocking safety tests

1. Files inside protected OS paths can never be selected for generic cleanup.
2. A source file in a project is never suggested just because folder name contains `build`.
3. A dirty or partially unreadable project does not get an “everything safe to remove” recommendation.
4. At least one verified duplicate survives every valid duplicate plan.
5. Changing a target after preview causes action to abort for that target.
6. Crash at every transaction boundary leaves item either in source/vault/Trash with honest journal status; no unreconciled “success.”
7. Restore never overwrites an existing file and verifies content on success.
8. Quarantine/Trash counts do not inflate actual reclaimed disk space.
9. No automatic 30-day uninstall; no bulk permanent delete from default flows.
10. Invalid/forged IPC operation IDs cannot cause arbitrary filesystem mutation.
11. Unprivileged scans work, and permission failures are reported rather than auto-elevation.
12. Signed updater rejects invalid artifact signatures and does not disable TLS verification.

### Performance benchmarks

Document CPU/RAM/IO by hardware, file count, filesystem and scan mode. Define budgets through measured baseline; fail CI for significant relative regressions in controlled benchmarking environment. Build stress fixtures with ≥1M files in CI or dedicated benchmark jobs. Never benchmark by scanning unconsenting users' real files.

## 16. Repository and module layout

```text
headcleaner/
├── README.md
├── LICENSE
├── CONTRIBUTING.md
├── SECURITY.md
├── CHANGELOG.md
├── package.json
├── pnpm-lock.yaml
├── tsconfig.json
├── vite.config.ts
├── tailwind.config.ts
├── eslint.config.js
├── .github/
│   ├── workflows/{quality.yml,windows.yml,linux.yml,macos.yml,release.yml}
│   └── ISSUE_TEMPLATE/
├── docs/
│   ├── PRODUCT_SPEC.md
│   ├── SAFETY_POLICY.md
│   ├── THREAT_MODEL.md
│   ├── DATA_MODEL.md
│   ├── PLATFORM_MATRIX.md
│   ├── DECISIONS.md
│   ├── TEST_PLAN.md
│   ├── RELEASE_CHECKLIST.md
│   └── HeadCleaner.drawio
├── src/
│   ├── app/{App.tsx,router.tsx,providers.tsx}
│   ├── pages/{Onboarding,Overview,Analyze,ScanProgress,Explorer,
│   │           Recommendations,Duplicates,Developer,Applications,
│   │           ReviewPlan,ActionProgress,Recovery,History,Settings,Help}/
│   ├── components/{layout,charts,forms,dialogs,tables,accessibility}/
│   ├── features/{scans,suggestions,cleanup,inventory,recovery,settings}/
│   ├── hooks/
│   ├── lib/{ipc,format,validation,theme}/
│   ├── stores/
│   ├── styles/{tokens.css,global.css}
│   ├── i18n/
│   └── tests/
├── src-tauri/
│   ├── Cargo.toml
│   ├── Cargo.lock
│   ├── tauri.conf.json
│   ├── capabilities/
│   ├── icons/
│   └── src/{main.rs,lib.rs,commands,services,platform}/
├── crates/
│   ├── headcleaner-core/src/{scan,classification,duplicates,planning,
│   │                           cleanup,recovery,inventory,errors}/
│   ├── headcleaner-platform/src/{common,windows,linux,macos}/
│   ├── headcleaner-db/src/{migrations,repositories}/
│   ├── headcleaner-policy/src/{risk,rules,protected_paths}/
│   └── headcleaner-test-fixtures/src/
├── tests/
│   ├── e2e/
│   ├── integration/
│   ├── fixtures/
│   └── platform/
├── scripts/{dev,ci,release,benchmark}/
└── assets/{brand,illustrations,screenshots}/
```

**Module boundaries:** UI cannot import core engine internals; native adapters implement traits such as `VolumeProvider`, `FileIdentity`, `RecycleProvider`, `SoftwareInventoryProvider`, `UninstallProvider` (disabled until v1.1), and `PathAccessPolicy`. Test adapters simulate errors. Core domain has no dependency on Tauri, and can be tested in isolation. Avoid catch-all 10,000-line files; add architecture decision records (ADRs) for nontrivial changes.

## 17. Development phases with exit gates

### Phase 0 — Discovery, prototyping and safety charter

- Preserve original diagram. Extract annotated requirements and safety corrections.
- Audit v0.1 Python prototype for reusable test fixtures, UI copy and behaviors; do **not** translate it blindly.
- Produce product spec, state diagrams, decision log, threat model, danger-zone policy, UX journeys, accepted OS scope and risks.
- Define representative datasets and exact release acceptance tests before building destructive paths.
- **Exit:** signed-off P0 features, UI flows, risk model, immutable no-auto-delete rule, threat model and test plans.

### Phase 1 — Foundation and design system

- Scaffold Tauri 2 + React/TypeScript + Rust workspace, lint/format/typecheck, unit test CI, native build smoke tests.
- Implement theme tokens, typography, shell, routing, UI state framework, skeletons/errors, settings persistence and startup health checks.
- Implement command/event typing and IPC policy. No filesystem modification functions.
- **Exit:** builds on three target OSes in CI; accessible keyboard shell; theme/light/dark verified; signed distribution proof-of-concept optional.

### Phase 2 — Scanning and overview (read-only)

- Implement volume listing, folder picker, recursive safe traversal, excludes/permissions, scan state machine, progress, cancellation, metadata DB and results paging.
- Implement dashboard, explorer, partial coverage, errors and scan history.
- **Exit:** read-only scan passes fixture tests, real Windows drive smoke tests, permission failures and resource budgets; no crashes on big trees.

### Phase 3 — Duplicate detection and developer rules

- Implement exact file duplicate algorithm, selected copy-to-keep validation, exact folder-tree comparison, project detectors and safe rule manifests.
- UI for recommendations, duplicates, developer project review and evidence panels.
- **Exit:** collision/race/backup/dirty git tests and no-loss invariants pass; no generic destructive recommendation for unknown folder names.

### Phase 4 — Cleanup planning and recovery system

- Implement plan preview, immutable candidates, overlap resolution, transaction journal, native Trash/Recycle Bin adapter, optional secure same-volume vault and conflict-safe restore.
- Implement review confirmation, action progress, recovery center and history.
- **Exit:** all 12 release-blocking safety tests pass, including simulated crash and restore, and actual disk-free accounting is honest.

### Phase 5 — Application inventory and OS adapters

- Read-only software/version inventory with provenance, package identity confidence and manager-specific adapters; initial OS deep-scan edge cases.
- Linux/macOS scan/Trash integrations and platform build/testing; never implement arbitrary shell uninstaller.
- **Exit:** native OS test matrix passes; unsupported features disabled/clearly explained; no fake last-used fields.

### Phase 6 — Premium UI, accessibility, privacy and optimization

- Complete all S-00...S-14, empty/error/partial states, keyboard, screen-reader, font scaling, reduced motion, clear microcopy.
- Optimize based on profiling and regulated scan concurrency; fix regressions before graphical polish.
- **Exit:** WCAG 2.2 AA audit pass for specified screens, measured performance budget, 100% critical user journeys tested.

### Phase 7 — Signed release, documentation and safe beta

- Code signing/notarization, update signing, SBOM/license and dependency audit, security review, release-channel gating.
- Recruit opt-in beta testers using disposable/backup datasets, telemetry off, opt-in user-submitted diagnostics.
- Build installer, repair/uninstall lifecycle tests, feature matrix and help documents.
- **Exit:** all release-blockers pass on actual supported Windows/Linux/macOS configurations; no known critical/high exploitable safety bugs; tag release and publish checksums/signatures.

### Phase 8 — Carefully scoped post-v1 features

- Optional scheduled scans/tray; app-use evidence only where trustworthy; improved rebuild-aware developer tooling.
- OS-registered uninstall integration with explicit consent; advanced permanent deletion behind audit and safety review.
- Exportable reports, translated UI and update settings. Each is separately gated.

**Sequencing rule:** Do not begin “permanent deletion”, sweeping app uninstall or aggressive background cleanup before Phase 4's crash/restore/identity safety gates pass. Shipping Windows first is better than pretending unsupported macOS/Linux operations work.

## 18. Workflow rules for AI-assisted implementation

- Work feature by feature, each from an issue and written acceptance tests.
- Before coding, read `docs/PRODUCT_SPEC.md`, `SAFETY_POLICY.md`, `THREAT_MODEL.md` and existing relevant module tests.
- Write a small implementation plan, enumerate files to change, define data/IPC contracts, then implement.
- No stubbed backend, fake UI metrics, unconnected buttons, `TODO` placeholders or silently ignored errors as “complete”.
- Every feature must include actual state transitions, loading/partial/error/empty paths, tests, docs and proof of execution.
- Do not use `rm -rf`, `del /q`, PowerShell `Remove-Item`, shell deletion wrappers or vague system commands for cleanup.
- All destructive operations must go through a centralized policy-validated action executor.
- Preserve user's project/source files even if acceptance tests do not cover them yet.
- Do not introduce telemetry, accounts, secrets in source, remote AI inference or background jobs without explicit product requirement.
- On a broken platform, document/test the limitation and gate it instead of inventing support.
- Commit logical feature slices; use small PRs; require peer review for safety policy and cleanup engine changes.
- After every phase produce: changelog; test output; screenshots where appropriate; benchmark results; security observations; known issues; acceptance checklist.

## 19. Definition of done

A feature is complete **only if**:

1. It meets the user-facing specification and exact wording/risk behavior.
2. It works end-to-end against a real backend/native adapter, not static demo data.
3. UI states and keyboard access work, including error/empty/partial cases.
4. Relevant Rust unit and integration tests, UI tests and platform tests pass.
5. Destructive actions are logged, revalidated, confirmed and reversible when advertised.
6. CPU, memory and storage impact meet measured, documented limits.
7. Privacy/security review has no unresolved release-blocking defects.
8. Technical docs, user help and release notes match behavior.
9. CI passes with clean formatting, type checks and dependency audits.
10. Product owner can manually reproduce the acceptance scenario on a supported OS.

## 20. Strict master prompt to give an AI coding agent

--- PROMPT START ---

You are the principal software architect, senior Rust systems engineer, desktop application specialist, UI/UX design lead, accessibility engineer, QA lead and security reviewer responsible for **HeadCleaner by Aur Labs**. Your job is to deliver a production-capable, offline-first, cross-platform storage analysis and careful cleanup application—not a demo, mockup, or incomplete scaffold.

### Mandatory source of truth

1. Read the entire **HeadCleaner — Complete Product, Architecture & Implementation Master Plan** provided with this prompt.
2. Treat its sections 0–19 as binding product requirements and its Section 15 as release-blocking safety acceptance tests.
3. Preserve the original `HeadCleaner.drawio` diagram in `/docs`; compare implemented functionality with diagram intent, and implement the *safe engineering interpretation* of each idea.
4. The prior Python v0.1 prototype is for reference only. Do not claim it fulfills native packaging or production safety. Extract useful fixtures and behavior, but make the Rust/Tauri implementation independently sound.
5. When a requirement appears dangerous or technically impossible, choose the safest correct implementation, document the tradeoff and show it in UI. Do not silently discard the requirement and do not lie about completion.

### Architecture requirements

- Tauri 2 desktop shell; React + TypeScript frontend; clean OKLCH light/dark design; stable Rust engine; SQLite database; platform adapter interfaces; typed narrow IPC; modular repository described above.
- Windows-first release, then Linux/macOS with gated native OS tests. Never claim a platform capability you cannot verify.
- Default local-only operation; no cloud account or telemetry; optional signed updates with explicit disclosure.
- Focus on memory safety, stable operation with millions of entries, responsive cancellation, transparent progress and clear user education.
- Never implement generic arbitrary shell execution, blindly recursive deletion, registry cleaner, or elevated background daemon.

### Crucial safety invariants

- No user document, source code, backup, repository metadata, installed app, OS directory, system cache or user-generated asset may be automatically deleted based on file age/name.
- Any proposed action must have auditable evidence, risk, actual possible savings, full path and clear recovery semantics.
- Verify duplicate content, not just name/size. Keep at least one verified copy; revalidate identities and bytes just before removal.
- Never follow symlinks/junctions/other mounts while deleting; defend against swap attacks and stale scan results.
- Never claim quarantine/Recycle Bin movement has freed disk capacity if it has not. Show physical free-space delta separately from selected logical bytes.
- Any action that is not genuinely restorable cannot show a guaranteed **Restore** button.
- Reject unexpected/forged IPC payloads, write outside authorized scopes, invalid operation transitions, unexpected elevation and signed-update tampering.
- The 30-day inactivity concept must appear solely as an optional review signal when evidence exists; never auto uninstall.

### UX requirements

Implement every S-00 to S-14 view listed in the plan with real state and paths. Include all navigation, back buttons, progress, pause/resume/cancel, partial scans, data tables, sorting/filtering/search, file reveal, overlays, confirm screens, settings, recovery conflicts, error states, accessible dialogs, keyboard shortcuts, reduced motion and dark/light themes. Use the listed OKLCH design tokens initially and validate contrast. No nonfunctional buttons, hardcoded artificial savings or gratuitous animations.

### Implementation protocol

Phase 0: write and validate docs/PRODUCT_SPEC.md, SAFETY_POLICY.md, THREAT_MODEL.md, DECISIONS.md and TEST_PLAN.md. Identify missing source assets or external signing credentials that the owner must provide, but proceed with code and test fixtures that do not depend on them.

Phase 1: repository scaffold, CI, app shell, theme, typed IPC, startup health and minimal platform builds.

Phase 2: read-only scanner, volume selection, SQLite scan index, progress state machine, explorer and dashboard.

Phase 3: exact duplicates, project-aware developer caches, explainable recommendation engine and comparison UI.

Phase 4: plan preview, journaled cleanup, native Trash/Recycle Bin, optional vault, true space metrics, history and restore.

Phase 5: installed apps read-only inventory and gated Linux/macOS platform adapters.

Phase 6: accessibility/performance/visual refinement, all error states, security hardening.

Phase 7: signed distributable release, native installer and update tests, documentation and beta release gates.

Do not jump ahead or combine unsafe stages. If asked to ship early, ship only fully tested and clearly marked limited functions; disable incomplete dangerous actions.

For each phase:

1. State goals, boundaries, touched files and concrete acceptance tests.
2. Implement actual working files with idiomatic types and small modules; don't leave placeholders in core paths.
3. Write unit, integration, UI and OS tests and run them; show honest command outputs and pass/fail counts.
4. Test critical error, race, cancellation and restore paths; not just happy paths.
5. Review dependencies/license/security, and run formatting/lint/type checks.
6. Report **Implemented**, **Verified**, **Blocked/unsupported**, **Known risks**, **Next gated milestone**.
7. Never assert a test passed unless you ran it and observed success. Do not mark unavailable OS testing as passed.

### Deliverables

- Full source repository with `src`, `src-tauri`, Rust crates, migration files, fixture suite, CI, screenshots, docs, license and release scripts.
- Native signed installers only where signing credentials are legitimately available; otherwise unsigned *development* builds clearly marked as not production releases.
- Readme including platform prerequisites, dev commands, test commands, build commands, privacy model, scanner limitations and recovery instructions.
- At minimum: functional end-to-end scan, trustworthy duplicate detection, project-cache suggestions, scan cancellation, safe cleanup plan, native recoverable removal, recovery status, logs and native OS packaging on validated systems.
- Every critical screen described in the plan; no fake cleanup progress, no silent data loss and no arbitrary writes.
- Per-platform test evidence; documented unsupported areas; release safety checklist and action audit.

### Operating discipline

- Prioritize correctness, data preservation and clarity above design spectacle and speed.
- Prefer a narrow verified feature over a broad unreliable feature.
- If you need a secret, developer account, Apple signing certificate or Windows signing credential, explain what is needed and how to provide it securely **outside source code and chat**. Do not fabricate it.
- Ask for external access only when truly blocking; continue with local implementation, mocks clearly limited to tests and architecture where possible.
- Stop any destructive implementation that cannot meet validation or recovery contracts; identify blocker and safe fallback.
- Keep developer-only test datasets separate from user files and never run a destructive test against a personal drive.

**Initial action:** Inspect existing repository and diagram, generate a requirements traceability matrix with IDs F-001...F-025, and begin Phase 0 and Phase 1. Do not report the project done until release acceptance gates are objectively passed.

--- PROMPT END ---

## 21. Requirements traceability and hand-off checklist

Track every requirement against an implementation file, tests, supported platform and release gate. Recommended sheet columns: `ID`, `Requirement`, `Risk`, `Owner`, `Platform`, `Design`, `Backend module`, `UI route`, `Unit test`, `Integration test`, `Real OS test`, `Status`, `Evidence`, `Blocker`. Reject PRs that turn a formerly-tested requirement into an undocumented gap.

### Product-owner decisions before production release

- License: MIT / Apache-2.0 dual license, or other approved license after dependency review.
- Product legal name, logo asset and release website. “HeadCleaner” is the working name until trademark checks.
- Which OS versions/devices will be officially supported and tested; Windows-first recommendation.
- Whether a HeadCleaner Vault is needed in addition to native Recycle Bin/Trash, knowing its space/recovery tradeoff.
- Whether permanent deletion will be enabled in v1.0; recommendation: no.
- Signing and release identities (Windows code signing, Apple Developer ID, macOS notarization, Linux release keys).
- Source hosting, issue tracker, privacy/support contact, security disclosure process and changelog release policy.

### Evidence sources / authoritative references

- Tauri architecture: https://v2.tauri.app/concept/architecture/
- Tauri capabilities and IPC security: https://tauri.app/security/capabilities/
- Tauri signed updater: https://v2.tauri.app/plugin/updater/
- Windows uninstall registry: https://learn.microsoft.com/en-us/windows/win32/msi/uninstall-registry-key
- Windows Recycle Bin IFileOperation flags: https://learn.microsoft.com/en-us/windows/win32/api/shobjidl_core/nf-shobjidl_core-ifileoperation-setoperationflags
- Freedesktop Trash Specification: https://specifications.freedesktop.org/trash/latest/
- Apple code signing/notarization: https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution
- SQLite WAL: https://www.sqlite.org/wal.html
- Linux atime semantics: https://man7.org/linux/man-pages/man2/mount.2.html
- Rust BLAKE3 implementation: https://docs.rs/blake3/latest/blake3/

**Master-plan status:** Specification complete. Implementation status is **not implied**. Any previous Python v0.1 prototype remains experimental and is not equivalent to the proposed production application.
