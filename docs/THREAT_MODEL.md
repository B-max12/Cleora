# HeadCleaner — Threat Model & Security Architecture

**Version:** 1.0  
**Methodology:** STRIDE-based Analysis & Defense-in-Depth  
**Scope:** Desktop Application (Tauri 2 Shell, Rust Core Engine, React Frontend, SQLite Storage)  

---

## 1. Protected Assets

1. **User Documents & Source Code:** Personal files, repositories, media, and irreplaceable working assets.
2. **System Integrity & Stability:** Operating system files, registered software configurations, boot files.
3. **User Secrets & Credentials:** Private keys (`~/.ssh`), credentials (`~/.aws`), tokens, cookies, browser databases.
4. **Recovery Journal & Vault:** Transaction records and preserved files needed for safe restoration.
5. **Application Binary & Update Pipeline:** Integrity of HeadCleaner executable, updater public key, and signed releases.
6. **User Privacy:** Scanned file paths, application inventories, and system metrics (strictly local, zero telemetry).

---

## 2. Threat Actors & Attack Vectors

| Threat Actor | Motivations | Potential Vectors |
|---|---|---|
| **Malicious Local Process / File** | Privilege escalation, data destruction | Symlink / junction swapping (TOCTOU), crafting malformed directory trees, path traversal. |
| **Tampered Webview Content** | Arbitrary code execution | XSS, injection through crafted file paths displayed in UI, prototype pollution. |
| **Network Attacker** | Compromised updates, MITM | Forged update payloads, invalid TLS certificates. |
| **Hostile Third-Party Data** | Denial of service, memory exhaustion | Pathological directory depths, cyclic hardlinks, mass file enumeration attack. |

---

## 3. STRIDE Analysis & Security Controls

### 3.1 Spoofing
- **Threat:** Malicious payload spoofing IPC commands to trigger deletion of unintended paths.
- **Controls:**
  - Strict typed IPC boundary. No IPC command accepts an arbitrary arbitrary path to delete.
  - Commands use opaque session tokens and immutable `candidate_id` references validated against the current database session.
  - Rust core strictly authenticates candidate origin and user privilege.

### 3.2 Tampering
- **Threat:** An attacker swaps a target file with a symlink to `/etc/passwd` or `C:\Windows\System32` between review and delete (TOCTOU).
- **Controls:**
  - Platform-native handle-based file validation prior to mutation.
  - `O_NOFOLLOW` (Linux) / `FILE_FLAG_OPEN_REPARSE_POINT` (Windows) semantics.
  - Re-stat verification immediately before executing unlinking or moving.
  - Abort if inode/file-id or device changes.

### 3.3 Repudiation
- **Threat:** Inability to audit what was deleted or restored after a system issue.
- **Controls:**
  - Append-only transactional SQLite journal (`audit_events` and `cleanup_items`).
  - Cryptographic digests (BLAKE3) of removed files stored in audit logs.
  - Redacted local diagnostic export for user self-service without privacy leakage.

### 3.4 Information Disclosure
- **Threat:** Leakage of sensitive user file names or directory structures across networks.
- **Controls:**
  - Strict offline-first operation. Zero telemetry, zero analytics tracking.
  - Content Security Policy (CSP) blocking external outbound network requests from WebView.
  - Redaction of user profile names and secrets in diagnostic export bundles.

### 3.5 Denial of Service
- **Threat:** Deep directory bomb or cyclic symlink tree exhausting memory or file descriptors.
- **Controls:**
  - Bounded directory handle pools and strict recursion limits.
  - Paged SQLite queries for large file trees (>1,000,000 items).
  - Explicit rate limiting and backpressure between worker threads and UI event streams.
  - 300MB memory ceiling enforced through streaming traversal.

### 3.6 Elevation of Privilege
- **Threat:** HeadCleaner running as root/admin or elevating child processes to delete protected files.
- **Controls:**
  - HeadCleaner runs strictly under standard user privileges.
  - Never prompts for or stores `sudo` / admin credentials.
  - Uninstallation tasks delegate to official OS-managed UI dialogs, never executing blind elevated shell commands (`rm -rf` or PowerShell `Remove-Item`).

---

## 4. Webview & IPC Sandboxing Architecture

```
┌────────────────────────────────────────────────────────┐
│                   WebView (Frontend)                   │
│  - React / TypeScript UI                               │
│  - Strict Content Security Policy (CSP)                │
│  - No node integration, no arbitrary shell execution  │
│  - Escaped HTML / React DOM text rendering only        │
└───────────────────────────┬────────────────────────────┘
                            │ Narrow Typed IPC
                            │ (JSON-RPC over Tauri bridge)
┌───────────────────────────▼────────────────────────────┐
│                    Tauri Core Shell                    │
│  - Scoped capability manifests                         │
│  - Command parameter schema validation                 │
└───────────────────────────┬────────────────────────────┘
                            │ Strongly Typed Calls
┌───────────────────────────▼────────────────────────────┐
│                   Rust Engine Core                     │
│  - Independent policy layer (R0-R4 checks)             │
│  - Revalidation before all filesystem operations       │
│  - No-follow symlink handling                          │
│  - Transactional SQLite journal                        │
└────────────────────────────────────────────────────────┘
```

