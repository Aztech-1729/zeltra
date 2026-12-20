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

// Vector geometry mirrors the canvas shapes; rough ink is intentionally clean.
export function exportToSVG(doc, {isDark=true,withBackground=true}={}) {
  const b=getDocumentBounds(doc,64), nodes=new Map(doc.nodes.map(n=>[n.id,n]));
  const palette={added:'#10b981',modified:'#f59e0b',deleted:'#ef4444'};
  const stroke=(item)=>esc(palette[item.diff?.state]||resolveInk(item.style?.stroke,isDark));
  const dash=item=>item.diff?.state==='deleted'||item.style?.strokeStyle==='dashed'?' stroke-dasharray="8 6"':item.style?.strokeStyle==='dotted'?' stroke-dasharray="2 5"':'';
  const edgeSVG=doc.edges.map(e=>{
    const a=nodes.get(e.from),z=nodes.get(e.to);if(!a||!z)return '';
    const {x1,y1,x2,y2,dir}=getEdgeAnchors(a,z),mx=(x1+x2)/2,my=(y1+y2)/2;
    let route='M '+x1+' '+y1+' L '+x2+' '+y2, angle=Math.atan2(y2-y1,x2-x1);
    if(e.routing==='elbow'){
      route=dir==='h'?'M '+x1+' '+y1+' H '+mx+' V '+y2+' H '+x2:'M '+x1+' '+y1+' V '+my+' H '+x2+' V '+y2;
      angle=dir==='h'?(x2>=mx?0:Math.PI):(y2>=my?Math.PI/2:-Math.PI/2);
    }else if(e.routing!=='straight'){
      const c1=dir==='h'?[mx,y1]:[x1,my],c2=dir==='h'?[mx,y2]:[x2,my];
      route='M '+x1+' '+y1+' C '+c1.join(' ')+' '+c2.join(' ')+' '+x2+' '+y2;
      angle=Math.atan2(y2-c2[1],x2-c2[0]);
    }
    const arrows=[angle-.45,angle+.45].map(t=>'M '+x2+' '+y2+' L '+(x2-12*Math.cos(t))+' '+(y2-12*Math.sin(t))).join(' ');
    const ink=stroke(e),sw=esc(e.style?.strokeWidth??2);
    return '<g fill="none" stroke="'+ink+'" stroke-width="'+sw+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+route+'"'+dash(e)+'/><path d="'+arrows+'"/></g>'+(e.label?'<text x="'+mx+'" y="'+(my-12)+'" fill="'+ink+'" font-size="13" text-anchor="middle">'+esc(e.label)+'</text>':'');
  });
  function nodeSVG(n){
    const {x,y,w,h}=n,cx=x+w/2,cy=y+h/2,st=n.style||{},ink=stroke(n),fill=esc(st.fill==='transparent'?'none':st.fill||'none');
    const attrs=' fill="'+fill+'" stroke="'+ink+'" stroke-width="'+esc(st.strokeWidth??2)+'"'+dash(n);
    let shape='';
    switch(n.kind){
      case 'ellipse': shape='<ellipse cx="'+cx+'" cy="'+cy+'" rx="'+w/2+'" ry="'+h/2+'"'+attrs+'/>';break;
      case 'diamond':shape='<polygon points="'+[cx+','+y,(x+w)+','+cy,cx+','+(y+h),x+','+cy].join(' ')+'"'+attrs+'/>';break;
      case 'cylinder':{const ry=Math.min(16,h*.2);shape='<path d="M '+x+' '+(y+ry)+' A '+w/2+' '+ry+' 0 0 1 '+(x+w)+' '+(y+ry)+' V '+(y+h-ry)+' A '+w/2+' '+ry+' 0 0 1 '+x+' '+(y+h-ry)+' Z"'+attrs+'/><ellipse cx="'+cx+'" cy="'+(y+ry)+'" rx="'+w/2+'" ry="'+ry+'"'+attrs+'/>';break;}
      case 'sticky':{const f=Math.min(18,w*.18,h*.18);shape='<polygon points="'+[x+','+y,(x+w)+','+y,(x+w)+','+(y+h-f),(x+w-f)+','+(y+h),x+','+(y+h)].join(' ')+'"'+attrs+'/><path d="M '+(x+w-f)+' '+(y+h)+' V '+(y+h-f)+' H '+(x+w)+'" fill="none" stroke="'+ink+'"/>';break;}
      case 'text':break;
      case 'freehand':shape='<polyline points="'+(n.points||[]).map(p=>(x+p.x)+','+(y+p.y)).join(' ')+'" fill="none" stroke="'+ink+'" stroke-width="'+esc(st.strokeWidth??2)+'" stroke-linecap="round" stroke-linejoin="round"/>';break;
      default:shape='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="10"'+attrs+'/>';
    }
    const lines=String(n.label||'').split('\n'),size=st.fontSize||18,align=n.kind==='text'||n.kind==='frame',labelInk=fill!=='none'&&n.kind!=='frame'&&n.kind!=='text'?'#0f172a':ink;
    const labels=n.kind==='freehand'?'':lines.map((line,i)=>'<text x="'+(align?x+ (n.kind==='frame'?14:0):cx)+'" y="'+(align?y+size+i*size*1.25:cy+(i-(lines.length-1)/2)*size*1.24)+'" fill="'+labelInk+'" font-size="'+esc(size)+'" font-family="'+esc(getFontFamily(st.fontStyle))+'" text-anchor="'+(align?'start':'middle')+'" dominant-baseline="central">'+esc(line)+'</text>').join('');
    const strike=n.diff?.state==='deleted'&&n.kind!=='freehand'?'<path d="M '+(x+6)+' '+(y+h-6)+' L '+(x+w-6)+' '+(y+6)+'" stroke="#ef4444" stroke-width="3.5"/>':'';
    return '<g opacity="'+esc((st.opacity??100)/100*(n.diff?.state==='deleted'?.68:1))+'">'+shape+labels+strike+'</g>';
  }
  const bg=withBackground?'<rect width="'+b.w+'" height="'+b.h+'" fill="'+(isDark?'#0c1220':'#fafaf9')+'"/>':'';
  return '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+b.w+' '+b.h+'" width="'+b.w+'" height="'+b.h+'">'+bg+'<g transform="translate('+(-b.x)+' '+(-b.y)+')">'+doc.nodes.filter(n=>n.kind==='frame').map(nodeSVG).join('')+edgeSVG.join('')+doc.nodes.filter(n=>n.kind!=='frame').map(nodeSVG).join('')+'</g></svg>';
}
