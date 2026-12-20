// Structured engineering diagram compilers. Native editable graph elements,
// no remote rendering, no claims of full UML/BPMN interchange conformance.
import {createNode,createEdge,validateDocument} from '../schema/index.js';
import {compileDiagram,materializeNode} from './diagram.js';
import {professionalNode,professionalEdge,auditPresentation,diagramBounds} from './professional.js';
import {estimateWidth} from '../engine/typography.js';
const TYPES=['sequence','erd','uml','bpmn','c4'];
const key=(v,n='ID')=>{if(typeof v!=='string'||!/^[A-Za-z0-9_-]{1,48}$/.test(v))throw Error('Invalid '+n);return v;};
const copy=(v,max=180,required=false)=>{if(v===undefined&&!required)return '';if(typeof v!=='string'||v.length>max||required&&!v.trim())throw Error('Invalid diagram text');return v.trim();};
const arr=(v,max,name,min=0)=>{if(!Array.isArray(v)||v.length<min||v.length>max)throw Error(name+' requires '+min+'–'+max+' items');return v;};
function unique(values,name){const s=new Set();for(const v of values){const id=key(v?.id,name);if(s.has(id))throw Error('Duplicate '+name+': '+id);s.add(id);}return s;}
const stripStepPrefix=label=>{const s=String(label??'').trim();const m=s.match(/^(?:\d{1,3}\s*[.)]\s+)+(.+)$/);return m&&m[1].trim()?m[1].trim():s;};
export function compileTypedDiagram(spec,{registry,existing={nodes:[],edges:[]}}={}){
  if(!spec||typeof spec!=='object'||!TYPES.includes(spec.diagramType))throw Error('Unsupported diagramType');
  const type=spec.diagramType,prefix='typed:'+key(spec.diagramId,'diagramId')+':',theme=spec.theme||'auto';
  if(!['auto','light','dark'].includes(theme))throw Error('Invalid theme');
  const existingRight=(existing.nodes||[]).filter(n=>Number.isFinite(n?.x)&&Number.isFinite(n?.w)).reduce((v,n)=>Math.max(v,n.x+n.w),-160);
  const title=copy(spec.title,180,true),subtitle=copy(spec.subtitle,500),origin={x:existingRight+160,y:0};
  const nodes=[],edges=[],warnings=[];
  const node=(data,x,y)=>{const n=createNode({...data,id:prefix+data.id,x,y});nodes.push(n);return n;};
  const card=(data,x,y)=>node(materializeNode(data,registry,{theme}),x,y);
  const edge=(id,from,to,props={})=>{const n=createEdge(professionalEdge({id:prefix+id,from:prefix+from,to:prefix+to,...props}));edges.push(n);return n;};
  const heading=(width)=>node(professionalNode({id:'heading',role:'heading',title,body:subtitle,eyebrow:type==='erd'?'ENTITY RELATIONSHIP':type.toUpperCase(),w:width},{theme}),origin.x,origin.y);
  if(type==='sequence'){
    const participants=arr(spec.participants,12,'Participants',2),ids=unique(participants,'participant'),messages=arr(spec.messages,80,'Messages',1),idx=new Map(participants.map((p,i)=>[p.id,i]));
    let stride=320;
    const messageLabels=messages.map((m,i)=>{
      if(!ids.has(m?.from)||!ids.has(m?.to)||m.from===m.to)throw Error('Sequence messages require distinct known participants');
      const numbered=String(i+1)+'. '+stripStepPrefix(copy(m.label,100,true));
      stride=Math.max(stride,Math.ceil((estimateWidth(numbered,14,600)+64)/Math.abs(idx.get(m.from)-idx.get(m.to))));
      if(m.kind!==undefined&&!['call','return','async'].includes(m.kind))throw Error('Invalid sequence message kind');
      return numbered;
    });
    const head=heading(Math.max(480,stride*(participants.length-1)+260)),top=head.y+head.h+52,centers=new Map(),last=new Map();
    let bottom=top;
    for(const [i,p] of participants.entries()){
      const n=card({id:'participant:'+p.id,title:copy(p.title,100,true),body:copy(p.description,240),role:'service',component:p.component,w:260},origin.x+i*stride,top);
      centers.set(p.id,n.x+n.w/2);last.set(p.id,'participant:'+p.id);bottom=Math.max(bottom,n.y+n.h);
    }
    const anchor=(id,p,y)=>node({id,kind:'text',w:2,h:2,label:'',style:{fill:'transparent',stroke:'transparent',fontStyle:'sans',roughness:0}},centers.get(p)-1,y);
    const lifeStroke=theme==='dark'?'#94a3b8':'#64748b',msgStroke=theme==='dark'?'#60a5fa':'#5275b8';
    const life=(p,id)=>{const prev=last.get(p);edge('life:'+p+':'+id,prev,id,{routing:'straight',fromPort:'south',toPort:'north',arrowEnd:false,style:{stroke:lifeStroke,strokeStyle:'dashed',strokeWidth:1.2}});last.set(p,id);};
    for(const [i,m] of messages.entries()){
      const y=bottom+48+i*70,a='message:'+i+':from',b='message:'+i+':to',forward=idx.get(m.from)<idx.get(m.to);
      anchor(a,m.from,y);anchor(b,m.to,y);life(m.from,a);life(m.to,b);
      edge('message:'+i,a,b,{label:messageLabels[i],routing:'straight',fromPort:forward?'east':'west',toPort:forward?'west':'east',style:{stroke:msgStroke,strokeStyle:m.kind==='return'?'dashed':'solid',strokeWidth:1.8}});
    }
    for(const p of participants){const id='end:'+p.id;anchor(id,p.id,bottom+90+messages.length*70);life(p.id,id);}
    warnings.push('Editable sequence subset: ordered calls, asynchronous/return labels and lifelines; self-messages and combined fragments are not supported.');
  }else if(type==='bpmn'){
    const lanes=arr(spec.lanes,12,'Lanes',1),laneIds=unique(lanes,'lane'),steps=arr(spec.steps,80,'Steps',2),ids=unique(steps,'step'),flows=arr(spec.flows,240,'Flows',1);
    if(!steps.some(s=>s.kind==='start')||!steps.some(s=>s.kind==='end'))throw Error('Process requires a start and end event');
    const head=heading(Math.max(640,steps.length*300)),top=head.y+head.h+50;
    const lanesMap=new Map(),byLane=new Map(lanes.map(l=>[l.id,[]]));
    for(const s of steps){if(!laneIds.has(s.lane)||!['start','task','gateway','end'].includes(s.kind))throw Error('Invalid process step or lane');byLane.get(s.lane).push(s);}
    // Steps are ordered left-to-right by explicit sequence. Lane frames stay
    // behind editable flow nodes; cross-lane relationships use native edges.
    const stride=330,laneHeight=270;
    const laneStyle=theme==='dark'?{fill:'#111b2e',stroke:'#475569'}:theme==='light'?{fill:'#eef2ff',stroke:'#9aa9c0'}:{fill:'transparent',stroke:'#64748b'};
    for(const [i,l] of lanes.entries()){
      const y=top+i*(laneHeight+16);lanesMap.set(l.id,y);
      node({id:'lane:'+l.id,kind:'frame',w:Math.max(650,steps.length*stride+48),h:laneHeight,label:copy(l.title,90,true),style:{fontStyle:'sans',fontSize:17,...laneStyle,roughness:0,strokeStyle:'solid'}},origin.x,y);
    }
    for(const [i,s] of steps.entries()){
      const x=origin.x+36+i*stride,y=lanesMap.get(s.lane)+68;
      const kind=s.kind==='gateway'?'diamond':['start','end'].includes(s.kind)?'ellipse':'rectangle';
      const n=card({id:'step:'+s.id,kind,title:copy(s.title,100,true),body:copy(s.description,120),role:s.kind==='task'?'service':undefined,component:s.kind==='task'?s.component:undefined,w:kind==='rectangle'?260:245,h:kind==='diamond'?150:105},x,y);
      if(n.h>laneHeight-85)throw Error('Process step copy is too long for the swimlane: '+s.id);
    }
    for(const [i,f] of flows.entries()){if(!ids.has(f?.from)||!ids.has(f?.to)||f.from===f.to)throw Error('Invalid process flow');edge('flow:'+i,'step:'+f.from,'step:'+f.to,{label:copy(f.label,80),routing:'elbow'});}
    warnings.push('BPMN-inspired editable process/swimlane subset; not executable BPMN 2.0 XML.');
  }else{
    const source=type==='erd'?spec.entities:type==='uml'?spec.classes:spec.elements,items=arr(source,100,'Diagram elements',1),ids=unique(items,'element');
    const relations=arr(spec.relationships??[],400,'Relationships');
    const specs=items.map(v=>{
      let body=copy(v.description,350),eyebrow=type==='erd'?'Entity':type==='uml'?'Class':'C4 · '+copy(v.kind,30,true),role='service';
      if(type==='erd'){
        const fields=arr(v.fields??[],40,'Fields');
        const lines=fields.map(f=>{const name=copy(f.name,65,true),t=copy(f.type,60,true);return (f.pk===true?'PK  ':f.fk===true?'FK  ':'')+name+' : '+t+(f.nullable===false?' · required':'');});
        body=[body,...lines].filter(Boolean).join('\n');role='database';
      }else if(type==='uml'){
        const fields=arr(v.fields??[],30,'Fields'),methods=arr(v.methods??[],30,'Methods');
        body=[body,...fields.map(x=>copy(x,100,true)),...(methods.length?['Methods',...methods.map(x=>copy(x,120,true))]:[])].filter(Boolean).join('\n');
      }else{
        if(!['person','system','container','component','database','external'].includes(v.kind))throw Error('Invalid C4 element kind');
        role=v.kind==='person'?'human':v.kind==='database'?'database':'service';body=[copy(v.technology,80),body].filter(Boolean).join('\n');
      }
      if(body.length>1600)throw Error('Split long fields/methods into more diagram elements');
      return {id:v.id,title:copy(v.title,140,true),body,eyebrow,role,component:v.component,w:type==='c4'?300:350};
    });
    const links=relations.map((e,i)=>{
      if(!ids.has(e?.from)||!ids.has(e?.to)||e.from===e.to)throw Error('Invalid relationship endpoints');
      const left=copy(e.fromCardinality,15),right=copy(e.toCardinality,15),label=copy(e.label,80);
      const kind=copy(e.kind,35);
      return {id:'rel:'+i,from:e.from,to:e.to,label:[left||right?left+' — '+right:'',kind,label].filter(Boolean).join(' · '),optional:e.optional===true||kind==='dependency',arrowEnd:type==='erd'?false:e.directed!==false};
    });
    const graph=compileDiagram({title,subtitle,kicker:type.toUpperCase(),nodes:specs,edges:links,theme,direction:spec.direction||'auto'},{registry,existing,prefix});
    return {...graph,diagramType:type,warnings:[...graph.warnings,type==='erd'?'Cardinality is rendered as editable connector text.':type==='uml'?'Class relations are labeled editable connectors, not a complete UML metamodel.':'C4 level/type and technology are explicit labels; this is a visual subset.']};
  }
  const checked=validateDocument({nodes:[...existing.nodes,...nodes],edges:[...existing.edges,...edges]});
  if(!checked.ok)throw Error(checked.errors.slice(0,3).join('; '));
  return {nodes,edges,diagramType:type,warnings,quality:auditPresentation(nodes,edges)};
}
export const DIAGRAM_TYPES=Object.freeze(TYPES);
