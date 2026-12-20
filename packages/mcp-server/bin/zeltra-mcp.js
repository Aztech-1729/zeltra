#!/usr/bin/env node
// Zeltra local MCP CLI: all processes share a single loopback bridge.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createBridge, discoverBridge } from './bridge.js';
import { runGitCommand } from './git.js';
import { repositoryArchitecture,buildArchitectureProposal } from './architecture.js';
import {WORKSPACE_TOOLS,createWorkspaceView,launchWorkspace,workspaceToolResult} from './workspace.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, '..');
const VERSION = JSON.parse(fs.readFileSync(path.join(pkgRoot,'package.json'),'utf8')).version;
if(process.argv.includes('--version')){console.log(VERSION);process.exit(0);}
const vendorRoot = path.join(pkgRoot, 'vendor');
const isBundled = fs.existsSync(path.join(vendorRoot, 'engine/index.js'));
const PACKAGES_ROOT = isBundled ? vendorRoot : path.resolve(pkgRoot, '..');
const rawPort = process.env.ZELTRA_PORT;
const PORT = rawPort === undefined ? 4477 : (/^\d+$/.test(rawPort) ? Number(rawPort) : NaN);
const SERVE_MODE = process.argv.includes('--serve');
if (!Number.isInteger(PORT) || PORT < 0 || PORT > 65535) throw new Error('Invalid ZELTRA_PORT');
const engineMod = await import(isBundled ? '../vendor/engine/index.js' : '../../engine/index.js');
const schemaMod = await import(isBundled ? '../vendor/schema/index.js' : '../../schema/index.js');
const registryMod=await import(isBundled?'../vendor/components/registry.js':'../../components/registry.js');
const componentMod=await import(isBundled?'../vendor/components/mcp.js':'../../components/mcp.js');
const professionalMod=await import(isBundled?'../vendor/components/professional.js':'../../components/professional.js');
const workflowMod=await import(isBundled?'../vendor/components/workflow.js':'../../components/workflow.js');
const workspaceView=createWorkspaceView(workflowMod,engineMod);
const diagramMod=await import(isBundled?'../vendor/components/diagram.js':'../../components/diagram.js');
if(isBundled&&process.env.ZELTRA_TEST_MINIMAL_ASSETS!=='1'&&!fs.existsSync(path.join(vendorRoot,'components','native-assets.zasset')))throw Error('Installed Zeltra package is missing its native component archive; reinstall Zeltra.');
const registry=registryMod.createRegistry();
const {createPackJobs}=await import('./pack-jobs.js');
const {buildShowcaseDocument, exportToSVG, proposeAddEdge, proposeAddNode, proposeDeleteNode, proposeEditNode} = engineMod;

