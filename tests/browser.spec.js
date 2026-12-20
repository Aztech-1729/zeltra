import {createBridge} from '../packages/mcp-server/bin/bridge.js';
import {validateDocument} from '../packages/schema/index.js';
import {buildShowcaseDocument} from '../packages/engine/index.js';
import {fileURLToPath} from 'node:url';

import {assistantIntro} from '../packages/components/professional-fixture.js';
import {test,expect} from '@playwright/test';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {once} from 'node:events';

test.describe.configure({mode:'serial'});
let dir,port,proc,url;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function freePort(){
  const s=net.createServer();await new Promise((r,j)=>s.listen(0,'127.0.0.1',r).once('error',j));
  const p=s.address().port;await new Promise(r=>s.close(r));return p;
}
async function start(){
  proc=spawn(process.execPath,['packages/mcp-server/bin/zeltra-mcp.js','--serve'],{env:{...process.env,ZELTRA_PORT:String(port),ZELTRA_STATE_FILE:path.join(dir,'board.json'),ZELTRA_ASSET_DIR:path.join(dir,'assets')},stdio:['ignore','pipe','pipe']});
  let logs='';proc.stdout.on('data',b=>logs+=b);proc.stderr.on('data',b=>logs+=b);
  for(let i=0;i<100;i++){
    if(proc.exitCode!==null)throw Error('Bridge exited: '+logs);
    try{if((await fetch(url+'/health',{signal:AbortSignal.timeout(500)})).ok)return;}catch{}
    await sleep(100);
  }
  throw Error('Bridge startup timed out: '+logs);
}
async function stop(){
  if(proc&&proc.exitCode===null&&proc.signalCode===null){
    const done=once(proc,'exit');proc.kill();await done;
  }
}
async function session(){return (await fetch(url+'/api/session')).json();}
async function read(){
  const s=await session();return (await (await fetch(url+'/api/board',{headers:{Authorization:'Bearer '+s.token}})).json()).doc;
}
async function tool(name,args){
  const s=await session();
  const r=await fetch(url+'/api/tool',{method:'POST',headers:{Authorization:'Bearer '+s.token,'Content-Type':'application/json'},body:JSON.stringify({name,args})});
  return {status:r.status,body:await r.json()};
}
const live=async p=>expect(p.locator('#mcp-text')).toHaveText('MCP Live',{timeout:20000});
const label=async(p,id)=>p.evaluate(id=>window.ZeltraAI.getBoard().nodes.find(n=>n.id===id)?.label,id);
const edit=async(p,id,value)=>p.evaluate(({id,value})=>{const d=window.ZeltraAI.getBoard();d.nodes.find(n=>n.id===id).label=value;window.ZeltraAI.setBoard(d);},{id,value});

