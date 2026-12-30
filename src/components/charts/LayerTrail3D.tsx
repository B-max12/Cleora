import React, { useMemo, useRef, useState, useEffect, useCallback } from 'react';
import type { ScannedEntry, Suggestion } from '../../lib/ipc/types';
import { formatBytes } from '../../lib/format/bytes';
import {
  buildLiquidTree,
  resolveTilePalette,
  squarifyNodes,
  type LiquidTreeNode,
  type MapColorMode,
  type MapFilterConfig,
} from './LiquidTreemap';
import {
  RotateCcw,
  Play,
  Pause,
  Compass,
  Eye,
  Trash2,
  Archive,
  ExternalLink,
  Layers,
  Folder,
  FileText,
  Snowflake,
  Lock,
  Sparkles,
  Maximize2,
  ChevronRight,
  Palette,
} from 'lucide-react';

interface LayerTrail3DProps {
  entries: ScannedEntry[];
  suggestions?: Suggestion[];
  filterConfig: MapFilterConfig;
  targetPath: string | null;
  onSelectTargetPath?: (path: string) => void;
  onPreviewFile?: (path: string) => void;
  onToggleTrash?: (node: LiquidTreeNode) => void;
  onShrinkFile?: (path: string) => void;
  onFreezeFolder?: (path: string) => void;
  onLockPath?: (path: string) => void;
  onRevealPath?: (path: string) => void;
  selectedPaths: Set<string>;
}

interface LayerSlice {
  level: number;
  folder: LiquidTreeNode;
  highlightedChild: LiquidTreeNode | null;
  rects: Array<{
    x: number;
    y: number;
    w: number;
    h: number;
    node: LiquidTreeNode;
    rankIndex: number;
  }>;
}

interface ProjectedPoint {
  sx: number;
  sy: number;
  depth: number;
  scale: number;
}

interface HitPoly {
  pts: [ProjectedPoint, ProjectedPoint, ProjectedPoint, ProjectedPoint];
  node: LiquidTreeNode;
  level: number;
  layerName: string;
  sharePct: number;
}

const SLAB_W = 2.85;
const SLAB_D = 1.8;
const SLAB_THICKNESS = 0.085;

function darkenHex(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return `rgb(${r}, ${g}, ${b})`;
}

function pointInQuad(
  px: number,
  py: number,
  pts: [ProjectedPoint, ProjectedPoint, ProjectedPoint, ProjectedPoint]
): boolean {
  let pos = 0;
  let neg = 0;
  for (let i = 0; i < 4; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % 4];
    const cross = (b.sx - a.sx) * (py - a.sy) - (b.sy - a.sy) * (px - a.sx);
    if (cross > 0) pos++;
    else if (cross < 0) neg++;
  }
  return pos === 0 || neg === 0;
}

function signedArea2D(
  p1: ProjectedPoint,
  p2: ProjectedPoint,
  p3: ProjectedPoint
): number {
  return (p2.sx - p1.sx) * (p3.sy - p1.sy) - (p2.sy - p1.sy) * (p3.sx - p1.sx);
}

