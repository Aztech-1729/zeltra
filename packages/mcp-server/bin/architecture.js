// Repository structure diagram from tracked file paths and local JS/TS imports.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
const id=(prefix,s)=>prefix+'_'+crypto.createHash('sha256').update(s).digest('hex').slice(0,16);
const seed=s=>parseInt(crypto.createHash('sha256').update(s).digest('hex').slice(0,7),16);
const ignored=/^(?:node_modules|vendor|dist|build|coverage|\.git|\.zeltra|\.github)(?:\/|$)/;
export function repositoryArchitecture(root,{createDocument,createNode,createEdge}){
  const tracked=execFileSync('git',['ls-files','-z'],{cwd:root,encoding:'utf8',maxBuffer:16*1024*1024}).split('\0').filter(f=>f&&!ignored.test(f)).sort().slice(0,15000);
  const files=new Set(tracked), group=f=>f.includes('/')?f.split('/')[0]:'(root)';
  const groups=new Map();
  for(const f of tracked){const g=group(f);groups.set(g,(groups.get(g)||0)+1);}
  const names=[...groups].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,48).map(x=>x[0]);
  const kept=new Set(names),links=new Map(),rootReal=fs.realpathSync(root);
  let scanned=0;
  for(const f of tracked){
    if(scanned>=3000)break;
    if(!/\.(?:[cm]?[jt]sx?)$/.test(f)||!kept.has(group(f)))continue;
    let full;
    try{full=fs.realpathSync(path.join(root,f));const rel=path.relative(rootReal,full);
      if(rel.startsWith('..')||path.isAbsolute(rel)||fs.lstatSync(path.join(root,f)).isSymbolicLink()||!fs.statSync(full).isFile()||fs.statSync(full).size>256000)continue;
    }catch{continue;}
    scanned++;
    let src;try{src=fs.readFileSync(full,'utf8');}catch{continue;}
    const imports=src.matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)['"](\.[^'"\r\n]+)['"]/g);
    for(const m of imports){
      const target=path.posix.normalize(path.posix.join(path.posix.dirname(f),m[1]));
      const candidates=[target,...['.js','.ts','.tsx','.jsx','.mjs','.cjs','/index.js','/index.ts'].map(e=>target+e)];
      const found=candidates.find(p=>files.has(p));if(!found)continue;
      const a=group(f),b=group(found);if(a===b||!kept.has(b))continue;
      const key=JSON.stringify([a,b]);links.set(key,(links.get(key)||0)+1);
    }
  }
  const nodes=names.map((g,i)=>createNode({id:id('repo',g),seed:seed(g),x:(i%5)*250,y:Math.floor(i/5)*145,w:210,h:90,label:g+'\n'+groups.get(g)+' tracked files',style:{fill:'#e0f2fe',stroke:'#0369a1'}}));
  const edges=[...links].map(([key,count])=>{const [a,b]=JSON.parse(key);return createEdge({id:id('dep',key),seed:seed(key),from:id('repo',a),to:id('repo',b),label:count+' local imports',routing:'curved'});});
  return createDocument({boardId:id('architecture',tracked.join('\n')),title:'Repository architecture (tracked paths; inferred JS/TS imports)',nodes,edges});
}