test.beforeAll(async()=>{dir=fs.mkdtempSync(path.join(os.tmpdir(),'zeltra-browser-'));port=await freePort();url='http://127.0.0.1:'+port;await start();});
test.afterAll(async()=>{await stop();if(dir)fs.rmSync(dir,{recursive:true,force:true});});
test('browser and MCP synchronize; agent cannot approve its own change',async({browser})=>{
  test.setTimeout(60000);
  const c1=await browser.newContext(),c2=await browser.newContext();
  try{
    const p=await c1.newPage(),q=await c2.newPage();
    const errors=[];p.on('pageerror',e=>errors.push(e.message));q.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error')console.error('browser:',m.text());});
    p.on('response',r=>{if(r.status()>=400)console.error('HTTP',r.status(),r.url());});
    await p.goto(url);await q.goto(url);await live(p);await live(q);
    await p.evaluate(()=>window.ZeltraAI.setBoard({schemaVersion:'1.0',boardId:'browser-test',title:'Browser test',nodes:[],edges:[],history:[],spatialPrompts:[]}));
    await expect.poll(async()=>(await read()).boardId).toBe('browser-test');
    await expect.poll(async()=>q.evaluate(()=>window.ZeltraAI.getBoard().boardId)).toBe('browser-test');
    const result=await tool('propose_diagram_diff',{addNodes:[{id:'agent_node',label:'Agent proposal',x:0,y:0}]});
    expect(result.status).toBe(200);
    await expect.poll(()=>label(p,'agent_node')).toBe('Agent proposal');
    await expect.poll(()=>label(q,'agent_node')).toBe('Agent proposal');
    expect((await tool('resolve_diff',{targetId:'agent_node',decision:'accept'})).status).toBe(403);
    await p.locator('#btn-accept-all').click();
    await expect.poll(async()=>(await read()).nodes.find(n=>n.id==='agent_node')?.diff.state).toBe('committed');
    await expect.poll(()=>q.evaluate(()=>window.ZeltraAI.getBoard().nodes.find(n=>n.id==='agent_node')?.diff.state)).toBe('committed');
    expect(errors).toEqual([]);
  }finally{await c1.close();await c2.close();}
});
test('restart preserves board; nonoverlapping offline edits merge; same-field conflicts preserve draft',async({browser})=>{
  test.setTimeout(120000);
  const c1=await browser.newContext(),c2=await browser.newContext();
  try{
    const p=await c1.newPage(),q=await c2.newPage();
    await p.goto(url);await q.goto(url);await live(p);await live(q);
    await p.evaluate(()=>{const d=window.ZeltraAI.getBoard();d.nodes.push({...structuredClone(d.nodes[0]),id:'other_node',label:'Other'});window.ZeltraAI.setBoard(d);});
    await expect.poll(async()=>(await read()).nodes.some(n=>n.id==='other_node')).toBe(true);
    await expect.poll(()=>label(q,'other_node')).toBe('Other');
    await live(p);
    await c1.setOffline(true);await stop();await start();
    await expect.poll(async()=>(await read()).boardId).toBe('browser-test');
    await live(q);await expect(p.locator('#mcp-text')).not.toHaveText('MCP Live');
    await edit(p,'agent_node','Offline edit');await edit(q,'other_node','Shared edit');
    await expect.poll(async()=>(await read()).nodes.find(n=>n.id==='other_node').label).toBe('Shared edit');
    await c1.setOffline(false);
    await expect.poll(async()=>(await read()).nodes.find(n=>n.id==='agent_node').label,{timeout:30000}).toBe('Offline edit');
    await expect.poll(()=>label(q,'agent_node')).toBe('Offline edit');await live(p);
    await c1.setOffline(true);await stop();await start();await live(q);
    await expect(p.locator('#mcp-text')).not.toHaveText('MCP Live');
    await edit(p,'agent_node','Local conflicting label');await edit(q,'agent_node','Shared conflicting label');
    await expect.poll(async()=>(await read()).nodes.find(n=>n.id==='agent_node').label).toBe('Shared conflicting label');
    await c1.setOffline(false);
    await expect(p.locator('#mcp-text')).toHaveText('Sync conflict',{timeout:30000});
    expect(await label(p,'agent_node')).toBe('Local conflicting label');
    expect((await read()).nodes.find(n=>n.id==='agent_node').label).toBe('Shared conflicting label');
    // Confirm the recovery action as a real UI click, rather than changing state.
    p.once('dialog',d=>d.accept());
    await p.locator('button[commandfor="main-menu"]').click();
    await p.locator('#menu-use-shared').click();
    await live(p);expect(await label(p,'agent_node')).toBe('Shared conflicting label');
  }finally{await c1.close();await c2.close();}
});

