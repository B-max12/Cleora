<p align="center">
  <img src="public/icon.png" alt="Cleora Logo" width="112" />
</p>

<h1 align="center">Cleora</h1>

<p align="center">
  <strong>See what fills your disk, shrink large files without losing data, and clean up safely.</strong><br />
  Offline-first, cross-platform storage intelligence, lossless compressor, software auditor, and safe cleanup engine by <strong>Aur Labs</strong>.
</p>

<p align="center">
  <strong>Latest Release:</strong> <code>v0.3.0</code> · <strong>Platforms:</strong> Linux (Arch, Ubuntu, Debian, Fedora, openSUSE) · Windows · macOS
</p>

<p align="center">
  <img src="docs/screenshots/cleora-demo.gif" alt="Cleora v0.3.0 Walkthrough Preview" width="820" />
</p>

---

## Screenshots

| First-Run Welcome Wizard | Simple Mode Home (v0.3.0) |
| :---: | :---: |
| ![Onboarding Step 1](docs/screenshots/01-onboarding.png) | ![Simple Mode Home](docs/screenshots/02-home-simple.png) |

| Lossless Space Compressor (0% Data Loss) | Pro Tools Dashboard |
| :---: | :---: |
| ![Lossless Space Compressor](docs/screenshots/09-lossless-compressor.png) | ![Pro Mode Home](docs/screenshots/03-home-pro.png) |

| Clean Up Hub | Storage Map & Intelligence |
| :---: | :---: |
| ![Clean Up Hub](docs/screenshots/04-cleanup-hub.png) | ![Storage Map](docs/screenshots/05-storage-map.png) |

| Smart Drive Advisor & Offline Catalog | Privacy & Protected Paths |
| :---: | :---: |
| ![Smart Drive Advisor](docs/screenshots/06-drive-advisor.png) | ![Privacy & Safety](docs/screenshots/07-privacy-safety.png) |

---

## What's Inside Cleora v0.3.0

- **Lossless Space Compressor (0% Data Loss):** Entropy pre-scanner skips already-compressed media (`MP4`, `JPG`, `ZIP`) and shrinks compressible files (`SQL`, `LOG`, `CSV`, `JSON`, `PNG`, raw VM disks) using **BLAKE3-verified Zstandard (`.zst`)**, **in-place sparse hole-punching**, **pixel-exact lossless PNG re-encoding**, or **transparent OS compression** (Windows NTFS LZX / Linux Btrfs Zstd) — with 1-click restore in the Compression Journal.
- **"Keep Both Paths, Free Space" Deduplicator:** Replaces BLAKE3-verified exact duplicates with **Copy-on-Write Reflinks** (Btrfs/XFS/APFS) or same-drive **Verified Hardlinks** so both folder paths remain usable while duplicate disk blocks are reclaimed.
- **Perceptual Photo Similarity (Offline `dHash`):** Finds resized photos, burst shots, and re-saved images with side-by-side thumbnails and **Auto-Select Lower-Res Copies** (always preserving highest resolution).
- **Project Freeze & Thaw (Cold Hibernation):** Strips rebuildable `node_modules` / `target` / `.venv`, packs source code + Git history into a BLAKE3-verified `.cleora.tar.zst` capsule, and restores it in 1 click anytime.
- **10x Parallel Scanner + Sunburst Ring + Spacebar Quick Preview:** Multi-threaded `jwalk` directory traversal with real-time progress streaming, interactive DaisyDisk-style **Sunburst Ring** alongside **Visual Treemap**, and press **Spacebar** to preview images or text files safely before trashing.
- **"Where Did My Space Go?" Timeline + AI Model & Orphan Forensics:** Tracks folder-level growth deltas in SQLite, audits local **Ollama / HuggingFace / LM Studio / PyTorch** model caches, detects orphaned Flatpak data, abandoned `.crdownload`/`.part` downloads, and Windows **WSL2 `ext4.vhdx`** virtual disk bloat.
- **Simple Mode & Pro Tools + Custom "Never Touch" Locks:** Start clean with Essentials or flip **Pro Tools** in 1 click; pin any personal folder into permanent SQLite `Never Touch` locks; choose persisted **Dark / Light / System** theme.
- **Offline External Drive Catalog + Companion CLI & Live Tray:** Search folders on unplugged USB/external drives from SQLite, jump directly from the native System Tray, or run `cleora --cli status | scan | compress-scan | forensics` in your terminal.
- **True Native Cross-Platform Polish:** Native Freedesktop Trash (Linux) & Windows Recycle Bin (`IFileOperation`) with conflict-safe restore, native OS notifications on Linux/Windows/macOS, and automatic **NTFS Directory Junction** fallback on Windows with full Known Folder / XDG restore on Undo.

---

## Key Safety Invariants

1. **No Unattended Auto-Deletion:** Background schedules only notify you when a check is due; cleanups run only when you trigger them.
2. **Bit-for-Bit BLAKE3 Verification:** Exact duplicates, Reflink/Hardlink deduplication, and `.zst` lossless compression verify every byte with BLAKE3 before moving originals to Trash.
3. **Source Code, Credential & Custom Locks:** `.git`, `~/.ssh`, `~/.gnupg`, `~/.aws`, `~/.kube`, core OS paths, and user-pinned "Never Touch" folders are locked (`Risk Level R0`).
4. **3-Second Verification Gate:** Multi-file cleanup plans require reviewing projected space and clearing a 3-second safeguard countdown.
5. **100% Offline & Private:** Zero accounts, zero cloud sync, zero telemetry.

---

## Installation (`v0.3.0`)

Download the latest installers from the [GitHub Releases](https://github.com/B-max12/Cleora/releases) page:

### Linux (All Distributions)
- **Universal AppImage (Arch, Ubuntu, Debian, Fedora, openSUSE, Mint):**
  ```bash
  chmod +x Cleora_0.3.0_amd64.AppImage
  ./Cleora_0.3.0_amd64.AppImage
  ```
- **Debian / Ubuntu / Linux Mint / Pop!_OS (`.deb`):**
  ```bash
  sudo apt install ./Cleora_0.3.0_amd64.deb
  ```
- **Fedora / RHEL / openSUSE (`.rpm`):**
  ```bash
  sudo dnf install ./Cleora-0.3.0-1.x86_64.rpm
  ```

### Windows (x64)
- Download and run the **NSIS Setup (`.exe`)** or **MSI Installer (`.msi`)** on Windows 10 / 11 (uses built-in Microsoft Edge WebView2 Runtime).

### macOS
- Download the `.dmg` for **Apple Silicon (`aarch64`)** or **Intel (`x86_64`)**.

### Companion CLI
```bash
cleora --cli status
cleora --cli scan ~/Downloads
cleora --cli compress-scan ~/Backups
cleora --cli forensics
```

---

## Building from Source

```bash
# Install frontend dependencies
pnpm install

# Run full verification suite
pnpm build
cargo test --workspace
cargo clippy --workspace -- -D warnings

# Build native bundles
pnpm tauri build
```
