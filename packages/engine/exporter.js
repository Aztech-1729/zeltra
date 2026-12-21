import {fitText,textBox,contrastInk,estimateWidth} from './typography.js';
import {presentationSVG,isPresentation} from './presentation.js';
import {orthogonalSVGPath} from './router.js';
import { componentCardSVG } from './component-render.js';
import { validateDocument } from '../schema/index.js';
// @zeltra/engine — Export helpers for .zeltra.json, SVG vector, and PNG (2x HD)
import { adaptFillForDark, adaptStrokeForDark, getDocumentBounds, getEdgeGeometry, getFontFamily, isSafeImageSrc, renderEdge, renderEdgeLabel, renderNode, resolveEdgeLabelPosition, resolveInk } from './renderer.js';

export function exportToPNG(doc, { isDark = true, scale = 2, withBackground = true, showDiff=true } = {}) {
  const safeNodes=doc?.nodes||[],safeEdges=doc?.edges||[];
  if(!showDiff){const nodes=safeNodes.filter(n=>n.diff?.state!=='deleted'),ids=new Set(nodes.map(n=>n.id));doc={...doc,nodes,edges:safeEdges.filter(e=>e.diff?.state!=='deleted'&&ids.has(e.from)&&ids.has(e.to))};}
  const b = getDocumentBounds(doc, 64);
  const bw = Math.max(1, b.w), bh = Math.max(1, b.h);
  const canvas = document.createElement('canvas');
  // Bound raster memory; large boards remain exportable as vector SVG.
  scale=Math.min(scale,16384/bw,16384/bh,Math.sqrt(64000000/(bw*bh)));
  canvas.width = Math.max(1,Math.ceil(bw * scale));
  canvas.height = Math.max(1,Math.ceil(bh * scale));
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
  for (const e of docEdges) renderEdge(ctx, e, nodeMap, { isDark,showDiff,drawLabel:false });
  for (const n of docNodes.filter((x) => x.kind !== 'frame')) renderNode(ctx, n, { isDark,showDiff });
  for (const e of docEdges) if (e.label) renderEdgeLabel(ctx, e, nodeMap, { isDark,showDiff });
  return canvas.toDataURL('image/png');
}

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const MAX_EMBEDDED_SCENE_BYTES = 16 * 1024 * 1024;
const MAX_SVG_IMPORT_BYTES = 32 * 1024 * 1024;
const unescXML = (s) =>
  String(s ?? '').replace(/&(amp|lt|gt|quot|apos);/g, (_, e) =>
    ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[e]
  );

