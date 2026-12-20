import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {WORKSPACE_TOOLS,createWorkspaceView,launchWorkspace,workspaceToolResult} from './bin/workspace.js';
import {createDocument} from '../schema/index.js';
import * as workflow from '../components/workflow.js';
import * as engine from '../engine/index.js';

test('canvas-only show_workspace returns live loopback canvas URL and concise summary',()=>{
  assert.ok(WORKSPACE_TOOLS.some(t=>t.name==='show_workspace'));
  const view=createWorkspaceView(workflow,engine),state={doc:createDocument({nodes:[{id:'n',label:'Safe text'}]}),revision:2,storeId:'s'};
  const snapshot=view(state,{view:'board'},4477);
  assert.match(snapshot.svg,/<svg/);
  assert.equal(snapshot.localUrl,'http://127.0.0.1:4477/');
  assert.equal(snapshot.editorUrl,'http://127.0.0.1:4477/');
  assert.ok(!snapshot.localUrl.includes('workspace.html'));
  const result=workspaceToolResult(JSON.stringify(snapshot));
  assert.equal(result.structuredContent.revision,2);
  assert.equal(JSON.parse(result.content[0].text).svg,undefined);
});

test('launchWorkspace opens a floating app window strictly for local canvas root',()=>{
  let called;const mock=(cmd,args,opts)=>{called={cmd,args,opts};const p=new EventEmitter();p.unref=()=>{};return p;};
  assert.throws(()=>launchWorkspace(4477,'https://example.com',{spawnFn:mock}),/local Zeltra canvas/);
  assert.throws(()=>launchWorkspace(4477,'/workspace.html',{spawnFn:mock}),/local Zeltra canvas/);
  assert.throws(()=>launchWorkspace(4477,'/api/session',{spawnFn:mock}),/local Zeltra canvas/);
  const app=launchWorkspace(4477,'/?planId=plan%3Aone',{platform:'linux',spawnFn:mock,existsFn:p=>p==='/usr/bin/chromium'});
  assert.equal(app.requested,true);assert.equal(app.mode,'app-window');
  assert.equal(called.cmd,'/usr/bin/chromium');assert.equal(called.opts.shell,false);
  assert.deepEqual(called.args,['--app=http://127.0.0.1:4477/?planId=plan%3Aone','--window-size=1280,820','--new-window']);
  const fallback=launchWorkspace(4477,'/?planId=plan%3Aone',{platform:'linux',spawnFn:mock,existsFn:()=>false});
  assert.equal(fallback.requested,true);assert.equal(fallback.mode,'default');
  assert.equal(called.cmd,'xdg-open');assert.deepEqual(called.args,['http://127.0.0.1:4477/?planId=plan%3Aone']);
  const view=createWorkspaceView(workflow,engine);
  assert.throws(()=>view({doc:createDocument(),revision:0,storeId:'s'},{forceNewWindow:'yes'},4477),/Invalid forceNewWindow/);
});
