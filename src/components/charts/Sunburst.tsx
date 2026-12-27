import React, { useMemo, useState } from 'react';
import type { ScannedEntry, Suggestion } from '../../lib/ipc/types';
import { formatBytes } from '../../lib/format/bytes';
import { buildLiquidTree, type LiquidTreeNode, type MapFilterConfig } from './LiquidTreemap';
import { ArrowLeft, Home } from 'lucide-react';

interface SunburstProps {
  entries: ScannedEntry[];
  suggestions?: Suggestion[];
  filterConfig?: MapFilterConfig;
  onSelectPath?: (path: string) => void;
}

const DEFAULT_FILTER: MapFilterConfig = {
  mode: 'all',
  minSizeBytes: 0,
  minAgeDays: 0,
  categories: [],
  searchQuery: '',
};

const GLASS_STOPS: Array<[string, string]> = [
  ['#38bdf8', '#0284c7'],
  ['#a78bfa', '#6d28d9'],
  ['#34d399', '#059669'],
  ['#fb7185', '#e11d48'],
  ['#fbbf24', '#d97706'],
  ['#22d3ee', '#0e7490'],
  ['#f472b6', '#be185d'],
  ['#818cf8', '#4338ca'],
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
 * Glossy Liquid-Glass 2-ring interactive Sunburst storage explorer.
 */
export const Sunburst: React.FC<SunburstProps> = ({
  entries,
  suggestions = [],
  filterConfig = DEFAULT_FILTER,
  onSelectPath,
}) => {
  const [breadcrumbs, setBreadcrumbs] = useState<string[]>([]);
  const [hovered, setHovered] = useState<{
    name: string;
    path: string;
    size: number;
    pct: number;
  } | null>(null);

  const rootNode = useMemo(
    () => buildLiquidTree(entries, suggestions, filterConfig),
    [entries, suggestions, filterConfig]
  );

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
    let items = Array.from(activeNode.children.values())
      .filter((c) => c.size_bytes > 0)
      .sort((a, b) => b.size_bytes - a.size_bytes);
    if (filterConfig.mode === 'matches') {
      items = items.filter((c) => c.matchesFilter);
    }
    items = items.slice(0, 16);

    const total = items.reduce((sum, i) => sum + i.size_bytes, 0) || 1;
    let angle = -Math.PI / 2;
    const out: Array<{
      key: string;
      d: string;
      gradId: string;
      color: string;
      node: LiquidTreeNode;
      pct: number;
      depth: number;
    }> = [];

    items.forEach((child, idx) => {
      const span = (child.size_bytes / total) * Math.PI * 2;
      if (span < 0.015) return;
      const palIdx = idx % GLASS_STOPS.length;
      const gradId = `sunburst-glass-${palIdx}`;
      const color = GLASS_STOPS[palIdx][0];
      out.push({
        key: child.path,
        d: describeArc(200, 200, 74, 134, angle, angle + span - 0.01),
        gradId,
        color,
        node: child,
        pct: Math.round((child.size_bytes / total) * 100),
        depth: 1,
      });

      const grandChildren = Array.from(child.children.values())
        .filter((g) => g.size_bytes > 0)
        .sort((a, b) => b.size_bytes - a.size_bytes)
        .slice(0, 8);
      const gcTotal = grandChildren.reduce((s, g) => s + g.size_bytes, 0) || child.size_bytes;
      let gcAngle = angle;
      for (const gc of grandChildren) {
        const gcSpan = (gc.size_bytes / gcTotal) * span;
        if (gcSpan < 0.02) continue;
        out.push({
          key: gc.path,
          d: describeArc(200, 200, 138, 184, gcAngle, gcAngle + gcSpan - 0.008),
          gradId,
          color,
          node: gc,
          pct: Math.round((gc.size_bytes / total) * 100),
          depth: 2,
        });
        gcAngle += gcSpan;
      }

      angle += span;
    });

    return out;
  }, [activeNode, filterConfig.mode]);

  const handleDrill = (node: LiquidTreeNode) => {
    if (node.is_dir && node.children.size > 0) {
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
          <svg viewBox="0 0 400 400" className="w-full max-w-[380px] h-auto drop-shadow-xl">
            <defs>
              {GLASS_STOPS.map(([light, dark], i) => (
                <radialGradient
                  key={i}
                  id={`sunburst-glass-${i}`}
                  cx="35%"
                  cy="30%"
                  r="75%"
                >
                  <stop offset="0%" stopColor={light} stopOpacity="0.96" />
                  <stop offset="100%" stopColor={dark} stopOpacity="0.88" />
                </radialGradient>
              ))}
              <radialGradient id="sunburst-center-glow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="rgba(56,189,248,0.16)" />
                <stop offset="100%" stopColor="rgba(15,23,42,0.0)" />
              </radialGradient>
            </defs>

            <circle cx="200" cy="200" r="70" fill="url(#sunburst-center-glow)" />

            {arcs.map((a) => (
              <path
                key={a.key}
                d={a.d}
                fill={`url(#${a.gradId})`}
                fillOpacity={a.depth === 1 ? 0.94 : 0.62}
                stroke="rgba(255,255,255,0.22)"
                strokeWidth={a.depth === 1 ? '1.3' : '0.9'}
                className="cursor-pointer hover:brightness-125 transition-all"
                onMouseEnter={() =>
                  setHovered({
                    name: a.node.name,
                    path: a.node.path,
                    size: a.node.size_bytes,
                    pct: a.pct,
                  })
                }
                onMouseLeave={() => setHovered(null)}
                onClick={() => handleDrill(a.node)}
              />
            ))}
            <text x="200" y="192" textAnchor="middle" className="fill-text text-sm font-bold">
              {formatBytes(hovered ? hovered.size : activeNode.size_bytes)}
            </text>
            <text x="200" y="212" textAnchor="middle" className="fill-text-muted text-[11px]">
              {(hovered ? hovered.name : activeNode.name).slice(0, 22)}
            </text>
            {hovered && (
              <text
                x="200"
                y="228"
                textAnchor="middle"
                className="fill-accent text-[11px] font-semibold"
              >
                {hovered.pct}% of view
              </text>
            )}
          </svg>
        </div>

        <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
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
                  {formatBytes(a.node.size_bytes)} ({a.pct}%)
                </span>
              </button>
            ))}
        </div>
      </div>
    </div>
  );
};
