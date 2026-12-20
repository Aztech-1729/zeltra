import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import * as schema from '../schema/index.js';
import {mergeBoards} from '../engine/merge.js';
import {runGitCommand} from './bin/git.js';
import {repositoryArchitecture} from './bin/architecture.js';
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
