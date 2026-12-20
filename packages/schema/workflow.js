// Workflow metadata belongs to native board nodes: persistence, replay,
// exports and Git snapshots do not require a second database.
export const TASK_STATUSES=Object.freeze(['todo','in_progress','blocked','done']);
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_.:-]{1,180}$/.test(v);
const text=(v,max)=>typeof v==='string'&&v.length<=max;
export function validWorkflow(w){
  if(!w||typeof w!=='object'||Array.isArray(w)||!['plan','phase','task'].includes(w.type)||!id(w.planId))return false;
  const keys={plan:['type','planId'],phase:['type','planId','order'],task:['type','planId','phaseId','order','status','version','assignee','acceptance','dependencies','evidence','updatedBy','updatedAt']}[w.type];
  if(Object.keys(w).some(k=>!keys.includes(k)))return false;
  if(w.type==='plan')return true;
  if(!Number.isInteger(w.order)||w.order<0||w.order>10000)return false;
  if(w.type==='phase')return true;
  return id(w.phaseId)&&TASK_STATUSES.includes(w.status)&&Number.isSafeInteger(w.version)&&w.version>=0&&
    text(w.assignee,120)&&text(w.acceptance,1200)&&text(w.evidence,1600)&&text(w.updatedBy,180)&&
    Number.isSafeInteger(w.updatedAt)&&w.updatedAt>=0&&
    Array.isArray(w.dependencies)&&w.dependencies.length<=50&&w.dependencies.every(id)&&new Set(w.dependencies).size===w.dependencies.length&&
    (!['blocked','done'].includes(w.status)||!!w.evidence.trim());
}
export const WORKFLOW_LABELS=Object.freeze({todo:'TO DO',in_progress:'IN PROGRESS',blocked:'BLOCKED',done:'DONE'});
export const WORKFLOW_COLORS=Object.freeze({todo:'#64748b',in_progress:'#2878d8',blocked:'#be4969',done:'#17835c'});