test('Auto-Accept requires confirmation on pending deletions, supports Undo, and auto-commits future AI diffs',async({browser})=>{
  test.setTimeout(60000);
  const ctx=await browser.newContext();
  try{
    const p=await ctx.newPage();
    const errors=[];p.on('pageerror',e=>errors.push(e.message));
    await p.goto(url);await live(p);
    await p.evaluate(()=>window.ZeltraAI.setBoard({
      schemaVersion:'1.0',boardId:'auto-accept-test',title:'Auto-Accept Test',
      nodes:[{id:'keep_me',kind:'rectangle',x:0,y:0,w:160,h:72,label:'Keep Me',style:{fill:'#eef2ff',stroke:'#4f46e5'},diff:{state:'committed'}}],
      edges:[],history:[],spatialPrompts:[]
    }));
    await expect.poll(async()=>(await read()).boardId).toBe('auto-accept-test');

    // Propose a deletion via MCP
    const del=await tool('propose_diagram_diff',{deleteNodeIds:['keep_me'],reason:'Test deletion guard'});
    expect(del.status).toBe(200);
    await expect.poll(()=>p.evaluate(()=>window.ZeltraAI.getBoard().nodes.find(n=>n.id==='keep_me')?.diff?.state)).toBe('deleted');

    // Clicking Auto opens the confirmation modal showing deletion warning
    await p.locator('#btn-auto-accept').click();
    await expect(p.locator('#auto-accept-dialog')).toBeVisible();
    await expect(p.locator('#confirm-del')).toHaveText('1');
    await expect(p.locator('#confirm-del-warn')).toBeVisible();

    // Cancel keeps deletion pending and Auto OFF
    await p.locator('#auto-accept-dialog button[value="cancel"]').click();
    await expect(p.locator('#btn-auto-accept')).toHaveAttribute('aria-pressed','false');
    expect(await p.evaluate(()=>window.ZeltraAI.getBoard().nodes.find(n=>n.id==='keep_me')?.diff?.state)).toBe('deleted');

    // Confirm accepts deletion and enables Auto
    await p.locator('#btn-auto-accept').click();
    await p.locator('#btn-confirm-auto-accept').click();
    await expect.poll(()=>p.evaluate(()=>window.ZeltraAI.getBoard().nodes.some(n=>n.id==='keep_me'))).toBe(false);
    await expect(p.locator('#menu-auto-accept-state')).toHaveText('ON');

    // Undo (Ctrl+Z) restores the deleted node AND pauses Auto-Accept so it is never re-deleted!
    await p.keyboard.press('Control+z');
    await expect.poll(()=>p.evaluate(()=>window.ZeltraAI.getBoard().nodes.find(n=>n.id==='keep_me')?.diff?.state)).toBe('deleted');
    await expect(p.locator('#btn-auto-accept')).toHaveAttribute('aria-pressed','false');
    await expect(p.locator('#menu-auto-accept-state')).toHaveText('OFF');

    // Subsequent AI proposal while paused must NOT silently re-accept the undone deletion
    const nextAdd=await tool('propose_diagram_diff',{addNodes:[{id:'while_paused',label:'Paused Add',x:220,y:0}]});
    expect(nextAdd.status).toBe(200);
    await expect.poll(()=>p.evaluate(()=>window.ZeltraAI.getBoard().nodes.find(n=>n.id==='while_paused')?.diff?.state)).toBe('added');
    expect(await p.evaluate(()=>window.ZeltraAI.getBoard().nodes.find(n=>n.id==='keep_me')?.diff?.state)).toBe('deleted');

    // MCP resolve_diff stays strictly 403
    expect((await tool('resolve_diff',{targetId:'keep_me',decision:'accept'})).status).toBe(403);

    // Re-enabling Auto-Accept with a clean board auto-commits future AI proposals directly
    await p.evaluate(()=>window.ZeltraAI.setBoard({
      schemaVersion:'1.0',boardId:'auto-accept-clean',title:'Auto-Accept Clean',
      nodes:[],edges:[],history:[],spatialPrompts:[]
    }));
    await expect.poll(async()=>(await read()).boardId).toBe('auto-accept-clean');
    await p.locator('button[commandfor="main-menu"]').click();
    await p.locator('#menu-auto-accept').click();
    await expect(p.locator('#menu-auto-accept-state')).toHaveText('ON');
    const add=await tool('propose_diagram_diff',{addNodes:[{id:'direct_ai',label:'Direct AI',x:220,y:0}]});
    expect(add.status).toBe(200);
    await expect.poll(()=>p.evaluate(()=>window.ZeltraAI.getBoard().nodes.find(n=>n.id==='direct_ai')?.diff?.state)).toBe('committed');
    expect(errors).toEqual([]);
  }finally{await ctx.close();}
});


