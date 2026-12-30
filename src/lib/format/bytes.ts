/**
 * Formats byte counts using SI decimal units (base 1000: KB, MB, GB, TB)
 * to match GNOME Files (Nautilus), KDE Dolphin, macOS Finder, and `df -H`
 * so displayed free/used storage matches the operating system exactly.
 */
export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const k = 1000;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  const val = parseFloat((bytes / Math.pow(k, i)).toFixed(dm));
  return `${val} ${sizes[i]}`;
}

export function cleanDisplayText(input: string | undefined | null): string {
  if (!input) return '';
  return input
    .replace(/[-_*—–`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
