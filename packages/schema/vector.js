// Restricted static vector grammar: no CSS, URLs, script, IDs, external resources or executable SVG.
export function parseVector(body){
  if(typeof body!=='string'||!body.length||body.length>48000)throw Error('Invalid vector body size');
  const tags=new Set(['g','path','circle','ellipse','rect','line','polyline','polygon']);
  const paint=/^(?:none|currentColor|#[0-9a-f]{3,8}|[a-z]{1,24}|rgba?\([0-9., %]+\))$/i;
  const numericKeys=new Set(['x','y','x1','y1','x2','y2','cx','cy','r','rx','ry','width','height','stroke-width','stroke-miterlimit','stroke-dashoffset','opacity','fill-opacity','stroke-opacity']);
  const float=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
  const num=v=>float.test(v)&&Number.isFinite(Number(v))&&Math.abs(Number(v))<=1e7;
  const list=v=>/^[+\-0-9.eE,\s]+$/.test(v)&&v.trim().split(/[\s,]+/).every(num);
  function transform(v){
    if(v.length>1024)return false;
    const re=/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^()]*)\)\s*,?\s*/gy;
    let i=0;while(i<v.length){re.lastIndex=i;const m=re.exec(v);if(!m||!list(m[2]))return false;
      const n=m[2].trim().split(/[\s,]+/).length;
      if(!({matrix:[6],translate:[1,2],scale:[1,2],rotate:[1,3],skewX:[1],skewY:[1]}[m[1]]).includes(n))return false;i=re.lastIndex;
    }return i>0;
  }
  const allowed=(k,v)=>{
    if(v.length>32000||/[\u0000-\u001f<>&"']/.test(v))return false;
    if(k==='d')return /^[MmZzLlHhVvCcSsQqTtAaEe0-9+.,\s-]+$/.test(v)&&/[Mm]/.test(v);
    if(k==='points'||k==='stroke-dasharray')return k==='stroke-dasharray'&&v==='none'||list(v);
    if(numericKeys.has(k))return num(v)&&(!['r','rx','ry','width','height','stroke-width'].includes(k)||Number(v)>=0)&&(!k.endsWith('opacity')||(Number(v)>=0&&Number(v)<=1));
    if(k==='fill'||k==='stroke'||k==='color')return paint.test(v);
    if(k==='transform')return transform(v);
    if(k==='fill-rule'||k==='clip-rule')return ['nonzero','evenodd'].includes(v);
    if(k==='stroke-linecap')return ['butt','round','square'].includes(v);
    if(k==='stroke-linejoin')return ['miter','round','bevel'].includes(v);
    return false;
  };
  const root=[],stack=[{children:root,tag:null}];let pos=0,count=0;
  while(pos<body.length){
    while(pos<body.length&&/\s/.test(body[pos]))pos++;
    if(pos>=body.length)break;
    const end=body.indexOf('>',pos);if(end<0||body[pos]!=='<')throw Error('Invalid SVG markup');
    const token=body.slice(pos,end+1);pos=end+1;
    const close=token.match(/^<\/([a-z]+)\s*>$/);
    if(close){if(stack.length<2||stack.at(-1).tag!==close[1])throw Error('Invalid SVG nesting');stack.pop();continue;}
    const m=token.match(/^<([a-z]+)([\s\S]*?)(\/?)>$/);
    if(!m||!tags.has(m[1])||++count>256||stack.length>12)throw Error('Unsupported SVG element');
    const tag=m[1],attrs=Object.create(null);let raw=m[2];
    while(raw.trim()){
      const a=raw.match(/^\s+([a-z][a-zA-Z-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/);
      if(!a)throw Error('Invalid SVG attribute');
      const k=a[1],v=a[2]??a[3];if(Object.hasOwn(attrs,k)||!allowed(k,v))throw Error('Unsupported SVG attribute: '+k);
      attrs[k]=v;raw=raw.slice(a[0].length);
    }
    if(tag==='path'&&!attrs.d)throw Error('Missing SVG path');
    if(stack.at(-1).tag&&stack.at(-1).tag!=='g')throw Error('Unexpected SVG children');
    const el={tag,attrs,children:[]};stack.at(-1).children.push(el);if(!m[3])stack.push(el);
  }
  if(stack.length!==1||!root.length)throw Error('Unclosed or empty vector');return root;
}
export function encodeVector(nodes){return nodes.map(e=>'<'+e.tag+Object.entries(e.attrs).map(([k,v])=>' '+k+'="'+v+'"').join('')+(e.children.length?'>'+encodeVector(e.children)+'</'+e.tag+'>':'/>')).join('')}

const bounded=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
const small=(v,n)=>typeof v==='string'&&v.length>0&&v.length<=n&&!/[\u0000-\u001f]/.test(v);
const paint=v=>typeof v==='string'&&/^(?:#[0-9a-f]{3,8}|[a-z]{1,24})$/i.test(v);
const cache=new Map();
export function vectorTree(body){
  if(cache.has(body))return cache.get(body);
  const parsed=parseVector(body);
  if(cache.size>=512)cache.delete(cache.keys().next().value);
  cache.set(body,parsed);return parsed;
}
export function validateComponent(c){
  if(!c||typeof c!=='object'||Array.isArray(c)||!small(c.id,180)||!/^[a-z0-9][a-z0-9:._-]*$/i.test(c.id)||!small(c.name,160)||!small(c.category,80)||!small(c.source,240)||!small(c.license,160))return false;
  const i=c.icon;if(!i||!bounded(i.width,0.01,100000)||!bounded(i.height,0.01,100000)||!bounded(i.left??0,-100000,100000)||!bounded(i.top??0,-100000,100000)||!paint(i.color||'#475569'))return false;
  try{vectorTree(i.body);return true;}catch{return false;}
}
export function componentSnapshot(c){
  if(!validateComponent(c))throw Error('Invalid component vector or provenance');
  return {id:c.id,name:c.name,category:c.category,source:c.source,license:c.license,...(small(c.sourceId,240)?{sourceId:c.sourceId}:{}),...(small(c.revision,120)?{revision:c.revision}:{}),icon:{width:c.icon.width,height:c.icon.height,left:c.icon.left??0,top:c.icon.top??0,color:c.icon.color||'#475569',body:encodeVector(vectorTree(c.icon.body))}};
}
export function componentSVG(c,box={}){
  if(!validateComponent(c))return '';
  const i=c.icon,body=encodeVector(vectorTree(i.body)),color=i.color||'#475569';
  const {x=0,y=0,w=48,h=48}=box;
  if(![x,y,w,h].every(Number.isFinite)||w<=0||h<=0)return '';
  return '<svg xmlns="http://www.w3.org/2000/svg" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" viewBox="'+(i.left??0)+' '+(i.top??0)+' '+i.width+' '+i.height+'" preserveAspectRatio="xMidYMid meet" color="'+color+'" fill="'+color+'">'+body+'</svg>';
}
