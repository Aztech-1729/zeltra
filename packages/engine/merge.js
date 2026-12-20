// Conservative, deterministic three-way graph merge. Never guess on overlap.
import { validateDocument } from '../schema/index.js';
import { recordBoardChanges } from './diff.js';

const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const canon=v=>v===undefined?'undefined':Array.isArray(v)?'['+v.map(canon).join(',')+']':plain(v)?'{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}':JSON.stringify(v);
const equal=(a,b)=>canon(a)===canon(b);
const clone=v=>v===undefined?undefined:structuredClone(v);

export function mergeBoards(base,local,remote) {
  const conflicts=[];
  const reject=(path,reason)=>{conflicts.push({path,reason});return undefined;};
  const normalized=[];
  for(const [name,doc] of [['base',base],['local',local],['remote',remote]]){
    const checked=validateDocument(doc);
    if(!checked.ok || !doc.boardId)return {ok:false,conflicts:[{path:name,reason:'invalid document'}]};
    normalized.push(checked.document);
  }
  [base,local,remote]=normalized;
  if(!base.boardId||base.boardId!==local.boardId||base.boardId!==remote.boardId)
    return {ok:false,conflicts:[{path:'boardId',reason:'different boards'}]};
  const sameItem=(b,l,r,p)=>{
    if(equal(l,r))return clone(l);
    if(equal(l,b))return clone(r);
    if(equal(r,b))return clone(l);
    if(l===undefined||r===undefined||b===undefined)return reject(p,'add/add or delete/edit');
    // Diff metadata includes rollback snapshots: don't mix unresolved changes.
    if([b,l,r].some(n=>n.diff&&n.diff.state!=='committed'))return reject(p,'overlapping pending review');
    return value(b,l,r,p);
  };
  function value(b,l,r,p){
    if(equal(l,r))return clone(l);
    if(equal(l,b))return clone(r);
    if(equal(r,b))return clone(l);
    if(p.endsWith('.workflow'))return reject(p,'both sides changed task workflow state');
    if(p.endsWith('.component'))return reject(p,'both sides changed the component identity');
    if(plain(b)&&plain(l)&&plain(r)){
      const entries=[];
      for(const k of [...new Set([...Object.keys(b),...Object.keys(l),...Object.keys(r)])].sort()){
        const v=value(Object.hasOwn(b,k)?b[k]:undefined,Object.hasOwn(l,k)?l[k]:undefined,Object.hasOwn(r,k)?r[k]:undefined,p+'.'+k);
        if(v!==undefined)entries.push([k,v]);
      }
      return Object.fromEntries(entries);
    }
    return reject(p,'both sides changed this field');
  }
  function byId(key){
    const maps=[base,local,remote].map(d=>new Map(d[key].map(x=>[x.id,x])));
    const ids=[...new Set([...maps[2].keys(),...maps[1].keys(),...maps[0].keys()])];
    return ids.map(id=>sameItem(...maps.map(m=>m.get(id)),key+'.'+id)).filter(v=>v!==undefined);
  }
  const doc={...clone(remote), title:value(base.title,local.title,remote.title,'title'),
    viewport:clone(remote.viewport),nodes:byId('nodes'),edges:byId('edges'),
    // Cursor positions are presence, not document edits. Remote presence wins.
    agents:clone(remote.agents),spatialPrompts:byId('spatialPrompts')};
  if(conflicts.length)return {ok:false,conflicts};
  const checked=validateDocument(doc);
  if(!checked.ok)return {ok:false,conflicts:checked.errors.map(reason=>({path:'graph',reason}))};
  // Preserve the remote history; add the reconciled local changes as new events.
  // Local transient replay/cursor events are deliberately not spliced into it.
  recordBoardChanges(checked.document);
  const final=validateDocument(checked.document);
  if(!final.ok)return {ok:false,conflicts:final.errors.map(reason=>({path:'history',reason}))};
  return {ok:true,document:final.document,conflicts:[]};
}
