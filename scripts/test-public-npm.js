// Public registry smoke. Does not publish or use credentials.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
const version=process.argv[2],commit=process.argv[3],npm=process.env.npm_execpath;
if(!npm||!version||!/^\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?$/i.test(version))throw Error('Usage: npm run test:public-npm -- VERSION [EXPECTED_COMMIT]');
const spec='zeltra-mcp@'+version,registry='https://registry.npmjs.org';
const view=JSON.parse(execFileSync(process.execPath,[npm,'view',spec,'--json','--registry',registry],{encoding:'utf8',timeout:60000}));
assert.equal(view.version,version);assert.match(view.repository.url,/github\.com\/Aztech-1729\/zeltra(?:\.git)?$/i);if(commit)assert.equal(view.gitHead,commit);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'zeltra-public-'));
try{
  fs.writeFileSync(path.join(dir,'package.json'),'{"private":true}');
  execFileSync(process.execPath,[npm,'install','--ignore-scripts','--no-audit','--no-fund','--registry',registry,spec],{cwd:dir,stdio:'inherit',timeout:90000});
  const cli=path.join(dir,'node_modules','zeltra-mcp','bin','zeltra-mcp.js');
  const requests=[{id:1,method:'initialize',params:{}},{id:2,method:'tools/list',params:{}},{id:3,method:'tools/call',params:{name:'get_component',arguments:{id:'core:mongodb'}}}];
  const p=spawnSync(process.execPath,[cli],{input:requests.map(r=>JSON.stringify({jsonrpc:'2.0',...r})).join('\n')+'\n',encoding:'utf8',timeout:30000,env:{...process.env,ZELTRA_PORT:'0',ZELTRA_STATE_FILE:':memory:'}});
  assert.equal(p.status,0,p.stderr);const replies=p.stdout.trim().split('\n').map(JSON.parse);
  assert.equal(replies.find(r=>r.id===1).result.serverInfo.version,version);
  assert.ok(replies.find(r=>r.id===2).result.tools.length>=15);
  assert.equal(JSON.parse(replies.find(r=>r.id===3).result.content[0].text).component.id,'core:mongodb');
  console.log('Verified public npm install '+spec+' at '+view.gitHead);
}finally{fs.rmSync(dir,{recursive:true,force:true});}
