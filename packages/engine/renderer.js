import { routeOrthogonal, polylineGeometry, edgePorts, portVector } from './router.js';
import { renderComponentCard } from './component-render.js';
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

const imageCache = new Map();
const imageLoadCallbacks = new Map();

export function isSafeImageSrc(src) {
  return (
    typeof src === 'string' &&
    src.length > 0 &&
    src.length <= 5_500_000 &&
    (/^data:image\/(?:png|jpeg|jpg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(src) ||
      /^(?:\/|\.{1,2}\/)?[A-Za-z0-9._\-/]+\.(?:png|jpe?g|gif|webp)$/i.test(src))
  );
}

function getOrLoadImage(src, onImageLoad) {
  if (!isSafeImageSrc(src)) return null;
  let img = imageCache.get(src);
  if (!img) {
    if (typeof Image === 'undefined') return null;
    img = new Image();
    imageCache.set(src, img);
    if (typeof onImageLoad === 'function') {
      const cbs = imageLoadCallbacks.get(src) || new Set();
      cbs.add(onImageLoad);
      imageLoadCallbacks.set(src, cbs);
    }
    img.onload = () => {
      const cbs = imageLoadCallbacks.get(src);
      imageLoadCallbacks.delete(src);
      if (cbs) for (const cb of cbs) cb();
    };
    img.onerror = () => {
      imageLoadCallbacks.delete(src);
    };
    img.src = src;
    return img;
  }
  if (!img.complete && typeof onImageLoad === 'function') {
    const cbs = imageLoadCallbacks.get(src) || new Set();
    cbs.add(onImageLoad);
    imageLoadCallbacks.set(src, cbs);
  }
  return img;
}

export function fitLabelLayout(ctx, text, maxW, maxH, style) {
  const baseSize = style?.fontSize || 18;
  const minSize = 9.5;
  const fontStyle = style?.fontStyle || 'hand';
  const weight = fontStyle === 'hand' ? 600 : 500;
  const ff = getFontFamily(fontStyle);
  const innerW = Math.max(44, maxW - 18);
  const hasMaxH = Number.isFinite(maxH) && maxH > 0;
  const innerH = hasMaxH ? Math.max(20, maxH - 12) : Infinity;

  let size = baseSize;
  let lines = [];
  let lh = size * 1.18;

  while (size >= minSize) {
    ctx.font = `${weight} ${size}px ${ff}`;
    lines = wrapText(ctx, text, innerW);
    lh = size * 1.18;
    const totalH = lines.length * lh;
    const maxLineW = lines.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0);
    if (totalH <= innerH && maxLineW <= innerW + 2) break;
    size -= 1;
  }

  size = Math.max(minSize, size);
  ctx.font = `${weight} ${size}px ${ff}`;
  lines = wrapText(ctx, text, innerW);
  lh = size * 1.18;
  if (hasMaxH && lines.length * lh > innerH) {
    const maxLines = Math.max(1, Math.floor(innerH / lh));
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      const last = lines[maxLines - 1];
      lines[maxLines - 1] = last.length > 2 ? `${last.slice(0, -1).trimEnd()}…` : last;
    }
  }

  return { size, lh, lines, innerW, innerH, weight, ff };
}