export function extractSceneFromSVG(svgText) {
  if (typeof svgText !== 'string' || !svgText.length || svgText.length > MAX_SVG_IMPORT_BYTES) {
    throw new Error('Expected bounded SVG text');
  }
  const match = svgText.match(/<desc\b[^>]*\bid=(["'])zeltra-scene\1[^>]*>([\s\S]*?)<\/desc>/i);
  if (!match) {
    throw new Error('No embedded Zeltra scene found in SVG');
  }
  let parsed;
  try {
    parsed = JSON.parse(unescXML(match[2].trim()));
  } catch {
    throw new Error('Malformed embedded Zeltra scene JSON');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid embedded Zeltra scene payload');
  }
  const checked = validateDocument(parsed);
  if (!checked.ok) {
    throw new Error('Invalid embedded Zeltra scene: ' + checked.errors.slice(0, 3).join('; '));
  }
  return checked.document;
}

function arrowPath(x, y, angle, head = 12) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(angle)) return '';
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
export function exportToSVG(doc, { isDark = true, withBackground = true, showDiff=true, embedScene=true } = {}) {
  const rawNodes=doc?.nodes||[],rawEdges=doc?.edges||[];
  if(!showDiff){const nodes=rawNodes.filter(n=>n.diff?.state!=='deleted').map(n=>({...n,diff:{state:'committed'}})),ids=new Set(nodes.map(n=>n.id));doc={...doc,nodes,edges:rawEdges.filter(e=>e.diff?.state!=='deleted'&&ids.has(e.from)&&ids.has(e.to)).map(e=>({...e,diff:{state:'committed'}}))};}
  const b = getDocumentBounds(doc, 64);
  const docNodes = doc?.nodes || [];
  const docEdges = doc?.edges || [];
  const nodes = new Map(docNodes.map((n) => [n.id, n]));
  const palette = { added: '#10b981', modified: '#f59e0b', deleted: '#ef4444' };
  const stroke = (item) => esc(palette[item.diff?.state] || resolveInk(item.style?.stroke, isDark));
  const dash = (item) =>
    item.diff?.state === 'deleted' || item.style?.strokeStyle === 'dashed'
      ? ' stroke-dasharray="8 6"'
      : item.style?.strokeStyle === 'dotted'
        ? ' stroke-dasharray="2 5"'
        : '';

  const edgeLabelSVG = [];
  const edgeSVG = docEdges.map((e) => {
    const a = nodes.get(e.from);
    const z = nodes.get(e.to);
    if (!a || !z) return '';
    const g=getEdgeGeometry(e,nodes);if(!g)return '';
    const {x1,y1,x2,y2,startAngle,endAngle}=g;
    const route=g.points?orthogonalSVGPath(g.points):g.routing==='straight'?'M '+x1+' '+y1+' L '+x2+' '+y2:'M '+x1+' '+y1+' C '+g.cx1+' '+g.cy1+' '+g.cx2+' '+g.cy2+' '+x2+' '+y2;

    const arrowParts = [];
    if (e.arrowStart === true) arrowParts.push(arrowPath(x1, y1, startAngle));
    if (e.arrowEnd !== false) arrowParts.push(arrowPath(x2, y2, endAngle));
    const arrowEl = arrowParts.length ? `<path d="${arrowParts.join(' ')}"/>` : '';

    const ink = stroke(e);
    const sw = esc(e.style?.strokeWidth ?? 2);
    const labelColor = esc(palette[e.diff?.state] || (isDark ? '#e2e8f0' : '#1e293b'));
    const pillFill = isDark ? '#0c1220' : '#ffffff';
    const pillStroke = esc(palette[e.diff?.state] || (isDark ? 'rgba(100,116,139,0.45)' : 'rgba(148,163,184,0.55)'));
    if (e.label) {
      const pw = Math.max(24, Math.ceil(estimateWidth(e.label, 13, 600)) + 14);
      const pos = resolveEdgeLabelPosition(g, nodes, pw, 20);
      edgeLabelSVG.push(
        `<rect x="${pos.x - pw / 2}" y="${pos.y - 10}" width="${pw}" height="20" rx="6" fill="${pillFill}" fill-opacity="0.96" stroke="${pillStroke}" stroke-width="1"/>` +
        `<text x="${pos.x}" y="${pos.y}" fill="${labelColor}" font-size="13" font-family="system-ui, sans-serif" font-weight="600" text-anchor="middle" dominant-baseline="central">${esc(e.label)}</text>`
      );
    }
    return (
      `<g fill="none" stroke="${ink}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">` +
      `<path d="${route}"${dash(e)}/>${arrowEl}</g>`
    );
  });

  function nodeSVG(n) {
    if(isPresentation(n))return presentationSVG(n,{isDark,showDiff});
    if(n.component){
      const st=n.style||{};
      const adapted=isDark?{...n,style:{...st,fill:adaptFillForDark(st.fill||'#edf2ff',n.kind),stroke:adaptStrokeForDark(st.stroke||'#64748b')}}:n;
      const card=componentCardSVG(adapted,{isDark});
      if(card)return card;
    }
    const { x, y, w, h } = n;
    const cx = x + w / 2;
    const cy = y + h / 2;
    const st = n.style || {};
    const rawFill = st.fill === 'transparent' || !st.fill ? (n.kind === 'sticky' ? '#fef08a' : 'transparent') : st.fill;
    const resolvedFill = rawFill === 'transparent' ? 'transparent' : (isDark && n.kind !== 'sticky' ? adaptFillForDark(rawFill, n.kind) : rawFill);
    const hasFill = resolvedFill !== 'transparent' && resolvedFill !== 'none';
    const rawStroke = palette[n.diff?.state] || resolveInk(st.stroke, isDark);
    const ink = esc(palette[n.diff?.state] || (isDark && n.kind !== 'sticky' && n.kind !== 'frame' ? adaptStrokeForDark(st.stroke || '#0f172a') : rawStroke));
    const fill = esc(resolvedFill === 'transparent' ? 'none' : resolvedFill);
    const sw = st.strokeWidth ?? 2;
    const attrs = ` fill="${fill}" stroke="${ink}" stroke-width="${esc(sw)}"${dash(n)}`;
    let shape = '';

    switch (n.kind) {
      case 'frame': {
        const frameFill = hasFill ? fill : 'rgba(99,102,241,0.05)';
        const frameStroke = esc(palette[n.diff?.state] || (isDark ? 'rgba(129,140,248,0.45)' : rawStroke));
        shape = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${frameFill}" stroke="${frameStroke}" stroke-width="1.6" stroke-dasharray="8 6"/>`;
        break;
      }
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
    const labelInk=n.kind==='frame'
      ?(hasFill?contrastInk(resolvedFill,isDark):(isDark?'#a5b4fc':ink))
      :(hasFill&&n.kind!=='text'?contrastInk(resolvedFill,isDark):ink);
    let labels='';
    if(n.kind!=='freehand'&&n.kind!=='image'&&n.label){
      const labelSize=n.kind==='frame'?12:(st.fontSize||18);
      const labelWeight=n.kind==='frame'?700:(st.fontStyle==='hand'?600:500);
      const labelFamily=n.kind==='frame'?'system-ui, sans-serif':esc(getFontFamily(st.fontStyle));
      const fitted=fitText(n.kind==='frame'?String(n.label).toUpperCase():n.label,{width:box.w,height:box.h,size:labelSize,weight:labelWeight,lineHeight:1.18});
      const top=n.kind==='frame'?y+10:(box.top?box.y:box.y+(box.h-fitted.lines.length*fitted.lh)/2);
      labels=fitted.lines.map((line,i)=>'<text x="'+tx+'" y="'+(top+(i+.5)*fitted.lh)+'" fill="'+labelInk+'" font-size="'+fitted.size+'" font-weight="'+labelWeight+'" font-family="'+labelFamily+'" text-anchor="'+anchor+'" dominant-baseline="central">'+esc(line)+'</text>').join('');
    }

    const strike =
      n.diff?.state === 'deleted' && n.kind !== 'freehand'
        ? `<path d="M ${x + 6} ${y + h - 6} L ${x + w - 6} ${y + 6}" stroke="#ef4444" stroke-width="3.5"/>`
        : '';
    const op = Number.isFinite(Number(st.opacity)) ? Math.max(0, Math.min(100, Number(st.opacity))) / 100 : 1;
    return `<g opacity="${esc(op * (n.diff?.state === 'deleted' ? 0.68 : 1))}">${shape}${labels}${strike}</g>`;
  }

  const bg = withBackground
    ? `<rect width="${b.w}" height="${b.h}" fill="${isDark ? '#0c1220' : '#f3f7fc'}"/>`
    : '';
  let sceneDesc = '';
  if (embedScene) {
    try {
      const safeEmbedNodes = docNodes.map((n) => {
        if (n.src !== undefined && !isSafeImageSrc(n.src)) {
          const { src, ...rest } = n;
          return rest;
        }
        return n;
      });
      const payload = {
        schemaVersion: doc?.schemaVersion || '1.0',
        ...(doc?.boardId !== undefined ? { boardId: doc.boardId } : {}),
        ...(doc?.title !== undefined ? { title: doc.title } : {}),
        ...(doc?.viewport !== undefined ? { viewport: doc.viewport } : {}),
        nodes: safeEmbedNodes,
        edges: docEdges,
        history: showDiff ? (doc?.history || []) : [],
        agents: showDiff ? (doc?.agents || []) : [],
        spatialPrompts: showDiff ? (doc?.spatialPrompts || []) : [],
        ...(doc?.createdAt !== undefined ? { createdAt: doc.createdAt } : {}),
        ...(doc?.updatedAt !== undefined ? { updatedAt: doc.updatedAt } : {}),
      };
      const rawJson = JSON.stringify(payload);
      if (rawJson.length <= MAX_EMBEDDED_SCENE_BYTES) {
        sceneDesc = `<desc id="zeltra-scene">${esc(rawJson)}</desc>`;
      }
    } catch {
      sceneDesc = '';
    }
  }
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${b.w} ${b.h}" width="${b.w}" height="${b.h}"><metadata>${esc(exportAssetNotices(doc))}</metadata>${sceneDesc}${bg}<g transform="translate(${-b.x} ${-b.y})">` +
    docNodes.filter((n) => n.kind === 'frame').map(nodeSVG).join('') +
    edgeSVG.join('') +
    docNodes.filter((n) => n.kind !== 'frame').map(nodeSVG).join('') +
    edgeLabelSVG.join('') +
    `</g></svg>`
  );
}
