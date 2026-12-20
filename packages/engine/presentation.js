import {WORKFLOW_LABELS,WORKFLOW_COLORS} from '../schema/workflow.js';
// Native editable presentation cards. A single geometry model drives Canvas,
// PNG and SVG; all copy remains ordinary node.label text, not raster artwork.
import {fitText,wrapLines,estimateWidth,SANS} from './typography.js';
import {drawComponentIcon} from './component-render.js';
import {componentSVG,validateComponent} from '../schema/vector.js';
export const ACCENTS=Object.freeze({blue:'#2878d8',violet:'#7058d8',teal:'#0d9488',green:'#17835c',amber:'#ac760f',slate:'#64748b',rose:'#be4969'});
const validAccent=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function clipId(s){let h=2166136261>>>0;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}return 'zcp-'+h.toString(16);}
export function isPresentation(n){return ['card','heading','note','badge'].includes(n?.style?.presentation)&&['rectangle','text','sticky'].includes(n.kind);}
export function cardCopy(n){
  const [title='',...rest]=String(n.label??'').split('\n');
  return {title:title.trim(),body:rest.join('\n').trim(),eyebrow:n.workflow?.type==='task'?(WORKFLOW_LABELS[n.workflow.status]||'TO DO'):String(n.style?.eyebrow||'').trim().toUpperCase()};
}
export function presentationPalette(n,isDark=false){
  const s=n.style||{};
  // Backgroundless headings always follow canvas theme so they never render dark-on-dark.
  const dark=s.presentation==='heading'?isDark:(s.theme==='dark'||s.theme!=='light'&&isDark);
  const accent=n.workflow?.type==='task'?(WORKFLOW_COLORS[n.workflow.status]||ACCENTS.slate):validAccent(s.accent)?s.accent:ACCENTS.blue;
  // Tinted accents stay separate from text; headings meet high contrast.
  return {dark,accent,fill:dark?'#182437':'#ffffff',border:dark?'#34445d':'#d8e0eb',ink:dark?'#f1f5ff':'#15233b',muted:dark?'#b8c5d8':'#59677a',eyebrow:dark?'#c7d7f2':accent,iconBg:dark?'#edf3ff':'#edf3fb',note:dark?'#302b21':'#fff8e6'};
}
function settings(n){
  const kind=n.style?.presentation||'card',heading=kind==='heading',badge=kind==='badge',note=kind==='note';
  return {kind,heading,badge,note,pad:heading?0:badge?12:24,title:heading?36:badge?14:22,body:heading?17:15,eyebrow:12,gap:8,icon:!heading&&!badge&&validateComponent(n.component)};
}
export function idealPresentationSize(n,{minWidth=260,maxWidth=370}={}){
  const o=settings(n),c=cardCopy(n);
  const width=o.heading?Math.max(440,Math.min(1450,estimateWidth(c.title,o.title,750)+32)):o.badge?Math.max(128,Math.min(420,estimateWidth(c.title,o.title,700)+32)):Math.max(minWidth,Math.min(maxWidth,Math.max(estimateWidth(c.title,o.title,750)+o.pad*2, minWidth)));
  const inner=Math.max(16,width-o.pad*2-(o.heading||o.badge?0:6));
  const lines=(s,z,w)=>s?wrapLines(s,inner,t=>estimateWidth(t,z,w)).length:0;
  const h=o.pad*2+(c.eyebrow||o.icon?Math.max(o.icon?40:15,(c.eyebrow?wrapLines(c.eyebrow,Math.max(8,inner-(o.icon?52:0)),t=>estimateWidth(t,o.eyebrow,700)).length:0)*15)+14:0)+lines(c.title,o.title,750)*o.title*1.25+(c.body?o.gap+lines(c.body,o.body,500)*o.body*1.35:0);
  return {w:Math.ceil(width/4)*4,h:Math.ceil(Math.max(o.heading?70:o.badge?38:o.note?120:116,h)/4)*4};
}
export function presentationGeometry(n){
  const o=settings(n),c=cardCopy(n),{x,y,w,h}=n,pad=Math.min(o.pad,w*.12,h*.16),stripe=o.heading||o.badge?0:6;
  const inner=Math.max(.1,w-pad*2-stripe),left=x+pad+stripe;
  const iconSize=o.icon?Math.min(40,inner*.25,h*.23):0,headerH=c.eyebrow||o.icon?Math.max(iconSize,15):0;
  const top=y+pad,headerGap=headerH?Math.min(14,h*.1):0;
  let available=Math.max(.1,h-pad*2-headerH-headerGap),runs=[],overflow=false;
  const naturalTitle=fitText(c.title,{width:inner,size:o.title,minSize:o.title,weight:750,lineHeight:1.23});
  const titleBudget=c.body?Math.min(available*.8,Math.max(available*.45,naturalTitle.lines.length*naturalTitle.lh)):available;
  const title=fitText(c.title,{width:inner,height:titleBudget,size:o.title,minSize:o.heading?15:12,weight:750,lineHeight:1.23});
  const titleH=title.lines.length*title.lh;
  const bodyGap=c.body?Math.min(o.gap,available*.09):0;
  const body=fitText(c.body,{width:inner,height:Math.max(.1,available-titleH-bodyGap),size:o.body,minSize:11,weight:500,lineHeight:1.35});
  if(c.title&&title.overflow||c.body&&body.overflow)overflow=true;
  const headerTextX=left+(iconSize?iconSize+12:0),headerTextW=Math.max(.1,inner-(headerTextX-left));
  if(c.eyebrow){const ey=fitText(c.eyebrow,{width:headerTextW,height:Math.max(1,headerH),size:o.eyebrow,minSize:9,weight:700,lineHeight:1.25});if(ey.overflow)overflow=true;ey.lines.forEach((s,i)=>runs.push({text:s,x:headerTextX,y:top+(headerH-ey.lines.length*ey.lh)/2+(i+.5)*ey.lh,size:ey.size,weight:700,width:headerTextW,role:'eyebrow'}));}
  const contentH=titleH+(c.body?bodyGap+body.lines.length*body.lh:0);
  const ty=top+headerH+headerGap+(o.badge?Math.max(0,(available-contentH)/2):0);
  title.lines.forEach((s,i)=>runs.push({text:s,x:left,y:ty+(i+.5)*title.lh,size:title.size,weight:750,width:inner,role:'title'}));
  if(c.body)body.lines.forEach((s,i)=>runs.push({text:s,x:left,y:ty+titleH+bodyGap+(i+.5)*body.lh,size:body.size,weight:500,width:inner,role:'body'}));
  return {runs,overflow,icon:iconSize?{x:left,y:top,w:iconSize,h:iconSize}:null,heading:o.heading,note:o.note,badge:o.badge,radius:Math.min(o.badge?18:17,w/2,h/2),stripe};
}
export function renderPresentation(ctx,n,{isDark=false}={}){
  if(!isPresentation(n))return false;
  const g=presentationGeometry(n),p=presentationPalette(n,isDark),{x,y,w,h}=n;
  ctx.save();try{
    ctx.setLineDash([]);
    if(!g.heading){
      ctx.beginPath();ctx.roundRect(x,y,w,h,g.radius);ctx.fillStyle=g.note?p.note:p.fill;ctx.fill();ctx.strokeStyle=p.border;ctx.lineWidth=1.25;ctx.stroke();
      ctx.save();ctx.clip();if(g.stripe){ctx.fillStyle=p.accent;ctx.fillRect(x,y,g.stripe,h);}ctx.restore();
    }
    if(g.icon){const i=g.icon;ctx.beginPath();ctx.roundRect(i.x,i.y,i.w,i.h,Math.min(10,i.w*.2));ctx.fillStyle=p.iconBg;ctx.fill();drawComponentIcon(ctx,n.component,{x:i.x+7,y:i.y+7,w:Math.max(1,i.w-14),h:Math.max(1,i.h-14)});}
    ctx.textBaseline='middle';ctx.textAlign='left';
    for(const r of g.runs){ctx.font=r.weight+' '+r.size+'px '+SANS;ctx.fillStyle=r.role==='title'?p.ink:r.role==='eyebrow'?p.eyebrow:p.muted;ctx.fillText(r.text,r.x,r.y,r.width);}
    return true;
  }finally{ctx.restore();}
}
export function presentationSVG(n,{isDark=false,showDiff=true}={}){
  if(!isPresentation(n))return '';
  const g=presentationGeometry(n),p=presentationPalette(n,isDark),{x,y,w,h}=n;
  const baseOpacity=Number.isFinite(Number(n.style?.opacity))?Math.max(0,Math.min(100,Number(n.style.opacity)))/100:1;
  let out='<g data-zeltra-presentation="'+esc(n.style.presentation)+'" opacity="'+(baseOpacity*(showDiff&&n.diff?.state==='deleted'?.68:1))+'">';
  const cid=!g.heading?clipId(String(n.id??'')+':'+x+':'+y+':'+w+':'+h+':'+g.radius):'';
  if(!g.heading){
    out+='<defs><clipPath id="'+cid+'"><rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+g.radius+'" ry="'+g.radius+'"/></clipPath></defs>';
    out+='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+g.radius+'" ry="'+g.radius+'" fill="'+(g.note?p.note:p.fill)+'"/>';
    out+='<g clip-path="url(#'+cid+')">';
    if(g.stripe)out+='<rect x="'+x+'" y="'+y+'" width="'+g.stripe+'" height="'+h+'" fill="'+p.accent+'"/>';
  }
  if(g.icon){const i=g.icon;out+='<rect x="'+i.x+'" y="'+i.y+'" width="'+i.w+'" height="'+i.h+'" rx="'+Math.min(10,i.w*.2)+'" fill="'+p.iconBg+'"/>'+componentSVG(n.component,{x:i.x+7,y:i.y+7,w:Math.max(1,i.w-14),h:Math.max(1,i.h-14)});}
  for(const r of g.runs){const color=r.role==='title'?p.ink:r.role==='eyebrow'?p.eyebrow:p.muted;out+='<text x="'+r.x+'" y="'+r.y+'" fill="'+color+'" font-size="'+r.size+'" font-family="system-ui, sans-serif" font-weight="'+r.weight+'" dominant-baseline="central" text-anchor="start">'+esc(r.text)+'</text>';}
  if(!g.heading){
    out+='</g>';
    out+='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+g.radius+'" ry="'+g.radius+'" fill="none" stroke="'+p.border+'" stroke-width="1.25"/>';
  }
  if(showDiff&&n.diff?.state&&n.diff.state!=='committed'){const color={added:'#10b981',modified:'#d97706',deleted:'#ef4444'}[n.diff.state];out+='<rect x="'+(x-4)+'" y="'+(y-4)+'" width="'+(w+8)+'" height="'+(h+8)+'" rx="12" fill="none" stroke="'+color+'" stroke-dasharray="6 4"/>';if(n.diff.state==='deleted')out+='<path d="M '+x+' '+(y+h)+' L '+(x+w)+' '+y+'" stroke="'+color+'" stroke-width="3"/>';}
  return out+'</g>';
}
