import test from 'node:test';
import assert from 'node:assert/strict';
import {compileTypedDiagram} from './typed-diagrams.js';
import {createDocument,validateDocument} from '../schema/index.js';
import {exportToSVG} from '../engine/exporter.js';
const specs=[
 {diagramType:'sequence',diagramId:'seq',title:'Request lifecycle',participants:[{id:'client',title:'Client'},{id:'api',title:'API'},{id:'db',title:'Database'}],messages:[{from:'client',to:'api',label:'GET /items'},{from:'api',to:'db',label:'Query items'},{from:'db',to:'api',label:'Rows',kind:'return'}]},
 {diagramType:'erd',diagramId:'erd',title:'Commerce data',entities:[{id:'u',title:'User',fields:[{name:'id',type:'uuid',pk:true}]},{id:'o',title:'Order',fields:[{name:'user_id',type:'uuid',fk:true}]}],relationships:[{from:'u',to:'o',fromCardinality:'1',toCardinality:'0..*'}]},
 {diagramType:'uml',diagramId:'class',title:'Domain objects',classes:[{id:'a',title:'Repository',fields:['- db: DB'],methods:['+ find(id): User']},{id:'b',title:'Service',methods:['+ getUser(): User']}],relationships:[{from:'b',to:'a',kind:'dependency'}]},
 {diagramType:'bpmn',diagramId:'process',title:'Release workflow',lanes:[{id:'dev',title:'Developer'},{id:'qa',title:'QA'}],steps:[{id:'s',title:'Start',kind:'start',lane:'dev'},{id:'t',title:'Build',kind:'task',lane:'dev'},{id:'g',title:'Pass?',kind:'gateway',lane:'qa'},{id:'e',title:'End',kind:'end',lane:'qa'}],flows:[{from:'s',to:'t'},{from:'t',to:'g'},{from:'g',to:'e',label:'Yes'}]},
 {diagramType:'c4',diagramId:'c4',title:'System context',elements:[{id:'u',title:'Customer',kind:'person'},{id:'s',title:'Store',kind:'system',technology:'Web app'}],relationships:[{from:'u',to:'s',label:'Uses'}]}
];
test('five typed diagram families create editable valid nodes and edges',()=>{
 for(const spec of specs){const g=compileTypedDiagram(spec,{existing:createDocument()});assert.equal(g.diagramType,spec.diagramType);assert.ok(g.nodes.length>1);assert.ok(g.edges.length>0);
   const d=createDocument({nodes:g.nodes,edges:g.edges});assert.ok(validateDocument(d).ok,spec.diagramType);
   assert.ok(!g.quality.issues.some(i=>['overlap','text-overflow','invalid-geometry','dangling-edge'].includes(i.type)),JSON.stringify({type:spec.diagramType,quality:g.quality}));
   assert.match(exportToSVG(d,{isDark:false}),/<svg/);
 }
});
test('sequence preserves ordered messages and ERD preserves key/cardinality labels',()=>{
 const g=compileTypedDiagram(specs[0]);assert.equal(g.edges.filter(e=>e.id.includes(':message:')&&!e.id.includes(':life:')).length,3);assert.ok(g.edges.some(e=>e.label==='3. Rows'&&e.style.strokeStyle==='dashed'));
 const e=compileTypedDiagram(specs[1]);assert.ok(e.nodes.some(n=>n.label.includes('PK  id : uuid')));assert.ok(e.edges.some(e=>e.label.includes('1 — 0..*')));
 const bad=structuredClone(specs[0]);bad.messages[0].to='missing';assert.throws(()=>compileTypedDiagram(bad),/known participants/);
});
export {specs};
