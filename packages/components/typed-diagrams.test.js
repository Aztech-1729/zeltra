import test from 'node:test';
import assert from 'node:assert/strict';
import {compileTypedDiagram} from './typed-diagrams.js';
import {createDocument,validateDocument} from '../schema/index.js';
import {exportToSVG} from '../engine/exporter.js';
import {specs} from './typed-fixtures.js';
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
 assert.throws(()=>compileTypedDiagram(null),/Unsupported diagramType/);
});
test('sequence strips existing leading step numbers and prevents double numbering',()=>{
 const seq=structuredClone(specs[0]);
 seq.messages=[
  {from:'client',to:'api',label:'1. POST /sessions'},
  {from:'api',to:'db',label:'2) Query user row'},
  {from:'db',to:'api',label:'1. 1. Return row',kind:'return'},
  {from:'api',to:'client',label:'2.5 Gbps stream'},
 ];
 const g=compileTypedDiagram(seq);
 const msgEdges=g.edges.filter(e=>e.id.includes(':message:')&&!e.id.includes(':life:'));
 assert.deepEqual(msgEdges.map(e=>e.label),[
  '1. POST /sessions',
  '2. Query user row',
  '3. Return row',
  '4. 2.5 Gbps stream',
 ]);
});
test('BPMN swimlanes and typed diagrams adapt cleanly to dark, auto, and light themes',()=>{
 const bpmn=specs.find(s=>s.diagramType==='bpmn');
 const dark=compileTypedDiagram({...bpmn,theme:'dark'});
 const darkLanes=dark.nodes.filter(n=>n.kind==='frame');
 assert.ok(darkLanes.length>0);
 assert.ok(darkLanes.every(n=>n.style.fill!=='#eef2ff'));
 const auto=compileTypedDiagram({...bpmn,theme:'auto'});
 const autoLanes=auto.nodes.filter(n=>n.kind==='frame');
 assert.ok(autoLanes.every(n=>n.style.fill==='transparent'));
 const light=compileTypedDiagram({...bpmn,theme:'light'});
 assert.ok(light.nodes.filter(n=>n.kind==='frame').every(n=>n.style.fill==='#eef2ff'));
 const darkSvg=exportToSVG(createDocument({nodes:auto.nodes,edges:auto.edges}),{isDark:true});
 assert.ok(!darkSvg.includes('fill="#eef2ff"'));
 assert.ok(!darkSvg.includes('fill="#f1f5f9"'));
 assert.ok(!darkSvg.includes('fill="#edf2ff"'));
});
