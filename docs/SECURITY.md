# Cleora Security Architecture

## Core Security Guarantees

1. **Zero Telemetry / 100% Offline:** Cleora never transmits user file paths, filenames, hardware IDs, or usage analytics over the network.
2. **Strict Argument Passing:** `ToolRunner` and `open_uninstaller` execute strictly allow-listed binaries with explicit argument arrays (`Command::new(prog).args(...)`), never interpolating untrusted filenames into shell strings.
3. **Content Security Policy (CSP):** `tauri.conf.json` enforces `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: asset:; font-src 'self' data:;` with self-hosted fonts bundled inside the binary.
4. **Least Privilege:** Cleora runs as a standard user. Admin package cache cleanups (`pacman`, `apt-get`, `dnf`, `zypper`, `journalctl`) invoke OS privilege elevation (`pkexec`) only upon explicit user click.
5. **Path Traversal & Symlink Defense:** `ProtectedPathEngine` rejects parent-directory traversal (`..`) and protects `.git`, `.ssh`, `.gnupg`, `.aws`, `.azure`, `.kube`, and OS critical roots (`R0`).

