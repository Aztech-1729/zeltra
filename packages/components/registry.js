// Local lazy registry: indices contain names and provenance; vector bodies
// are loaded only for selected packs, in a bounded LRU.
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {CORE,componentSummary,searchEntries,exactComponent,resolveEntry} from './catalog.js';
import {COLLECTIONS,ICONIFY_REVISION} from './collections.js';
import {LOBE_SYMBOLS} from './lobe.js';
import {validateComponent} from '../schema/vector.js';
export const PACK_ROOT=()=>path.resolve(process.env.ZELTRA_ASSET_DIR||path.join(os.homedir(),'.zeltra','components'));
export const SAFE_PACK=/^[a-z0-9][a-z0-9-]{0,63}$/;
const licenses=new Set(['MIT','ISC','Apache-2.0','CC0-1.0','BSD-3-Clause','Unlicense','CC-BY-4.0','CC-BY-3.0','CC-BY-SA-4.0','CC-BY-SA-3.0','OFL-1.1','MPL-2.0','GPL-2.0-only','GPL-2.0-or-later','GPL-3.0','GPL-3.0-or-later']);
export const eligible=c=>licenses.has(c?.license?.spdx);
export const PACKS={...COLLECTIONS,lobe:{name:'Lobe AI Icons',total:LOBE_SYMBOLS.length,category:'AI & LLM',author:'LobeHub',authorUrl:'https://github.com/lobehub/lobe-icons',license:{spdx:'MIT',url:'https://github.com/lobehub/lobe-icons/blob/master/LICENSE'}}};
const readJSON=(file,max)=>{const stat=fs.lstatSync(file);if(!stat.isFile()||stat.size>max)throw Error('Invalid pack file size');return JSON.parse(fs.readFileSync(file,'utf8'));};
const safeIndex=c=>c&&typeof c.id==='string'&&typeof c.name==='string'&&typeof c.category==='string'&&typeof c.source==='string'&&typeof c.license==='string'&&(!c.aliases||Array.isArray(c.aliases)&&c.aliases.length<=80&&c.aliases.every(x=>typeof x==='string'&&x.length<=160));
export function createRegistry(root=PACK_ROOT()){
  let signature='',metadata=[],installed=[],bodies=new Map(),combined=CORE,bodyFiles=new Map();
  function refresh(){
    let files=[];try{files=fs.readdirSync(root).filter(x=>x.endsWith('.index.json')&&SAFE_PACK.test(x.slice(0,-11))).sort();}catch(e){if(e.code!=='ENOENT')throw e;}
    const sig=files.map(f=>{try{const s=fs.statSync(path.join(root,f));return f+':'+s.mtimeMs+':'+s.size;}catch{return f+':missing';}}).join('|');
    if(sig===signature)return;
    signature=sig;metadata=[];installed=[];bodies.clear();bodyFiles.clear();
    for(const file of files){
      try{const pack=file.slice(0,-11),d=readJSON(path.join(root,file),32*1024*1024);if(d.schema!==1||d.pack!==pack||!Array.isArray(d.entries)||d.entries.length>30000)continue;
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
  return {
    search(opts={}){const r=searchEntries(all(),opts);return {...r,items:opts.includeIcons?r.items.map(full).filter(Boolean):r.items.map(componentSummary)};},
    get(id){return full(all().find(c=>c.id===id));},
    resolve(query,category=''){const r=resolveEntry(all(),query,category);return r?.entry?{...r,entry:full(r.entry)}:r;},
    exact(query,category=''){const r=exactComponent(all(),query,category);return r?.entry?{...r,entry:full(r.entry)}:r;},
    packs(){refresh();const active=new Map(installed.map(p=>[p.id,p]));return {core:{id:'core',total:CORE.length,installed:true,revision:ICONIFY_REVISION},installed:installed.map(x=>({...x})),available:Object.entries(PACKS).map(([id,p])=>({id,name:p.name,total:p.total,category:p.category,license:p.license?.spdx,eligible:eligible(p),installed:active.has(id),installedCount:active.get(id)?.total??0})),total:CORE.length+metadata.length};}
  };
}
