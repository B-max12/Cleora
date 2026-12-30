import React, { useMemo, useRef, useState, useEffect, useCallback } from 'react';
import type { ScannedEntry, Suggestion } from '../../lib/ipc/types';
import { formatBytes } from '../../lib/format/bytes';
import {
  Folder,
  FileText,
  ChevronRight,
  Home,
  ArrowLeft,
  Eye,
  Trash2,
  Archive,
  Lock,
  ExternalLink,
  Layers,
  Snowflake,
  Radio,
  ShieldCheck,
  Palette,
} from 'lucide-react';

export type MapCategory =
  | 'cache'
  | 'ai_model'
  | 'media'
  | 'archive'
  | 'vm_disk'
  | 'protected'
  | 'general';

export type MapColorMode = 'folder' | 'category' | 'age';

export interface MapFilterConfig {
  mode: 'all' | 'matches';
  minSizeBytes: number;
  minAgeDays: number;
  categories: MapCategory[];
  searchQuery: string;
}

export interface LiquidTreeNode {
  name: string;
  path: string;
  is_dir: boolean;
  is_protected: boolean;
  size_bytes: number;
  logical_bytes: number;
  folded_file_count: number;
  modified_at?: string;
  age_days: number;
  category: MapCategory;
  matchesFilter: boolean;
  children: Map<string, LiquidTreeNode>;
}

export interface TilePalette {
  top: string;
  mid: string;
  bottom: string;
  glow: string;
  text: string;
  label: string;
}

interface LayoutRect {
  x: number;
  y: number;
  w: number;
  h: number;
  node: LiquidTreeNode;
  rankIndex: number;
  subRects?: Array<{
    x: number;
    y: number;
    w: number;
    h: number;
    node: LiquidTreeNode;
    subIndex: number;
  }>;
}

interface LiquidTreemapProps {
  entries: ScannedEntry[];
  suggestions?: Suggestion[];
  filterConfig: MapFilterConfig;
  selectedPaths: Set<string>;
  isLiveScanning?: boolean;
  focusedPath?: string | null;
  onFocusPath?: (path: string | null) => void;
  onTraceIn3D?: (path: string) => void;
  onPreviewFile?: (path: string) => void;
  onToggleTrash?: (node: LiquidTreeNode) => void;
  onShrinkFile?: (path: string) => void;
  onFreezeFolder?: (path: string) => void;
  onLockPath?: (path: string) => void;
  onRevealPath?: (path: string) => void;
}

const CACHE_SEGMENTS = new Set([
  'node_modules',
  'target',
  '.next',
  '.nuxt',
  '.turbo',
  '.svelte-kit',
  '.parcel-cache',
  '.vite',
  '.gradle',
  '.venv',
  'venv',
  '__pycache__',
  '.cache',
  'gpucache',
  'code cache',
  'dawncache',
  'shadercache',
  '.terraform',
  'build',
  'dist',
]);

export function classifyEntryCategory(
  path: string,
  isProtected: boolean,
  cachePaths: Set<string>
): MapCategory {
  if (isProtected) return 'protected';
  if (cachePaths.has(path)) return 'cache';
  const lower = path.toLowerCase().replace(/\\/g, '/');
  const parts = lower.split('/');
  for (const p of parts) {
    if (CACHE_SEGMENTS.has(p)) return 'cache';
  }
  if (
    lower.includes('.ollama') ||
    lower.includes('huggingface') ||
    lower.endsWith('.gguf') ||
    lower.endsWith('.safetensors') ||
    lower.endsWith('.ckpt')
  ) {
    return 'ai_model';
  }
  if (
    lower.endsWith('.qcow2') ||
    lower.endsWith('.vdi') ||
    lower.endsWith('.vmdk') ||
    lower.endsWith('.vhdx') ||
    lower.endsWith('.iso') ||
    lower.endsWith('.img')
  ) {
    return 'vm_disk';
  }
  if (
    lower.endsWith('.mp4') ||
    lower.endsWith('.mkv') ||
    lower.endsWith('.mov') ||
    lower.endsWith('.avi') ||
    lower.endsWith('.wav') ||
    lower.endsWith('.flac') ||
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') ||
    lower.endsWith('.psd')
  ) {
    return 'media';
  }
  if (
    lower.endsWith('.zip') ||
    lower.endsWith('.tar') ||
    lower.endsWith('.gz') ||
    lower.endsWith('.zst') ||
    lower.endsWith('.7z') ||
    lower.endsWith('.rar') ||
    lower.endsWith('.sql') ||
    lower.endsWith('.dump') ||
    lower.endsWith('.log') ||
    lower.endsWith('.deb') ||
    lower.endsWith('.rpm') ||
    lower.endsWith('.appimage')
  ) {
    return 'archive';
  }
  return 'general';
}

export function computeAgeDays(modifiedAt?: string): number {
  if (!modifiedAt) return 0;
  const ts = Date.parse(modifiedAt);
  if (Number.isNaN(ts)) return 0;
  return Math.max(0, Math.floor((Date.now() - ts) / 86_400_000));
}

export function entryMatchesFilter(
  node: Pick<LiquidTreeNode, 'path' | 'size_bytes' | 'age_days' | 'category'>,
  cfg: MapFilterConfig
): boolean {
  if (cfg.minSizeBytes > 0 && node.size_bytes < cfg.minSizeBytes) return false;
  if (cfg.minAgeDays > 0 && node.age_days < cfg.minAgeDays) return false;
  if (cfg.categories.length > 0 && !cfg.categories.includes(node.category)) return false;
  if (
    cfg.searchQuery.trim() &&
    !node.path.toLowerCase().includes(cfg.searchQuery.trim().toLowerCase())
  ) {
    return false;
  }
  return true;
}

/**
 * 12 curated, rich liquid-glass folder jewel hues anchored in Cleora's brand & status
 * spectrum so every neighboring folder and nested subfolder is unmistakably distinct.
 */
