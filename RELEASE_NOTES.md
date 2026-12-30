# Cleora v0.5.0 Release Notes

**Release Date:** 2026-12-31  
**Tag:** `v0.5.0`

**Cleora v0.5.0** is a major visual, real-time accuracy, and ecosystem release: a redesigned **Glassmorphic Brand UI** with hideable sidebar, an asymmetric **4-Card Bento Home Cockpit** & cascading **4-Layer Reclaimable Memory Stack**, exact **OS Real-Time Disk Space Sync** matching GNOME Files & `df -H`, a **Vivid Multi-Color Nested Liquid Map**, a fully interactive **Extruded 3D Layer Trail**, accurate **Linked/Offloaded Folder Accounting**, and a complete **Community Hub & SHA-256 Verified Auto-Update System**.

---

## Highlights in v0.5.0

### 1. Flagship Bento Home Cockpit & Instant Access Toolkit
- **"Total disk and folders" Asymmetric Bento Grid:** Displays a tall hero **Main disk** card alongside **Second**, **Third**, and **Fourth** disk cards — automatically falling back to your biggest folders / space hogs whenever fewer than four drives are connected.
- **"You can easily gain this memory" Stepped 4-Layer Stack:** Live reclaimable total paired with 4 interactive color-coded legend rows synced on hover with 4 cascading diagonal storage layers, plus 1-click **Free Up Safe Junk**, **Lossless Shrink (0% Loss)**, and **Offload to Drive** actions.
- **Instant Access Command Dock:** Direct 1-click cards for Clean Up, Lossless Shrink, Storage Map (2D/3D), Duplicates, Installed Apps, Move to Drive, Dev Caches & Git Worktrees, Undo & History, System Health, Privacy & Locks, Reports, and Community & Updates.

### 2. Exact OS Disk Space & Complete Real-Time Live Sync
- **Exact OS Parity:** Switched disk and file display formatting to SI decimal GB (`1000^3`) and Linux `statvfs` true used accounting (`(f_blocks - f_bfree) * f_frsize`) + user-available space (`f_bavail * f_frsize`), matching GNOME Files, KDE Dolphin, macOS Finder, and `df -H` to the decimal.
- **Live 2-Second Volume Watcher:** Pure in-memory kernel `statvfs` polling emits `volumes:updated` whenever drive free/used space changes (plus immediate refresh on window focus), updating Home cards, Drive Advisor, and the system tray live without manual refreshes.
- **Offloaded Symlink Polish:** Smart Drive Advisor now resolves canonical targets for already-linked folders (such as offloaded `Android` or `.gradle`), displaying their true target size, real destination mount, and an `Offloaded · Linked` badge instead of `0 B`, while keeping Main Disk's "Check First" focused on folders actively using system drive space.

### 3. Vivid Multi-Color Liquid Map & Complete Extruded 3D Layer Trail
- **Multi-Color Liquid-Glass Treemap (`LiquidTreemap.tsx`):** 12 curated jewel-glass folder hues (`By Folder` default) plus `By Type` and `By Age` color modes, colored nested depth-2 sub-tiles with crisp readable inline labels, `% of parent` badges, and direct hover/click hit-testing on nested subfolders and files.
- **Complete Interactive 3D Layer Trail (`LayerTrail3D.tsx`):** Rebuilt with true 3D extruded glass plinth slabs, painter-sorted height-scaled multi-color 3D tile prisms, perspective coordinate floor grid, animated luminous energy conduit with dual photon orbs, real 3D polygon hover & click-to-trace, smooth 360° orbit without snap-back, `Isometric` / `Cutaway` / `Aerial` camera presets, `Spread` layer-spacing slider, interactive Depth Breakdown cards, and direct `Preview` / `Shrink` / `Freeze` / `Trash` / `Lock` / `Reveal` actions.

### 4. Community Hub & Verified Desktop Auto-Update System
- **Verified Dual-Source Auto-Updater (`updater.rs`, `updateStore.ts`, `UpdateBanner.tsx`):**
  - Checks public release metadata on `https://aurlabs.online/cleora/release.json` with automatic fallback to `https://api.github.com/repos/B-max12/Cleora/releases/latest` + `SHA256SUMS.txt`.
  - Enforces a strict HTTPS trusted-host allowlist on initial URLs and redirect `Location:` headers, pure-Rust streaming SHA-256 verification (fail-closed deletion on mismatch/error/cancel), strict downgrade protection, 24-hour automatic daily checks (with instant opt-out toggle and non-burning offline retries), dismissible `Later` top banner, restart persistence, and explicit confirmation before handing off to the OS installer.
- **Community Hub (`Community.tsx`):** Share Cleora modal (clean public text, zero telemetry), interactive 5-star Rate Us modal, Feedback & Bug Reports (`awabbhammad8@gmail.com` + GitHub Issues with copy fallback), Aur Labs website & GitHub links, Privacy Commitment, Open-Source Licenses, Replay Welcome & Setup, and live synchronized App Updates card.

### 5. Brand Glassmorphism & Hideable Navigation
- Applied custom Light (`#006D77` / `#83C5BE` / `#FFDDD2`), Dark (`#ADB5BD` / `#495057` / `#343A40`), and semantic risk (`#344E41` / `#FFBA08` / `#9D0208`) tokens across frosted glass surfaces and charts.
- Redesigned the visible top-left SVG emblem (`CleoraLogo.tsx`) and added a collapsible sidebar (`Ctrl+B` and top-bar toggle).