test('studio library renders real icons, inserts editable components, and MCP proposes a branded diagram',async({browser},testInfo)=>{
  test.setTimeout(60000);
  const c=await browser.newContext({viewport:{width:1440,height:900}});
  try{
    const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
    await p.goto(url);await live(p);
    await p.evaluate(()=>window.ZeltraAI.setBoard({schemaVersion:'1.0',boardId:'studio-test',title:'Zeltra Studio',nodes:[],edges:[],history:[],spatialPrompts:[]}));
    await expect.poll(async()=>(await read()).boardId).toBe('studio-test');
    if(!await p.locator('#component-library').isVisible())await p.locator('[data-studio-view="components"]').click();
    await p.locator('#component-query').fill('mongodb');
    const tile=p.locator('[data-component-id="core:mongodb"]');
    await expect(tile).toBeVisible();
    await expect.poll(()=>tile.locator('img').evaluate(i=>i.naturalWidth)).toBeGreaterThan(0);
    await tile.click();
    await expect.poll(async()=>(await read()).nodes.some(n=>n.component?.id==='core:mongodb')).toBe(true);
    const svg=await p.evaluate(()=>window.ZeltraAI.exportSVG());
    expect(svg).toContain('MongoDB');expect(svg).toContain('viewBox=');
    const r=await tool('propose_diagram',{nodes:[{id:'studio_api',component:'FastAPI'},{id:'studio_cache',component:'Redis'},{id:'studio_db',component:'PostgreSQL'}],edges:[{from:'studio_api',to:'studio_cache',label:'cache'},{from:'studio_api',to:'studio_db',label:'SQL'}],layout:'automatic',reason:'Test semantic graph'});
    expect(r.status).toBe(200);
    await expect.poll(async()=>(await read()).nodes.find(n=>n.id==='studio_db')?.component?.id).toBe('core:postgresql');
    await expect.poll(()=>p.evaluate(()=>window.ZeltraAI.getBoard().nodes.find(n=>n.id==='studio_db')?.diff?.state)).toBe('added');
    expect((await tool('resolve_diff',{all:true,decision:'accept'})).status).toBe(403);
    await p.locator('#btn-accept-all').click();
    await expect.poll(async()=>(await read()).nodes.find(n=>n.id==='studio_db')?.diff?.state).toBe('committed');
    await p.locator('[data-library-tab="templates"]').click();
    await expect(p.locator('[data-template-id="microservices"]')).toBeVisible();
    await p.locator('[data-template-id="microservices"]').click();
    await expect.poll(async()=>(await read()).nodes.length).toBe(11);
    await p.locator('[data-library-tab="components"]').click();
    await p.locator('#component-query').fill('kubernetes');
    await expect(p.locator('[data-component-id="core:kubernetes"]')).toBeVisible();
    await p.screenshot({path:testInfo.outputPath('zeltra-studio.png')});
    expect(errors).toEqual([]);
  }finally{await c.close();}
});


