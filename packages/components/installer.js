// Explicit online install, fully local use afterward. Imported geometry is
// parsed and serialized; never execute code or fetch arbitrary agent URLs.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {PACK_ROOT,PACKS,SAFE_PACK,eligible,createRegistry} from './registry.js';
import {ICONIFY_REVISION} from './collections.js';
import {LOBE_REVISION,LOBE_SYMBOLS} from './lobe.js';
import {parseVector,encodeVector,validateComponent} from '../schema/vector.js';
const groups={technology:['logos','simple-icons','devicon','vscode-icons','skill-icons'],ai:['lobe','logos','simple-icons'],cloud:['gcp','logos','simple-icons'],engineering:['lucide','tabler','mdi','carbon','healthicons'],universal:['lucide','tabler','mdi','material-symbols','ph','bi','fluent','noto','twemoji','openmoji'],general:['lucide','tabler','mdi']};
const display=s=>s.replace(/[-_]/g,' ').replace(/\b\w/g,x=>x.toUpperCase());
const atomic=(file,content)=>{const tmp=file+'.'+crypto.randomUUID()+'.tmp';try{fs.writeFileSync(tmp,content,{flag:'wx',mode:0o600});fs.renameSync(tmp,file);}finally{try{fs.unlinkSync(tmp);}catch{}}};
async function download(url,max=128*1024*1024){
  const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(90000)});if(!r.ok)throw Error('Download failed: '+r.status);
  const reader=r.body.getReader(),chunks=[];let size=0;
  try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>max)throw Error('Pack exceeds byte limit');chunks.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
  return Buffer.concat(chunks,size).toString('utf8');
}
function safeIcon(i,defaults={}){
  if(i.rotate||i.hFlip||i.vFlip)throw Error('Unsupported icon transform');
  return {body:encodeVector(parseVector(i.body)),width:i.width??defaults.width??16,height:i.height??defaults.height??16,left:i.left??defaults.left??0,top:i.top??defaults.top??0,color:'#475569'};
}
function normalizeEntry(pack,name,icon,meta,aliases=[]){
  if(!/^[a-z0-9][a-z0-9._-]{0,130}$/i.test(name))throw Error('Invalid icon id');
  const entry={id:pack+':'+name,name:display(name),category:meta.category||'General',source:meta.source||pack,sourceId:pack+':'+name,revision:meta.revision,license:meta.license,aliases:[name,...aliases].slice(0,80),kind:'rectangle'};
  if(!validateComponent({...entry,icon}))throw Error('Unsafe icon');return {entry,icon};
}
function writePack(root,pack,meta,entries,icons,skipped){
  if(!entries.length)throw Error('No safe static vector assets found');fs.mkdirSync(root,{recursive:true,mode:0o700});
  const index={schema:1,pack,name:meta.name,license:meta.license,source:meta.source,revision:meta.revision,author:meta.author,licenseUrl:meta.licenseUrl,skipped,entries};
  const payload=JSON.stringify({schema:1,pack,icons});if(Buffer.byteLength(payload)>128*1024*1024)throw Error('Normalized pack too large');
  // Publish the index last. It names an immutable content-addressed payload;
  // a crash or failed download cannot leave a new index with old vectors.
  const digest=crypto.createHash('sha256').update(payload).digest('hex');
  const bodyFile=pack+'.icons.'+digest+'.json';
  atomic(path.join(root,bodyFile),payload);
  atomic(path.join(root,pack+'.index.json'),JSON.stringify({...index,bodyFile,digest}));
  console.log(pack+': '+entries.length+' installed, '+skipped+' unsupported/skipped; '+meta.license);
}
export function importIconify(json,{pack,meta,root=PACK_ROOT()}){
  if(!SAFE_PACK.test(pack)||pack==='core'||!json||typeof json.icons!=='object'||Array.isArray(json.icons)||!json.icons||Object.keys(json.icons).length>30000)throw Error('Invalid Iconify pack');
  const entries=[],icons=Object.create(null),aliases=new Map();let skipped=0;
  for(const [key,v] of Object.entries(json.aliases||{})){if(v&&!v.rotate&&!v.hFlip&&!v.vFlip&&typeof v.parent==='string'&&key.length<=160){if(!aliases.has(v.parent))aliases.set(v.parent,[]);aliases.get(v.parent).push(key);}}
  for(const [key,item] of Object.entries(json.icons)){try{const r=normalizeEntry(pack,key,safeIcon(item,json),meta,aliases.get(key)||[]);entries.push(r.entry);icons[r.entry.id]=r.icon;}catch{skipped++;}}
  writePack(root,pack,meta,entries,icons,skipped);return {installed:entries.length,skipped};
}
export function svgIcon(raw){
  const m=raw.trim().match(/^(?:<\?xml[^>]*\?>\s*)?<svg\b([^>]*)>([\s\S]*)<\/svg>\s*$/i);if(!m)throw Error('Expected one SVG');
  const attr=m[1],vb=attr.match(/\bviewBox\s*=\s*["']([^"']+)["']/i),v=vb?.[1].trim().split(/[\s,]+/).map(Number);
  if(!v||v.length!==4||!v.every(Number.isFinite)||v[2]<=0||v[3]<=0)throw Error('SVG needs viewBox');
  const body=m[2].replace(/<title>[^<]*<\/title>/gi,'').replace(/<desc>[^<]*<\/desc>/gi,'');
  const fill=attr.match(/\bfill\s*=\s*["']([^"']+)["']/)?.[1],rule=attr.match(/\bfill-rule\s*=\s*["']([^"']+)["']/)?.[1];
  const wrapped=(fill||rule)?'<g'+(fill?' fill="'+fill+'"':'')+(rule?' fill-rule="'+rule+'"':'')+'>'+body+'</g>':body;
  return safeIcon({body:wrapped,left:v[0],top:v[1],width:v[2],height:v[3]});
}
async function installLobe(root){
  const meta={name:'Lobe AI Icons',category:'AI & LLM',source:'lobe',revision:LOBE_REVISION,license:'MIT',author:'LobeHub',licenseUrl:'https://github.com/lobehub/lobe-icons/blob/'+LOBE_REVISION+'/LICENSE'};
  const entries=[],icons=Object.create(null);let skipped=0,cursor=0;
  async function worker(){while(cursor<LOBE_SYMBOLS.length){const item=LOBE_SYMBOLS[cursor++];let found=null;for(const variant of item.variants){try{const raw=await download('https://raw.githubusercontent.com/lobehub/lobe-icons/'+LOBE_REVISION+'/packages/static-svg/icons/'+variant+'.svg',256*1024);found=normalizeEntry('lobe',item.name,svgIcon(raw),meta);break;}catch{}}
      if(found){entries.push(found.entry);icons[found.entry.id]=found.icon;}else skipped++;}}
  await Promise.all(Array.from({length:6},worker));entries.sort((a,b)=>a.id.localeCompare(b.id));writePack(root,'lobe',meta,entries,icons,skipped);
}
async function installOne(pack,root){
  if(!Object.hasOwn(PACKS,pack)||!eligible(PACKS[pack]))throw Error('Unknown or non-commercial/restricted pack: '+pack);
  if(pack==='lobe')return installLobe(root);
  const c=PACKS[pack],json=JSON.parse(await download('https://raw.githubusercontent.com/iconify/icon-sets/'+ICONIFY_REVISION+'/json/'+pack+'.json'));
  if(json.prefix!==pack)throw Error('Pack prefix mismatch');
  importIconify(json,{root,pack,meta:{name:c.name,category:c.category,source:pack,revision:ICONIFY_REVISION,license:c.license.spdx,author:c.author,licenseUrl:c.license.url}});
}
export async function assetsCLI(args,root=PACK_ROOT()){
  const [action,target,...rest]=args;
  if(action==='list'){console.log(JSON.stringify(createRegistry(root).packs(),null,2));return 0;}
  if(action==='remove'){if(!target||!SAFE_PACK.test(target)||target==='core')throw Error('Invalid pack id');for(const suffix of ['.index.json','.icons.json'])fs.rmSync(path.join(root,target+suffix),{force:true});if(fs.existsSync(root))for(const f of fs.readdirSync(root))if(f.startsWith(target+'.icons.')&&/^[a-z0-9-]+\.icons\.[a-f0-9]{64}\.json$/.test(f))fs.rmSync(path.join(root,f),{force:true});return 0;}
  if(action==='import'){
    const [pack,license]=rest;if(!target||!SAFE_PACK.test(pack||'')||pack==='core'||Object.hasOwn(PACKS,pack)||!license||license.length>100)throw Error('Usage: --assets import PATH PACK_ID LICENSE (custom pack id)');
    const meta={name:display(pack),category:'Custom',source:'custom:'+pack,revision:'local',license};
    const input=path.resolve(target),stat=fs.lstatSync(input);if(stat.isSymbolicLink())throw Error('Symlink input not supported');
    if(stat.isFile()){if(stat.size>128*1024*1024)throw Error('Pack too large');importIconify(JSON.parse(fs.readFileSync(input,'utf8')),{root,pack,meta});return 0;}
    if(!stat.isDirectory())throw Error('Expected Iconify JSON or SVG directory');
    const entries=[],icons=Object.create(null);let skipped=0;
    function scan(dir,depth=0){if(depth>8||entries.length+skipped>=20000)return;for(const ent of fs.readdirSync(dir,{withFileTypes:true})){if(entries.length+skipped>=20000)break;const p=path.join(dir,ent.name);if(ent.isSymbolicLink())continue;if(ent.isDirectory()){scan(p,depth+1);continue;}if(!ent.isFile()||!ent.name.toLowerCase().endsWith('.svg'))continue;try{if(fs.statSync(p).size>256*1024)throw Error('large SVG');const name=path.relative(input,p).replace(/\\/g,'/').replace(/\.svg$/i,'').toLowerCase().replace(/[^a-z0-9._-]+/g,'-').slice(0,130),r=normalizeEntry(pack,name,svgIcon(fs.readFileSync(p,'utf8')),meta);if(Object.hasOwn(icons,r.entry.id))throw Error('Duplicate');entries.push(r.entry);icons[r.entry.id]=r.icon;}catch{skipped++;}}}
    scan(input);writePack(root,pack,meta,entries,icons,skipped);return 0;
  }
  if(action!=='install'&&action!=='update')throw Error('Usage: --assets list | install PACK|technology|ai|cloud|engineering|universal|all | update | remove PACK | import PATH PACK_ID LICENSE');
  const nativeIds=new Set(createRegistry(root).packs().available.filter(p=>p.bundled).map(p=>p.id));
  const requested=action==='update'?createRegistry(root).packs().installed.map(x=>x.id).filter(id=>Object.hasOwn(PACKS,id)):target==='all'?Object.keys(PACKS).filter(id=>eligible(PACKS[id])):(Object.hasOwn(groups,target)?groups[target]:[target]);
  const targets=requested.filter(id=>!nativeIds.has(id));if(targets.length!==requested.length)console.log('Native collections already included; update Zeltra to update its pinned artwork.');
  if(!targets.length)return 0;let failures=0;
  for(const pack of [...new Set(targets)]){try{if(typeof pack!=='string')throw Error('Missing pack');await installOne(pack,root);}catch(e){failures++;console.error(pack+': '+e.message);}}
  return failures?1:0;
}
