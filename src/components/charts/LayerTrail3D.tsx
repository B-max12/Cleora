import React, { useMemo, useRef, useState, useEffect } from 'react';
import type { ScannedEntry, Suggestion } from '../../lib/ipc/types';
import { formatBytes } from '../../lib/format/bytes';
import {
  buildLiquidTree,
  squarifyNodes,
  type LiquidTreeNode,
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
  onRevealPath?: (path: string) => void;
  selectedPaths: Set<string>;
}

interface LayerSlice {
  level: number;
  folder: LiquidTreeNode;
  highlightedChild: LiquidTreeNode | null;
  rects: Array<{ x: number; y: number; w: number; h: number; node: LiquidTreeNode }>;
}

const SLAB_W = 2.6;
const SLAB_D = 1.65;
const LAYER_GAP = 1.05;

export const LayerTrail3D: React.FC<LayerTrail3DProps> = ({
  entries,
  suggestions = [],
  filterConfig,
  targetPath,
  onSelectTargetPath,
  onPreviewFile,
  onToggleTrash,
  onShrinkFile,
  onRevealPath,
  selectedPaths,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 780, height: 500 });
  const [isPaused, setIsPaused] = useState(false);
  const [replaySeed, setReplaySeed] = useState(0);

  // Camera orbit state stored in refs for silky 60fps drag-to-orbit without React re-renders
  const camRef = useRef({
    yaw: -0.58,
    pitch: 0.44,
    zoom: 1.0,
    dragging: false,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setSize({ width: Math.max(320, el.clientWidth), height: 500 });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const rootNode = useMemo(
    () => buildLiquidTree(entries, suggestions, filterConfig),
    [entries, suggestions, filterConfig]
  );

  // Pick top targetable leaf files / largest items for quick switching
  const topTargets = useMemo(() => {
    return [...entries]
      .filter((e) => !e.is_dir && e.size_bytes > 0)
      .sort((a, b) => b.size_bytes - a.size_bytes)
      .slice(0, 8);
  }, [entries]);

  // Resolve target node and build up to 4 stacked folder layers from root -> target
  const { layers, targetNode } = useMemo(() => {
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

    // Build slabs for each directory along the chain (max 4 stacked slabs for legibility)
    const dirChain = chain.filter((n) => n.is_dir && n.children.size > 0);
    const slicedDirs = dirChain.length > 4 ? dirChain.slice(dirChain.length - 4) : dirChain;

    const out: LayerSlice[] = slicedDirs.map((dirNode, idx) => {
      const chainPos = chain.indexOf(dirNode);
      const nextInChain = chainPos >= 0 && chainPos + 1 < chain.length ? chain[chainPos + 1] : null;
      const kids = Array.from(dirNode.children.values())
        .filter((c) => c.size_bytes > 0)
        .sort((a, b) => b.size_bytes - a.size_bytes)
        .slice(0, 20);
      const laidOut = squarifyNodes(kids, 0, 0, SLAB_W, SLAB_D);
      return {
        level: idx + 1,
        folder: dirNode,
        highlightedChild: nextInChain,
        rects: laidOut,
      };
    });

    return { layers: out, targetNode: curr };
  }, [rootNode, targetPath, topTargets]);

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

    const project = (x: number, y: number, z: number) => {
      const { yaw, pitch, zoom } = camRef.current;
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);

      // Rotate around Y (yaw)
      const rx = x * cy - z * sy;
      const rz1 = x * sy + z * cy;
      // Rotate around X (pitch)
      const ry = y * cp - rz1 * sp;
      const rz = y * sp + rz1 * cp;

      const dist = 7.4;
      const scale = (Math.min(size.width, size.height) * 0.92 * zoom) / (dist + rz);
      return {
        sx: size.width * 0.5 + rx * scale,
        sy: size.height * 0.52 + ry * scale,
        depth: rz,
        scale,
      };
    };

    const drawQuad = (
      p1: { sx: number; sy: number },
      p2: { sx: number; sy: number },
      p3: { sx: number; sy: number },
      p4: { sx: number; sy: number }
    ) => {
      ctx.beginPath();
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);
      ctx.lineTo(p3.sx, p3.sy);
      ctx.lineTo(p4.sx, p4.sy);
      ctx.closePath();
    };

    const render = (now: number) => {
      const elapsedSec = (now - startTs) / 1000;
      const animT = isPaused ? 1.0 : Math.min(1, elapsedSec / 1.45);
      const pulse = isPaused ? 0.5 : (Math.sin(now * 0.004) + 1) * 0.5;

      // Subtle atmospheric auto-sway when not dragging
      if (!isPaused && !camRef.current.dragging) {
        camRef.current.yaw = -0.58 + Math.sin(now * 0.00035) * 0.07;
      }

      // Deep editorial obsidian radial background
      const bg = ctx.createRadialGradient(
        size.width * 0.5,
        size.height * 0.45,
        30,
        size.width * 0.5,
        size.height * 0.5,
        size.width * 0.72
      );
      bg.addColorStop(0, '#10192e');
      bg.addColorStop(0.6, '#090e1a');
      bg.addColorStop(1, '#050811');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, size.width, size.height);

      const n = layers.length;
      if (n === 0) {
        ctx.fillStyle = 'rgba(148,163,184,0.8)';
        ctx.font = '500 13px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Run a folder scan to trace large files in 3D.', size.width / 2, size.height / 2);
        return;
      }

      const totalHeight = (n - 1) * LAYER_GAP;
      const veinWaypoints: Array<{ x: number; y: number; z: number; sx: number; sy: number }> = [];

      // Draw from bottom layer up to top layer for clean painter's ordering
      for (let i = n - 1; i >= 0; i--) {
        const layer = layers[i];
        const y = -totalHeight / 2 + i * LAYER_GAP;
        const halfW = SLAB_W / 2;
        const halfD = SLAB_D / 2;

        // Outer translucent frosted glass slab
        const c1 = project(-halfW - 0.08, y, -halfD - 0.08);
        const c2 = project(halfW + 0.08, y, -halfD - 0.08);
        const c3 = project(halfW + 0.08, y, halfD + 0.08);
        const c4 = project(-halfW - 0.08, y, halfD + 0.08);

        // Soft drop shadow beneath slab
        const s1 = project(-halfW - 0.06, y + 0.09, -halfD - 0.06);
        const s2 = project(halfW + 0.06, y + 0.09, -halfD - 0.06);
        const s3 = project(halfW + 0.06, y + 0.09, halfD + 0.06);
        const s4 = project(-halfW - 0.06, y + 0.09, halfD + 0.06);
        drawQuad(s1, s2, s3, s4);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
        ctx.fill();

        // Slab glass body
        drawQuad(c1, c2, c3, c4);
        ctx.fillStyle = 'rgba(20, 31, 56, 0.56)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
        ctx.lineWidth = 1.1;
        ctx.stroke();

        // Draw child tiles inside this layer
        let hitCenter: { x: number; y: number; z: number } | null = null;
        for (const r of layer.rects) {
          const pad = 0.025;
          const x0 = -halfW + r.x + pad;
          const x1 = -halfW + r.x + Math.max(pad * 2, r.w - pad);
          const z0 = -halfD + r.y + pad;
          const z1 = -halfD + r.y + Math.max(pad * 2, r.h - pad);

          const isHit = layer.highlightedChild?.path === r.node.path;
          const q1 = project(x0, y - 0.008, z0);
          const q2 = project(x1, y - 0.008, z0);
          const q3 = project(x1, y - 0.008, z1);
          const q4 = project(x0, y - 0.008, z1);

          drawQuad(q1, q2, q3, q4);
          if (isHit) {
            ctx.fillStyle =
              i === n - 1
                ? 'rgba(244, 63, 94, 0.82)' // Target tile glows crimson-rose
                : 'rgba(56, 189, 248, 0.68)'; // Parent trail tile glows luminous cyan
            ctx.fill();
            ctx.strokeStyle = i === n - 1 ? '#fda4af' : '#bae6fd';
            ctx.lineWidth = 1.8;
            ctx.stroke();

            hitCenter = { x: (x0 + x1) / 2, y: y - 0.01, z: (z0 + z1) / 2 };
          } else {
            ctx.fillStyle = r.node.is_dir
              ? 'rgba(71, 85, 105, 0.34)'
              : 'rgba(99, 102, 241, 0.22)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
            ctx.lineWidth = 0.7;
            ctx.stroke();
          }
        }

        if (!hitCenter) {
          hitCenter = { x: 0, y: y - 0.01, z: 0 };
        }
        const projHit = project(hitCenter.x, hitCenter.y, hitCenter.z);
        veinWaypoints[i] = { ...hitCenter, sx: projHit.sx, sy: projHit.sy };

        // Level badge callout on the left edge of each slab
        const labelAnchor = project(-halfW - 0.2, y, -halfD * 0.15);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.9)';
        ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`LEVEL 0${layer.level}`, labelAnchor.sx - 8, labelAnchor.sy - 4);
        ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
        ctx.font = '600 11.5px Inter, system-ui, sans-serif';
        ctx.fillText(
          `${layer.folder.name.slice(0, 18)} (${formatBytes(layer.folder.size_bytes)})`,
          labelAnchor.sx - 8,
          labelAnchor.sy + 11
        );
      }

      // Draw glowing animated 3D vein piercing from Level 01 down to target tile
      if (veinWaypoints.length >= 2) {
        const segCount = veinWaypoints.length - 1;
        const totalDraw = animT * segCount;

        for (let i = 0; i < segCount; i++) {
          const segProgress = Math.max(0, Math.min(1, totalDraw - i));
          if (segProgress <= 0) continue;

          const a = veinWaypoints[i];
          const b = veinWaypoints[i + 1];
          const ctrlX = (a.sx + b.sx) / 2;
          const ctrlY = (a.sy + b.sy) / 2 + 12;

          // Interpolated endpoint along quadratic Bezier for animated replay reveal
          const t = segProgress;
          const endX = (1 - t) * (1 - t) * a.sx + 2 * (1 - t) * t * ctrlX + t * t * b.sx;
          const endY = (1 - t) * (1 - t) * a.sy + 2 * (1 - t) * t * ctrlY + t * t * b.sy;

          // Outer glow beam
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
          beamGrad.addColorStop(0, '#38bdf8');
          beamGrad.addColorStop(1, '#fb7185');
          ctx.strokeStyle = beamGrad;
          ctx.shadowColor = '#f43f5e';
          ctx.shadowBlur = 14;
          ctx.lineWidth = 3.2;
          ctx.stroke();

          // Inner bright filament
          ctx.strokeStyle = '#fff1f2';
          ctx.lineWidth = 1.1;
          ctx.shadowBlur = 0;
          ctx.stroke();
          ctx.restore();

          // Traveling photon pulse
          if (!isPaused && segProgress >= 0.99) {
            const pt = ((now * 0.0011 + i * 0.31) % 1);
            const px = (1 - pt) * (1 - pt) * a.sx + 2 * (1 - pt) * pt * ctrlX + pt * pt * b.sx;
            const py = (1 - pt) * (1 - pt) * a.sy + 2 * (1 - pt) * pt * ctrlY + pt * pt * b.sy;
            ctx.beginPath();
            ctx.arc(px, py, 3.6, 0, Math.PI * 2);
            ctx.fillStyle = '#ffffff';
            ctx.fill();
          }
        }
      }

      // Draw glowing ripple nodes at each pierced waypoint
      veinWaypoints.forEach((wp, idx) => {
        const isLast = idx === veinWaypoints.length - 1;
        const rBase = isLast ? 6.5 : 4.5;
        ctx.beginPath();
        ctx.arc(wp.sx, wp.sy, rBase + pulse * (isLast ? 8 : 4), 0, Math.PI * 2);
        ctx.strokeStyle = isLast
          ? `rgba(251, 113, 133, ${0.7 - pulse * 0.5})`
          : `rgba(56, 189, 248, ${0.65 - pulse * 0.45})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(wp.sx, wp.sy, rBase * 0.7, 0, Math.PI * 2);
        ctx.fillStyle = isLast ? '#fb7185' : '#38bdf8';
        ctx.fill();
      });

      // Target file callout pill near final waypoint
      const finalWp = veinWaypoints[veinWaypoints.length - 1];
      if (finalWp && targetNode) {
        const tagX = Math.min(finalWp.sx + 18, size.width - 210);
        const tagY = Math.min(finalWp.sy - 10, size.height - 54);
        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.strokeStyle = 'rgba(251, 113, 133, 0.7)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(tagX, tagY, 198, 42, 8);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.fillStyle = '#fda4af';
        ctx.font = '700 11px Inter, system-ui, sans-serif';
        ctx.fillText(targetNode.name.slice(0, 24), tagX + 10, tagY + 17);
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '600 10.5px "JetBrains Mono", ui-monospace, monospace';
        ctx.fillText(formatBytes(targetNode.size_bytes), tagX + 10, tagY + 33);
        ctx.restore();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [layers, targetNode, size, isPaused, replaySeed]);

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    camRef.current.dragging = true;
    camRef.current.lastX = e.clientX;
    camRef.current.lastY = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!camRef.current.dragging) return;
    const dx = e.clientX - camRef.current.lastX;
    const dy = e.clientY - camRef.current.lastY;
    camRef.current.lastX = e.clientX;
    camRef.current.lastY = e.clientY;
    camRef.current.yaw += dx * 0.008;
    camRef.current.pitch = Math.max(0.14, Math.min(1.15, camRef.current.pitch + dy * 0.007));
  };

  const onPointerUp = () => {
    camRef.current.dragging = false;
  };

  const onWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    camRef.current.zoom = Math.max(0.65, Math.min(1.65, camRef.current.zoom - e.deltaY * 0.0008));
  };

  return (
    <div className="space-y-3">
      {/* Top 3D Target Switcher + Camera Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-surface-raised border border-border px-3.5 py-2 rounded-input text-xs">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Compass className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span className="font-semibold text-text shrink-0">Tracing:</span>
          <span className="font-mono text-[11px] text-text-muted truncate">
            {targetNode.path || rootNode.path}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setIsPaused(false);
              setReplaySeed((s) => s + 1);
            }}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-surface border border-border hover:border-accent text-text font-medium cursor-pointer"
          >
            <RotateCcw className="w-3 h-3 text-cyan-400" />
            <span>Replay path</span>
          </button>
          <button
            type="button"
            onClick={() => setIsPaused((p) => !p)}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-surface border border-border hover:border-accent text-text font-medium cursor-pointer"
          >
            {isPaused ? <Play className="w-3 h-3 text-success" /> : <Pause className="w-3 h-3 text-warning" />}
            <span>{isPaused ? 'Resume' : 'Pause'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              camRef.current.yaw = -0.58;
              camRef.current.pitch = 0.44;
              camRef.current.zoom = 1.0;
            }}
            className="px-2.5 py-1 rounded bg-surface border border-border hover:border-accent text-text-muted hover:text-text font-medium cursor-pointer"
          >
            Reset view
          </button>
        </div>
      </div>

      {/* 3D Stacked Canvas */}
      <div
        ref={containerRef}
        className="w-full rounded-card border border-border/80 bg-[#050811] overflow-hidden relative shadow-xl"
        style={{ height: size.height }}
      >
        <canvas
          ref={canvasRef}
          style={{ width: size.width, height: size.height }}
          className="block cursor-grab active:cursor-grabbing select-none"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
        />

        <div className="absolute bottom-3 left-3.5 pointer-events-none px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-sm border border-white/10 text-[10px] text-slate-300">
          Drag to orbit · Scroll to zoom · {layers.length} stacked folder layers
        </div>

        {/* Direct Action Bar overlay bottom-right */}
        {targetNode && targetNode.path && (
          <div className="absolute bottom-3 right-3.5 flex items-center gap-1.5 bg-[#0b1220]/90 backdrop-blur-md border border-white/15 p-1.5 rounded-input text-[11px]">
            {!targetNode.is_dir && onPreviewFile && (
              <button
                type="button"
                onClick={() => onPreviewFile(targetNode.path)}
                className="flex items-center gap-1 px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <Eye className="w-3 h-3 text-cyan-300" />
                <span>Preview</span>
              </button>
            )}
            {!targetNode.is_dir && !targetNode.is_protected && onShrinkFile && (
              <button
                type="button"
                onClick={() => onShrinkFile(targetNode.path)}
                className="flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-200 cursor-pointer"
              >
                <Archive className="w-3 h-3" />
                <span>Shrink</span>
              </button>
            )}
            {!targetNode.is_protected && onToggleTrash && (
              <button
                type="button"
                onClick={() => onToggleTrash(targetNode)}
                className={`flex items-center gap-1 px-2 py-1 rounded cursor-pointer ${
                  selectedPaths.has(targetNode.path)
                    ? 'bg-amber-500/35 text-amber-100'
                    : 'bg-rose-500/20 hover:bg-rose-500/35 text-rose-200'
                }`}
              >
                <Trash2 className="w-3 h-3" />
                <span>{selectedPaths.has(targetNode.path) ? 'Queued' : 'Trash'}</span>
              </button>
            )}
            {onRevealPath && (
              <button
                type="button"
                onClick={() => onRevealPath(targetNode.path)}
                title="Open in File Manager"
                className="p-1 rounded bg-white/10 hover:bg-white/20 text-slate-200 cursor-pointer"
              >
                <ExternalLink className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Quick Trace Pills for Largest Files */}
      {topTargets.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap text-[11px]">
          <span className="text-text-muted font-semibold">Trace largest files:</span>
          {topTargets.slice(0, 6).map((item) => {
            const name = item.path.replace(/\\/g, '/').split('/').pop() || item.path;
            const active = targetNode.path === item.path.replace(/\\/g, '/').replace(/\/+$/, '');
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => {
                  onSelectTargetPath?.(item.path);
                  setIsPaused(false);
                  setReplaySeed((s) => s + 1);
                }}
                className={`px-2.5 py-1 rounded-full border font-mono transition-colors cursor-pointer ${
                  active
                    ? 'bg-accent/20 border-accent text-accent font-semibold'
                    : 'bg-surface border-border text-text-muted hover:text-text hover:border-accent/50'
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