test('connector review, contextual insertion and preinstalled native assets',async({browser})=>{
  test.setTimeout(150000);
  const c=await browser.newContext({viewport:{width:1440,height:900}});
  try{
    const p=await c.newPage();await p.goto(url);await live(p);
    await p.evaluate(()=>window.ZeltraAI.setBoard({schemaVersion:'1.0',boardId:'hardening-test',nodes:[{id:'api',x:0,y:0,w:220,h:88,label:'FastAPI'},{id:'db',x:400,y:0,w:220,h:88,label:'MongoDB'}],edges:[{id:'connector',from:'api',to:'db',label:'SQL'}],history:[],spatialPrompts:[]}));
    await expect.poll(async()=>(await read()).boardId).toBe('hardening-test');
    const edit=await tool('propose_diagram_diff',{editEdges:[{id:'connector',updates:{label:'Read/write',fromPort:'south',toPort:'north',routing:'elbow'}}]});
    expect(edit.status).toBe(200);
    await expect.poll(()=>p.evaluate(()=>window.ZeltraAI.getBoard().edges[0]?.diff.state)).toBe('modified');
    await p.locator('#btn-accept-all').click();
    await expect.poll(async()=>(await read()).edges[0]?.label).toBe('Read/write');
    await expect.poll(async()=>(await read()).edges[0]?.diff.state).toBe('committed');
    const suggestions=await tool('suggest_components',{nodeId:'api'});expect(suggestions.status).toBe(200);
    expect(JSON.parse(suggestions.body.text).items.some(x=>x.component.id==='core:queue')).toBeTruthy();
    expect((await tool('propose_diagram_diff',{deleteEdgeIds:['connector']})).status).toBe(200);
    await expect.poll(()=>p.evaluate(()=>window.ZeltraAI.getBoard().edges[0]?.diff.state)).toBe('deleted');
    await p.locator('#btn-accept-all').click();
    await expect.poll(async()=>(await read()).edges.length).toBe(0);
    const s=await session(),unauthorized=await fetch(url+'/api/asset-job',{method:'POST',headers:{Authorization:'Bearer '+s.token,'Content-Type':'application/json'},body:JSON.stringify({action:'install',target:'lucide'})});
    expect(unauthorized.status).toBe(403);
    expect(await p.evaluate(()=>window.ZeltraAI.version)).toMatch(/^\d+\.\d+\.\d+/);
    if(!await p.locator('#component-library').isVisible())await p.locator('[data-studio-view="components"]').click();
    // Exercise the accessible picker, independent of canvas dimensions.
    await expect(p.locator('#component-suggestion-target option[value="api"]')).toHaveCount(1);
    await p.locator('#component-suggestion-target').selectOption('api');
    const suggest=p.locator('[data-suggestion-id="core:queue"]');
    await expect(suggest).toBeVisible();
    await suggest.click();
    await expect.poll(async()=>(await read()).nodes.some(n=>n.component?.id==='core:queue'&&n.diff?.state==='added')).toBe(true);
    await p.locator('#btn-accept-all').click();
    await expect.poll(async()=>(await read()).nodes.some(n=>n.component?.id==='core:queue'&&n.diff?.state==='committed')).toBe(true);
    await p.locator('[data-library-tab="packs"]').click();
    await p.locator('#component-query').fill('lucide');
    await expect(p.locator('[data-native-pack="lucide"]')).toHaveText('Included');
    await expect(p.locator('[data-pack-install="lucide"]')).toHaveCount(0);
    await expect(p.locator('[data-pack-install="all"]')).toHaveCount(0);
    // Browser authorization rejects unknown pack even with UI token.
    const invalid=await p.evaluate(async()=>{const s=await (await fetch('/api/session')).json();const r=await fetch('/api/asset-job',{method:'POST',headers:{Authorization:'Bearer '+s.token,'Content-Type':'application/json'},body:JSON.stringify({action:'install',target:'unknown-pack'})});return r.status;});
    expect(invalid).toBe(400);
    const packs=await tool('list_component_packs',{});expect(packs.status).toBe(200);const native=JSON.parse(packs.body.text);expect(native.nativeStorage).toBe('compressed');expect(native.nativeCollections).toBe(296);expect(native.nativeTotal).toBe(590479);
    const preinstalled=await tool('get_component',{id:'lucide:database'});expect(preinstalled.status).toBe(200);expect(JSON.parse(preinstalled.body.text).component.id).toBe('lucide:database');
    await p.locator('[data-library-tab="components"]').click();
    await p.locator('#component-pack-filter').selectOption('lucide');await p.locator('#component-query').fill('database');
    await expect(p.locator('[data-component-id="lucide:database"]')).toBeVisible({timeout:30000});
    expect(fs.existsSync(path.join(dir,'assets'))).toBe(false);
  }finally{await c.close();}
});


test('professional reference diagram renders and exports clean light/dark native art',async({browser},testInfo)=>{
  test.setTimeout(60000);
  const c=await browser.newContext({viewport:{width:1600,height:1000}});
  try{
    const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
    await p.goto(url);await live(p);
    await p.evaluate(()=>window.ZeltraAI.setBoard({schemaVersion:'1.0',boardId:'professional-reference',title:'Assistant experience',nodes:[],edges:[],history:[],spatialPrompts:[]}));
    await expect.poll(async()=>(await read()).boardId).toBe('professional-reference');
    const result=await tool('propose_diagram',assistantIntro);expect(result.status,JSON.stringify(result.body)).toBe(200);
    const info=JSON.parse(result.body.text);expect(info.added.length).toBe(8);
    expect(info.quality.issues.filter(x=>['overlap','text-overflow','small-text'].includes(x.type))).toEqual([]);
    await expect.poll(()=>p.evaluate(()=>window.ZeltraAI.getBoard().nodes.length)).toBe(8);
    expect((await tool('resolve_diff',{all:true,decision:'accept'})).status).toBe(403);
    await p.locator('#btn-accept-all').click();
    await expect.poll(async()=>(await read()).nodes.every(n=>n.diff.state==='committed')).toBe(true);
    const svg=await p.evaluate(()=>window.ZeltraAI.exportSVG({theme:'light'}));
    expect(svg).toContain('ME, HERE TO HELP');expect(svg).toContain('data-zeltra-presentation="card"');expect(svg).not.toContain('…');
    fs.writeFileSync(testInfo.outputPath('professional-reference.svg'),svg);
    const png=await p.evaluate(()=>window.ZeltraAI.exportPNG({theme:'light'}));
    expect(png).toMatch(/^data:image\/png;base64,/);
    fs.writeFileSync(testInfo.outputPath('professional-reference.png'),Buffer.from(png.split(',')[1],'base64'));
    // The same board can also be rendered with dark presentation cards.
    await p.evaluate(()=>{const d=window.ZeltraAI.getBoard();d.nodes.forEach(n=>{n.style.theme='dark';});window.ZeltraAI.setBoard(d);});
    await expect.poll(async()=>(await read()).nodes.every(n=>n.style.theme==='dark')).toBe(true);
    const dark=await p.evaluate(()=>window.ZeltraAI.exportPNG({theme:'dark'}));
    fs.writeFileSync(testInfo.outputPath('professional-dark.png'),Buffer.from(dark.split(',')[1],'base64'));
    if(await p.locator('#component-library').isVisible())await p.locator('#component-close').click();
    await p.screenshot({path:testInfo.outputPath('professional-studio.png')});
    expect(errors).toEqual([]);
  }finally{await c.close();}
});


