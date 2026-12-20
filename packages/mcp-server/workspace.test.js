import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {fileURLToPath} from 'node:url';
import {WORKSPACE_TOOLS,WORKSPACE_URI,readWorkspaceResource,createWorkspaceView,launchWorkspace,workspaceToolResult} from './bin/workspace.js';
import {createDocument} from '../schema/index.js';
import * as workflow from '../components/workflow.js';
import * as engine from '../engine/index.js';
const root=fileURLToPath(new URL('..',import.meta.url));
test('MCP Apps resources and display payload preserve local read-only boundaries',()=>{
 const resource=readWorkspaceResource(root,WORKSPACE_URI);assert.equal(resource.mimeType,'text/html;profile=mcp-app');
 assert.match(resource.text,/ui\/initialize/);assert.match(resource.text,/tools\/call/);assert.ok(!resource.text.includes('src="/workspace-local.js"'));
 assert.throws(()=>readWorkspaceResource(root,'file:///etc/passwd'),/Unknown resource/);
 assert.equal(WORKSPACE_TOOLS.find(t=>t.name==='show_workspace')._meta.ui.resourceUri,WORKSPACE_URI);
 const view=createWorkspaceView(workflow,engine),state={doc:createDocument({nodes:[{id:'n',label:'Safe text'}]}),revision:2,storeId:'s'};
 const snapshot=view(state,{view:'board'},4477);assert.match(snapshot.svg,/<svg/);assert.match(snapshot.localUrl,/^http:\/\/127\.0\.0\.1:4477\/workspace\.html/);
 const result=workspaceToolResult(JSON.stringify(snapshot));assert.equal(result.structuredContent.revision,2);assert.equal(JSON.parse(result.content[0].text).svg,undefined);
});
test('workspace launch cannot navigate outside local workspace or pass shell input',()=>{
 let called;const mock=(cmd,args,opts)=>{called={cmd,args,opts};const p=new EventEmitter();p.unref=()=>{};return p;};
 assert.throws(()=>launchWorkspace(4477,'https://example.com',{spawnFn:mock}),/local Zeltra/);
 assert.throws(()=>launchWorkspace(4477,'/api/session',{spawnFn:mock}),/local Zeltra/);
 const r=launchWorkspace(4477,'/workspace.html?planId=plan%3Aone',{platform:'linux',spawnFn:mock});
 assert.equal(r.requested,true);assert.equal(called.cmd,'xdg-open');assert.equal(called.opts.shell,false);assert.deepEqual(called.args,['http://127.0.0.1:4477/workspace.html?planId=plan%3Aone']);
});
