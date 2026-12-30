import React, { useMemo, useState } from 'react';
import type {
  DriveMoveSuggestion,
  InstalledSoftware,
  LargeUserItem,
  SpaceHogItem,
  SymlinkedFolderInfo,
  VolumeInfo,
} from '../../lib/ipc/types';
import type { AppView, UiMode } from '../../stores/appStore';
import { cleanDisplayText, formatBytes } from '../../lib/format/bytes';
import {
  HardDrive,
  Folder,
  FolderSearch,
  Sparkles,
  ExternalLink,
  ArrowRight,
  Archive,
  Copy,
  Layers,
  Compass,
  FolderTree,
  Code2,
  RotateCcw,
  Activity,
  HeartHandshake,
  Loader2,
  Zap,
  RefreshCw,
  SlidersHorizontal,
  FileBarChart,
  Lock,
} from 'lucide-react';

type SlotTone = 'primary' | 'danger' | 'safe' | 'amber' | 'soft';

interface StorageBentoSlot {
  id: string;
  slotIndex: number;
  slotLabel: string; // "Main disk" | "Second disk" | "Third disk" | "Fourth disk"
  kind: 'disk' | 'folder';
  displayName: string;
  subtitle: string;
  hintLine: string;
  path: string;
  scanPath: string;
  primaryMetric: string;
  secondaryMetric: string;
  usedPct?: number;
  reclaimableBytes: number;
  totalBytes: number;
  tone: SlotTone;
  badgeText: string;
  checkFirstFolder?: {
    name: string;
    path: string;
    sizeBytes: number;
  };
  safeAction?: {
    actionId: string;
    label: string;
  };
  canReceiveMoves?: boolean;
}

interface HomeStorageShowcaseProps {
  uiMode: UiMode;
  setUiMode: (mode: UiMode) => void;
  volumes: VolumeInfo[];
  spaceHogs: SpaceHogItem[];
  desktopDownloads: LargeUserItem[];
  moveSuggestions: DriveMoveSuggestion[];
  existingSymlinks?: SymlinkedFolderInfo[];
  installedSoftware: InstalledSoftware[];
  homeDir: string;
  quickWinBytes: number;
  projectCachesBytes: number;
  duplicatesBytes: number;
  duplicatesCount: number;
  loading: boolean;
  runningActionId: string | null;
  onRefresh: () => void;
  onQuickScanPath: (path: string) => void;
  onRevealPath: (path: string) => void;
  onRunQuickWins: () => void;
  onRunSafeAction: (actionId: string, label: string) => void;
  onNavigate: (view: AppView) => void;
}

function getToneClasses(tone: SlotTone): {
  card: string;
  pill: string;
  swatch: string;
  mutedText: string;
  chipBg: string;
  actionPrimary: string;
  actionGhost: string;
  barTrack: string;
  barFill: string;
} {
  switch (tone) {
    case 'danger':
      return {
        card: 'bento-card bento-slot-danger',
        pill: 'bento-layer-pill bento-slot-danger',
        swatch: 'bg-[#9D0208]',
        mutedText: 'text-white/85',
        chipBg: 'bg-black/20 border-white/25 text-white',
        actionPrimary:
          'bg-white text-[#9D0208] hover:bg-white/90 border border-white/40 shadow-sm',
        actionGhost: 'bg-black/20 hover:bg-black/30 text-white border border-white/25',
        barTrack: 'bg-black/25',
        barFill: 'bg-white',
      };
    case 'primary':
      return {
        card: 'bento-card bento-slot-primary',
        pill: 'bento-layer-pill bento-slot-primary',
        swatch: 'bg-[#006D77]',
        mutedText: 'text-white/85',
        chipBg: 'bg-black/18 border-white/25 text-white',
        actionPrimary:
          'bg-white text-[#006D77] hover:bg-white/92 border border-white/40 shadow-sm',
        actionGhost: 'bg-black/18 hover:bg-black/28 text-white border border-white/25',
        barTrack: 'bg-black/25',
        barFill: 'bg-[#83C5BE]',
      };
    case 'safe':
      return {
        card: 'bento-card bento-slot-safe',
        pill: 'bento-layer-pill bento-slot-safe',
        swatch: 'bg-[#344E41]',
        mutedText: 'text-white/85',
        chipBg: 'bg-black/20 border-white/22 text-white',
        actionPrimary:
          'bg-white text-[#344E41] hover:bg-white/92 border border-white/40 shadow-sm',
        actionGhost: 'bg-black/20 hover:bg-black/30 text-white border border-white/22',
        barTrack: 'bg-black/25',
        barFill: 'bg-[#83C5BE]',
      };
    case 'amber':
      return {
        card: 'bento-card bento-slot-amber',
        pill: 'bento-layer-pill bento-slot-amber',
        swatch: 'bg-[#FFBA08]',
        mutedText: 'text-[#3A2E07]',
        chipBg: 'bg-black/10 border-black/15 text-[#1C1604]',
        actionPrimary:
          'bg-[#1C1604] text-[#FFBA08] hover:bg-[#2C2308] border border-black/20 shadow-sm',
        actionGhost: 'bg-black/10 hover:bg-black/18 text-[#1C1604] border border-black/15',
        barTrack: 'bg-black/15',
        barFill: 'bg-[#1C1604]',
      };
    case 'soft':
    default:
      return {
        card: 'bento-card bento-slot-soft',
        pill: 'bento-layer-pill bento-slot-soft',
        swatch: 'bg-[#83C5BE]',
        mutedText: 'opacity-80',
        chipBg: 'bg-black/10 dark:bg-white/10 border-current/20',
        actionPrimary: 'glass-btn-primary',
        actionGhost: 'glass-btn',
        barTrack: 'bg-black/15',
        barFill: 'bg-accent',
      };
  }
}

