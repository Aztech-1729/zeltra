// Test the actual installed tarball, not just its file listing.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const npm=process.env.npm_execpath;
if(!npm)throw Error('Run through npm run test:packed');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'zeltra-pack-'));
try{
  execFileSync(process.execPath,[npm,'pack','--workspace=packages/mcp-server','--pack-destination',dir],{stdio:'inherit'});
  const tar=fs.readdirSync(dir).find(f=>f.endsWith('.tgz'));assert.ok(tar);
  fs.writeFileSync(path.join(dir,'package.json'),'{"private":true}');
  execFileSync(process.execPath,[npm,'install','--offline','--ignore-scripts','--no-audit','--no-fund',path.join(dir,tar)],{cwd:dir,stdio:'inherit'});
  const root=path.join(dir,'node_modules','zeltra-mcp'),version=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).version;
  assert.equal(execFileSync(process.execPath,[path.join(root,'bin','zeltra-mcp.js'),'--version'],{encoding:'utf8'}).trim(),version);
  const requests=[{id:1,method:'initialize',params:{}},{id:2,method:'tools/call',params:{name:'get_board',arguments:{}}},{id:3,method:'tools/call',params:{name:'resolve_diff',arguments:{all:true,decision:'accept'}}},{id:4,method:'tools/call',params:{name:'get_component',arguments:{id:'core:mongodb'}}},{id:5,method:'tools/list',params:{}}];
  const p=spawnSync(process.execPath,[path.join(root,'bin','zeltra-mcp.js')],{input:requests.map(r=>JSON.stringify({jsonrpc:'2.0',...r})).join('\n')+'\n',encoding:'utf8',timeout:30000,env:{...process.env,ZELTRA_PORT:'0',ZELTRA_STATE_FILE:':memory:'}});
  assert.equal(p.status,0,p.stderr);const out=p.stdout.trim().split('\n').map(JSON.parse);
  assert.equal(out.find(x=>x.id===1).result.serverInfo.version,version);
  assert.ok(JSON.parse(out.find(x=>x.id===2).result.content[0].text).nodes.length);
  assert.equal(out.find(x=>x.id===3).result.isError,true);
  assert.equal(JSON.parse(out.find(x=>x.id===4).result.content[0].text).component.id,'core:mongodb');
  assert.equal(out.find(x=>x.id===5).result.tools.length,15);
  console.log('Installed standalone tarball successfully initialized, read a board, and denied agent review.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