export const LayerTrail3D: React.FC<LayerTrail3DProps> = ({
  entries,
  suggestions = [],
  filterConfig,
  targetPath,
  onSelectTargetPath,
  onPreviewFile,
  onToggleTrash,
  onShrinkFile,
  onFreezeFolder,
  onLockPath,
  onRevealPath,
  selectedPaths,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hitPolysRef = useRef<HitPoly[]>([]);

  const [size, setSize] = useState({ width: 780, height: 540 });
  const [autoOrbit, setAutoOrbit] = useState(true);
  const [replaySeed, setReplaySeed] = useState(0);
  const [layerSpacing, setLayerSpacing] = useState(0.95);
  const [colorMode, setColorMode] = useState<MapColorMode>('folder');
  const [hoveredTile, setHoveredTile] = useState<{
    node: LiquidTreeNode;
    level: number;
    layerName: string;
    sharePct: number;
    mx: number;
    my: number;
  } | null>(null);
  const hoveredPathRef = useRef<string | null>(null);

  const camRef = useRef({
    yaw: -0.56,
    pitch: 0.48,
    zoom: 1.02,
    targetYaw: -0.56,
    targetPitch: 0.48,
    targetZoom: 1.02,
    animatingPreset: false,
    dragging: false,
    dragMoved: false,
    downX: 0,
    downY: 0,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setSize({ width: Math.max(320, el.clientWidth), height: 540 });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const rootNode = useMemo(
    () => buildLiquidTree(entries, suggestions, filterConfig),
    [entries, suggestions, filterConfig]
  );

  // Top largest files (plus fallback largest folders if scan has only folders)
  const topTargets = useMemo(() => {
    const files = [...entries]
      .filter((e) => !e.is_dir && e.size_bytes > 0)
      .sort((a, b) => b.size_bytes - a.size_bytes)
      .slice(0, 8);
    if (files.length > 0) return files;
    return [...entries]
      .filter((e) => e.size_bytes > 0 && e.path !== rootNode.path)
      .sort((a, b) => b.size_bytes - a.size_bytes)
      .slice(0, 8);
  }, [entries, rootNode.path]);

  // Resolve full node chain from root -> target & build up to 5 stacked 3D directory slabs
  const { layers, fullChain, targetNode } = useMemo(() => {
    const chosenPath =
      targetPath ||
      topTargets[0]?.path ||
      Array.from(rootNode.children.values()).sort((a, b) => b.size_bytes - a.size_bytes)[0]?.path ||
      rootNode.path;

    const normChosen = chosenPath.replace(/\\/g, '/').replace(/\/+$/, '');
    const normRoot = rootNode.path.replace(/\\/g, '/').replace(/\/+$/, '');
    const rel =
      normRoot && normChosen.startsWith(normRoot)
        ? normChosen.slice(normRoot.length).replace(/^\/+/, '')
        : '';
    const segments = rel ? rel.split('/').filter(Boolean) : [];

    const chain: LiquidTreeNode[] = [rootNode];
    let curr = rootNode;
    for (const seg of segments) {
      const next = curr.children.get(seg);
      if (!next) break;
      chain.push(next);
      curr = next;
    }

    // If user clicked a directory with children, also show one extra child slab preview for depth!
    const dirChain = chain.filter((n) => n.is_dir && n.children.size > 0);
    const slicedDirs = dirChain.length > 5 ? dirChain.slice(dirChain.length - 5) : dirChain;

    const out: LayerSlice[] = slicedDirs.map((dirNode, idx) => {
      const chainPos = chain.indexOf(dirNode);
      const nextInChain =
        chainPos >= 0 && chainPos + 1 < chain.length
          ? chain[chainPos + 1]
          : Array.from(dirNode.children.values()).sort((a, b) => b.size_bytes - a.size_bytes)[0] ||
            null;
      const kids = Array.from(dirNode.children.values())
        .filter((c) => c.size_bytes > 0)
        .sort((a, b) => b.size_bytes - a.size_bytes)
        .slice(0, 24);
      const laidOut = squarifyNodes(kids, 0, 0, SLAB_W, SLAB_D);
      return {
        level: idx + 1,
        folder: dirNode,
        highlightedChild: nextInChain,
        rects: laidOut.map((r) => ({
          x: r.x,
          y: r.y,
          w: r.w,
          h: r.h,
          node: r.node,
          rankIndex: r.rankIndex,
        })),
      };
    });

    return { layers: out, fullChain: chain, targetNode: curr };
  }, [rootNode, targetPath, topTargets]);

  const applyCameraPreset = useCallback((yaw: number, pitch: number, zoom: number) => {
    camRef.current.targetYaw = yaw;
    camRef.current.targetPitch = pitch;
    camRef.current.targetZoom = zoom;
    camRef.current.animatingPreset = true;
  }, []);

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
    const startTs = performance.now();
    let prevTs = startTs;

    const project = (x: number, y: number, z: number): ProjectedPoint => {
      const { yaw, pitch, zoom } = camRef.current;
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);

      const rx = x * cy - z * sy;
      const rz1 = x * sy + z * cy;
      const ry = y * cp - rz1 * sp;
      const rz = y * sp + rz1 * cp;

      const dist = 7.8;
      const scale = (Math.min(size.width, size.height) * 0.94 * zoom) / (dist + rz);
      return {
        sx: size.width * 0.52 + rx * scale,
        sy: size.height * 0.51 + ry * scale,
        depth: rz,
        scale,
      };
    };

    const drawQuad = (
      p1: ProjectedPoint,
      p2: ProjectedPoint,
      p3: ProjectedPoint,
      p4: ProjectedPoint
    ) => {
      ctx.beginPath();
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);
      ctx.lineTo(p3.sx, p3.sy);
      ctx.lineTo(p4.sx, p4.sy);
      ctx.closePath();
    };

    /**
     * Draws a true 3D axis-aligned extruded prism from yTop (higher = smaller y) down to yBot,
     * computing backface culling on all 4 vertical side faces so it stays solid from any 360° angle.
     */
    const drawExtrudedBox = (
      x0: number,
      x1: number,
      yTop: number,
      yBot: number,
      z0: number,
      z1: number,
      topColor: string,
      topColorBottom: string,
      sideColorA: string,
      sideColorB: string,
      strokeColor: string,
      strokeWidth: number
    ): [ProjectedPoint, ProjectedPoint, ProjectedPoint, ProjectedPoint] => {
      // Top corners (clockwise looking down +Y)
      const t0 = project(x0, yTop, z0);
      const t1 = project(x1, yTop, z0);
      const t2 = project(x1, yTop, z1);
      const t3 = project(x0, yTop, z1);

      // Bottom corners
      const b0 = project(x0, yBot, z0);
      const b1 = project(x1, yBot, z0);
      const b2 = project(x1, yBot, z1);
      const b3 = project(x0, yBot, z1);

      // Side faces ordered outward-facing; draw only faces oriented toward viewer
      const sides: Array<{
        pts: [ProjectedPoint, ProjectedPoint, ProjectedPoint, ProjectedPoint];
        color: string;
        depth: number;
      }> = [
        { pts: [t0, t1, b1, b0], color: sideColorA, depth: (t0.depth + t1.depth + b1.depth + b0.depth) / 4 },
        { pts: [t1, t2, b2, b1], color: sideColorB, depth: (t1.depth + t2.depth + b2.depth + b1.depth) / 4 },
        { pts: [t2, t3, b3, b2], color: sideColorA, depth: (t2.depth + t3.depth + b3.depth + b2.depth) / 4 },
        { pts: [t3, t0, b0, b3], color: sideColorB, depth: (t3.depth + t0.depth + b0.depth + b3.depth) / 4 },
      ];

      // Draw far sides first
      sides.sort((a, b) => b.depth - a.depth);
      for (const s of sides) {
        if (signedArea2D(s.pts[0], s.pts[1], s.pts[2]) < 0) {
          drawQuad(s.pts[0], s.pts[1], s.pts[2], s.pts[3]);
          ctx.fillStyle = s.color;
          ctx.fill();
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = Math.max(0.5, strokeWidth * 0.7);
          ctx.stroke();
        }
      }

      // Draw top face with directional gradient
      drawQuad(t0, t1, t2, t3);
      const grad = ctx.createLinearGradient(t0.sx, t0.sy, t2.sx, t2.sy);
      grad.addColorStop(0, topColor);
      grad.addColorStop(1, topColorBottom);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = strokeWidth;
      ctx.stroke();

      return [t0, t1, t2, t3];
    };

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - prevTs) / 1000);
      prevTs = now;
      const elapsedSec = (now - startTs) / 1000;
      const animT = Math.min(1, elapsedSec / 1.35);
      const pulse = (Math.sin(now * 0.0045) + 1) * 0.5;

      // Smooth preset camera interpolation
      if (camRef.current.animatingPreset) {
        const lerp = 1 - Math.exp(-dt * 8);
        camRef.current.yaw += (camRef.current.targetYaw - camRef.current.yaw) * lerp;
        camRef.current.pitch += (camRef.current.targetPitch - camRef.current.pitch) * lerp;
        camRef.current.zoom += (camRef.current.targetZoom - camRef.current.zoom) * lerp;
        if (
          Math.abs(camRef.current.targetYaw - camRef.current.yaw) < 0.003 &&
          Math.abs(camRef.current.targetPitch - camRef.current.pitch) < 0.003 &&
          Math.abs(camRef.current.targetZoom - camRef.current.zoom) < 0.003
        ) {
          camRef.current.animatingPreset = false;
        }
      } else if (autoOrbit && !camRef.current.dragging) {
        // Silky continuous turntable rotation — NEVER snaps back after dragging!
        camRef.current.yaw += dt * 0.14;
      }

      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

      // Architectural radial backdrop
      const bg = ctx.createRadialGradient(
        size.width * 0.52,
        size.height * 0.44,
        25,
        size.width * 0.52,
        size.height * 0.5,
        size.width * 0.74
      );
      if (isDark) {
        bg.addColorStop(0, '#3C434A');
        bg.addColorStop(0.55, '#2A2F35');
        bg.addColorStop(1, '#1B1F23');
      } else {
        bg.addColorStop(0, '#F1FAF8');
        bg.addColorStop(0.58, '#DCEDEA');
        bg.addColorStop(1, '#C3DFDA');
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, size.width, size.height);

      const n = layers.length;
      if (n === 0) {
        hitPolysRef.current = [];
        ctx.fillStyle = isDark ? 'rgba(207,213,219,0.8)' : 'rgba(62,92,95,0.8)';
        ctx.font = '600 13px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(
          'Run a folder scan to explore stacked 3D folder layers.',
          size.width / 2,
          size.height / 2
        );
        return;
      }

      const totalHeight = Math.max(0.4, (n - 1) * layerSpacing);
      const floorY = totalHeight / 2 + 0.58;

      // Subtle architectural perspective coordinate floor grid beneath the stack
      ctx.save();
      ctx.strokeStyle = isDark ? 'rgba(173, 181, 189, 0.11)' : 'rgba(0, 109, 119, 0.12)';
      ctx.lineWidth = 0.85;
      const gridExtent = 2.4;
      const gridStep = 0.6;
      for (let g = -gridExtent; g <= gridExtent + 0.01; g += gridStep) {
        const a = project(g, floorY, -gridExtent);
        const b = project(g, floorY, gridExtent);
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.stroke();

        const c = project(-gridExtent, floorY, g);
        const d = project(gridExtent, floorY, g);
        ctx.beginPath();
        ctx.moveTo(c.sx, c.sy);
        ctx.lineTo(d.sx, d.sy);
        ctx.stroke();
      }
      ctx.restore();

      const veinWaypoints: Array<{
        x: number;
        y: number;
        z: number;
        sx: number;
        sy: number;
        level: number;
      }> = [];
      const frameHits: HitPoly[] = [];
      const halfW = SLAB_W / 2;
      const halfD = SLAB_D / 2;

      // Painter's ordering: draw bottom slabs first, working upward to Level 01
      for (let i = n - 1; i >= 0; i--) {
        const layer = layers[i];
        const y = -totalHeight / 2 + i * layerSpacing;

        // Soft cast drop shadow beneath each slab
        const sh1 = project(-halfW - 0.1, y + SLAB_THICKNESS + 0.08, -halfD - 0.1);
        const sh2 = project(halfW + 0.1, y + SLAB_THICKNESS + 0.08, -halfD - 0.1);
        const sh3 = project(halfW + 0.1, y + SLAB_THICKNESS + 0.08, halfD + 0.1);
        const sh4 = project(-halfW - 0.1, y + SLAB_THICKNESS + 0.08, halfD + 0.1);
        drawQuad(sh1, sh2, sh3, sh4);
        ctx.fillStyle = isDark ? 'rgba(0, 0, 0, 0.34)' : 'rgba(0, 62, 68, 0.14)';
        ctx.fill();

        // True 3D extruded glass plinth slab
        drawExtrudedBox(
          -halfW - 0.1,
          halfW + 0.1,
          y,
          y + SLAB_THICKNESS,
          -halfD - 0.1,
          halfD + 0.1,
          isDark ? 'rgba(73, 80, 87, 0.72)' : 'rgba(255, 255, 255, 0.68)',
          isDark ? 'rgba(52, 58, 64, 0.76)' : 'rgba(218, 240, 237, 0.64)',
          isDark ? 'rgba(52, 58, 64, 0.90)' : 'rgba(131, 197, 190, 0.68)',
          isDark ? 'rgba(38, 43, 48, 0.92)' : 'rgba(0, 109, 119, 0.48)',
          isDark ? 'rgba(173, 181, 189, 0.42)' : 'rgba(0, 109, 119, 0.38)',
          1.1
        );

        // Sort tiles back-to-front by camera depth so 3D extruded prisms occlude accurately
        const layerTotalBytes = Math.max(1, layer.folder.size_bytes);
        const tilesWithDepth = layer.rects.map((r) => {
          const pad = 0.028;
          const x0 = -halfW + r.x + pad;
          const x1 = -halfW + r.x + Math.max(pad * 2, r.w - pad);
          const z0 = -halfD + r.y + pad;
          const z1 = -halfD + r.y + Math.max(pad * 2, r.h - pad);
          const center = project((x0 + x1) / 2, y, (z0 + z1) / 2);
          return { r, x0, x1, z0, z1, depth: center.depth };
        });
        tilesWithDepth.sort((a, b) => b.depth - a.depth);

        let hitCenter: { x: number; y: number; z: number } | null = null;

        for (const item of tilesWithDepth) {
          const { r, x0, x1, z0, z1 } = item;
          const isHit = layer.highlightedChild?.path === r.node.path;
          const isHovered = hoveredPathRef.current === r.node.path;
          const isQueued = selectedPaths.has(r.node.path);
          const shareRatio = r.node.size_bytes / layerTotalBytes;
          const sharePct = Math.max(1, Math.round(shareRatio * 100));

          // Extruded prism height proportional to storage weight, elevated further for active trail!
          const tileHeight = isHit
            ? i === n - 1
              ? 0.21
              : 0.165
            : Math.max(0.04, Math.min(0.125, 0.04 + Math.sqrt(shareRatio) * 0.095));

          const pal = resolveTilePalette(r.node, colorMode, r.rankIndex);
          const topC = isHit
            ? i === n - 1
              ? '#C91D24'
              : '#FFD452'
            : pal.top;
          const botC = isHit
            ? i === n - 1
              ? '#9D0208'
              : '#E5A100'
            : pal.mid;
          const sideA = darkenHex(botC, 0.72);
          const sideB = darkenHex(botC, 0.54);
          const stroke = isQueued
            ? '#FFBA08'
            : isHovered || isHit
              ? '#FFFFFF'
              : 'rgba(255,255,255,0.30)';
          const strokeW = isQueued ? 2.1 : isHovered ? 2.2 : isHit ? 1.8 : 0.8;

          const topQuad = drawExtrudedBox(
            x0,
            x1,
            y - tileHeight,
            y - 0.004,
            z0,
            z1,
            topC,
            botC,
            sideA,
            sideB,
            stroke,
            strokeW
          );

          frameHits.push({
            pts: topQuad,
            node: r.node,
            level: layer.level,
            layerName: layer.folder.name,
            sharePct,
          });

          // Draw crisp inline label on big enough 3D prism top faces
          const diagW = Math.hypot(topQuad[1].sx - topQuad[0].sx, topQuad[1].sy - topQuad[0].sy);
          const diagH = Math.hypot(topQuad[3].sx - topQuad[0].sx, topQuad[3].sy - topQuad[0].sy);
          if (diagW > 46 && diagH > 20) {
            const cx = (topQuad[0].sx + topQuad[1].sx + topQuad[2].sx + topQuad[3].sx) / 4;
            const cy = (topQuad[0].sy + topQuad[1].sy + topQuad[2].sy + topQuad[3].sy) / 4;
            ctx.save();
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const textColor = isHit
              ? i === n - 1
                ? '#FFFFFF'
                : '#1C1604'
              : pal.text;
            ctx.fillStyle = textColor;
            ctx.font = '700 10px Inter, system-ui, sans-serif';
            const lbl = r.node.name.length > 13 ? `${r.node.name.slice(0, 12)}…` : r.node.name;
            ctx.fillText(lbl, cx, cy - 5);
            ctx.globalAlpha = 0.88;
            ctx.font = '600 9px "JetBrains Mono", ui-monospace, monospace';
            ctx.fillText(formatBytes(r.node.size_bytes), cx, cy + 7);
            ctx.restore();
          }

          if (isHit) {
            hitCenter = { x: (x0 + x1) / 2, y: y - tileHeight, z: (z0 + z1) / 2 };
          }
        }

        if (!hitCenter) {
          hitCenter = { x: 0, y: y - 0.04, z: 0 };
        }
        const projHit = project(hitCenter.x, hitCenter.y, hitCenter.z);
        veinWaypoints[i] = { ...hitCenter, sx: projHit.sx, sy: projHit.sy, level: layer.level };

        // Architectural level callout tag on left flank with crisp connector tick
        const anchorEdge = project(-halfW - 0.14, y, 0);
        const tagX = Math.max(12, anchorEdge.sx - 154);
        const tagY = anchorEdge.sy - 17;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(tagX + 140, anchorEdge.sy);
        ctx.lineTo(anchorEdge.sx, anchorEdge.sy);
        ctx.strokeStyle = isDark ? 'rgba(173, 181, 189, 0.45)' : 'rgba(0, 109, 119, 0.42)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = isDark ? 'rgba(52, 58, 64, 0.88)' : 'rgba(255, 255, 255, 0.86)';
        ctx.strokeStyle = isDark ? 'rgba(173, 181, 189, 0.35)' : 'rgba(131, 197, 190, 0.72)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(tagX, tagY, 140, 34, 8);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.fillStyle = isDark ? '#83C5BE' : '#006D77';
        ctx.font = '800 9px "JetBrains Mono", ui-monospace, monospace';
        ctx.fillText(`LEVEL 0${layer.level}`, tagX + 8, tagY + 12);

        ctx.fillStyle = isDark ? '#F8F9FA' : '#102A2D';
        ctx.font = '700 10.5px Inter, system-ui, sans-serif';
        const shortFolder =
          layer.folder.name.length > 12 ? `${layer.folder.name.slice(0, 11)}…` : layer.folder.name;
        ctx.fillText(shortFolder, tagX + 8, tagY + 26);

        ctx.textAlign = 'right';
        ctx.fillStyle = isDark ? '#FFBA08' : '#344E41';
        ctx.font = '700 9.5px "JetBrains Mono", ui-monospace, monospace';
        ctx.fillText(formatBytes(layer.folder.size_bytes), tagX + 132, tagY + 12);
        ctx.restore();
      }

      hitPolysRef.current = frameHits;

      // Draw luminous animated 3D energy conduit connecting Level 01 down to final target
      if (veinWaypoints.length >= 2) {
        const segCount = veinWaypoints.length - 1;
        const totalDraw = animT * segCount;

        for (let i = 0; i < segCount; i++) {
          const segProgress = Math.max(0, Math.min(1, totalDraw - i));
          if (segProgress <= 0) continue;

          const a = veinWaypoints[i];
          const b = veinWaypoints[i + 1];
          const ctrlX = (a.sx + b.sx) / 2;
          const ctrlY = (a.sy + b.sy) / 2 + 14;

          const t = segProgress;
          const endX = (1 - t) * (1 - t) * a.sx + 2 * (1 - t) * t * ctrlX + t * t * b.sx;
          const endY = (1 - t) * (1 - t) * a.sy + 2 * (1 - t) * t * ctrlY + t * t * b.sy;

          ctx.save();
          ctx.beginPath();
          ctx.moveTo(a.sx, a.sy);
          ctx.quadraticCurveTo(
            a.sx + (ctrlX - a.sx) * t,
            a.sy + (ctrlY - a.sy) * t,
            endX,
            endY
          );
          const beamGrad = ctx.createLinearGradient(a.sx, a.sy, b.sx, b.sy);
          beamGrad.addColorStop(0, '#006D77');
          beamGrad.addColorStop(0.5, '#FFBA08');
          beamGrad.addColorStop(1, '#9D0208');
          ctx.strokeStyle = beamGrad;
          ctx.shadowColor = '#FFBA08';
          ctx.shadowBlur = 14;
          ctx.lineWidth = 3.6;
          ctx.stroke();

          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.2;
          ctx.shadowBlur = 0;
          ctx.stroke();
          ctx.restore();

          // Dual traveling photon orbs
          if (segProgress >= 0.99) {
            for (const offset of [0, 0.5]) {
              const pt = (now * 0.00095 + i * 0.27 + offset) % 1;
              const px =
                (1 - pt) * (1 - pt) * a.sx + 2 * (1 - pt) * pt * ctrlX + pt * pt * b.sx;
              const py =
                (1 - pt) * (1 - pt) * a.sy + 2 * (1 - pt) * pt * ctrlY + pt * pt * b.sy;
              ctx.beginPath();
              ctx.arc(px, py, 3.6, 0, Math.PI * 2);
              ctx.fillStyle = '#FFFFFF';
              ctx.fill();
            }
          }
        }
      }

      // Beacon ripple rings at every pierced 3D tile
      veinWaypoints.forEach((wp, idx) => {
        const isLast = idx === veinWaypoints.length - 1;
        const rBase = isLast ? 7 : 4.8;
        ctx.beginPath();
        ctx.arc(wp.sx, wp.sy, rBase + pulse * (isLast ? 10 : 5), 0, Math.PI * 2);
        ctx.strokeStyle = isLast
          ? `rgba(157, 2, 8, ${0.9 - pulse * 0.55})`
          : `rgba(255, 186, 8, ${0.9 - pulse * 0.5})`;
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(wp.sx, wp.sy, rBase * 0.72, 0, Math.PI * 2);
        ctx.fillStyle = isLast ? '#9D0208' : '#FFBA08';
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      });

      // Floating Target Callout Card beside final target beacon
      const finalWp = veinWaypoints[veinWaypoints.length - 1];
      if (finalWp && targetNode) {
        const boxW = 212;
        const boxH = 54;
        const tagX = Math.max(12, Math.min(finalWp.sx + 20, size.width - boxW - 14));
        const tagY = Math.max(12, Math.min(finalWp.sy - 20, size.height - boxH - 54));
        const rootShare = Math.max(
          1,
          Math.round((targetNode.size_bytes / Math.max(1, rootNode.size_bytes)) * 100)
        );

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(finalWp.sx, finalWp.sy);
        ctx.lineTo(tagX, tagY + boxH / 2);
        ctx.strokeStyle = '#FFBA08';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.fillStyle = 'rgba(157, 2, 8, 0.94)';
        ctx.strokeStyle = '#FFBA08';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(tagX, tagY, boxW, boxH, 10);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.fillStyle = '#FFDDD2';
        ctx.font = '800 9px "JetBrains Mono", ui-monospace, monospace';
        ctx.fillText(
          `TRACED TARGET · ${rootShare}% OF SCAN`,
          tagX + 10,
          tagY + 14
        );
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 11.5px Inter, system-ui, sans-serif';
        const tName =
          targetNode.name.length > 24 ? `${targetNode.name.slice(0, 23)}…` : targetNode.name;
        ctx.fillText(tName, tagX + 10, tagY + 30);

        ctx.fillStyle = '#FFBA08';
        ctx.font = '700 10.5px "JetBrains Mono", ui-monospace, monospace';
        ctx.fillText(
          `${formatBytes(targetNode.size_bytes)} on disk${
            targetNode.age_days > 0 ? ` · ${targetNode.age_days}d old` : ''
          }`,
          tagX + 10,
          tagY + 45
        );
        ctx.restore();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [
    layers,
    targetNode,
    rootNode.size_bytes,
    size,
    autoOrbit,
    replaySeed,
    layerSpacing,
    colorMode,
    selectedPaths,
  ]);

  const hitTest3D = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const bounds = canvas.getBoundingClientRect();
    const mx = clientX - bounds.left;
    const my = clientY - bounds.top;

    // Iterate front-to-back (last rendered is closest/topmost)
    const polys = hitPolysRef.current;
    for (let i = polys.length - 1; i >= 0; i--) {
      const poly = polys[i];
      if (pointInQuad(mx, my, poly.pts)) {
        return { ...poly, mx, my };
      }
    }
    return null;
  }, []);

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    camRef.current.dragging = true;
    camRef.current.dragMoved = false;
    camRef.current.animatingPreset = false;
    camRef.current.downX = e.clientX;
    camRef.current.downY = e.clientY;
    camRef.current.lastX = e.clientX;
    camRef.current.lastY = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (camRef.current.dragging) {
      const dx = e.clientX - camRef.current.lastX;
      const dy = e.clientY - camRef.current.lastY;
      if (
        Math.hypot(e.clientX - camRef.current.downX, e.clientY - camRef.current.downY) > 4
      ) {
        camRef.current.dragMoved = true;
      }
      camRef.current.lastX = e.clientX;
      camRef.current.lastY = e.clientY;
      camRef.current.yaw += dx * 0.0085;
      camRef.current.pitch = Math.max(0.12, Math.min(1.25, camRef.current.pitch + dy * 0.0075));
      setHoveredTile(null);
      hoveredPathRef.current = null;
      return;
    }

    const hit = hitTest3D(e.clientX, e.clientY);
    if (hit) {
      hoveredPathRef.current = hit.node.path;
      setHoveredTile({
        node: hit.node,
        level: hit.level,
        layerName: hit.layerName,
        sharePct: hit.sharePct,
        mx: hit.mx,
        my: hit.my,
      });
    } else {
      hoveredPathRef.current = null;
      setHoveredTile(null);
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasClick = !camRef.current.dragMoved;
    camRef.current.dragging = false;
    if (wasClick) {
      const hit = hitTest3D(e.clientX, e.clientY);
      if (hit) {
        onSelectTargetPath?.(hit.node.path);
        setReplaySeed((s) => s + 1);
      }
    }
  };

  const onWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    camRef.current.animatingPreset = false;
    camRef.current.zoom = Math.max(0.65, Math.min(1.85, camRef.current.zoom - e.deltaY * 0.0008));
  };

  return (
    <div className="space-y-3">
      {/* Top 3D Control Deck: Path + Camera Presets + Explode + Color Mode */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-surface-raised border border-border px-3.5 py-2.5 rounded-input text-xs">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Compass className="w-3.5 h-3.5 text-accent shrink-0" />
          <span className="font-bold text-text shrink-0">3D Trail:</span>
          <span className="font-mono text-[11px] text-text-muted truncate">
            {targetNode.path || rootNode.path}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {/* Camera Presets */}
          <div className="flex items-center gap-1 p-0.5 rounded-lg glass-track">
            <button
              type="button"
              onClick={() => applyCameraPreset(-0.56, 0.48, 1.02)}
              className="px-2 py-0.5 rounded-md text-[10.5px] font-semibold text-text hover:text-accent cursor-pointer"
            >
              Isometric
            </button>
            <button
              type="button"
              onClick={() => applyCameraPreset(0, 0.22, 1.08)}
              className="px-2 py-0.5 rounded-md text-[10.5px] font-semibold text-text hover:text-accent cursor-pointer"
            >
              Cutaway
            </button>
            <button
              type="button"
              onClick={() => applyCameraPreset(-0.15, 1.12, 1.04)}
              className="px-2 py-0.5 rounded-md text-[10.5px] font-semibold text-text hover:text-accent cursor-pointer"
            >
              Aerial
            </button>
          </div>

          {/* Explode Layer Spacing Slider */}
          <label className="flex items-center gap-1.5 px-2 py-1 rounded-lg glass-track text-[10.5px] text-text-muted">
            <Maximize2 className="w-3 h-3 text-accent" />
            <span>Spread</span>
            <input
              type="range"
              min={0.55}
              max={1.45}
              step={0.05}
              value={layerSpacing}
              onChange={(e) => setLayerSpacing(parseFloat(e.target.value))}
              className="w-16 accent-[#006D77] cursor-pointer"
            />
          </label>

          {/* Palette Mode */}
          <button
            type="button"
            onClick={() =>
              setColorMode((m) => (m === 'folder' ? 'category' : m === 'category' ? 'age' : 'folder'))
            }
            className="flex items-center gap-1 px-2.5 py-1 rounded-input glass-btn text-text font-semibold cursor-pointer"
            title="Cycle color mode: By Folder / By Type / By Age"
          >
            <Palette className="w-3 h-3 text-accent" />
            <span>{colorMode === 'folder' ? 'Folder' : colorMode === 'category' ? 'Type' : 'Age'}</span>
          </button>

          <button
            type="button"
            onClick={() => setReplaySeed((s) => s + 1)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-input glass-btn text-text font-semibold cursor-pointer"
          >
            <RotateCcw className="w-3 h-3 text-accent" />
            <span>Replay</span>
          </button>

          <button
            type="button"
            onClick={() => setAutoOrbit((o) => !o)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-input glass-btn text-text font-semibold cursor-pointer"
          >
            {autoOrbit ? (
              <Pause className="w-3 h-3 text-warning" />
            ) : (
              <Play className="w-3 h-3 text-success" />
            )}
            <span>{autoOrbit ? 'Orbiting' : 'Orbit'}</span>
          </button>
        </div>
      </div>

      {/* 3D Interactive Canvas Viewport */}
      <div
        ref={containerRef}
        className="w-full rounded-card border border-border bg-bg overflow-hidden relative shadow-xl"
        style={{ height: size.height }}
      >
        <canvas
          ref={canvasRef}
          style={{ width: size.width, height: size.height }}
          className={`block select-none ${
            hoveredTile ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
          }`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={() => {
            camRef.current.dragging = false;
            hoveredPathRef.current = null;
            setHoveredTile(null);
          }}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
        />

        {/* Floating Interactive 3D Tile Tooltip */}
        {hoveredTile && (
          <div
            className="absolute z-20 pointer-events-none bg-[#212529]/95 backdrop-blur-md border border-[#ADB5BD]/45 px-3 py-2.5 rounded-card shadow-2xl text-xs space-y-1 max-w-[290px]"
            style={{
              left: Math.min(hoveredTile.mx + 14, Math.max(12, size.width - 300)),
              top: Math.min(hoveredTile.my + 14, Math.max(12, size.height - 135)),
            }}
          >
            <div className="flex items-center justify-between gap-2 text-[10px] font-mono font-bold text-[#83C5BE]">
              <span>LEVEL 0{hoveredTile.level} · {hoveredTile.layerName}</span>
              <span>{hoveredTile.sharePct}% of layer</span>
            </div>
            <div className="font-bold text-white flex items-center gap-1.5">
              {hoveredTile.node.is_dir ? (
                <Folder className="w-3.5 h-3.5 text-[#FFBA08] shrink-0" />
              ) : (
                <FileText className="w-3.5 h-3.5 text-[#FFDDD2] shrink-0" />
              )}
              <span className="truncate">{hoveredTile.node.name}</span>
            </div>
            <div className="font-mono text-[10px] text-[#ADB5BD] truncate">
              {hoveredTile.node.path}
            </div>
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10 text-[11px]">
              <span className="font-mono font-bold text-[#FFBA08]">
                {formatBytes(hoveredTile.node.size_bytes)} on disk
              </span>
              <span className="text-[#DEE2E6]">
                {hoveredTile.node.age_days > 0 ? `${hoveredTile.node.age_days}d old` : 'Recent'}
              </span>
            </div>
            <div className="text-[10px] text-[#83C5BE] font-semibold">
              Click 3D prism to trace this path
            </div>
          </div>
        )}

        <div className="absolute bottom-3 left-3.5 pointer-events-none px-3 py-1 rounded-full bg-[#212529]/85 backdrop-blur-sm border border-[#ADB5BD]/30 text-[10px] text-[#F8F9FA]">
          Click any 3D tile to trace · Drag to orbit 360° · Scroll to zoom · {layers.length} extruded{' '}
          {layers.length === 1 ? 'layer' : 'layers'}
        </div>

        {/* Direct Target Action Dock (Bottom-Right Overlay) */}
        {targetNode && targetNode.path && (
          <div className="absolute bottom-3 right-3.5 flex flex-wrap items-center gap-1.5 bg-[#212529]/92 backdrop-blur-md border border-[#ADB5BD]/35 p-1.5 rounded-input text-[11px]">
            {!targetNode.is_dir && onPreviewFile && (
              <button
                type="button"
                onClick={() => onPreviewFile(targetNode.path)}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#495057] hover:bg-[#5A6268] text-white cursor-pointer"
              >
                <Eye className="w-3 h-3 text-[#83C5BE]" />
                <span>Preview</span>
              </button>
            )}
            {!targetNode.is_dir && !targetNode.is_protected && onShrinkFile && (
              <button
                type="button"
                onClick={() => onShrinkFile(targetNode.path)}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#344E41] hover:opacity-90 text-white cursor-pointer"
              >
                <Archive className="w-3 h-3" />
                <span>Shrink</span>
              </button>
            )}
            {targetNode.is_dir && !targetNode.is_protected && onFreezeFolder && (
              <button
                type="button"
                onClick={() => onFreezeFolder(targetNode.path)}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#006D77] hover:opacity-90 text-white cursor-pointer"
              >
                <Snowflake className="w-3 h-3" />
                <span>Freeze</span>
              </button>
            )}
            {!targetNode.is_protected && onToggleTrash && (
              <button
                type="button"
                onClick={() => onToggleTrash(targetNode)}
                className={`flex items-center gap-1 px-2.5 py-1 rounded cursor-pointer ${
                  selectedPaths.has(targetNode.path)
                    ? 'bg-[#FFBA08] text-[#1F1700] font-semibold'
                    : 'bg-[#9D0208] hover:opacity-90 text-white'
                }`}
              >
                <Trash2 className="w-3 h-3" />
                <span>{selectedPaths.has(targetNode.path) ? 'Queued' : 'Trash'}</span>
              </button>
            )}
            {!targetNode.is_protected && onLockPath && (
              <button
                type="button"
                onClick={() => onLockPath(targetNode.path)}
                title="Lock folder permanently (Never Touch)"
                className="p-1.5 rounded bg-[#495057] hover:bg-[#5A6268] text-[#FFBA08] cursor-pointer"
              >
                <Lock className="w-3 h-3" />
              </button>
            )}
            {onRevealPath && (
              <button
                type="button"
                onClick={() => onRevealPath(targetNode.path)}
                title="Open in File Manager"
                className="p-1.5 rounded bg-[#495057] hover:bg-[#5A6268] text-white cursor-pointer"
              >
                <ExternalLink className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Complete Layer-by-Layer Architectural Depth Breakdown */}
      {fullChain.length > 0 && (
        <div className="p-3.5 rounded-card bg-surface border border-border space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-1.5 font-bold text-text">
              <Layers className="w-3.5 h-3.5 text-accent" />
              <span>Depth Breakdown ({fullChain.length} levels)</span>
            </div>
            <span className="text-[11px] text-text-muted">
              Click any level below to focus its 3D slab
            </span>
          </div>

          <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
            {fullChain.map((node, idx) => {
              const parentBytes =
                idx > 0 ? Math.max(1, fullChain[idx - 1].size_bytes) : Math.max(1, node.size_bytes);
              const pctOfParent = Math.max(1, Math.round((node.size_bytes / parentBytes) * 100));
              const isFinal = idx === fullChain.length - 1;
              return (
                <React.Fragment key={node.path || idx}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTargetPath?.(node.path);
                      setReplaySeed((s) => s + 1);
                    }}
                    className={`min-w-[155px] max-w-[200px] p-2.5 rounded-xl border text-left transition-all shrink-0 cursor-pointer ${
                      isFinal
                        ? 'bg-danger/12 border-danger/45'
                        : 'glass-track hover:border-accent/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono font-bold">
                      <span className={isFinal ? 'text-danger' : 'text-accent'}>
                        {isFinal ? 'TARGET' : `LEVEL 0${idx + 1}`}
                      </span>
                      <span className="text-text-muted">{pctOfParent}%</span>
                    </div>
                    <div className="text-xs font-bold text-text truncate mt-0.5 flex items-center gap-1">
                      {node.is_dir ? (
                        <Folder className="w-3 h-3 text-accent shrink-0" />
                      ) : (
                        <FileText className="w-3 h-3 text-warning shrink-0" />
                      )}
                      <span className="truncate">{node.name}</span>
                    </div>
                    <div className="text-[10.5px] font-mono text-text-muted mt-0.5">
                      {formatBytes(node.size_bytes)}
                      {node.is_dir && node.children.size > 0 ? ` · ${node.children.size} items` : ''}
                    </div>
                  </button>
                  {idx < fullChain.length - 1 && (
                    <div className="flex items-center text-text-muted shrink-0">
                      <ChevronRight className="w-3.5 h-3.5" />
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>
      )}

      {/* Quick Trace Pills for Largest Items */}
      {topTargets.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap text-[11px]">
          <span className="inline-flex items-center gap-1 text-text-muted font-bold">
            <Sparkles className="w-3.5 h-3.5 text-accent" />
            <span>Trace largest items:</span>
          </span>
          {topTargets.slice(0, 7).map((item) => {
            const name = item.path.replace(/\\/g, '/').split('/').pop() || item.path;
            const active = targetNode.path === item.path.replace(/\\/g, '/').replace(/\/+$/, '');
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => {
                  onSelectTargetPath?.(item.path);
                  setReplaySeed((s) => s + 1);
                }}
                className={`px-2.5 py-1 rounded-full border font-mono transition-colors cursor-pointer ${
                  active
                    ? 'glass-btn-primary font-semibold'
                    : 'glass-btn text-text-muted hover:text-text'
                }`}
              >
                {name.slice(0, 22)} · {formatBytes(item.size_bytes)}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