function shortFolderLabel(path: string): string {
  const clean = path.replace(/[\\/]+$/, '');
  const parts = clean.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || clean || 'Folder';
}

function shortDiskTitle(vol: VolumeInfo, fallback: string): string {
  const raw = cleanDisplayText(vol.display_name || '');
  if (!raw || raw.startsWith('/mnt/') || raw.length > 28) {
    if (vol.mount_point === '/' || vol.mount_point === 'C:\\') return 'System Root';
    const tail = shortFolderLabel(vol.mount_point);
    if (tail.length > 16 && /^[0-9a-f-]{16,}$/i.test(tail)) {
      return `${vol.storage_type || 'Internal Drive'} (${vol.fs_type.toUpperCase()})`;
    }
    return tail || fallback;
  }
  return raw;
}

export const HomeStorageShowcase: React.FC<HomeStorageShowcaseProps> = ({
  uiMode,
  setUiMode,
  volumes,
  spaceHogs,
  desktopDownloads,
  moveSuggestions,
  existingSymlinks = [],
  installedSoftware,
  homeDir,
  quickWinBytes,
  projectCachesBytes,
  duplicatesBytes,
  duplicatesCount,
  loading,
  runningActionId,
  onRefresh,
  onQuickScanPath,
  onRevealPath,
  onRunQuickWins,
  onRunSafeAction,
  onNavigate,
}) => {
  const [hoveredSlot, setHoveredSlot] = useState<number | null>(null);

  const totalReclaimableBytes = quickWinBytes + projectCachesBytes + duplicatesBytes;
  const totalMoveableBytes = useMemo(
    () => moveSuggestions.reduce((acc, m) => acc + m.size_bytes, 0),
    [moveSuggestions]
  );

  // Build 4 intelligent slots matching the exact rules from the user's two layouts:
  // Slot 1 = Main disk (OS disk)
  // Slot 2 = Second connected disk, OR biggest folder on Main disk if no 2nd disk
  // Slot 3 = Third connected disk, OR next biggest folder
  // Slot 4 = Fourth connected disk, OR next biggest folder (smaller than Slot 2/3)
  const slots = useMemo<StorageBentoSlot[]>(() => {
    const usableDisks = volumes
      .filter((v) => v.capacity_bytes > 0 && !v.mount_point.startsWith('/boot'))
      .sort((a, b) => {
        const aIsRoot = a.mount_point === '/' || a.mount_point.toUpperCase() === 'C:\\';
        const bIsRoot = b.mount_point === '/' || b.mount_point.toUpperCase() === 'C:\\';
        if (aIsRoot && !bIsRoot) return -1;
        if (!aIsRoot && bIsRoot) return 1;
        return b.capacity_bytes - a.capacity_bytes;
      });

    // Pool of real biggest folders sorted largest-first
    type FolderCandidate = {
      name: string;
      path: string;
      sizeBytes: number;
      reclaimBytes: number;
      description: string;
      badge: string;
      actionId?: string;
      actionLabel?: string;
    };

    const seenPaths = new Set<string>();
    const folderPool: FolderCandidate[] = [];

    const sortedHogs = [...spaceHogs].sort((a, b) => b.size_bytes - a.size_bytes);
    for (const hog of sortedHogs) {
      if (!hog.location || seenPaths.has(hog.location)) continue;
      seenPaths.add(hog.location);
      folderPool.push({
        name: shortFolderLabel(hog.location),
        path: hog.location,
        sizeBytes: hog.size_bytes,
        reclaimBytes: hog.estimated_reclaim_bytes,
        description: cleanDisplayText(hog.what_it_is),
        badge: cleanDisplayText(hog.safety_badge || 'Big Folder'),
        actionId: hog.action_id,
        actionLabel: hog.action_label,
      });
    }

    const sortedUserItems = [...desktopDownloads]
      .filter((item) => item.is_dir || item.size_bytes > 50 * 1_048_576)
      .sort((a, b) => b.size_bytes - a.size_bytes);
    for (const item of sortedUserItems) {
      if (!item.path || seenPaths.has(item.path)) continue;
      seenPaths.add(item.path);
      folderPool.push({
        name: cleanDisplayText(item.name),
        path: item.path,
        sizeBytes: item.size_bytes,
        reclaimBytes: item.is_installer_or_archive ? item.size_bytes : 0,
        description: `${cleanDisplayText(item.parent_folder)} · ${
          item.days_untouched > 0 ? `Untouched ${item.days_untouched}d` : cleanDisplayText(item.badge)
        }`,
        badge: cleanDisplayText(item.badge || 'Large Item'),
      });
    }

    const effectiveHome = homeDir || '/home';
    const fallbackFolders: FolderCandidate[] = [
      {
        name: 'Downloads',
        path: `${effectiveHome}/Downloads`,
        sizeBytes: 0,
        reclaimBytes: 0,
        description: 'Installers, archives, and browser downloads on your main disk.',
        badge: 'Start Here',
      },
      {
        name: 'Desktop',
        path: `${effectiveHome}/Desktop`,
        sizeBytes: 0,
        reclaimBytes: 0,
        description: 'Large active folders and files sitting directly on your Desktop.',
        badge: 'Inspect Folder',
      },
      {
        name: 'Home Folder',
        path: effectiveHome,
        sizeBytes: 0,
        reclaimBytes: 0,
        description: 'Check your personal home directory to spot hidden app caches.',
        badge: 'Home Folder',
      },
    ];

    let folderCursor = 0;
    const takeNextFolder = (): FolderCandidate => {
      if (folderCursor < folderPool.length) {
        return folderPool[folderCursor++];
      }
      const fbIdx = Math.min(folderCursor - folderPool.length, fallbackFolders.length - 1);
      folderCursor++;
      return fallbackFolders[Math.max(0, fbIdx)];
    };

    const offloadedPaths = new Set(
      existingSymlinks.map((s) => s.symlink_path.replace(/[\\/]+$/, ''))
    );
    const primaryCheckFirst =
      folderPool.find((f) => !offloadedPaths.has(f.path.replace(/[\\/]+$/, ''))) ||
      folderPool[0];
    const slotDefs: Array<{
      index: number;
      label: string;
      defaultTone: SlotTone;
      diskSubtitle: string;
      folderSubtitle: string;
    }> = [
      {
        index: 0,
        label: 'Main disk',
        defaultTone: 'primary',
        diskSubtitle: 'Where the operating system is installed. Start here.',
        folderSubtitle: 'Primary system storage. Start here.',
      },
      {
        index: 1,
        label: 'Second disk',
        defaultTone: 'safe',
        diskSubtitle: 'Connected drive — inspect biggest folders or offload heavy caches here.',
        folderSubtitle: 'No second drive connected — showing the biggest folder on your main disk.',
      },
      {
        index: 2,
        label: 'Third disk',
        defaultTone: 'amber',
        diskSubtitle: 'Connected drive — check its largest folder first for quick space wins.',
        folderSubtitle: 'Biggest space folder to review next on your disk.',
      },
      {
        index: 3,
        label: 'Fourth disk',
        defaultTone: 'soft',
        diskSubtitle: 'Connected drive — click to map its biggest files and folders.',
        folderSubtitle: 'Top reclaimable folder on your main disk — check here next.',
      },
    ];

    return slotDefs.map((def) => {
      const disk = usableDisks[def.index];

      if (disk) {
        const usedBytes =
          typeof disk.used_bytes === 'number' && disk.used_bytes > 0
            ? disk.used_bytes
            : Math.max(0, disk.capacity_bytes - disk.available_bytes);
        const usableDenom = usedBytes + disk.available_bytes;
        const usedPct =
          usableDenom > 0
            ? Math.min(100, Math.round((usedBytes / usableDenom) * 100))
            : disk.capacity_bytes > 0
              ? Math.min(100, Math.round((usedBytes / disk.capacity_bytes) * 100))
              : 0;
        const isMain = def.index === 0;
        const tone: SlotTone = isMain && usedPct >= 85 ? 'danger' : def.defaultTone;
        const canReceiveMoves =
          !isMain &&
          moveSuggestions.some(
            (ms) => ms.target_drive === disk.mount_point || disk.available_bytes > 30 * 1_073_741_824
          );

        const healthLabel =
          usedPct >= 85
            ? `${usedPct}% full · High Risk`
            : usedPct >= 70
              ? `${usedPct}% used · Moderate`
              : `${usedPct}% used · Healthy`;

        return {
          id: `slot-disk-${disk.id}`,
          slotIndex: def.index,
          slotLabel: def.label,
          kind: 'disk',
          displayName: shortDiskTitle(disk, def.label),
          subtitle: isMain
            ? def.diskSubtitle
            : `${cleanDisplayText(disk.storage_type || 'Drive')} · ${disk.mount_point}`,
          hintLine: isMain
            ? primaryCheckFirst
              ? `Check first: ${primaryCheckFirst.name} (${formatBytes(primaryCheckFirst.sizeBytes)})`
              : def.diskSubtitle
            : `${formatBytes(disk.available_bytes)} free of ${formatBytes(disk.capacity_bytes)}`,
          path: disk.mount_point,
          scanPath: isMain ? effectiveHome : disk.mount_point,
          primaryMetric: `${formatBytes(disk.available_bytes)} free`,
          secondaryMetric: `${formatBytes(usedBytes)} used of ${formatBytes(disk.capacity_bytes)}`,
          usedPct,
          reclaimableBytes: isMain ? totalReclaimableBytes : 0,
          totalBytes: disk.capacity_bytes,
          tone,
          badgeText: healthLabel,
          checkFirstFolder:
            isMain && primaryCheckFirst
              ? {
                  name: primaryCheckFirst.name,
                  path: primaryCheckFirst.path,
                  sizeBytes: primaryCheckFirst.sizeBytes,
                }
              : undefined,
          canReceiveMoves,
        };
      }

      // Intelligent folder fallback when fewer than 4 disks are connected
      const folder = takeNextFolder();
      return {
        id: `slot-folder-${def.index}-${folder.path}`,
        slotIndex: def.index,
        slotLabel: folder.name,
        kind: 'folder',
        displayName: folder.name,
        subtitle: folder.description || def.folderSubtitle,
        hintLine:
          folder.reclaimBytes > 0
            ? `${formatBytes(folder.reclaimBytes)} safe to reclaim right here`
            : folder.path,
        path: folder.path,
        scanPath: folder.path,
        primaryMetric: folder.sizeBytes > 0 ? formatBytes(folder.sizeBytes) : 'Ready to scan',
        secondaryMetric:
          folder.reclaimBytes > 0
            ? `${formatBytes(folder.reclaimBytes)} reclaimable`
            : folder.path,
        reclaimableBytes: folder.reclaimBytes,
        totalBytes: folder.sizeBytes,
        tone: def.defaultTone,
        badgeText: folder.badge,
        safeAction:
          folder.actionId
            ? {
                actionId: folder.actionId,
                label: cleanDisplayText(folder.actionLabel || 'Clean Safe Cache'),
              }
            : undefined,
      };
    });
  }, [
    volumes,
    spaceHogs,
    desktopDownloads,
    moveSuggestions,
    existingSymlinks,
    homeDir,
    totalReclaimableBytes,
  ]);

  const slot1 = slots[0];
  const slot2 = slots[1];
  const slot3 = slots[2];
  const slot4 = slots[3];

  const renderBentoCard = (slot: StorageBentoSlot, variant: 'tall' | 'wide' | 'compact') => {
    const styles = getToneClasses(slot.tone);
    const isHovered = hoveredSlot === slot.slotIndex;
    const isRunningThisAction =
      slot.safeAction && runningActionId === slot.safeAction.actionId;

    return (
      <div
        key={slot.id}
        onMouseEnter={() => setHoveredSlot(slot.slotIndex)}
        onMouseLeave={() => setHoveredSlot(null)}
        className={`${styles.card} ${
          variant === 'tall'
            ? 'p-6 min-h-[340px] flex flex-col justify-between'
            : variant === 'wide'
              ? 'p-5 min-h-[164px] flex flex-col justify-between'
              : 'p-5 min-h-[164px] flex flex-col justify-between'
        } ${isHovered ? 'ring-2 ring-white/45' : ''}`}
      >
        {/* Top Row: Kind Pill + Health/Size Badge + Reveal Icon */}
        <div className="relative z-10 flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border ${styles.chipBg}`}
            >
              {slot.kind === 'disk' ? (
                <HardDrive className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Folder className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{slot.kind === 'disk' ? slot.slotLabel : 'Top Folder'}</span>
            </span>

            <span
              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${styles.chipBg}`}
            >
              {slot.badgeText}
            </span>
          </div>

          <button
            type="button"
            title={`Reveal ${slot.path} in file manager`}
            aria-label={`Reveal ${slot.displayName} in file manager`}
            onClick={(e) => {
              e.stopPropagation();
              onRevealPath(slot.path);
            }}
            className={`w-8 h-8 rounded-input flex items-center justify-center shrink-0 transition-colors cursor-pointer ${styles.actionGhost}`}
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Middle Hero Metric + Progress Bar (for tall/wide disks) */}
        <div className="relative z-10 my-3 space-y-2">
          <div className="flex items-baseline justify-between gap-2 flex-wrap">
            <div
              className={`font-extrabold tracking-tight leading-none ${
                variant === 'tall' ? 'text-3xl md:text-4xl' : 'text-xl md:text-2xl'
              }`}
            >
              {slot.primaryMetric}
            </div>
            {slot.reclaimableBytes > 0 && slot.kind === 'disk' && (
              <span
                className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${styles.chipBg}`}
              >
                +{formatBytes(slot.reclaimableBytes)} reclaimable
              </span>
            )}
          </div>

          {slot.usedPct !== undefined && (
            <div className="space-y-1">
              <div className={`w-full h-2 rounded-full overflow-hidden ${styles.barTrack}`}>
                <div
                  className={`h-full rounded-full transition-all duration-500 ${styles.barFill}`}
                  style={{ width: `${slot.usedPct}%` }}
                />
              </div>
              <div className={`text-[11px] font-medium ${styles.mutedText}`}>
                {slot.secondaryMetric}
              </div>
            </div>
          )}

          {/* Check-First Folder Spotlight on Main Disk */}
          {variant === 'tall' && slot.checkFirstFolder && (
            <button
              type="button"
              onClick={() => onQuickScanPath(slot.checkFirstFolder!.path)}
              className={`w-full mt-2 p-3 rounded-2xl border text-left flex items-center justify-between gap-2 transition-all cursor-pointer ${styles.actionGhost}`}
            >
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">
                  Check First on Main Disk
                </div>
                <div className="text-xs font-bold truncate mt-0.5">
                  {slot.checkFirstFolder.name} · {formatBytes(slot.checkFirstFolder.sizeBytes)}
                </div>
              </div>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          )}
        </div>

        {/* Bottom Area: Bold Title, Helper Subtitle, Direct Access Buttons */}
        <div className="relative z-10 space-y-3">
          <div>
            <h3
              className={`font-extrabold tracking-tight leading-tight ${
                variant === 'tall' ? 'text-xl' : 'text-base'
              }`}
            >
              {slot.kind === 'disk' ? `${slot.slotLabel} · ${slot.displayName}` : slot.displayName}
            </h3>
            <p className={`text-xs mt-1 leading-relaxed line-clamp-2 ${styles.mutedText}`}>
              {slot.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {slot.safeAction ? (
              <button
                type="button"
                disabled={runningActionId !== null}
                onClick={() => onRunSafeAction(slot.safeAction!.actionId, slot.safeAction!.label)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50 ${styles.actionPrimary}`}
              >
                {isRunningThisAction ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{slot.safeAction.label}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onQuickScanPath(slot.scanPath)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${styles.actionPrimary}`}
              >
                <FolderSearch className="w-3.5 h-3.5" />
                <span>Scan Map</span>
              </button>
            )}

            {slot.safeAction && (
              <button
                type="button"
                onClick={() => onQuickScanPath(slot.scanPath)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${styles.actionGhost}`}
              >
                <FolderTree className="w-3.5 h-3.5" />
                <span>Map</span>
              </button>
            )}

            {slot.kind === 'disk' && slot.slotIndex === 0 && quickWinBytes > 0 && (
              <button
                type="button"
                disabled={runningActionId !== null}
                onClick={onRunQuickWins}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 ${styles.actionGhost}`}
              >
                {runningActionId === 'quick-wins-batch' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Zap className="w-3.5 h-3.5" />
                )}
                <span>Free {formatBytes(quickWinBytes)}</span>
              </button>
            )}

            {slot.canReceiveMoves && (
              <button
                type="button"
                onClick={() => {
                  setUiMode('pro');
                  onNavigate('drive_advisor');
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${styles.actionGhost}`}
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Move Here</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  // Stepped horizontal indent offsets matching Image 2's cascading 4-layer stack
  const cascadeOffsets = ['ml-0', 'ml-4 sm:ml-7', 'ml-8 sm:ml-14', 'ml-12 sm:ml-20'];

  return (
    <div className="space-y-6">
      {/* =====================================================================
          SECTION 1: "Total disk and folders" — Asymmetric 4-Card Bento Grid
          ===================================================================== */}
      <section className="p-6 md:p-7 rounded-[28px] glass-bar border border-border space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-2xl md:text-[28px] font-extrabold tracking-tight text-text leading-tight">
                Total disk and folders
              </h1>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-success/15 text-success border border-success/25">
                <span className="w-2 h-2 rounded-full bg-success animate-pulse" />
                Real-Time · {volumes.length} {volumes.length === 1 ? 'drive' : 'drives'} live
              </span>
            </div>
            <p className="text-sm text-text-muted max-w-2xl">
              How your disks are arranged, and which folder to check first on each one. Click any
              card to launch a live Storage Map or reclaim space immediately.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-input glass-btn text-xs font-semibold text-text cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-accent' : ''}`} />
              <span>{loading ? 'Checking...' : 'Refresh'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('analyze')}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-input glass-btn-primary text-xs font-semibold cursor-pointer"
            >
              <FolderSearch className="w-3.5 h-3.5" />
              <span>Scan Custom Folder</span>
            </button>
          </div>
        </div>

        {/* Asymmetric 4-Card Bento matching Image 1 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Left Tall Main Disk Hero */}
          <div className="lg:col-span-5 flex flex-col">
            {slot1 && renderBentoCard(slot1, 'tall')}
          </div>

          {/* Right Column: Top Wide Card + Bottom Two Side-by-Side Cards */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            {slot2 && renderBentoCard(slot2, 'wide')}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1">
              {slot3 && renderBentoCard(slot3, 'compact')}
              {slot4 && renderBentoCard(slot4, 'compact')}
            </div>
          </div>
        </div>

        {/* Bottom Guidance Takeaway Row */}
        <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-bold text-text">
            Check each disk&apos;s biggest folder first. That is where most of the free space is.
          </p>
          <button
            type="button"
            onClick={() => onQuickScanPath(slot1?.checkFirstFolder?.path || slot1?.scanPath || homeDir)}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-accent hover:underline cursor-pointer"
          >
            <span>Open Biggest Folder in 3D Storage Map</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      {/* =====================================================================
          SECTION 2: "You can easily gain this memory" — Stepped 4-Layer Stack
          ===================================================================== */}
      <section className="p-6 md:p-7 rounded-[28px] glass-bar border border-border space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Left: Headline + Reclaimable Hero + 4 Color-Coded Legend Rows */}
          <div className="lg:col-span-6 space-y-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-2xl font-extrabold tracking-tight text-text leading-tight">
                  You can easily gain this memory
                </h2>
                {totalReclaimableBytes > 0 && (
                  <span className="inline-flex items-center gap-1 text-xs font-extrabold px-3 py-1 rounded-full bg-success/15 text-success border border-success/30">
                    <Sparkles className="w-3.5 h-3.5" />
                    +{formatBytes(totalReclaimableBytes)} ready
                  </span>
                )}
              </div>
              <p className="text-sm text-text-muted">
                See how much space each disk can give back, and where to look first.
              </p>
            </div>

            {/* 4 Interactive Color-Coded Legend Rows matching Image 2 */}
            <div className="space-y-2">
              {slots.map((slot) => {
                const styles = getToneClasses(slot.tone);
                const isActive = hoveredSlot === slot.slotIndex;
                return (
                  <button
                    key={`legend-${slot.id}`}
                    type="button"
                    onMouseEnter={() => setHoveredSlot(slot.slotIndex)}
                    onMouseLeave={() => setHoveredSlot(null)}
                    onClick={() => onQuickScanPath(slot.scanPath)}
                    className={`w-full text-left p-2.5 rounded-2xl flex items-start gap-3 transition-all cursor-pointer border ${
                      isActive
                        ? 'glass-track border-accent/50 translate-x-1'
                        : 'border-transparent hover:bg-surface-raised/45'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-md shrink-0 mt-0.5 shadow-sm border border-white/25 ${styles.swatch}`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-text truncate">
                          {slot.kind === 'disk'
                            ? `${slot.slotLabel} — ${slot.displayName}`
                            : `${slot.displayName} (Top Folder)`}
                        </span>
                        <span className="text-[11px] font-bold text-accent shrink-0">
                          {slot.reclaimableBytes > 0
                            ? `+${formatBytes(slot.reclaimableBytes)}`
                            : slot.primaryMetric}
                        </span>
                      </div>
                      <p className="text-[11px] text-text-muted truncate mt-0.5">
                        {slot.hintLine}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Primary Reclaim Action Row */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {quickWinBytes > 0 ? (
                <button
                  type="button"
                  disabled={runningActionId !== null}
                  onClick={onRunQuickWins}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-input glass-btn-primary text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {runningActionId === 'quick-wins-batch' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Zap className="w-4 h-4" />
                  )}
                  <span>Free Up {formatBytes(quickWinBytes)} Now</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate('recommendations')}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-input glass-btn-primary text-xs font-bold cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Open Clean Up Hub</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onNavigate('compressor')}
                className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-input glass-btn text-xs font-semibold text-text cursor-pointer"
              >
                <Archive className="w-3.5 h-3.5 text-success" />
                <span>Lossless Shrink (0% Loss)</span>
              </button>

              {totalMoveableBytes > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setUiMode('pro');
                    onNavigate('drive_advisor');
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-input glass-btn text-xs font-semibold text-text cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5 text-accent" />
                  <span>Offload {formatBytes(totalMoveableBytes)}</span>
                </button>
              )}
            </div>
          </div>

          {/* Right: "Your storage, one layer per disk" Cascading 4-Layer Stack */}
          <div className="lg:col-span-6 space-y-3">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-bold text-text">Your storage, one layer per disk</span>
              <span className="text-[11px] text-text-muted">Click any layer to inspect</span>
            </div>

            <div className="space-y-2.5">
              {slots.map((slot, idx) => {
                const styles = getToneClasses(slot.tone);
                const isActive = hoveredSlot === slot.slotIndex;
                return (
                  <button
                    key={`layer-${slot.id}`}
                    type="button"
                    onMouseEnter={() => setHoveredSlot(slot.slotIndex)}
                    onMouseLeave={() => setHoveredSlot(null)}
                    onClick={() => onQuickScanPath(slot.scanPath)}
                    className={`${styles.pill} ${cascadeOffsets[idx]} w-full max-w-[calc(100%-0px)] sm:max-w-[82%] px-5 py-4 text-left flex items-center justify-between gap-3 cursor-pointer ${
                      isActive ? 'translate-x-1.5 -translate-y-0.5 scale-[1.015] shadow-xl' : ''
                    }`}
                  >
                    <div className="relative z-10 min-w-0">
                      <div className="text-sm font-extrabold tracking-tight truncate">
                        {slot.kind === 'disk' ? slot.slotLabel : slot.displayName}
                      </div>
                      <div className={`text-[11px] truncate ${styles.mutedText}`}>
                        {slot.kind === 'disk'
                          ? `${slot.displayName} · ${slot.primaryMetric}`
                          : slot.secondaryMetric}
                      </div>
                    </div>

                    <div className="relative z-10 flex items-center gap-2 shrink-0">
                      <span
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${styles.chipBg}`}
                      >
                        {slot.reclaimableBytes > 0
                          ? `+${formatBytes(slot.reclaimableBytes)}`
                          : slot.usedPct !== undefined
                            ? `${slot.usedPct}%`
                            : slot.primaryMetric}
                      </span>
                      <ArrowRight className="w-4 h-4 opacity-85" />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-border/50 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-bold text-text">
            Start with the biggest folder on each disk. That is where most of the free space is.
          </p>
          <span className="text-[11px] text-text-muted">
            100% local analysis · OS Trash recovery · Zero data loss options
          </span>
        </div>
      </section>

      {/* =====================================================================
          SECTION 3: "More Access" — Instant Command Dock (Beats Competitors)
          ===================================================================== */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div>
            <h2 className="text-sm font-extrabold text-text">Instant Access Toolkit</h2>
            <p className="text-xs text-text-muted">
              Jump straight to any Cleora superpower in one click — no buried menus.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setUiMode(uiMode === 'simple' ? 'pro' : 'simple')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-input glass-btn text-xs font-semibold text-text cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-accent" />
            <span>{uiMode === 'simple' ? 'Show Full Pro Audit Below' : 'Compact Simple View'}</span>
          </button>
        </div>

        {/* 6 Primary Glassmorphic Quick-Access Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <button
            type="button"
            onClick={() => onNavigate('recommendations')}
            className="p-4 rounded-2xl bg-surface border border-border hover:border-accent/60 text-left flex flex-col justify-between gap-3 transition-all hover:-translate-y-0.5 cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <div className="w-9 h-9 rounded-xl bg-accent/15 text-accent flex items-center justify-center">
                <Sparkles className="w-4 h-4" />
              </div>
              {quickWinBytes > 0 && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-success/15 text-success">
                  {formatBytes(quickWinBytes)}
                </span>
              )}
            </div>
            <div>
              <div className="text-xs font-bold text-text group-hover:text-accent transition-colors">
                Clean Up
              </div>
              <div className="text-[10px] text-text-muted mt-0.5">Safe caches &amp; junk</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('compressor')}
            className="p-4 rounded-2xl bg-surface border border-border hover:border-accent/60 text-left flex flex-col justify-between gap-3 transition-all hover:-translate-y-0.5 cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <div className="w-9 h-9 rounded-xl bg-success/15 text-success flex items-center justify-center">
                <Archive className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-success/15 text-success">
                0% Loss
              </span>
            </div>
            <div>
              <div className="text-xs font-bold text-text group-hover:text-accent transition-colors">
                Lossless Shrink
              </div>
              <div className="text-[10px] text-text-muted mt-0.5">Compress big files</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('explorer')}
            className="p-4 rounded-2xl bg-surface border border-border hover:border-accent/60 text-left flex flex-col justify-between gap-3 transition-all hover:-translate-y-0.5 cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <div className="w-9 h-9 rounded-xl bg-accent/15 text-accent flex items-center justify-center">
                <FolderTree className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md glass-track text-text-muted">
                2D / 3D
              </span>
            </div>
            <div>
              <div className="text-xs font-bold text-text group-hover:text-accent transition-colors">
                Storage Map
              </div>
              <div className="text-[10px] text-text-muted mt-0.5">Treemap &amp; Layer Trail</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('duplicates')}
            className="p-4 rounded-2xl bg-surface border border-border hover:border-accent/60 text-left flex flex-col justify-between gap-3 transition-all hover:-translate-y-0.5 cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <div className="w-9 h-9 rounded-xl bg-warning/15 text-warning flex items-center justify-center">
                <Copy className="w-4 h-4" />
              </div>
              {duplicatesCount > 0 && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-warning/15 text-warning">
                  {duplicatesCount}
                </span>
              )}
            </div>
            <div>
              <div className="text-xs font-bold text-text group-hover:text-accent transition-colors">
                Duplicates
              </div>
              <div className="text-[10px] text-text-muted mt-0.5">
                {duplicatesBytes > 0 ? `${formatBytes(duplicatesBytes)} found` : 'Exact & similar'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('applications')}
            className="p-4 rounded-2xl bg-surface border border-border hover:border-accent/60 text-left flex flex-col justify-between gap-3 transition-all hover:-translate-y-0.5 cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <div className="w-9 h-9 rounded-xl bg-accent/15 text-accent flex items-center justify-center">
                <Layers className="w-4 h-4" />
              </div>
              {installedSoftware.length > 0 && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md glass-track text-text-muted">
                  {installedSoftware.length}
                </span>
              )}
            </div>
            <div>
              <div className="text-xs font-bold text-text group-hover:text-accent transition-colors">
                Installed Apps
              </div>
              <div className="text-[10px] text-text-muted mt-0.5">Clean uninstalls</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setUiMode('pro');
              onNavigate('drive_advisor');
            }}
            className="p-4 rounded-2xl bg-surface border border-border hover:border-accent/60 text-left flex flex-col justify-between gap-3 transition-all hover:-translate-y-0.5 cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <div className="w-9 h-9 rounded-xl bg-accent/15 text-accent flex items-center justify-center">
                <Compass className="w-4 h-4" />
              </div>
              {moveSuggestions.length > 0 && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-accent/15 text-accent">
                  {moveSuggestions.length}
                </span>
              )}
            </div>
            <div>
              <div className="text-xs font-bold text-text group-hover:text-accent transition-colors">
                Move to Drive
              </div>
              <div className="text-[10px] text-text-muted mt-0.5">Offload big folders</div>
            </div>
          </button>
        </div>

        {/* Extra Direct-Access Power Pills */}
        <div className="p-3 rounded-2xl glass-track flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold text-text-muted px-2">More Access:</span>
          {[
            { id: 'developer' as AppView, label: 'Dev Caches & Git Worktrees', icon: Code2 },
            { id: 'recovery' as AppView, label: 'Undo & Trash History', icon: RotateCcw },
            { id: 'system_health' as AppView, label: 'System Health', icon: Activity },
            { id: 'privacy' as AppView, label: 'Privacy & Locks', icon: Lock },
            { id: 'reports' as AppView, label: 'Export Reports', icon: FileBarChart },
            { id: 'community' as AppView, label: 'Community & Updates', icon: HeartHandshake },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onNavigate(id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass-btn text-[11px] font-semibold text-text hover:text-accent cursor-pointer"
            >
              <Icon className="w-3.5 h-3.5 text-accent shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
