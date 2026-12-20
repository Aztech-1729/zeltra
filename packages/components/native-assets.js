// Pinned, automatically installed artwork data. No remote requests, no SVG
// execution, no runtime import of third-party JavaScript. A compact index is
// built at pack time; only selected collection bodies are loaded at runtime.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createArchiveWriter,openArchive} from './native-archive.js';
import {COLLECTIONS,ICONIFY_REVISION} from './collections.js';
import {parseVector,encodeVector,validateComponent} from '../schema/vector.js';
import {normalizeQuery,componentSummary} from './catalog.js';
export const ICONIFY_VERSION='2.2.572',LOBE_VERSION='1.107.0',LOBE_DATA_REVISION='979a584b5e04a0354532c3ec296092ce57d9a9c9';
export const NATIVE_INDEX=fileURLToPath(new URL('./native-index.json',import.meta.url));
export const NATIVE_ARCHIVE=fileURLToPath(new URL('./native-assets.zasset',import.meta.url));
export const ELIGIBLE_LICENSES=new Set(['MIT','ISC','Apache-2.0','CC0-1.0','BSD-3-Clause','Unlicense','CC-BY-4.0','CC-BY-3.0','CC-BY-SA-4.0','CC-BY-SA-3.0','OFL-1.1','MPL-2.0','GPL-2.0-only','GPL-2.0-or-later','GPL-3.0','GPL-3.0-or-later']);
const safeName=/^[a-z0-9][a-z0-9._-]{0,130}$/i;
const nameOf=s=>s.replace(/[-_]/g,' ').replace(/\b\w/g,x=>x.toUpperCase());
const require=createRequire(import.meta.url);
const lobeInfo={name:'Lobe AI Icons',category:'AI & LLM',author:'LobeHub',authorUrl:'https://github.com/lobehub/lobe-icons',license:{spdx:'MIT',url:'https://github.com/lobehub/lobe-icons/blob/'+LOBE_DATA_REVISION+'/LICENSE'}};
export const NATIVE_PACKS={...COLLECTIONS,lobe:lobeInfo};
function resolveData(name,version){
  let file;
  try{file=require.resolve(name+'/package.json');}catch{
    try{file=createRequire(new URL('../mcp-server/package.json',import.meta.url)).resolve(name+'/package.json');}catch{return null;}
  }
  const pkg=JSON.parse(fs.readFileSync(file,'utf8'));
  if(pkg.name!==name||pkg.version!==version)throw Error('Unexpected asset data version: '+name);
  return path.dirname(file);
}
export function dataRoots(){return {iconify:resolveData('@iconify/json',ICONIFY_VERSION),lobe:resolveData('@lobehub/icons-static-svg',LOBE_VERSION)};}
function readPack(root,id){
  const file=path.join(root,'json',id+'.json'),stat=fs.statSync(file);
  if(!stat.isFile()||stat.size>192*1024*1024)throw Error('Invalid native collection: '+id);
  const data=JSON.parse(fs.readFileSync(file,'utf8'));
  if(data.prefix!==id||!data.icons||typeof data.icons!=='object'||Array.isArray(data.icons))throw Error('Native collection prefix mismatch: '+id);
  return data;
}
const dimension=(value,fallback)=>value===undefined?fallback:value;
function applyTransform(icon,meta){
  const rotation=meta.rotate??0;
  if(!Number.isInteger(rotation)||Math.abs(rotation)>100||[meta.hFlip,meta.vFlip].some(x=>x!==undefined&&typeof x!=='boolean'))throw Error('Invalid icon transform');
  const cx=icon.left+icon.width/2,cy=icon.top+icon.height/2,turn=((rotation%4)+4)%4;
  let body=icon.body;
  if(meta.hFlip||meta.vFlip)body='<g transform="translate('+cx+' '+cy+') scale('+(meta.hFlip?-1:1)+' '+(meta.vFlip?-1:1)+') translate('+(-cx)+' '+(-cy)+')">'+body+'</g>';
  if(turn)body='<g transform="rotate('+(turn*90)+' '+cx+' '+cy+')">'+body+'</g>';
  return {...icon,body,...(turn%2?{left:cx-icon.height/2,top:cy-icon.width/2,width:icon.height,height:icon.width}:{})};
}
export function nativeIcon(data,key){
  const chain=[],seen=new Set();let name=key;
  while(!Object.hasOwn(data.icons,name)){
    if(!data.aliases||!Object.hasOwn(data.aliases,name)||seen.has(name)||chain.length>=12)throw Error('Unknown or cyclic icon alias');
    seen.add(name);const a=data.aliases[name];if(typeof a?.parent!=='string')throw Error('Invalid alias');chain.push(a);name=a.parent;
  }
  const i=data.icons[name];
  let icon={body:i.body,width:dimension(i.width,dimension(data.width,16)),height:dimension(i.height,dimension(data.height,16)),left:dimension(i.left,dimension(data.left,0)),top:dimension(i.top,dimension(data.top,0)),color:'#475569'};
  if(![icon.left,icon.top,icon.width,icon.height].every(Number.isFinite)||icon.width<=0||icon.height<=0)throw Error('Invalid icon bounds');
  icon=applyTransform(icon,i);
  for(const a of chain.reverse()){
    // Explicit alias geometry overrides are local, validated numeric metadata.
    for(const k of ['width','height','left','top'])if(a[k]!==undefined){if(!Number.isFinite(a[k])||(['width','height'].includes(k)&&a[k]<=0))throw Error('Invalid alias bounds');icon[k]=a[k];}
    icon=applyTransform(icon,a);
  }
  icon.body=encodeVector(parseVector(icon.body));return icon;
}
export function nativeSVG(raw){
  const m=raw.trim().match(/^(?:<\?xml[^>]*\?>\s*)?<svg\b([^>]*)>([\s\S]*)<\/svg>\s*$/i);
  if(!m)throw Error('Expected SVG');
  const attrs=m[1],vb=attrs.match(/\bviewBox\s*=\s*["']([^"']+)["']/i),v=vb?.[1].trim().split(/[\s,]+/).map(Number);
  if(!v||v.length!==4||!v.every(Number.isFinite)||v[2]<=0||v[3]<=0)throw Error('Invalid viewBox');
  let body=m[2].replace(/<title>[^<]*<\/title>/gi,'').replace(/<desc>[^<]*<\/desc>/gi,'');
  const rootAttrs=['fill','stroke','stroke-width','stroke-linecap','stroke-linejoin','fill-rule','clip-rule','color'].map(k=>{const a=attrs.match(new RegExp('\\b'+k+'\\s*=\\s*["\\\']([^"\\\']+)["\\\']','i'));return a?' '+k+'="'+a[1]+'"':'';}).join('');
  if(rootAttrs)body='<g'+rootAttrs+'>'+body+'</g>';
  return {body:encodeVector(parseVector(body)),left:v[0],top:v[1],width:v[2],height:v[3],color:'#475569'};
}
function metadata(pack,key){
  const c=NATIVE_PACKS[pack];
  return {id:pack+':'+key,name:nameOf(key),category:c.category||'General',source:pack,sourceId:pack+':'+key,revision:pack==='lobe'?LOBE_DATA_REVISION:ICONIFY_REVISION,license:c.license.spdx,kind:'rectangle',pack,aliases:[key]};
}
function full(pack,key,icon){
  const entry={...metadata(pack,key),icon};return validateComponent(entry)?entry:null;
}
export function buildNativeIndex(roots=dataRoots(),{packs=Object.keys(NATIVE_PACKS),log=()=>{},onIcon=()=>{}}={}){
  if(!roots.iconify||!roots.lobe)throw Error('Pinned native artwork dependencies are missing. Run the normal npm install.');
  const result={schema:1,iconify:ICONIFY_VERSION,lobe:LOBE_VERSION,collections:{},excluded:[],total:0,skipped:0};
  for(const pack of packs){
    const info=NATIVE_PACKS[pack];
    if(!info||!ELIGIBLE_LICENSES.has(info.license?.spdx)){result.excluded.push(pack);continue;}
    let keys,load;
    if(pack==='lobe'){
      const dir=path.join(roots.lobe,'icons');
      keys=fs.readdirSync(dir).filter(f=>f.endsWith('.svg')).map(f=>f.slice(0,-4)).sort();
      load=key=>{const file=path.join(dir,key+'.svg');if(fs.statSync(file).size>256*1024)throw Error('Large SVG');return nativeSVG(fs.readFileSync(file,'utf8'));};
    }else{
      const d=readPack(roots.iconify,pack);
      // Use the actual pinned collection license, not only our summary manifest.
      if(d.info?.license?.spdx&&d.info.license.spdx!==info.license.spdx)throw Error('License metadata mismatch for '+pack);
      keys=[...new Set([...Object.keys(d.icons),...Object.keys(d.aliases||{})])].sort();
      load=key=>nativeIcon(d,key);
    }
    const accepted=[];let skipped=0;
    for(const key of keys){let icon;try{if(!safeName.test(key))throw Error('Unsupported');icon=load(key);if(!full(pack,key,icon))throw Error('Unsupported');}catch{skipped++;continue;}onIcon(pack,key,icon);accepted.push(key);}
    result.collections[pack]={keys:accepted,skipped};result.total+=accepted.length;result.skipped+=skipped;
    log(pack+': '+accepted.length+' safe vectors, '+skipped+' unsupported');
  }
  return result;
}
export function writeNativeIndex(file=NATIVE_INDEX,roots=dataRoots(),options={}){
  const value=buildNativeIndex(roots,options);const tmp=file+'.tmp-'+process.pid;
  try{fs.writeFileSync(tmp,JSON.stringify(value));fs.renameSync(tmp,file);}finally{fs.rmSync(tmp,{force:true});}
  return value;
}
export function writeNativeArchive(file=NATIVE_ARCHIVE,roots=dataRoots(),options={}){
  const writer=createArchiveWriter(file);
  try{const index=buildNativeIndex(roots,{...options,onIcon:writer.add});return writer.complete(index);}finally{writer.abort();}
}
function validIndex(d){
  return [1,2].includes(d?.schema)&&d.iconify===ICONIFY_VERSION&&d.lobe===LOBE_VERSION&&d.collections&&typeof d.collections==='object'&&Object.entries(d.collections).every(([p,c])=>Object.hasOwn(NATIVE_PACKS,p)&&ELIGIBLE_LICENSES.has(NATIVE_PACKS[p].license?.spdx)&&Array.isArray(c.keys)&&c.keys.length<=100000&&c.keys.every(k=>typeof k==='string'&&safeName.test(k)));
}
export function createNativeCatalog({roots,indexFile=NATIVE_INDEX,index=null,archiveFile=NATIVE_ARCHIVE,disabled=process.env.ZELTRA_TEST_MINIMAL_ASSETS==='1'}={}){
  if(disabled)return null;
  // Explicit raw roots/index are supported for development and parity tests.
  // Published packages always take the archive path and never resolve npm data.
  const archive=!roots&&!index&&fs.existsSync(archiveFile)?openArchive(archiveFile):null;
  if(!archive){roots??=dataRoots();if(!roots.iconify||!roots.lobe)return null;}
  let data=archive?.index||index,byPack=null;const bodyCache=new Map();
  function loadIndex(){
    if(byPack)return byPack;
    if(!data){try{data=JSON.parse(fs.readFileSync(indexFile,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;data=buildNativeIndex(roots);}}
    if(!validIndex(data))throw Error('Invalid pinned native asset index; rebuild the installed package');
    byPack=new Map(Object.entries(data.collections));
    return byPack;
  }
  function get(id){
    if(typeof id!=='string')return null;const pos=id.indexOf(':'),pack=id.slice(0,pos),key=id.slice(pos+1);
    if(pos<1||!safeName.test(key))return null;
    loadIndex();
    if(archive){const icon=archive.get(pack,key);if(!icon)return null;const entry=full(pack,key,icon);if(!entry)throw Error('Invalid vector in native archive: '+id);return entry;}
    if(!byPack.get(pack)?.keys.includes(key))return null;
    try{
      if(pack==='lobe')return full(pack,key,nativeSVG(fs.readFileSync(path.join(roots.lobe,'icons',key+'.svg'),'utf8')));
      let d=bodyCache.get(pack);
      if(!d){d=readPack(roots.iconify,pack);if(bodyCache.size>=2)bodyCache.delete(bodyCache.keys().next().value);bodyCache.set(pack,d);}
      else{bodyCache.delete(pack);bodyCache.set(pack,d);}
      return full(pack,key,nativeIcon(d,key));
    }catch{return null;}
  }
  function matchingPacks({category='',pack='',exclude=new Set()}={}){
    return [...loadIndex()].filter(([p])=>!exclude.has(p)&&(!pack||pack==='all'||pack===p)&&(!category||category==='All'||category===(NATIVE_PACKS[p].category||'General')));
  }
  function page({offset=0,limit=48,...filter}={}){
    let total=0,items=[];
    for(const [p,info] of matchingPacks(filter)){
      const start=Math.max(0,offset-total),end=Math.min(info.keys.length,start+Math.max(0,limit-items.length));
      if(start<info.keys.length)for(let i=start;i<end;i++){const key=info.keys[i];items.push({id:p+':'+key,pack:p,key,score:1});}
      total+=info.keys.length;
    }
    return {total,items};
  }
  function* candidates({query='',category='',pack='',exclude=new Set()}={}){
    const q=normalizeQuery(query).slice(0,160),tokens=q.split(' ');
    for(const [p,info] of matchingPacks({category,pack,exclude})){
      for(const k of info.keys){
        let score=1;
        if(q){const label=k.toLowerCase().replace(/[._-]+/g,' '),id=p.replace(/-/g,' ')+' '+label;
          score=id===q?120:label===q?110:label.startsWith(q)||id.startsWith(q)?75:tokens.every(t=>id.includes(t))?45:0;}
        if(score)yield {id:p+':'+k,pack:p,key:k,score};
      }
    }
  }
  function exact(query,{category='',exclude=new Set()}={}){
    const q=String(query??'').trim();if(!q)return [];
    if(q.includes(':')){const id=q.split(':')[0];if(exclude.has(id))return [];const entry=get(q);return entry?[entry]:[];}
    const normalized=normalizeQuery(q),out=[];
    for(const ref of candidates({query:q,category,exclude})){
      if(ref.score!==110&&ref.score!==120||normalizeQuery(ref.key)!==normalized&&normalizeQuery(ref.id)!==normalized)continue;
      const c=get(ref.id);if(c)out.push(c);if(out.length>=10)break;
    }
    return out;
  }
  function packs(){
    return [...loadIndex()].map(([id,p])=>({id,name:NATIVE_PACKS[id].name,total:p.keys.length,skipped:p.skipped,revision:id==='lobe'?LOBE_DATA_REVISION:ICONIFY_REVISION,license:NATIVE_PACKS[id].license.spdx,source:id,bundled:true,author:NATIVE_PACKS[id].author,licenseUrl:NATIVE_PACKS[id].license.url,authorUrl:NATIVE_PACKS[id].authorUrl}));
  }
  return {get,candidates,page,exact,packs,storage:archive?'compressed':'raw',archiveStats:archive?.stats,summary:ref=>componentSummary(metadata(ref.pack,ref.key)),metadata:ref=>metadata(ref.pack,ref.key)};
}
