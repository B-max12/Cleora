import React, { useMemo, useState } from 'react';
import type { ScannedEntry } from '../../lib/ipc/types';
import { formatBytes } from '../../lib/format/bytes';
import { ArrowLeft, Home } from 'lucide-react';

interface SunburstProps {
  entries: ScannedEntry[];
  onSelectPath?: (path: string) => void;
}

interface TreeNode {
  name: string;
  path: string;
  size: number;
  isDir: boolean;
  children: Map<string, TreeNode>;
}

const PALETTE = [
  'oklch(0.65 0.19 250)',
  'oklch(0.66 0.17 155)',
  'oklch(0.72 0.17 70)',
  'oklch(0.64 0.20 25)',
  'oklch(0.65 0.18 300)',
  'oklch(0.68 0.15 200)',
  'oklch(0.70 0.16 115)',
  'oklch(0.63 0.19 345)',
];

function polarToCartesian(cx: number, cy: number, r: number, angleRad: number) {
  return { x: cx + r * Math.cos(angleRad), y: cy + r * Math.sin(angleRad) };
}

function describeArc(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  startAngle: number,
  endAngle: number
) {
  const clampedEnd = Math.min(endAngle, startAngle + Math.PI * 1.999);
  const p1 = polarToCartesian(cx, cy, outerR, startAngle);
  const p2 = polarToCartesian(cx, cy, outerR, clampedEnd);
  const p3 = polarToCartesian(cx, cy, innerR, clampedEnd);
  const p4 = polarToCartesian(cx, cy, innerR, startAngle);
  const largeArc = clampedEnd - startAngle > Math.PI ? 1 : 0;
  return [
    `M ${p1.x} ${p1.y}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${p2.x} ${p2.y}`,
    `L ${p3.x} ${p3.y}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${p4.x} ${p4.y}`,
    'Z',
  ].join(' ');
}

/**
 * DaisyDisk-style interactive 2-ring radial Sunburst storage explorer.
 */
