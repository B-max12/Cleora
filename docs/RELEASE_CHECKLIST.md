# HeadCleaner — Production Release Checklist

**Version:** 1.0  
**Enforcement:** All items must be checked before tagging any production release.

---

## 1. Safety Acceptance Gates (100% Mandatory)
- [ ] **SB-01:** Files inside protected OS paths (`R0`) cannot be selected or deleted.
- [ ] **SB-02:** Project source files are never classified as disposable build artifacts.
- [ ] **SB-03:** Dirty VCS workspaces receive appropriate risk downgrades and warnings.
- [ ] **SB-04:** Every duplicate group retains at least one proven authoritative copy.
- [ ] **SB-05:** Pre-action TOCTOU revalidation aborts execution if file changed.
- [ ] **SB-06:** Crash injection leaves clean journal status on reboot without silent data loss.
- [ ] **SB-07:** File restoration never overwrites existing target files silently.
- [ ] **SB-08:** Trash and Vault space metrics accurately separate logical vs physical freed space.
- [ ] **SB-09:** Inactivity never triggers automatic uninstallation or bulk deletion.
- [ ] **SB-10:** Forged IPC payloads are rejected and cannot mutate filesystem paths.
- [ ] **SB-11:** Unprivileged scans complete with honest skip accounting without sudo escalation.
- [ ] **SB-12:** Cryptographic updater rejects unsigned or tampered binaries.

---

## 2. Code Quality & Security Audit
- [ ] All Rust crates compile cleanly under `cargo clippy -- -D warnings`.
- [ ] TypeScript compiles cleanly with zero type errors (`pnpm tsc --noEmit`).
- [ ] Linter checks pass cleanly (`pnpm eslint`).
- [ ] Zero unhandled errors or unwrap calls in core execution pathways.
- [ ] Dependency licenses audited (MIT / Apache-2.0 / BSD / compatible).
- [ ] `cargo audit` reports zero active vulnerabilities.
- [ ] Content Security Policy (CSP) restricts remote script execution and network requests.

---

## 3. UI, Accessibility & User Experience
- [ ] All 15 screens (S-00 through S-14) render in both Light and Dark OKLCH themes.
- [ ] Every data view displays valid Empty, Loading, Partial, Error, and Success states.
- [ ] Full keyboard navigation verified (Tab, Shift+Tab, Enter, Space, Escape, Arrows).
- [ ] WCAG 2.2 AA contrast compliance verified for all tokens.
- [ ] Screen reader announcements verified for progress stages and confirmation dialogues.
- [ ] Responsive layout verified at 800×600, 1024×720, and 1920×1080 without UI clipping.

---

## 4. Platform Verification
- [ ] Linux (Ubuntu / Debian / Fedora) build, scan, trash, and restore verified.
- [ ] Windows (10 / 11) build, scan, Recycle Bin, and registry inventory verified.
- [ ] macOS (Apple Silicon / Intel) build, scan, and trash verified.

