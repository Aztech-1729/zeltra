import test from 'node:test';
import assert from 'node:assert/strict';
import {createDocument,createNode,createEdge} from '../schema/index.js';
import {importMermaid,exportMermaid,importExcalidraw,exportExcalidraw} from './interop.js';
const fixture=()=>createDocument({nodes:[createNode({id:'a',kind:'ellipse',label:'Client "A"'}),createNode({id:'b',kind:'diamond',x:250,label:'Decision'})],edges:[createEdge({id:'link',from:'a',to:'b',label:'yes|no'})]});
test('Mermaid supported flowchart round trip preserves graph and escaped text',()=>{
  const doc=importMermaid(exportMermaid(fixture()));
  assert.deepEqual(doc.nodes.map(n=>[n.kind,n.label]),[['ellipse','Client "A"'],['diamond','Decision']]);
  assert.equal(doc.edges[0].label,'yes|no');assert.equal(doc.edges[0].from,doc.nodes[0].id);
  assert.throws(()=>importMermaid('sequenceDiagram\nA->>B: hi'),/flowchart/);
});
test('Excalidraw v2 round trip preserves supported shape labels and bound arrows',()=>{
  const scene=exportExcalidraw(fixture()),r=importExcalidraw(scene);
  assert.deepEqual(r.warnings,[]);assert.equal(r.document.nodes[0].label,'Client "A"');assert.equal(r.document.nodes[1].kind,'diamond');assert.equal(r.document.edges[0].label,'yes|no');
  scene.elements.push({id:'unsupported',type:'image'});assert.equal(importExcalidraw(scene).warnings.length,1);
});
