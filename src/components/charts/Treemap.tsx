import React, { useState, useMemo, useRef, useEffect } from 'react';
import type { ScannedEntry, Suggestion } from '../../lib/ipc/types';
import { formatBytes } from '../../lib/format/bytes';
import { Folder, ChevronRight, Home, ArrowLeft } from 'lucide-react';

interface TreeNode {
  name: string;
  path: string;
  is_dir: boolean;
  is_protected: boolean;
  size_bytes: number;
  category: 'cache' | 'duplicate' | 'protected' | 'media' | 'general';
  children: Map<string, TreeNode>;
}

interface TreemapProps {
  entries: ScannedEntry[];
  suggestions?: Suggestion[];
  onSelectPath?: (path: string) => void;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  node: TreeNode;
}

// Squarified treemap layout algorithm
function squarify(
  nodes: TreeNode[],
  x: number,
  y: number,
  w: number,
  h: number
): Rect[] {
  if (nodes.length === 0 || w <= 0 || h <= 0) return [];

  const total = nodes.reduce((sum, n) => sum + Math.max(1, n.size_bytes), 0);
  const rects: Rect[] = [];

  let curX = x;
  let curY = y;
  let remainingW = w;
  let remainingH = h;
  let remainingNodes = [...nodes].sort((a, b) => b.size_bytes - a.size_bytes);
  let remainingTotal = total;

  while (remainingNodes.length > 0 && remainingW > 0 && remainingH > 0) {
    const isHorizontal = remainingW >= remainingH;
    const side = isHorizontal ? remainingH : remainingW;
    const otherSide = isHorizontal ? remainingW : remainingH;

    let row = [remainingNodes[0]];
    let rowSum = Math.max(1, remainingNodes[0].size_bytes);
    let bestRatio = worstAspectRatio(row, rowSum, side, remainingTotal, otherSide);

    let i = 1;
    while (i < remainingNodes.length) {
      const nextNode = remainingNodes[i];
      const nextRow = [...row, nextNode];
      const nextRowSum = rowSum + Math.max(1, nextNode.size_bytes);
      const nextRatio = worstAspectRatio(nextRow, nextRowSum, side, remainingTotal, otherSide);

      if (nextRatio <= bestRatio) {
        row = nextRow;
        rowSum = nextRowSum;
        bestRatio = nextRatio;
        i++;
      } else {
        break;
      }
    }

    // Lay out the current row using exact remaining total & remaining extent
    const rowThickness = Math.max(1, (rowSum / Math.max(1, remainingTotal)) * otherSide);

    let offset = 0;
    for (const node of row) {
      const nodeFraction = Math.max(1, node.size_bytes) / rowSum;
      const nodeLength = Math.max(1, nodeFraction * side);

      if (isHorizontal) {
        rects.push({
          x: curX,
          y: curY + offset,
          w: Math.min(rowThickness, remainingW),
          h: Math.min(nodeLength, remainingH - offset),
          node,
        });
      } else {
        rects.push({
          x: curX + offset,
          y: curY,
          w: Math.min(nodeLength, remainingW - offset),
          h: Math.min(rowThickness, remainingH),
          node,
        });
      }
      offset += nodeLength;
    }

    if (isHorizontal) {
      curX += rowThickness;
      remainingW = Math.max(0, remainingW - rowThickness);
    } else {
      curY += rowThickness;
      remainingH = Math.max(0, remainingH - rowThickness);
    }

    remainingTotal = Math.max(1, remainingTotal - rowSum);
    remainingNodes = remainingNodes.slice(row.length);
  }

  return rects;
}

function worstAspectRatio(
  row: TreeNode[],
  rowSum: number,
  side: number,
  remainingTotal: number,
  otherSide: number
): number {
  if (row.length === 0 || rowSum === 0 || side <= 0 || otherSide <= 0 || remainingTotal <= 0) {
    return Infinity;
  }
  const thickness = (rowSum / remainingTotal) * otherSide;
  if (thickness <= 0) return Infinity;
  let maxRatio = 0;
  for (const node of row) {
    const fraction = Math.max(1, node.size_bytes) / rowSum;
    const length = fraction * side;
    if (length <= 0) continue;
    const ratio = Math.max(length / thickness, thickness / length);
    if (ratio > maxRatio) maxRatio = ratio;
  }
  return maxRatio;
}

function getNodeColor(category: TreeNode['category'], isDir: boolean): string {
  switch (category) {
    case 'cache':
      return 'oklch(0.60 0.18 290)'; // purple/violet
    case 'duplicate':
      return 'oklch(0.70 0.16 55)'; // amber/orange
    case 'protected':
      return 'oklch(0.58 0.20 25)'; // danger/rose
    case 'media':
      return 'oklch(0.65 0.15 220)'; // cyan/blue
    default:
      return isDir ? 'oklch(0.45 0.05 240)' : 'oklch(0.35 0.03 240)';
  }
}

