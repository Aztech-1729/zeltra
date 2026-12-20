import test from 'node:test';
import assert from 'node:assert/strict';
import {compileDiagram,materializeNode} from './diagram.js';
import {professionalNode,professionalLayout,auditPresentation} from './professional.js';
import {assistantIntro} from './professional-fixture.js';
import {presentationGeometry,presentationPalette,isPresentation,fitText,estimateWidth,exportToSVG,proposeAddNode,proposeEditNode,resolveItemDiff} from '../engine/index.js';
import {createDocument,validateDocument} from '../schema/index.js';

test('reference composition preserves all copy, has native cards and no text overflow or overlap',()=>{
  const graph=compileDiagram(assistantIntro);
  assert.equal(graph.nodes.length,8);
  assert.equal(graph.edges.length,6);
  assert.equal(graph.layout.direction,'LR');
  assert.ok(graph.layout.candidates.length>=2);
  assert.ok(graph.nodes.every(isPresentation));
  const n=Object.fromEntries(graph.nodes.map(n=>[n.id,n]));
  for(const id of ['human','platform','assistant','tools','result'])assert.ok(n[id].component,id);
  assert.ok(n.result.y>n.assistant.y+n.assistant.h);
  for(const item of graph.nodes){
    const g=presentationGeometry(item);
    assert.equal(g.overflow,false,item.label);
    assert.ok(g.runs.every(r=>r.x>=item.x&&r.y>=item.y&&r.x+r.width<=item.x+item.w+.1&&r.y<=item.y+item.h));
    assert.ok(g.runs.every(r=>estimateWidth(r.text,r.size,r.weight)<=r.width+.1));
  }
  assert.ok(!graph.quality.issues.some(i=>['overlap','text-overflow','small-text'].includes(i.type)),JSON.stringify(graph.quality));
  const doc=createDocument({nodes:graph.nodes,edges:graph.edges});
  const svg=exportToSVG(doc,{isDark:false,showDiff:false});
  assert.ok(svg.includes('ME, HERE TO HELP'));assert.ok(svg.includes('data-zeltra-presentation="card"'));
  assert.ok(svg.includes('A note on models'.toUpperCase()));assert.ok(svg.includes('viewBox='));
  assert.ok(svg.includes('Review · refine · continue'));
  assert.ok(!svg.includes('…'));
  assert.ok(validateDocument(JSON.parse(JSON.stringify(doc))).ok);
});
test('long identifiers wrap instead of overflowing and small manual nodes report truncation',()=>{
  const f=fitText('VeryLongUnbrokenIdentifier'.repeat(8),{width:130,height:1800,size:16});
  assert.ok(f.lines.length>1);assert.ok(f.lines.every(s=>estimateWidth(s,f.size)<=130+.1));
  const tiny=fitText('A very long label that cannot fit',{width:25,height:22,size:18,minSize:12});assert.equal(tiny.overflow,true);
  const node=professionalNode({id:'a',title:'Data processing pipeline',body:'Validate and normalize every input before sending the result to the next stage. '.repeat(5),role:'service',w:100,h:40});
  assert.ok(node.w>=260&&node.h>100);
  assert.equal(presentationGeometry({...node,x:0,y:0}).overflow,false);
});
test('legacy sketch opt-out, styling rollback, and deterministic multi-candidate layout',()=>{
  const n=materializeNode({id:'n',label:'Unrecognized label',kind:'rectangle',w:120,h:50});
  assert.equal(n.style.presentation,'card');assert.equal(n.style.fontStyle,'sans');
  const old=materializeNode({id:'old',label:'Sketch',kind:'rectangle',w:120,h:50,style:{fontStyle:'hand'}},undefined,{design:'sketch'});
  assert.equal(old.style.fontStyle,'hand');assert.equal(old.w,120);
  const d=createDocument({nodes:[{id:'old',label:'Original'}]});
  proposeEditNode(d,'old',{style:n.style,w:n.w,h:n.h});
  const saved=validateDocument(JSON.parse(JSON.stringify(d)));assert.ok(saved.ok);
  resolveItemDiff(saved.document,'old','reject');assert.equal(saved.document.nodes[0].style.presentation,undefined);
  const a=compileDiagram(assistantIntro),b=compileDiagram(assistantIntro);
  assert.deepEqual(a.nodes.filter(n=>!['heading','badge'].includes(n.style.presentation)).map(({id,x,y,w,h})=>({id,x,y,w,h})),b.nodes.filter(n=>!['heading','badge'].includes(n.style.presentation)).map(({id,x,y,w,h})=>({id,x,y,w,h})));
});
test('clean export hides review markings and pending deletes without changing stored board',()=>{
  const d=createDocument();proposeAddNode(d,{...materializeNode({id:'a',label:'Safe <content>'}),x:0,y:0});
  const copy=structuredClone(d),svg=exportToSVG(d,{isDark:false,showDiff:false});
  assert.ok(svg.includes('Safe &lt;content&gt;'));assert.ok(!svg.includes('#10b981'));assert.deepEqual(d,copy);
});

test('backgroundless headings adapt to dark canvas even when style.theme is light',()=>{
  const h={kind:'text',label:'Title',style:{presentation:'heading',theme:'light'}};
  const darkPal=presentationPalette(h,true);
  const lightPal=presentationPalette(h,false);
  assert.equal(darkPal.dark,true);
  assert.equal(lightPal.dark,false);
  assert.notEqual(darkPal.ink,lightPal.ink);
});