// MCP Tool Definitions
const TOOLS = [
  ...componentMod.COMPONENT_TOOLS,
  ...WORKSPACE_TOOLS,
  {
    name: 'get_board',
    description: 'Read the full .zeltra.json document (nodes, edges, agents, pending diffs, spatialPrompts).',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_circled_context',
    description: 'Return pending Circle-to-Edit spatial prompts and the exact nodes enclosed by the user.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'propose_diagram_diff',
    description: 'Propose incremental visual diffs. For full professional diagrams prefer propose_diagram (title, subtitle, semantic cards, layout, quality audit). New nodes default to professional styling; use design: sketch for legacy hand-drawn output.',
    inputSchema: {
      type: 'object',
      properties: {
        agentId: { type: 'string', description: 'e.g. agt_planner, agt_arch, agt_reviewer' },
        diffGroupId: { type: 'string' },
        expectedRevision:{type:'integer',minimum:0},
        expectedStoreId:{type:'string'},
        design: {type:'string',enum:['professional','sketch']},
        theme: {type:'string',enum:['auto','light','dark']},
        layout: {type:'string',enum:['automatic','manual']},
        addNodes: { type: 'array', items: { type: 'object' } },
        editNodes: { type: 'array', items: { type: 'object' } },
        deleteNodeIds: { type: 'array', items: { type: 'string' } },
        addEdges: { type: 'array', items: { type: 'object' } },
        editEdges: { type: 'array', items: { type: 'object', properties:{id:{type:'string'},updates:{type:'object'}},required:['id','updates'] } },
        deleteEdgeIds: { type: 'array', items: { type: 'string' } },
        reason: { type: 'string' },
      },
    },
  },
  {
    name: 'move_agent_cursor',
    description: 'Broadcast live named AI cursor movement to connected browser boards. Any AI agent can pass its own agentId, custom role, hex color, and status label to create its own live cursor dynamically (pass active:false to dismiss).',
    inputSchema: {
      type: 'object',
      required: ['agentId', 'x', 'y'],
      properties: {
        agentId: { type: 'string', description: 'Any unique agent ID (e.g. agt_sec, claude-code, cursor_ui)' },
        x: { type: 'number' },
        y: { type: 'number' },
        role: { type: 'string', description: 'Optional custom display name (up to 32 chars, e.g. Security Auditor)' },
        color: { type: 'string', description: 'Optional safe hex color (e.g. #f43f5e, #06b6d4, #facc15)' },
        label: { type: 'string', description: 'Optional live status text shown on the cursor pill (up to 40 chars)' },
        active: { type: 'boolean', description: 'Set false to hide/dismiss this cursor' },
      },
    },
  },
  {
    name: 'resolve_diff',
    description: 'Review status only. Acceptance and rejection require a human in the Zeltra board UI.',
    inputSchema: {
      type: 'object',
      required: ['decision'],
      properties: {
        targetId: { type: 'string' },
        decision: { type: 'string', enum: ['accept', 'reject'] },
        all: { type: 'boolean' },
      },
    },
  },
  {
    name: 'export_board',
    description: 'Export the current board as .zeltra.json or crisp SVG vector markup.',
    inputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['json', 'svg'] },
        theme:{type:'string',enum:['light','dark']},
        showDiff:{type:'boolean',description:'Include review overlays and deleted elements; default false for clean preview'},
      },
    },
  },
];

