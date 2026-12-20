// Local, review-first project planning. Structure is proposed through the
// native diff engine. A status-only update is intentionally independent of
// structural review once the whole plan is accepted.
import {createNode,validateDocument} from '../schema/index.js';
import {TASK_STATUSES,WORKFLOW_LABELS} from '../schema/workflow.js';
import {professionalNode} from './professional.js';
const clean=(s,n,name,required=false)=>{if(s===undefined&&!required)return '';if(typeof s!=='string'||s.length>n||required&&!s.trim())throw Error('Invalid '+name);return s.trim();};
const key=(s,name)=>{if(typeof s!=='string'||!/^[A-Za-z0-9_-]{1,48}$/.test(s))throw Error('Invalid '+name+' ID (1–48 letters, digits, underscore or hyphen)');return s;};
const order=(a,b)=>a.workflow.order-b.workflow.order||a.id.localeCompare(b.id);
const live=n=>n.diff?.state==='committed';
const parts=n=>{const [title,...body]=String(n.label||'').split('\n');return {title,description:body.join('\n')};};
export function compileProjectPlan(spec,doc){
  const planId=key(spec.planId,'plan'),title=clean(spec.title,180,'plan title',true),description=clean(spec.description,1000,'plan description');
  const headerId='plan:'+planId,phases=spec.phases;
  if(!Array.isArray(phases)||!phases.length||phases.length>24)throw Error('Plan requires 1–24 phases');
  const allTasks=new Map(),phaseKeys=new Set(),entries=[];
  for(const [pi,p] of phases.entries()){
    if(!p||typeof p!=='object')throw Error('Invalid phase');
    const id=key(p.id,'phase');if(phaseKeys.has(id))throw Error('Duplicate phase '+id);phaseKeys.add(id);
    if(!Array.isArray(p.tasks)||!p.tasks.length)throw Error('Each phase requires tasks');
    const phase={id:headerId+':phase:'+id,title:clean(p.title,160,'phase title',true),description:clean(p.description,500,'phase description'),order:pi,tasks:[]};
    for(const [ti,t] of p.tasks.entries()){
      if(!t||typeof t!=='object')throw Error('Invalid task');
      const tid=key(t.id,'task');if(allTasks.has(tid))throw Error('Duplicate task '+tid);
      if(allTasks.size>=200)throw Error('Plan supports at most 200 tasks');
      const deps=t.dependsOn??[];if(!Array.isArray(deps)||deps.length>50||deps.some(x=>typeof x!=='string')||new Set(deps).size!==deps.length)throw Error('Invalid dependency list');
      const task={id:headerId+':task:'+tid,shortId:tid,title:clean(t.title,180,'task title',true),description:clean(t.description,700,'task description'),acceptance:clean(t.acceptance,1000,'acceptance criteria'),assignee:clean(t.assignee,120,'assignee'),dependsOn:deps,order:ti};
      allTasks.set(tid,task);phase.tasks.push(task);
    }
    entries.push(phase);
  }
  const visited=new Set(),visiting=new Set();
  function visit(id){if(visiting.has(id))throw Error('Cyclic task dependencies: '+id);if(visited.has(id))return;
    const t=allTasks.get(id);if(!t)throw Error('Unknown dependency: '+id);
    visiting.add(id);for(const d of t.dependsOn)visit(d);visiting.delete(id);visited.add(id);}
  for(const id of allTasks.keys())visit(id);
  const taken=new Set([...doc.nodes,...doc.edges].map(n=>n.id)),nodes=[];
  const existingRight=doc.nodes.reduce((x,n)=>Math.max(x,n.x+n.w),-120);
  const x0=existingRight+120,y0=0,cardW=470,gap=48,columns=Math.min(4,entries.length);
  const make=(n,w,x,y)=>{const v=createNode(professionalNode({...n,w},{theme:'auto'}));v.x=x;v.y=y;
    if(taken.has(v.id))throw Error('Plan item ID already exists: '+v.id);taken.add(v.id);nodes.push(v);return v;};
  // Pre-measure phase headings so column stride always exceeds the widest heading title.
  const phaseProbes=entries.map(p=>createNode(professionalNode({id:p.id,role:'heading',title:p.title,body:p.description,eyebrow:'Phase '+(p.order+1),workflow:{type:'phase',planId:headerId,order:p.order},w:cardW},{theme:'auto'})));
  const colW=Math.max(cardW,...phaseProbes.map(p=>p.w));
  const totalRowW=Math.max(560,columns*(colW+gap)-gap);
  const head=make({id:headerId,role:'heading',title,body:description,eyebrow:'Project plan',workflow:{type:'plan',planId:headerId}},totalRowW,x0,y0);
  let rowY=head.y+head.h+64;
  for(let i=0;i<entries.length;i+=columns){
    let bottom=rowY;
    for(let j=0;j<columns&&i+j<entries.length;j++){
      const p=entries[i+j],x=x0+j*(colW+gap);
      const phase=make({id:p.id,role:'heading',title:p.title,body:p.description,eyebrow:'Phase '+(p.order+1),workflow:{type:'phase',planId:headerId,order:p.order}},colW,x,rowY);
      let y=phase.y+phase.h+24;
      for(const t of p.tasks){
        const node=make({id:t.id,role:'service',title:t.title,body:[t.description,t.acceptance?'Acceptance: '+t.acceptance:''].filter(Boolean).join('\n'),eyebrow:'To do',workflow:{type:'task',planId:headerId,phaseId:p.id,order:t.order,status:'todo',version:0,assignee:t.assignee,acceptance:t.acceptance,dependencies:t.dependsOn.map(d=>allTasks.get(d).id),evidence:'',updatedBy:'',updatedAt:0}},colW,x,y);
        y+=node.h+22;
      }
      bottom=Math.max(bottom,y);
    }
    rowY=bottom+70;
  }
  const checked=validateDocument({...doc,nodes:[...doc.nodes,...nodes]});
  if(!checked.ok)throw Error(checked.errors.slice(0,3).join('; '));
  return {planId:headerId,nodes,taskCount:allTasks.size,phaseCount:entries.length};
}
function summarizeOne(doc,head){
  const group=doc.nodes.filter(n=>n.workflow?.planId===head.id),phases=group.filter(n=>n.workflow.type==='phase').sort(order),tasks=group.filter(n=>n.workflow.type==='task').sort(order);
  const map=new Map(tasks.map(n=>[n.id,n])),phaseIds=new Set(phases.map(p=>p.id));
  const pending=group.filter(n=>!live(n)).length;
  const issues=[];
  for(const t of tasks){
    if(!phaseIds.has(t.workflow.phaseId))issues.push('Missing phase for '+t.id);
    for(const d of t.workflow.dependencies)if(!map.has(d))issues.push('Missing dependency '+d);
  }
  const summarize=t=>({...parts(t),id:t.id,status:t.workflow.status,version:t.workflow.version,assignee:t.workflow.assignee,acceptance:t.workflow.acceptance,evidence:t.workflow.evidence,updatedBy:t.workflow.updatedBy,updatedAt:t.workflow.updatedAt,dependencies:t.workflow.dependencies,waitingOn:t.workflow.dependencies.filter(d=>!map.has(d)||!live(map.get(d))||map.get(d).workflow.status!=='done'),reviewState:t.diff?.state||'committed'});
  const committed=tasks.filter(live),counts=Object.fromEntries(TASK_STATUSES.map(s=>[s,committed.filter(n=>n.workflow.status===s).length]));
  return {id:head.id,...parts(head),reviewState:head.diff?.state,pending,active:pending===0&&issues.length===0&&tasks.length>0,total:tasks.length,committed:committed.length,counts,percent:tasks.length?Math.round(counts.done/tasks.length*100):0,issues:issues.slice(0,40),phases:phases.map(p=>({id:p.id,...parts(p),reviewState:p.diff?.state,tasks:tasks.filter(t=>t.workflow.phaseId===p.id).map(summarize)})),unassigned:tasks.filter(t=>!phaseIds.has(t.workflow.phaseId)).map(summarize)};
}
export function projectPlans(doc,planId){
  const heads=doc.nodes.filter(n=>n.workflow?.type==='plan'&&n.workflow.planId===n.id);
  if(planId!==undefined){const h=heads.find(n=>n.id===planId||n.id==='plan:'+planId);if(!h)throw Error('Unknown project plan');return summarizeOne(doc,h);}
  return heads.slice(0,40).map(h=>{const {phases,unassigned,...summary}=summarizeOne(doc,h);return summary;});
}
export function updateTaskStatus(doc,args,{actor='agent'}={}){
  const {taskId,status,expectedVersion}=args;
  if(typeof taskId!=='string'||!TASK_STATUSES.includes(status)||!Number.isSafeInteger(expectedVersion)||expectedVersion<0)throw Error('Task ID, status and expectedVersion are required');
  const n=doc.nodes.find(n=>n.id===taskId&&n.workflow?.type==='task');
  if(!n||!live(n)||n.locked)throw Error('Task must exist, be unlocked and be committed');
  const p=projectPlans(doc,n.workflow.planId);if(!p.active)throw Error('Review or repair all plan items before updating task status');
  if(n.workflow.version!==expectedVersion)throw Error('Task version conflict: refresh plan');
  const evidence=clean(args.evidence,1600,'evidence',['done','blocked'].includes(status));
  const tasks=doc.nodes.filter(t=>t.workflow?.type==='task'&&t.workflow.planId===p.id);
  const map=new Map(tasks.map(t=>[t.id,t]));
  if(['in_progress','done'].includes(status)&&n.workflow.dependencies.some(d=>!map.has(d)||!live(map.get(d))||map.get(d).workflow.status!=='done'))throw Error('Complete prerequisite tasks first');
  if(n.workflow.status==='done'&&status!=='done'&&tasks.some(t=>t.workflow.status==='done'&&t.workflow.dependencies.includes(n.id)))throw Error('Reopen completed dependent tasks first');
  if(n.workflow.status===status&&n.workflow.evidence===evidence)return {ok:true,unchanged:true,taskId,version:n.workflow.version,status,planId:p.id,percent:p.percent};
  const before=structuredClone(n),who=actor==='human'?'human':('agent:'+clean(args.agentId||'agt_arch',120,'agentId',true));
  const next={...n,workflow:{...n.workflow,status,version:n.workflow.version+1,evidence,updatedBy:who,updatedAt:Date.now()}};
  const history={step:doc.history.length+1,ts:Date.now(),agentId:who,action:'update_node',targetId:n.id,reason:'Task status: '+WORKFLOW_LABELS[status]+(evidence?' — '+evidence:''),patch:{kind:'node',before,after:structuredClone(next)}};
  const check=validateDocument({...doc,nodes:doc.nodes.map(v=>v.id===n.id?next:v),history:[...doc.history,history]});if(!check.ok)throw Error(check.errors[0]);
  Object.assign(n,next);doc.history.push(history);
  return {ok:true,taskId,status,version:next.workflow.version,planId:p.id,percent:projectPlans(doc,p.id).percent,reportedBy:who};
}


