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


test('live project workspace tracks agent and human completion across tabs; MCP App is host-driven',async({browser},testInfo)=>{
  test.setTimeout(90000);
  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  try{
    const p=await context.newPage();await p.goto(url);await live(p);
    await p.evaluate(()=>window.ZeltraAI.setBoard({schemaVersion:'1.0',boardId:'live-project-test',title:'Live project',nodes:[],edges:[],history:[],spatialPrompts:[]}));
    await expect.poll(async()=>(await read()).boardId).toBe('live-project-test');
    const spec={"planId":"app-release","title":"Launch a production app","description":"Implement, test and release an app with verifiable milestones.","phases":[{"id":"foundation","title":"Foundation","tasks":[{"id":"api","title":"Build backend API","acceptance":"Unit tests pass","assignee":"Backend agent"},{"id":"ui","title":"Build frontend","acceptance":"Browser tests pass","dependsOn":["api"],"assignee":"Frontend agent"}]},{"id":"verification","title":"Verification","tasks":[{"id":"release","title":"Ship release","acceptance":"CI passes","dependsOn":["ui"]}]}]};
    const proposal=await tool('propose_project_plan',spec);expect(proposal.status).toBe(200);
    const planId=JSON.parse(proposal.body.text).planId,taskId='plan:app-release:task:api',uiId='plan:app-release:task:ui';
    const shown=await tool('show_workspace',{planId,view:'plan'});expect(shown.status).toBe(200);
    const snapshot=JSON.parse(shown.body.text);expect(snapshot.plan.total).toBe(3);expect(snapshot.plan.active).toBe(false);
    const w=await context.newPage(),errors=[];w.on('pageerror',e=>errors.push(e.message));await w.goto(snapshot.localUrl);
    await expect(w.locator('#workspace-title')).toHaveText('Launch a production app');
    await expect(w.locator('#notice')).toContainText('awaiting human review');
    expect((await tool('update_task_status',{taskId,status:'done',expectedVersion:0,evidence:'Test result'})).status).toBe(400);
    await expect.poll(()=>p.evaluate(()=>window.ZeltraAI.getBoard().nodes.some(n=>n.workflow?.type==='plan'))).toBe(true);
    await p.locator('#btn-accept-all').click();await expect.poll(async()=>(await read()).nodes.every(n=>n.diff.state==='committed')).toBe(true);
    await expect(w.locator('#notice')).toBeHidden();
    expect((await tool('update_task_status',{taskId:uiId,status:'done',expectedVersion:0,evidence:'Premature'})).status).toBe(400);
    const mark=await tool('update_task_status',{taskId,status:'done',expectedVersion:0,evidence:'API suite: 42 tests passed',agentId:'backend'});expect(mark.status).toBe(200);
    await expect(w.locator('#percent')).toHaveText('33%');
    await expect(w.locator('[data-task-id="'+taskId+'"]')).toContainText('Agent-reported (backend): API suite: 42 tests passed');
    await expect.poll(()=>p.evaluate(id=>window.ZeltraAI.getBoard().nodes.find(n=>n.id===id)?.workflow.status,taskId)).toBe('done');
    await w.locator('[data-task-id="'+uiId+'"] .task-mark').click();
    await w.locator('#task-evidence').fill('Human verified browser output');
    await w.locator('#save-task').click();
    await expect(w.locator('#percent')).toHaveText('67%');
    await expect(w.locator('[data-task-id="'+uiId+'"]')).toContainText('Human update: Human verified browser output');
    const exported=await tool('export_project_plan',{planId,format:'markdown'});expect(exported.status).toBe(200);expect(exported.body.text).toContain('- [x]');
    const downloadPromise=w.waitForEvent('download');await w.locator('#download-plan').click();const download=await downloadPromise;expect(download.suggestedFilename()).toBe('plan-app-release.md');await download.saveAs(testInfo.outputPath('workspace-checklist.md'));
    await w.screenshot({path:testInfo.outputPath('workspace-checklist.png')});
    await w.locator('#view-board').click();await expect(w.locator('#board-image')).toBeVisible();
    await expect.poll(()=>w.locator('#board-image').evaluate(i=>i.naturalWidth)).toBeGreaterThan(0);
    await w.screenshot({path:testInfo.outputPath('workspace-diagram.png')});
    expect(errors).toEqual([]);
    // Real stdio resource + sandboxed host fixture. No localhost requests
    // from the iframe: all refreshes go through the simulated MCP host.
    const cli=spawn(process.execPath,['packages/mcp-server/bin/zeltra-mcp.js'],{env:{...process.env,ZELTRA_PORT:String(port)},stdio:['pipe','pipe','pipe']});
    let raw='';cli.stdout.on('data',b=>raw+=b);
    cli.stdin.end(JSON.stringify({jsonrpc:'2.0',id:1,method:'resources/read',params:{uri:'ui://zeltra/workspace.html'}})+'\n');
    await once(cli,'exit');const response=JSON.parse(raw.trim()).result.contents[0];
    expect(response.mimeType).toBe('text/html;profile=mcp-app');
    const host=await context.newPage();
    await host.goto('about:blank');
    await host.evaluate(({html,data})=>{
      document.body.replaceChildren();const frame=document.createElement('iframe');frame.id='app';frame.setAttribute('sandbox','allow-scripts');frame.style.cssText='width:100%;height:900px;border:0';
      window.addEventListener('message',e=>{if(e.source!==frame.contentWindow)return;const m=e.data;if(m.method==='ui/initialize'){frame.contentWindow.postMessage({jsonrpc:'2.0',id:m.id,result:{protocolVersion:'2026-01-26',hostContext:{theme:'light',availableDisplayModes:['inline','fullscreen'],displayMode:'inline'}}},'*');}else if(m.method==='ui/notifications/initialized'){frame.contentWindow.postMessage({jsonrpc:'2.0',method:'ui/notifications/tool-input',params:{arguments:{view:'plan',planId:data.plan.id}}},'*');frame.contentWindow.postMessage({jsonrpc:'2.0',method:'ui/notifications/tool-result',params:{structuredContent:data}},'*');}else if(m.method==='tools/call'){frame.contentWindow.postMessage({jsonrpc:'2.0',id:m.id,result:{structuredContent:data}},'*');}});
      frame.srcdoc=html;document.body.append(frame);
    },{html:response.text,data:JSON.parse((await tool('show_workspace',{planId,view:'plan'})).body.text)});
    const embedded=host.frameLocator('#app');await expect(embedded.locator('#percent')).toHaveText('67%');
    await expect(embedded.locator('#connection')).toHaveText('Live via MCP host');await expect(embedded.locator('.task-edit')).toHaveCount(0);
    await host.screenshot({path:testInfo.outputPath('workspace-mcp-app.png')});
  }finally{await context.close();}
});
