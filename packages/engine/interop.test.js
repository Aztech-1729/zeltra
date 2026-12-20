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
test('Mermaid handles arrows inside quoted labels and Excalidraw preserves edge metadata and negative dimensions',()=>{
  const mDoc=importMermaid('flowchart TD\n  a["step A --> B"] --> |ok| b["done"]\n');
  assert.equal(mDoc.nodes[0].label,'step A --> B');
  assert.equal(mDoc.edges[0].label,'ok');
  const crlfDoc=createDocument({nodes:[createNode({id:'a',label:'Line 1\r\nLine 2'})],edges:[]});
  assert.equal(importMermaid(exportMermaid(crlfDoc)).nodes[0].label,'Line 1\nLine 2');
  const rich=createDocument({
    nodes:[createNode({id:'a',x:0,y:0,w:100,h:60}),createNode({id:'b',x:260,y:0,w:100,h:60})],
    edges:[createEdge({id:'e1',from:'a',to:'b',label:'async',routing:'elbow',arrowStart:true,arrowEnd:false,style:{strokeStyle:'dashed'}})],
  });
  const round=importExcalidraw(exportExcalidraw(rich)).document;
  assert.equal(round.edges[0].routing,'elbow');
  assert.equal(round.edges[0].arrowStart,true);
  assert.equal(round.edges[0].arrowEnd,false);
  assert.equal(round.edges[0].style.strokeStyle,'dashed');
  const neg=importExcalidraw({type:'excalidraw',version:2,elements:[
    {id:'r1',type:'rectangle',x:100,y:80,width:-60,height:-40},
    {id:'f1',type:'freedraw',x:0,y:0,width:10,height:10,points:[[0,0],null,[NaN,2],[5,5]]},
  ]});
  assert.deepEqual([neg.document.nodes[0].x,neg.document.nodes[0].y,neg.document.nodes[0].w,neg.document.nodes[0].h],[40,40,60,40]);
  assert.deepEqual(neg.document.nodes[1].points,[{x:0,y:0},{x:5,y:5}]);
});
