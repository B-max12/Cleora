# HeadCleaner — Architecture Decision Records (ADR)

---

### ADR-001: Technology Stack Selection (Tauri 2 + Rust + React + SQLite)
- **Status:** Accepted
- **Context:** Need a high-performance, cross-platform desktop application that provides native filesystem performance, rock-solid memory safety, offline persistence, and a modern, accessible UI.
- **Decision:**
  - Shell: Tauri 2.0 (native windowing, lightweight binary footprint, secure IPC).
  - Core: Stable Rust (safe concurrency, type safety, low-level OS APIs).
  - UI: React 19 + TypeScript + Vite + Tailwind CSS.
  - Database: Bundled SQLite via `rusqlite` (zero server setup, ACID transactions, WAL mode).
- **Consequences:** Eliminates Electron memory bloat, avoids NodeJS runtime overhead in backend, enforces clear boundary between UI presentation and core engine.

---

### ADR-002: Rejection of Wholesale Assembly Construction
- **Status:** Accepted
- **Context:** The original conceptual prompt mentioned assembly language for raw speed.
- **Decision:** Do not write the entire application or core engine in x86/ARM assembly. Stable Rust delivers equivalent C/C++ bare-metal performance while providing compile-time memory safety, thread safety, and cross-platform abstractions. Constrained assembly or SIMD intrinsics may only be considered for measured hot loops (e.g. specialized SIMD hashing), with safe Rust fallbacks maintained.
- **Consequences:** Maintainable codebase, cross-platform compatibility across Windows, Linux, and macOS (x64 and ARM64).

---

### ADR-003: Duplicate Detection Verification Hierarchy
- **Status:** Accepted
- **Context:** Comparing files by name or size produces false positives. Hashing every file entirely creates severe I/O bottlenecks.
- **Decision:** Implement a progressive 4-tier verification pipeline:
  1. File size grouping (eliminate singletons without disk I/O).
  2. Sampled fingerprinting (first + last block) to rank and filter candidates.
  3. Streaming BLAKE3 cryptographic hash for confirmed candidates.
  4. Final byte-for-byte identity re-verification immediately prior to cleanup execution.
  - Invariant: Every duplicate group must retain at least one authoritative copy.
- **Consequences:** Fast scanning with zero data corruption risk.

---

### ADR-004: Transactional Recovery Journal Architecture
- **Status:** Accepted
- **Context:** Application crash or sudden power loss during file operations can corrupt states or orphan files.
- **Decision:** Implement a two-phase transaction journal in SQLite:
  - Phase 1: Write `PREPARED` operation manifest with original file paths, hashes, identities, and target destinations.
  - Phase 2: Execute atomic moves to OS Trash or same-volume recovery vault.
  - Phase 3: Transition to `COMPLETED` and verify target presence.
  - On startup, reconcile any uncommitted operations before allowing new tasks.
- **Consequences:** Guarantees crash consistency and safe, non-destructive file recovery.

---

### ADR-005: Strict Offline-First & Privacy Policy
- **Status:** Accepted
- **Context:** Storage analysis tools access private user directory paths, documents, and codebases.
- **Decision:** HeadCleaner operates strictly local-only:
  - No user accounts, logins, cloud sync, or background telemetry.
  - Outbound network requests disabled by default.
  - Optional update checks require explicit user consent and signature verification.
- **Consequences:** Maximizes user trust, eliminates privacy compliance liabilities, works flawlessly in air-gapped environments.

---

### ADR-006: Design System & Theming Architecture
- **Status:** Accepted
- **Context:** The utility must feel like a precision tool, avoiding garish "optimizer" tropes.
- **Decision:**
  - Colors defined using modern OKLCH tokens supporting seamless light and dark modes.
  - Spacing based on an 8px rhythm (8, 12, 16, 24, 32px).
  - Radix UI accessible headless primitives for dialogs, tooltips, and popovers.
  - Lucide React icons with consistent 20px size and 2px stroke.
- **Consequences:** Professional desktop aesthetic with WCAG 2.2 AA accessibility compliance.

---

### ADR-007: Software Uninstallation Safety Architecture
- **Status:** Accepted
- **Context:** Naively deleting application directories (`Program Files`, `/Applications`) leaves broken registry entries, orphaned services, and corrupt dependencies.
- **Decision:** HeadCleaner never deletes software directories directly. Instead, it inventories applications read-only and delegates uninstallation directly to the registered OS or package manager uninstaller (e.g. Windows Uninstall registry command, apt/dpkg/Flatpak/brew).
- **Consequences:** Prevents system corruption and preserves operating system package integrity.

---

### ADR-008: Inactivity Signal Semantics (No 30-Day Auto Removal)
- **Status:** Accepted
- **Context:** The diagram suggested reviewing software not used in 30 days.
- **Decision:**
  - App access time (`atime`) is unreliable on modern filesystems (often disabled via `noatime`).
  - Inactivity is strictly presented as an informational review signal only when supported by verifiable OS launch telemetry (e.g. Windows UserAssist or macOS launch receipts).
  - Inactivity never triggers automatic deletion or bulk uninstallation.
- **Consequences:** Protects infrequent but vital tools and seasonal software from accidental destruction.

