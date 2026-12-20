import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {CORE_COMPONENTS} from './core.js';
import {CORE,exactComponent,resolveEntry,nodeFromComponent,searchEntries} from './catalog.js';
import {componentSnapshot,componentSVG,parseVector,validateComponent} from '../schema/vector.js';
import {createDocument,createNode,validateDocument} from '../schema/index.js';
import {compileDiagram,materializeNode} from './diagram.js';
import {layoutGraph,inspectDiagram} from './layout.js';
import {TEMPLATES} from './templates.js';
import {createRegistry} from './registry.js';
import {importIconify,svgIcon} from './installer.js';
import {exportToSVG,proposeEditNode,resolveItemDiff,mergeBoards} from '../engine/index.js';

test('every bundled component is safe and key brands use actual upstream geometry',()=>{
  assert.equal(CORE.length,CORE_COMPONENTS.length);
  assert.ok(CORE.length>=190);
  for(const id of ['mongodb','postgresql','redis','apache-kafka','docker','kubernetes','github','nginx','fastapi','claude','claude-code','codex','google-gemini']){
    const entry=CORE.find(c=>c.id==='core:'+id);assert.ok(entry,id);assert.ok(validateComponent(entry));assert.match(componentSVG(entry),/<(?:path|g|circle|rect)/);
    assert.ok(entry.sourceId);
  }
  assert.equal(exactComponent(CORE,'Mongo DB').entry.id,'core:mongodb');
  assert.equal(exactComponent(CORE,'postgres').entry.id,'core:postgresql');
  assert.equal(exactComponent(CORE,'Claude Code').entry.id,'core:claude-code');
  assert.equal(resolveEntry(CORE,'unrecognized-vendor'),null);
  assert.equal(resolveEntry(CORE,'unrecognized-vendor','Databases').entry.id,'core:database');
  assert.equal(searchEntries(CORE,{query:'mongo',limit:1}).items[0].id,'core:mongodb');
});
test('vector grammar rejects script, event handlers, external refs and resource URLs',()=>{
  for(const body of ['<script>alert(1)</script>','<path d="M0 0L1 1" onclick="alert(1)"/>','<use href="https://evil.invalid/a.svg#x"/>','<path d="M0 0L1 1" fill="url(https://evil.invalid)"/>','<g><path d="M0 0"/></svg>','<foreignObject><div/></foreignObject>','<path d="M0 0" transform="translate(0) url(x)"/>']){
    assert.throws(()=>parseVector(body),undefined,body);
  }
  const c=structuredClone(CORE[0]);c.icon.body='<script/>';assert.equal(validateComponent(c),false);assert.equal(componentSVG(c),'');
  const raw={nodes:[{id:'a',x:0,y:0,component:c}],edges:[]};assert.equal(validateDocument(raw).ok,false);
  assert.throws(()=>svgIcon('<svg viewBox="0 0 24 24"><image href="https://evil.invalid"/></svg>'));
});
test('component snapshots survive JSON, history, vector export and rollback',()=>{
  const c=exactComponent(CORE,'MongoDB').entry;
  const doc=createDocument({boardId:'portable',nodes:[createNode(nodeFromComponent(c,{id:'db',label:'Primary database'})),{id:'plain',x:250,y:0}]});
  const restored=validateDocument(JSON.parse(JSON.stringify(doc)));assert.ok(restored.ok);
  assert.equal(restored.document.nodes[0].component.sourceId,c.sourceId);
  const svg=exportToSVG(restored.document);assert.ok(svg.includes('MongoDB'));assert.ok(svg.includes('Primary database'));assert.ok(svg.includes('viewBox='));
  proposeEditNode(doc,'plain',{component:componentSnapshot(c)});const persisted=validateDocument(JSON.parse(JSON.stringify(doc)));assert.ok(persisted.ok);
  resolveItemDiff(persisted.document,'plain','reject');assert.equal(persisted.document.nodes[1].component,null);
  assert.ok(validateDocument(persisted.document).ok);
});
test('concurrent component changes conflict rather than mixing brand artwork',()=>{
  const base=createDocument({boardId:'atomic',nodes:[nodeFromComponent(exactComponent(CORE,'MongoDB').entry,{id:'a'})]});
  const local=structuredClone(base),remote=structuredClone(base);
  local.nodes[0].component=componentSnapshot(exactComponent(CORE,'Redis').entry);
  remote.nodes[0].component=componentSnapshot(exactComponent(CORE,'PostgreSQL').entry);
  assert.equal(mergeBoards(base,local,remote).ok,false);
});
test('templates and auto-layout produce connected, nonoverlapping editable diagrams',()=>{
  const occupied=createDocument({nodes:[{id:'existing',x:0,y:0,w:200,h:80}]});
  for(const t of TEMPLATES){
    const graph=compileDiagram({template:t.id},{existing:occupied,prefix:t.id+'_'});
    assert.equal(graph.nodes.length,t.nodes.length,t.id);assert.equal(graph.edges.length,t.edges.length,t.id);
    assert.ok(graph.nodes.every(n=>n.component),t.id);
    assert.equal(inspectDiagram([...occupied.nodes,...graph.nodes],[...occupied.edges,...graph.edges]).ok,true,t.id);
  }
  const nodes=Array.from({length:40},(_,i)=>({id:'n'+i,w:150+i,h:60+i})),edges=nodes.map((n,i)=>({from:n.id,to:nodes[(i+1)%nodes.length].id}));
  const one=layoutGraph(nodes,edges),two=layoutGraph(nodes,edges);assert.deepEqual(one,two);
  const positions=new Map(one.map(p=>[p.id,p]));assert.equal(inspectDiagram(nodes.map(n=>({...n,...positions.get(n.id)})),edges).ok,true);
  const graph=compileDiagram({nodes:[{id:'api',component:'FastAPI'},{id:'db',component:'MongoDB'}],edges:[{from:'api',to:'db',fromPort:'east'}]},{existing:occupied});
  assert.equal(graph.edges[0].fromPort,'east');assert.equal(graph.edges[0].toPort,'west');
  assert.equal(materializeNode({label:'Postgres Primary'}).component.id,'core:postgresql');
  assert.throws(()=>compileDiagram({nodes:[{id:'bad',component:'not-a-real-brand'}],edges:[]}),/Unknown/);
  assert.throws(()=>compileDiagram({nodes:[{id:'a'}],edges:[{from:'a',to:'missing'}]}),/Dangling/);
});
test('optional local Iconify pack indexes and loads only valid vectors with aliases',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'zeltra-pack-test-'));
  try{
    const registry=createRegistry(root,{native:null});
    const result=importIconify({prefix:'fixture',width:24,height:24,icons:{good:{body:'<path fill="currentColor" d="M0 0h24v24H0Z"/>'},bad:{body:'<path d="M0 0" onload="alert(1)"/>'}},aliases:{alias:{parent:'good'}}},{root,pack:'fixture',meta:{name:'Fixture',category:'Custom',source:'fixture',license:'MIT',revision:'fixture-v1'}});
    assert.deepEqual(result,{installed:1,skipped:1});
    assert.equal(registry.packs().installed[0].total,1);
    assert.equal(registry.resolve('alias').entry.id,'fixture:good');
    assert.equal(registry.search({query:'good',includeIcons:true}).items[0].id,'fixture:good');
    assert.equal(registry.get('fixture:bad'),null);
    assert.equal(registry.get('fixture:good').icon.width,24);
    const index=JSON.parse(fs.readFileSync(path.join(root,'fixture.index.json'),'utf8'));assert.match(index.bodyFile,/^fixture\.icons\.[a-f0-9]{64}\.json$/);
    const bodyPath=path.join(root,index.bodyFile);fs.writeFileSync(bodyPath,'{}');assert.equal(createRegistry(root,{native:null}).get('fixture:good'),null);
    assert.ok(svgIcon('<svg viewBox="0 0 24 24" fill="none"><title>Asset</title><path stroke="#123456" d="M0 0L24 24"/></svg>').body.includes('fill="none"'));
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
