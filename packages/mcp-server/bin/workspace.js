// Canvas-only live workspace: plans, tasks, diagrams, diffs and replay
// all live directly inside the main Zeltra canvas at http://127.0.0.1:<port>/.
// Browser launch opens a sleek floating Chromium/Chrome/Edge --app window
// pointed strictly at the generated loopback canvas URL (no arbitrary URLs/shell).
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const str={type:'string'},integer={type:'integer',minimum:0},bool={type:'boolean'};
const status={type:'string',enum:['todo','in_progress','blocked','done']};
const view={type:'string',enum:['plan','board']};
const def=(name,description,properties,required=[])=>({name,description,inputSchema:{type:'object',properties,required}});
const task={type:'object',properties:{id:str,title:str,description:str,acceptance:str,assignee:str,dependsOn:{type:'array',items:str}},required:['id','title']};
export const WORKSPACE_TOOLS=[
 def('propose_project_plan','Create a complete editable project plan directly on the Zeltra canvas with phases, stable tasks, owners, acceptance criteria and dependencies. Structure requires human review. Then call show_workspace with openBrowser=true to show it live on screen in a floating canvas window.',{planId:str,title:str,description:str,agentId:str,reason:str,phases:{type:'array',items:{type:'object',properties:{id:str,title:str,description:str,tasks:{type:'array',items:task}},required:['id','title','tasks']}}},['planId','title','phases']),
 def('get_project_plan','Read current plan progress, per-task version, evidence and unmet dependencies. Omit planId to list plans.',{planId:str}),
 def('export_project_plan','Export an actual project plan as Markdown checklist or structured JSON, including statuses, dependencies and reported evidence.',{planId:str,format:{type:'string',enum:['markdown','json']}},['planId']),
 def('update_task_status','Report actual task progress on an accepted plan right on the canvas. Use expectedVersion from get_project_plan. Done or blocked requires evidence; cannot complete before dependencies. Does not run the task or approve diagram proposals.',{taskId:str,status,expectedVersion:integer,evidence:str,agentId:str},['taskId','status','expectedVersion']),
 def('show_workspace','Return the live Zeltra canvas URL and structured plan/board summary. Set openBrowser=true to focus an already-open canvas window or launch a sleek floating Chromium/Chrome/Edge app window if none is open.',{planId:str,view,theme:{type:'string',enum:['light','dark']},openBrowser:bool,forceNewWindow:bool})
];
export function createWorkspaceView(workflow,engine){
  return (state,args,port)=>{
    if(args.planId!==undefined&&typeof args.planId!=='string')throw Error('Invalid planId');
    if(args.view!==undefined&&!['plan','board'].includes(args.view))throw Error('Invalid workspace view');
    if(args.theme!==undefined&&!['light','dark'].includes(args.theme))throw Error('Invalid theme');
    if(args.openBrowser!==undefined&&typeof args.openBrowser!=='boolean')throw Error('Invalid openBrowser');
    if(args.forceNewWindow!==undefined&&typeof args.forceNewWindow!=='boolean')throw Error('Invalid forceNewWindow');
    const doc=state.doc,plans=workflow.projectPlans(doc),plan=args.planId!==undefined?workflow.projectPlans(doc,args.planId):plans.length?workflow.projectPlans(doc,plans[0].id):null;
    const view=args.view||(plan?'plan':'board'),theme=args.theme||'light';
    const params=new URLSearchParams();if(plan)params.set('planId',plan.id);
    const base='http://127.0.0.1:'+port;
    const localUrl=params.toString()?base+'/?'+params:base+'/';
    const result={kind:'zeltra-workspace',boardId:doc.boardId,boardTitle:doc.title,revision:state.revision,storeId:state.storeId,view,theme,plans,plan,localUrl,editorUrl:base+'/',pending:engine.countDiffStats(doc).total,elementCount:doc.nodes.length,edgeCount:doc.edges.length};
    if(view==='plan'&&plan)result.planMarkdown=workflow.projectPlanMarkdown(plan);
    if(view==='board'){
      // Keep tool results bounded; the full editable board is always available on the live canvas.
      if(doc.nodes.length>500||doc.edges.length>1500)result.previewNotice='Large board; open the local canvas for the complete view.';
      else{const svg=engine.exportToSVG(doc,{isDark:theme==='dark',showDiff:false});if(Buffer.byteLength(svg)<=2*1024*1024)result.svg=svg;else result.previewNotice='Preview exceeds 2 MiB; open the local canvas.';}
    }
    return result;
  };
}
function findAppBrowser(platform,exists=fs.existsSync){
  if(platform==='win32'){
    const roots=[process.env.LOCALAPPDATA,process.env.ProgramFiles,process.env['ProgramFiles(x86)']].filter(Boolean);
    const rels=[
      'Google\\Chrome\\Application\\chrome.exe',
      'Microsoft\\Edge\\Application\\msedge.exe',
      'BraveSoftware\\Brave-Browser\\Application\\brave.exe',
      'Chromium\\Application\\chrome.exe',
    ];
    for(const r of roots)for(const rel of rels){const full=path.join(r,rel);if(exists(full))return full;}
    return null;
  }
  if(platform==='darwin'){
    const apps=['/Applications/Google Chrome.app','/Applications/Chromium.app','/Applications/Microsoft Edge.app','/Applications/Brave Browser.app'];
    return apps.find(a=>exists(a))||null;
  }
  const bins=['/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/microsoft-edge','/snap/bin/chromium'];
  return bins.find(b=>exists(b))||null;
}
export function launchWorkspace(port,relative,{platform=process.platform,spawnFn=spawn,existsFn=fs.existsSync}={}){
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid workspace port');
  if(typeof relative!=='string')throw Error('Invalid workspace URL');
  const url=new URL(relative,'http://127.0.0.1:'+port);
  if(url.origin!=='http://127.0.0.1:'+port||url.pathname!=='/'||url.username||url.password||url.hash)throw Error('Only the local Zeltra canvas can be opened');
  if(process.env.ZELTRA_DISABLE_BROWSER_OPEN==='1')return {requested:false,message:'Local browser opening is disabled; use the URL.'};
  const appBrowser=findAppBrowser(platform,existsFn);
  const appArgs=['--app='+url.href,'--window-size=1280,820','--new-window'];
  let command,args,mode='default';
  if(appBrowser&&platform==='win32'){command=appBrowser;args=appArgs;mode='app-window';}
  else if(appBrowser&&platform==='darwin'){command='open';args=['-na',appBrowser,'--args',...appArgs];mode='app-window';}
  else if(appBrowser){command=appBrowser;args=appArgs;mode='app-window';}
  else if(platform==='win32'){command='rundll32.exe';args=['url.dll,FileProtocolHandler',url.href];}
  else if(platform==='darwin'){command='open';args=[url.href];}
  else{command='xdg-open';args=[url.href];}
  try{const p=spawnFn(command,args,{stdio:'ignore',windowsHide:true,detached:true,shell:false});p.on('error',()=>{});p.unref();return {requested:true,mode,message:mode==='app-window'?'Floating Zeltra canvas window launch requested.':'Local OS browser launch requested; canvas opened live.'};}catch{return {requested:false,message:'Unable to request local browser launch; open the URL.'};}
}
export function workspaceToolResult(text){
  const data=JSON.parse(text),{svg,planMarkdown,...summary}=data;
  return {content:[{type:'text',text:JSON.stringify(summary)}],structuredContent:data};
}
