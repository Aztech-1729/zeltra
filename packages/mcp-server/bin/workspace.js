// Workspace presentation is a read-only projection of the native board.
// Browser launch only opens a generated loopback URL, never a user URL/shell.
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
export const WORKSPACE_URI='ui://zeltra/workspace.html';
export const WORKSPACE_MIME='text/html;profile=mcp-app';
const str={type:'string'},integer={type:'integer',minimum:0},bool={type:'boolean'};
const status={type:'string',enum:['todo','in_progress','blocked','done']};
const view={type:'string',enum:['plan','board']};
const def=(name,description,properties,required=[])=>({name,description,inputSchema:{type:'object',properties,required}});
const task={type:'object',properties:{id:str,title:str,description:str,acceptance:str,assignee:str,dependsOn:{type:'array',items:str}},required:['id','title']};
export const WORKSPACE_TOOLS=[
 def('propose_project_plan','Create a complete editable project plan with phases, stable tasks, owners, acceptance criteria and dependencies. Structure requires human review. Then call show_workspace to display it.',{planId:str,title:str,description:str,agentId:str,reason:str,phases:{type:'array',items:{type:'object',properties:{id:str,title:str,description:str,tasks:{type:'array',items:task}},required:['id','title','tasks']}}},['planId','title','phases']),
 def('get_project_plan','Read current plan progress, per-task version, evidence and unmet dependencies. Omit planId to list plans.',{planId:str}),
 def('export_project_plan','Export an actual project plan as Markdown checklist or structured JSON, including statuses, dependencies and reported evidence.',{planId:str,format:{type:'string',enum:['markdown','json']}},['planId']),
 def('update_task_status','Report actual task progress on an accepted plan. Use expectedVersion from get_project_plan. Done or blocked requires evidence; cannot complete before dependencies. Does not run the task or approve diagram proposals.',{taskId:str,status,expectedVersion:integer,evidence:str,agentId:str},['taskId','status','expectedVersion']),
 {...def('show_workspace','Display a live plan checklist or board preview in compatible MCP Apps hosts, or return a local browser URL. Set openBrowser=true only when the user wants a local screen/tab opened; the local OS handles it. Refresh does not open a tab.',{planId:str,view,theme:{type:'string',enum:['light','dark']},openBrowser:bool}),_meta:{ui:{resourceUri:WORKSPACE_URI,visibility:['model','app']}}}
];
export function createWorkspaceView(workflow,engine){
  return (state,args,port)=>{
    if(args.planId!==undefined&&typeof args.planId!=='string')throw Error('Invalid planId');
    if(args.view!==undefined&&!['plan','board'].includes(args.view))throw Error('Invalid workspace view');
    if(args.theme!==undefined&&!['light','dark'].includes(args.theme))throw Error('Invalid theme');
    if(args.openBrowser!==undefined&&typeof args.openBrowser!=='boolean')throw Error('Invalid openBrowser');
    const doc=state.doc,plans=workflow.projectPlans(doc),plan=args.planId?workflow.projectPlans(doc,args.planId):plans.length?workflow.projectPlans(doc,plans[0].id):null;
    const view=args.view||(plan?'plan':'board'),theme=args.theme||'light';
    const params=new URLSearchParams({view,theme});if(plan)params.set('planId',plan.id);
    const base='http://127.0.0.1:'+port;
    const result={kind:'zeltra-workspace',boardId:doc.boardId,boardTitle:doc.title,revision:state.revision,storeId:state.storeId,view,theme,plans,plan,localUrl:base+'/workspace.html?'+params,editorUrl:base+'/',pending:engine.countDiffStats(doc).total,elementCount:doc.nodes.length,edgeCount:doc.edges.length};
    if(view==='plan'&&plan)result.planMarkdown=workflow.projectPlanMarkdown(plan);
    if(view==='board'){
      // Keep tool results bounded; the full editable board is always available locally.
      if(doc.nodes.length>500||doc.edges.length>1500)result.previewNotice='Large board; open the local editor for the complete canvas.';
      else{const svg=engine.exportToSVG(doc,{isDark:theme==='dark',showDiff:false});if(Buffer.byteLength(svg)<=2*1024*1024)result.svg=svg;else result.previewNotice='Preview exceeds 2 MiB; open the local editor.';}
    }
    return result;
  };
}
export function launchWorkspace(port,relative,{platform=process.platform,spawnFn=spawn}={}){
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid workspace port');
  const url=new URL(relative,'http://127.0.0.1:'+port);
  if(url.origin!=='http://127.0.0.1:'+port||url.pathname!=='/workspace.html'||url.username||url.password)throw Error('Only the local Zeltra workspace can be opened');
  if(process.env.ZELTRA_DISABLE_BROWSER_OPEN==='1')return {requested:false,message:'Local browser opening is disabled; use the URL.'};
  const [command,args]=platform==='win32'?['rundll32.exe',['url.dll,FileProtocolHandler',url.href]]:platform==='darwin'?['open',[url.href]]:['xdg-open',[url.href]];
  try{const p=spawnFn(command,args,{stdio:'ignore',windowsHide:true,detached:true,shell:false});p.on('error',()=>{});p.unref();return {requested:true,message:'Local OS launch requested; tab visibility is not confirmed.'};}catch{return {requested:false,message:'Unable to request local browser launch; open the URL.'};}
}
export function workspaceResource(root){
  return {uri:WORKSPACE_URI,name:'Zeltra Live Workspace',description:'Live project checklist and diagram presentation',mimeType:WORKSPACE_MIME,_meta:{ui:{prefersBorder:true,csp:{connectDomains:[],resourceDomains:[],frameDomains:[],baseUriDomains:[]}}}};
}
export function readWorkspaceResource(root,uri){
  if(uri!==WORKSPACE_URI)throw Error('Unknown resource');
  const read=name=>fs.readFileSync(path.join(root,'web',name),'utf8');
  let html=read('workspace.html');
  html=html.replace('<link rel="stylesheet" href="/workspace.css">','<style>'+read('workspace.css')+'</style>');
  html=html.replace('<script defer src="/workspace-ui.js"></script>','<script>'+read('workspace-ui.js').replace(/<\/script/gi,'<\\/script')+'</script>');
  html=html.replace('<script defer src="/workspace-local.js"></script>','<script>'+read('workspace-mcp.js').replace(/<\/script/gi,'<\\/script')+'</script>');
  // The original template places scripts at the end of body, so inline
  // scripts execute after markup exists. No network or bridge token in iframe.
  return {...workspaceResource(root),text:html};
}
export function workspaceToolResult(text){
  const data=JSON.parse(text),{svg,planMarkdown,...summary}=data;
  // The agent gets a concise JSON fallback; UI receives the vector preview.
  return {content:[{type:'text',text:JSON.stringify(summary)}],structuredContent:data};
}
