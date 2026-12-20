import test from 'node:test';
import assert from 'node:assert/strict';
import {createDocument,validateDocument} from '../schema/index.js';
import {compileProjectPlan,projectPlans,updateTaskStatus,projectPlanMarkdown} from './workflow.js';
import {proposeAddNode,resolveAllDiffs,buildStateAtStep} from '../engine/diff.js';
import {mergeBoards} from '../engine/merge.js';
import {exportToSVG} from '../engine/exporter.js';
import {inspectDiagram} from './layout.js';
const spec={planId:'release',title:'Release project',description:'Deliver a tested release.',phases:[{id:'build',title:'Build',tasks:[{id:'api',title:'Implement API',acceptance:'Tests pass'},{id:'ui',title:'Implement UI',dependsOn:['api']}]},{id:'ship',title:'Ship',tasks:[{id:'test',title:'Verify end to end',dependsOn:['ui']}]}]};
function fixture(accept=true){const d=createDocument({boardId:'plan-board'}),p=compileProjectPlan(spec,d);for(const n of p.nodes)proposeAddNode(d,n,{diffGroupId:p.planId});if(accept)resolveAllDiffs(d,'accept');return d;}
const api='plan:release:task:api',ui='plan:release:task:ui';
test('native project plan remains a human-reviewed proposal with dependency-aware progress and persisted history',()=>{
 const d=fixture(false);assert.equal(projectPlans(d,'release').active,false);assert.throws(()=>updateTaskStatus(d,{taskId:api,status:'done',expectedVersion:0,evidence:'Tests passed'}),/committed/);
 resolveAllDiffs(d,'accept');assert.equal(projectPlans(d,'release').total,3);assert.equal(projectPlans(d,'release').percent,0);
 assert.throws(()=>updateTaskStatus(d,{taskId:ui,status:'done',expectedVersion:0,evidence:'UI passed'}),/prerequisite/);
 assert.throws(()=>updateTaskStatus(d,{taskId:api,status:'done',expectedVersion:0}),/evidence/);
 const result=updateTaskStatus(d,{taskId:api,status:'done',expectedVersion:0,evidence:'npm test: 42 passed',agentId:'worker'});assert.equal(result.percent,33);assert.equal(result.reportedBy,'agent:worker');
 assert.throws(()=>updateTaskStatus(d,{taskId:api,status:'todo',expectedVersion:0}),/version conflict/);
 const saved=validateDocument(JSON.parse(JSON.stringify(d)));assert.ok(saved.ok,saved.errors?.join('; '));assert.equal(projectPlans(saved.document,'release').counts.done,1);
 assert.equal(buildStateAtStep(d,d.history.length).nodes.find(n=>n.id===api).workflow.status,'done');
 assert.match(exportToSVG(d,{isDark:false}),/>DONE</);
 updateTaskStatus(d,{taskId:ui,status:'done',expectedVersion:0,evidence:'Human checked'},{actor:'human'});
 assert.throws(()=>updateTaskStatus(d,{taskId:api,status:'todo',expectedVersion:1}),/dependent/);
});
test('invalid IDs, cyclic dependencies and overlapping concurrent status writes are rejected',()=>{
 const d=fixture(),bad=structuredClone(spec);bad.phases[0].tasks[0].dependsOn=['ui'];assert.throws(()=>compileProjectPlan(bad,createDocument()),/Cyclic/);
 assert.throws(()=>compileProjectPlan(spec,d),/already exists/);
 const local=structuredClone(d),remote=structuredClone(d);
 updateTaskStatus(local,{taskId:api,status:'in_progress',expectedVersion:0});
 updateTaskStatus(remote,{taskId:api,status:'blocked',expectedVersion:0,evidence:'Missing input'});
 assert.equal(mergeBoards(d,local,remote).ok,false);
 const unsafe=structuredClone(d);unsafe.nodes.find(n=>n.id===api).workflow.status='invalid';assert.equal(validateDocument(unsafe).ok,false);
});


test('exported markdown checklist records completed tasks and evidence safely',()=>{
 const d=fixture();updateTaskStatus(d,{taskId:api,status:'done',expectedVersion:0,evidence:'<script>checked</script>'});
 const md=projectPlanMarkdown(projectPlans(d,'release'));assert.match(md,/- \[x\] \*\*Implement API\*\*/);assert.match(md,/- \[ \] \*\*Implement UI\*\*/);assert.ok(md.includes('&lt;script&gt;checked&lt;/script&gt;'));assert.ok(!md.includes('<script>'));
});

test('projectPlanMarkdown preserves readable punctuation while escaping HTML and markdown injection',()=>{
 const richSpec={
  planId:'readable',
  title:'Auth & Sessions (v1) #42',
  description:'Verify api_key! flows cleanly\n# injected-heading',
  phases:[{id:'p1',title:'Build & Test (Core)',tasks:[{id:'t1',title:'Ship [link](javascript:alert(1)) & <img src=x>'}]}],
 };
 const d=createDocument({boardId:'md-board'}),p=compileProjectPlan(richSpec,d);
 for(const n of p.nodes)proposeAddNode(d,n,{diffGroupId:p.planId});
 resolveAllDiffs(d,'accept');
 const md=projectPlanMarkdown(projectPlans(d,'readable'));
 assert.ok(md.includes('# Auth & Sessions (v1) #42'));
 assert.ok(!md.includes('&amp;'));
 assert.ok(!md.includes('\\#'));
 assert.ok(!md.includes('\\('));
 assert.ok(!md.includes('\\)'));
 assert.ok(md.includes('api_key!'));
 assert.ok(!md.includes('\n# injected-heading'));
 assert.ok(md.includes('\\[link\\](javascript:alert(1))'));
 assert.ok(md.includes('&lt;img src=x&gt;'));
});

test('long phase titles never overlap adjacent phase columns',()=>{
 const longSpec={planId:'wide',title:'Wide Plan',phases:[
  {id:'p1',title:'Core Platform & Security Architecture',tasks:[{id:'t1',title:'Task One'}]},
  {id:'p2',title:'Verification & End-to-End Quality',tasks:[{id:'t2',title:'Task Two'}]},
  {id:'p3',title:'Distribution & Community Launch',tasks:[{id:'t3',title:'Task Three'}]},
 ]};
 const p=compileProjectPlan(longSpec,createDocument({boardId:'wide-board'}));
 const report=inspectDiagram(p.nodes,[]);
 const overlaps=report.issues.filter(i=>i.type==='overlap');
 assert.equal(overlaps.length,0,'Expected zero phase overlaps, got: '+JSON.stringify(overlaps));
});
