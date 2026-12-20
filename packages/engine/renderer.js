// @zeltra/engine — From-scratch deterministic hand-drawn Canvas 2D renderer
// Supports: nodes, cylinder DB, frames, sticky notes, freehand loops,
// perimeter-aware curved/elbow/straight edges, Visual Diff overlays, and live AI cursors.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getFontFamily(style = 'hand') {
  if (style === 'code') return '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  if (style === 'sans') return '"Inter", ui-sans-serif, system-ui, -apple-system, sans-serif';
  return '"Caveat", "Patrick Hand", "Segoe Print", "Bradley Hand", cursive';
}

export function resolveInk(color, isDark, hasOpaqueFill = false) {
  if (!color || color === 'transparent') return isDark ? '#e2e8f0' : '#0f172a';
  if (isDark && !hasOpaqueFill) {
    const low = color.toLowerCase();
    if (['#0f172a', '#1e293b', '#1e1e1e', '#111827', '#000000'].includes(low)) return '#e2e8f0';
  }
  return color;
}

function jitter(rng, amp) {
  return (rng() - 0.5) * 2 * amp;
}

function roughLine(ctx, x1, y1, x2, y2, rng, roughness = 1, passes = 2) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 1) return;
  const maxOff = Math.min(len * 0.06, roughness * 2.1);
  const nx = -(y2 - y1) / len;
  const ny = (x2 - x1) / len;

  for (let p = 0; p < (roughness <= 0 ? 1 : passes); p++) {
    const r = roughness * (p === 0 ? 1 : 0.65);
    const bow = (rng() - 0.5) * r * Math.min(len * 0.045, 4);
    ctx.beginPath();
    ctx.moveTo(x1 + jitter(rng, maxOff * 0.4), y1 + jitter(rng, maxOff * 0.4));
    ctx.quadraticCurveTo(
      (x1 + x2) / 2 + nx * bow + jitter(rng, maxOff * 0.35),
      (y1 + y2) / 2 + ny * bow + jitter(rng, maxOff * 0.35),
      x2 + jitter(rng, maxOff * 0.4),
      y2 + jitter(rng, maxOff * 0.4)
    );
    ctx.stroke();
  }
}

function drawSketchyFill(ctx, x, y, w, h, color, rng, roughness, cross = false) {
  const gap = 10;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;
  ctx.setLineDash([]);
  for (let pass = 0; pass < (cross ? 2 : 1); pass++) {
    for (let d = -h; d < w + h; d += gap) {
      if (pass === 0) roughLine(ctx, x + d, y, x + d - h, y + h, rng, roughness * 0.5, 1);
      else roughLine(ctx, x + d - h, y, x + d, y + h, rng, roughness * 0.5, 1);
    }
  }
  ctx.restore();
}