export const FOLDER_JEWEL_PALETTES: TilePalette[] = [
  {
    top: '#1298A6',
    mid: '#006D77',
    bottom: '#004850',
    glow: 'rgba(0, 109, 119, 0.78)',
    text: '#FFFFFF',
    label: 'Deep Teal',
  },
  {
    top: '#4E7C66',
    mid: '#344E41',
    bottom: '#1F3128',
    glow: 'rgba(52, 78, 65, 0.78)',
    text: '#FFFFFF',
    label: 'Forest Safe',
  },
  {
    top: '#FFD452',
    mid: '#FFBA08',
    bottom: '#C98A00',
    glow: 'rgba(255, 186, 8, 0.78)',
    text: '#1D1500',
    label: 'Amber Gold',
  },
  {
    top: '#E38466',
    mid: '#C45B3E',
    bottom: '#8C3822',
    glow: 'rgba(227, 132, 102, 0.75)',
    text: '#FFFFFF',
    label: 'Terracotta Coral',
  },
  {
    top: '#3B90C4',
    mid: '#216491',
    bottom: '#144161',
    glow: 'rgba(59, 144, 196, 0.75)',
    text: '#FFFFFF',
    label: 'Ocean Cobalt',
  },
  {
    top: '#9568C9',
    mid: '#6E42A3',
    bottom: '#492773',
    glow: 'rgba(149, 104, 201, 0.75)',
    text: '#FFFFFF',
    label: 'Royal Amethyst',
  },
  {
    top: '#9ED8D1',
    mid: '#6DB8B0',
    bottom: '#3F867E',
    glow: 'rgba(131, 197, 190, 0.78)',
    text: '#0D2729',
    label: 'Seafoam Glass',
  },
  {
    top: '#7EA04E',
    mid: '#5B7834',
    bottom: '#3A4F1E',
    glow: 'rgba(126, 160, 78, 0.72)',
    text: '#FFFFFF',
    label: 'Moss Olive',
  },
  {
    top: '#DC8952',
    mid: '#B5622F',
    bottom: '#7E3E18',
    glow: 'rgba(220, 137, 82, 0.74)',
    text: '#FFFFFF',
    label: 'Burnished Copper',
  },
  {
    top: '#6476C9',
    mid: '#4353A3',
    bottom: '#2B3770',
    glow: 'rgba(100, 118, 201, 0.74)',
    text: '#FFFFFF',
    label: 'Indigo Slate',
  },
  {
    top: '#CE6584',
    mid: '#A23E5C',
    bottom: '#6E233A',
    glow: 'rgba(206, 101, 132, 0.74)',
    text: '#FFFFFF',
    label: 'Berry Rose',
  },
  {
    top: '#53A68A',
    mid: '#347D66',
    bottom: '#1F5242',
    glow: 'rgba(83, 166, 138, 0.74)',
    text: '#FFFFFF',
    label: 'Alpine Jade',
  },
];

export const CATEGORY_GRADIENTS: Record<MapCategory, TilePalette> = {
  cache: {
    top: '#FFD04D',
    mid: '#FFBA08',
    bottom: '#B37E00',
    glow: 'rgba(255, 186, 8, 0.75)',
    text: '#1F1700',
    label: 'Dev & App Caches',
  },
  ai_model: {
    top: '#1298A6',
    mid: '#006D77',
    bottom: '#00484F',
    glow: 'rgba(0, 109, 119, 0.78)',
    text: '#FFFFFF',
    label: 'AI / LLM Weights',
  },
  vm_disk: {
    top: '#C91D24',
    mid: '#9D0208',
    bottom: '#5C0004',
    glow: 'rgba(157, 2, 8, 0.80)',
    text: '#FFFFFF',
    label: 'VMs & Disk Images',
  },
  archive: {
    top: '#4E7C66',
    mid: '#344E41',
    bottom: '#1F3128',
    glow: 'rgba(52, 78, 65, 0.78)',
    text: '#FFFFFF',
    label: 'Archives & Packages',
  },
  media: {
    top: '#9DD6D0',
    mid: '#76BCB4',
    bottom: '#498F87',
    glow: 'rgba(131, 197, 190, 0.76)',
    text: '#102A2D',
    label: 'Media & Assets',
  },
  protected: {
    top: '#C4161D',
    mid: '#9D0208',
    bottom: '#5C0004',
    glow: 'rgba(157, 2, 8, 0.80)',
    text: '#FFFFFF',
    label: 'Protected System',
  },
  general: {
    top: '#3B90C4',
    mid: '#216491',
    bottom: '#144161',
    glow: 'rgba(59, 144, 196, 0.72)',
    text: '#FFFFFF',
    label: 'App & User Folders',
  },
};

export const AGE_GRADIENTS = {
  fresh: {
    top: '#1298A6',
    mid: '#006D77',
    bottom: '#004850',
    glow: 'rgba(0, 109, 119, 0.75)',
    text: '#FFFFFF',
    label: 'Active (<30d)',
  },
  warm: {
    top: '#4E7C66',
    mid: '#344E41',
    bottom: '#1F3128',
    glow: 'rgba(52, 78, 65, 0.75)',
    text: '#FFFFFF',
    label: 'Recent (30–90d)',
  },
  stale: {
    top: '#FFD452',
    mid: '#FFBA08',
    bottom: '#C98A00',
    glow: 'rgba(255, 186, 8, 0.78)',
    text: '#1D1500',
    label: 'Stale (90–180d)',
  },
  dormant: {
    top: '#C91D24',
    mid: '#9D0208',
    bottom: '#5C0004',
    glow: 'rgba(157, 2, 8, 0.80)',
    text: '#FFFFFF',
    label: 'Dormant (180d+)',
  },
} as const;