test('live project plan syncs directly on canvas with dependency checks and Plans rail focus',async({browser},testInfo)=>{
  test.setTimeout(90000);
  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  try{
    const p=await context.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));
    await p.goto(url);await live(p);
    await p.evaluate(()=>window.ZeltraAI.setBoard({schemaVersion:'1.0',boardId:'live-project-test',title:'Live project',nodes:[],edges:[],history:[],spatialPrompts:[]}));
    await expect.poll(async()=>(await read()).boardId).toBe('live-project-test');
    const spec={"planId":"app-release","title":"Launch a production app","description":"Implement, test and release an app with verifiable milestones.","phases":[{"id":"foundation","title":"Foundation","tasks":[{"id":"api","title":"Build backend API","acceptance":"Unit tests pass","assignee":"Backend agent"},{"id":"ui","title":"Build frontend","acceptance":"Browser tests pass","dependsOn":["api"],"assignee":"Frontend agent"}]},{"id":"verification","title":"Verification","tasks":[{"id":"release","title":"Ship release","acceptance":"CI passes","dependsOn":["ui"]}]}]};
    const proposal=await tool('propose_project_plan',spec);expect(proposal.status).toBe(200);
    const planId=JSON.parse(proposal.body.text).planId,taskId='plan:app-release:task:api',uiId='plan:app-release:task:ui';
    const shown=await tool('show_workspace',{planId,view:'plan'});expect(shown.status).toBe(200);
    const snapshot=JSON.parse(shown.body.text);
    expect(snapshot.plan.total).toBe(3);expect(snapshot.plan.active).toBe(false);
    expect(snapshot.localUrl).toContain('http://127.0.0.1:'+port+'/?planId=');
    expect(snapshot.localUrl).not.toContain('workspace.html');

    // Cannot update status before human accepts the plan on the canvas
    expect((await tool('update_task_status',{taskId,status:'done',expectedVersion:0,evidence:'Test result'})).status).toBe(400);
    await expect.poll(()=>p.evaluate(()=>window.ZeltraAI.getBoard().nodes.some(n=>n.workflow?.type==='plan'))).toBe(true);
    await p.locator('#btn-accept-all').click();
    await expect.poll(async()=>(await read()).nodes.every(n=>n.diff.state==='committed')).toBe(true);

    // Downstream dependency cannot complete before prerequisite
    expect((await tool('update_task_status',{taskId:uiId,status:'done',expectedVersion:0,evidence:'Premature'})).status).toBe(400);
    const mark=await tool('update_task_status',{taskId,status:'done',expectedVersion:0,evidence:'API suite: 42 tests passed',agentId:'backend'});
    expect(mark.status).toBe(200);
    await expect.poll(()=>p.evaluate(id=>window.ZeltraAI.getBoard().nodes.find(n=>n.id===id)?.workflow.status,taskId)).toBe('done');

    // Plans rail button stays directly on the canvas and focuses the plan cards
    await p.locator('#studio-workspace').click();
    const exported=await tool('export_project_plan',{planId,format:'markdown'});
    expect(exported.status).toBe(200);expect(exported.body.text).toContain('- [x]');

    // Separate /workspace.html page is gone (canvas-only!)
    expect((await p.request.get(url+'/workspace.html')).status()).toBe(404);
    await p.screenshot({path:testInfo.outputPath('canvas-live-plan.png')});
    expect(errors).toEqual([]);
  }finally{await context.close();}
});

