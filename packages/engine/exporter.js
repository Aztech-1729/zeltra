import {fitText,textBox,contrastInk} from './typography.js';
import {presentationSVG,isPresentation} from './presentation.js';
import {orthogonalSVGPath} from './router.js';
import { componentCardSVG } from './component-render.js';
// @zeltra/engine — Export helpers for .zeltra.json, SVG vector, and PNG (2x HD)
import { getDocumentBounds, getEdgeGeometry, getFontFamily, isSafeImageSrc, renderEdge, renderNode, resolveInk } from './renderer.js';

export function exportToPNG(doc, { isDark = true, scale = 2, withBackground = true, showDiff=true } = {}) {
  if(!showDiff)doc={...doc,nodes:doc.nodes.filter(n=>n.diff?.state!=='deleted'),edges:doc.edges.filter(e=>e.diff?.state!=='deleted'&&doc.nodes.some(n=>n.id===e.from&&n.diff?.state!=='deleted')&&doc.nodes.some(n=>n.id===e.to&&n.diff?.state!=='deleted'))};
  const b = getDocumentBounds(doc, 64);
  const canvas = document.createElement('canvas');
  // Bound raster memory; large boards remain exportable as vector SVG.
  scale=Math.min(scale,16384/b.w,16384/b.h,Math.sqrt(64000000/(b.w*b.h)));
  canvas.width = Math.max(1,Math.ceil(b.w * scale));
  canvas.height = Math.max(1,Math.ceil(b.h * scale));
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);

  if (withBackground) {
    ctx.fillStyle = isDark ? '#0c1220' : '#f3f7fc';
    ctx.fillRect(0, 0, b.w, b.h);
  }
  ctx.translate(-b.x, -b.y);
  const docNodes = doc.nodes || [];
  const docEdges = doc.edges || [];
  const nodeMap = new Map(docNodes.map((n) => [n.id, n]));
  for (const n of docNodes.filter((x) => x.kind === 'frame')) renderNode(ctx, n, { isDark,showDiff });
  for (const e of docEdges) renderEdge(ctx, e, nodeMap, { isDark,showDiff });
  for (const n of docNodes.filter((x) => x.kind !== 'frame')) renderNode(ctx, n, { isDark,showDiff });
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
export function exportToSVG(doc, { isDark = true, withBackground = true, showDiff=true } = {}) {
  if(!showDiff){const nodes=doc.nodes.filter(n=>n.diff?.state!=='deleted').map(n=>({...n,diff:{state:'committed'}})),ids=new Set(nodes.map(n=>n.id));doc={...doc,nodes,edges:doc.edges.filter(e=>e.diff?.state!=='deleted'&&ids.has(e.from)&&ids.has(e.to)).map(e=>({...e,diff:{state:'committed'}}))};}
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
    const g=getEdgeGeometry(e,nodes);if(!g)return '';
    const {x1,y1,x2,y2,startAngle,endAngle,lx,ly}=g;
    const route=g.points?orthogonalSVGPath(g.points):g.routing==='straight'?'M '+x1+' '+y1+' L '+x2+' '+y2:'M '+x1+' '+y1+' C '+g.cx1+' '+g.cy1+' '+g.cx2+' '+g.cy2+' '+x2+' '+y2;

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
        ? `<text x="${lx}" y="${ly}" fill="${ink}" font-size="13" text-anchor="middle">${esc(e.label)}</text>`
        : '')
    );
  });

  function nodeSVG(n) {
    if(isPresentation(n))return presentationSVG(n,{isDark,showDiff});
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

    const box=textBox(n),rawAlign=st.textAlign,align=n.kind==='frame'?'left':rawAlign||(n.kind==='text'?'left':'center');
    const anchor=align==='left'?'start':align==='right'?'end':'middle',tx=align==='left'?box.x:align==='right'?box.x+box.w:box.x+box.w/2;
    const labelInk=fill!=='none'&&n.kind!=='frame'&&n.kind!=='text'?contrastInk(st.fill,isDark):ink;
    let labels='';
    if(n.kind!=='freehand'&&n.kind!=='image'&&n.label){
      const fitted=fitText(n.kind==='frame'?String(n.label).toUpperCase():n.label,{width:box.w,height:box.h,size:st.fontSize||18,weight:st.fontStyle==='hand'?600:500,lineHeight:1.18});
      const top=box.top?box.y:box.y+(box.h-fitted.lines.length*fitted.lh)/2;
      labels=fitted.lines.map((line,i)=>'<text x="'+tx+'" y="'+(top+(i+.5)*fitted.lh)+'" fill="'+labelInk+'" font-size="'+fitted.size+'" font-family="'+esc(getFontFamily(st.fontStyle))+'" text-anchor="'+anchor+'" dominant-baseline="central">'+esc(line)+'</text>').join('');
    }

    const strike =
      n.diff?.state === 'deleted' && n.kind !== 'freehand'
        ? `<path d="M ${x + 6} ${y + h - 6} L ${x + w - 6} ${y + 6}" stroke="#ef4444" stroke-width="3.5"/>`
        : '';
    return `<g opacity="${esc((st.opacity ?? 100) / 100 * (n.diff?.state === 'deleted' ? 0.68 : 1))}">${shape}${labels}${strike}</g>`;
  }

  const bg = withBackground
    ? `<rect width="${b.w}" height="${b.h}" fill="${isDark ? '#0c1220' : '#f3f7fc'}"/>`
    : '';
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${b.w} ${b.h}" width="${b.w}" height="${b.h}"><metadata>${esc(exportAssetNotices(doc))}</metadata>${bg}<g transform="translate(${-b.x} ${-b.y})">` +
    docNodes.filter((n) => n.kind === 'frame').map(nodeSVG).join('') +
    edgeSVG.join('') +
    docNodes.filter((n) => n.kind !== 'frame').map(nodeSVG).join('') +
    `</g></svg>`
  );
}
