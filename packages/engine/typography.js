// Shared bounded text layout. Server-side SVG uses conservative, deterministic
// metrics; Canvas can pass measured metrics and additionally caps fillText width.
export const SANS='system-ui, -apple-system, "Segoe UI", sans-serif';
const wide=/[MW@%&QGOD]/, narrow=/[ilI1.,:;!|'`]/;
export function estimateWidth(text,size,weight=500){
  let units=0;for(const c of String(text??'')){const code=c.codePointAt(0);units+=/\s/.test(c)?.34:code>0x2fff?1.12:wide.test(c)?.88:narrow.test(c)?.36:/[A-Z]/.test(c)?.73:.61;}
  return units*size*(weight>=650?1.05:1);
}
export function wrapLines(text,width,measure){
  const output=[];const cap=Math.max(1,width);
  // Break long identifiers at Unicode code points rather than clipping.
  for(const raw of String(text??'').split('\n')){
    if(!raw.trim()){output.push('');continue;}
    let line='';
    for(const word of raw.trim().split(/\s+/u)){
      const test=line?line+' '+word:word;
      if(measure(test)<=cap){line=test;continue;}
      if(line){output.push(line);line='';}
      if(measure(word)<=cap){line=word;continue;}
      let part='';for(const c of Array.from(word)){
        if(part&&measure(part+c)>cap){output.push(part);part='';}
        part+=c;
      }line=part;
    }
    if(line)output.push(line);
  }return output;
}
export function fitText(text,{width,height=Infinity,size=18,minSize=9.5,weight=500,lineHeight=1.25,measure=(s,z,w)=>estimateWidth(s,z,w)}={}){
  width=Math.max(.1,Number(width)||.1);height=Number.isFinite(height)?Math.max(.1,height):Infinity;
  size=Math.max(1,Math.min(500,Number(size)||18));minSize=Math.max(1,Math.min(size,Number(minSize)||9.5));
  let lines,lh,overflow;
  for(;;){
    const m=s=>measure(s,size,weight);lines=wrapLines(text,width,m);lh=size*lineHeight;
    overflow=lines.length*lh>height+.01||lines.some(s=>m(s)>width+.01);
    if(!overflow||size<=minSize)break;
    size=Math.max(minSize,size-1);
  }
  const fullCount=lines.length;const maxLines=Math.max(0,Math.floor((height+.01)/lh));
  if(lines.length>maxLines){lines=lines.slice(0,maxLines);if(lines.length){let last=Array.from(lines.at(-1));while(last.length&&measure(last.join('')+'…',size,weight)>width)last.pop();lines[lines.length-1]=measure('…',size,weight)<=width?last.join('').trimEnd()+'…':'';}}
  // On extremely narrow manual shapes even a single glyph may not fit.
  lines=lines.map(line=>measure(line,size,weight)>width?(measure('…',size,weight)<=width?'…':''):line);
  return {size,lh,lines,width,height,overflow,fullCount};
}
export function textBox(node){
  const {x,y,w,h}=node;const kind=node.kind;
  if(kind==='text')return {x,y,w:Math.max(.1,w),h:Math.max(.1,h),top:true};
  if(kind==='frame')return {x:x+14,y:y+7,w:Math.max(.1,w-28),h:Math.min(Math.max(.1,h-14),32),top:true};
  if(kind==='diamond')return {x:x+w*.26,y:y+h*.26,w:Math.max(.1,w*.48),h:Math.max(.1,h*.48)};
  if(kind==='ellipse')return {x:x+w*.16,y:y+h*.16,w:Math.max(.1,w*.68),h:Math.max(.1,h*.68)};
  if(kind==='cylinder'){const ry=Math.min(16,h*.2);return {x:x+12,y:y+ry*1.55,w:Math.max(.1,w-24),h:Math.max(.1,h-ry*2.1)};}
  if(kind==='sticky')return {x:x+14,y:y+10,w:Math.max(.1,w-28),h:Math.max(.1,h-28)};
  return {x:x+12,y:y+9,w:Math.max(.1,w-24),h:Math.max(.1,h-18)};
}
export function contrastInk(fill,isDark=false){
  if(!fill||fill==='transparent'||fill==='none')return isDark?'#f1f5f9':'#17233c';
  const bg=isDark?[12,18,32]:[243,247,252];
  let m=String(fill).match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  let rgb,alpha=1;
  if(m){
    const raw=m[1],s=raw.length<=4?Array.from(raw).map(c=>c+c).join(''):raw;
    rgb=[0,2,4].map(i=>parseInt(s.slice(i,i+2),16));
    if(s.length===8)alpha=parseInt(s.slice(6,8),16)/255;
  }else{
    m=String(fill).match(/^rgba?\(\s*(\d+(?:\.\d+)?)[, ]+\s*(\d+(?:\.\d+)?)[, ]+\s*(\d+(?:\.\d+)?)(?:\s*[,/]\s*(\d+(?:\.\d+)?))?\s*\)/i);
    if(m){rgb=m.slice(1,4).map(Number);if(m[4]!==undefined)alpha=Math.max(0,Math.min(1,Number(m[4])));}
    else if(fill.toLowerCase()==='black')rgb=[0,0,0];
    else if(fill.toLowerCase()==='white')rgb=[255,255,255];
  }
  if(!rgb)return isDark?'#f1f5f9':'#17233c';
  const blended=rgb.map((c,i)=>c*alpha+bg[i]*(1-alpha));
  const lum=blended.map(x=>{const v=Math.max(0,Math.min(255,x))/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});
  return .2126*lum[0]+.7152*lum[1]+.0722*lum[2]>.179?'#111827':'#ffffff';
}
