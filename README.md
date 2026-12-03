<p align="center">
  <img src="public/icon.png" alt="Cleora Logo" width="112" />
</p>

<h1 align="center">Cleora</h1>

<p align="center">
  <strong>See what fills your disk, and clean it up safely.</strong><br />
  Offline-first, cross-platform storage advisor, software auditor, and safe cleanup engine by <strong>Aur Labs</strong>.
</p>

<p align="center">
  <strong>Latest Release:</strong> <code>v0.2.0</code> · <strong>Platforms:</strong> Linux (Arch, Ubuntu, Debian, Fedora, openSUSE) · Windows · macOS
</p>

<p align="center">
  <img src="docs/screenshots/cleora-demo.gif" alt="Cleora v0.2.0 Walkthrough Preview" width="820" />
</p>

---

## Screenshots

| First-Run Welcome Wizard | Simple Mode Home |
| :---: | :---: |
| ![Onboarding Step 1](docs/screenshots/01-onboarding.png) | ![Simple Mode Home](docs/screenshots/02-home-simple.png) |

| Pro Tools Dashboard | Clean Up Hub |
| :---: | :---: |
| ![Pro Mode Home](docs/screenshots/03-home-pro.png) | ![Clean Up Hub](docs/screenshots/04-cleanup-hub.png) |

| Storage Map & Intelligence | Smart Drive Advisor |
| :---: | :---: |
| ![Storage Map](docs/screenshots/05-storage-map.png) | ![Smart Drive Advisor](docs/screenshots/06-drive-advisor.png) |

| Privacy & Protected Paths | Settings & Schedule |
| :---: | :---: |
| ![Privacy & Safety](docs/screenshots/07-privacy-safety.png) | ![Settings](docs/screenshots/08-settings.png) |

---

## Overview

Cleora is built on the philosophy that a system cleaner should be a **careful, transparent advisor**, never a blind cleaner. At runtime, Cleora automatically detects your operating system, Linux distribution, and installed package managers, then adapts its storage audit, cleanup commands, drive relocation, and software uninstaller to match your machine.

### Key Features (v0.2.0)

- **Simple Mode & Pro Tools:** Start uncluttered with 6 essential views (*Home, Clean Up, Storage Map, Duplicates, Installed Apps, Undo & History*), or flip **Pro Tools** in one click to unlock Developer Caches, Smart Drive Advisor, System Health, Privacy & Safety, and Reports.
- **2-Step Welcome Wizard & Plain-English Safety:** Traffic-light safety badges (**Safe to Clean**, **Review First**, **Protected**), inline `?` tips, a sticky **Selected to Clean** bar, and a 3-second verification lock before moving selected files to Trash.
- **Home & System Space Audit:** Plain-English breakdown of your biggest space users (package caches, browser & tool caches, Gradle, Cargo, Pub/Dart, Android SDK, Docker, Flatpak, Snap, Xcode DerivedData, and large files in `Desktop` / `Downloads`).
- **Storage Map & Storage Intelligence:** Interactive folder treemap, largest-files table, file type & age breakdowns, empty folder detection, folder comparison, and local SQLite storage growth snapshots.
- **Duplicate Files Finder:** Byte-for-byte BLAKE3 hash verification that always keeps one primary copy protected, plus approximate similar-filename review.
- **Desktop Installed Software Audit & Complete Uninstaller:** Discovers installed apps across Flatpak, Snap, Pacman, APT/DPKG, DNF/RPM, standalone `/opt`/user apps, Windows `winget`, and macOS `/Applications` + Homebrew Cask — calculating total footprint (App + User Data).
- **Smart Drive Advisor & Relocation Journal:** Scores secondary drives against configurable free-space reserve rules, safely copies + verifies + symlinks heavy folders with one-click undo, and logs transactions in SQLite.
- **Developer Caches, System Health, Privacy & Reports:** Toolchain cache inspection (Android, Gradle, Rust, Node, Flutter, Python, Docker), read-only hardware/startup monitor, protected credential locks (`.ssh`, `.gnupg`, `.aws`, `.kube`), and local HTML/CSV/Print-PDF reports with `[HOME]` path redaction.
- **100% Offline & Reversible:** Zero accounts, zero cloud sync, zero telemetry. File cleanups move items to Freedesktop Trash on Linux (`~/.local/share/Trash`) or Cleora's recoverable trash folder on Windows (`%TEMP%\cleora_trash`) with conflict-safe restoration.

---

## Key Safety Invariants

1. **No Unattended Auto-Deletion:** Background schedules only notify you when a check is due; cleanups run only when you trigger them.
2. **Cryptographic Proof for Exact Duplicates:** Identical files are verified byte-for-byte with streaming BLAKE3 hashing, always locking one original copy.
3. **Source Code & Credential Protection:** `.git`, `~/.ssh`, `~/.gnupg`, `~/.aws`, `~/.kube`, and core OS paths are locked (`Risk Level R0`).
4. **3-Second Verification Gate:** Multi-file cleanup plans require reviewing projected space and clearing a 3-second safeguard countdown.
5. **Conflict-Safe Restoration:** Restoring a file never silently overwrites an existing file.
6. **100% Offline & Private:** Zero network calls, zero telemetry.

---

## Installation (`v0.2.0`)

Download the latest installers from the [GitHub Releases](https://github.com/B-max12/Cleora/releases) page:

### Linux (All Distributions)
- **Universal AppImage (Arch, Ubuntu, Debian, Fedora, openSUSE, Mint):**
  ```bash
  chmod +x Cleora_0.2.0_amd64.AppImage
  ./Cleora_0.2.0_amd64.AppImage
  ```
- **Debian / Ubuntu / Linux Mint / Pop!_OS (`.deb`):**
  ```bash
  sudo apt install ./Cleora_0.2.0_amd64.deb
  ```
- **Fedora / RHEL / openSUSE (`.rpm`):**
  ```bash
  sudo dnf install ./Cleora-0.2.0-1.x86_64.rpm
  ```

### Windows (x64)
- Download and run the **NSIS Setup (`.exe`)** or **MSI Installer (`.msi`)** on Windows 10 / 11 (uses built-in Microsoft Edge WebView2 Runtime).
- *Note:* Folder relocation on Windows uses NTFS directory symlinks (requires Developer Mode or symlink privileges).

### macOS
- Download the `.dmg` for **Apple Silicon (`aarch64`)** or **Intel (`x86_64`)**.

---

## Architecture & Technology Stack

- **Desktop Shell:** Tauri 2 (native packaging, system tray, sandboxed IPC)
- **Core Engine:** Rust (`cleora-core`, `cleora-platform`, `cleora-db`, `cleora-policy`, `cleora-test-fixtures`)
- **Frontend UI:** React 19 + TypeScript + Vite + Tailwind CSS
- **Local Persistence:** Embedded SQLite in WAL mode with foreign-key constraints

---

## Building from Source

### Prerequisites
- **Rust:** `1.90+` (`rustup update stable`)
- **Node.js:** `v20+`
- **pnpm:** `v12+`
- **Linux System Libraries:** `webkit2gtk-4.1`, `libappindicator3` / `libayatana-appindicator3`, `librsvg2-dev`, `patchelf`, `rpm`

### Commands

```bash
# Install frontend dependencies
pnpm install

# Run development app
pnpm tauri dev

# Run full verification suite
pnpm build
cargo test --workspace
cargo clippy --workspace -- -D warnings

# Build native bundles
pnpm tauri build
```