function drawLabel(ctx, text, cx, cy, maxW, maxH, style, color) {
  if (!text) return;
  const align = ['left', 'center', 'right'].includes(style?.textAlign) ? style.textAlign : 'center';
  ctx.save();
  const { size, lh, lines, innerW, innerH, weight, ff } = fitLabelLayout(ctx, text, maxW, maxH, style);
  ctx.font = `${weight} ${size}px ${ff}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (Number.isFinite(innerH)) {
    ctx.beginPath();
    ctx.rect(cx - innerW / 2 - 4, cy - innerH / 2 - 4, innerW + 8, innerH + 8);
    ctx.clip();
  }
  const startY = cy - ((lines.length - 1) * lh) / 2;
  const tx = align === 'left' ? cx - innerW / 2 : align === 'right' ? cx + innerW / 2 : cx;
  lines.forEach((l, i) => ctx.fillText(l, tx, startY + i * lh));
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

function drawLockBadge(ctx, x, y, isDark = false) {
  const bx = x - 4;
  const by = y - 22;
  const bw = 20;
  const bh = 18;
  ctx.save();
  ctx.fillStyle = isDark ? 'rgba(30, 41, 59, 0.92)' : 'rgba(241, 245, 249, 0.95)';
  ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.45)' : 'rgba(100, 116, 139, 0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 999);
  ctx.fill();
  ctx.stroke();

  // Tiny padlock icon
  const icx = bx + bw / 2;
  const icy = by + bh / 2;
  ctx.strokeStyle = isDark ? '#cbd5e1' : '#334155';
  ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(icx, icy - 1.5, 2.7, Math.PI, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(icx - 3.8, icy - 1.2, 7.6, 5.8, 1.4);
  ctx.fill();
  ctx.restore();
}

export function renderNode(ctx, node, { isDark = false, zoom = 1, showDiff = true, onImageLoad, isSelected = false } = {}) {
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

  if (node.component && renderComponentCard(ctx,node,{isDark})) {
    // The branded card is native Canvas geometry; diff and lock overlays follow.
  } else if (node.kind === 'frame') {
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
    drawLabel(ctx, node.label, x + w / 2, y + h / 2, w - 6, h - 8, st, labelInk);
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
    drawLabel(ctx, node.label, x + w / 2, y + h / 2, w * 0.64, h * 0.56, st, labelInk);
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
    drawLabel(ctx, node.label, cx, cy, w * 0.78, h * 0.76, st, labelInk);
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
    const bodyTop = y + ry * 1.55;
    const bodyBottom = y + h - ry * 0.55;
    const bodyH = Math.max(24, bodyBottom - bodyTop);
    drawLabel(ctx, node.label, cx, bodyTop + bodyH / 2, w - 8, bodyH, st, labelInk);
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

    drawLabel(ctx, node.label, x + w / 2, y + h / 2 - 4, w - 10, h - 18, { ...st, fontStyle: st.fontStyle || 'hand' }, '#1e293b');
  } else if (node.kind === 'text') {
    const size = st.fontSize || 28;
    const align = ['left', 'center', 'right'].includes(st.textAlign) ? st.textAlign : 'left';
    const tx = align === 'center' ? x + w / 2 : align === 'right' ? x + w : x;
    ctx.font = `${(st.fontStyle || 'hand') === 'hand' ? 700 : 600} ${size}px ${getFontFamily(st.fontStyle || 'hand')}`;
    ctx.fillStyle = stroke;
    ctx.textAlign = align;
    ctx.textBaseline = 'top';
    String(node.label || '').split('\n').forEach((line, i) => {
      ctx.fillText(line, tx, y + i * size * 1.25);
    });
  } else if (node.kind === 'image') {
    const img = node.src ? getOrLoadImage(node.src, onImageLoad) : null;
    const loaded = !!(img && img.complete && img.naturalWidth > 0);
    if (loaded) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 8);
      ctx.clip();
      if (hasFill) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
      }
      const scale = Math.min(w / img.naturalWidth, h / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      const dx = x + (w - dw) / 2;
      const dy = y + (h - dh) / 2;
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();
    } else {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 8);
      ctx.fillStyle = hasFill ? fill : isDark ? 'rgba(30, 41, 59, 0.55)' : 'rgba(241, 245, 249, 0.85)';
      ctx.fill();
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.5)' : 'rgba(100, 116, 139, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]);

      // Sleek image placeholder icon & status text
      const icx = x + w / 2;
      const icy = y + h / 2 - 8;
      const iw = Math.min(34, w * 0.25);
      const ih = Math.min(26, h * 0.25);
      if (iw >= 14 && ih >= 10) {
        ctx.strokeStyle = isDark ? '#94a3b8' : '#64748b';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(icx - iw / 2, icy - ih / 2, iw, ih, 4);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(icx - iw / 2 + 4, icy + ih / 2 - 5);
        ctx.lineTo(icx - iw / 6, icy - 1);
        ctx.lineTo(icx + iw / 8, icy + ih / 4 - 2);
        ctx.lineTo(icx + iw / 4, icy + 1);
        ctx.lineTo(icx + iw / 2 - 4, icy + ih / 2 - 5);
        ctx.stroke();
      }
      ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
      ctx.font = '600 12px "Inter", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(node.src && isSafeImageSrc(node.src) ? 'Loading image…' : 'Image', icx, icy + ih / 2 + 6);
      ctx.restore();
    }

    if (isSelected) {
      ctx.save();
      ctx.strokeStyle = '#6366f1';
      ctx.lineWidth = Math.max(1.8, sw);
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 8);
      ctx.stroke();
      ctx.restore();
    } else if (loaded && st.stroke && st.stroke !== 'transparent' && sw > 0) {
      ctx.save();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = sw;
      applyDash(ctx, st.strokeStyle || 'solid', sw);
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 8);
      ctx.stroke();
      ctx.restore();
    }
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
  if (node.locked === true) {
    drawLockBadge(ctx, x, y, isDark);
  }
}

export function getEdgeAnchors(a, b, edge = {}) {
  const ax = a.x + a.w / 2;
  const ay = a.y + a.h / 2;
  const bx = b.x + b.w / 2;
  const by = b.y + b.h / 2;
  const dx = bx - ax;
  const dy = by - ay;
  const pad = 6;
  const port=(n,p)=>({north:[n.x+n.w/2,n.y-pad],south:[n.x+n.w/2,n.y+n.h+pad],west:[n.x-pad,n.y+n.h/2],east:[n.x+n.w+pad,n.y+n.h/2]}[p]);
  if(edge.fromPort||edge.toPort){const horizontal=Math.abs(dx)>=Math.abs(dy),start=edge.fromPort||(horizontal?(dx>=0?'east':'west'):(dy>=0?'south':'north')),end=edge.toPort||(horizontal?(dx>=0?'west':'east'):(dy>=0?'north':'south'));const p=port(a,start),q=port(b,end);if(p&&q)return {x1:p[0],y1:p[1],x2:q[0],y2:q[1],dir:['east','west'].includes(start)?'h':'v'};}

  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0
      ? { x1: a.x + a.w + pad, y1: ay, x2: b.x - pad, y2: by, dir: 'h' }
      : { x1: a.x - pad, y1: ay, x2: b.x + b.w + pad, y2: by, dir: 'h' };
  }
  return dy >= 0
    ? { x1: ax, y1: a.y + a.h + pad, x2: bx, y2: b.y - pad, dir: 'v' }
    : { x1: ax, y1: a.y - pad, x2: bx, y2: b.y + b.h + pad, dir: 'v' };
}

export function getEdgeGeometry(edge, nodeMap) {
  const a = nodeMap.get(edge.from);
  const b = nodeMap.get(edge.to);
  if (!a || !b) return null;
  const { x1, y1, x2, y2, dir } = getEdgeAnchors(a, b, edge);
  const routing = edge.routing || 'curved';
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;

  let startAngle = Math.atan2(y1 - y2, x1 - x2);
  let endAngle = Math.atan2(y2 - y1, x2 - x1);
  let lx = mx;
  let ly = my - 12;
  let cx1 = x1;
  let cy1 = y1;
  let cx2 = x2;
  let cy2 = y2;

  if (routing === 'elbow') {
    const route=routeOrthogonal(a,b,edge,nodeMap),g=polylineGeometry(route.points);
    return {x1,y1,x2,y2,dir,mx,my,cx1,cy1,cx2,cy2,routing,points:route.points,clear:route.clear,...g};
  }
  if (routing === 'legacy-elbow') {
    if (dir === 'h') {
      startAngle = mx >= x1 ? Math.PI : 0;
      endAngle = x2 >= mx ? 0 : Math.PI;
      lx = mx;
      ly = my - 10;
    } else {
      startAngle = my >= y1 ? -Math.PI / 2 : Math.PI / 2;
      endAngle = y2 >= my ? Math.PI / 2 : -Math.PI / 2;
      lx = mx;
      ly = my - 10;
    }
  } else if (routing !== 'straight') {
    const ports=edgePorts(a,b,edge),u=portVector(ports.from),v=portVector(ports.to);
    const d=Math.max(24,Math.min(500,Math.hypot(x2-x1,y2-y1)*.45));
    cx1=x1+u[0]*d;cy1=y1+u[1]*d;cx2=x2+v[0]*d;cy2=y2+v[1]*d;
    if (cx1 !== x1 || cy1 !== y1) startAngle = Math.atan2(y1 - cy1, x1 - cx1);
    if (x2 !== cx2 || y2 !== cy2) endAngle = Math.atan2(y2 - cy2, x2 - cx2);
    lx = (x1 + 3 * cx1 + 3 * cx2 + x2) / 8;
    ly = (y1 + 3 * cy1 + 3 * cy2 + y2) / 8 - 10;
  }

  return { x1, y1, x2, y2, dir, mx, my, cx1, cy1, cx2, cy2, startAngle, endAngle, lx, ly, routing };
}

function traceEdgePath(ctx, g) {
  ctx.beginPath();
  ctx.moveTo(g.x1, g.y1);
  if(g.points){for(const [x,y] of g.points.slice(1))ctx.lineTo(x,y);}
  else if (g.routing === 'straight') {
    ctx.lineTo(g.x2, g.y2);
  } else if (g.routing === 'elbow') {
    if (g.dir === 'h') {
      ctx.lineTo(g.mx, g.y1);
      ctx.lineTo(g.mx, g.y2);
      ctx.lineTo(g.x2, g.y2);
    } else {
      ctx.lineTo(g.x1, g.my);
      ctx.lineTo(g.x2, g.my);
      ctx.lineTo(g.x2, g.y2);
    }
  } else {
    ctx.bezierCurveTo(g.cx1, g.cy1, g.cx2, g.cy2, g.x2, g.y2);
  }
}

function drawArrowhead(ctx, x, y, angle, head = 12) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - Math.cos(angle - 0.45) * head, y - Math.sin(angle - 0.45) * head);
  ctx.moveTo(x, y);
  ctx.lineTo(x - Math.cos(angle + 0.45) * head, y - Math.sin(angle + 0.45) * head);
  ctx.stroke();
}

export function renderEdge(ctx, edge, nodeMap, { isDark = false, showDiff = true, isSelected = false } = {}) {
  const g = getEdgeGeometry(edge, nodeMap);
  if (!g) return;

  const diffState = showDiff ? edge.diff?.state || 'committed' : 'committed';
  const cfg = DIFF_PALETTE[diffState];
  const color = cfg ? cfg.border : resolveInk(edge.style?.stroke || '#64748b', isDark);
  const sw = edge.style?.strokeWidth ?? 2;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (isSelected) {
    ctx.save();
    ctx.strokeStyle = isDark ? 'rgba(129, 140, 248, 0.85)' : 'rgba(99, 102, 241, 0.85)';
    ctx.lineWidth = sw + 8;
    ctx.setLineDash([8, 6]);
    ctx.globalAlpha = 0.55;
    traceEdgePath(ctx, g);
    ctx.stroke();
    ctx.restore();
  }

  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = cfg ? sw + 0.6 : sw;
  if (diffState === 'deleted') {
    ctx.setLineDash([6, 5]);
    ctx.globalAlpha = 0.65;
  } else {
    applyDash(ctx, edge.style?.strokeStyle || 'solid', sw);
  }

  traceEdgePath(ctx, g);
  ctx.stroke();

  // Arrowheads
  const head = 12;
  ctx.setLineDash([]);
  if (edge.arrowStart === true) drawArrowhead(ctx, g.x1, g.y1, g.startAngle, head);
  if (edge.arrowEnd !== false) drawArrowhead(ctx, g.x2, g.y2, g.endAngle, head);

  if (edge.label) {
    ctx.font = '600 13px "Inter", system-ui, sans-serif';
    const tw = ctx.measureText(edge.label).width;
    ctx.fillStyle = isDark ? 'rgba(12,18,32,0.88)' : 'rgba(250,250,249,0.9)';
    ctx.beginPath();
    ctx.roundRect(g.lx - tw / 2 - 5, g.ly - 9, tw + 10, 18, 6);
    ctx.fill();
    ctx.fillStyle = cfg ? cfg.border : isDark ? '#cbd5e1' : '#334155';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(edge.label, g.lx, g.ly);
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

function distToSegment(px, py, x1, y1, x2, y2) {
  const l2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2));
  return Math.hypot(px - (x1 + t * (x2 - x1)), py - (y1 + t * (y2 - y1)));
}

function cubicPoint(p0, p1, p2, p3, t) {
  const mt = 1 - t;
  return mt ** 3 * p0 + 3 * mt ** 2 * t * p1 + 3 * mt * t ** 2 * p2 + t ** 3 * p3;
}

export function getResizeHandles(bounds) {
  if (!bounds) return [];
  const { x, y, w, h } = bounds;
  const mx = x + w / 2;
  const my = y + h / 2;
  return [
    { id: 'nw', x, y, cursor: 'nwse-resize' },
    { id: 'n', x: mx, y, cursor: 'ns-resize' },
    { id: 'ne', x: x + w, y, cursor: 'nesw-resize' },
    { id: 'e', x: x + w, y: my, cursor: 'ew-resize' },
    { id: 'se', x: x + w, y: y + h, cursor: 'nwse-resize' },
    { id: 's', x: mx, y: y + h, cursor: 'ns-resize' },
    { id: 'sw', x, y: y + h, cursor: 'nesw-resize' },
    { id: 'w', x, y: my, cursor: 'ew-resize' },
  ];
}

export function getSelectionBounds(nodes) {
  if (!Array.isArray(nodes) || nodes.length === 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of nodes) {
    if (!n) continue;
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + n.w);
    maxY = Math.max(maxY, n.y + n.h);
  }
  if (!Number.isFinite(minX)) return null;
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export function computeFreehandBounds(absPts) {
  if (!Array.isArray(absPts) || absPts.length === 0) {
    return { x: 0, y: 0, w: 8, h: 8, points: [] };
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of absPts) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return {
    x: minX,
    y: minY,
    w: Math.max(8, maxX - minX),
    h: Math.max(8, maxY - minY),
    points: absPts.map((p) => ({ x: p.x - minX, y: p.y - minY })),
  };
}

export function hitTestEdge(edge, nodeMap, px, py, tol = 8) {
  const g = getEdgeGeometry(edge, nodeMap);
  if (!g) return false;
  if(g.points)return g.points.slice(1).some((p,i)=>distToSegment(px,py,...g.points[i],...p)<=tol);
  if (g.routing === 'straight') {
    return distToSegment(px, py, g.x1, g.y1, g.x2, g.y2) <= tol;
  }
  if (g.routing === 'elbow') {
    if (g.dir === 'h') {
      return (
        distToSegment(px, py, g.x1, g.y1, g.mx, g.y1) <= tol ||
        distToSegment(px, py, g.mx, g.y1, g.mx, g.y2) <= tol ||
        distToSegment(px, py, g.mx, g.y2, g.x2, g.y2) <= tol
      );
    }
    return (
      distToSegment(px, py, g.x1, g.y1, g.x1, g.my) <= tol ||
      distToSegment(px, py, g.x1, g.my, g.x2, g.my) <= tol ||
      distToSegment(px, py, g.x2, g.my, g.x2, g.y2) <= tol
    );
  }
  const steps = 28;
  let prevX = g.x1;
  let prevY = g.y1;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const cx = cubicPoint(g.x1, g.cx1, g.cx2, g.x2, t);
    const cy = cubicPoint(g.y1, g.cy1, g.cy2, g.y2, t);
    if (distToSegment(px, py, prevX, prevY, cx, cy) <= tol) return true;
    prevX = cx;
    prevY = cy;
  }
  return false;
}

export function hitTestNode(node, px, py, pad = 6, edgeOrHeader = false) {
  if (node.kind === 'freehand') {
    const pts = node.points || [];
    for (let i = 1; i < pts.length; i++) {
      const x1 = node.x + pts[i - 1].x, y1 = node.y + pts[i - 1].y;
      const x2 = node.x + pts[i].x, y2 = node.y + pts[i].y;
      if (distToSegment(px, py, x1, y1, x2, y2) <= pad + 6) return true;
    }
    return false;
  }
  if (node.kind === 'frame' && edgeOrHeader) {
    const inHeader = px >= node.x - pad && px <= node.x + node.w + pad && py >= node.y - pad && py <= node.y + 28;
    if (inHeader) return true;
    const edgeTol = pad + 6;
    const inOuter =
      px >= node.x - edgeTol &&
      px <= node.x + node.w + edgeTol &&
      py >= node.y - edgeTol &&
      py <= node.y + node.h + edgeTol;
    if (!inOuter) return false;
    return (
      Math.abs(px - node.x) <= edgeTol ||
      Math.abs(px - (node.x + node.w)) <= edgeTol ||
      Math.abs(py - node.y) <= edgeTol ||
      Math.abs(py - (node.y + node.h)) <= edgeTol
    );
  }
  return px >= node.x - pad && px <= node.x + node.w + pad && py >= node.y - pad && py <= node.y + node.h + pad;
}
