// Shared card geometry for synchronous Canvas/PNG rendering and vector SVG.
// Icon geometry is static and sanitized; there are no image-load races.
import {vectorTree,validateComponent,componentSVG} from '../schema/vector.js';
import {estimateWidth,wrapLines} from './typography.js';
const n=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
const nums=s=>String(s||'').trim().split(/[\s,]+/).filter(Boolean).map(Number);
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const paint=(v,color)=>v==='currentColor'?color:v;
const pathCache=new WeakMap();
function transform(ctx,s){
  for(const m of (s||'').matchAll(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^()]*)\)/g)){
    const a=nums(m[2]),r=Math.PI/180;
    switch(m[1]){
      case 'matrix':ctx.transform(...a);break;
      case 'translate':ctx.translate(a[0],a[1]||0);break;
      case 'scale':ctx.scale(a[0],a[1]??a[0]);break;
      case 'rotate':ctx.translate(a[1]||0,a[2]||0);ctx.rotate(a[0]*r);ctx.translate(-(a[1]||0),-(a[2]||0));break;
      case 'skewX':ctx.transform(1,0,Math.tan(a[0]*r),1,0,0);break;
      case 'skewY':ctx.transform(1,Math.tan(a[0]*r),0,1,0,0);break;
    }
  }
}
function geometry(el){
  if(pathCache.has(el))return pathCache.get(el);
  const a=el.attrs;let p;
  try{
    if(el.tag==='path')p=new Path2D(a.d);
    else{
      p=new Path2D();
      switch(el.tag){
        case 'circle':p.arc(n(a.cx),n(a.cy),Math.max(0,n(a.r)),0,Math.PI*2);break;
        case 'ellipse':p.ellipse(n(a.cx),n(a.cy),Math.max(0,n(a.rx)),Math.max(0,n(a.ry)),0,0,Math.PI*2);break;
        case 'rect':{const w=n(a.width),h=n(a.height),rx=Math.min(w/2,h/2,Math.max(0,n(a.rx,n(a.ry))));if(rx>0&&p.roundRect)p.roundRect(n(a.x),n(a.y),w,h,rx);else p.rect(n(a.x),n(a.y),w,h);break;}
        case 'line':p.moveTo(n(a.x1),n(a.y1));p.lineTo(n(a.x2),n(a.y2));break;
        case 'polygon':case 'polyline':{const pts=nums(a.points);if(pts.length>=2){p.moveTo(pts[0],pts[1]);for(let i=2;i+1<pts.length;i+=2)p.lineTo(pts[i],pts[i+1]);if(el.tag==='polygon')p.closePath();}break;}
      }
    }
  }catch{return null;}
  pathCache.set(el,p);return p;
}
export function drawComponentIcon(ctx,component,box){
  if(!validateComponent(component)||typeof Path2D==='undefined')return false;
  const i=component.icon,scale=Math.min(box.w/i.width,box.h/i.height);
  if(!Number.isFinite(scale)||scale<=0)return false;
  const defaults={fill:i.color||'#475569',stroke:'none',color:i.color||'#475569','stroke-width':'1','fill-rule':'nonzero','fill-opacity':'1','stroke-opacity':'1','stroke-linecap':'butt','stroke-linejoin':'miter','stroke-dasharray':'none'};
  function draw(el,inherited){
    const a={...inherited,...el.attrs};ctx.save();
    try{
      transform(ctx,el.attrs.transform);
      ctx.globalAlpha*=n(el.attrs.opacity,1);
      if(el.tag==='g'){for(const child of el.children)draw(child,a);return;}
      const p=geometry(el);if(!p)return;
      const alpha=ctx.globalAlpha,fill=paint(a.fill,a.color),stroke=paint(a.stroke,a.color);
      if(fill!=='none'&&el.tag!=='line'){ctx.fillStyle=fill;ctx.globalAlpha=alpha*n(a['fill-opacity'],1);ctx.fill(p,a['fill-rule']==='evenodd'?'evenodd':'nonzero');}
      if(stroke!=='none'&&n(a['stroke-width'],1)>0){
        ctx.globalAlpha=alpha*n(a['stroke-opacity'],1);ctx.strokeStyle=stroke;ctx.lineWidth=n(a['stroke-width'],1);ctx.lineCap=a['stroke-linecap'];ctx.lineJoin=a['stroke-linejoin'];ctx.miterLimit=n(a['stroke-miterlimit'],4);ctx.setLineDash(a['stroke-dasharray']==='none'?[]:nums(a['stroke-dasharray']).map(v=>Math.max(0,v)));ctx.lineDashOffset=n(a['stroke-dashoffset']);ctx.stroke(p);
      }
    }finally{ctx.restore();}
  }
  ctx.save();try{ctx.setLineDash([]);ctx.translate(box.x+(box.w-i.width*scale)/2,box.y+(box.h-i.height*scale)/2);ctx.scale(scale,scale);ctx.translate(-(i.left??0),-(i.top??0));for(const el of vectorTree(i.body))draw(el,defaults);return true;}finally{ctx.restore();}
}
export function componentGeometry(node){
  const {x,y,w,h}=node,cx=x+w/2,cy=y+h/2,cap=node.kind==='cylinder'?Math.min(15,h*.17):0;
  const centered=node.kind==='diamond'||node.kind==='ellipse'||w<110;
  const pad=Math.min(13,w*.09,h*.12),size=Math.max(1,Math.min(42,h*.47,w*(centered?.25:.22)));
  const innerY=y+cap,innerH=h-cap;
  const icon=centered?{x:cx-size/2,y:innerY+Math.max(pad,innerH*.13),w:size,h:size}:{x:x+pad,y:innerY+(innerH-size)/2,w:size,h:size};
  const tx=centered?cx:icon.x+size+Math.min(12,w*.07),tw=Math.max(1,centered?w*.65:x+w-pad-tx);
  const title=String(node.component.name||node.label||'Component');
  const role=String(node.label||'').trim();const subtitle=role&&role.toLowerCase()!==title.toLowerCase()?role.split('\n').join(' · '):'';
  const maxFont=Math.max(4,Math.min(node.style?.fontSize||16,h*.22));
  const titleSize=Math.max(4,Math.min(maxFont,tw/(Math.max(1,title.length)*.53)));
  const rawSub=centered&&h<100?'':subtitle;
  // Keep sublabels readable by wrapping up to 2 lines and truncating cleanly with ellipsis
  // instead of shrinking long strings down to microscopic ~4px single-line text.
  const subFloor=Math.min(maxFont*.76,Math.max(6,Math.min(9.5,innerH*.14,tw*.09)));
  let subSize=Math.max(subFloor,Math.min(maxFont*.76,12.5));
  let subtitleLines=[];
  if(rawSub){
    const availSubH=centered?Math.max(subFloor,y+h-pad-(icon.y+size+titleSize*1.2)):Math.max(subFloor,innerH-pad-titleSize*1.25);
    const maxSubLines=availSubH>=subFloor*2.35?2:1;
    const measure=t=>estimateWidth(t,subSize,500);
    let wrapped=wrapLines(rawSub,tw,measure);
    if(wrapped.length>maxSubLines&&subSize>subFloor){
      subSize=subFloor;
      wrapped=wrapLines(rawSub,tw,t=>estimateWidth(t,subSize,500));
    }
    if(wrapped.length>maxSubLines){
      subtitleLines=wrapped.slice(0,maxSubLines);
      const lastIdx=maxSubLines-1;
      let chars=Array.from(subtitleLines[lastIdx]);
      const m=t=>estimateWidth(t,subSize,500);
      while(chars.length&&m(chars.join('')+'…')>tw)chars.pop();
      subtitleLines[lastIdx]=m('…')<=tw?chars.join('').trimEnd()+'…':'';
      subtitleLines=subtitleLines.filter(Boolean);
    }else{
      subtitleLines=wrapped.filter(Boolean);
    }
  }
  const subLH=subSize*1.22;
  const textCenter=centered?Math.min(y+h-pad-(subtitleLines.length?subtitleLines.length*subLH*.5:0),icon.y+size+titleSize*.9):innerY+innerH/2;
  return {x,y,w,h,cx,cy,cap,icon,tx,tw,centered,title,subtitle:rawSub,subtitleLines,titleSize,subSize,subLH,textCenter};
}
function shapePath(g,kind){
  const {x,y,w,h,cx,cy,cap}=g;
  if(kind==='diamond')return 'M '+cx+' '+y+' L '+(x+w)+' '+cy+' '+cx+' '+(y+h)+' '+x+' '+cy+' Z';
  if(kind==='ellipse')return 'M '+x+' '+cy+' A '+w/2+' '+h/2+' 0 1 0 '+(x+w)+' '+cy+' A '+w/2+' '+h/2+' 0 1 0 '+x+' '+cy+' Z';
  if(kind==='cylinder')return 'M '+x+' '+(y+cap)+' A '+w/2+' '+cap+' 0 0 1 '+(x+w)+' '+(y+cap)+' V '+(y+h-cap)+' A '+w/2+' '+cap+' 0 0 1 '+x+' '+(y+h-cap)+' Z';
  const r=Math.max(0,Math.min(12,w/2,h/2));
  return 'M '+(x+r)+' '+y+' H '+(x+w-r)+' Q '+(x+w)+' '+y+' '+(x+w)+' '+(y+r)+' V '+(y+h-r)+' Q '+(x+w)+' '+(y+h)+' '+(x+w-r)+' '+(y+h)+' H '+(x+r)+' Q '+x+' '+(y+h)+' '+x+' '+(y+h-r)+' V '+(y+r)+' Q '+x+' '+y+' '+(x+r)+' '+y+' Z';
}
function labelColor(fill,isDark){
  if(!fill||fill==='transparent'||fill==='none')return isDark?'#f3f4f6':'#172033';
  if(/^#[0-9a-f]{6}$/i.test(fill)){const v=parseInt(fill.slice(1),16);const l=(.299*(v>>16)+.587*((v>>8)&255)+.114*(v&255));return l<135?'#f8fafc':'#172033';}
  return '#172033';
}
export function renderComponentCard(ctx,node,{isDark=false}={}){
  if(!validateComponent(node.component)||typeof Path2D==='undefined')return false;
  const g=componentGeometry(node),st=node.style||{},fill=st.fill||'#edf2ff',stroke=st.stroke||'#64748b',ink=labelColor(fill,isDark),shape=new Path2D(shapePath(g,node.kind));
  ctx.save();try{
    ctx.fillStyle=fill;ctx.strokeStyle=stroke;ctx.lineWidth=st.strokeWidth??1.8;ctx.lineJoin='round';
    if(fill!=='transparent'&&fill!=='none')ctx.fill(shape);
    if(ctx.lineWidth>0)ctx.stroke(shape);
    if(g.cap){ctx.beginPath();ctx.ellipse(g.cx,g.y+g.cap,g.w/2,g.cap,0,0,Math.PI*2);if(fill!=='transparent'&&fill!=='none')ctx.fill();if(ctx.lineWidth>0)ctx.stroke();}
    ctx.clip(shape);ctx.setLineDash([]);
    const i=g.icon;ctx.fillStyle='rgba(255,255,255,0.70)';ctx.beginPath();ctx.roundRect(i.x-3,i.y-3,i.w+6,i.h+6,Math.min(9,i.w*.2));ctx.fill();
    drawComponentIcon(ctx,node.component,i);
    ctx.fillStyle=ink;ctx.textAlign=g.centered?'center':'left';ctx.textBaseline='middle';
    const blockH=g.subtitleLines.length?g.titleSize+4+g.subtitleLines.length*g.subLH:g.titleSize;
    const titleY=g.subtitleLines.length?g.textCenter-blockH/2+g.titleSize/2:g.textCenter;
    ctx.font='700 '+g.titleSize+'px system-ui, sans-serif';ctx.fillText(g.title,g.tx,titleY,g.tw);
    if(g.subtitleLines.length){
      ctx.globalAlpha*=.78;ctx.font='500 '+g.subSize+'px system-ui, sans-serif';
      const subTop=titleY+g.titleSize/2+4+g.subLH/2;
      g.subtitleLines.forEach((line,idx)=>ctx.fillText(line,g.tx,subTop+idx*g.subLH,g.tw));
    }
    return true;
  }finally{ctx.restore();}
}
export function componentCardSVG(node,{isDark=false}={}){
  if(!validateComponent(node.component))return '';
  const g=componentGeometry(node),st=node.style||{},fill=st.fill||'#edf2ff',stroke=st.stroke||'#64748b',ink=labelColor(fill,isDark),sw=st.strokeWidth??1.8;
  const d=shapePath(g,node.kind),dash=st.strokeStyle==='dashed'?' stroke-dasharray="8 6"':st.strokeStyle==='dotted'?' stroke-dasharray="2 5"':'';
  let shape='<path d="'+d+'" fill="'+esc(fill)+'" stroke="'+esc(stroke)+'" stroke-width="'+sw+'"'+dash+'/>';
  if(g.cap)shape+='<ellipse cx="'+g.cx+'" cy="'+(g.y+g.cap)+'" rx="'+g.w/2+'" ry="'+g.cap+'" fill="'+esc(fill)+'" stroke="'+esc(stroke)+'" stroke-width="'+sw+'"/>';
  const i=g.icon,icon='<rect x="'+(i.x-3)+'" y="'+(i.y-3)+'" width="'+(i.w+6)+'" height="'+(i.h+6)+'" rx="8" fill="#fff" fill-opacity=".7"/>'+componentSVG(node.component,i);
  const anchor=g.centered?'middle':'start';
  const blockH=g.subtitleLines.length?g.titleSize+4+g.subtitleLines.length*g.subLH:g.titleSize;
  const titleY=g.subtitleLines.length?g.textCenter-blockH/2+g.titleSize/2:g.textCenter;
  const text=(s,sy,size,weight,opacity)=>'<text x="'+g.tx+'" y="'+sy+'" font-size="'+size+'" font-family="system-ui, sans-serif" font-weight="'+weight+'" fill="'+ink+'" fill-opacity="'+opacity+'" dominant-baseline="central" text-anchor="'+anchor+'">'+esc(s)+'</text>';
  const subTop=titleY+g.titleSize/2+4+g.subLH/2;
  const subSVG=g.subtitleLines.map((line,idx)=>text(line,subTop+idx*g.subLH,g.subSize,500,.78)).join('');
  const strike=node.diff?.state==='deleted'?'<path d="M '+(g.x+6)+' '+(g.y+g.h-6)+' L '+(g.x+g.w-6)+' '+(g.y+6)+'" stroke="#ef4444" stroke-width="3.5"/>':'';
  return '<g opacity="'+((st.opacity??100)/100*(node.diff?.state==='deleted'?.68:1))+'">'+shape+icon+text(g.title,titleY,g.titleSize,700,1)+subSVG+strike+'</g>';
}