function wrapText(ctx, text, maxW) {
  const out = [];
  for (const raw of String(text || '').split('\n')) {
    if (!raw.trim()) {
      out.push('');
      continue;
    }
    const words = raw.split(/\s+/);
    let line = '';
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > maxW && line) {
        out.push(line);
        line = w;
      } else {
        line = test;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

function drawLabel(ctx, text, cx, cy, maxW, style, color) {
  if (!text) return;
  const size = style?.fontSize || 18;
  const ff = getFontFamily(style?.fontStyle || 'hand');
  ctx.save();
  ctx.font = `${(style?.fontStyle || 'hand') === 'hand' ? 600 : 500} ${size}px ${ff}`;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lines = wrapText(ctx, text, Math.max(44, maxW - 22));
  const lh = size * 1.24;
  const startY = cy - ((lines.length - 1) * lh) / 2;
  lines.forEach((l, i) => ctx.fillText(l, cx, startY + i * lh));
  ctx.restore();
}

export function applyDash(ctx, style, sw = 2) {
  if (style === 'dashed') ctx.setLineDash([Math.max(8, sw * 4), Math.max(6, sw * 3)]);
  else if (style === 'dotted') ctx.setLineDash([Math.max(2, sw), Math.max(5, sw * 2.5)]);
  else ctx.setLineDash([]);
}

const DIFF_PALETTE = {
  added: { border: '#10b981', glow: 'rgba(16, 185, 129, 0.28)', badgeBg: '#10b981', text: '+ ADDED' },
  modified: { border: '#f59e0b', glow: 'rgba(245, 158, 11, 0.28)', badgeBg: '#f59e0b', text: '~ MODIFIED' },
  deleted: { border: '#ef4444', glow: 'rgba(239, 68, 68, 0.24)', badgeBg: '#ef4444', text: '− REMOVED' },
};

function drawDiffBadge(ctx, x, y, w, diffState, zoom = 1) {
  const cfg = DIFF_PALETTE[diffState];
  if (!cfg) return;
  const padX = 7;
  const bh = 20;
  ctx.save();
  ctx.font = '700 10.5px "Inter", system-ui, sans-serif';
  const tw = ctx.measureText(cfg.text).width;
  const bw = tw + padX * 2;
  const bx = x + w - bw + 6;
  const by = y - bh - 5;

  ctx.fillStyle = cfg.badgeBg;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 999);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(cfg.text, bx + bw / 2, by + bh / 2 + 0.5);
  ctx.restore();
}

export function renderNode(ctx, node, { isDark = false, zoom = 1, showDiff = true } = {}) {
  const rng = mulberry32(node.seed || 42);
  const st = node.style || {};
  const fill = st.fill || 'transparent';
  const hasFill = fill && fill !== 'transparent';
  const stroke = resolveInk(st.stroke || '#0f172a', isDark, false);
  const labelInk = hasFill && node.kind !== 'frame' ? '#0f172a' : resolveInk(st.stroke || '#0f172a', isDark, false);
  const sw = st.strokeWidth ?? 2;
  const roughness = st.roughness ?? 1;
  const diffState = showDiff ? node.diff?.state || 'committed' : 'committed';

  const { x, y, w, h } = node;

  ctx.save();
  ctx.globalAlpha = ((st.opacity ?? 100) / 100) * (diffState === 'deleted' ? 0.68 : 1);

  // Visual diff glowing halo behind node
  if (diffState !== 'committed' && node.kind !== 'freehand') {
    const cfg = DIFF_PALETTE[diffState];
    ctx.save();
    ctx.strokeStyle = cfg.border;
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 5]);
    ctx.shadowColor = cfg.glow;
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.roundRect(x - 7, y - 7, w + 14, h + 14, 14);
    ctx.stroke();
    ctx.restore();
  }

  ctx.strokeStyle = stroke;
  ctx.fillStyle = fill;
  ctx.lineWidth = sw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  applyDash(ctx, st.strokeStyle || 'solid', sw);

  if (node.kind === 'frame') {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 14);
    ctx.fillStyle = fill === 'transparent' ? 'rgba(99,102,241,0.05)' : fill;
    ctx.fill();
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = isDark ? 'rgba(129,140,248,0.45)' : stroke;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
    if (node.label) {
      ctx.save();
      ctx.font = '700 12px "Inter", system-ui, sans-serif';
      ctx.fillStyle = isDark ? '#a5b4fc' : stroke;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(node.label.toUpperCase(), x + 14, y + 10);
      ctx.restore();
    }
  } else if (node.kind === 'rectangle') {
    if (hasFill) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 11);
      if (st.fillStyle === 'sketch' || st.fillStyle === 'cross') {
        ctx.clip();
        drawSketchyFill(ctx, x, y, w, h, fill, rng, roughness, st.fillStyle === 'cross');
      } else {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      ctx.restore();
    }
    if (roughness <= 0) {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 11);
      ctx.stroke();
    } else {
      roughLine(ctx, x, y, x + w, y, rng, roughness);
      roughLine(ctx, x + w, y, x + w, y + h, rng, roughness);
      roughLine(ctx, x + w, y + h, x, y + h, rng, roughness);
      roughLine(ctx, x, y + h, x, y, rng, roughness);
    }
    drawLabel(ctx, node.label, x + w / 2, y + h / 2, w, st, labelInk);
  } else if (node.kind === 'diamond') {
    const t = [x + w / 2, y];
    const r = [x + w, y + h / 2];
    const b = [x + w / 2, y + h];
    const l = [x, y + h / 2];
    if (hasFill) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(t[0], t[1]);
      ctx.lineTo(r[0], r[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.lineTo(l[0], l[1]);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.restore();
    }
    roughLine(ctx, t[0], t[1], r[0], r[1], rng, roughness);
    roughLine(ctx, r[0], r[1], b[0], b[1], rng, roughness);
    roughLine(ctx, b[0], b[1], l[0], l[1], rng, roughness);
    roughLine(ctx, l[0], l[1], t[0], t[1], rng, roughness);
    drawLabel(ctx, node.label, x + w / 2, y + h / 2, w * 0.7, st, labelInk);
  } else if (node.kind === 'ellipse') {
    const cx = x + w / 2;
    const cy = y + h / 2;
    const rx = Math.max(4, w / 2);
    const ry = Math.max(4, h / 2);
    if (hasFill) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.restore();
    }
    for (let p = 0; p < (roughness > 0 ? 2 : 1); p++) {
      const steps = 32;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const ang = (i / steps) * Math.PI * 2;
        const rr = 1 + jitter(rng, roughness * 0.025);
        const px = cx + Math.cos(ang) * rx * rr;
        const py = cy + Math.sin(ang) * ry * rr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    drawLabel(ctx, node.label, cx, cy, w * 0.82, st, labelInk);
  } else if (node.kind === 'cylinder') {
    const ry = Math.min(16, h * 0.2);
    const cx = x + w / 2;
    if (hasFill) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(cx, y + ry, w / 2, ry, 0, Math.PI, 0);
      ctx.lineTo(x + w, y + h - ry);
      ctx.ellipse(cx, y + h - ry, w / 2, ry, 0, 0, Math.PI);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.ellipse(cx, y + ry, w / 2, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    roughLine(ctx, x, y + ry, x, y + h - ry, rng, roughness * 0.8);
    roughLine(ctx, x + w, y + ry, x + w, y + h - ry, rng, roughness * 0.8);
    ctx.beginPath();
    ctx.ellipse(cx, y + h - ry, w / 2, ry, 0, 0, Math.PI);
    ctx.stroke();
    drawLabel(ctx, node.label, cx, y + h / 2 + ry * 0.25, w, st, labelInk);
  } else if (node.kind === 'sticky') {
    const fold = Math.min(18, Math.min(w, h) * 0.18);
    ctx.save();
    ctx.shadowColor = isDark ? 'rgba(0,0,0,0.45)' : 'rgba(15,23,42,0.14)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h - fold);
    ctx.lineTo(x + w - fold, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    ctx.fillStyle = fill === 'transparent' ? '#fef08a' : fill;
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(15,23,42,0.18)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x + w - fold, y + h);
    ctx.lineTo(x + w - fold, y + h - fold);
    ctx.lineTo(x + w, y + h - fold);
    ctx.fillStyle = 'rgba(15,23,42,0.12)';
    ctx.fill();
    ctx.stroke();

    drawLabel(ctx, node.label, x + w / 2, y + h / 2 - 2, w - 8, { ...st, fontStyle: st.fontStyle || 'hand' }, '#1e293b');
  } else if (node.kind === 'text') {
    const size = st.fontSize || 28;
    ctx.font = `${(st.fontStyle || 'hand') === 'hand' ? 700 : 600} ${size}px ${getFontFamily(st.fontStyle || 'hand')}`;
    ctx.fillStyle = stroke;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    String(node.label || '').split('\n').forEach((line, i) => {
      ctx.fillText(line, x, y + i * size * 1.25);
    });
  } else if (node.kind === 'freehand') {
    const pts = node.points || [];
    if (pts.length > 1) {
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(x + pts[0].x, y + pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i].x + pts[i + 1].x) / 2;
        const my = (pts[i].y + pts[i + 1].y) / 2;
        ctx.quadraticCurveTo(x + pts[i].x, y + pts[i].y, x + mx, y + my);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(x + last.x, y + last.y);
      ctx.stroke();
    }
  }

  // Red diagonal strike-through on deleted diff nodes
  if (diffState === 'deleted' && node.kind !== 'freehand') {
    ctx.save();
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.8)';
    ctx.lineWidth = 3.5;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(x + 6, y + h - 6);
    ctx.lineTo(x + w - 6, y + 6);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();

  if (diffState !== 'committed' && node.kind !== 'freehand') {
    drawDiffBadge(ctx, x, y, w, diffState, zoom);
  }
}