export const Treemap: React.FC<TreemapProps> = ({ entries, suggestions = [], onSelectPath }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 800, height: 480 });
  const [hoveredRect, setHoveredRect] = useState<Rect | null>(null);
  const [currentPathSegments, setCurrentPathSegments] = useState<string[]>([]);

  // Track container dimensions on resize
  useEffect(() => {
    if (!containerRef.current) return;
    const updateSize = () => {
      if (containerRef.current) {
        setDimensions({
          width: containerRef.current.clientWidth || 800,
          height: 480,
        });
      }
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  // Build tree from flat entries
  const root = useMemo(() => {
    const rootNode: TreeNode = {
      name: 'Root',
      path: '',
      is_dir: true,
      is_protected: false,
      size_bytes: 0,
      category: 'general',
      children: new Map(),
    };

    const cachePaths = new Set(suggestions.map((s) => s.path));

    for (const entry of entries) {
      const normalized = entry.path.replace(/\\/g, '/');
      const parts = normalized.split('/').filter(Boolean);

      let current = rootNode;
      let accumPath = '';

      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        accumPath += (accumPath ? '/' : (normalized.startsWith('/') ? '/' : '')) + part;
        const isLeaf = i === parts.length - 1;

        if (!current.children.has(part)) {
          let category: TreeNode['category'] = 'general';
          if (entry.is_protected) category = 'protected';
          else if (cachePaths.has(accumPath)) category = 'cache';

          current.children.set(part, {
            name: part,
            path: accumPath,
            is_dir: isLeaf ? entry.is_dir : true,
            is_protected: entry.is_protected,
            size_bytes: 0,
            category,
            children: new Map(),
          });
        }

        const child = current.children.get(part)!;
        if (isLeaf) {
          child.size_bytes = entry.size_bytes;
        }
        current = child;
      }
    }

    // Recursive size rollup (avoids double-counting pre-rolled directories while honoring < 1 MB folded totals)
    function calculateTotalSize(node: TreeNode): number {
      if (node.children.size === 0) {
        return node.size_bytes;
      }
      let childSum = 0;
      for (const child of node.children.values()) {
        childSum += calculateTotalSize(child);
      }
      node.size_bytes = node.is_dir ? Math.max(node.size_bytes, childSum) : node.size_bytes;
      return node.size_bytes;
    }
    calculateTotalSize(rootNode);

    return rootNode;
  }, [entries, suggestions]);

  // Find currently zoomed node
  const activeNode = useMemo(() => {
    let current = root;
    for (const segment of currentPathSegments) {
      const child = current.children.get(segment);
      if (child) {
        current = child;
      } else {
        break;
      }
    }
    return current;
  }, [root, currentPathSegments]);

  // Generate rects for active node's children
  const rects = useMemo(() => {
    const childrenList = Array.from(activeNode.children.values()).filter((c) => c.size_bytes > 0);
    return squarify(childrenList, 0, 0, dimensions.width, dimensions.height);
  }, [activeNode, dimensions]);

  const handleZoomIn = (node: TreeNode) => {
    if (node.is_dir && node.children.size > 0) {
      setCurrentPathSegments((prev) => [...prev, node.name]);
      if (onSelectPath) onSelectPath(node.path);
    }
  };

  const handleZoomOut = () => {
    setCurrentPathSegments((prev) => prev.slice(0, -1));
  };

  const handleBreadcrumbClick = (index: number) => {
    setCurrentPathSegments((prev) => prev.slice(0, index));
  };

  return (
    <div className="space-y-3">
      {/* Breadcrumb Navigation Header */}
      <div className="flex items-center justify-between bg-surface-raised border border-border px-4 py-2 rounded-input text-xs">
        <div className="flex items-center gap-1.5 flex-wrap truncate">
          <button
            onClick={() => setCurrentPathSegments([])}
            className="flex items-center gap-1 text-text-muted hover:text-accent font-medium transition-colors"
          >
            <Home className="w-3.5 h-3.5" />
            <span>Root</span>
          </button>

          {currentPathSegments.map((segment, idx) => (
            <React.Fragment key={idx}>
              <ChevronRight className="w-3 h-3 text-text-muted shrink-0" />
              <button
                onClick={() => handleBreadcrumbClick(idx + 1)}
                className={`truncate max-w-[140px] hover:text-accent transition-colors ${
                  idx === currentPathSegments.length - 1
                    ? 'text-text font-bold'
                    : 'text-text-muted font-medium'
                }`}
              >
                {segment}
              </button>
            </React.Fragment>
          ))}
        </div>

        <div className="flex items-center gap-3 shrink-0 text-text-muted">
          <span>{formatBytes(activeNode.size_bytes)}</span>
          {currentPathSegments.length > 0 && (
            <button
              onClick={handleZoomOut}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-surface hover:bg-border text-text font-medium transition-colors"
            >
              <ArrowLeft className="w-3 h-3" />
              <span>Back</span>
            </button>
          )}
        </div>
      </div>

      {/* Treemap SVG Canvas */}
      <div
        ref={containerRef}
        className="w-full rounded-card border border-border bg-surface overflow-hidden relative"
        style={{ height: dimensions.height }}
      >
        <svg
          width={dimensions.width}
          height={dimensions.height}
          className="select-none cursor-pointer"
        >
          {rects.map((rect, idx) => {
            const isHovered = hoveredRect?.node.path === rect.node.path;
            const bg = getNodeColor(rect.node.category, rect.node.is_dir);

            return (
              <g
                key={idx}
                onClick={() => handleZoomIn(rect.node)}
                onMouseEnter={() => setHoveredRect(rect)}
                onMouseLeave={() => setHoveredRect(null)}
              >
                <rect
                  x={rect.x + 1}
                  y={rect.y + 1}
                  width={Math.max(0, rect.w - 2)}
                  height={Math.max(0, rect.h - 2)}
                  fill={bg}
                  rx={4}
                  stroke={isHovered ? 'var(--color-accent)' : 'rgba(255,255,255,0.08)'}
                  strokeWidth={isHovered ? 2 : 1}
                  style={{
                    opacity: isHovered ? 1 : 0.88,
                    transition: 'opacity 0.15s ease, stroke-width 0.15s ease',
                  }}
                />

                {/* Label inside rectangle if large enough */}
                {rect.w > 45 && rect.h > 24 && (
                  <foreignObject
                    x={rect.x + 4}
                    y={rect.y + 4}
                    width={rect.w - 8}
                    height={rect.h - 8}
                    className="pointer-events-none overflow-hidden"
                  >
                    <div className="text-[11px] font-medium text-white truncate flex items-center gap-1 drop-shadow-sm">
                      {rect.node.is_dir && <Folder className="w-3 h-3 shrink-0 opacity-80" />}
                      <span className="truncate">{rect.node.name}</span>
                    </div>
                    {rect.h > 42 && (
                      <div className="text-[10px] text-white/80 font-mono drop-shadow-sm">
                        {formatBytes(rect.node.size_bytes)}
                      </div>
                    )}
                  </foreignObject>
                )}
              </g>
            );
          })}
        </svg>

        {/* Hover Tooltip Overlay */}
        {hoveredRect && (
          <div
            className="absolute z-20 pointer-events-none bg-surface-raised/95 backdrop-blur-sm border border-border px-3 py-2 rounded-card shadow-lg text-xs space-y-1 transition-transform"
            style={{
              left: Math.min(hoveredRect.x + 10, dimensions.width - 240),
              top: Math.min(hoveredRect.y + 10, dimensions.height - 90),
            }}
          >
            <div className="font-semibold text-text flex items-center gap-1.5">
              {hoveredRect.node.is_dir && <Folder className="w-3.5 h-3.5 text-accent" />}
              <span className="truncate max-w-[200px]">{hoveredRect.node.name}</span>
            </div>
            <div className="font-mono text-[11px] text-text-muted truncate max-w-[220px]">
              {hoveredRect.node.path}
            </div>
            <div className="flex items-center justify-between text-[11px] pt-1 border-t border-border/60">
              <span className="font-semibold text-accent">
                {formatBytes(hoveredRect.node.size_bytes)}
              </span>
              <span className="text-text-muted capitalize">
                {hoveredRect.node.is_dir ? `${hoveredRect.node.children.size} items` : 'File'}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Color Legend */}
      <div className="flex items-center gap-4 text-xs text-text-muted flex-wrap px-1">
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded" style={{ backgroundColor: 'oklch(0.60 0.18 290)' }} />
          <span>Dev Caches</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded" style={{ backgroundColor: 'oklch(0.70 0.16 55)' }} />
          <span>Duplicates</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded" style={{ backgroundColor: 'oklch(0.58 0.20 25)' }} />
          <span>Protected System</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded" style={{ backgroundColor: 'oklch(0.45 0.05 240)' }} />
          <span>Directories</span>
        </div>
      </div>
    </div>
  );
};

