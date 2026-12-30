(() => {
  'use strict';

  const GB = 1_073_741_824;
  const MB = 1_048_576;

  function fmtBytes(bytes) {
    if (bytes >= GB) return `${(bytes / GB).toFixed(2)} GB`;
    if (bytes >= MB) return `${(bytes / MB).toFixed(0)} MB`;
    return `${(bytes / 1024).toFixed(0)} KB`;
  }

  // Sample developer workstation tree for interactive browser demo
  const SAMPLE_ROOT = {
    name: 'workstation',
    path: '/home/dev',
    isDir: true,
    cat: 'general',
    ageDays: 2,
    children: [
      {
        name: 'Projects',
        path: '/home/dev/Projects',
        isDir: true,
        cat: 'cache',
        ageDays: 4,
        children: [
          {
            name: 'cleora-app',
            path: '/home/dev/Projects/cleora-app',
            isDir: true,
            cat: 'cache',
            ageDays: 4,
            children: [
              {
                name: 'target',
                path: '/home/dev/Projects/cleora-app/target',
                isDir: true,
                cat: 'cache',
                ageDays: 96,
                children: [
                  { name: 'debug_deps.rlib', path: '/home/dev/Projects/cleora-app/target/debug_deps.rlib', isDir: false, size: 2.85 * GB, cat: 'cache', ageDays: 96 },
                  { name: 'release_incremental.bin', path: '/home/dev/Projects/cleora-app/target/release_incremental.bin', isDir: false, size: 1.92 * GB, cat: 'cache', ageDays: 96 },
                ],
              },
              { name: 'node_modules', path: '/home/dev/Projects/cleora-app/node_modules', isDir: true, size: 1.18 * GB, cat: 'cache', ageDays: 14, children: [] },
            ],
          },
          {
            name: 'saas-web',
            path: '/home/dev/Projects/saas-web',
            isDir: true,
            cat: 'cache',
            ageDays: 145,
            children: [
              { name: '.next', path: '/home/dev/Projects/saas-web/.next', isDir: true, size: 2.15 * GB, cat: 'cache', ageDays: 145, children: [] },
              { name: 'node_modules', path: '/home/dev/Projects/saas-web/node_modules', isDir: true, size: 1.42 * GB, cat: 'cache', ageDays: 145, children: [] },
            ],
          },
          {
            name: 'worktrees',
            path: '/home/dev/Projects/worktrees',
            isDir: true,
            cat: 'cache',
            ageDays: 65,
            children: [
              { name: 'agent-pr-42-merged', path: '/home/dev/Projects/worktrees/agent-pr-42-merged', isDir: true, size: 1.84 * GB, cat: 'cache', ageDays: 65, children: [] },
              { name: 'agent-exp-dirty', path: '/home/dev/Projects/worktrees/agent-exp-dirty', isDir: true, size: 1.05 * GB, cat: 'cache', ageDays: 19, children: [] },
            ],
          },
        ],
      },
      {
        name: '.ollama',
        path: '/home/dev/.ollama',
        isDir: true,
        cat: 'ai_model',
        ageDays: 42,
        children: [
          {
            name: 'models',
            path: '/home/dev/.ollama/models',
            isDir: true,
            cat: 'ai_model',
            ageDays: 42,
            children: [
              { name: 'qwen2.5-coder-14b.gguf', path: '/home/dev/.ollama/models/qwen2.5-coder-14b.gguf', isDir: false, size: 8.95 * GB, cat: 'ai_model', ageDays: 120 },
              { name: 'llama3.1-8b-q4.gguf', path: '/home/dev/.ollama/models/llama3.1-8b-q4.gguf', isDir: false, size: 4.92 * GB, cat: 'ai_model', ageDays: 42 },
            ],
          },
        ],
      },
      {
        name: 'VMs',
        path: '/home/dev/VMs',
        isDir: true,
        cat: 'vm_disk',
        ageDays: 210,
        children: [
          { name: 'ubuntu-24.04-dev.qcow2', path: '/home/dev/VMs/ubuntu-24.04-dev.qcow2', isDir: false, size: 6.4 * GB, cat: 'vm_disk', ageDays: 210 },
          { name: 'archlinux-2026.iso', path: '/home/dev/VMs/archlinux-2026.iso', isDir: false, size: 1.25 * GB, cat: 'vm_disk', ageDays: 185 },
        ],
      },
      {
        name: 'Backups',
        path: '/home/dev/Backups',
        isDir: true,
        cat: 'archive',
        ageDays: 98,
        children: [
          { name: 'production_dump.sql', path: '/home/dev/Backups/production_dump.sql', isDir: false, size: 3.65 * GB, cat: 'archive', ageDays: 98 },
          { name: 'app_traces_2025.log', path: '/home/dev/Backups/app_traces_2025.log', isDir: false, size: 1.48 * GB, cat: 'archive', ageDays: 195 },
        ],
      },
    ],
  };

  function rollup(node) {
    if (!node.children || node.children.length === 0) {
      node.size = node.size || 0;
      return node.size;
    }
    let sum = 0;
    for (const c of node.children) sum += rollup(c);
    node.size = Math.max(node.size || 0, sum);
    return node.size;
  }
  rollup(SAMPLE_ROOT);

  const PALETTE = {
    cache: { top: '#8b5cf6', mid: '#6d28d9', bottom: '#3b0764', glow: 'rgba(167,139,250,0.75)' },
    ai_model: { top: '#22d3ee', mid: '#0891b2', bottom: '#164e63', glow: 'rgba(56,189,248,0.78)' },
    vm_disk: { top: '#fb7185', mid: '#e11d48', bottom: '#4c0519', glow: 'rgba(251,113,133,0.78)' },
    archive: { top: '#fbbf24', mid: '#d97706', bottom: '#451a03', glow: 'rgba(251,191,36,0.75)' },
    general: { top: '#475569', mid: '#334155', bottom: '#0f172a', glow: 'rgba(148,163,184,0.65)' },
  };

  // Interactive state
  let mode = '2d'; // '2d' | '3d'
  let breadcrumbs = [];
  let filterMode = 'all';
  let minBytes = 0;
  let minDays = 0;
  let activeCats = new Set();
  let hoveredRect = null;
  let selectedNode = null;
  let traceTargetPath = '/home/dev/.ollama/models/qwen2.5-coder-14b.gguf';
  let isPaused = false;
  let trailStartTs = performance.now();

  const cam = { yaw: -0.58, pitch: 0.44, zoom: 1.0, dragging: false, lastX: 0, lastY: 0 };

  const canvas = document.getElementById('demo-canvas');
  const ctx = canvas.getContext('2d');
  const tooltipEl = document.getElementById('map-tooltip');
  const breadcrumbsEl = document.getElementById('map-breadcrumbs');
  const stageTotalEl = document.getElementById('stage-total');
  const btnUpDir = document.getElementById('btn-up-dir');
  const btnReplay3d = document.getElementById('btn-replay-3d');
  const btnPause3d = document.getElementById('btn-pause-3d');
  const orbitHint = document.getElementById('orbit-hint');
  const inspName = document.getElementById('insp-name');
  const inspPath = document.getElementById('insp-path');
  const inspSize = document.getElementById('insp-size');
  const btnTrace3d = document.getElementById('btn-trace-3d');
  const btnZoomIn = document.getElementById('btn-zoom-in');
  const largestListEl = document.getElementById('largest-list');

  function nodeMatches(node) {
    if (minBytes > 0 && node.size < minBytes) return false;
    if (minDays > 0 && node.ageDays < minDays) return false;
    if (activeCats.size > 0 && !activeCats.has(node.cat)) return false;
    return true;
  }

  function subtreeMatches(node) {
    if (nodeMatches(node)) return true;
    if (node.children) {
      for (const c of node.children) {
        if (subtreeMatches(c)) return true;
      }
    }
    return false;
  }

  function getActiveFolder() {
    let curr = SAMPLE_ROOT;
    for (const seg of breadcrumbs) {
      const next = (curr.children || []).find((c) => c.name === seg);
      if (!next) break;
      curr = next;
    }
    return curr;
  }

  function worstAspect(row, rowSum, side, remTotal, otherSide) {
    if (!row.length || rowSum <= 0 || side <= 0 || otherSide <= 0 || remTotal <= 0) return Infinity;
    const thickness = (rowSum / remTotal) * otherSide;
    if (thickness <= 0) return Infinity;
    let maxR = 0;
    for (const n of row) {
      const len = (Math.max(1, n.size) / rowSum) * side;
      if (len <= 0) continue;
      maxR = Math.max(maxR, Math.max(len / thickness, thickness / len));
    }
    return maxR;
  }

  function squarify(nodes, x, y, w, h) {
    const sorted = [...nodes].filter((n) => n.size > 0).sort((a, b) => b.size - a.size);
    const rects = [];
    let cx = x, cy = y, rw = w, rh = h;
    let rem = sorted;
    let remTotal = sorted.reduce((a, n) => a + n.size, 0);

    while (rem.length && rw > 0.5 && rh > 0.5) {
      const horiz = rw >= rh;
      const side = horiz ? rh : rw;
      const other = horiz ? rw : rh;
      let row = [rem[0]];
      let rowSum = rem[0].size;
      let best = worstAspect(row, rowSum, side, remTotal, other);
      let i = 1;
      while (i < rem.length) {
        const nextRow = [...row, rem[i]];
        const nextSum = rowSum + rem[i].size;
        const r = worstAspect(nextRow, nextSum, side, remTotal, other);
        if (r <= best) {
          row = nextRow;
          rowSum = nextSum;
          best = r;
          i++;
        } else break;
      }
      const thick = Math.max(1, (rowSum / Math.max(1, remTotal)) * other);
      let off = 0;
      for (const n of row) {
        const len = Math.max(1, (n.size / rowSum) * side);
        rects.push(
          horiz
            ? { x: cx, y: cy + off, w: Math.min(thick, rw), h: Math.min(len, rh - off), node: n }
            : { x: cx + off, y: cy, w: Math.min(len, rw - off), h: Math.min(thick, rh), node: n }
        );
        off += len;
      }
      if (horiz) { cx += thick; rw = Math.max(0, rw - thick); }
      else { cy += thick; rh = Math.max(0, rh - thick); }
      remTotal = Math.max(1, remTotal - rowSum);
      rem = rem.slice(row.length);
    }
    return rects;
  }

  function roundRect(x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  let currentRects = [];

  function collectLeaves(node, out) {
    if (!node.children || node.children.length === 0) {
      out.push(node);
      return;
    }
    for (const c of node.children) collectLeaves(c, out);
  }

  function updateInspector(node) {
    selectedNode = node;
    if (!node) {
      inspName.textContent = 'Click any block to inspect';
      inspPath.textContent = 'Double-click a folder to drill in, or click "Trace in 3D".';
      inspSize.textContent = '';
      btnTrace3d.classList.add('hidden');
      btnZoomIn.classList.add('hidden');
      return;
    }
    inspName.textContent = `${node.name} (${node.ageDays}d unchanged)`;
    inspPath.textContent = node.path;
    inspSize.textContent = fmtBytes(node.size);
    btnTrace3d.classList.remove('hidden');
    if (node.isDir && node.children && node.children.length > 0) {
      btnZoomIn.classList.remove('hidden');
    } else {
      btnZoomIn.classList.add('hidden');
    }
  }

  function refreshUI() {
    const folder = getActiveFolder();
    stageTotalEl.textContent = fmtBytes(folder.size);
    btnUpDir.classList.toggle('hidden', mode !== '2d' || breadcrumbs.length === 0);
    btnReplay3d.classList.toggle('hidden', mode !== '3d');
    btnPause3d.classList.toggle('hidden', mode !== '3d');
    orbitHint.classList.toggle('hidden', mode !== '3d');
    canvas.style.cursor = mode === '3d' ? 'grab' : 'pointer';

    breadcrumbsEl.innerHTML = '';
    const rootBtn = document.createElement('button');
    rootBtn.className = `crumb-btn ${breadcrumbs.length === 0 ? 'active' : ''}`;
    rootBtn.textContent = '/home/dev';
    rootBtn.onclick = () => { breadcrumbs = []; refreshUI(); };
    breadcrumbsEl.appendChild(rootBtn);
    breadcrumbs.forEach((seg, idx) => {
      const sep = document.createElement('span');
      sep.textContent = '/';
      sep.style.color = '#64748b';
      breadcrumbsEl.appendChild(sep);
      const b = document.createElement('button');
      b.className = `crumb-btn ${idx === breadcrumbs.length - 1 ? 'active' : ''}`;
      b.textContent = seg;
      b.onclick = () => { breadcrumbs = breadcrumbs.slice(0, idx + 1); refreshUI(); };
      breadcrumbsEl.appendChild(b);
    });

    // Update largest matching list
    const leaves = [];
    collectLeaves(SAMPLE_ROOT, leaves);
    const matching = leaves.filter(nodeMatches).sort((a, b) => b.size - a.size);
    largestListEl.innerHTML = '';
    matching.slice(0, 8).forEach((item) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'largest-item';
      row.innerHTML = `<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${item.name}</span><strong style="color:#38bdf8;flex-shrink:0">${fmtBytes(item.size)}</strong>`;
      row.onclick = () => {
        traceTargetPath = item.path;
        updateInspector(item);
        if (mode === '3d') {
          isPaused = false;
          trailStartTs = performance.now();
        }
      };
      largestListEl.appendChild(row);
    });
  }

  function build3DLayers() {
    const chain = [SAMPLE_ROOT];
    function findChain(curr, target) {
      if (curr.path === target) return true;
      for (const c of curr.children || []) {
        chain.push(c);
        if (findChain(c, target)) return true;
        chain.pop();
      }
      return false;
    }
    findChain(SAMPLE_ROOT, traceTargetPath);
    const dirChain = chain.filter((n) => n.isDir && n.children && n.children.length > 0);
    return {
      target: chain[chain.length - 1],
      layers: dirChain.map((dir, i) => ({
        level: i + 1,
        folder: dir,
        hitChild: chain[chain.indexOf(dir) + 1] || null,
        rects: squarify(dir.children, 0, 0, 2.5, 1.55),
      })),
    };
  }

  function resizeCanvas() {
    const wrap = canvas.parentElement;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(wrap.clientWidth * dpr);
    canvas.height = Math.floor(wrap.clientHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();

  function draw2D(now, w, h) {
    const phase = now * 0.00055;
    const folder = getActiveFolder();
    let kids = (folder.children || []).filter((c) => c.size > 0);
    if (filterMode === 'matches') kids = kids.filter(subtreeMatches);
    currentRects = squarify(kids, 4, 4, w - 8, h - 8);

    const hasFilters = minBytes > 0 || minDays > 0 || activeCats.size > 0;
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#070b14');
    bg.addColorStop(1, '#0d1528');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    for (const r of currentRects) {
      const rx = r.x + 2.5, ry = r.y + 2.5, rw = Math.max(1, r.w - 5), rh = Math.max(1, r.h - 5);
      const pal = PALETTE[r.node.cat] || PALETTE.general;
      const isHover = hoveredRect && hoveredRect.node.path === r.node.path;
      const isSel = selectedNode && selectedNode.path === r.node.path;
      const dimmed = hasFilters && filterMode === 'all' && !subtreeMatches(r.node);

      ctx.save();
      ctx.globalAlpha = dimmed ? 0.22 : 1;
      roundRect(rx, ry, rw, rh, Math.min(10, Math.min(rw, rh) * 0.18));
      const g = ctx.createLinearGradient(rx, ry, rx + rw * 0.3, ry + rh);
      g.addColorStop(0, pal.top);
      g.addColorStop(0.55, pal.mid);
      g.addColorStop(1, pal.bottom);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.clip();

      const waveY = ry + rh * (0.3 + 0.05 * Math.sin(phase + rx * 0.01));
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx + rw, ry);
      ctx.lineTo(rx + rw, waveY);
      ctx.quadraticCurveTo(rx + rw * 0.5, waveY + 18 * Math.cos(phase + ry * 0.012), rx, waveY - 8);
      ctx.closePath();
      const sheen = ctx.createLinearGradient(rx, ry, rx, waveY + 16);
      sheen.addColorStop(0, isHover ? 'rgba(255,255,255,0.32)' : 'rgba(255,255,255,0.18)');
      sheen.addColorStop(1, 'rgba(255,255,255,0.01)');
      ctx.fillStyle = sheen;
      ctx.fill();

      if (r.node.isDir && r.node.children && r.node.children.length > 0 && rw > 95 && rh > 62) {
        const sub = squarify(r.node.children, rx + 6, ry + 34, rw - 12, rh - 40);
        for (const sr of sub) {
          if (sr.w < 6 || sr.h < 6) continue;
          roundRect(sr.x + 1, sr.y + 1, sr.w - 2, sr.h - 2, 4);
          ctx.fillStyle = 'rgba(5, 8, 17, 0.25)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.14)';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      }

      if (rw > 58 && rh > 26) {
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 12px Inter, system-ui, sans-serif';
        ctx.textAlign = 'left';
        const prefix = r.node.isDir ? '▸ ' : '';
        ctx.fillText(`${prefix}${r.node.name}`.slice(0, Math.floor((rw - 14) / 7)), rx + 9, ry + 19);
        if (rh > 42) {
          ctx.fillStyle = 'rgba(255,255,255,0.82)';
          ctx.font = '500 10.5px "JetBrains Mono", monospace';
          ctx.fillText(fmtBytes(r.node.size), rx + 9, ry + 34);
        }
      }
      ctx.restore();

      roundRect(rx, ry, rw, rh, Math.min(10, Math.min(rw, rh) * 0.18));
      if (isHover || isSel) {
        ctx.save();
        ctx.shadowColor = pal.glow;
        ctx.shadowBlur = 14;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = isSel ? 2.2 : 1.6;
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }

  function draw3D(now, w, h) {
    const { layers, target } = build3DLayers();
    const animT = isPaused ? 1.0 : Math.min(1, (now - trailStartTs) / 1450);
    const pulse = isPaused ? 0.5 : (Math.sin(now * 0.004) + 1) * 0.5;
    if (!isPaused && !cam.dragging) cam.yaw = -0.58 + Math.sin(now * 0.00035) * 0.07;

    const bg = ctx.createRadialGradient(w * 0.5, h * 0.45, 25, w * 0.5, h * 0.5, w * 0.72);
    bg.addColorStop(0, '#101a30');
    bg.addColorStop(0.6, '#080d1a');
    bg.addColorStop(1, '#050811');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const project = (x, y, z) => {
      const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
      const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
      const rx = x * cy - z * sy;
      const rz1 = x * sy + z * cy;
      const ry = y * cp - rz1 * sp;
      const rz = y * sp + rz1 * cp;
      const scale = (Math.min(w, h) * 0.92 * cam.zoom) / (7.2 + rz);
      return { sx: w * 0.5 + rx * scale, sy: h * 0.52 + ry * scale };
    };

    const quad = (a, b, c, d) => {
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.lineTo(c.sx, c.sy);
      ctx.lineTo(d.sx, d.sy);
      ctx.closePath();
    };

    const n = layers.length;
    const gap = 1.04;
    const totalH = (n - 1) * gap;
    const wps = [];

    for (let i = n - 1; i >= 0; i--) {
      const layer = layers[i];
      const y = -totalH / 2 + i * gap;
      const hw = 1.25, hd = 0.775;

      quad(
        project(-hw - 0.07, y, -hd - 0.07),
        project(hw + 0.07, y, -hd - 0.07),
        project(hw + 0.07, y, hd + 0.07),
        project(-hw - 0.07, y, hd + 0.07)
      );
      ctx.fillStyle = 'rgba(20, 31, 56, 0.58)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.3)';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      let hitC = { x: 0, y: y - 0.01, z: 0 };
      for (const r of layer.rects) {
        const x0 = -hw + r.x + 0.02, x1 = -hw + r.x + Math.max(0.05, r.w - 0.02);
        const z0 = -hd + r.y + 0.02, z1 = -hd + r.y + Math.max(0.05, r.h - 0.02);
        const isHit = layer.hitChild && layer.hitChild.path === r.node.path;
        quad(
          project(x0, y - 0.01, z0),
          project(x1, y - 0.01, z0),
          project(x1, y - 0.01, z1),
          project(x0, y - 0.01, z1)
        );
        ctx.fillStyle = isHit
          ? i === n - 1 ? 'rgba(244, 63, 94, 0.85)' : 'rgba(56, 189, 248, 0.7)'
          : 'rgba(71, 85, 105, 0.32)';
        ctx.fill();
        ctx.strokeStyle = isHit ? '#ffffff' : 'rgba(148,163,184,0.18)';
        ctx.lineWidth = isHit ? 1.6 : 0.7;
        ctx.stroke();
        if (isHit) hitC = { x: (x0 + x1) / 2, y: y - 0.01, z: (z0 + z1) / 2 };
      }

      wps[i] = project(hitC.x, hitC.y, hitC.z);
      const lbl = project(-hw - 0.18, y, -hd * 0.12);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#38bdf8';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.fillText(`LEVEL 0${layer.level}`, lbl.sx - 8, lbl.sy - 4);
      ctx.fillStyle = '#f1f5f9';
      ctx.font = '600 11.5px Inter, sans-serif';
      ctx.fillText(`${layer.folder.name} (${fmtBytes(layer.folder.size)})`, lbl.sx - 8, lbl.sy + 11);
    }

    for (let i = 0; i < wps.length - 1; i++) {
      const seg = Math.max(0, Math.min(1, animT * (wps.length - 1) - i));
      if (seg <= 0) continue;
      const a = wps[i], b = wps[i + 1];
      const cx = (a.sx + b.sx) / 2, cy = (a.sy + b.sy) / 2 + 10;
      const ex = (1 - seg) * (1 - seg) * a.sx + 2 * (1 - seg) * seg * cx + seg * seg * b.sx;
      const ey = (1 - seg) * (1 - seg) * a.sy + 2 * (1 - seg) * seg * cy + seg * seg * b.sy;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.quadraticCurveTo(a.sx + (cx - a.sx) * seg, a.sy + (cy - a.sy) * seg, ex, ey);
      const g = ctx.createLinearGradient(a.sx, a.sy, b.sx, b.sy);
      g.addColorStop(0, '#38bdf8');
      g.addColorStop(1, '#fb7185');
      ctx.strokeStyle = g;
      ctx.shadowColor = '#f43f5e';
      ctx.shadowBlur = 14;
      ctx.lineWidth = 3.2;
      ctx.stroke();
      ctx.restore();
    }

    wps.forEach((wp, i) => {
      const last = i === wps.length - 1;
      ctx.beginPath();
      ctx.arc(wp.sx, wp.sy, (last ? 6 : 4) + pulse * (last ? 8 : 4), 0, Math.PI * 2);
      ctx.strokeStyle = last ? `rgba(251,113,133,${0.7 - pulse * 0.5})` : `rgba(56,189,248,${0.6 - pulse * 0.4})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(wp.sx, wp.sy, last ? 4.5 : 3.2, 0, Math.PI * 2);
      ctx.fillStyle = last ? '#fb7185' : '#38bdf8';
      ctx.fill();
    });

    if (wps.length && target) {
      const last = wps[wps.length - 1];
      const tx = Math.min(last.sx + 16, w - 210);
      const ty = Math.min(last.sy - 12, h - 52);
      ctx.fillStyle = 'rgba(11, 17, 32, 0.92)';
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.7)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(tx, ty, 200, 42, 8);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fda4af';
      ctx.font = '700 11px Inter, sans-serif';
      ctx.fillText(target.name.slice(0, 24), tx + 10, ty + 17);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 10.5px "JetBrains Mono", monospace';
      ctx.fillText(fmtBytes(target.size), tx + 10, ty + 33);
    }
  }

  function loop(now) {
    const w = canvas.parentElement.clientWidth;
    const h = canvas.parentElement.clientHeight;
    if (mode === '2d') draw2D(now, w, h);
    else draw3D(now, w, h);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // Canvas events
  function hit2D(e) {
    const b = canvas.getBoundingClientRect();
    const mx = e.clientX - b.left, my = e.clientY - b.top;
    for (let i = currentRects.length - 1; i >= 0; i--) {
      const r = currentRects[i];
      if (mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h) return { r, mx, my };
    }
    return null;
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (mode === '3d') {
      cam.dragging = true;
      cam.lastX = e.clientX;
      cam.lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (mode === '3d') {
      tooltipEl.classList.add('hidden');
      if (!cam.dragging) return;
      cam.yaw += (e.clientX - cam.lastX) * 0.008;
      cam.pitch = Math.max(0.16, Math.min(1.15, cam.pitch + (e.clientY - cam.lastY) * 0.007));
      cam.lastX = e.clientX;
      cam.lastY = e.clientY;
      return;
    }
    const hit = hit2D(e);
    hoveredRect = hit ? hit.r : null;
    if (hit) {
      tooltipEl.classList.remove('hidden');
      tooltipEl.style.left = `${Math.min(hit.mx + 14, canvas.parentElement.clientWidth - 220)}px`;
      tooltipEl.style.top = `${Math.min(hit.my + 14, canvas.parentElement.clientHeight - 85)}px`;
      tooltipEl.innerHTML = `<div style="font-weight:700">${hit.r.node.name}</div><div style="color:#94a3b8;font-size:11px;margin:2px 0">${hit.r.node.path}</div><div style="color:#38bdf8;font-weight:700">${fmtBytes(hit.r.node.size)} · ${hit.r.node.ageDays}d old</div>`;
    } else {
      tooltipEl.classList.add('hidden');
    }
  });

  canvas.addEventListener('pointerup', () => { cam.dragging = false; });
  canvas.addEventListener('pointerleave', () => { hoveredRect = null; tooltipEl.classList.add('hidden'); });
  canvas.addEventListener('wheel', (e) => {
    if (mode !== '3d') return;
    e.preventDefault();
    cam.zoom = Math.max(0.65, Math.min(1.6, cam.zoom - e.deltaY * 0.0008));
  }, { passive: false });

  canvas.addEventListener('click', (e) => {
    if (mode !== '2d') return;
    const hit = hit2D(e);
    updateInspector(hit ? hit.r.node : null);
  });

  canvas.addEventListener('dblclick', (e) => {
    if (mode !== '2d') return;
    const hit = hit2D(e);
    if (hit && hit.r.node.isDir && hit.r.node.children && hit.r.node.children.length > 0) {
      breadcrumbs.push(hit.r.node.name);
      updateInspector(null);
      refreshUI();
    }
  });

  // UI controls wiring
  const btnMode2d = document.getElementById('btn-mode-2d');
  const btnMode3d = document.getElementById('btn-mode-3d');
  function setMode(next) {
    mode = next;
    btnMode2d.classList.toggle('active', next === '2d');
    btnMode3d.classList.toggle('active', next === '3d');
    tooltipEl.classList.add('hidden');
    if (next === '3d') {
      isPaused = false;
      trailStartTs = performance.now();
    }
    refreshUI();
  }
  btnMode2d.onclick = () => setMode('2d');
  btnMode3d.onclick = () => setMode('3d');
  btnUpDir.onclick = () => { breadcrumbs.pop(); updateInspector(null); refreshUI(); };
  btnReplay3d.onclick = () => { isPaused = false; trailStartTs = performance.now(); };
  btnPause3d.onclick = () => {
    isPaused = !isPaused;
    btnPause3d.textContent = isPaused ? '▶ Resume' : '❚❚ Pause';
  };
  btnTrace3d.onclick = () => {
    if (selectedNode) {
      traceTargetPath = selectedNode.path;
      setMode('3d');
    }
  };
  btnZoomIn.onclick = () => {
    if (selectedNode && selectedNode.isDir && selectedNode.children.length) {
      breadcrumbs.push(selectedNode.name);
      updateInspector(null);
      refreshUI();
    }
  };

  document.getElementById('flt-all').onclick = (e) => {
    filterMode = 'all';
    e.target.classList.add('active');
    document.getElementById('flt-matches').classList.remove('active');
    refreshUI();
  };
  document.getElementById('flt-matches').onclick = (e) => {
    filterMode = 'matches';
    e.target.classList.add('active');
    document.getElementById('flt-all').classList.remove('active');
    refreshUI();
  };

  document.querySelectorAll('#size-pills .pill').forEach((btn) => {
    btn.onclick = () => {
      minBytes = Number(btn.dataset.bytes);
      document.querySelectorAll('#size-pills .pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      refreshUI();
    };
  });
  document.querySelectorAll('#age-pills .pill').forEach((btn) => {
    btn.onclick = () => {
      minDays = Number(btn.dataset.days);
      document.querySelectorAll('#age-pills .pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      refreshUI();
    };
  });
  document.querySelectorAll('#cat-pills .pill').forEach((btn) => {
    btn.onclick = () => {
      const c = btn.dataset.cat;
      if (activeCats.has(c)) activeCats.delete(c);
      else activeCats.add(c);
      btn.classList.toggle('active', activeCats.has(c));
      refreshUI();
    };
  });
  document.getElementById('btn-reset-filters').onclick = () => {
    minBytes = 0; minDays = 0; activeCats.clear(); filterMode = 'all';
    document.querySelectorAll('.pill').forEach((b) => b.classList.remove('active'));
    document.querySelector('#size-pills .pill[data-bytes="0"]').classList.add('active');
    document.querySelector('#age-pills .pill[data-days="0"]').classList.add('active');
    document.getElementById('flt-all').classList.add('active');
    document.getElementById('flt-matches').classList.remove('active');
    refreshUI();
  };

  refreshUI();

  // --- Interactive Lossless Compression Simulator ---
  const COMP_SAMPLES = [
    {
      name: 'production_dump.sql',
      path: '/home/dev/Backups/production_dump.sql',
      origBytes: 3.65 * GB,
      afterBytes: 0.76 * GB,
      entropy: 3.42,
      engine: 'Zstd Level 6 + BLAKE3',
      skip: false,
      note: 'Structured SQL text has very low entropy (3.42 bits/byte). Cleora streams it into .sql.zst, verifies bit-for-bit equality via BLAKE3, and moves the original safely to OS Trash.',
      hash: 'blake3:9f8e7d6c5b4a3210fedcba9876543210',
    },
    {
      name: 'ubuntu-24.04-dev.qcow2',
      path: '/home/dev/VMs/ubuntu-24.04-dev.qcow2',
      origBytes: 6.4 * GB,
      afterBytes: 2.35 * GB,
      entropy: 2.18,
      engine: 'In-Place Sparse Zero Punch',
      skip: false,
      note: 'VM disk image contains 4.05 GB of empty zero blocks. Cleora punches sparse holes in-place (fallocate FALLOC_FL_PUNCH_HOLE / FSCTL_SET_ZERO_DATA) — your VM boots unchanged while reclaiming 63% of disk space.',
      hash: 'blake3:4a21c90b8e7d112233445566778899aa',
    },
    {
      name: 'legacy-dashboard/ (Project)',
      path: '/home/dev/Projects/legacy-dashboard',
      origBytes: 1.85 * GB,
      afterBytes: 42 * MB,
      entropy: 3.9,
      engine: 'Project Freeze (.cleora.tar.zst)',
      skip: false,
      note: 'Strips rebuildable node_modules & .next, packs all source code & .git history into a single 42 MB verified capsule. 1-click Thaw restores the exact workspace anytime.',
      hash: 'blake3:c0ffee1234567890abcdef0123456789',
    },
    {
      name: 'demo_recording_4k.mp4',
      path: '/home/dev/Videos/demo_recording_4k.mp4',
      origBytes: 2.1 * GB,
      afterBytes: 2.1 * GB,
      entropy: 7.94,
      engine: 'Auto-Skipped (Already Compressed)',
      skip: true,
      note: 'Entropy is 7.94/8.0 bits/byte (H.265 video stream). Cleora detects incompressible media in < 1 ms and refuses to waste CPU or disk I/O trying to re-compress it.',
      hash: 'skipped: entropy > 7.45 threshold',
    },
  ];

  let activeCompIdx = 0;
  let simulated = false;

  const compListEl = document.getElementById('comp-file-list');
  const compNameEl = document.getElementById('comp-name');
  const compPathEl = document.getElementById('comp-path');
  const compEngineEl = document.getElementById('comp-engine');
  const compEntropyVal = document.getElementById('comp-entropy-val');
  const compEntropyBar = document.getElementById('comp-entropy-bar');
  const compOrigSize = document.getElementById('comp-orig-size');
  const compAfterLabel = document.getElementById('comp-after-label');
  const compAfterSize = document.getElementById('comp-after-size');
  const compAfterBar = document.getElementById('comp-after-bar');
  const compNote = document.getElementById('comp-note');
  const compHash = document.getElementById('comp-hash');
  const btnRunComp = document.getElementById('btn-run-comp');

  function renderComp() {
    const s = COMP_SAMPLES[activeCompIdx];
    compListEl.innerHTML = '';
    COMP_SAMPLES.forEach((item, idx) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `comp-item ${idx === activeCompIdx ? 'active' : ''}`;
      const pct = Math.round(((item.origBytes - item.afterBytes) / item.origBytes) * 100);
      b.innerHTML = `<div><div style="font-weight:700;font-size:13px">${item.name}</div><div style="color:#94a3b8;font-size:11px">${fmtBytes(item.origBytes)}</div></div><span style="font-size:11.5px;font-weight:700;color:${item.skip ? '#fbbf24' : '#34d399'}">${item.skip ? 'Skip' : `-${pct}%`}</span>`;
      b.onclick = () => {
        activeCompIdx = idx;
        simulated = false;
        renderComp();
      };
      compListEl.appendChild(b);
    });

    compNameEl.textContent = s.name;
    compPathEl.textContent = s.path;
    compEngineEl.textContent = s.engine;
    compEngineEl.className = `engine-badge ${s.skip ? 'skip' : ''}`;
    compEntropyVal.textContent = `${s.entropy.toFixed(2)} / 8.00 bits/byte`;
    compEntropyBar.style.width = `${(s.entropy / 8) * 100}%`;
    compOrigSize.textContent = fmtBytes(s.origBytes);
    compNote.textContent = s.note;

    const pctSaved = Math.round(((s.origBytes - s.afterBytes) / s.origBytes) * 100);
    if (s.skip) {
      compAfterLabel.textContent = 'Protected from wasted compression';
      compAfterSize.textContent = `${fmtBytes(s.origBytes)} (0% change)`;
      compAfterBar.style.width = '100%';
      btnRunComp.disabled = true;
      btnRunComp.textContent = 'Automatically Skipped';
      compHash.textContent = s.hash;
    } else if (simulated) {
      compAfterLabel.textContent = `Verified lossless output (saved ${fmtBytes(s.origBytes - s.afterBytes)} · -${pctSaved}%)`;
      compAfterSize.textContent = fmtBytes(s.afterBytes);
      compAfterBar.style.width = `${Math.max(4, (s.afterBytes / s.origBytes) * 100)}%`;
      btnRunComp.disabled = false;
      btnRunComp.textContent = '✓ Verified Bit-Exact — Reset';
      compHash.textContent = `✓ ${s.hash}`;
    } else {
      compAfterLabel.textContent = `Estimated after lossless shrink (-${pctSaved}%)`;
      compAfterSize.textContent = `~${fmtBytes(s.afterBytes)}`;
      compAfterBar.style.width = '100%';
      btnRunComp.disabled = false;
      btnRunComp.textContent = 'Simulate Lossless Shrink';
      compHash.textContent = '';
    }
  }

  btnRunComp.onclick = () => {
    simulated = !simulated;
    renderComp();
  };
  renderComp();

  // --- Install Commands Switcher ---
  const INSTALL_CMDS = {
    linux: {
      label: 'Arch Linux (AUR), Universal AppImage, .deb & .rpm',
      cmd: `# Arch Linux (from packaging/aur/PKGBUILD)
yay -S cleora-bin

# Or run the universal AppImage directly
curl -fsSL -o Cleora.AppImage https://github.com/B-max12/Cleora/releases/latest/download/Cleora_0.5.0_amd64.AppImage
chmod +x Cleora.AppImage && ./Cleora.AppImage`,
    },
    windows: {
      label: 'Windows Winget, NSIS Setup (.exe) & MSI',
      cmd: `# Install via Winget manifest
winget install --id AurLabs.Cleora

# Or download Cleora_0.5.0_x64-setup.exe directly from GitHub Releases`,
    },
    macos: {
      label: 'macOS Homebrew Cask & Universal Apple Silicon / Intel .dmg',
      cmd: `# Install via Homebrew Cask
brew install --cask https://raw.githubusercontent.com/B-max12/Cleora/main/packaging/homebrew/cleora.rb

# Supports both Apple Silicon (aarch64) and Intel (x64)`,
    },
  };

  let activeOs = 'linux';
  const installLabel = document.getElementById('install-method-label');
  const installCmdEl = document.getElementById('install-cmd');
  const btnCopyCmd = document.getElementById('btn-copy-cmd');

  function renderInstall() {
    installLabel.textContent = INSTALL_CMDS[activeOs].label;
    installCmdEl.textContent = INSTALL_CMDS[activeOs].cmd;
  }

  document.querySelectorAll('.os-tab').forEach((tab) => {
    tab.onclick = () => {
      activeOs = tab.dataset.os;
      document.querySelectorAll('.os-tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      renderInstall();
    };
  });

  btnCopyCmd.onclick = async () => {
    try {
      await navigator.clipboard.writeText(INSTALL_CMDS[activeOs].cmd);
      btnCopyCmd.textContent = '✓ Copied!';
      setTimeout(() => { btnCopyCmd.textContent = 'Copy command'; }, 1800);
    } catch {
      btnCopyCmd.textContent = 'Select & Copy';
    }
  };

  renderInstall();
})();
