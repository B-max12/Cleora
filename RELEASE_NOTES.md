# Cleora v0.3.0 Release Notes

**Release Date:** 2026-12-09  
**Tag:** `v0.3.0`

**Cleora v0.3.0** introduces lossless zero-data-loss file compression, CoW Reflink/Hardlink deduplication, cold project Freeze & Thaw capsules, 10x parallel scanning, offline perceptual photo similarity, AI/LLM model & orphan forensics, interactive Sunburst Ring + Spacebar Quick Preview, custom user folder locks, offline external drive cataloging, a companion CLI, and true native Windows Recycle Bin / NTFS Junction / Notification upgrades.

---

## Highlights in v0.3.0

### 1. Lossless Space Compressor (0% Data Loss)
- **Entropy Pre-Scanner:** Samples 64 KB chunks to skip already-compressed media (`MP4`, `JPG`, `ZIP`, high-entropy binaries) and accurately estimate lossless savings before touching disk.
- **BLAKE3-Verified Zstandard (`.zst`):** Stream-compresses large files, decompresses in memory to verify 100% BLAKE3 equality, moves originals safely to Trash, and provides 1-click restore from the **Compression Journal**.
- **In-Place Transparent OS Compression:** Supports Windows NTFS `Compact` (LZX) and Linux Btrfs transparent `zstd` compression without renaming files.
- **Sparse File Hole-Punching & Lossless PNG Optimization:** Reclaims zero-filled blocks in `.vhdx`/`.qcow2`/`.raw` disk images and pixel-exact lossless PNG re-encoding.

### 2. "Keep Both Paths, Free Space" Deduplicator & Perceptual Photo Similarity
- **CoW Reflink & Verified Hardlink Deduplication:** Replaces exact BLAKE3 duplicates with Copy-on-Write Reflinks (Btrfs/XFS/APFS) or same-drive Hardlinks so both paths remain intact while reclaiming 100% of duplicate space.
- **Offline Perceptual Photo Similarity (`dHash`):** Detects resized photos, burst shots, and re-saved copies with thumbnails and **Auto-Select Lower-Res Copies** while locking the highest-resolution original.

### 3. Project "Freeze & Thaw" (Cold Hibernation)
- Discovers developer projects (`Rust`, `Node.js`, `Python`, `Flutter`, `Java/Gradle`, `Go`) with Git dirty-status warnings.
- Strips rebuildable caches (`node_modules`, `target`, `.venv`, `.gradle`, `build`) and packs source + `.git` into BLAKE3-verified `.cleora.tar.zst` capsules with 1-click **Thaw Project** restore.

### 4. 10x Parallel Scanner, Sunburst Ring & Spacebar Quick Preview
- Upgraded `Scanner` from single-threaded `WalkDir` to multi-threaded **`jwalk`** with real-time `scan:progress` streaming events to the UI.
- Added interactive **Sunburst Ring** view alongside **Visual Treemap**, **Spacebar Quick Preview** modal for images & text, and 1-click **Never Touch (Lock)** folder pinning.

### 5. "Where Did My Space Go?" Timeline + AI Models & Orphan Forensics
- Tracks folder-level SQLite snapshots to highlight exact folder growth deltas.
- Audits local **Ollama**, **HuggingFace**, **LM Studio**, and **PyTorch** model weights by size and age.
- Detects incomplete `.crdownload`/`.part`/`.aria2` downloads, old installers, orphaned Linux Flatpak `~/.var/app` sandboxes, and Windows **WSL2 `ext4.vhdx`** virtual disk bloat.

### 6. True Native Cross-Platform Polish, Offline Drive Catalog & CLI
- **Native Windows Recycle Bin** (`trash` crate with conflict-safe restore), **native Windows notifications**, and automatic **NTFS Directory Junction** fallback for permissionless Windows folder moves + Known Folder / XDG restore on Undo.
- **Persisted Dark / Light / System Theme** + SQLite **Custom "Never Touch" Locked Folders** manager in Settings.
- **Offline External Drive Catalog** in Smart Drive Advisor (searchable even when USB drives are unplugged).
- **Enhanced System Tray** (live free-space status + quick links to Clean Up & Lossless Compressor) and **Companion CLI** (`cleora --cli status | scan | compress-scan | forensics`).

---

## Verification Summary
- `pnpm build` (`tsc && vite build`): Passed (2,122 modules)
- `cargo test --workspace`: 50/50 tests passed (`cleora-core`, `cleora-db`, `cleora-platform`, `cleora-policy`)
- `cargo clippy --workspace -- -D warnings`: 0 warnings