export function hashNameIndex(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) {
    h ^= name.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function resolveTilePalette(
  node: LiquidTreeNode,
  colorMode: MapColorMode,
  rankIndex: number
): TilePalette {
  if (node.is_protected) return CATEGORY_GRADIENTS.protected;

  if (colorMode === 'age') {
    if (node.age_days >= 180) return AGE_GRADIENTS.dormant;
    if (node.age_days >= 90) return AGE_GRADIENTS.stale;
    if (node.age_days >= 30) return AGE_GRADIENTS.warm;
    return AGE_GRADIENTS.fresh;
  }

  if (colorMode === 'category') {
    if (node.category !== 'general') {
      return CATEGORY_GRADIENTS[node.category];
    }
    // Even general folders get distinct harmonious shades rather than one flat grey
    const idx = (rankIndex + hashNameIndex(node.name)) % FOLDER_JEWEL_PALETTES.length;
    return FOLDER_JEWEL_PALETTES[idx];
  }

  // Default: 'folder' mode — guaranteed distinct jewel hue per visible folder/item
  if (node.category === 'vm_disk') return CATEGORY_GRADIENTS.vm_disk;
  return FOLDER_JEWEL_PALETTES[rankIndex % FOLDER_JEWEL_PALETTES.length];
}

export function resolveSubTilePalette(
  child: LiquidTreeNode,
  parentRankIndex: number,
  subIndex: number,
  colorMode: MapColorMode
): TilePalette {
  if (child.is_protected) return CATEGORY_GRADIENTS.protected;
  if (colorMode === 'age') return resolveTilePalette(child, 'age', subIndex);
  if (child.category !== 'general') return CATEGORY_GRADIENTS[child.category];
  // Offset by +3 from parent rank so nested tiles pop distinctly against their parent folder
  const idx = (parentRankIndex + 3 + subIndex) % FOLDER_JEWEL_PALETTES.length;
  return FOLDER_JEWEL_PALETTES[idx];
}

function worstAspectRatio(
  row: LiquidTreeNode[],
  rowSum: number,
  side: number,
  remainingTotal: number,
  otherSide: number
): number {
  if (row.length === 0 || rowSum <= 0 || side <= 0 || otherSide <= 0 || remainingTotal <= 0) {
    return Infinity;
  }
  const thickness = (rowSum / remainingTotal) * otherSide;
  if (thickness <= 0) return Infinity;
  let maxRatio = 0;
  for (const node of row) {
    const length = (Math.max(1, node.size_bytes) / rowSum) * side;
    if (length <= 0) continue;
    const ratio = Math.max(length / thickness, thickness / length);
    if (ratio > maxRatio) maxRatio = ratio;
  }
  return maxRatio;
}

export function squarifyNodes(
  nodes: LiquidTreeNode[],
  x: number,
  y: number,
  w: number,
  h: number
): LayoutRect[] {
  if (nodes.length === 0 || w <= 1 || h <= 1) return [];
  const sorted = [...nodes]
    .filter((n) => n.size_bytes > 0)
    .sort((a, b) => b.size_bytes - a.size_bytes);
  if (sorted.length === 0) return [];

  const rects: LayoutRect[] = [];
  let curX = x;
  let curY = y;
  let remW = w;
  let remH = h;
  let remNodes = sorted;
  let remTotal = sorted.reduce((acc, n) => acc + Math.max(1, n.size_bytes), 0);
  let rankCounter = 0;

  while (remNodes.length > 0 && remW > 0.5 && remH > 0.5) {
    const isHorizontal = remW >= remH;
    const side = isHorizontal ? remH : remW;
    const otherSide = isHorizontal ? remW : remH;

    let row = [remNodes[0]];
    let rowSum = Math.max(1, remNodes[0].size_bytes);
    let best = worstAspectRatio(row, rowSum, side, remTotal, otherSide);

    let i = 1;
    while (i < remNodes.length) {
      const next = remNodes[i];
      const nextRow = [...row, next];
      const nextSum = rowSum + Math.max(1, next.size_bytes);
      const nextRatio = worstAspectRatio(nextRow, nextSum, side, remTotal, otherSide);
      if (nextRatio <= best) {
        row = nextRow;
        rowSum = nextSum;
        best = nextRatio;
        i++;
      } else {
        break;
      }
    }

    const rowThickness = Math.max(1, (rowSum / Math.max(1, remTotal)) * otherSide);
    let offset = 0;
    for (const node of row) {
      const len = Math.max(1, (Math.max(1, node.size_bytes) / rowSum) * side);
      const rankIndex = rankCounter++;
      if (isHorizontal) {
        rects.push({
          x: curX,
          y: curY + offset,
          w: Math.min(rowThickness, remW),
          h: Math.min(len, remH - offset),
          node,
          rankIndex,
        });
      } else {
        rects.push({
          x: curX + offset,
          y: curY,
          w: Math.min(len, remW - offset),
          h: Math.min(rowThickness, remH),
          node,
          rankIndex,
        });
      }
      offset += len;
    }

    if (isHorizontal) {
      curX += rowThickness;
      remW = Math.max(0, remW - rowThickness);
    } else {
      curY += rowThickness;
      remH = Math.max(0, remH - rowThickness);
    }

    remTotal = Math.max(1, remTotal - rowSum);
    remNodes = remNodes.slice(row.length);
  }

  return rects;
}

export function buildLiquidTree(
  entries: ScannedEntry[],
  suggestions: Suggestion[],
  filterConfig: MapFilterConfig
): LiquidTreeNode {
  const cachePaths = new Set(suggestions.map((s) => s.path.replace(/\\/g, '/')));
  const root: LiquidTreeNode = {
    name: 'Root',
    path: '',
    is_dir: true,
    is_protected: false,
    size_bytes: 0,
    logical_bytes: 0,
    folded_file_count: 0,
    age_days: 0,
    category: 'general',
    matchesFilter: true,
    children: new Map(),
  };

  if (entries.length === 0) return root;

  const normalizedPaths = entries.map((e) => e.path.replace(/\\/g, '/').replace(/\/+$/, ''));
  let shortest = normalizedPaths[0] || '';
  for (const p of normalizedPaths) {
    if (p.length < shortest.length) shortest = p;
  }
  const basePrefix = shortest;
  root.path = basePrefix || '/';
  root.name = basePrefix.split('/').filter(Boolean).pop() || basePrefix || 'Root';

  for (let idx = 0; idx < entries.length; idx++) {
    const entry = entries[idx];
    const norm = normalizedPaths[idx];
    const rel =
      basePrefix && norm.startsWith(basePrefix)
        ? norm.slice(basePrefix.length).replace(/^\/+/, '')
        : norm.replace(/^\/+/, '');

    if (!rel) {
      root.size_bytes = Math.max(root.size_bytes, entry.size_bytes);
      root.logical_bytes = Math.max(root.logical_bytes, entry.logical_bytes ?? entry.size_bytes);
      root.folded_file_count = Math.max(root.folded_file_count, entry.folded_file_count ?? 0);
      root.modified_at = entry.modified_at;
      root.age_days = computeAgeDays(entry.modified_at);
      continue;
    }

    const parts = rel.split('/').filter(Boolean);
    let curr = root;
    let accum = basePrefix;

    for (let i = 0; i < parts.length; i++) {
      const seg = parts[i];
      accum = accum ? `${accum}/${seg}` : `/${seg}`;
      const isLeaf = i === parts.length - 1;
      let child = curr.children.get(seg);
      if (!child) {
        const cat = classifyEntryCategory(accum, isLeaf ? entry.is_protected : false, cachePaths);
        child = {
          name: seg,
          path: accum,
          is_dir: isLeaf ? entry.is_dir : true,
          is_protected: isLeaf ? entry.is_protected : false,
          size_bytes: 0,
          logical_bytes: 0,
          folded_file_count: 0,
          modified_at: isLeaf ? entry.modified_at : undefined,
          age_days: isLeaf ? computeAgeDays(entry.modified_at) : 0,
          category: cat,
          matchesFilter: false,
          children: new Map(),
        };
        curr.children.set(seg, child);
      }

      if (isLeaf) {
        child.is_dir = entry.is_dir;
        child.is_protected = entry.is_protected;
        child.size_bytes = Math.max(child.size_bytes, entry.size_bytes);
        child.logical_bytes = Math.max(child.logical_bytes, entry.logical_bytes ?? entry.size_bytes);
        child.folded_file_count = Math.max(child.folded_file_count, entry.folded_file_count ?? 0);
        if (entry.modified_at) {
          child.modified_at = entry.modified_at;
          child.age_days = computeAgeDays(entry.modified_at);
        }
        child.category = classifyEntryCategory(accum, entry.is_protected, cachePaths);
      }

      curr = child;
    }
  }

  function rollup(node: LiquidTreeNode): { size: number; anyMatch: boolean } {
    if (node.children.size === 0) {
      node.matchesFilter = entryMatchesFilter(node, filterConfig);
      return { size: node.size_bytes, anyMatch: node.matchesFilter };
    }
    let childSum = 0;
    let anyChildMatches = false;
    for (const child of node.children.values()) {
      const r = rollup(child);
      childSum += r.size;
      if (r.anyMatch) anyChildMatches = true;
    }
    node.size_bytes = node.is_dir ? Math.max(node.size_bytes, childSum) : node.size_bytes;
    node.matchesFilter = entryMatchesFilter(node, filterConfig) || anyChildMatches;
    return { size: node.size_bytes, anyMatch: node.matchesFilter };
  }
  rollup(root);

  return root;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export const LiquidTreemap: React.FC<LiquidTreemapProps> = ({
  entries,
  suggestions = [],
  filterConfig,
  selectedPaths,
  isLiveScanning = false,
  focusedPath,
  onFocusPath,
  onTraceIn3D,
  onPreviewFile,
  onToggleTrash,
  onShrinkFile,
  onFreezeFolder,
  onLockPath,
  onRevealPath,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 780, height: 490 });
  const [breadcrumbs, setBreadcrumbs] = useState<string[]>([]);
  const [colorMode, setColorMode] = useState<MapColorMode>('folder');
  const [hovered, setHovered] = useState<{
    node: LiquidTreeNode;
    parentNode?: LiquidTreeNode;
    mx: number;
    my: number;
  } | null>(null);
  const [selectedNode, setSelectedNode] = useState<LiquidTreeNode | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const w = Math.max(320, el.clientWidth);
      setSize({ width: w, height: 490 });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const rootNode = useMemo(
    () => buildLiquidTree(entries, suggestions, filterConfig),
    [entries, suggestions, filterConfig]
  );

  useEffect(() => {
    setBreadcrumbs([]);
    setSelectedNode(null);
  }, [rootNode.path]);

  const activeNode = useMemo(() => {
    let curr = rootNode;
    for (const seg of breadcrumbs) {
      const next = curr.children.get(seg);
      if (!next) break;
      curr = next;
    }
    return curr;
  }, [rootNode, breadcrumbs]);

  // Precompute top-level rects + nested depth-2 sub-rects for both rendering and direct hit-testing
  const rects = useMemo(() => {
    let kids = Array.from(activeNode.children.values()).filter((c) => c.size_bytes > 0);
    if (filterConfig.mode === 'matches') {
      kids = kids.filter((c) => c.matchesFilter);
    }
    const baseRects = squarifyNodes(kids, 4, 4, size.width - 8, size.height - 8);
    const pad = 3;
    const headerH = 38;

    return baseRects.map((rect) => {
      const rx = rect.x + pad;
      const ry = rect.y + pad;
      const rw = Math.max(1, rect.w - pad * 2);
      const rh = Math.max(1, rect.h - pad * 2);

      if (rect.node.is_dir && rect.node.children.size > 0 && rw > 84 && rh > 68) {
        const innerKids = Array.from(rect.node.children.values())
          .filter((c) => c.size_bytes > 0)
          .sort((a, b) => b.size_bytes - a.size_bytes)
          .slice(0, 16);
        const laidSub = squarifyNodes(
          innerKids,
          rx + 6,
          ry + headerH,
          rw - 12,
          rh - headerH - 6
        );
        return {
          ...rect,
          subRects: laidSub.map((sr, idx) => ({
            x: sr.x,
            y: sr.y,
            w: sr.w,
            h: sr.h,
            node: sr.node,
            subIndex: idx,
          })),
        };
      }
      return rect;
    });
  }, [activeNode, filterConfig.mode, size.width, size.height]);

  const hasActiveFilters =
    filterConfig.minSizeBytes > 0 ||
    filterConfig.minAgeDays > 0 ||
    filterConfig.categories.length > 0 ||
    filterConfig.searchQuery.trim().length > 0;

  // Render vivid multi-colored Liquid-Glass Canvas with colored nested subfolders & micro-labels
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(size.width * dpr);
    canvas.height = Math.floor(size.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let rafId = 0;
    const totalActiveBytes = Math.max(1, activeNode.size_bytes);

    const draw = (t: number) => {
      const phase = t * 0.00055;
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

      const bgGrad = ctx.createLinearGradient(0, 0, size.width, size.height);
      if (isDark) {
        bgGrad.addColorStop(0, '#23282D');
        bgGrad.addColorStop(1, '#2E343A');
      } else {
        bgGrad.addColorStop(0, '#E3F2F0');
        bgGrad.addColorStop(1, '#D0E6E3');
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, size.width, size.height);

      for (const rect of rects) {
        const pad = 3;
        const rx = rect.x + pad;
        const ry = rect.y + pad;
        const rw = Math.max(1, rect.w - pad * 2);
        const rh = Math.max(1, rect.h - pad * 2);
        if (rw < 2 || rh < 2) continue;

        const isHoverParent = hovered?.node.path === rect.node.path;
        const isSel = selectedNode?.path === rect.node.path || focusedPath === rect.node.path;
        const isQueued = selectedPaths.has(rect.node.path);
        const isDimmed = hasActiveFilters && filterConfig.mode === 'all' && !rect.node.matchesFilter;
        const palette = resolveTilePalette(rect.node, colorMode, rect.rankIndex);

        ctx.save();
        ctx.globalAlpha = isDimmed ? 0.22 : 1;

        const cornerR = Math.min(12, Math.min(rw, rh) * 0.16);
        drawRoundedRect(ctx, rx, ry, rw, rh, cornerR);

        // Vivid multi-stop liquid-glass folder gradient
        const grad = ctx.createLinearGradient(rx, ry, rx + rw * 0.35, ry + rh);
        grad.addColorStop(0, palette.top);
        grad.addColorStop(0.55, palette.mid);
        grad.addColorStop(1, palette.bottom);
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.clip();

        // Flowing translucent glass sheen wave
        const waveY = ry + rh * (0.24 + 0.05 * Math.sin(phase + rx * 0.012));
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx + rw, ry);
        ctx.lineTo(rx + rw, waveY);
        ctx.quadraticCurveTo(
          rx + rw * 0.5,
          waveY + Math.min(24, rh * 0.14) * Math.cos(phase + ry * 0.015),
          rx,
          waveY - Math.min(10, rh * 0.07)
        );
        ctx.closePath();
        const sheen = ctx.createLinearGradient(rx, ry, rx, waveY + 18);
        sheen.addColorStop(0, isHoverParent ? 'rgba(255,255,255,0.34)' : 'rgba(255,255,255,0.22)');
        sheen.addColorStop(1, 'rgba(255,255,255,0.01)');
        ctx.fillStyle = sheen;
        ctx.fill();

        // Render colored nested depth-2 sub-tiles inside large folder blocks with readable labels!
        if (rect.subRects && rect.subRects.length > 0) {
          // Subtle recessed glass tray behind nested sub-tiles
          drawRoundedRect(ctx, rx + 4, ry + 36, rw - 8, rh - 40, 8);
          ctx.fillStyle = 'rgba(10, 16, 22, 0.22)';
          ctx.fill();

          for (const sr of rect.subRects) {
            const sx = sr.x + 1.5;
            const sy = sr.y + 1.5;
            const sw = Math.max(1, sr.w - 3);
            const sh = Math.max(1, sr.h - 3);
            if (sw < 4 || sh < 4) continue;

            const subPal = resolveSubTilePalette(sr.node, rect.rankIndex, sr.subIndex, colorMode);
            const isSubHover = hovered?.node.path === sr.node.path;
            const isSubSel = selectedNode?.path === sr.node.path || focusedPath === sr.node.path;
            const isSubQueued = selectedPaths.has(sr.node.path);

            ctx.save();
            drawRoundedRect(ctx, sx, sy, sw, sh, Math.min(7, Math.min(sw, sh) * 0.18));
            const sGrad = ctx.createLinearGradient(sx, sy, sx + sw * 0.4, sy + sh);
            sGrad.addColorStop(0, subPal.top);
            sGrad.addColorStop(0.6, subPal.mid);
            sGrad.addColorStop(1, subPal.bottom);
            ctx.fillStyle = sGrad;
            ctx.fill();

            // Subtle inner glass highlight on each sub-tile
            ctx.clip();
            const subSheen = ctx.createLinearGradient(sx, sy, sx, sy + sh * 0.45);
            subSheen.addColorStop(
              0,
              isSubHover ? 'rgba(255,255,255,0.34)' : 'rgba(255,255,255,0.18)'
            );
            subSheen.addColorStop(1, 'rgba(255,255,255,0.0)');
            ctx.fillStyle = subSheen;
            ctx.fillRect(sx, sy, sw, sh * 0.45);

            // Micro-label inside readable sub-tiles so users immediately see what's inside!
            if (sw > 52 && sh > 22) {
              ctx.fillStyle = subPal.text;
              ctx.font = '600 10.5px Inter, system-ui, sans-serif';
              const sPrefix = sr.node.is_dir ? '▸ ' : '';
              const maxCh = Math.max(4, Math.floor((sw - 12) / 6.2));
              const rawS = `${sPrefix}${sr.node.name}`;
              const sLbl = rawS.length > maxCh ? `${rawS.slice(0, maxCh - 1)}…` : rawS;
              ctx.fillText(sLbl, sx + 6, sy + 14);

              if (sh > 34) {
                ctx.globalAlpha = 0.88;
                ctx.font = '500 9.5px "JetBrains Mono", ui-monospace, monospace';
                ctx.fillText(formatBytes(sr.node.size_bytes), sx + 6, sy + 27);
              }
            }
            ctx.restore();

            drawRoundedRect(ctx, sx, sy, sw, sh, Math.min(7, Math.min(sw, sh) * 0.18));
            if (isSubQueued) {
              ctx.strokeStyle = '#FFBA08';
              ctx.lineWidth = 2;
            } else if (isSubSel || isSubHover) {
              ctx.strokeStyle = '#FFFFFF';
              ctx.lineWidth = 1.8;
            } else {
              ctx.strokeStyle = 'rgba(255,255,255,0.22)';
              ctx.lineWidth = 0.8;
            }
            ctx.stroke();
          }
        }

        // Top specular rim highlight
        ctx.beginPath();
        ctx.moveTo(rx + 8, ry + 1);
        ctx.lineTo(rx + rw - 8, ry + 1);
        ctx.strokeStyle = 'rgba(255,255,255,0.42)';
        ctx.lineWidth = 1.1;
        ctx.stroke();

        // Crisp folder/file title + size + share % badge in header
        if (rw > 56 && rh > 24) {
          const sharePct = Math.max(1, Math.round((rect.node.size_bytes / totalActiveBytes) * 100));
          ctx.fillStyle = palette.text;
          ctx.font = '700 12px Inter, system-ui, sans-serif';
          const prefix = rect.node.is_protected ? '🔒 ' : rect.node.is_dir ? '▸ ' : '';
          const reserveRight = rw > 150 ? 44 : 12;
          const maxChars = Math.max(4, Math.floor((rw - 16 - reserveRight) / 7.0));
          const rawLabel = `${prefix}${rect.node.name}`;
          const label =
            rawLabel.length > maxChars ? `${rawLabel.slice(0, maxChars - 1)}…` : rawLabel;
          ctx.fillText(label, rx + 9, ry + 16);

          if (rw > 150 && rh > 34) {
            // Subtle share % pill on top-right
            const pillTxt = `${sharePct}%`;
            ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
            const pw = ctx.measureText(pillTxt).width + 10;
            drawRoundedRect(ctx, rx + rw - pw - 8, ry + 6, pw, 16, 6);
            ctx.fillStyle =
              palette.text === '#FFFFFF' ? 'rgba(0,0,0,0.24)' : 'rgba(0,0,0,0.12)';
            ctx.fill();
            ctx.fillStyle = palette.text;
            ctx.fillText(pillTxt, rx + rw - pw - 3, ry + 17);
          }

          if (rh > 36) {
            ctx.globalAlpha = isDimmed ? 0.22 : 0.9;
            ctx.fillStyle = palette.text;
            ctx.font = '600 10.5px "JetBrains Mono", ui-monospace, monospace';
            const sizeStr = `${formatBytes(rect.node.size_bytes)}${
              rect.node.is_dir && rect.node.children.size > 0
                ? ` · ${rect.node.children.size} items`
                : ''
            }`;
            ctx.fillText(sizeStr, rx + 9, ry + 30);
          }
        }

        ctx.restore();

        // Outer border + hover/selection glow
        drawRoundedRect(ctx, rx, ry, rw, rh, cornerR);
        if (isQueued) {
          ctx.strokeStyle = '#FFBA08';
          ctx.lineWidth = 2.6;
        } else if (isSel || isHoverParent) {
          ctx.save();
          ctx.shadowColor = palette.glow;
          ctx.shadowBlur = isSel ? 16 : 11;
          ctx.strokeStyle = isSel ? '#ffffff' : 'rgba(255,255,255,0.92)';
          ctx.lineWidth = isSel ? 2.4 : 1.7;
          ctx.stroke();
          ctx.restore();
          continue;
        } else {
          ctx.strokeStyle = 'rgba(255,255,255,0.24)';
          ctx.lineWidth = 1;
        }
        ctx.stroke();
      }

      if (rects.length === 0) {
        ctx.fillStyle = 'rgba(148,163,184,0.85)';
        ctx.font = '500 13px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(
          'No items match the current filters in this folder.',
          size.width / 2,
          size.height / 2
        );
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [
    rects,
    activeNode.size_bytes,
    size,
    hovered,
    selectedNode,
    focusedPath,
    selectedPaths,
    hasActiveFilters,
    filterConfig.mode,
    colorMode,
  ]);

  const hitTest = useCallback(
    (
      clientX: number,
      clientY: number
    ): { node: LiquidTreeNode; parentNode?: LiquidTreeNode; mx: number; my: number } | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const bounds = canvas.getBoundingClientRect();
      const mx = clientX - bounds.left;
      const my = clientY - bounds.top;

      for (let i = rects.length - 1; i >= 0; i--) {
        const r = rects[i];
        if (mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h) {
          // Check inner nested sub-tiles first so users can hover/click nested items directly!
          if (r.subRects) {
            for (let j = r.subRects.length - 1; j >= 0; j--) {
              const sr = r.subRects[j];
              if (mx >= sr.x && mx <= sr.x + sr.w && my >= sr.y && my <= sr.y + sr.h) {
                return { node: sr.node, parentNode: r.node, mx, my };
              }
            }
          }
          return { node: r.node, mx, my };
        }
      }
      return null;
    },
    [rects]
  );

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const hit = hitTest(e.clientX, e.clientY);
    setHovered(hit);
    onFocusPath?.(hit ? hit.node.path : selectedNode?.path ?? null);
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const hit = hitTest(e.clientX, e.clientY);
    if (!hit) {
      setSelectedNode(null);
      return;
    }
    setSelectedNode(hit.node);
    onFocusPath?.(hit.node.path);
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const hit = hitTest(e.clientX, e.clientY);
    if (!hit) return;
    if (hit.parentNode && hit.node.is_dir && hit.node.children.size > 0) {
      setBreadcrumbs((prev) => [...prev, hit.parentNode!.name, hit.node.name]);
      setSelectedNode(null);
    } else if (hit.parentNode) {
      setBreadcrumbs((prev) => [...prev, hit.parentNode!.name]);
      setSelectedNode(hit.node);
    } else if (hit.node.is_dir && hit.node.children.size > 0) {
      setBreadcrumbs((prev) => [...prev, hit.node.name]);
      setSelectedNode(null);
    }
  };

  const handleDrillIntoSelected = () => {
    if (!selectedNode || !selectedNode.is_dir || selectedNode.children.size === 0) return;
    // Handle drilling into either direct child or nested depth-2 child
    if (activeNode.children.has(selectedNode.name)) {
      setBreadcrumbs((prev) => [...prev, selectedNode.name]);
      setSelectedNode(null);
      return;
    }
    for (const child of activeNode.children.values()) {
      if (child.children.get(selectedNode.name)?.path === selectedNode.path) {
        setBreadcrumbs((prev) => [...prev, child.name, selectedNode.name]);
        setSelectedNode(null);
        return;
      }
    }
  };

  return (
    <div className="space-y-3">
      {/* Breadcrumb + Color Mode Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-surface-raised border border-border px-3.5 py-2 rounded-input text-xs">
        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
          <button
            type="button"
            onClick={() => {
              setBreadcrumbs([]);
              setSelectedNode(null);
            }}
            className="flex items-center gap-1 text-text-muted hover:text-accent font-semibold transition-colors cursor-pointer"
          >
            <Home className="w-3.5 h-3.5 text-accent" />
            <span className="truncate max-w-[160px]">{rootNode.name}</span>
          </button>
          {breadcrumbs.map((seg, idx) => (
            <React.Fragment key={`${seg}-${idx}`}>
              <ChevronRight className="w-3 h-3 text-text-muted shrink-0" />
              <button
                type="button"
                onClick={() => {
                  setBreadcrumbs((prev) => prev.slice(0, idx + 1));
                  setSelectedNode(null);
                }}
                className={`truncate max-w-[140px] hover:text-accent transition-colors cursor-pointer ${
                  idx === breadcrumbs.length - 1
                    ? 'text-text font-bold'
                    : 'text-text-muted font-medium'
                }`}
              >
                {seg}
              </button>
            </React.Fragment>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {/* Color Palette Mode Switcher */}
          <div className="flex items-center gap-1 p-0.5 rounded-lg glass-track">
            <Palette className="w-3 h-3 text-accent ml-1.5 mr-0.5" />
            {(
              [
                ['folder', 'By Folder'],
                ['category', 'By Type'],
                ['age', 'By Age'],
              ] as const
            ).map(([modeId, modeLabel]) => (
              <button
                key={modeId}
                type="button"
                onClick={() => setColorMode(modeId)}
                className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold transition-all cursor-pointer ${
                  colorMode === modeId
                    ? 'glass-btn-primary'
                    : 'text-text-muted hover:text-text'
                }`}
              >
                {modeLabel}
              </button>
            ))}
          </div>

          {isLiveScanning && (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-accent/15 border border-accent/30 text-[10px] font-bold text-accent animate-pulse">
              <Radio className="w-3 h-3" />
              Live
            </span>
          )}
          <span className="font-mono font-semibold text-text">
            {formatBytes(activeNode.size_bytes)}
          </span>
          {breadcrumbs.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setBreadcrumbs((prev) => prev.slice(0, -1));
                setSelectedNode(null);
              }}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-surface border border-border hover:bg-border text-text font-medium cursor-pointer"
            >
              <ArrowLeft className="w-3 h-3" />
              <span>Up</span>
            </button>
          )}
        </div>
      </div>

      {/* Liquid-Glass Canvas Surface */}
      <div
        ref={containerRef}
        className="w-full rounded-card border border-border bg-bg overflow-hidden relative shadow-lg"
        style={{ height: size.height }}
      >
        <canvas
          ref={canvasRef}
          style={{ width: size.width, height: size.height }}
          className="block cursor-pointer select-none"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHovered(null)}
          onClick={handleClick}
          onDoubleClick={handleDoubleClick}
        />

        {/* Floating Glass Tooltip */}
        {hovered && (
          <div
            className="absolute z-20 pointer-events-none bg-[#212529]/95 backdrop-blur-md border border-[#ADB5BD]/40 px-3 py-2.5 rounded-card shadow-2xl text-xs space-y-1 max-w-[300px]"
            style={{
              left: Math.min(hovered.mx + 14, Math.max(12, size.width - 310)),
              top: Math.min(hovered.my + 14, Math.max(12, size.height - 130)),
            }}
          >
            <div className="font-bold text-white flex items-center gap-1.5">
              {hovered.node.is_dir ? (
                <Folder className="w-3.5 h-3.5 text-[#83C5BE] shrink-0" />
              ) : (
                <FileText className="w-3.5 h-3.5 text-[#FFDDD2] shrink-0" />
              )}
              <span className="truncate">{hovered.node.name}</span>
            </div>
            {hovered.parentNode && (
              <div className="text-[10px] text-[#83C5BE] font-semibold">
                Inside {hovered.parentNode.name}
              </div>
            )}
            <div className="font-mono text-[10px] text-[#ADB5BD] truncate">
              {hovered.node.path}
            </div>
            <div className="flex items-center justify-between gap-3 pt-1 border-t border-white/10 text-[11px]">
              <span className="font-mono font-bold text-[#FFBA08]">
                {formatBytes(hovered.node.size_bytes)} on disk
              </span>
              <span className="text-[#DEE2E6]">
                {hovered.node.age_days > 0 ? `${hovered.node.age_days}d old` : 'Recent'}
              </span>
            </div>
            {hovered.node.folded_file_count > 0 && (
              <div className="text-[10px] text-[#ADB5BD]">
                Includes {hovered.node.folded_file_count.toLocaleString()} small (&lt;1 MB) folded files
              </div>
            )}
            <div className="text-[10px] text-[#ADB5BD]">
              {hovered.node.is_dir
                ? 'Click to inspect · Double-click to zoom in'
                : 'Click to inspect · Press Space to quick-preview'}
            </div>
          </div>
        )}
      </div>

      {/* Direct Tile Inspector & Action Bar */}
      {selectedNode ? (
        <div className="p-3.5 rounded-card bg-surface border border-accent/40 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              {selectedNode.is_dir ? (
                <Folder className="w-4 h-4 text-accent shrink-0" />
              ) : (
                <FileText className="w-4 h-4 text-accent shrink-0" />
              )}
              <span className="font-bold text-text truncate">{selectedNode.name}</span>
              <span className="font-mono font-bold text-accent">
                {formatBytes(selectedNode.size_bytes)}
              </span>
              {selectedNode.logical_bytes > selectedNode.size_bytes && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-success/15 text-success font-semibold">
                  Sparse/Compressed ({formatBytes(selectedNode.logical_bytes)} logical)
                </span>
              )}
              {selectedNode.is_protected && (
                <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-danger/15 text-danger font-semibold">
                  <ShieldCheck className="w-3 h-3" /> Protected
                </span>
              )}
            </div>
            <div className="font-mono text-[11px] text-text-muted truncate">{selectedNode.path}</div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {selectedNode.is_dir && selectedNode.children.size > 0 && (
              <button
                type="button"
                onClick={handleDrillIntoSelected}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-input bg-accent text-accent-contrast font-semibold cursor-pointer"
              >
                <Folder className="w-3.5 h-3.5" />
                <span>Zoom In</span>
              </button>
            )}
            {onTraceIn3D && (
              <button
                type="button"
                onClick={() => onTraceIn3D(selectedNode.path)}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-input bg-surface-raised border border-border hover:border-accent text-text font-semibold cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5 text-accent" />
                <span>Trace in 3D</span>
              </button>
            )}
            {!selectedNode.is_dir && onPreviewFile && (
              <button
                type="button"
                onClick={() => onPreviewFile(selectedNode.path)}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-input bg-surface-raised border border-border hover:border-accent text-text font-medium cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5 text-accent" />
                <span>Preview</span>
              </button>
            )}
            {!selectedNode.is_dir && !selectedNode.is_protected && onShrinkFile && (
              <button
                type="button"
                onClick={() => onShrinkFile(selectedNode.path)}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-input bg-surface-raised border border-border hover:border-success text-text font-medium cursor-pointer"
              >
                <Archive className="w-3.5 h-3.5 text-success" />
                <span>Shrink Losslessly</span>
              </button>
            )}
            {selectedNode.is_dir && !selectedNode.is_protected && onFreezeFolder && (
              <button
                type="button"
                onClick={() => onFreezeFolder(selectedNode.path)}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-input bg-surface-raised border border-border hover:border-accent text-text font-medium cursor-pointer"
              >
                <Snowflake className="w-3.5 h-3.5 text-accent" />
                <span>Freeze</span>
              </button>
            )}
            {!selectedNode.is_protected && onToggleTrash && (
              <button
                type="button"
                onClick={() => onToggleTrash(selectedNode)}
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-input border font-semibold cursor-pointer ${
                  selectedPaths.has(selectedNode.path)
                    ? 'bg-warning/20 border-warning text-warning'
                    : 'bg-surface-raised border-border hover:border-warning text-text'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{selectedPaths.has(selectedNode.path) ? 'Queued' : 'Select for Trash'}</span>
              </button>
            )}
            {!selectedNode.is_protected && onLockPath && (
              <button
                type="button"
                onClick={() => onLockPath(selectedNode.path)}
                title="Lock folder permanently (Never Touch)"
                className="p-1.5 rounded-input bg-surface-raised border border-border hover:border-warning text-text-muted hover:text-warning cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
              </button>
            )}
            {onRevealPath && (
              <button
                type="button"
                onClick={() => onRevealPath(selectedNode.path)}
                title="Open in File Manager"
                className="p-1.5 rounded-input bg-surface-raised border border-border hover:border-accent text-text-muted hover:text-accent cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-[11px] text-text-muted">
          <div className="flex items-center gap-3 flex-wrap">
            {colorMode === 'folder'
              ? rects.slice(0, 7).map((r) => {
                  const pal = resolveTilePalette(r.node, 'folder', r.rankIndex);
                  return (
                    <button
                      key={r.node.path}
                      type="button"
                      onClick={() => {
                        setSelectedNode(r.node);
                        onFocusPath?.(r.node.path);
                      }}
                      className="flex items-center gap-1.5 hover:text-text cursor-pointer"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-sm shadow-sm shrink-0"
                        style={{
                          background: `linear-gradient(135deg, ${pal.top}, ${pal.bottom})`,
                        }}
                      />
                      <span className="truncate max-w-[110px] font-medium">{r.node.name}</span>
                      <span className="font-mono text-[10px] opacity-75">
                        {formatBytes(r.node.size_bytes)}
                      </span>
                    </button>
                  );
                })
              : colorMode === 'age'
                ? Object.entries(AGE_GRADIENTS).map(([key, pal]) => (
                    <div key={key} className="flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shadow-sm"
                        style={{
                          background: `linear-gradient(135deg, ${pal.top}, ${pal.bottom})`,
                        }}
                      />
                      <span>{pal.label}</span>
                    </div>
                  ))
                : (
                    [
                      ['cache', CATEGORY_GRADIENTS.cache],
                      ['ai_model', CATEGORY_GRADIENTS.ai_model],
                      ['vm_disk', CATEGORY_GRADIENTS.vm_disk],
                      ['archive', CATEGORY_GRADIENTS.archive],
                      ['media', CATEGORY_GRADIENTS.media],
                      ['protected', CATEGORY_GRADIENTS.protected],
                    ] as const
                  ).map(([key, pal]) => (
                    <div key={key} className="flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shadow-sm"
                        style={{
                          background: `linear-gradient(135deg, ${pal.top}, ${pal.bottom})`,
                        }}
                      />
                      <span>{pal.label}</span>
                    </div>
                  ))}
          </div>
          <span>Click any tile or subfolder to inspect · Double-click to zoom in</span>
        </div>
      )}
    </div>
  );
};