export const Sunburst: React.FC<SunburstProps> = ({ entries, onSelectPath }) => {
  const [breadcrumbs, setBreadcrumbs] = useState<string[]>([]);
  const [hovered, setHovered] = useState<{ name: string; path: string; size: number; pct: number } | null>(null);

  const rootNode = useMemo(() => {
    const root: TreeNode = { name: 'Root', path: '', size: 0, isDir: true, children: new Map() };
    if (entries.length === 0) return root;

    const sorted = [...entries].sort((a, b) => a.path.length - b.path.length);
    const basePath = sorted[0].path.replace(/\\/g, '/').replace(/\/$/, '');
    root.path = basePath;
    root.name = basePath.split('/').pop() || basePath || 'Root';

    for (const entry of entries) {
      if (entry.is_dir || entry.size_bytes <= 0) continue;
      const norm = entry.path.replace(/\\/g, '/');
      const rel = norm.startsWith(basePath) ? norm.slice(basePath.length).replace(/^\//, '') : norm;
      const parts = rel.split('/').filter(Boolean);
      let curr = root;
      curr.size += entry.size_bytes;
      let accPath = basePath;
      for (let i = 0; i < parts.length; i++) {
        const seg = parts[i];
        accPath = `${accPath}/${seg}`;
        const isLast = i === parts.length - 1;
        let child = curr.children.get(seg);
        if (!child) {
          child = { name: seg, path: accPath, size: 0, isDir: !isLast, children: new Map() };
          curr.children.set(seg, child);
        }
        child.size += entry.size_bytes;
        curr = child;
      }
    }
    return root;
  }, [entries]);

  const activeNode = useMemo(() => {
    let curr = rootNode;
    for (const seg of breadcrumbs) {
      const next = curr.children.get(seg);
      if (!next) break;
      curr = next;
    }
    return curr;
  }, [rootNode, breadcrumbs]);

  const arcs = useMemo(() => {
    const items = Array.from(activeNode.children.values())
      .filter((c) => c.size > 0)
      .sort((a, b) => b.size - a.size)
      .slice(0, 16);
    const total = items.reduce((sum, i) => sum + i.size, 0) || 1;
    let angle = -Math.PI / 2;
    const out: Array<{
      key: string;
      d: string;
      color: string;
      node: TreeNode;
      pct: number;
      depth: number;
    }> = [];

    items.forEach((child, idx) => {
      const span = (child.size / total) * Math.PI * 2;
      if (span < 0.015) return;
      const color = PALETTE[idx % PALETTE.length];
      out.push({
        key: child.path,
        d: describeArc(200, 200, 74, 132, angle, angle + span - 0.008),
        color,
        node: child,
        pct: Math.round((child.size / total) * 100),
        depth: 1,
      });

      // Outer ring for children
      const grandChildren = Array.from(child.children.values())
        .filter((g) => g.size > 0)
        .sort((a, b) => b.size - a.size)
        .slice(0, 8);
      const gcTotal = grandChildren.reduce((s, g) => s + g.size, 0) || child.size;
      let gcAngle = angle;
      for (const gc of grandChildren) {
        const gcSpan = (gc.size / gcTotal) * span;
        if (gcSpan < 0.02) continue;
        out.push({
          key: gc.path,
          d: describeArc(200, 200, 136, 182, gcAngle, gcAngle + gcSpan - 0.006),
          color,
          node: gc,
          pct: Math.round((gc.size / total) * 100),
          depth: 2,
        });
        gcAngle += gcSpan;
      }

      angle += span;
    });

    return out;
  }, [activeNode]);

  const handleDrill = (node: TreeNode) => {
    if (node.isDir && node.children.size > 0) {
      const base = activeNode.path.replace(/\/$/, '');
      const rel = node.path.startsWith(base)
        ? node.path.slice(base.length).replace(/^\//, '').split('/').filter(Boolean)
        : [node.name];
      setBreadcrumbs((prev) => [...prev, ...rel]);
    }
    onSelectPath?.(node.path);
  };

  return (
    <div className="p-5 rounded-card bg-surface border border-border space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setBreadcrumbs([])}
            className="flex items-center gap-1 px-2 py-1 rounded bg-surface-raised border border-border hover:bg-border text-text cursor-pointer"
          >
            <Home className="w-3 h-3 text-accent" />
            <span>{rootNode.name}</span>
          </button>
          {breadcrumbs.map((seg, idx) => (
            <button
              key={`${seg}-${idx}`}
              type="button"
              onClick={() => setBreadcrumbs(breadcrumbs.slice(0, idx + 1))}
              className="px-2 py-1 rounded bg-surface-raised border border-border hover:bg-border text-text cursor-pointer"
            >
              / {seg}
            </button>
          ))}
        </div>
        {breadcrumbs.length > 0 && (
          <button
            type="button"
            onClick={() => setBreadcrumbs((p) => p.slice(0, -1))}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-surface-raised border border-border hover:bg-border text-text cursor-pointer"
          >
            <ArrowLeft className="w-3 h-3" />
            <span>Back</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
        <div className="flex justify-center">
          <svg viewBox="0 0 400 400" className="w-full max-w-[360px] h-auto">
            {arcs.map((a) => (
              <path
                key={a.key}
                d={a.d}
                fill={a.color}
                fillOpacity={a.depth === 1 ? 0.9 : 0.55}
                stroke="var(--bg)"
                strokeWidth="1.5"
                className="cursor-pointer hover:opacity-100 transition-opacity"
                onMouseEnter={() =>
                  setHovered({ name: a.node.name, path: a.node.path, size: a.node.size, pct: a.pct })
                }
                onMouseLeave={() => setHovered(null)}
                onClick={() => handleDrill(a.node)}
              />
            ))}
            <text x="200" y="192" textAnchor="middle" className="fill-text text-sm font-bold">
              {formatBytes(hovered ? hovered.size : activeNode.size)}
            </text>
            <text x="200" y="212" textAnchor="middle" className="fill-text-muted text-[11px]">
              {(hovered ? hovered.name : activeNode.name).slice(0, 22)}
            </text>
            {hovered && (
              <text x="200" y="228" textAnchor="middle" className="fill-accent text-[11px] font-semibold">
                {hovered.pct}% of view
              </text>
            )}
          </svg>
        </div>

        <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
            Top Segments (Click to drill in)
          </div>
          {arcs
            .filter((a) => a.depth === 1)
            .map((a) => (
              <button
                key={a.key}
                type="button"
                onClick={() => handleDrill(a.node)}
                className="w-full p-2.5 rounded-input bg-surface-raised border border-border hover:border-accent/50 flex items-center justify-between gap-2 text-xs text-left cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: a.color }}
                  />
                  <span className="truncate font-medium text-text">{a.node.name}</span>
                </div>
                <span className="font-mono font-semibold text-text-muted shrink-0">
                  {formatBytes(a.node.size)} ({a.pct}%)
                </span>
              </button>
            ))}
        </div>
      </div>
    </div>
  );
};
