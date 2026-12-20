import {professionalNode,professionalEdge,professionalLayout,auditPresentation,diagramBounds} from './professional.js';
// High-level graph compilation. Existing boards stay intact; agent-generated
// graph edits pass through the ordinary proposal/review transaction.
import {createNode,createEdge,generateId,validateDocument} from '../schema/index.js';
import {CORE,exactComponent,resolveEntry,nodeFromComponent} from './catalog.js';
import {layoutGraph,inspectDiagram} from './layout.js';
import {TEMPLATES} from './templates.js';
const local={resolve:(q,c)=>resolveEntry(CORE,q,c),exact:(q,c)=>exactComponent(CORE,q,c),get:id=>CORE.find(c=>c.id===id)};
export function materializeNode(n,registry=local,{infer=true,design='professional',theme='auto'}={}){
  if(!n||typeof n!=='object'||Array.isArray(n))throw Error('Invalid diagram node');
  const {component,category,...partial}=n;
  if(component===null)return professionalNode({...partial,component:null},{design,theme});
  if(component!==undefined&&typeof component!=='string')throw Error('Agent component must be a catalog ID or name');
  let found=component?registry.resolve(component,category):null;
  if(component&&(!found?.entry))throw Error('Unknown or ambiguous component: '+component+'; use search_components');
  if(!component&&infer&&typeof (n.title??n.label)==='string'&&!['frame','image','freehand','text','sticky'].includes(n.kind)){
    const name=(n.title??n.label).trim().split(/\s*(?:\n|\(| — | – )/)[0];
    found=registry.exact(name,category);
    if(!found?.entry&&found?.match!=='ambiguous')found=registry.exact(name.replace(/\s+(?:primary|secondary|replica|cache|database|db|service|cluster|instance)(?:\s.*)?$/i,''),category);
  }
  // Explicit semantic roles get meaningful generic icons, never an invented brand.
  if(!component&&!found?.entry&&found?.match!=='ambiguous'&&design==='professional'){
    const roleIcons={human:'core:person',client:'core:web-client',platform:'core:browser-window',agent:'core:ai-agent',assistant:'core:ai-agent',tool:'core:settings',output:'core:file',deliverable:'core:file',service:'core:service',security:'core:identity'};
    const id=Object.hasOwn(roleIcons,n.role)?roleIcons[n.role]:null;
    if(id){const entry=registry.get(id);if(entry)found={entry,match:'role'};}
  }
  if(found?.entry)return professionalNode(nodeFromComponent(found.entry,{...partial,...(found.match==='generic'?{label:partial.label||component}:{} )}),{design,theme});
  return professionalNode(partial,{design,theme});
}
export function compileDiagram(spec,{registry=local,existing={nodes:[],edges:[]},prefix=''}={}){
  if(!spec||typeof spec!=='object')throw Error('Expected diagram spec');
  if(spec.template){const t=TEMPLATES.find(x=>x.id===spec.template);if(!t)throw Error('Unknown template: '+spec.template);spec={...t,...spec,nodes:t.nodes,edges:t.edges};prefix=prefix||generateId('template')+'_';}
  if(!Array.isArray(spec.nodes)||!Array.isArray(spec.edges)||!spec.nodes.length||spec.nodes.length>400||spec.edges.length>1600)throw Error('Diagram requires 1–400 nodes and at most 1600 edges');
  const design=spec.design||'professional',theme=spec.theme||'auto';
  if(!['professional','sketch'].includes(design)||!['light','dark','auto'].includes(theme))throw Error('Invalid diagram design or theme');
  const ids=new Set([...existing.nodes,...existing.edges].map(n=>n.id)),known=new Set(existing.nodes.map(n=>n.id)),mapping=new Map(),nodes=[],warnings=[];
  for(const n of spec.nodes){
    if(!n||typeof n.id!=='string'||!/^[A-Za-z0-9_.:-]{1,128}$/.test(n.id)||mapping.has(n.id))throw Error('Duplicate or invalid diagram node ID');
    const id=prefix+n.id;if(ids.has(id))throw Error('ID already on board: '+id);
    const input=materializeNode({...n,id,...(design==='professional'&&['output','deliverable'].includes(n.role)?{w:Math.max(400,Number(n.w)||0)}:{})},registry,{design,theme});
    if(n.component&&!input.component)warnings.push('Generic component: '+n.id);
    const node=createNode(input);if(!node.component&&n.component)throw Error('Cannot resolve '+n.component);
    nodes.push(node);ids.add(id);known.add(id);mapping.set(n.id,id);
  }
  const edges=spec.edges.map(e=>{
    if(!e||typeof e.from!=='string'||typeof e.to!=='string')throw Error('Invalid diagram edge');
    for(const port of ['fromPort','toPort'])if(e[port]!==undefined&&!['north','east','south','west'].includes(e[port]))throw Error('Invalid connection port: '+e[port]);
    const from=mapping.get(e.from)||e.from,to=mapping.get(e.to)||e.to;
    if(!known.has(from)||!known.has(to))throw Error('Dangling edge: '+e.from+' -> '+e.to);
    const id=e.id?prefix+e.id:generateId('edge');if(ids.has(id))throw Error('Duplicate edge ID: '+id);ids.add(id);
    return createEdge(professionalEdge({...e,id,from,to,routing:e.routing||'elbow'},{design}));
  });
  let direction=spec.direction||'auto',candidates=[];
  if(spec.layout==='manual'){
    if(spec.nodes.some(n=>![n.x,n.y].every(Number.isFinite)))throw Error('Manual layout requires x/y for every node');
  }else{
    const finiteExisting=existing.nodes.filter(n=>Number.isFinite(n?.x)&&Number.isFinite(n?.w));
    const maxX=finiteExisting.length?Math.max(...finiteExisting.map(n=>n.x+n.w))+160:0;
    const origin=spec.origin||{x:maxX,y:0};
    // Preserve explicit port orientation and manual/sketch compatibility.
    if(direction==='auto'&&edges.some(e=>e.fromPort||e.toPort)){const p=edges.find(e=>e.fromPort||e.toPort);direction=['north','south'].includes(p.fromPort||p.toPort)?'TB':'LR';}
    if(design==='professional'){
      const connected=new Set(edges.flatMap(e=>[e.from,e.to]));
      const notes=nodes.filter(n=>n.style?.presentation==='note'&&!connected.has(n.id));
      const outputIds=new Set(spec.nodes.filter(n=>['output','deliverable'].includes(n.role)).map(n=>mapping.get(n.id)));
      const outputs=direction!=='TB'?nodes.filter(n=>outputIds.has(n.id)):[];
      const main=nodes.filter(n=>!notes.includes(n)&&!outputs.includes(n));
      const presentationRow=main.length>=3&&outputs.length>0;
      const primary=presentationRow?main:nodes.filter(n=>!notes.includes(n));
      const result=professionalLayout(primary.length?primary:notes,edges,{direction:presentationRow?'LR':direction,origin});direction=result.direction;candidates=result.candidates;
      const pos=new Map(result.nodes.map(n=>[n.id,n]));for(const n of nodes)if(pos.has(n.id))Object.assign(n,pos.get(n.id));
      if(presentationRow){
        const b=diagramBounds(main);let total=outputs.reduce((s,n)=>s+n.w,0)+48*Math.max(0,outputs.length-1);
        const parentIds=new Set(edges.filter(e=>outputIds.has(e.to)).map(e=>e.from));
        const parents=main.filter(n=>parentIds.has(n.id)),target=parents.length?parents.reduce((s,n)=>s+n.x+n.w/2,0)/parents.length:b.x+b.w/2;
        let x=Math.max(b.x,Math.min(b.x+b.w-total,target-total/2)),y=b.y+b.h+112;
        for(const n of outputs){Object.assign(n,{x,y});x+=n.w+48;}
        // Place independent annotations alongside the deliverable when there is room.
        let right=x, rowBottom=y+Math.max(...outputs.map(n=>n.h));
        for(const n of notes){if(right+n.w<=b.x+b.w){Object.assign(n,{x:right,y});right+=n.w+48;rowBottom=Math.max(rowBottom,y+n.h);}else{Object.assign(n,{x:b.x,y:rowBottom+48});rowBottom=n.y+n.h;}}
      }else if(primary.length&&notes.length){const b=diagramBounds(primary);let x=b.x,y=b.y+b.h+64,rowH=0;for(const n of notes){if(x>b.x&&x+n.w>b.x+Math.max(b.w,650)){x=b.x;y+=rowH+48;rowH=0;}Object.assign(n,{x,y});x+=n.w+48;rowH=Math.max(rowH,n.h);}}
    }else{direction=direction==='auto'?'LR':direction;const positions=new Map(layoutGraph(nodes,edges,{direction,origin}).map(p=>[p.id,p]));for(const n of nodes)Object.assign(n,positions.get(n.id));}
    const lookup=new Map([...existing.nodes,...nodes].map(n=>[n.id,n]));
    for(const e of edges){const a=lookup.get(e.from),b=lookup.get(e.to);if(!a||!b)continue;const dx=(b.x+b.w/2)-(a.x+a.w/2),dy=(b.y+b.h/2)-(a.y+a.h/2),horizontal=direction==='LR'&&(Math.abs(dy)<Math.abs(dx)*.65||Math.abs(dy)<48);if(!e.fromPort)e.fromPort=horizontal?(dx>=0?'east':'west'):(dy>=0?'south':'north');if(!e.toPort)e.toPort=horizontal?(dx>=0?'west':'east'):(dy>=0?'north':'south');}
    // In automatic mode explicit origins may not cover existing content.
    const inspect=inspectDiagram([...existing.nodes,...nodes],[...existing.edges,...edges]);
    const newIds=new Set(nodes.map(n=>n.id));if(inspect.issues.some(i=>i.type==='overlap'&&i.nodes?.some(id=>newIds.has(id))))warnings.push('Some nodes overlap existing content; use a different origin or auto_layout.');
  }
  // Optional title/kicker/subtitle and footer are native editable nodes.
  if(design==='professional'&&(spec.title||spec.subtitle||spec.kicker||spec.footer)){
    const b=diagramBounds(nodes);
    if(spec.title||spec.subtitle||spec.kicker){
      const h=createNode(professionalNode({id:generateId('heading'),kind:'text',role:'heading',title:spec.title||'Diagram',body:spec.subtitle,eyebrow:spec.kicker,w:Math.max(440,b.w)},{theme}));
      h.x=b.x;h.y=b.y-h.h-60;nodes.unshift(h);
    }
    if(spec.footer){const f=createNode(professionalNode({id:generateId('footer'),role:'badge',title:spec.footer},{theme}));f.x=b.x;f.y=b.y+b.h+56;nodes.push(f);}
  }
  const quality=auditPresentation(nodes,edges.filter(e=>nodes.some(n=>n.id===e.from)&&nodes.some(n=>n.id===e.to)));
  const check=validateDocument({nodes:[...existing.nodes,...nodes],edges:[...existing.edges,...edges]});if(!check.ok)throw Error(check.errors.slice(0,3).join('; '));
  return {nodes,edges,warnings,quality,design,layout:{direction,candidates}};
}
