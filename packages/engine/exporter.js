// @zeltra/engine — Export helpers for .zeltra.json, SVG vector, and PNG (2x HD)
import { getDocumentBounds, getEdgeAnchors, getFontFamily, renderEdge, renderNode, resolveInk } from './renderer.js';

export function exportToPNG(doc, { isDark = true, scale = 2, withBackground = true } = {}) {
  const b = getDocumentBounds(doc, 64);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(b.w * scale);
  canvas.height = Math.ceil(b.h * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);

  if (withBackground) {
    ctx.fillStyle = isDark ? '#0c1220' : '#fafaf9';
    ctx.fillRect(0, 0, b.w, b.h);
  }
  ctx.translate(-b.x, -b.y);
  const nodeMap = new Map(doc.nodes.map((n) => [n.id, n]));
  for (const n of doc.nodes.filter((x) => x.kind === 'frame')) renderNode(ctx, n, { isDark });
  for (const e of doc.edges) renderEdge(ctx, e, nodeMap, { isDark });
  for (const n of doc.nodes.filter((x) => x.kind !== 'frame')) renderNode(ctx, n, { isDark });
  return canvas.toDataURL('image/png');
}

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportToSVG(doc, { isDark = true, withBackground = true } = {}) {
  const b = getDocumentBounds(doc, 64);
  const nodeMap = new Map(doc.nodes.map((n) => [n.id, n]));
  const bg = withBackground ? `<rect x="0" y="0" width="${b.w}" height="${b.h}" fill="${isDark ? '#0c1220' : '#fafaf9'}" />` : '';

  const edgeSVG = doc.edges.map((e) => {
    const a = nodeMap.get(e.from);
    const dst = nodeMap.get(e.to);
    if (!a || !dst) return '';
    const { x1, y1, x2, y2 } = getEdgeAnchors(a, dst);
    const color = e.diff?.state === 'added' ? '#10b981' : e.diff?.state === 'deleted' ? '#ef4444' : resolveInk(e.style?.stroke, isDark);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="2" stroke-linecap="round" />`;
  });

  const nodeSVG = doc.nodes.map((n) => {
    const fill = n.style?.fill && n.style.fill !== 'transparent' ? n.style.fill : 'none';
    const stroke = n.diff?.state === 'added' ? '#10b981' : n.diff?.state === 'modified' ? '#f59e0b' : n.diff?.state === 'deleted' ? '#ef4444' : resolveInk(n.style?.stroke, isDark);
    const textInk = fill !== 'none' && n.kind !== 'frame' ? '#0f172a' : stroke;
    const ff = esc(getFontFamily(n.style?.fontStyle || 'hand'));
    const lines = String(n.label || '').split('\n');
    const fs = n.style?.fontSize || 18;
    const labelSVG = lines
      .map((l, i) => `<text x="${n.x + n.w / 2}" y="${n.y + n.h / 2 + (i - (lines.length - 1) / 2) * fs * 1.2}" fill="${textInk}" font-family="${ff}" font-size="${fs}" text-anchor="middle" dominant-baseline="central">${esc(l)}</text>`)
      .join('');
    if (n.kind === 'ellipse' || n.kind === 'cylinder') {
      return `<g><ellipse cx="${n.x + n.w / 2}" cy="${n.y + n.h / 2}" rx="${n.w / 2}" ry="${n.h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="2" />${labelSVG}</g>`;
    }
    return `<g><rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="10" fill="${fill}" stroke="${stroke}" stroke-width="2" />${labelSVG}</g>`;
  });

  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${b.w} ${b.h}" width="${b.w}" height="${b.h}">\n  ${bg}\n  <g transform="translate(${-b.x}, ${-b.y})">\n    ${edgeSVG.join('\n    ')}\n    ${nodeSVG.join('\n    ')}\n  </g>\n</svg>`;
}
