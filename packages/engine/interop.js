// Portable, deliberately bounded diagram interchange. No evaluation or rendering
// of imported source; unsupported formats fail rather than silently lose data.
import {createDocument,createNode,createEdge,validateDocument} from '../schema/index.js';
const checked=doc=>{const v=validateDocument(doc);if(!v.ok)throw Error(v.errors.join('; '));return v.document;};
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;').replace(/\r?\n|\r/g,'&#10;');
const unesc=s=>s.replace(/&(amp|quot|lt|gt|#10);/g,(_,c)=>({amp:'&',quot:'"',lt:'<',gt:'>','#10':'\n'})[c]);
const supported=new Set(['rectangle','ellipse','diamond','text','freehand']);
const shape=n=>n.kind==='ellipse'?'(("'+esc(n.label)+'"))':n.kind==='diamond'?'{"'+esc(n.label)+'"}':'["'+esc(n.label)+'"]';
function splitMermaidArrow(line){
  let inQuote=false;
  for(let i=0;i<=line.length-3;i++){
    if(line[i]==='"')inQuote=!inQuote;
    if(!inQuote&&line.slice(i,i+3)==='-->'){
      const from=line.slice(0,i).trim(),rest=line.slice(i+3).trim();
      const labeled=rest.match(/^\|([^|]*)\|\s*(.+)$/);
      return {from,label:labeled?labeled[1]:'',to:(labeled?labeled[2]:rest).trim()};
    }
  }
  return null;
}
export function exportMermaid(doc){
  const ids=new Map(doc.nodes.map((n,i)=>[n.id,'n'+(i+1)]));
  const lines=['flowchart TD'];
  for(const n of doc.nodes)lines.push('  '+ids.get(n.id)+shape(n));
  for(const e of doc.edges)if(ids.has(e.from)&&ids.has(e.to)){
    const label=esc(String(e.label||'')).replaceAll('|','&#124;');
    lines.push('  '+ids.get(e.from)+' -->'+(label?'|'+label+'|':'')+' '+ids.get(e.to));
  }
  return lines.join('\n')+'\n';
}
export function importMermaid(source){
  if(typeof source!=='string'||source.length>1024*1024)throw Error('Mermaid source exceeds limit');
  const lines=source.split(/\r?\n/).map(s=>s.trim()).filter(s=>s&&!s.startsWith('%%'));
  if(!/^(flowchart|graph)\s+(TD|TB|BT|LR|RL)\s*;?$/.test(lines.shift()||''))throw Error('Only Mermaid flowchart/graph diagrams are supported');
  const byId=new Map(),edges=[];
  function node(token){
    const m=token.trim().match(/^([A-Za-z_][A-Za-z0-9_]{0,127})(?:(\["([^"]*)"\])|(\(\("([^"]*)"\)\))|(\{"([^"]*)"\})|\[([^\]]*)\]|\{([^}]*)\}|\(([^)]*)\))?$/);
    if(!m)throw Error('Unsupported Mermaid node syntax: '+token.slice(0,100));
    const id=m[1],label=m[3]??m[5]??m[7]??m[8]??m[9]??m[10],kind=m[4]?'ellipse':m[6]||m[9]!==undefined?'diamond':'rectangle';
    if(!byId.has(id)){const i=byId.size;byId.set(id,createNode({id:'mermaid_'+id,kind,x:(i%4)*240,y:Math.floor(i/4)*145,w:190,h:90,label:label===undefined?id:unesc(label)}));}
    else if(label!==undefined){const n=byId.get(id);n.kind=kind;n.label=unesc(label);}
    return byId.get(id).id;
  }
  for(const raw of lines){
    const line=raw.replace(/;$/,'');
    // Arrow tokens inside quoted labels are not treated as connectors.
    const arrow=splitMermaidArrow(line);
    if(arrow){
      const from=node(arrow.from),to=node(arrow.to);
      edges.push(createEdge({id:'mermaid_edge_'+edges.length,from,to,label:unesc(arrow.label.replaceAll('&#124;','|'))}));
    }else node(line);
    if(byId.size>2000||edges.length>4000)throw Error('Mermaid diagram exceeds node/edge limit');
  }
  return checked(createDocument({title:'Imported Mermaid flowchart',nodes:[...byId.values()],edges}));
}
function element(n,type,extra={}){
  const strokeStyle=['solid','dashed','dotted'].includes(n.style?.strokeStyle)?n.style.strokeStyle:'solid';
  return {id:n.id,type,x:n.x,y:n.y,width:n.w,height:n.h,angle:0,strokeColor:n.style?.stroke||'#1e1e1e',
    backgroundColor:n.style?.fill||'transparent',fillStyle:'solid',strokeWidth:n.style?.strokeWidth??2,strokeStyle,
    roughness:Math.min(2,Math.max(0,n.style?.roughness??1)),opacity:n.style?.opacity??100,groupIds:[],frameId:null,
    roundness:null,seed:n.seed||1,version:1,versionNonce:1,isDeleted:false,boundElements:null,updated:1,link:null,locked:false,...extra};
}
export function exportExcalidraw(doc){
  const ids=new Map(doc.nodes.map((n,i)=>[n.id,'zeltra_node_'+i]));
  const nodes=new Map(doc.nodes.map(n=>[n.id,n])),elements=[],byId=new Map();
  const push=el=>{elements.push(el);byId.set(el.id,el);return el;};
  function text(id,n,containerId=null){
    const size=n.style?.fontSize||18;
    return element({...n,id},'text',{fontSize:size,fontFamily:1,text:n.label||'',originalText:n.label||'',textAlign:containerId?'center':'left',verticalAlign:containerId?'middle':'top',containerId,lineHeight:1.25,autoResize:true});
  }
  for(const n of doc.nodes){
    const id=ids.get(n.id),type=supported.has(n.kind)?n.kind:'rectangle';
    if(type==='text'){push(text(id,n));continue;}
    if(type==='freehand'){push(element({...n,id},'freedraw',{points:(n.points||[]).map(p=>[p.x,p.y]),pressures:[],simulatePressure:true,lastCommittedPoint:null}));continue;}
    const labelId=id+'_label',shapeElement=element({...n,id},type,{boundElements:n.label?[{id:labelId,type:'text'}]:[]});
    push(shapeElement);if(n.label)push(text(labelId,{...n,x:n.x+8,y:n.y+8,w:Math.max(1,n.w-16),h:Math.max(1,n.h-16)},id));
  }
  for(const [i,e] of doc.edges.entries()){
    const a=nodes.get(e.from),b=nodes.get(e.to);if(!a||!b)continue;
    const x=a.x+a.w/2,y=a.y+a.h/2,dx=b.x+b.w/2-x,dy=b.y+b.h/2-y,id='zeltra_arrow_'+i;
    push(element({id,x,y,w:Math.abs(dx),h:Math.abs(dy),style:e.style,seed:e.seed},'arrow',{points:[[0,0],[dx,dy]],startBinding:{elementId:ids.get(e.from),focus:0,gap:1},endBinding:{elementId:ids.get(e.to),focus:0,gap:1},startArrowhead:e.arrowStart===true?'arrow':null,endArrowhead:e.arrowEnd===false?null:'arrow',elbowed:e.routing==='elbow',boundElements:e.label?[{id:id+'_label',type:'text'}]:[]}));
    const srcEl=byId.get(ids.get(e.from)),dstEl=byId.get(ids.get(e.to));
    if(srcEl){srcEl.boundElements??=[];srcEl.boundElements.push({id,type:'arrow'});}
    if(dstEl&&dstEl!==srcEl){dstEl.boundElements??=[];dstEl.boundElements.push({id,type:'arrow'});}
    if(e.label)push(text(id+'_label',{label:e.label,x:x+dx/2,y:y+dy/2,w:Math.max(20,e.label.length*10),h:24,style:{fontSize:14}},id));
  }
  return {type:'excalidraw',version:2,source:'https://github.com/Aztech-1729/zeltra',elements,appState:{viewBackgroundColor:'#ffffff',gridSize:null},files:{}};
}
export function importExcalidraw(input){
  if(input?.type!=='excalidraw'||input.version!==2||!Array.isArray(input.elements)||input.elements.length>10000)throw Error('Expected bounded Excalidraw v2 scene');
  const all=input.elements.filter(e=>e&&!e.isDeleted),labels=new Map(all.filter(e=>e.type==='text'&&e.containerId).map(e=>[e.containerId,e.text]));
  const color=v=>typeof v==='string'&&/^(?:#[0-9a-f]{3,8}|[a-z]{1,32})$/i.test(v)?v:undefined;
  const num=v=>Number.isFinite(v)?v:undefined;
  const nodes=[],edges=[],map=new Map(),warnings=[];
  for(const e of all){
    if(e.type==='arrow'||e.type==='text'&&e.containerId)continue;
    if(!['rectangle','ellipse','diamond','text','freedraw'].includes(e.type)){warnings.push('Unsupported element: '+e.type);continue;}
    if(e.angle)warnings.push('Rotation omitted: '+e.id);
    if(typeof e.id!=='string'||map.has(e.id)||![e.x,e.y,e.width,e.height].every(Number.isFinite))throw Error('Invalid Excalidraw element');
    const id='excalidraw_node_'+nodes.length;map.set(e.id,id);
    const nx=e.width<0?e.x+e.width:e.x,ny=e.height<0?e.y+e.height:e.y;
    const pts=e.type==='freedraw'&&Array.isArray(e.points)?e.points.filter(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])).map(p=>({x:p[0],y:p[1]})):undefined;
    nodes.push(createNode({id,kind:e.type==='freedraw'?'freehand':e.type,x:nx,y:ny,w:Math.max(1,Math.abs(e.width)),h:Math.max(1,Math.abs(e.height)),label:e.type==='text'?String(e.text||''):String(labels.get(e.id)||''),points:pts,style:{fill:color(e.backgroundColor),stroke:color(e.strokeColor),strokeWidth:num(e.strokeWidth),opacity:num(e.opacity),fontSize:num(e.fontSize),roughness:num(e.roughness),strokeStyle:['solid','dashed','dotted'].includes(e.strokeStyle)?e.strokeStyle:undefined}}));
  }
  for(const e of all.filter(e=>e.type==='arrow')){
    const from=map.get(e.startBinding?.elementId),to=map.get(e.endBinding?.elementId);
    if(!from||!to){warnings.push('Unbound/unsupported arrow omitted: '+e.id);continue;}
    edges.push(createEdge({id:'excalidraw_edge_'+edges.length,from,to,label:String(labels.get(e.id)||''),routing:e.elbowed?'elbow':'straight',arrowStart:Boolean(e.startArrowhead),arrowEnd:e.endArrowhead!==null,style:{stroke:color(e.strokeColor),strokeWidth:num(e.strokeWidth),strokeStyle:['solid','dashed','dotted'].includes(e.strokeStyle)?e.strokeStyle:undefined}}));
  }
  return {document:checked(createDocument({title:'Imported Excalidraw scene',nodes,edges})),warnings};
}
