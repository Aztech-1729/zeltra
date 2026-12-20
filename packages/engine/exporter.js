import { componentCardSVG } from './component-render.js';
// @zeltra/engine — Export helpers for .zeltra.json, SVG vector, and PNG (2x HD)
import { getDocumentBounds, getEdgeAnchors, getFontFamily, isSafeImageSrc, renderEdge, renderNode, resolveInk } from './renderer.js';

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
  const docNodes = doc.nodes || [];
  const docEdges = doc.edges || [];
  const nodeMap = new Map(docNodes.map((n) => [n.id, n]));
  for (const n of docNodes.filter((x) => x.kind === 'frame')) renderNode(ctx, n, { isDark });
  for (const e of docEdges) renderEdge(ctx, e, nodeMap, { isDark });
  for (const n of docNodes.filter((x) => x.kind !== 'frame')) renderNode(ctx, n, { isDark });
  return canvas.toDataURL('image/png');
}

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function arrowPath(x, y, angle, head = 12) {
  return [angle - 0.45, angle + 0.45]
    .map((t) => `M ${x} ${y} L ${x - head * Math.cos(t)} ${y - head * Math.sin(t)}`)
    .join(' ');
}

// Vector geometry mirrors the canvas shapes; rough ink is intentionally clean.
export function exportAssetNotices(doc){
  const seen=new Map();
  for(const n of doc.nodes||[])if(n.component){const c=n.component,key=c.sourceId||c.id;seen.set(key,[c.name,key,c.source,c.license,c.revision].filter(Boolean).join(' | '));}
  return 'Zeltra component asset credits\nThird-party artwork and brand marks retain their upstream license and trademark terms.\n'+[...seen.values()].sort().join('\n')+'\n';
}
export function exportToSVG(doc, { isDark = true, withBackground = true } = {}) {
  const b = getDocumentBounds(doc, 64);
  const docNodes = doc.nodes || [];
  const docEdges = doc.edges || [];
  const nodes = new Map(docNodes.map((n) => [n.id, n]));
  const palette = { added: '#10b981', modified: '#f59e0b', deleted: '#ef4444' };
  const stroke = (item) => esc(palette[item.diff?.state] || resolveInk(item.style?.stroke, isDark));
  const dash = (item) =>
    item.diff?.state === 'deleted' || item.style?.strokeStyle === 'dashed'
      ? ' stroke-dasharray="8 6"'
      : item.style?.strokeStyle === 'dotted'
        ? ' stroke-dasharray="2 5"'
        : '';

  const edgeSVG = docEdges.map((e) => {
    const a = nodes.get(e.from);
    const z = nodes.get(e.to);
    if (!a || !z) return '';
    const { x1, y1, x2, y2, dir } = getEdgeAnchors(a, z, e);
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    let route = `M ${x1} ${y1} L ${x2} ${y2}`;
    let startAngle = Math.atan2(y1 - y2, x1 - x2);
    let endAngle = Math.atan2(y2 - y1, x2 - x1);

    if (e.routing === 'elbow') {
      if (dir === 'h') {
        route = `M ${x1} ${y1} H ${mx} V ${y2} H ${x2}`;
        startAngle = mx >= x1 ? Math.PI : 0;
        endAngle = x2 >= mx ? 0 : Math.PI;
      } else {
        route = `M ${x1} ${y1} V ${my} H ${x2} V ${y2}`;
        startAngle = my >= y1 ? -Math.PI / 2 : Math.PI / 2;
        endAngle = y2 >= my ? Math.PI / 2 : -Math.PI / 2;
      }
    } else if (e.routing !== 'straight') {
      const c1 = dir === 'h' ? [mx, y1] : [x1, my];
      const c2 = dir === 'h' ? [mx, y2] : [x2, my];
      route = `M ${x1} ${y1} C ${c1.join(' ')} ${c2.join(' ')} ${x2} ${y2}`;
      if (c1[0] !== x1 || c1[1] !== y1) startAngle = Math.atan2(y1 - c1[1], x1 - c1[0]);
      if (x2 !== c2[0] || y2 !== c2[1]) endAngle = Math.atan2(y2 - c2[1], x2 - c2[0]);
    }

    const arrowParts = [];
    if (e.arrowStart === true) arrowParts.push(arrowPath(x1, y1, startAngle));
    if (e.arrowEnd !== false) arrowParts.push(arrowPath(x2, y2, endAngle));
    const arrowEl = arrowParts.length ? `<path d="${arrowParts.join(' ')}"/>` : '';

    const ink = stroke(e);
    const sw = esc(e.style?.strokeWidth ?? 2);
    return (
      `<g fill="none" stroke="${ink}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">` +
      `<path d="${route}"${dash(e)}/>${arrowEl}</g>` +
      (e.label
        ? `<text x="${mx}" y="${my - 12}" fill="${ink}" font-size="13" text-anchor="middle">${esc(e.label)}</text>`
        : '')
    );
  });

  function nodeSVG(n) {
    if(n.component){const card=componentCardSVG(n,{isDark});if(card)return card;}
    const { x, y, w, h } = n;
    const cx = x + w / 2;
    const cy = y + h / 2;
    const st = n.style || {};
    const ink = stroke(n);
    const fill = esc(st.fill === 'transparent' ? 'none' : st.fill || 'none');
    const sw = st.strokeWidth ?? 2;
    const attrs = ` fill="${fill}" stroke="${ink}" stroke-width="${esc(sw)}"${dash(n)}`;
    let shape = '';

    switch (n.kind) {
      case 'ellipse':
        shape = `<ellipse cx="${cx}" cy="${cy}" rx="${w / 2}" ry="${h / 2}"${attrs}/>`;
        break;
      case 'diamond':
        shape = `<polygon points="${[cx + ',' + y, x + w + ',' + cy, cx + ',' + (y + h), x + ',' + cy].join(' ')}"${attrs}/>`;
        break;
      case 'cylinder': {
        const ry = Math.min(16, h * 0.2);
        shape =
          `<path d="M ${x} ${y + ry} A ${w / 2} ${ry} 0 0 1 ${x + w} ${y + ry} V ${y + h - ry} A ${w / 2} ${ry} 0 0 1 ${x} ${y + h - ry} Z"${attrs}/>` +
          `<ellipse cx="${cx}" cy="${y + ry}" rx="${w / 2}" ry="${ry}"${attrs}/>`;
        break;
      }
      case 'sticky': {
        const f = Math.min(18, w * 0.18, h * 0.18);
        shape =
          `<polygon points="${[x + ',' + y, x + w + ',' + y, x + w + ',' + (y + h - f), x + w - f + ',' + (y + h), x + ',' + (y + h)].join(' ')}"${attrs}/>` +
          `<path d="M ${x + w - f} ${y + h} V ${y + h - f} H ${x + w}" fill="none" stroke="${ink}"/>`;
        break;
      }
      case 'image': {
        if (isSafeImageSrc(n.src)) {
          const border =
            st.stroke && st.stroke !== 'transparent' && sw > 0
              ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="none" stroke="${ink}" stroke-width="${esc(sw)}"${dash(n)}/>`
              : '';
          shape =
            `<image href="${esc(n.src)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet"/>` +
            border;
        } else {
          shape = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="none" stroke="${ink}" stroke-width="1.5" stroke-dasharray="6 5"/>`;
        }
        break;
      }
      case 'text':
        break;
      case 'freehand':
        shape = `<polyline points="${(n.points || []).map((p) => x + p.x + ',' + (y + p.y)).join(' ')}" fill="none" stroke="${ink}" stroke-width="${esc(sw)}" stroke-linecap="round" stroke-linejoin="round"/>`;
        break;
      default:
        shape = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10"${attrs}/>`;
    }

    const lines = String(n.label || '').split('\n');
    const size = st.fontSize || 18;
    const labelInk = fill !== 'none' && n.kind !== 'frame' && n.kind !== 'text' ? '#0f172a' : ink;
    const rawAlign = st.textAlign;
    let labels = '';

    if (n.kind !== 'freehand' && n.kind !== 'image' && n.label) {
      if (n.kind === 'frame') {
        labels = lines
          .map(
            (line, i) =>
              `<text x="${x + 14}" y="${y + size + i * size * 1.25}" fill="${labelInk}" font-size="${esc(size)}" font-family="${esc(getFontFamily(st.fontStyle))}" text-anchor="start" dominant-baseline="central">${esc(line)}</text>`
          )
          .join('');
      } else if (n.kind === 'text') {
        const anchor = rawAlign === 'center' ? 'middle' : rawAlign === 'right' ? 'end' : 'start';
        const tx = anchor === 'middle' ? cx : anchor === 'end' ? x + w : x;
        labels = lines
          .map(
            (line, i) =>
              `<text x="${tx}" y="${y + size + i * size * 1.25}" fill="${labelInk}" font-size="${esc(size)}" font-family="${esc(getFontFamily(st.fontStyle))}" text-anchor="${anchor}" dominant-baseline="central">${esc(line)}</text>`
          )
          .join('');
      } else {
        const anchor = rawAlign === 'left' ? 'start' : rawAlign === 'right' ? 'end' : 'middle';
        const tx = anchor === 'start' ? x + 11 : anchor === 'end' ? x + w - 11 : cx;
        const maxH = n.kind === 'cylinder' ? Math.max(24, h - Math.min(16, h * 0.2) * 2.2) : Math.max(24, h - 14);
        const fitSize = Math.max(9.5, Math.min(size, maxH / Math.max(1, lines.length * 1.2)));
        const cyAdjusted = n.kind === 'cylinder' ? cy + Math.min(16, h * 0.2) * 0.45 : cy;
        labels = lines
          .map(
            (line, i) =>
              `<text x="${tx}" y="${cyAdjusted + (i - (lines.length - 1) / 2) * fitSize * 1.2}" fill="${labelInk}" font-size="${esc(fitSize.toFixed(1))}" font-family="${esc(getFontFamily(st.fontStyle))}" text-anchor="${anchor}" dominant-baseline="central">${esc(line)}</text>`
          )
          .join('');
      }
    }

    const strike =
      n.diff?.state === 'deleted' && n.kind !== 'freehand'
        ? `<path d="M ${x + 6} ${y + h - 6} L ${x + w - 6} ${y + 6}" stroke="#ef4444" stroke-width="3.5"/>`
        : '';
    return `<g opacity="${esc((st.opacity ?? 100) / 100 * (n.diff?.state === 'deleted' ? 0.68 : 1))}">${shape}${labels}${strike}</g>`;
  }

  const bg = withBackground
    ? `<rect width="${b.w}" height="${b.h}" fill="${isDark ? '#0c1220' : '#fafaf9'}"/>`
    : '';
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${b.w} ${b.h}" width="${b.w}" height="${b.h}"><metadata>${esc(exportAssetNotices(doc))}</metadata>${bg}<g transform="translate(${-b.x} ${-b.y})">` +
    docNodes.filter((n) => n.kind === 'frame').map(nodeSVG).join('') +
    edgeSVG.join('') +
    docNodes.filter((n) => n.kind !== 'frame').map(nodeSVG).join('') +
    `</g></svg>`
  );
}