export function getEdgeAnchors(a, b) {
  const ax = a.x + a.w / 2;
  const ay = a.y + a.h / 2;
  const bx = b.x + b.w / 2;
  const by = b.y + b.h / 2;
  const dx = bx - ax;
  const dy = by - ay;
  const pad = 6;

  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0
      ? { x1: a.x + a.w + pad, y1: ay, x2: b.x - pad, y2: by, dir: 'h' }
      : { x1: a.x - pad, y1: ay, x2: b.x + b.w + pad, y2: by, dir: 'h' };
  }
  return dy >= 0
    ? { x1: ax, y1: a.y + a.h + pad, x2: bx, y2: b.y - pad, dir: 'v' }
    : { x1: ax, y1: a.y - pad, x2: bx, y2: b.y + b.h + pad, dir: 'v' };
}

export function renderEdge(ctx, edge, nodeMap, { isDark = false, showDiff = true } = {}) {
  const a = nodeMap.get(edge.from);
  const b = nodeMap.get(edge.to);
  if (!a || !b) return;

  const { x1, y1, x2, y2, dir } = getEdgeAnchors(a, b);
  const diffState = showDiff ? edge.diff?.state || 'committed' : 'committed';
  const cfg = DIFF_PALETTE[diffState];
  const color = cfg ? cfg.border : resolveInk(edge.style?.stroke || '#64748b', isDark);
  const sw = edge.style?.strokeWidth ?? 2;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = cfg ? sw + 0.6 : sw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (diffState === 'deleted') {
    ctx.setLineDash([6, 5]);
    ctx.globalAlpha = 0.65;
  } else {
    applyDash(ctx, edge.style?.strokeStyle || 'solid', sw);
  }

  let endAngle = Math.atan2(y2 - y1, x2 - x1);
  let lx = (x1 + x2) / 2;
  let ly = (y1 + y2) / 2 - 12;

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  if (edge.routing === 'straight') {
    ctx.lineTo(x2, y2);
  } else if (edge.routing === 'elbow') {
    if (dir === 'h') {
      const mx = (x1 + x2) / 2;
      ctx.lineTo(mx, y1);
      ctx.lineTo(mx, y2);
      ctx.lineTo(x2, y2);
      endAngle = x2 >= mx ? 0 : Math.PI;
      lx = mx;
      ly = (y1 + y2) / 2 - 10;
    } else {
      const my = (y1 + y2) / 2;
      ctx.lineTo(x1, my);
      ctx.lineTo(x2, my);
      ctx.lineTo(x2, y2);
      endAngle = y2 >= my ? Math.PI / 2 : -Math.PI / 2;
      lx = (x1 + x2) / 2;
      ly = my - 10;
    }
  } else {
    // Smooth curved bezier
    const cx1 = dir === 'h' ? (x1 + x2) / 2 : x1;
    const cy1 = dir === 'h' ? y1 : (y1 + y2) / 2;
    const cx2 = dir === 'h' ? (x1 + x2) / 2 : x2;
    const cy2 = dir === 'h' ? y2 : (y1 + y2) / 2;
    ctx.bezierCurveTo(cx1, cy1, cx2, cy2, x2, y2);
    endAngle = Math.atan2(y2 - cy2, x2 - cx2);
    lx = (x1 + 3 * cx1 + 3 * cx2 + x2) / 8;
    ly = (y1 + 3 * cy1 + 3 * cy2 + y2) / 8 - 10;
  }
  ctx.stroke();

  // Arrowhead
  const head = 12;
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - Math.cos(endAngle - 0.45) * head, y2 - Math.sin(endAngle - 0.45) * head);
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - Math.cos(endAngle + 0.45) * head, y2 - Math.sin(endAngle + 0.45) * head);
  ctx.stroke();

  if (edge.label) {
    ctx.font = '600 13px "Inter", system-ui, sans-serif';
    const tw = ctx.measureText(edge.label).width;
    ctx.fillStyle = isDark ? 'rgba(12,18,32,0.88)' : 'rgba(250,250,249,0.9)';
    ctx.beginPath();
    ctx.roundRect(lx - tw / 2 - 5, ly - 9, tw + 10, 18, 6);
    ctx.fill();
    ctx.fillStyle = cfg ? cfg.border : isDark ? '#cbd5e1' : '#334155';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(edge.label, lx, ly);
  }

  ctx.restore();
}

