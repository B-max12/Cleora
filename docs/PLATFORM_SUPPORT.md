# Cleora Platform Support

| Capability | Linux | Windows 10 / 11 | macOS |
| --- | --- | --- | --- |
| Volume Discovery & Space | `/proc/mounts` + `statvfs` + `/sys/block` | PowerShell / WMI / `Get-Volume` + `Get-PhysicalDisk` | `df -Pk` + `diskutil info` |
| OS & Package Manager Detection | `pacman`, `apt-get`, `dnf`, `zypper`, `flatpak`, `snap` | `winget` | `brew` |
| Trash Integration | Freedesktop Trash (`~/.local/share/Trash`) | Windows Recycle Bin (`Clear-RecycleBin` / native) | macOS Trash (`~/.Trash`) |
| Known User Folders | XDG (`~/.config/user-dirs.dirs` + defaults) | Windows Known Folders (`USERPROFILE` / Shell) | `~/Desktop`, `~/Documents`, `~/Downloads`, `~/Pictures`, `~/Music`, `~/Movies` |
| Desktop Notifications | `notify-send` | Unsupported (in-app banner) | `osascript` |
| Release Packaging | `.AppImage`, `.deb`, `.rpm` | Standalone `.exe` (cross-compiled via `cargo-xwin`) | `.app` / `.dmg` (native macOS build) |