// Live cursor presence stress coverage; run in the existing browser CI job.
const cursorStressRoot=fileURLToPath(new URL('../packages',import.meta.url));
for(const count of [8,32,64])test('cursor lifecycle stress: '+count+' agents',async({browser},info)=>{
  test.setTimeout(100000);
  const bridge=createBridge({port:0,root:cursorStressRoot,stateFile:':memory:',makeDocument:buildShowcaseDocument,validate:validateDocument,runTool:()=>{throw Error('unexpected tool');}});
  const c1=await browser.newContext(),c2=await browser.newContext();
  const errors=[];
  try{
    const s=await bridge.start(),url='http://127.0.0.1:'+s.port;
    const p=await c1.newPage(),q=await c2.newPage();
    for(const page of [p,q])page.on('pageerror',e=>errors.push(e.message));
    const live=page=>expect(page.locator('#mcp-text')).toHaveText('MCP Live',{timeout:20000});
    const presence=page=>page.evaluate(()=>window.ZeltraAI.getLiveCursors());
    const size=async(page,n)=>{
      await expect.poll(async()=> (await presence(page)).length).toBe(n);
      await expect(page.locator('#drawer-toggle span:last-child')).toHaveText(n===1?'1 AI Agent Live':n+' AI Agents Live');
    };
    const board=()=>fetch(url+'/api/board',{headers:{Authorization:'Bearer '+s.token}}).then(r=>r.json());
    const before=await board();
    const ids=Array.from({length:count},(_,i)=>'stress-'+i);
    const move=(id,i,extra={})=>bridge.call('move_agent_cursor',{agentId:id,x:i*17-200,y:i*9-100,role:'Agent '+i,color:'#0ea5e9',...extra});
    await p.goto(url);await live(p);await size(p,0);
    const browserBefore=await p.evaluate(()=>window.ZeltraAI.getBoard());
    for(let i=0;i<count;i++)move(ids[i],i);
    await size(p,count);
    await q.goto(url);await live(q);await size(q,count);
    const t0=Date.now();
    for(let round=0;round<8;round++){
      for(let i=0;i<count;i++)move(ids[i],i+round,{label:'round '+round});
      await sleep(35);
    }
    for(const page of [p,q])await expect.poll(async()=> (await presence(page)).filter(c=>c.label==='round 7').length).toBe(count);
    const burstMs=Date.now()-t0;
    expect((await presence(p)).every(c=>c.trailLength<=36)).toBe(true);
    await p.screenshot({path:info.outputPath('cursor-stress-'+count+'.png')});
    if(count===64){
      move(ids[0],0);move('overflow-agent',1);
      await expect.poll(async()=> (await presence(p)).some(c=>c.agentId==='overflow-agent')).toBe(true);
      await size(p,64);await size(q,64);
      expect((await presence(p)).some(c=>c.agentId===ids[1])).toBe(false);
      expect((await presence(p)).map(c=>c.agentId).sort()).toEqual((await presence(q)).map(c=>c.agentId).sort());
    }
    // Live movement while historical playback is running must not change the board.
    await p.evaluate(()=>window.ZeltraAI.replay());
    move(ids[count-1],100,{label:'during replay'});
    await expect.poll(async()=> (await presence(p)).some(c=>c.label==='during replay')).toBe(true);
    expect(await p.evaluate(()=>window.ZeltraAI.getBoard())).toEqual(browserBefore);
    // An actual offline/reconnect while dismissal happens.
    await c2.setOffline(true);
    for(const c of await presence(p))move(c.agentId,0,{active:false});
    await size(p,0);
    await c2.setOffline(false);
    await q.reload();await live(q);await size(q,0);
    for(let i=0;i<count;i++)move(ids[i],i);
    await size(p,count);await size(q,count);
    // Real server and browser TTL, without mocked timers.
    const expiryStart=Date.now();
    await expect.poll(async()=> (await presence(p)).length,{timeout:40000,intervals:[500,1000]}).toBe(0);
    await size(p,0);await size(q,0);
    const expiryMs=Date.now()-expiryStart;
    expect(await board()).toEqual(before);
    expect(await p.evaluate(()=>window.ZeltraAI.getBoard())).toEqual(browserBefore);
    expect(errors).toEqual([]);
    console.log(JSON.stringify({agents:count,movementEvents:count*8,burstMs,expiryMs,remaining:0,pageErrors:errors.length,boardUnchanged:true}));
  }finally{await c1.close();await c2.close();bridge.close();}
});