export function renderSpatialPrompt(ctx, sp) {
  if (!sp || sp.status !== 'pending') return;
  ctx.save();
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 3;
  ctx.shadowColor = 'rgba(239, 68, 68, 0.45)';
  ctx.shadowBlur = 14;
  ctx.setLineDash([]);

  if (Array.isArray(sp.loopPoints) && sp.loopPoints.length > 2) {
    ctx.beginPath();
    ctx.moveTo(sp.loopPoints[0].x, sp.loopPoints[0].y);
    for (let i = 1; i < sp.loopPoints.length; i++) {
      ctx.lineTo(sp.loopPoints[i].x, sp.loopPoints[i].y);
    }
    ctx.stroke();
  } else {
    const { x, y, w, h } = sp.bounds;
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, -0.05, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Mini badge pinned to the circle
  ctx.shadowBlur = 0;
  const label = `Circle-to-Edit: ${sp.instruction}`.slice(0, 40) + (sp.instruction.length > 40 ? '…' : '');
  ctx.font = '600 11.5px "Inter", system-ui, sans-serif';
  const tw = ctx.measureText(label).width;
  const bx = sp.bounds.x;
  const by = sp.bounds.y - 28;
  ctx.fillStyle = '#fef08a';
  ctx.strokeStyle = '#ca8a04';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(bx, by, tw + 16, 23, 7);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#1e293b';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, bx + 8, by + 11.5);
  ctx.restore();
}

export function renderAgentCursor(ctx, agent, trail = []) {
  if (!agent?.cursor?.active) return;
  const { x, y } = agent.cursor;
  const color = agent.color || '#8b5cf6';

  ctx.save();
  // Fading motion trail
  if (trail.length > 1) {
    for (let i = 1; i < trail.length; i++) {
      ctx.strokeStyle = color;
      ctx.globalAlpha = (i / trail.length) * 0.55;
      ctx.lineWidth = 1.5 + (i / trail.length) * 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
      ctx.lineTo(trail[i].x, trail[i].y);
      ctx.stroke();
    }
  }

  // Glowing multiplayer cursor arrow
  ctx.globalAlpha = 1;
  ctx.shadowColor = color;
  ctx.shadowBlur = 16;
  ctx.fillStyle = color;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + 4, y + 19);
  ctx.lineTo(x + 9.5, y + 12.5);
  ctx.lineTo(x + 17.5, y + 11.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Role name pill
  ctx.font = '700 11.5px "Inter", system-ui, sans-serif';
  const tw = ctx.measureText(agent.role).width;
  const px = x + 16;
  const py = y + 18;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(px, py, tw + 16, 22, 999);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(agent.role, px + (tw + 16) / 2, py + 11.5);
  ctx.restore();
}

export function getDocumentBounds(doc, padding = 60) {
  const nodes = doc.nodes || [];
  if (!nodes.length) return { x: -300, y: -200, w: 600, h: 400 };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of nodes) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + n.w);
    maxY = Math.max(maxY, n.y + n.h);
  }
  return {
    x: minX - padding,
    y: minY - padding,
    w: Math.max(200, maxX - minX + padding * 2),
    h: Math.max(160, maxY - minY + padding * 2),
  };
}

export function hitTestNode(node, px, py, pad = 6) {
  if (node.kind === 'freehand') {
    const pts = node.points || [];
    for (let i = 1; i < pts.length; i++) {
      const x1 = node.x + pts[i - 1].x, y1 = node.y + pts[i - 1].y;
      const x2 = node.x + pts[i].x, y2 = node.y + pts[i].y;
      const l2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
      const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2));
      if (Math.hypot(px - (x1 + t * (x2 - x1)), py - (y1 + t * (y2 - y1))) <= pad + 6) return true;
    }
    return false;
  }
  return px >= node.x - pad && px <= node.x + node.w + pad && py >= node.y - pad && py <= node.y + node.h + pad;
}
