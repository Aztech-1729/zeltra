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
});
