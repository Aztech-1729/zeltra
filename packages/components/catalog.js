// Shared deterministic local search and semantic matching. Fuzzy matches
// are suggestions only: a label never silently selects an ambiguous brand.
import {CORE_COMPONENTS,ICONIFY_REVISION} from './core.js';
import {componentSnapshot,validateComponent} from '../schema/vector.js';
export const PORTS=Object.freeze([{id:'north',x:.5,y:0},{id:'east',x:1,y:.5},{id:'south',x:.5,y:1},{id:'west',x:0,y:.5}]);
export const CORE=CORE_COMPONENTS.filter(validateComponent).map(c=>({...c,revision:c.revision||ICONIFY_REVISION,pack:'core'}));
export const CATEGORIES=[...new Set(CORE.map(c=>c.category))];
export const normalizeQuery=v=>String(v??'').trim().toLowerCase().replace(/\+/g,' plus ').replace(/#/g,' sharp ').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const cache=new WeakMap();
function fields(c){if(!cache.has(c))cache.set(c,[c.id,c.sourceId,c.name,...(c.aliases||[])].filter(Boolean).map(normalizeQuery));return cache.get(c);}
export function componentSummary(c){
  const {id,name,category,source,sourceId,license,revision,kind,aliases=[],pack}=c;
  return {id,name,category,source,sourceId,license,revision,kind:kind||'rectangle',aliases,pack,ports:PORTS};
}
export function rankComponent(c,q){if(!q)return 1;const f=fields(c);if(normalizeQuery(c.id)===q)return 120;if(normalizeQuery(c.name)===q)return 110;if(f.includes(q))return 100;if(f.some(x=>x.startsWith(q)))return 75;if(q.split(' ').every(t=>f.some(x=>x.includes(t))))return 45;return 0;}
export function searchEntries(entries,{query='',category='',pack='',limit=48,offset=0}={}){
  const q=normalizeQuery(query).slice(0,160),cap=Math.max(1,Math.min(100,Math.trunc(Number(limit)||48))),start=Math.max(0,Math.min(1000000,Math.trunc(Number(offset)||0))),matches=[];
  for(const c of entries){if(category&&category!=='All'&&c.category!==category)continue;if(pack&&pack!=='all'&&c.pack!==pack)continue;const score=rankComponent(c,q);if(score)matches.push({c,score:score+(c.pack==='core'?5:0)});}
  if(q)matches.sort((a,b)=>b.score-a.score||a.c.name.localeCompare(b.c.name)||a.c.id.localeCompare(b.c.id));
  return {total:matches.length,offset:start,limit:cap,items:matches.slice(start,start+cap).map(m=>m.c)};
}
export function exactComponent(entries,query,category=''){
  const s=String(query??'').trim(),q=normalizeQuery(s);if(!q)return null;
  const exactId=entries.find(c=>c.id===s);if(exactId)return {entry:exactId,match:'id',confidence:1};
  const candidates=entries.filter(c=>(!category||c.category===category)&&fields(c).includes(q));
  if(!candidates.length)return null;
  const core=candidates.filter(c=>c.pack==='core');
  const chosen=core.length===1?core[0]:candidates.length===1?candidates[0]:null;
  if(!chosen)return {entry:null,match:'ambiguous',confidence:0,candidates:candidates.slice(0,10).map(componentSummary)};
  return {entry:chosen,match:'exact',confidence:1};
}
export function resolveEntry(entries,query,category=''){
  const exact=exactComponent(entries,query,category);if(exact?.entry||exact?.match==='ambiguous')return exact;
  const generic={Databases:'core:database',Cloud:'core:cloud',Queues:'core:queue',DevOps:'core:server','AI & LLM':'core:ai-agent',Programming:'core:code','Auth & Identity':'core:identity',Monitoring:'core:metrics',Networking:'core:network','Software Engineering':'core:process','UI & UX':'core:browser-window','Business & Analytics':'core:team',Engineering:'core:circuit',General:'core:rectangle'};
  const entry=entries.find(c=>c.id===generic[category]);return entry?{entry,match:'generic',confidence:0.35}:null;
}
export function nodeFromComponent(c,partial={}){
  const snapshot=componentSnapshot(c);
  return {kind:c.kind||'rectangle',w:c.kind==='cylinder'?230:220,h:c.kind==='cylinder'?105:88,label:c.name,...partial,component:snapshot,style:{fill:'#edf2ff',stroke:'#64748b',roughness:0,fontStyle:'sans',fontSize:16,strokeWidth:1.8,...c.style,...partial.style}};
}
