<p align="center">
  <img src="public/icon.png" alt="Cleora Logo" width="112" />
</p>

<h1 align="center">Cleora</h1>

<p align="center">
  <strong>See what fills your disk, shrink large files without losing data, and clean up safely.</strong><br />
  Offline-first, cross-platform storage intelligence, lossless compressor, software auditor, and safe cleanup engine by <strong>Aur Labs</strong>.
</p>

<p align="center">
  <strong>Latest Release:</strong> <code>v0.5.0</code> · <strong>Platforms:</strong> Linux (Arch/AUR, Ubuntu, Debian, Fedora, openSUSE) · Windows (Winget, EXE, MSI) · macOS (Homebrew, DMG)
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

## What's Inside Cleora v0.5.0

- **Redesigned Glassmorphic UI, Brand Palette & Hideable Sidebar:** Custom Light (`#006D77` / `#83C5BE` / `#FFDDD2`), Dark (`#ADB5BD` / `#495057` / `#343A40`), and semantic risk (`#344E41` / `#FFBA08` / `#9D0208`) color tokens across frosted glass bars and controls, redesigned visible top-left emblem, and collapsible sidebar (`Ctrl+B`).
- **Flagship Bento Home Cockpit & Real-Time OS Disk Tracking:** Asymmetric 4-card **Total disk and folders** Bento Grid (smart drive → biggest-folder fallback), interactive **You can easily gain this memory** cascading 4-layer stack, **Instant Access Toolkit**, exact SI GB & Linux `statvfs` parity with GNOME Files / `df -H`, and 2-second real-time live volume sync.
- **Vivid Multi-Color Liquid Map + Complete Extruded 3D Layer Trail:** 12-hue folder palette with colored nested depth-2 sub-tiles, inline micro-labels, and `By Folder` / `By Type` / `By Age` color modes, paired with a true 3D extruded prism Layer Trail featuring 3D polygon hover & click-to-trace, 360° smooth orbit, `Isometric` / `Cutaway` / `Aerial` presets, `Spread` slider, and layer-by-layer depth breakdown.
- **Community Hub & Verified Auto-Update System:** Built-in **Community** tab (Share Cleora, 5-star Rate Us, direct Feedback & GitHub Issues, Privacy Commitment, Open-Source Licenses) and a trusted HTTPS auto-updater (`aurlabs.online/cleora/release.json` + GitHub Releases fallback) with 24h daily checks, pure-Rust streaming SHA-256 verification, downgrade protection, dismissible banner, and explicit install confirmation.

- **Hero Liquid-Glass Storage Map + Interactive 3D Layer Trail:** High-DPI HTML5 Canvas glossy treemap with live streaming updates during scans, an interactive **2.5D/3D Stacked Layer Trail** (drag-to-orbit floating glass folder layers + glowing vein piercing straight to large files with `Replay path` & `Pause`), upgraded glossy **Sunburst Ring**, and a **Unified Filter & Inspector Drawer** (`All files` / `Matches only`, `Min Size`, `Unchanged For`, `Categories`, `Largest items`) with direct tile actions (Preview, Trace in 3D, Select for Trash, Shrink Losslessly, Freeze, Lock).
- **Upgraded Allocated-Block Scanner Core:** Counts true on-disk allocated blocks (`st_blocks * 512` on Unix, `GetCompressedFileSizeW` on Windows), deduplicates hardlinks by `(dev, ino)`, enforces `cross_mount_boundary`, skips cloud `DATALESS`/offline placeholders, folds `< 1 MB` files into parent totals while preserving `>= 100 KB` duplicate candidates, and streams live tree batches (`scan:batch`).
- **Safe Git Worktrees + PR Status Inspector (with 1-Click Freeze):** Detects linked worktrees (`gitdir: .../worktrees/...`), hardens every git call (`core.hooksPath=/dev/null`, `GIT_NO_LAZY_FETCH=1`, `GIT_ALLOW_PROTOCOL=`, `--no-optional-locks`, 5s timeout), optionally checks GitHub PR merge status via `gh` CLI, blocks deleting dirty trees, and lets you **1-click Freeze** stale or dirty AI-agent worktrees into tiny `.cleora.tar.zst` capsules.
- **Tighter Bloat Rules & TOCTOU Cleanup Safety:** Detects `CACHEDIR.TAG` directories, modern web build caches (`.next`, `.nuxt`, `.turbo`, `.svelte-kit`, `.parcel-cache`, `.astro`, `.vite`), `.terraform`, and Electron/Chromium GPU/shader caches; computes project-wide newest-file age; and verifies inode + mtime right before moving items to OS Trash.
- **Mini Disk-Meter Tray Popover, 10 GB Drop Alerts, Start at Login & Manual Updater:** Left-click the tray icon for a live 3-segment disk meter (Used / Reclaimable / Free) with quick clean actions, get alerted if free space drops by 10 GB+, toggle cross-platform **Start at Login**, and check `B-max12/Cleora` GitHub Releases on demand (still 100% offline by default — zero background phone-home).
- **Lossless Space Compressor (0% Data Loss):** Entropy pre-scanner skips already-compressed media (`MP4`, `JPG`, `ZIP`) and shrinks compressible files (`SQL`, `LOG`, `CSV`, `JSON`, `PNG`, raw VM disks) using **BLAKE3-verified Zstandard (`.zst`)**, **in-place sparse hole-punching**, **pixel-exact lossless PNG re-encoding**, or **transparent OS compression** (Windows NTFS LZX / Linux Btrfs Zstd) — with 1-click restore in the Compression Journal.
- **"Keep Both Paths, Free Space" Deduplicator & Perceptual Photo Similarity:** Replaces BLAKE3-verified exact duplicates with **Copy-on-Write Reflinks** (Btrfs/XFS/APFS) or same-drive **Verified Hardlinks**, and finds visually similar photos offline via `dHash`.
- **Project Freeze & Thaw + Deep AI/Orphan Forensics + Companion CLI:** Hibernate dormant projects into `.cleora.tar.zst` capsules, audit local Ollama / HuggingFace / LM Studio / PyTorch weights & WSL2 VHDX bloat, catalog unplugged external drives in SQLite, or run `cleora --cli status | scan | compress-scan | worktrees | forensics`.
- **Interactive Browser Demo Landing Page (`website/`):** Deployable directly on Vercel with a clickable 2D/3D Disk Map, live Lossless Compression simulator, and 1-click copy install commands.