function handleToolCall(doc, name, args = {}) {
  if(name==='propose_project_plan'){
    const plan=workflowMod.compileProjectPlan(args,doc),opts={agentId:args.agentId||'agt_planner',reason:args.reason||'Project plan proposed by agent',diffGroupId:plan.planId};
    for(const n of plan.nodes)proposeAddNode(doc,n,opts);
    return JSON.stringify({ok:true,planId:plan.planId,taskCount:plan.taskCount,phaseCount:plan.phaseCount,added:plan.nodes.map(n=>n.id),reviewRequired:true,next:'Call show_workspace with this planId; wait for human approval before status updates.'});
  }
  if(name==='get_project_plan')return JSON.stringify(workflowMod.projectPlans(doc,args.planId));
  if(name==='export_project_plan'){
    if(typeof args.planId!=='string')throw Error('planId is required');
    const p=workflowMod.projectPlans(doc,args.planId);if(args.format===undefined||args.format==='markdown')return workflowMod.projectPlanMarkdown(p);if(args.format==='json')return JSON.stringify(p,null,2);throw Error('Invalid plan export format');
  }
  if(name==='update_task_status')return JSON.stringify(workflowMod.updateTaskStatus(doc,args));
  if(componentMod.COMPONENT_TOOLS.some(t=>t.name===name))return componentMod.handleComponentTool(doc,name,args,registry,engineMod);
  if (name === 'get_board') {
    return JSON.stringify(doc, null, 2);
  }
  if (name === 'get_circled_context') {
    const prompts = (doc.spatialPrompts || []).filter((p) => p.status === 'pending');
    const enriched = prompts.map((p) => ({
      ...p,
      targetNodes: doc.nodes.filter((n) => p.targetIds.includes(n.id)),
    }));
    return JSON.stringify(enriched, null, 2);
  }
  if (name === 'propose_diagram_diff') {
    for (const key of ['addNodes','editNodes','deleteNodeIds','addEdges','editEdges','deleteEdgeIds']) if (args[key] !== undefined && (!Array.isArray(args[key]) || args[key].length > 1000)) throw new Error('Invalid proposal array: '+key);
    // An agent may not cancel, modify or resolve another outstanding proposal.
    // Humans must review pending changes before a later proposal edits them.
    for (const id of [...(args.editNodes||[]).map(n=>n.id), ...(args.deleteNodeIds||[])]) {
      const existing=doc.nodes.find(n=>n.id===id);
      if (!existing) throw new Error('Unknown node: '+id);
      if(existing.diff?.state!=='committed') throw new Error('Human review required before changing pending item: '+id);
    }
    const edgeIds=[...(args.editEdges||[]).map(e=>e.id),...(args.deleteEdgeIds||[])];
    if(new Set(edgeIds).size!==edgeIds.length)throw Error('Duplicate connector edit or deletion');
    for(const id of edgeIds){const e=doc.edges.find(e=>e.id===id);if(!e||e.diff?.state!=='committed')throw Error('Unknown or pending connector: '+id);}
    const opts = {
      agentId: args.agentId || 'agt_arch',
      reason: args.reason || 'Proposed by AI agent',
      diffGroupId: args.diffGroupId || `pr_${Date.now().toString(36)}`,
    };
    const design=args.design||'professional',theme=args.theme||'auto';
    if(!['professional','sketch'].includes(design)||!['auto','light','dark'].includes(theme))throw Error('Invalid diagram design or theme');
    const batch=args.addNodes||[],links=args.addEdges||[];
    // A standalone multi-node agent graph gets a professional layout by
    // default, even if an older client supplies sketch-era coordinates.
    const standalone=batch.length>=2&&links.length>0&&links.every(e=>batch.some(n=>n.id===e.from)&&batch.some(n=>n.id===e.to))&&!['editNodes','deleteNodeIds','editEdges','deleteEdgeIds'].some(k=>args[k]?.length);
    if(standalone&&design==='professional'&&args.layout!=='manual'){
      const graph=diagramMod.compileDiagram({nodes:batch,edges:links,design,theme},{registry,existing:doc});
      const added=graph.nodes.map(n=>proposeAddNode(doc,n,opts).id),edges=graph.edges.map(e=>proposeAddEdge(doc,e,opts).id);
      return JSON.stringify({ok:true,added,edited:[],deleted:[],edges,editedEdges:[],deletedEdges:[],quality:graph.quality,layout:graph.layout,reviewRequired:true});
    }
    const added = batch.map((n) => proposeAddNode(doc, diagramMod.materializeNode(n,registry,{design,theme}), opts).id);
    const edited = (args.editNodes || []).map((u) => proposeEditNode(doc, u.id, componentMod.materializeUpdates(u.updates || Object.fromEntries(Object.entries(u).filter(([key]) => key !== 'id')),registry), opts)?.id).filter(Boolean);
    const deleted = (args.deleteNodeIds || []).map((id) => proposeDeleteNode(doc, id, opts)?.id).filter(Boolean);
    const edges = (args.addEdges || []).map((e) => proposeAddEdge(doc, professionalMod.professionalEdge(e,{design}), opts).id);
    const editedEdges=(args.editEdges||[]).map(e=>engineMod.proposeEditEdge(doc,e.id,e.updates,opts).id);
    const deletedEdges=(args.deleteEdgeIds||[]).map(id=>engineMod.proposeDeleteEdge(doc,id,opts).id);
    return JSON.stringify({ ok: true, added, edited, deleted, edges, editedEdges, deletedEdges });
  }
  if (name === 'move_agent_cursor') {
    const ag = doc.agents.find((a) => a.id === args.agentId);
    if (!ag) throw new Error('Unknown agent');
    if (![args.x,args.y].every(v=>Number.isFinite(v)&&Math.abs(v)<=1e6)) throw new Error('Invalid cursor coordinates');
    ag.cursor = { x: args.x, y: args.y, active: true };
    return JSON.stringify({ ok: true });
  }
  if (name === 'resolve_diff') {
    throw new Error('Human review required: approve or reject changes in the Zeltra board UI.');
  }
  if (name === 'export_board') {
    if (args.format === 'svg') return exportToSVG(doc, { isDark: args.theme==='dark',showDiff:args.showDiff===true });
    return JSON.stringify(doc, null, 2);
  }
  throw new Error(`Unknown tool: ${name}`);
}


