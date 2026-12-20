// Professional generation is a deterministic design pipeline, not an LLM
// or a remote renderer. Plan -> size copy -> compare layouts -> audit -> review.
import {ACCENTS,isPresentation,idealPresentationSize,presentationGeometry} from '../engine/presentation.js';
import {estimateWidth,fitText,textBox} from '../engine/typography.js';
import {layoutGraph,inspectDiagram} from './layout.js';
import {getEdgeGeometry} from '../engine/renderer.js';
const roles={human:'blue',client:'blue',platform:'violet',agent:'violet',assistant:'violet',service:'blue',tool:'teal',database:'green',cache:'green',queue:'amber',output:'blue',deliverable:'blue',note:'amber',warning:'amber',heading:'violet',badge:'green',security:'teal',infrastructure:'slate'};
const categories={Databases:'green',Cloud:'blue',Queues:'amber',DevOps:'violet','AI & LLM':'violet','Auth & Identity':'teal',Monitoring:'teal',Networking:'blue'};
const accent=(value,fallback)=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)?value:ACCENTS[value]||ACCENTS[fallback]||ACCENTS.blue;
function copyText(v,max,name){if(v===undefined||v===null)return '';if(typeof v!=='string'||v.length>max)throw Error(name+' must be a string of at most '+max+' characters');return v.trim();}
export function professionalNode(input,{design='professional',theme='auto',polish=false}={}){
  const {title,body,eyebrow,role,accent:requestedAccent,design:localDesign,theme:localTheme,...n}=input;
  design=localDesign||design;theme=localTheme||theme;
  if(!['professional','sketch'].includes(design))throw Error('Unknown diagram design');
  if(!['auto','light','dark'].includes(theme))throw Error('Unknown diagram theme');
  const explicitTitle=title!==undefined||body!==undefined;
  if(explicitTitle){const head=copyText(title,240,'title'),details=copyText(body,1800,'body');n.label=[head||n.component?.name||'Element',details].filter(Boolean).join('\n');}
  if(design==='sketch')return n;
  if(['image','freehand','frame'].includes(n.kind))return n;
  if(role!==undefined&&(typeof role!=='string'||role.length>60))throw Error('Invalid semantic role');
  if(n.label!==undefined&&typeof n.label!=='string')throw Error('Invalid node label');
  const existingStyle=n.style||{},semantic=String(role||'').toLowerCase(),fallback=roles[semantic]||categories[n.component?.category]||'blue';
  // An explicitly requested decision / database retains its semantic shape.
  // Generic elliptical nodes can be converted only via the explicit polish action.
  if(polish&&n.kind==='ellipse'&&!n.component)n.kind='rectangle';
  if(role==='heading')n.kind='text';
  else if(role==='note')n.kind='sticky';
  else if(role==='badge')n.kind='rectangle';
  else if(!n.kind)n.kind='rectangle';
  const variant=role==='heading'?'heading':role==='note'||n.kind==='sticky'?'note':role==='badge'?'badge':n.kind==='text'?'heading':n.kind==='rectangle'?'card':null;
  const style={...existingStyle,roughness:0,fontStyle:'sans',fontSize:18,strokeWidth:1.5,fillStyle:'solid',textAlign:variant?'left':'center'};
  if(variant){
    if(String(n.label||'').length>2040)throw Error('Diagram copy exceeds 2040 characters; split into multiple cards');
    if(!explicitTitle&&n.component?.name&&(!n.label||n.label!==n.component.name)){
      const label=String(n.label||'').trim();
      if(label&&!label.toLowerCase().startsWith(n.component.name.toLowerCase()+'\n'))n.label=n.component.name+'\n'+label;
      else if(!label)n.label=n.component.name;
    }
    style.presentation=variant;style.accent=accent(requestedAccent||existingStyle.accent,fallback);
    style.theme=theme;style.eyebrow=copyText(eyebrow??existingStyle.eyebrow??(role&& !['heading','badge','note'].includes(role)?role:n.component?.category),100,'eyebrow');
    n.style=style;
    const size=idealPresentationSize(n);
    n.w=Math.max(Number(n.w)||0,size.w);n.h=Math.max(Number(n.h)||0,size.h);
    // Grow a manually sized card until all text fits at its legibility floor.
    // Reject pathological content rather than silently clipping it.
    const probe={...n,x:0,y:0};
    for(let i=0;i<24&&presentationGeometry(probe).overflow;i++)probe.h+=28;
    n.h=probe.h;
    if(presentationGeometry(probe).overflow)throw Error('Presentation copy cannot fit; split into several cards');
  }else{
    // Preserve the actual diamond/ellipse/cylinder geometry and choose a safe,
    // professional sans-serif size. The user can still edit shape and style.
    style.fill=existingStyle.fill&&existingStyle.fill!=='transparent'?existingStyle.fill:(theme==='dark'?'#182437':'#f1f5f9');
    style.stroke=accent(requestedAccent||existingStyle.accent,fallback);
    n.style=style;
    n.w=Math.max(n.kind==='diamond'?280:240,Number(n.w)||0);n.h=Math.max(n.kind==='diamond'?150:110,Number(n.h)||0);
    const label=String(n.label||'');
    for(let i=0;i<24;i++){
      const box=textBox({...n,x:0,y:0}),f=fitText(label,{width:box.w,height:box.h,size:18,minSize:14});
      if(!f.overflow)break;n.h+=24;n.w=Math.min(640,n.w+12);
    }
  }
  return n;
}
export function professionalEdge(edge,{design='professional'}={}){
  if(design==='sketch')return edge;
  return {...edge,routing:edge.routing||'elbow',style:{stroke:'#8292a9',strokeWidth:1.8,...(edge.optional===true||edge.role==='feedback'?{strokeStyle:'dashed'}:{}),...edge.style,roughness:0}};
}
function acyclicEdges(nodes,edges){
  const ids=new Set(nodes.map(n=>n.id)),out=new Map(nodes.map(n=>[n.id,[]])),state=new Map(),keep=[];
  for(const e of edges)if(ids.has(e.from)&&ids.has(e.to)&&e.from!==e.to)out.get(e.from).push(e);
  function visit(id){state.set(id,1);for(const e of out.get(id)){if(state.get(e.to)===1)continue;keep.push(e);if(!state.has(e.to))visit(e.to);}state.set(id,2);}
  for(const n of nodes)if(!state.has(n.id))visit(n.id);return keep;
}
const bounds=nodes=>{const x=Math.min(...nodes.map(n=>n.x)),y=Math.min(...nodes.map(n=>n.y));return {x,y,w:Math.max(...nodes.map(n=>n.x+n.w))-x,h:Math.max(...nodes.map(n=>n.y+n.h))-y};};
const center=n=>[n.x+n.w/2,n.y+n.h/2];
const orient=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function crosses(a,b,c,d){return orient(a,b,c)*orient(a,b,d)<0&&orient(c,d,a)*orient(c,d,b)<0;}
function score(nodes,edges){
  const b=bounds(nodes),ratio=b.w/Math.max(1,b.h),map=new Map(nodes.map(n=>[n.id,n]));
  const local=edges.filter(e=>map.has(e.from)&&map.has(e.to)),lines=local.slice(0,250).map(e=>({e,a:center(map.get(e.from)),b:center(map.get(e.to))}));
  let crossing=0,total=0;for(let i=0;i<lines.length;i++){const a=lines[i];total+=Math.abs(a.a[0]-a.b[0])+Math.abs(a.a[1]-a.b[1]);for(let j=i+1;j<lines.length;j++){const c=lines[j];if(new Set([a.e.from,a.e.to,c.e.from,c.e.to]).size===4&&crosses(a.a,a.b,c.a,c.b))crossing++;}}
  const aspectPenalty=Math.abs(Math.log(Math.max(.05,ratio)/1.65))*90;
  return {cost:Math.round((crossing*90+aspectPenalty+total/Math.max(1,lines.length)*.08+Math.sqrt(b.w*b.h)*.08)*100)/100,crossings:crossing,aspectRatio:Math.round(ratio*100)/100};
}
export function professionalLayout(nodes,edges,{direction='auto',origin={x:0,y:0}}={}){
  if(!['auto','LR','TB'].includes(direction))throw Error('Invalid layout direction');
  if(!origin||typeof origin!=='object'||!Number.isFinite(origin.x)||!Number.isFinite(origin.y))throw Error('Invalid diagram origin');
  if(!nodes.length)return {nodes:[],direction:'LR',candidates:[]};
  const dag=acyclicEdges(nodes,edges),dirs=direction==='auto'?['LR','TB']:[direction],candidates=[];
  for(const d of dirs)for(const gap of [100,150])for(const refineOrder of [false,true]){
    const positions=new Map(layoutGraph(nodes,dag,{direction:d,gap,laneGap:64,origin:{x:0,y:0},refineOrder}).map(p=>[p.id,p]));
    const placed=nodes.map(n=>({...n,...positions.get(n.id)})),s=score(placed,edges);
    candidates.push({direction:d,gap,refineOrder,nodes:placed,...s});
  }
  candidates.sort((a,b)=>a.cost-b.cost||a.direction.localeCompare(b.direction)||a.gap-b.gap);
  const best=candidates[0],b=bounds(best.nodes);
  return {direction:best.direction,nodes:best.nodes.map(n=>({...n,x:n.x-b.x+origin.x,y:n.y-b.y+origin.y})),candidates:candidates.map(({nodes,...c})=>c)};
}
export function auditPresentation(nodes,edges){
  const base=inspectDiagram(nodes,edges),issues=[...base.issues],map=new Map(nodes.map(n=>[n.id,n]));
  const add=(type,id,extra={})=>{if(issues.length<100)issues.push({type,id,...extra});};
  for(const n of nodes){
    if(isPresentation(n)){const g=presentationGeometry(n);if(g.overflow)add('text-overflow',n.id);if(g.runs.some(r=>r.role==='body'&&r.size<12||r.role==='title'&&r.size<14))add('small-text',n.id);}
    else if(n.label&&!['image','freehand','frame'].includes(n.kind)){const box=textBox(n),f=fitText(n.label,{width:box.w,height:box.h,size:n.style?.fontSize||18,minSize:9.5});if(f.overflow)add('text-overflow',n.id);if(f.size<12)add('small-text',n.id);}
  }
  // Bound route analysis; report omitted analysis explicitly on huge boards.
  const routingChecked=nodes.length<=100&&edges.length<=200;
  if(routingChecked)for(const e of edges){if(e.routing==='elbow'&&map.has(e.from)&&map.has(e.to)){const g=getEdgeGeometry(e,map);if(g&&g.clear===false)add('routing-fallback',e.id);}}
  // Crossing estimate is advisory: a pair of straight center-to-center
  // segments can cross even when orthogonal routing resolves the crossing.
  const estimate=nodes.length&&edges.length<=250?score(nodes,edges):null;
  return {ok:issues.length===0,issues,metrics:{nodes:nodes.length,edges:edges.length,presentationCards:nodes.filter(isPresentation).length,routingChecked,estimatedCrossings:estimate?.crossings??null,aspectRatio:estimate?.aspectRatio??null},truncated:base.truncated||issues.length>=100};
}
export function diagramBounds(nodes){return nodes.length?bounds(nodes):{x:0,y:0,w:0,h:0};}
