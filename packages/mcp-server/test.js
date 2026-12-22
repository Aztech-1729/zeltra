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
      const asset=await fetch(base+'/components/'+name);assert.equal(asset.status,200,name);assert.match(asset.headers.get('content-type'),/javascript/);assert.match(asset.headers.get('cache-control')||'',/no-store/);assert.equal(asset.headers.get('pragma'),'no-cache');await asset.text();
    }
    const indexRes=await fetch(base+'/');assert.equal(indexRes.status,200);assert.match(indexRes.headers.get('cache-control')||'',/no-store.*no-cache.*must-revalidate/);assert.equal(indexRes.headers.get('pragma'),'no-cache');assert.equal(indexRes.headers.get('expires'),'0');await indexRes.text();
    assert.equal((await fetch(base+'/components/installer.js')).status,403);
    assert.equal((await fetch(base+'/components/native-archive.js')).status,403);
    assert.equal((await fetch(base+'/components/native-assets.zasset')).status,403);
    assert.equal((await fetch(base+'/components/registry.js')).status,403);
    b.close();b=createBridge({...opts,stateFile});s=await b.start();
    const restored=await (await fetch('http://127.0.0.1:'+s.port+'/api/board',{headers:{Authorization:'Bearer '+s.token}})).json();
    assert.equal(restored.revision,1);assert.equal(restored.storeId,snapshot.storeId);assert.equal(restored.doc.nodes[0].id,'a');
  }finally{b.close();fs.rmSync(dir,{recursive:true,force:true});}
});

