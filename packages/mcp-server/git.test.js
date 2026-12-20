import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import * as schema from '../schema/index.js';
import {mergeBoards} from '../engine/merge.js';
import {runGitCommand} from './bin/git.js';
import {repositoryArchitecture,buildArchitectureProposal} from './bin/architecture.js';
test('Git board commit is scoped, branch creation and repository architecture work',async()=>{
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'zeltra-git-'));
  const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  try{
    git('init');git('config','user.name','Zeltra Test');git('config','user.email','test@example.invalid');
    fs.mkdirSync(path.join(cwd,'api'));fs.mkdirSync(path.join(cwd,'core'));
    fs.writeFileSync(path.join(cwd,'api','main.js'),"import '../core/util.js';");fs.writeFileSync(path.join(cwd,'core','util.js'),'export const n=1;');
    git('add','.');git('commit','-m','initial');
    fs.writeFileSync(path.join(cwd,'unrelated.txt'),'staged');git('add','unrelated.txt');
    const doc=schema.createDocument({boardId:'git-test'});
    const opts={cwd,validateDocument:schema.validateDocument,mergeBoards,getBoard:async()=>doc,architecture:r=>repositoryArchitecture(r,schema)};
    assert.equal(await runGitCommand(['commit','board snapshot'],opts),0);
    assert.equal(git('show','--format=','--name-only','HEAD'),'.zeltra/board.zeltra.json');
    assert.equal(git('diff','--cached','--name-only'),'unrelated.txt');
    assert.equal(await runGitCommand(['branch','diagram/review'],opts),0);
    assert.ok(git('branch','--list','diagram/review').includes('diagram/review'));
    const graph=repositoryArchitecture(cwd,schema);assert.equal(graph.nodes.filter(n=>n.label.startsWith('api')||n.label.startsWith('core')).length,2);
    assert.equal(graph.edges.length,1);
  }finally{fs.rmSync(cwd,{recursive:true,force:true});}
});


test('architecture synchronization is namespace scoped, non-destructive and incremental',()=>{
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'zeltra-arch-sync-'));
  try{
    const board=schema.createDocument({nodes:[{id:'manual',x:0,y:0,label:'Human notes'}]});
    const source=schema.createDocument({nodes:[{id:'api',x:0,y:0,label:'API\n3 files'},{id:'db',x:200,y:0,label:'DB\n1 file'}],edges:[{id:'dep',from:'api',to:'db',label:'1 import'}]});
    const first=buildArchitectureProposal(board,source,cwd);
    assert.equal(first.count,3);assert.equal(first.proposal.deleteNodeIds.length,0);
    const applied=schema.createDocument({nodes:[...board.nodes,...first.proposal.addNodes],edges:first.proposal.addEdges});
    assert.equal(buildArchitectureProposal(applied,source,cwd).count,0);
    source.nodes[0].label='API\n4 files';source.edges[0].label='2 imports';
    const next=buildArchitectureProposal(applied,source,cwd);assert.equal(next.proposal.editNodes.length,1);assert.equal(next.proposal.editEdges.length,1);assert.equal(next.proposal.addNodes.length,0);
    const removed=applied.nodes.find(n=>n.label.startsWith('DB'));
    applied.edges.push(schema.createEdge({id:'manual-edge',from:'manual',to:removed.id}));
    source.nodes=source.nodes.filter(n=>n.id!=='db');source.edges=[];
    assert.throws(()=>buildArchitectureProposal(applied,source,cwd),/manual connector/);
  }finally{fs.rmSync(cwd,{recursive:true,force:true});}
});