---

## Key Safety Invariants

1. **No Unattended Auto-Deletion:** Background schedules only notify you when a check is due; cleanups run only when you trigger them.
2. **Bit-for-Bit BLAKE3 Verification:** Exact duplicates, Reflink/Hardlink deduplication, and `.zst` lossless compression verify every byte with BLAKE3 before moving originals to Trash.
3. **Source Code, Credential & Custom Locks:** `.git`, `~/.ssh`, `~/.gnupg`, `~/.aws`, `~/.kube`, core OS paths, and user-pinned "Never Touch" folders are locked (`Risk Level R0`).
4. **3-Second Verification Gate:** Multi-file cleanup plans require reviewing projected space and clearing a 3-second safeguard countdown.
5. **100% Offline & Private:** Zero accounts, zero cloud sync, zero telemetry.

---

## Installation (`v0.5.0`)

Download the latest installers (with verified `SHA256SUMS.txt`) from [GitHub Releases](https://github.com/B-max12/Cleora/releases):

### Linux (All Distributions)
- **Arch Linux (AUR `packaging/aur/PKGBUILD`):**
  ```bash
  yay -S cleora-bin
  ```
- **Universal AppImage (Arch, Ubuntu, Debian, Fedora, openSUSE, Mint):**
  ```bash
  chmod +x Cleora_0.5.0_amd64.AppImage
  ./Cleora_0.5.0_amd64.AppImage
  ```
- **Debian / Ubuntu / Linux Mint / Pop!_OS (`.deb`):**
  ```bash
  sudo apt install ./Cleora_0.5.0_amd64.deb
  ```
- **Fedora / RHEL / openSUSE (`.rpm`):**
  ```bash
  sudo dnf install ./Cleora-0.5.0-1.x86_64.rpm
  ```

### Windows (x64)
- **Winget (`packaging/winget/AurLabs.Cleora.yaml`):** `winget install --id AurLabs.Cleora`
- Or download and run the **NSIS Setup (`Cleora_0.5.0_x64-setup.exe`)** or **MSI Installer (`.msi`)** on Windows 10 / 11.

### macOS
- **Homebrew Cask (`packaging/homebrew/cleora.rb`):**
  ```bash
  brew install --cask https://raw.githubusercontent.com/B-max12/Cleora/main/packaging/homebrew/cleora.rb
  ```
- Or download the `.dmg` for **Apple Silicon (`aarch64`)** or **Intel (`x86_64`)**.

### Companion CLI
```bash
cleora --cli status
cleora --cli scan ~/Downloads
cleora --cli compress-scan ~/Backups
cleora --cli worktrees ~/Projects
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