function connectWS(port,token){
  return new Promise((resolve,reject)=>{
    const key=Buffer.alloc(16,7).toString('base64');
    const socket=net.connect(port,'127.0.0.1');
    const queue=[],waiters=[];
    let upgraded=false,buf=Buffer.alloc(0);
    const push=msg=>{if(waiters.length)waiters.shift()(msg);else queue.push(msg);};
    const parseFrames=()=>{
      while(buf.length>=2){
        const op=buf[0]&15;let len=buf[1]&127,off=2;
        if(len===126){if(buf.length<4)break;len=buf.readUInt16BE(2);off=4;}
        else if(len===127){if(buf.length<10)break;len=Number(buf.readBigUInt64BE(2));off=10;}
        if(buf.length<off+len)break;
        const data=buf.subarray(off,off+len);buf=buf.subarray(off+len);
        if(op===1)push(JSON.parse(data.toString('utf8')));
        else if(op===10)push({__pong:data.toString('utf8')});
      }
    };
    socket.on('error',reject);
    socket.on('connect',()=>{
      socket.write(`GET /ws?token=${encodeURIComponent(token)} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nOrigin: http://127.0.0.1:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
    });
    socket.on('data',chunk=>{
      buf=Buffer.concat([buf,chunk]);
      if(!upgraded){
        const idx=buf.indexOf('\r\n\r\n');if(idx<0)return;
        const head=buf.subarray(0,idx).toString('utf8');
        if(!head.startsWith('HTTP/1.1 101'))return reject(Error('Upgrade failed: '+head));
        upgraded=true;buf=buf.subarray(idx+4);
        resolve({
          send(obj){socket.write(frame(JSON.stringify(obj)));},
          ping(text='hi'){socket.write(frame(text,9));},
          next(timeoutMs=3000){
            if(queue.length)return Promise.resolve(queue.shift());
            return new Promise((res,rej)=>{
              const t=setTimeout(()=>rej(Error('WS message timeout')),timeoutMs);
              waiters.push(m=>{clearTimeout(t);res(m);});
            });
          },
          close(){socket.destroy();}
        });
      }
      parseFrames();
    });
  });
}

test('bridge presence evicts LRU, sends empty authoritative sync, and never mutates board',async()=>{
  const b=createBridge({...opts,stateFile:':memory:'});
  let c1,c2;
  try{
    const s=await b.start(),base='http://127.0.0.1:'+s.port;
    const browser=await (await fetch(base+'/api/session',{headers:{'Sec-Fetch-Site':'same-origin','Sec-Fetch-Mode':'cors'}})).json();
    const headers={Authorization:'Bearer '+s.token};
    const board=()=>fetch(base+'/api/board',{headers}).then(r=>r.json());
    const original=await board();
    c1=await connectWS(s.port,browser.token);
    assert.deepEqual((await c1.next()).cursorSnapshot.cursors,[]);
    const move=(id,meta={})=>b.call('move_agent_cursor',{agentId:id,x:10,y:20,...meta});
    let seq=0;
    for(let i=0;i<64;i++){
      move('stress-'+i);
      const m=await c1.next();assert.equal(m.seq,++seq);assert.equal(m.active,true);
    }
    move('stress-0');assert.equal((await c1.next()).seq,++seq);
    move('extra');
    const removed=await c1.next();
    assert.equal(removed.agentId,'stress-1');assert.equal(removed.reason,'capacity');assert.equal(removed.seq,++seq);
    assert.equal((await c1.next()).seq,++seq);
    c2=await connectWS(s.port,browser.token);
    const snap=(await c2.next()).cursorSnapshot;
    assert.equal(snap.seq,seq);assert.equal(snap.cursors.length,64);
    assert.ok(snap.cursors.some(m=>m.agentId==='stress-0'));
    assert.ok(!snap.cursors.some(m=>m.agentId==='stress-1'));
    for(let i=0;i<64;i++)await c2.next();
    for(const m of snap.cursors){
      move(m.agentId,{active:false});const a=await c1.next(),c=await c2.next();
      assert.equal(a.seq,++seq);assert.equal(a.reason,'dismissed');assert.deepEqual(a,c);
    }
    c1.send({type:'sync_request',requestId:'empty'});
    assert.deepEqual((await c1.next()).cursorSnapshot.cursors,[]);
    assert.deepEqual(await board(),original);
    // Browser-originated updates must carry the same scalar ordering metadata.
    c1.send({type:'cursor_move',agentId:'agt_arch',x:12,y:34});
    const m=await c1.next();assert.equal(m.seq,++seq);assert.equal(typeof m.ts,'number');
    assert.equal(m.active,true);assert.deepEqual(await c2.next(),m);
  }finally{c1?.close();c2?.close();b.close();}
});

test('multi-client WS broadcasts cursors, replays live cursors on connect and handles sync_request',async()=>{
  const b=createBridge({...opts,stateFile:':memory:'});
  let c1,c2,c3;
  try{
    const s=await b.start(),base='http://127.0.0.1:'+s.port;
    const browser=await (await fetch(base+'/api/session',{headers:{'Sec-Fetch-Site':'same-origin','Sec-Fetch-Mode':'cors'}})).json();
    const headers={Authorization:'Bearer '+s.token,'Content-Type':'application/json'};
    const call=(name,args)=>fetch(base+'/api/tool',{method:'POST',headers,body:JSON.stringify({name,args})});

    c1=await connectWS(s.port,browser.token);
    c2=await connectWS(s.port,browser.token);
    const s1=await c1.next(),s2=await c2.next();
    assert.equal(s1.type,'doc_update');assert.equal(s2.type,'doc_update');
    assert.equal(s1.storeId,s2.storeId);assert.equal(s1.revision,s2.revision);
    assert.equal(s1.doc.nodes.length,s2.doc.nodes.length);

    // Broadcast live cursor move to both connected clients with ts
    assert.equal((await call('move_agent_cursor',{agentId:'agt_arch',x:120,y:240})).status,200);
    const m1=await c1.next(),m2=await c2.next();
    assert.equal(m1.type,'cursor_move');assert.equal(m1.agentId,'agt_arch');assert.equal(m1.x,120);assert.equal(m1.y,240);assert.ok(Number.isFinite(m1.ts));
    assert.deepEqual(m2,m1);

    // Late-joining third client receives authoritative snapshot + replayed live cursor
    c3=await connectWS(s.port,browser.token);
    const s3=await c3.next(),cur3=await c3.next();
    assert.equal(s3.type,'doc_update');assert.equal(s3.storeId,s1.storeId);assert.equal(s3.revision,s1.revision);
    assert.equal(cur3.type,'cursor_move');assert.equal(cur3.agentId,'agt_arch');assert.equal(cur3.x,120);assert.equal(cur3.y,240);

    // Diagram proposal broadcasts to all 3 clients with exact matching revision
    assert.equal((await call('propose_diagram_diff',{node:{id:'sync_n1'}})).status,200);
    const [u1,u2,u3]=await Promise.all([c1.next(),c2.next(),c3.next()]);
    for(const u of [u1,u2,u3]){
      assert.equal(u.type,'doc_update');assert.equal(u.revision,1);assert.equal(u.doc.nodes.length,1);
    }

    // sync_request returns authoritative snapshot + active cursor without disturbing other sockets
    c1.send({type:'sync_request',requestId:'req-1'});
    const sr=await c1.next(),sc=await c1.next();
    assert.equal(sr.type,'doc_update');assert.equal(sr.requestId,'req-1');assert.equal(sr.revision,1);
    assert.equal(sc.type,'cursor_move');assert.equal(sc.agentId,'agt_arch');

    // Overlong requestId is stripped instead of reflected
    c1.send({type:'sync_request',requestId:'x'.repeat(200)});
    const sr2=await c1.next();await c1.next();
    assert.equal(sr2.type,'doc_update');assert.equal(sr2.requestId,undefined);

    // Dynamic custom AI agent cursor creation (custom role, color, label) + late-join replay + active:false dismissal
    assert.equal((await call('move_agent_cursor',{agentId:'agt_sec',role:'Security Auditor',color:'#F43F5E',label:'scanning CSP',x:510,y:320})).status,200);
    const cm1=await c1.next(),cm2=await c2.next(),cm3=await c3.next();
    for(const cm of [cm1,cm2,cm3]){
      assert.equal(cm.type,'cursor_move');
      assert.equal(cm.agentId,'agt_sec');
      assert.equal(cm.role,'Security Auditor');
      assert.equal(cm.color,'#f43f5e');
      assert.equal(cm.label,'scanning CSP');
      assert.equal(cm.active,true);
    }
    assert.equal((await call('move_agent_cursor',{agentId:'agt_bad',color:'red;url(x)',x:0,y:0})).status,400);
    assert.equal((await call('move_agent_cursor',{agentId:'bad agent id!',x:0,y:0})).status,400);
    assert.equal((await call('move_agent_cursor',{agentId:'agt_sec',x:510,y:320,active:false})).status,200);
    const dis=await c1.next();
    assert.equal(dis.agentId,'agt_sec');assert.equal(dis.active,false);
    c1.send({type:'sync_request',requestId:'after-dismiss'});
    await c1.next();
    const onlyArch=await c1.next();
    assert.equal(onlyArch.agentId,'agt_arch');

    // Null-byte path and non-origin request target rejected cleanly; workspace.html returns 404
    assert.equal((await fetch(base+'/web/%00secret.js')).status,403);
    assert.equal((await fetch(base+'/workspace.html')).status,404);
    assert.equal((await fetch(base+'/api/tool',{method:'POST',headers,body:JSON.stringify({name:'',args:{}})})).status,400);
    await assert.rejects(()=>discoverBridge(0),/Invalid bridge port/);

    // Invalid cursor coordinates rejected cleanly
    assert.equal((await call('move_agent_cursor',{agentId:'agt_arch',x:1e9,y:0})).status,400);
    assert.equal((await call('move_agent_cursor',{agentId:'',x:0,y:0})).status,400);

    // WebSocket ping receives pong frame (0x8a)
    c1.ping('zping');
    assert.deepEqual(await c1.next(),{__pong:'zping'});
  }finally{c1?.close();c2?.close();c3?.close();b.close();}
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

test('rich /health telemetry exposes safe metrics without leaking tokens or paths',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'zeltra-health-')),stateFile=path.join(dir,'secret-board.json');
  const b=createBridge({...opts,stateFile,version:'0.5.0-test'});
  try{
    const s=await b.start(),base='http://127.0.0.1:'+s.port;
    const h0=await (await fetch(base+'/health')).json();
    assert.equal(h0.ok,true);
    assert.equal(h0.service,'zeltra-bridge-v5');
    assert.equal(h0.version,'0.5.0-test');
    assert.equal(h0.clients,0);
    assert.equal(h0.activeCursors,0);
    assert.equal(h0.revision,0);
    assert.equal(h0.nodes,0);
    assert.equal(h0.edges,0);
    assert.deepEqual(h0.pending,{added:0,modified:0,deleted:0,total:0});
    assert.ok(Number.isFinite(h0.uptimeMs)&&h0.uptimeMs>=0);

    b.call('move_agent_cursor',{agentId:'agt_arch',x:40,y:80,role:'Arch'});
    b.call('propose_diagram_diff',{node:{id:'health_n1',label:'SecretTitleXYZ',diff:{state:'added'}}});
    const h1=await (await fetch(base+'/health')).json();
    assert.equal(h1.activeCursors,1);
    assert.equal(h1.revision,1);
    assert.equal(h1.nodes,1);
    assert.equal(h1.pending.added,1);
    assert.equal(h1.pending.total,1);

    const raw=JSON.stringify(h1);
    assert.ok(!raw.includes(s.token));
    assert.ok(!raw.includes('secret-board.json'));
    assert.ok(!raw.includes('SecretTitleXYZ'));
    assert.ok(!raw.includes(dir));
  }finally{b.close();fs.rmSync(dir,{recursive:true,force:true});}
});

test('MCP resources, prompts, 22 tools, --doctor, and --export work cleanly',()=>{
  const cli=fileURLToPath(new URL('./bin/zeltra-mcp.js',import.meta.url));
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'zeltra-cli-'));
  const env={...process.env,ZELTRA_PORT:'0',ZELTRA_STATE_FILE:':memory:',ZELTRA_TEST_MINIMAL_ASSETS:'1'};
  try{
    const reqs=[
      {jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-03-26'}},
      {jsonrpc:'2.0',id:2,method:'tools/list',params:{}},
      {jsonrpc:'2.0',id:3,method:'resources/list',params:{}},
      {jsonrpc:'2.0',id:4,method:'resources/read',params:{uri:'zeltra://board/current'}},
      {jsonrpc:'2.0',id:5,method:'resources/read',params:{uri:'zeltra://board/svg'}},
      {jsonrpc:'2.0',id:6,method:'resources/read',params:{uri:'zeltra://plans/current'}},
      {jsonrpc:'2.0',id:7,method:'resources/read',params:{uri:'zeltra://missing'}},
      {jsonrpc:'2.0',id:8,method:'prompts/list',params:{}},
      {jsonrpc:'2.0',id:9,method:'prompts/get',params:{name:'explain-repo',arguments:{focus:'packages/mcp-server'}}},
      {jsonrpc:'2.0',id:10,method:'prompts/get',params:{name:'architecture-review',arguments:{}}},
      {jsonrpc:'2.0',id:11,method:'prompts/get',params:{name:'security-audit',arguments:{scope:'bridge'}}},
      {jsonrpc:'2.0',id:12,method:'prompts/get',params:{name:'unknown-prompt'}},
      {jsonrpc:'2.0',id:13,method:'tools/call',params:{name:'propose_project_plan',arguments:{planId:'smoke-plan',title:'Smoke Plan',phases:[{id:'p1',title:'Phase One',tasks:[{id:'t1',title:'Verify plans resource',acceptance:'Markdown renders cleanly'}]}]}}},
      {jsonrpc:'2.0',id:14,method:'resources/read',params:{uri:'zeltra://plans/current'}},
    ];
    const mcp=spawnSync(process.execPath,[cli],{env,input:reqs.map(r=>JSON.stringify(r)).join('\n')+'\n',encoding:'utf8',timeout:20000,windowsHide:true});
    assert.equal(mcp.status,0,mcp.stderr);
    const byId=new Map(mcp.stdout.trim().split('\n').map(l=>{const o=JSON.parse(l);return [o.id,o];}));
    assert.deepEqual(byId.get(1).result.capabilities,{tools:{},resources:{},prompts:{}});
    assert.equal(byId.get(2).result.tools.length,22);
    assert.deepEqual(byId.get(3).result.resources.map(r=>r.uri),['zeltra://board/current','zeltra://board/svg','zeltra://plans/current']);
    const boardJson=JSON.parse(byId.get(4).result.contents[0].text);
    assert.ok(Array.isArray(boardJson.nodes));
    assert.match(byId.get(5).result.contents[0].text,/<svg/);
    assert.equal(byId.get(5).result.contents[0].mimeType,'image/svg+xml');
    assert.match(byId.get(6).result.contents[0].text,/Project Plan/i);
    assert.equal(byId.get(7).error.code,-32602);
    assert.deepEqual(byId.get(8).result.prompts.map(p=>p.name),['explain-repo','architecture-review','security-audit']);
    assert.match(byId.get(9).result.messages[0].content.text,/packages\/mcp-server/);
    assert.match(byId.get(10).result.messages[0].content.text,/propose_diagram_diff/);
    assert.match(byId.get(11).result.messages[0].content.text,/resolve_diff/);
    assert.equal(byId.get(12).error.code,-32602);
    assert.equal(byId.get(13).result.isError,undefined,JSON.stringify(byId.get(13).result));
    const planMd=byId.get(14).result.contents[0].text;
    assert.equal(byId.get(14).result.contents[0].mimeType,'text/markdown');
    assert.match(planMd,/# Smoke Plan/);
    assert.match(planMd,/## Phase One/);
    assert.match(planMd,/Verify plans resource/);

    // --doctor --json (read-only)
    const docRun=spawnSync(process.execPath,[cli,'--doctor','--json'],{env,encoding:'utf8',timeout:15000,windowsHide:true});
    assert.equal(docRun.status,0,docRun.stderr);
    const docJson=JSON.parse(docRun.stdout);
    assert.equal(docJson.ok,true);
    assert.equal(docJson.node.ok,true);
    assert.equal(docJson.protocol,'zeltra-bridge-v5');
    assert.equal(docJson.board.mode,'memory');

    // --export .svg / .json / .mmd / .excalidraw from --input
    const inputPath=path.join(dir,'in.zeltra.json');
    const sample=createDocument({title:'CLI Export Test',nodes:[createNode({id:'n1',label:'API'}),createNode({id:'n2',label:'DB',kind:'cylinder',x:300})]});
    fs.writeFileSync(inputPath,JSON.stringify(sample));

    for(const [file,check] of [
      ['out.svg',t=>assert.match(t,/<svg/)],
      ['out.json',t=>assert.equal(JSON.parse(t).nodes.length,2)],
      ['out.mmd',t=>assert.match(t,/flowchart|graph/i)],
      ['out.excalidraw',t=>assert.equal(JSON.parse(t).type,'excalidraw')],
    ]){
      const out=path.join(dir,file);
      const ex=spawnSync(process.execPath,[cli,'--export',out,'--theme','dark','--input',inputPath],{env,encoding:'utf8',timeout:15000,windowsHide:true});
      assert.equal(ex.status,0,ex.stderr);
      const summary=JSON.parse(ex.stdout);
      assert.equal(summary.ok,true);
      assert.equal(summary.nodes,2);
      check(fs.readFileSync(out,'utf8'));
    }

    // Reject unsupported extension and invalid theme
    const badExt=spawnSync(process.execPath,[cli,'--export',path.join(dir,'out.pdf'),'--input',inputPath],{env,encoding:'utf8',timeout:15000,windowsHide:true});
    assert.notEqual(badExt.status,0);
    const badTheme=spawnSync(process.execPath,[cli,'--export',path.join(dir,'out2.svg'),'--theme','neon','--input',inputPath],{env,encoding:'utf8',timeout:15000,windowsHide:true});
    assert.notEqual(badTheme.status,0);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
