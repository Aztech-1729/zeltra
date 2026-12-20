// Local lazy registry: indices contain names and provenance; vector bodies
// are loaded only for selected packs, in a bounded LRU.
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {createNativeCatalog,ELIGIBLE_LICENSES} from './native-assets.js';
import {CORE,componentSummary,searchEntries,exactComponent,resolveEntry,normalizeQuery,rankComponent} from './catalog.js';
import {COLLECTIONS,ICONIFY_REVISION} from './collections.js';
import {LOBE_SYMBOLS} from './lobe.js';
import {validateComponent} from '../schema/vector.js';
export const PACK_ROOT=()=>path.resolve(process.env.ZELTRA_ASSET_DIR||path.join(os.homedir(),'.zeltra','components'));
export const SAFE_PACK=/^[a-z0-9][a-z0-9-]{0,63}$/;
export const eligible=c=>ELIGIBLE_LICENSES.has(c?.license?.spdx);
export const PACKS={...COLLECTIONS,lobe:{name:'Lobe AI Icons',total:LOBE_SYMBOLS.length,category:'AI & LLM',author:'LobeHub',authorUrl:'https://github.com/lobehub/lobe-icons',license:{spdx:'MIT',url:'https://github.com/lobehub/lobe-icons/blob/master/LICENSE'}}};
const readJSON=(file,max)=>{const stat=fs.lstatSync(file);if(!stat.isFile()||stat.size>max)throw Error('Invalid pack file size');return JSON.parse(fs.readFileSync(file,'utf8'));};
const safeIndex=c=>c&&typeof c.id==='string'&&typeof c.name==='string'&&typeof c.category==='string'&&typeof c.source==='string'&&typeof c.license==='string'&&(!c.aliases||Array.isArray(c.aliases)&&c.aliases.length<=80&&c.aliases.every(x=>typeof x==='string'&&x.length<=160));
export function createRegistry(root=PACK_ROOT(),{native=createNativeCatalog()}={}){
  let signature='',metadata=[],installed=[],bodies=new Map(),combined=CORE,bodyFiles=new Map();
  let bundledCache=null;const bundled=()=>bundledCache??=(native?native.packs():[]);
  const bundledIds=()=>new Set(bundled().map(p=>p.id));
  function refresh(){
    let files=[];try{files=fs.readdirSync(root).filter(x=>x.endsWith('.index.json')&&SAFE_PACK.test(x.slice(0,-11))).sort();}catch(e){if(e.code!=='ENOENT')throw e;}
    const sig=files.map(f=>{try{const s=fs.statSync(path.join(root,f));return f+':'+s.mtimeMs+':'+s.size;}catch{return f+':missing';}}).join('|');
    if(sig===signature)return;
    signature=sig;metadata=[];installed=[];bodies.clear();bodyFiles.clear();
    const included=bundledIds();
    for(const file of files){
      try{const pack=file.slice(0,-11);if(included.has(pack))continue;const d=readJSON(path.join(root,file),32*1024*1024);if(d.schema!==1||d.pack!==pack||!Array.isArray(d.entries)||d.entries.length>30000)continue;
        const bodyFile=d.bodyFile||pack+'.icons.json';
        if(d.bodyFile&&(typeof d.digest!=='string'||!/^[a-f0-9]{64}$/.test(d.digest)||bodyFile!==pack+'.icons.'+d.digest+'.json'))continue;
        if(!fs.lstatSync(path.join(root,bodyFile)).isFile())continue;
        bodyFiles.set(pack,{file:bodyFile,digest:d.digest});
        const entries=d.entries.filter(c=>safeIndex(c)&&c.id.startsWith(pack+':')).map(c=>({...c,pack}));metadata.push(...entries);installed.push({id:pack,name:d.name,total:entries.length,revision:d.revision,license:d.license,skipped:d.skipped||0,source:d.source});
      }catch{}
    }
    combined=[...CORE,...metadata];
  }
  function all(){refresh();return combined;}
  function full(c){
    if(!c)return null;if(c.icon)return validateComponent(c)?c:null;
    if(!SAFE_PACK.test(c.pack))return null;
    try{let pack=bodies.get(c.pack);if(!pack){const ref=bodyFiles.get(c.pack);if(!ref)return null;const file=path.join(root,ref.file);const stat=fs.lstatSync(file);if(!stat.isFile()||stat.size>128*1024*1024)return null;const raw=fs.readFileSync(file,'utf8');if(ref.digest&&crypto.createHash('sha256').update(raw).digest('hex')!==ref.digest)return null;const d=JSON.parse(raw);if(d.schema!==1||d.pack!==c.pack||!d.icons||typeof d.icons!=='object')return null;pack=d.icons;if(bodies.size>=3)bodies.delete(bodies.keys().next().value);bodies.set(c.pack,pack);}
      const icon=Object.hasOwn(pack,c.id)?pack[c.id]:null;const result={...c,icon};return validateComponent(result)?result:null;
    }catch{return null;}
  }
  const overrides=()=>new Set(installed.map(x=>x.id));
  function exact(query,category=''){
    const own=exactComponent(all(),query,category);
    if(own)return own.entry?{...own,entry:full(own.entry)}:own;
    if(!native)return null;
    const found=native.exact(query,{category,exclude:overrides()});
    if(found.length===1)return {entry:found[0],match:'exact',confidence:1};
    if(found.length>1)return {entry:null,match:'ambiguous',confidence:0,candidates:found.map(componentSummary)};
    return null;
  }
  function search(opts={}){
    if(!native){const r=searchEntries(all(),opts);return {...r,items:opts.includeIcons?r.items.map(full).filter(Boolean):r.items.map(componentSummary)};}
    const list=all(),q=normalizeQuery(opts.query).slice(0,160),limit=Math.max(1,Math.min(100,Math.trunc(Number(opts.limit)||48))),offset=Math.max(0,Math.min(1000000,Math.trunc(Number(opts.offset)||0)));
    const matches=[],page=[];let total=0;
    const add=ref=>{if(q)matches.push(ref);else if(total>=offset&&page.length<limit)page.push(ref);total++;};
    for(const c of list){if(opts.category&&opts.category!=='All'&&c.category!==opts.category||opts.pack&&opts.pack!=='all'&&c.pack!==opts.pack)continue;const score=rankComponent(c,q);if(score)add({id:c.id,key:c.name,score:score+(c.pack==='core'?5:0),entry:c});}
    if(opts.pack!=='core'){
      if(q){for(const ref of native.candidates({...opts,exclude:overrides()}))add(ref);}
      else{const result=native.page({...opts,exclude:overrides(),offset:Math.max(0,offset-total),limit:limit-page.length});page.push(...result.items);total+=result.total;}
    }
    const selected=q?matches.sort((a,b)=>b.score-a.score||a.key.localeCompare(b.key)||a.id.localeCompare(b.id)).slice(offset,offset+limit):page;
    const items=selected.map(r=>r.entry?(opts.includeIcons?full(r.entry):componentSummary(r.entry)):(opts.includeIcons?native.get(r.id):native.summary(r))).filter(Boolean);
    return {total,offset,limit,items};
  }
  return {
    search,
    get(id){const c=all().find(c=>c.id===id);if(c)return full(c);const p=String(id).split(':')[0];return native&&!overrides().has(p)?native.get(id):null;},
    resolve(query,category=''){const r=exact(query,category);if(r)return r;const fallback=resolveEntry(CORE,query,category);return fallback?.entry?{...fallback,entry:full(fallback.entry)}:fallback;},
    exact,
    packs(){
      refresh();const nativeRows=bundled(),included=bundledIds();
      const active=new Map([...nativeRows,...installed].map(p=>[p.id,p]));
      const rows=[...active.values()];
      return {core:{id:'core',total:CORE.length,installed:true,revision:ICONIFY_REVISION},installed:rows,available:Object.entries(PACKS).map(([id,p])=>({id,name:p.name,total:p.total,category:p.category,license:p.license?.spdx,eligible:eligible(p),bundled:included.has(id),installed:active.has(id),installedCount:active.get(id)?.total??0,skipped:active.get(id)?.skipped??0})),total:CORE.length+rows.reduce((s,p)=>s+p.total,0),native:!!native,nativeStorage:native?.storage||null,nativeCollections:nativeRows.length,nativeTotal:nativeRows.reduce((s,p)=>s+p.total,0),nativeSkipped:nativeRows.reduce((s,p)=>s+p.skipped,0)};
    }
  };
}
