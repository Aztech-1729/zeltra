import {compileTypedDiagram,DIAGRAM_TYPES} from './typed-diagrams.js';
import {professionalNode,professionalLayout,auditPresentation} from './professional.js';
import {contextualSuggestions} from './suggestions.js';
// Tool definitions and execution shared across stdio and loopback HTTP.
import {componentSummary,nodeFromComponent} from './catalog.js';
import {compileDiagram,materializeNode} from './diagram.js';
import {layoutGraph,inspectDiagram} from './layout.js';
import {searchTemplates} from './templates.js';
import {validateComponent,componentSnapshot} from '../schema/vector.js';
const string={type:'string'},num={type:'number'},bool={type:'boolean'},arr={type:'array',items:{type:'object'}};
const def=(name,description,properties={},required=[])=>({name,description,inputSchema:{type:'object',properties,required}});
const designProps={design:{type:'string',enum:['professional','sketch'],description:'Professional is the default; sketch preserves traditional appearance'},theme:{type:'string',enum:['auto','light','dark']},title:string,subtitle:string,kicker:string,footer:string};
const nodeSpec={type:'array',items:{type:'object',properties:{id:string,component:string,title:string,body:string,eyebrow:string,role:string,accent:string,label:string,kind:string,x:num,y:num,w:num,h:num},required:['id']}};
const searchProps={query:string,category:string,pack:string,limit:num,offset:num};
const reviewProps={agentId:string,reason:string,diffGroupId:string};
const list=(properties,required=[])=>({type:'array',items:{type:'object',properties,required}});
const named={id:string,title:string,description:string,component:string};
const strings={type:'array',items:string};
const relation={from:string,to:string,label:string,kind:string,fromCardinality:string,toCardinality:string,optional:bool,directed:bool};
export const COMPONENT_TOOLS=[
def('propose_typed_diagram','Create editable specialized diagrams: sequence (participants/messages), ERD (entities/fields/relationships), UML class (classes/fields/methods), BPMN-inspired process (lanes/steps/flows), or C4 (elements/relationships). Human review required.',{diagramType:{type:'string',enum:DIAGRAM_TYPES},diagramId:string,title:string,subtitle:string,theme:{type:'string',enum:['light','dark','auto']},direction:{type:'string',enum:['auto','LR','TB']},participants:list(named,['id','title']),messages:list({from:string,to:string,label:string,kind:{type:'string',enum:['call','return','async']}},['from','to','label']),entities:list({...named,fields:list({name:string,type:string,pk:bool,fk:bool,nullable:bool},['name','type'])},['id','title']),classes:list({...named,fields:strings,methods:strings},['id','title']),elements:list({...named,kind:{type:'string',enum:['person','system','container','component','database','external']},technology:string},['id','title','kind']),relationships:list(relation,['from','to']),lanes:list({id:string,title:string},['id','title']),steps:list({...named,lane:string,kind:{type:'string',enum:['start','task','gateway','end']}},['id','title','lane','kind']),flows:list({from:string,to:string,label:string},['from','to']),...reviewProps},['diagramType','diagramId','title']),
def('search_components','Search installed semantic cards and vector icons. Return stable IDs, aliases, provenance, and four connection ports.',searchProps),
def('resolve_components','Resolve up to 50 names or IDs; ambiguous results require selection; explicit category may provide a generic fallback.',{queries:{type:'array',items:{anyOf:[string,{type:'object',properties:{query:string,category:string},required:['query']}]}}},['queries']),
def('get_component','Get the full safe portable vector and metadata for one installed component ID.',{id:string},['id']),
def('list_component_packs','List installed packs, available version-pinned upstream collections, licenses, and counts. Does not download.',{}),
def('propose_diagram','Preferred tool for complete diagrams. Produces polished presentation cards with title/body hierarchy, brand icons, automatic sizing, multiple layout candidates and quality checks. Use title/body/eyebrow/role; avoid manual coordinates. Human review required.',{...designProps,nodes:nodeSpec,edges:arr,template:string,direction:{type:'string',enum:['auto','LR','TB']},layout:{type:'string',enum:['automatic','manual']},origin:{type:'object',properties:{x:num,y:num}},...reviewProps}),
def('refine_diagram','Preview or propose a professional refinement of selected committed graph nodes. Returns before/after quality metrics; no automatic approval. Fixed sequence/swimlane and project-plan geometry is excluded.',{nodeIds:{type:'array',items:string},direction:{type:'string',enum:['auto','LR','TB']},polish:bool,theme:{type:'string',enum:['auto','light','dark']},apply:bool,...reviewProps}),
def('auto_layout','Preview layered layout positions; apply=true submits reviewable coordinate proposals, never auto-approves.',{nodeIds:{type:'array',items:string},direction:{type:'string',enum:['auto','LR','TB']},polish:bool,theme:{type:'string',enum:['auto','light','dark']},apply:bool,...reviewProps}),
def('validate_diagram','Inspect current or supplied diagram for overlaps, duplicate IDs, invalid geometry, unsafe vector snapshots, and dangling connectors.',{nodes:arr,edges:arr}),
def('suggest_components','Suggest installed components by text/category, or explain contextual next steps for an existing nodeId. Suggestions are not automatically inserted.',{...searchProps,nodeId:string}),
def('search_templates','Find editable starter graphs by search/category; pass template ID to propose_diagram.',{query:string,category:string})
];
const json=x=>JSON.stringify(x);
export function handleComponentTool(doc,name,args,registry,engine){
  if(name==='suggest_components'&&args.nodeId!==undefined){if(typeof args.nodeId!=='string')throw Error('Invalid nodeId');return json({items:contextualSuggestions(doc,args.nodeId),kind:'contextual'});}
  if(name==='search_components'||name==='suggest_components')return json(registry.search({...args,limit:Math.min(50,Number(args.limit)||24),includeIcons:false}));
  if(name==='get_component'){const entry=registry.get(args.id);if(!entry)throw Error('Component not installed: '+args.id);return json({...componentSummary(entry),component:componentSnapshot(entry),style:entry.style});}
  if(name==='list_component_packs')return json(registry.packs());
  if(name==='resolve_components'){
    if(!Array.isArray(args.queries)||args.queries.length>50)throw Error('Expected up to 50 queries');
    return json(args.queries.map(item=>{const query=typeof item==='string'?item:item?.query,category=typeof item==='object'?item?.category:undefined;if(typeof query!=='string'||query.length>180)throw Error('Invalid component query');
      const r=registry.resolve(query,category);return {query,match:r?.match||'unknown',confidence:r?.confidence||0,component:r?.entry?componentSummary(r.entry):null,candidates:r?.candidates||[]};}));
  }
  if(name==='search_templates')return json(searchTemplates(args.query,args.category));
  if(name==='validate_diagram'){
    const nodes=args.nodes??doc.nodes,edges=args.edges??doc.edges,result=auditPresentation(nodes,edges);
    for(const n of nodes){if(n.component&&!validateComponent(n.component)&&result.issues.length<100)result.issues.push({type:'unsafe-or-missing-component',id:n.id});}
    result.ok=result.issues.length===0;return json(result);
  }
  const opts={agentId:args.agentId||'agt_arch',reason:args.reason||'AI diagram proposal',diffGroupId:args.diffGroupId||'diagram_'+Date.now().toString(36)};
  if(name==='propose_typed_diagram'){
    const graph=compileTypedDiagram(args,{registry,existing:doc});
    const added=graph.nodes.map(n=>engine.proposeAddNode(doc,n,opts).id),edges=graph.edges.map(e=>engine.proposeAddEdge(doc,e,opts).id);
    return json({ok:true,diagramType:graph.diagramType,added,edges,warnings:graph.warnings,quality:graph.quality,reviewRequired:true});
  }
  if(name==='propose_diagram'){
    const graph=compileDiagram(args,{registry,existing:doc});
    const added=graph.nodes.map(n=>engine.proposeAddNode(doc,n,opts).id);
    const edges=graph.edges.map(e=>engine.proposeAddEdge(doc,e,opts).id);
    return json({ok:true,added,edges,warnings:graph.warnings,quality:graph.quality,design:graph.design,layout:graph.layout,reviewRequired:true});
  }
  if(name==='auto_layout'||name==='refine_diagram'){
    if(args.nodeIds!==undefined&&(!Array.isArray(args.nodeIds)||args.nodeIds.length>1000))throw Error('Invalid nodeIds');
    const selected=new Set(args.nodeIds||doc.nodes.filter(n=>n.kind!=='frame'&&!n.locked&&!n.groupId&&!n.workflow&&!n.id.startsWith('typed:')).map(n=>n.id));
    const nodes=doc.nodes.filter(n=>selected.has(n.id));
    if(!nodes.length||nodes.length!==selected.size||nodes.some(n=>n.kind==='frame'||n.locked||n.groupId||n.workflow||n.id.startsWith('typed:')||n.diff?.state!=='committed'))throw Error('Layout requires committed, unlocked, ungrouped nodes (not frames)');
    const rest=doc.nodes.filter(n=>!selected.has(n.id));
    const origin={x:rest.length?Math.max(...rest.map(n=>n.x+n.w))+120:Math.min(...nodes.map(n=>n.x)),y:0};
    const polish=args.polish===true||name==='refine_diagram'&&args.polish!==false;
    const subsetEdges=doc.edges.filter(e=>selected.has(e.from)&&selected.has(e.to));
    const before=auditPresentation(nodes,subsetEdges);
    const polished=polish?nodes.map(n=>professionalNode(n,{theme:args.theme||'auto',polish:true})):nodes;
    const result=professionalLayout(polished,doc.edges,{direction:args.direction||'auto',origin});
    const positions=result.nodes.map(n=>({id:n.id,x:n.x,y:n.y,...(polish?{w:n.w,h:n.h,kind:n.kind,label:n.label,style:n.style}:{})}));
    const quality=auditPresentation(result.nodes,subsetEdges);
    if(args.apply===true)for(const {id,...updates} of positions)engine.proposeEditNode(doc,id,updates,opts);
    return json({positions,before,quality,layout:{direction:result.direction,candidates:result.candidates},applied:args.apply===true,reviewRequired:args.apply===true});
  }
  throw Error('Unknown component tool: '+name);
}
export function materializeUpdates(updates,registry){
  if(!updates||typeof updates!=='object'||Array.isArray(updates))throw Error('Invalid edit fields');
  if(!Object.hasOwn(updates,'component'))return updates;
  if(updates.component===null)return {...updates,component:null};
  if(typeof updates.component!=='string')throw Error('Component must be a catalog ID or name');
  const {component,category,...rest}=updates,r=registry.resolve(component,category);
  if(!r?.entry)throw Error('Unknown or ambiguous component: '+component);
  const n=nodeFromComponent(r.entry,rest);
  return {...rest,component:n.component,...(rest.style?{style:n.style}:{})};
}