// Portable plan handoff. Escape user-provided markup; status syntax is ours.
const md=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replace(/([\\\x60*_{}\[\]()#!|])/g,'\\$1').replace(/\r?\n/g,' ');
export function projectPlanMarkdown(plan){
  const lines=['# '+md(plan.title),'',md(plan.description),'','Progress: **'+plan.counts.done+'/'+plan.total+' ('+plan.percent+'%)**',plan.active?'Plan accepted.':'Plan pending review or repair.',''];
  const tasks=[...plan.phases.flatMap(p=>p.tasks),...(plan.unassigned||[])],names=new Map(tasks.map(t=>[t.id,t.title]));
  for(const phase of [...plan.phases,...((plan.unassigned||[]).length?[{title:'Unassigned tasks',tasks:plan.unassigned}]:[])]){
    lines.push('## '+md(phase.title),'');if(phase.description)lines.push(md(phase.description),'');
    for(const t of phase.tasks){
      lines.push('- ['+(t.status==='done'&&t.reviewState==='committed'?'x':' ')+'] **'+md(t.title)+'** — '+WORKFLOW_LABELS[t.status]+(t.reviewState!=='committed'?' (review '+md(t.reviewState)+')':''));
      if(t.assignee)lines.push('  - Owner: '+md(t.assignee));
      if(t.description)lines.push('  - Details: '+md(t.description));
      if(t.acceptance&&!t.description.includes('Acceptance: '+t.acceptance))lines.push('  - Acceptance: '+md(t.acceptance));
      if(t.dependencies.length)lines.push('  - Depends on: '+t.dependencies.map(d=>md(names.get(d)||d)).join(', '));
      if(t.evidence)lines.push('  - '+(t.updatedBy==='human'?'Human update':'Agent-reported evidence')+': '+md(t.evidence));
    }lines.push('');
  }
  return lines.join('\n')+'\n';
}
