# Cleora v0.4.0 Release Notes

**Release Date:** 2026-12-27  
**Tag:** `v0.4.0`

**Cleora v0.4.0** upgrades Cleora into a full-craft storage intelligence workstation: an allocated-block hardlink-deduplicating streaming scanner, a glossy **Liquid-Glass Storage Map** with an interactive **3D Layer Trail** & unified Filter Drawer, a hardened **Git Worktrees + PR Inspector** with 1-click **Freeze Worktree**, stricter bloat & TOCTOU safety rules, a **Mini Disk-Meter Tray Popover** with 10 GB drop alerts, cross-platform **Start at Login**, user-initiated **Check for Updates**, **Homebrew / AUR / Winget** packaging + `SHA256SUMS.txt`, and an interactive **Vercel Landing Page** (`website/`).

---

## Highlights in v0.4.0

### 1. Upgraded Scanner Core (`walker.rs`)
- **Allocated-Block Accounting:** Reports true on-disk space via `st_blocks * 512` (Unix) and `GetCompressedFileSizeW` (Windows), accurately reflecting sparse files, Btrfs/APFS compression, and NTFS Compact.
- **Hardlink Deduplication:** Deduplicates hardlinks by `(dev, ino)` so linked copies are never double-counted.
- **Mount Boundary Enforcement & Cloud Placeholder Safety:** Enforces `cross_mount_boundary` inside `jwalk::process_read_dir` and skips macOS `SF_DATALESS` and Windows offline/cloud-only placeholders without triggering downloads.
- **Small-File Folding & Live Streaming:** Folds `< 1 MB` files into parent folder totals for ultra-fast interactive rendering while preserving `>= 100 KB` exact-duplicate candidates and emitting live `scan:batch` events every ~400ms so the Storage Map renders progressively during scans.

### 2. Hero Storage Map: Liquid-Glass Canvas, 3D Layer Trail & Unified Filter Drawer
- **Liquid-Glass Canvas Treemap (`LiquidTreemap.tsx`):** High-DPI glossy HTML5 Canvas treemap with luminous gradients, subtle specular glass waves, nested depth-2 folder previews, live streaming during scans, and fixed `worstAspectRatio()` + rollup accounting.
- **Interactive 2.5D/3D Layer Trail (`LayerTrail3D.tsx`):** Stacked translucent floating folder layers with drag-to-orbit, scroll zoom, glowing animated spline piercing down to the target file, `Replay path`, `Pause`, and instant actions — works cross-platform inside Tauri without Vulkan/Nix dependencies.
- **Unified Right-Hand Filter & Inspector Drawer:** Filter live by `All files` vs `Matches only`, `Minimum Size` (`10 MB`–`5 GB`), `Unchanged For` (`1 mo`–`1 yr`), and `Categories` (`Caches`, `AI Models`, `VMs / ISOs`, `Archives / SQL`, `Media`, `Protected`) with direct click-to-inspect, Spacebar preview, 3D trace, Trash selection, Lossless Shrink, Freeze, and Lock.
- **Upgraded Glossy Sunburst Ring:** Radial liquid-glass SVG gradients and accurate folded-directory rollup.

### 3. Safe Git Worktrees + PR Status Inspector (with 1-Click Freeze)
- Detects linked Git worktrees (`gitdir: .../worktrees/...`), including stale AI coding-agent worktrees.
- Hardens every `git` invocation with `-c core.hooksPath=/dev/null`, `-c core.fsmonitor=false`, `--no-optional-locks`, `GIT_NO_LAZY_FETCH=1`, `GIT_ALLOW_PROTOCOL=`, and a strict 5-second timeout.
- Optional opt-in GitHub PR merge-status verdicts via `gh` CLI (disabled by default to maintain 100% offline runs).
- **Cleora Advantage:** Never deletes dirty worktrees; instead offers **1-click Freeze Worktree** to hibernate any worktree (including uncommitted changes) into a BLAKE3-verified `.cleora.tar.zst` capsule, plus confirmed safe removal for clean worktrees and `cleora --cli worktrees [path]`.

### 4. Tighter Bloat Rules & TOCTOU Cleanup Safety
- Detects standard `CACHEDIR.TAG` directories (`Signature: 8a477f597d28d172789f06886806bc55`), modern web build outputs (`.next`, `.nuxt`, `.turbo`, `.svelte-kit`, `.parcel-cache`, `.astro`, `.vite`), `.terraform`, and Electron/Chromium caches (`GPUCache`, `Code Cache`, `DawnCache`, `GrShaderCache`, `ShaderCache`, `Cache_Data`).
- Computes true **project-wide newest-file age** across source files (skipping build dirs) before marking artifacts stale.
- **Inode + Mtime TOCTOU Guard:** Captures each `PlanItem`'s inode and modification timestamp during plan preview and re-verifies existence, symlink-swap safety, file type, inode, and mtime immediately before trashing.

### 5. Tray Popover, 10 GB Drop Alerts, Autostart, Updater, Packaging & Website
- **Mini Disk-Meter Tray Popover:** Left-click the tray icon to open a frameless live 3-segment disk meter (Used / Reclaimable / Free) with quick cache clean, Storage Map & Lossless Shrink launchers, and Start at Login toggle.
- **60-Second Tray Refresh & 10 GB Drop Alert:** Refreshes drive free space + reclaimable estimate in the tray and sends a native desktop alert if free space suddenly drops by `>= 10 GiB`.
- **Cross-Platform Start at Login & Manual Update Checker:** Linux `~/.config/autostart/cleora.desktop`, Windows `HKCU\...\Run`, macOS `LaunchAgent` (`--minimized`), plus a strictly user-initiated GitHub Releases update checker in Settings.
- **Packaging & Checksums:** Added `packaging/homebrew/cleora.rb`, `packaging/aur/PKGBUILD`, `packaging/winget/AurLabs.Cleora.yaml`, and automated `SHA256SUMS.txt` generation in `.github/workflows/release.yml`.
- **Interactive Vercel Landing Page (`website/`):** Standalone editorial website featuring an interactive clickable 2D Liquid / 3D Layer Trail demo map, live Lossless Compression simulator, and 1-click copy install commands.

---

## Verification Summary
- `pnpm build` (`tsc && vite build`): Passed (2,124 modules)
- `cargo test --workspace`: 56/56 tests passed (`cleora-core`, `cleora-db`, `cleora-platform`, `cleora-policy`)
- `cargo clippy --workspace -- -D warnings`: 0 warnings
