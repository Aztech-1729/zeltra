import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import {spawnSync} from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createBridge,createFrameDecoder,discoverBridge} from './bin/bridge.js';
import {createDocument,createNode,validateDocument} from '../schema/index.js';

function frame(text,op=1,fin=true){
  const b=Buffer.from(text),mask=Buffer.from([1,2,3,4]);
  const h=Buffer.alloc(b.length<126?2:4);h[0]=(fin?128:0)|op;h[1]=128|(b.length<126?b.length:126);
  if(b.length>=126)h.writeUInt16BE(b.length,2);
  return Buffer.concat([h,mask,Buffer.from(b.map((v,i)=>v^mask[i%4]))]);
}
test('WebSocket accepts split TCP headers, masks, payloads and coalesced frames',()=>{
  const seen=[],d=createFrameDecoder(x=>seen.push(x),()=>{});
  const a=Buffer.concat([frame('a'.repeat(130)),frame('second')]);
  for(const byte of a)d(Buffer.from([byte]));
  assert.deepEqual(seen,['a'.repeat(130),'second']);
});
test('WebSocket handles fragmentation and ping, rejects unmasked and oversized frames',()=>{
  const seen=[],ctrl=[],d=createFrameDecoder(x=>seen.push(x),op=>ctrl.push(op),256);
  d(frame('hello ',1,false));d(frame('ping',9));d(frame('world',0,true));
  assert.deepEqual(seen,['hello world']);assert.deepEqual(ctrl,[9]);
  assert.throws(()=>createFrameDecoder(()=>{},()=>{})(Buffer.from([129,1,65])),/Invalid/);
  assert.throws(()=>createFrameDecoder(()=>{},()=>{},10)(frame('x'.repeat(11))),/length/);
});
const root=fileURLToPath(new URL('..',import.meta.url));
const opts={port:0,root,makeDocument:()=>createDocument(),validate:validateDocument,
  runTool(doc,name,args){if(name==='propose_diagram_diff'){doc.nodes.push(createNode(args.node));return '{}';}if(name==='get_board')return JSON.stringify(doc);throw Error('unknown');}};
test('shared bridge protects tools, validates atomic changes and survives restart',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'zeltra-')),stateFile=path.join(dir,'board.json');
  let b=createBridge({...opts,stateFile}),s;
  try{
    s=await b.start();const base='http://127.0.0.1:'+s.port;
    assert.equal((await discoverBridge(s.port)).token,s.token);
    assert.equal((await fetch(base+'/api/board')).status,401);
    assert.equal((await fetch(base+'/api/session',{headers:{Origin:'https://other.example'}})).status,403);
    const headers={Authorization:'Bearer '+s.token,'Content-Type':'application/json'};
    const call=(name,args)=>fetch(base+'/api/tool',{method:'POST',headers,body:JSON.stringify({name,args})});
    assert.equal((await call('resolve_diff',{all:true,decision:'accept'})).status,403);
    const browserSession=await (await fetch(base+'/api/session',{headers:{'Sec-Fetch-Site':'same-origin','Sec-Fetch-Mode':'cors'}})).json();
    assert.notEqual(browserSession.token,s.token);
    assert.equal((await fetch(base+'/api/tool',{method:'POST',headers:{Authorization:'Bearer '+browserSession.token,'Content-Type':'application/json'},body:JSON.stringify({name:'get_board'})})).status,401);
    assert.equal((await call('propose_diagram_diff',{node:{id:'a'}})).status,200);
    assert.equal((await call('propose_diagram_diff',{node:{id:'a'}})).status,400);
    const snapshot=await (await fetch(base+'/api/board',{headers})).json();
    assert.equal(snapshot.revision,1);assert.equal(snapshot.doc.nodes.length,1);
    assert.equal((await fetch(base+'/packages/mcp-server/bin/bridge.js')).status,403);
    for(const name of ['catalog.js','core.js','diagram.js','layout.js','templates.js','suggestions.js','professional.js']){
      const asset=await fetch(base+'/components/'+name);assert.equal(asset.status,200,name);assert.match(asset.headers.get('content-type'),/javascript/);await asset.text();
    }
    assert.equal((await fetch(base+'/components/installer.js')).status,403);
    assert.equal((await fetch(base+'/components/native-archive.js')).status,403);
    assert.equal((await fetch(base+'/components/native-assets.zasset')).status,403);
    assert.equal((await fetch(base+'/components/registry.js')).status,403);
    b.close();b=createBridge({...opts,stateFile});s=await b.start();
    const restored=await (await fetch('http://127.0.0.1:'+s.port+'/api/board',{headers:{Authorization:'Bearer '+s.token}})).json();
    assert.equal(restored.revision,1);assert.equal(restored.storeId,snapshot.storeId);assert.equal(restored.doc.nodes[0].id,'a');
  }finally{b.close();fs.rmSync(dir,{recursive:true,force:true});}
});


test('independent stdio sessions share a detached owner and recover it after exit',{timeout:60000},async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'zeltra-recovery-'));
  const socket=net.createServer();
  await new Promise((resolve,reject)=>socket.once('error',reject).listen(0,'127.0.0.1',resolve));
  const port=socket.address().port;
  await new Promise(resolve=>socket.close(resolve));
  const env={...process.env,ZELTRA_PORT:String(port),ZELTRA_STATE_FILE:path.join(dir,'state.json')};
  const cli=fileURLToPath(new URL('./bin/zeltra-mcp.js',import.meta.url));
  function invoke(name,args={}){
    const input=JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})+'\n';
    const p=spawnSync(process.execPath,[cli],{env,input,encoding:'utf8',timeout:20000,windowsHide:true});
    assert.equal(p.status,0,p.stderr||p.error?.message);
    const response=JSON.parse(p.stdout.trim()).result;
    assert.equal(response.isError,undefined,response.content?.[0]?.text);
    return JSON.parse(response.content[0].text);
  }
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  let owner;
  try{
    invoke('get_board');
    owner=await discoverBridge(port);assert.ok(Number.isInteger(owner.ownerPid));
    invoke('propose_diagram_diff',{addNodes:[{id:'restart_regression',label:'Retained across clients'}]});
    assert.ok(invoke('get_board').nodes.some(n=>n.id==='restart_regression'));
    assert.equal((await discoverBridge(port)).ownerPid,owner.ownerPid);
    process.kill(owner.ownerPid);owner=null;
    for(let i=0;i<50;i++){try{await discoverBridge(port);}catch{break;}await sleep(100);}
    assert.ok(invoke('get_board').nodes.some(n=>n.id==='restart_regression'));
    owner=await discoverBridge(port);
    assert.ok(Number.isInteger(owner.ownerPid));
  }finally{
    try{owner=await discoverBridge(port);}catch{}
    if(owner)try{process.kill(owner.ownerPid);}catch{}
    for(let i=0;i<30;i++){try{await discoverBridge(port);}catch{break;}await sleep(100);}
    fs.rmSync(dir,{recursive:true,force:true});
  }
});
