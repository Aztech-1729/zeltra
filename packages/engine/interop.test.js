import test from 'node:test';
import assert from 'node:assert/strict';
import {createDocument,createNode,createEdge} from '../schema/index.js';
import {importMermaid,exportMermaid,importExcalidraw,exportExcalidraw} from './interop.js';
import {exportToSVG,extractSceneFromSVG} from './exporter.js';
const fixture=()=>createDocument({nodes:[createNode({id:'a',kind:'ellipse',label:'Client "A"'}),createNode({id:'b',kind:'diamond',x:250,label:'Decision'})],edges:[createEdge({id:'link',from:'a',to:'b',label:'yes|no'})]});
test('Mermaid supported flowchart round trip preserves graph and escaped text',()=>{
  const doc=importMermaid(exportMermaid(fixture()));
  assert.deepEqual(doc.nodes.map(n=>[n.kind,n.label]),[['ellipse','Client "A"'],['diamond','Decision']]);
  assert.equal(doc.edges[0].label,'yes|no');assert.equal(doc.edges[0].from,doc.nodes[0].id);
  assert.throws(()=>importMermaid('pie\n"A" : 1'),/flowchart|sequenceDiagram/);
});
test('Mermaid sequenceDiagram imports, exports, and round-trips participants and arrows',()=>{
  const src=[
    'sequenceDiagram',
    '  participant C as Web Client',
    '  participant A as API Gateway',
    '  participant D as PostgreSQL',
    '  C->>+A: POST /sessions',
    '  A->>D: Query user row',
    '  D-->>A: Return row',
    '  A-)C: Publish async event',
    '  A-->C: Optional notice',
  ].join('\n');
  const imported=importMermaid(src);
  const participants=imported.nodes.filter(n=>n.id.includes(':participant:'));
  const messages=imported.edges.filter(e=>/:message:\d+$/.test(e.id));
  assert.deepEqual(participants.map(n=>n.label),['Web Client','API Gateway','PostgreSQL']);
  assert.equal(messages.length,5);
  assert.equal(messages[2].style.strokeStyle,'dashed');
  assert.equal(messages[4].arrowEnd,false);
  const exported=exportMermaid(imported);
  assert.match(exported,/^sequenceDiagram\n/);
  assert.ok(exported.includes('participant C as Web Client'));
  assert.ok(exported.includes('C->>A: POST /sessions'));
  assert.ok(exported.includes('D-->>A: Return row'));
  assert.ok(exported.includes('A-->C: Optional notice'));
  const round=importMermaid(exported);
  assert.equal(round.nodes.filter(n=>n.id.includes(':participant:')).length,3);
  assert.equal(round.edges.filter(e=>/:message:\d+$/.test(e.id)).length,5);
});
test('Excalidraw v2 round trip preserves supported shape labels and bound arrows',()=>{
  const scene=exportExcalidraw(fixture()),r=importExcalidraw(scene);
  assert.deepEqual(r.warnings,[]);assert.equal(r.document.nodes[0].label,'Client "A"');assert.equal(r.document.nodes[1].kind,'diamond');assert.equal(r.document.edges[0].label,'yes|no');
  scene.elements.push({id:'unsupported',type:'image'});assert.equal(importExcalidraw(scene).warnings.length,1);
});
test('Excalidraw v2 preserves cylinder, sticky, frame, text, and opacity',()=>{
  const doc=createDocument({
    nodes:[
      createNode({id:'fr',kind:'frame',x:0,y:0,w:500,h:300,label:'Core Zone',style:{opacity:80}}),
      createNode({id:'db',kind:'cylinder',x:40,y:60,w:180,h:100,label:'PostgreSQL',style:{fill:'#e8f6ee',stroke:'#17835c',opacity:90}}),
      createNode({id:'st',kind:'sticky',x:260,y:60,w:160,h:120,label:'Review note',style:{fill:'transparent',opacity:75}}),
      createNode({id:'tx',kind:'text',x:40,y:210,w:200,h:40,label:'Caption',style:{opacity:65,fontStyle:'sans'}}),
    ],
    edges:[],
  });
  const round=importExcalidraw(exportExcalidraw(doc));
  assert.deepEqual(round.warnings,[]);
  assert.deepEqual(round.document.nodes.map(n=>[n.kind,n.label,n.style.opacity]),[
    ['frame','Core Zone',80],
    ['cylinder','PostgreSQL',90],
    ['sticky','Review note',75],
    ['text','Caption',65],
  ]);
  assert.equal(round.document.nodes[2].style.fill,'#fef08a');
  assert.equal(round.document.nodes[3].style.fontStyle,'sans');
});
test('SVG embedded scene round-trips losslessly and safely escapes injection attempts',()=>{
  const hostile='Hello </desc><script>alert(1)</script> --> & "quote"';
  const doc=createDocument({
    boardId:'svg_rt_1',
    title:'Roundtrip Board',
    nodes:[
      createNode({id:'n1',kind:'rectangle',x:10,y:20,w:200,h:80,label:hostile}),
      createNode({id:'n2',kind:'cylinder',x:280,y:20,w:180,h:100,label:'Primary DB',style:{fill:'#e8f6ee',stroke:'#17835c'}}),
    ],
    edges:[createEdge({id:'e1',from:'n1',to:'n2',label:'SQL'})],
  });
  const svg=exportToSVG(doc,{isDark:true,embedScene:true});
  assert.ok(svg.includes('<desc id="zeltra-scene">'));
  assert.ok(!svg.includes('</desc><script>'));
  assert.ok(!svg.includes('alert(1)</script>'));
  assert.ok(!svg.includes('-->'));
  const restored=extractSceneFromSVG(svg);
  assert.equal(restored.boardId,'svg_rt_1');
  assert.equal(restored.title,'Roundtrip Board');
  assert.equal(restored.nodes[0].label,hostile);
  assert.equal(restored.nodes[1].kind,'cylinder');
  assert.equal(restored.edges[0].label,'SQL');
  const plainSvg=exportToSVG(doc,{isDark:true,embedScene:false});
  assert.ok(!plainSvg.includes('id="zeltra-scene"'));
  assert.throws(()=>extractSceneFromSVG(plainSvg),/No embedded Zeltra scene/);
  assert.throws(()=>extractSceneFromSVG('<svg><desc id="zeltra-scene">{bad json}</desc></svg>'),/Malformed/);
  assert.throws(()=>extractSceneFromSVG('<svg><desc id="zeltra-scene">{"nodes":"nope"}</desc></svg>'),/Invalid embedded/);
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
