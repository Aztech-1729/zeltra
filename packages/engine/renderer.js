import {fitText,contrastInk,textBox} from './typography.js';
import {renderPresentation} from './presentation.js';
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

function parseHexRGB(color) {
  if (typeof color !== 'string') return null;
  const m = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function relLuminance([r, g, b]) {
  const lin = (v) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function rgbToHex(r, g, b) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

// Convert bright pastel/default fills (e.g. #e8f6ee, #f8fafc, #edf2ff) into deep hue-matched
// obsidian-slate surfaces on dark canvases while preserving sticky notes and explicit dark/brand colors.
export function adaptFillForDark(fill, kind = 'rectangle') {
  if (!fill || fill === 'transparent' || fill === 'none' || kind === 'sticky') return fill;
  const rgb = parseHexRGB(fill);
  if (!rgb) return fill;
  const lum = relLuminance(rgb);
  if (lum <= 0.62) return fill;
  // Blend into deep obsidian-slate matching presentation cards (#151b28) while preserving hue tint
  const [r, g, b] = rgb;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const chroma = maxC - minC;
  const avg = (r + g + b) / 3;
  // Neutral fills (#f8fafc, #ffffff) map directly to sleek card slate #182132
  if (chroma < 10) return '#182132';
  // Hue-matched deep tint: extract normalized hue vector and scale gently onto deep #111824
  const dr = (r - avg) / Math.max(1, chroma);
  const dg = (g - avg) / Math.max(1, chroma);
  const db = (b - avg) / Math.max(1, chroma);
  const strength = Math.min(28, 12 + chroma * 0.45);
  return rgbToHex(20 + dr * strength, 28 + dg * strength, 40 + db * strength);
}

export function adaptStrokeForDark(stroke) {
  if (!stroke || stroke === 'transparent' || stroke === 'none') return '#cbd5e1';
  const low = stroke.toLowerCase();
  if (['#0f172a', '#1e293b', '#1e1e1e', '#111827', '#000000'].includes(low)) return '#cbd5e1';
  const rgb = parseHexRGB(stroke);
  if (!rgb) return stroke;
  if (relLuminance(rgb) >= 0.25) return stroke;
  // Gently lift dark colored borders (like #17835c) so they stay crisp on dark canvas
  return rgbToHex(
    rgb[0] + (235 - rgb[0]) * 0.34,
    rgb[1] + (242 - rgb[1]) * 0.34,
    rgb[2] + (248 - rgb[2]) * 0.34
  );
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
  const baseSize=style?.fontSize||18,fontStyle=style?.fontStyle||'hand',weight=fontStyle==='hand'?600:500,ff=getFontFamily(fontStyle);
  const innerW=Math.max(.1,maxW-18),innerH=Number.isFinite(maxH)?Math.max(.1,maxH-12):Infinity;
  const f=fitText(text,{width:innerW,height:innerH,size:baseSize,weight,minSize:9.5,lineHeight:1.18,measure:(s,z,w)=>{ctx.font=w+' '+z+'px '+ff;return ctx.measureText(s).width;}});
  return {...f,innerW,innerH,weight,ff};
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
  lines.forEach((l, i) => ctx.fillText(l, tx, startY + i * lh,innerW));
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

function drawDiffBadge(ctx, x, y, w, diffState, zoom = 1, isDark = false) {
  const cfg = DIFF_PALETTE[diffState];
  if (!cfg) return;
  const safeZoom = Math.max(0.12, Number.isFinite(zoom) ? zoom : 1);
  // Keep badge compact and legible at low zoom without ballooning over nearby arrows on dense boards
  const s = safeZoom < 0.55 ? Math.min(1.55, 0.55 / Math.max(0.25, safeZoom)) : 1;
  const padX = 5.5;
  const bh = 16;
  ctx.save();
  ctx.font = '700 9.2px "Inter", system-ui, sans-serif';
  const tw = ctx.measureText(cfg.text).width;
  const bw = tw + padX * 2;
  const bx = x + w - bw * s;
  const by = y - bh * s - 4 * s;

  ctx.translate(bx, by);
  ctx.scale(s, s);
  ctx.shadowColor = isDark ? 'rgba(0,0,0,0.55)' : 'rgba(15,23,42,0.18)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1;
  ctx.fillStyle = cfg.badgeBg;
  ctx.beginPath();
  ctx.roundRect(0, 0, bw, bh, 999);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = isDark ? 'rgba(15,23,42,0.7)' : 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(cfg.text, bw / 2, bh / 2 + 0.4);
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
  const rawFill = st.fill || 'transparent';
  const fill = isDark && node.kind !== 'frame' ? adaptFillForDark(rawFill, node.kind) : rawFill;
  const hasFill = fill && fill !== 'transparent';
  const rawStroke = st.stroke || '#0f172a';
  const stroke = isDark && node.kind !== 'frame' && node.kind !== 'sticky' ? adaptStrokeForDark(rawStroke) : resolveInk(rawStroke, isDark, false);
  const labelInk = hasFill && node.kind !== 'frame' ? contrastInk(fill, isDark) : resolveInk(rawStroke, isDark, false);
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

  const compNode = isDark && node.component
    ? { ...node, style: { ...st, fill: adaptFillForDark(st.fill || '#edf2ff', node.kind), stroke: adaptStrokeForDark(st.stroke || '#64748b') } }
    : node;

  if (renderPresentation(ctx,node,{isDark})) {
    // Native presentation geometry; review overlays remain outside the card.
  } else if (node.component && renderComponentCard(ctx,compNode,{isDark})) {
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
      ctx.fillStyle = hasFill ? contrastInk(fill, isDark) : (isDark ? '#a5b4fc' : stroke);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(node.label.toUpperCase(), x + 14, y + 10, Math.max(1,w-28));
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
    const box=textBox(node),weight=(st.fontStyle||'hand')==='hand'?700:600,ff=getFontFamily(st.fontStyle||'hand');
    const f=fitText(node.label,{width:box.w,height:box.h,size,weight,measure:(s,z,v)=>{ctx.font=v+' '+z+'px '+ff;return ctx.measureText(s).width;}});
    ctx.font=weight+' '+f.size+'px '+ff;
    f.lines.forEach((line,i)=>ctx.fillText(line,tx,y+i*f.lh,box.w));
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
    drawDiffBadge(ctx, x, y, w, diffState, zoom, isDark);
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
  if (routing !== 'straight') {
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

function rectOverlapsNode(rx, ry, rw, rh, nodeMap, pad = 6) {
  if (!nodeMap) return false;
  for (const n of nodeMap.values()) {
    if (!n || n.kind === 'frame' || n.kind === 'text' || n.kind === 'badge') continue;
    if (rx + rw + pad > n.x && rx - pad < n.x + n.w && ry + rh + pad > n.y && ry - pad < n.y + n.h) return true;
  }
  return false;
}

export function resolveEdgeLabelPosition(g, nodeMap, pw, ph = 18) {
  const lx = g?.lx ?? 0;
  const ly = g?.ly ?? 0;
  if (!nodeMap || !rectOverlapsNode(lx - pw / 2, ly - ph / 2, pw, ph, nodeMap)) return { x: lx, y: ly };

  const candidates = [];
  if (Array.isArray(g.points) && g.points.length >= 2) {
    const segs = [];
    for (let i = 1; i < g.points.length; i++) {
      const [ax, ay] = g.points[i - 1];
      const [bx, by] = g.points[i];
      const len = Math.hypot(bx - ax, by - ay);
      if (len >= 24) segs.push({ ax, ay, bx, by, len });
    }
    segs.sort((a, b) => b.len - a.len);
    for (const s of segs) {
      for (const t of [0.5, 0.35, 0.65, 0.25, 0.75]) {
        candidates.push({ x: s.ax + (s.bx - s.ax) * t, y: s.ay + (s.by - s.ay) * t });
      }
      // Also try shifting slightly outside horizontal/vertical lines
      const nx = -(s.by - s.ay) / s.len;
      const ny = (s.bx - s.ax) / s.len;
      for (const off of [20, -20, 36, -36]) {
        candidates.push({ x: (s.ax + s.bx) / 2 + nx * off, y: (s.ay + s.by) / 2 + ny * off });
      }
    }
  } else {
    for (const off of [22, -22, 40, -40, 60, -60]) {
      candidates.push({ x: lx, y: ly + off });
      candidates.push({ x: lx + off, y: ly });
    }
  }
  for (const c of candidates) {
    if (!rectOverlapsNode(c.x - pw / 2, c.y - ph / 2, pw, ph, nodeMap, 4)) return c;
  }
  // Fallback: nudge cleanly off the first overlapping node's nearest side
  for (const n of nodeMap.values()) {
    if (!n || n.kind === 'frame' || n.kind === 'text' || n.kind === 'badge') continue;
    if (lx + pw / 2 + 6 > n.x && lx - pw / 2 - 6 < n.x + n.w && ly + ph / 2 + 6 > n.y && ly - ph / 2 - 6 < n.y + n.h) {
      const rightX = n.x + n.w + pw / 2 + 12;
      const leftX = n.x - pw / 2 - 12;
      const topY = n.y - ph / 2 - 12;
      const botY = n.y + n.h + ph / 2 + 12;
      const opts = [
        { x: rightX, y: ly, d: Math.abs(rightX - lx) },
        { x: leftX, y: ly, d: Math.abs(leftX - lx) },
        { x: lx, y: topY, d: Math.abs(topY - ly) },
        { x: lx, y: botY, d: Math.abs(botY - ly) },
      ].sort((a, b) => a.d - b.d);
      return { x: opts[0].x, y: opts[0].y };
    }
  }
  return { x: lx, y: ly };
}

export function renderEdgeLabel(ctx, edge, nodeMap, { isDark = false, showDiff = true } = {}) {
  if (!edge?.label) return;
  const g = getEdgeGeometry(edge, nodeMap);
  if (!g) return;
  const diffState = showDiff ? edge.diff?.state || 'committed' : 'committed';
  const cfg = DIFF_PALETTE[diffState];
  ctx.save();
  ctx.font = '600 13px "Inter", system-ui, sans-serif';
  const tw = ctx.measureText(edge.label).width;
  const pw = tw + 14;
  const ph = 20;
  const pos = resolveEdgeLabelPosition(g, nodeMap, pw, ph);
  ctx.fillStyle = isDark ? 'rgba(12,18,32,0.96)' : 'rgba(255,255,255,0.96)';
  ctx.strokeStyle = cfg ? cfg.border : isDark ? 'rgba(100,116,139,0.45)' : 'rgba(148,163,184,0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(pos.x - pw / 2, pos.y - ph / 2, pw, ph, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = cfg ? cfg.border : isDark ? '#e2e8f0' : '#1e293b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(edge.label, pos.x, pos.y);
  ctx.restore();
}

export function renderEdge(ctx, edge, nodeMap, { isDark = false, showDiff = true, isSelected = false, drawLabel = true } = {}) {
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

  ctx.restore();
  if (drawLabel && edge.label) {
    renderEdgeLabel(ctx, edge, nodeMap, { isDark, showDiff });
  }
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

export function renderAgentCursor(ctx, agent, trail = [], opts = {}) {
  if (!agent?.cursor?.active) return;
  const { x, y } = agent.cursor;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const color = agent.color || '#8b5cf6';
  const safeZoom = Math.max(0.1, Number.isFinite(opts.zoom) ? opts.zoom : 1);
  const invScale = 1 / safeZoom;
  // Screen-space invariant scale so arrows and badges stay razor-sharp even at 15%-30% fit-to-screen zoom
  const uiScale = safeZoom < 1 ? invScale : Math.max(0.72, Math.pow(invScale, 0.88));
  const now = Number.isFinite(opts.now) ? opts.now : Date.now();
  const isDark = Boolean(opts.isDark);
  const trailMaxAgeMs = Number.isFinite(opts.trailMaxAgeMs) ? opts.trailMaxAgeMs : 1650;
  const idleFade = Number.isFinite(opts.idleFade) ? Math.max(0, Math.min(1, opts.idleFade)) : 1;
  const pulseActive = opts.pulse !== false;
  const lastMoveTs = Number.isFinite(agent.cursor.ts) ? agent.cursor.ts : now;
  const moveAge = Math.max(0, now - lastMoveTs);
  const isRecentlyMoving = moveAge < 4500;

  ctx.save();

  // 1. Crisp tapered, time-fading smooth motion trail (world coordinates, screen-invariant stroke widths)
  if (Array.isArray(trail) && trail.length > 1) {
    const validPts = trail.filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y));
    const len = validPts.length;
    if (len > 1) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const maxWidth = 5.2 * uiScale;
      const minWidth = 0.8 * uiScale;

      for (let i = 1; i < len; i++) {
        const p0 = validPts[i - 1];
        const p1 = validPts[i];
        const segDist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        if (segDist < 0.05) continue;

        const t = i / (len - 1);
        const ageAlpha = Number.isFinite(p1.ts)
          ? Math.max(0, 1 - Math.max(0, now - p1.ts) / trailMaxAgeMs)
          : 1;
        if (ageAlpha <= 0.01) continue;

        // Smooth midpoint curve segment for organic ribbon flow
        const pPrev = i > 1 ? validPts[i - 2] : p0;
        const m0x = (pPrev.x + p0.x) / 2;
        const m0y = (pPrev.y + p0.y) / 2;
        const m1x = (p0.x + p1.x) / 2;
        const m1y = (p0.y + p1.y) / 2;
        const endX = i === len - 1 ? p1.x : m1x;
        const endY = i === len - 1 ? p1.y : m1y;

        const alpha = Math.pow(t, 1.35) * ageAlpha * 0.62 * idleFade;
        const w = minWidth + (maxWidth - minWidth) * Math.pow(t, 1.15);

        // Soft outer glow streak
        ctx.strokeStyle = color;
        ctx.globalAlpha = alpha * 0.42;
        ctx.lineWidth = w * 2.1;
        ctx.beginPath();
        ctx.moveTo(m0x, m0y);
        ctx.quadraticCurveTo(p0.x, p0.y, endX, endY);
        ctx.stroke();

        // Crisp tapered core ribbon
        ctx.globalAlpha = alpha;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(m0x, m0y);
        ctx.quadraticCurveTo(p0.x, p0.y, endX, endY);
        ctx.stroke();

        // Fine bright center highlight near cursor head
        if (t > 0.55) {
          ctx.strokeStyle = '#ffffff';
          ctx.globalAlpha = alpha * (t - 0.55) * 0.9;
          ctx.lineWidth = Math.max(0.5 * uiScale, w * 0.28);
          ctx.beginPath();
          ctx.moveTo(m0x, m0y);
          ctx.quadraticCurveTo(p0.x, p0.y, endX, endY);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  // Transform into screen-invariant space anchored at the exact world hotspot (x, y)
  ctx.translate(x, y);
  ctx.scale(uiScale, uiScale);
  ctx.globalAlpha = idleFade;

  // 2. Subtle ambient glow halo & expanding active pulse ring at pointer tip
  const haloR = isRecentlyMoving ? 19 : 14;
  const halo = ctx.createRadialGradient(0, 0, 1, 0, 0, haloR);
  halo.addColorStop(0, color);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalAlpha = idleFade * (isRecentlyMoving ? 0.34 : 0.18);
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, haloR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (pulseActive) {
    const period = isRecentlyMoving ? 1350 : 2200;
    const phase = (now % period) / period;
    const ringR = 3 + phase * (isRecentlyMoving ? 16 : 11);
    const ringAlpha = (1 - phase) * (isRecentlyMoving ? 0.55 : 0.28) * idleFade;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = ringAlpha;
    ctx.lineWidth = isRecentlyMoving ? 1.8 : 1.3;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Sharp multiplayer vector arrow with crisp rim & elevation shadow
  ctx.save();
  ctx.shadowColor = isDark ? 'rgba(0,0,0,0.68)' : 'rgba(15,23,42,0.34)';
  ctx.shadowBlur = 9;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 2.5;
  ctx.fillStyle = color;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.9;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(3.2, 18.5);
  ctx.lineTo(8.6, 12.6);
  ctx.lineTo(16.8, 11.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Tiny crisp hotspot pin at exact tip
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = 0.92 * idleFade;
  ctx.beginPath();
  ctx.arc(1.2, 1.8, 1.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 4. Readable Agent Name Badge with live pulsing dot
  const roleLabel = String(agent.role || agent.name || agent.id || 'Agent');
  const statusHint = agent.cursor.label ? ` · ${String(agent.cursor.label).slice(0, 18)}` : '';
  const badgeText = roleLabel + statusHint;
  ctx.font = '700 11.5px "Inter", ui-sans-serif, system-ui, -apple-system, sans-serif';
  const tw = ctx.measureText(badgeText).width;
  const dotSpace = 12;
  const padL = 9;
  const padR = 10;
  const bh = 22;
  const bw = tw + dotSpace + padL + padR;
  const px = 14;
  const py = 16;

  // Pill drop shadow + fill
  ctx.save();
  ctx.shadowColor = isDark ? 'rgba(0,0,0,0.62)' : 'rgba(15,23,42,0.24)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(px, py, bw, bh, 999);
  ctx.fill();
  ctx.restore();

  // Crisp pill rim border for separation over busy diagrams
  ctx.save();
  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.42)' : 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.roundRect(px, py, bw, bh, 999);
  ctx.stroke();
  ctx.restore();

  // Contrast-safe badge ink
  const textInk = contrastInk(color, false);
  const dotX = px + padL + 2.5;
  const dotY = py + bh / 2;

  // Live pulsing status dot inside badge
  const dotPulse = pulseActive ? 0.55 + 0.45 * Math.sin((now / 280) + (roleLabel.length * 1.7)) : 1;
  ctx.save();
  ctx.fillStyle = textInk === '#ffffff' || textInk === '#f8fafc' ? '#ecfdf5' : '#065f46';
  ctx.globalAlpha = idleFade * (0.28 + dotPulse * 0.25);
  ctx.beginPath();
  ctx.arc(dotX, dotY, 4.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = idleFade * (0.72 + dotPulse * 0.28);
  ctx.beginPath();
  ctx.arc(dotX, dotY, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Crisp role label text
  ctx.fillStyle = textInk === '#111827' || textInk === '#0f172a' ? '#0f172a' : '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, px + padL + dotSpace, py + bh / 2 + 0.4);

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
  // Include routed connectors/control points to avoid cropping detours in exports.
  const map=new Map(nodes.map(n=>[n.id,n]));
  for(const e of doc.edges||[]){const g=getEdgeGeometry(e,map);if(!g)continue;for(const [x,y] of g.points||[[g.x1,g.y1],[g.x2,g.y2],[g.cx1,g.cy1],[g.cx2,g.cy2]]){minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);}}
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

// Crisp Figma-style magnetic alignment guides rendered in world space while dragging nodes.
export function renderAlignmentGuides(ctx, guides = [], { zoom = 1, isDark = false } = {}) {
  if (!Array.isArray(guides) || guides.length === 0) return;
  const safeZoom = Math.max(0.1, Number.isFinite(zoom) ? zoom : 1);
  const inv = 1 / safeZoom;
  const color = isDark ? '#f472b6' : '#db2777';
  const tick = 3.5 * inv;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.25 * inv;
  ctx.setLineDash([5 * inv, 4 * inv]);
  ctx.globalAlpha = 0.92;

  for (const g of guides) {
    if (!g || !Number.isFinite(g.pos) || !Number.isFinite(g.start) || !Number.isFinite(g.end)) continue;
    ctx.beginPath();
    if (g.axis === 'x') {
      ctx.moveTo(g.pos, g.start);
      ctx.lineTo(g.pos, g.end);
    } else if (g.axis === 'y') {
      ctx.moveTo(g.start, g.pos);
      ctx.lineTo(g.end, g.pos);
    } else continue;
    ctx.stroke();

    // Small diamond end-caps marking aligned extents
    ctx.save();
    ctx.setLineDash([]);
    for (const endVal of [g.start, g.end]) {
      const ex = g.axis === 'x' ? g.pos : endVal;
      const ey = g.axis === 'x' ? endVal : g.pos;
      ctx.beginPath();
      ctx.moveTo(ex, ey - tick);
      ctx.lineTo(ex + tick, ey);
      ctx.lineTo(ex, ey + tick);
      ctx.lineTo(ex - tick, ey);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}