let bridge, session;
async function connect() {
  const candidate = createBridge({port:PORT, root:PACKAGES_ROOT, makeDocument:buildShowcaseDocument,
    validate:schemaMod.validateDocument, runTool:handleToolCall, stateFile:process.env.ZELTRA_STATE_FILE, catalog:registry, version:VERSION, workspaceView,launchWorkspace,humanTaskUpdate:(doc,args)=>workflowMod.updateTaskStatus(doc,args,{actor:'human'}), packJobs:createPackJobs({cli:fileURLToPath(import.meta.url),targets:registry.packs().available.filter(p=>p.eligible&&!p.bundled).map(p=>p.id)})});
  try {
    session = await candidate.start();
    bridge = candidate;
  } catch (err) {
    if (err.code !== 'EADDRINUSE' || PORT === 0) throw err;
    // Another Zeltra process won the bind race; wait for its session endpoint.
    let last;
    for (let i=0;i<20;i++) {
      try { session=await discoverBridge(PORT); return; }
      catch (e) { if(e.code==='ZELTRA_INCOMPATIBLE')throw e; last=e; await new Promise(r=>setTimeout(r,100)); }
    }
    throw new Error('Port '+PORT+' is occupied by an unavailable or incompatible bridge: '+last?.message);
  }
}
// A normal stdio client does not own the long-lived bridge. Start a detached
// child if needed, then rediscover it before every tool request. A port-zero
// smoke/test instance remains in-process and is closed on EOF.
async function ensureSession() {
  if (PORT===0) { if (!session) await connect(); return session; }
  try { return await discoverBridge(PORT); } catch(e) { if(e.code==='ZELTRA_INCOMPATIBLE')throw e; }
  const child=spawn(process.execPath,[fileURLToPath(import.meta.url),'--serve'],{
    detached:true,stdio:'ignore',windowsHide:true,env:process.env
  });
  let spawnError, exitCode = null;
  child.on('error',e=>{spawnError=e;});child.once('exit',code=>{exitCode=code ?? 1;});child.unref();
  for(let i=0;i<50;i++){
    if(spawnError)throw spawnError;
    if(exitCode!==null)throw new Error('Zeltra bridge exited immediately (code '+exitCode+'); run --serve to see errors.');
    try { return await discoverBridge(PORT); }
    catch(e) { if(e.code==='ZELTRA_INCOMPATIBLE')throw e; await new Promise(r=>setTimeout(r,100)); }
  }
  throw new Error('Unable to start or discover Zeltra. Check the port and state file; run --serve to see startup errors.');
}
const gitIndex=process.argv.indexOf('--git'),assetIndex=process.argv.indexOf('--assets');
if(assetIndex>=0){
  try{const installer=await import(isBundled?'../vendor/components/installer.js':'../../components/installer.js');process.exitCode=await installer.assetsCLI(process.argv.slice(assetIndex+1));}
  catch(err){console.error(err.message);process.exitCode=1;}
}else if(gitIndex>=0){
  try{
    const result=await runGitCommand(process.argv.slice(gitIndex+1),{
      validateDocument:schemaMod.validateDocument,mergeBoards:engineMod.mergeBoards,
      architecture:root=>repositoryArchitecture(root,schemaMod),
      syncArchitecture:async root=>{
        const s=await ensureSession(),base='http://127.0.0.1:'+s.port,headers={Authorization:'Bearer '+s.token,'Content-Type':'application/json'};
        const read=await fetch(base+'/api/board',{headers,signal:AbortSignal.timeout(5000)});
        if(!read.ok)throw Error('Cannot read shared board');
        const current=await read.json(),source=repositoryArchitecture(root,schemaMod);
        const next=buildArchitectureProposal(current.doc,source,root,professionalMod.professionalNode);
        if(!next.count)return {ok:true,scope:next.scope,changes:0,message:'Architecture already current'};
        const response=await fetch(base+'/api/tool',{method:'POST',headers,body:JSON.stringify({name:'propose_diagram_diff',args:{...next.proposal,expectedRevision:current.revision,expectedStoreId:current.storeId}}),signal:AbortSignal.timeout(10000)});
        const raw=await response.text();let result;try{result=JSON.parse(raw);}catch{throw Error('Bridge returned HTTP '+response.status+': '+raw.slice(0,120));}
        if(!response.ok)throw Error(result.error||'Architecture proposal failed');
        return {ok:true,scope:next.scope,changes:next.count,reviewRequired:true,boardUrl:base+'/'};
      },
      getBoard:async()=>{
        const s=await ensureSession();
        if(bridge)return JSON.parse(bridge.call('get_board'));
        const r=await fetch('http://127.0.0.1:'+s.port+'/api/board',{headers:{Authorization:'Bearer '+s.token},signal:AbortSignal.timeout(5000)});
        if(!r.ok)throw Error('Cannot read shared board');return (await r.json()).doc;
      }
    });process.exitCode=result;
  }catch(err){console.error(err.message);process.exitCode=1;}
  bridge?.close();
}else {
if(SERVE_MODE || PORT===0) await connect();
if (SERVE_MODE) {
  console.log('Zeltra '+(bridge?'listening':'already running')+' at http://127.0.0.1:'+session.port);
} else {
  const rl=readline.createInterface({input:process.stdin,crlfDelay:Infinity});
  const reply=(id,result)=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,result})+'\n');
  const fail=(id,code,message)=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,error:{code,message}})+'\n');
  let queue=Promise.resolve();
  async function tool(name,args) {
    if(name==='resolve_diff')throw new Error('Human review required in Zeltra UI');
    if (bridge) return bridge.call(name,args);
    session=await ensureSession();
    // Do not retry unknown-outcome writes; the caller can inspect get_board.
    const response=await fetch('http://127.0.0.1:'+session.port+'/api/tool',{
      method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+session.token},
      body:JSON.stringify({name,args}),signal:AbortSignal.timeout(10000)
    });
    const raw=await response.text();let result;try{result=JSON.parse(raw);}catch{throw new Error('Bridge returned HTTP '+response.status+': '+raw.slice(0,120));}
    if (!response.ok) throw new Error(result.error || 'Shared bridge request failed');
    return result.text;
  }
  rl.on('line',raw=>{
    queue=queue.then(async()=>{
      let msg;
      try { msg=JSON.parse(raw.replace(/^\uFEFF/,'')); } catch { return fail(null,-32700,'Parse error'); }
      if (!msg || msg.jsonrpc!=='2.0' || typeof msg.method!=='string') return fail(msg?.id??null,-32600,'Invalid request');
      const {id,method,params}=msg;
      if (id===undefined) return;
      try {
        if (method==='initialize') {
          const requested=params?.protocolVersion;
          reply(id,{protocolVersion:['2024-11-05','2025-03-26','2025-06-18','2025-11-25'].includes(requested)?requested:'2024-11-05',serverInfo:{name:'zeltra-mcp',version:VERSION},capabilities:{tools:{}},instructions:'Everything lives directly on the live Zeltra canvas (http://127.0.0.1:'+(session?.port||PORT||4477)+'/). For project plans use propose_project_plan, then show_workspace with openBrowser=true (reuses any open canvas window or launches a floating Chromium/Chrome/Edge app window). Update accepted tasks via update_task_status with real evidence and expectedVersion. For diagrams use propose_diagram and validate_diagram. Human review is required for structural changes.'});
        }
        else if(method==='resources/list')reply(id,{resources:[]});
        else if(method==='resources/read')fail(id,-32602,'Unknown resource');
        else if (method==='ping') reply(id,{});
        else if (method==='tools/list') reply(id,{tools:TOOLS});
        else if (method==='tools/call') {
          if (!TOOLS.some(t=>t.name===params?.name)) return fail(id,-32602,'Unknown tool');
          try { const text=await tool(params.name,params.arguments??{});reply(id,params.name==='show_workspace'?workspaceToolResult(text):{content:[{type:'text',text}]}); }
          catch (err) { reply(id,{isError:true,content:[{type:'text',text:err.message}]}); }
        } else fail(id,-32601,'Method not found');
      } catch(err) { fail(id,-32603,err.message); }
    }).catch(err=>console.error(err.message));
  });
  rl.on('close',()=>{queue.finally(()=>{bridge?.close();});});
}

}
