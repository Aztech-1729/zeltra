// Portable, deliberately bounded diagram interchange. No evaluation or rendering
// of imported source; unsupported formats fail rather than silently lose data.
import {createDocument,createNode,createEdge,validateDocument} from '../schema/index.js';
import {estimateWidth} from './typography.js';
const checked=doc=>{const v=validateDocument(doc);if(!v.ok)throw Error(v.errors.join('; '));return v.document;};
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;').replace(/\r?\n|\r/g,'&#10;');
const unesc=s=>s.replace(/&(amp|quot|lt|gt|#10);/g,(_,c)=>({amp:'&',quot:'"',lt:'<',gt:'>','#10':'\n'})[c]);
const supported=new Set(['rectangle','ellipse','diamond','text','freehand']);
const excalidrawCustomKinds=new Set(['rectangle','ellipse','diamond','cylinder','sticky','frame','text','freehand']);
const safeSeqId=v=>String(v??'').trim().replace(/[^A-Za-z0-9_-]/g,'_').replace(/^_+|_+$/g,'').slice(0,48)||'p';
const cleanSeqText=v=>String(v??'').replace(/[\r\n]+/g,' ').trim();
const stripStepNum=v=>{const s=cleanSeqText(v);const m=s.match(/^(?:\d{1,3}\s*[.)]\s+)+(.+)$/);return m&&m[1].trim()?m[1].trim():s;};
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
function detectSequenceDiagram(doc){
  const nodes=doc?.nodes||[],edges=doc?.edges||[];
  const byDiagram=new Map();
  for(const n of nodes){
    const m=String(n.id||'').match(/^typed:([^:]+):participant:(.+)$/);
    if(m){if(!byDiagram.has(m[1]))byDiagram.set(m[1],{participants:[],messages:[],nodeIds:new Set()});byDiagram.get(m[1]).participants.push({n,pid:m[2]});}
  }
  if(byDiagram.size!==1)return null;
  const [[diagramId,group]]=byDiagram.entries();
  if(group.participants.length<2)return null;
  const prefix='typed:'+diagramId+':';
  for(const n of nodes){
    if(n.id.startsWith(prefix+'participant:')||n.id.startsWith(prefix+'message:')||n.id.startsWith(prefix+'end:')||n.id===prefix+'heading')group.nodeIds.add(n.id);
    else return null;
  }
  const nodeMap=new Map(nodes.map(n=>[n.id,n]));
  const participantOf=id=>{
    const m=String(id||'').match(new RegExp('^'+prefix.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'message:(\\d+):(from|to)$'));
    if(!m)return null;
    const anchor=nodeMap.get(id);if(!anchor)return null;
    let best=null,dist=Infinity;
    for(const p of group.participants){
      const d=Math.abs((p.n.x+p.n.w/2)-(anchor.x+anchor.w/2));
      if(d<dist){dist=d;best=p.pid;}
    }
    return best;
  };
  for(const e of edges){
    const m=String(e.id||'').match(/^typed:([^:]+):message:(\d+)$/);
    if(!m||m[1]!==diagramId)continue;
    const from=participantOf(e.from),to=participantOf(e.to);
    if(!from||!to)return null;
    group.messages.push({index:Number(m[2]),from,to,e});
  }
  if(!group.messages.length)return null;
  group.participants.sort((a,b)=>a.n.x-b.n.x);
  group.messages.sort((a,b)=>a.index-b.index);
  return {diagramId,participants:group.participants,messages:group.messages};
}
export function exportMermaid(doc){
  const seq=detectSequenceDiagram(doc);
  if(seq){
    const lines=['sequenceDiagram'];
    const idMap=new Map();
    const usedIds=new Set();
    for(const p of seq.participants){
      let sid=safeSeqId(p.pid),n=2;
      while(usedIds.has(sid)){sid=safeSeqId(p.pid)+'_'+n++;}
      usedIds.add(sid);idMap.set(p.pid,sid);
      const label=cleanSeqText(String(p.n.label||'').split('\n')[0]);
      lines.push(label&&label!==sid?'  participant '+sid+' as '+label:'  participant '+sid);
    }
    for(const m of seq.messages){
      const from=idMap.get(m.from),to=idMap.get(m.to);
      if(!from||!to)continue;
      const dashed=m.e.style?.strokeStyle==='dashed';
      const noArrow=m.e.arrowEnd===false;
      const arrow=dashed?(noArrow?'-->':'-->>'):(noArrow?'->':'->>');
      const label=stripStepNum(m.e.label);
      lines.push('  '+from+arrow+to+': '+label);
    }
    return lines.join('\n')+'\n';
  }
  const ids=new Map(doc.nodes.map((n,i)=>[n.id,'n'+(i+1)]));
  const lines=['flowchart TD'];
  for(const n of doc.nodes)lines.push('  '+ids.get(n.id)+shape(n));
  for(const e of doc.edges)if(ids.has(e.from)&&ids.has(e.to)){
    const label=esc(String(e.label||'')).replaceAll('|','&#124;');
    lines.push('  '+ids.get(e.from)+' -->'+(label?'|'+label+'|':'')+' '+ids.get(e.to));
  }
  return lines.join('\n')+'\n';
}
function importMermaidSequence(lines){
  const prefix='typed:mermaid:';
  const participants=[],pMap=new Map(),messages=[];
  const ensureParticipant=(rawId,rawLabel)=>{
    const id=safeSeqId(rawId);
    if(!pMap.has(rawId)){
      let uniqueId=id,k=2;
      const existing=new Set(participants.map(p=>p.id));
      while(existing.has(uniqueId))uniqueId=id+'_'+k++;
      const p={id:uniqueId,title:cleanSeqText(rawLabel)||rawId};
      participants.push(p);pMap.set(rawId,p);
    }else if(rawLabel){
      pMap.get(rawId).title=cleanSeqText(rawLabel);
    }
    return pMap.get(rawId);
  };
  for(const raw of lines){
    const line=raw.replace(/;$/,'').trim();
    if(!line)continue;
    const pDecl=line.match(/^(?:participant|actor)\s+([A-Za-z0-9_.-]{1,64})(?:\s+as\s+(.+))?$/i);
    if(pDecl){ensureParticipant(pDecl[1],pDecl[2]||'');continue;}
    const msg=line.match(/^([A-Za-z0-9_.-]{1,64}?)\s*(-->>|->>|--\)|-\)|-->|->)\s*[+-]?([A-Za-z0-9_.-]{1,64})\s*:\s*(.*)$/);
    if(msg){
      const from=ensureParticipant(msg[1]),to=ensureParticipant(msg[3]);
      if(from.id===to.id)throw Error('Sequence self-messages are not supported: '+msg[1]);
      const op=msg[2];
      const dashed=op.startsWith('--');
      const arrowEnd=['->>','-->>','-)','--)'].includes(op);
      messages.push({from,to,dashed,arrowEnd,label:stripStepNum(msg[4])});
      if(participants.length>64||messages.length>200)throw Error('Mermaid sequence diagram exceeds limit');
      continue;
    }
    if(/^(?:note|activate|deactivate|autonumber|title|loop|alt|else|opt|par|and|end|rect|critical|break)\b/i.test(line))continue;
    throw Error('Unsupported Mermaid sequence syntax: '+line.slice(0,100));
  }
  if(participants.length<2||!messages.length)throw Error('Mermaid sequenceDiagram requires at least 2 participants and 1 message');
  const idx=new Map(participants.map((p,i)=>[p.id,i]));
  let stride=320;
  for(const [i,m] of messages.entries()){
    const label=String(i+1)+'. '+m.label;
    stride=Math.max(stride,Math.ceil((estimateWidth(label,14,600)+64)/Math.max(1,Math.abs(idx.get(m.from.id)-idx.get(m.to.id)))));
  }
  const nodes=[],edges=[],centers=new Map(),last=new Map();
  const top=0,cardH=116;
  for(const [i,p] of participants.entries()){
    const id=prefix+'participant:'+p.id;
    const node=createNode({id,kind:'rectangle',x:i*stride,y:top,w:260,h:cardH,label:p.title,style:{fill:'#f8fafc',stroke:'#2878d8',strokeWidth:1.5,roughness:0,fontStyle:'sans',fontSize:18,presentation:'card',accent:'#2878d8',eyebrow:'SERVICE',theme:'auto',textAlign:'left'}});
    nodes.push(node);centers.set(p.id,node.x+node.w/2);last.set(p.id,id);
  }
  const anchor=(id,pid,y)=>{const n=createNode({id:prefix+id,kind:'text',x:centers.get(pid)-1,y,w:2,h:2,label:'',style:{fill:'transparent',stroke:'transparent',fontStyle:'sans',roughness:0}});nodes.push(n);return n;};
  const life=(pid,id)=>{const prev=last.get(pid);edges.push(createEdge({id:prefix+'life:'+pid+':'+id,from:prev,to:prefix+id,routing:'straight',fromPort:'south',toPort:'north',arrowEnd:false,style:{stroke:'#64748b',strokeStyle:'dashed',strokeWidth:1.2}}));last.set(pid,prefix+id);};
  const bottom=top+cardH;
  for(const [i,m] of messages.entries()){
    const y=bottom+48+i*70,a='message:'+i+':from',b='message:'+i+':to',forward=idx.get(m.from.id)<idx.get(m.to.id);
    anchor(a,m.from.id,y);anchor(b,m.to.id,y);life(m.from.id,a);life(m.to.id,b);
    edges.push(createEdge({id:prefix+'message:'+i,from:prefix+a,to:prefix+b,label:String(i+1)+'. '+m.label,routing:'straight',fromPort:forward?'east':'west',toPort:forward?'west':'east',arrowEnd:m.arrowEnd,style:{stroke:'#5275b8',strokeStyle:m.dashed?'dashed':'solid',strokeWidth:1.8}}));
  }
  for(const p of participants){const id='end:'+p.id;anchor(id,p.id,bottom+90+messages.length*70);life(p.id,id);}
  return checked(createDocument({title:'Imported Mermaid sequence diagram',nodes,edges}));
}
export function importMermaid(source){
  if(typeof source!=='string'||source.length>1024*1024)throw Error('Mermaid source exceeds limit');
  const lines=source.split(/\r?\n/).map(s=>s.trim()).filter(s=>s&&!s.startsWith('%%'));
  const header=lines.shift()||'';
  if(/^sequenceDiagram\s*;?$/i.test(header))return importMermaidSequence(lines);
  if(!/^(flowchart|graph)\s+(TD|TB|BT|LR|RL)\s*;?$/.test(header))throw Error('Only Mermaid flowchart/graph and sequenceDiagram are supported');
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
    const id=ids.get(n.id),type=n.kind==='frame'?'frame':supported.has(n.kind)?n.kind:'rectangle';
    const customData={zeltraKind:n.kind};
    if(n.style?.fontStyle)customData.fontStyle=n.style.fontStyle;
    if(n.style?.textAlign)customData.textAlign=n.style.textAlign;
    if(n.style?.presentation)customData.presentation=n.style.presentation;
    if(n.style?.accent)customData.accent=n.style.accent;
    if(n.style?.eyebrow)customData.eyebrow=n.style.eyebrow;
    if(n.style?.theme)customData.theme=n.style.theme;
    if(type==='text'){push(text(id,n));elements.at(-1).customData=customData;continue;}
    if(type==='freehand'){push(element({...n,id},'freedraw',{points:(n.points||[]).map(p=>[p.x,p.y]),pressures:[],simulatePressure:true,lastCommittedPoint:null,customData}));continue;}
    if(type==='frame'){push(element({...n,id},'frame',{name:n.label||null,customData}));continue;}
    const labelId=id+'_label',fill=n.kind==='sticky'&&(!n.style?.fill||n.style.fill==='transparent')?'#fef08a':n.style?.fill;
    const shapeElement=element({...n,id,style:{...n.style,fill}},type,{boundElements:n.label?[{id:labelId,type:'text'}]:[],customData});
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
    if(!['rectangle','ellipse','diamond','text','freedraw','frame'].includes(e.type)){warnings.push('Unsupported element: '+e.type);continue;}
    if(e.angle)warnings.push('Rotation omitted: '+e.id);
    if(typeof e.id!=='string'||map.has(e.id)||![e.x,e.y,e.width,e.height].every(Number.isFinite))throw Error('Invalid Excalidraw element');
    const id='excalidraw_node_'+nodes.length;map.set(e.id,id);
    const nx=e.width<0?e.x+e.width:e.x,ny=e.height<0?e.y+e.height:e.y;
    const pts=e.type==='freedraw'&&Array.isArray(e.points)?e.points.filter(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])).map(p=>({x:p[0],y:p[1]})):undefined;
    const cd=e.customData&&typeof e.customData==='object'?e.customData:{};
    const kind=excalidrawCustomKinds.has(cd.zeltraKind)?cd.zeltraKind:(e.type==='freedraw'?'freehand':e.type);
    const label=e.type==='text'?String(e.text||''):e.type==='frame'?String(e.name??labels.get(e.id)??''):String(labels.get(e.id)||'');
    const style={
      fill:color(e.backgroundColor),stroke:color(e.strokeColor),strokeWidth:num(e.strokeWidth),
      opacity:num(e.opacity),fontSize:num(e.fontSize),roughness:num(e.roughness),
      strokeStyle:['solid','dashed','dotted'].includes(e.strokeStyle)?e.strokeStyle:undefined,
      fontStyle:['hand','sans','code'].includes(cd.fontStyle)?cd.fontStyle:undefined,
      textAlign:['left','center','right'].includes(cd.textAlign)?cd.textAlign:undefined,
      presentation:['card','heading','note','badge'].includes(cd.presentation)?cd.presentation:undefined,
      accent:typeof cd.accent==='string'&&/^#[0-9a-f]{6}$/i.test(cd.accent)?cd.accent:undefined,
      eyebrow:typeof cd.eyebrow==='string'&&cd.eyebrow.length<=100?cd.eyebrow:undefined,
      theme:['light','dark','auto'].includes(cd.theme)?cd.theme:undefined,
    };
    nodes.push(createNode({id,kind,x:nx,y:ny,w:Math.max(1,Math.abs(e.width)),h:Math.max(1,Math.abs(e.height)),label,points:pts,style}));
  }
  for(const e of all.filter(e=>e.type==='arrow')){
    const from=map.get(e.startBinding?.elementId),to=map.get(e.endBinding?.elementId);
    if(!from||!to){warnings.push('Unbound/unsupported arrow omitted: '+e.id);continue;}
    edges.push(createEdge({id:'excalidraw_edge_'+edges.length,from,to,label:String(labels.get(e.id)||''),routing:e.elbowed?'elbow':'straight',arrowStart:Boolean(e.startArrowhead),arrowEnd:e.endArrowhead!==null,style:{stroke:color(e.strokeColor),strokeWidth:num(e.strokeWidth),strokeStyle:['solid','dashed','dotted'].includes(e.strokeStyle)?e.strokeStyle:undefined}}));
  }
  return {document:checked(createDocument({title:'Imported Excalidraw scene',nodes,edges})),warnings};
}
