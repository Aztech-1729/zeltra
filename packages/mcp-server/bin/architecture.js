// Repository structure diagram from tracked file paths and local JS/TS imports.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
const id=(prefix,s)=>prefix+'_'+crypto.createHash('sha256').update(s).digest('hex').slice(0,16);
const seed=s=>parseInt(crypto.createHash('sha256').update(s).digest('hex').slice(0,7),16);
const ignored=/^(?:node_modules|vendor|dist|build|coverage|\.git|\.zeltra|\.github)(?:\/|$)/;
export function repositoryArchitecture(root,{createDocument,createNode,createEdge}){
  const tracked=execFileSync('git',['ls-files','-z'],{cwd:root,encoding:'utf8',maxBuffer:16*1024*1024,windowsHide:true,stdio:['ignore','pipe','pipe']}).split('\0').filter(f=>f&&!ignored.test(f)).sort().slice(0,15000);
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
    if(src.includes('\0'))continue;
    const imports=src.matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)['"](\.[^'"\r\n]+)['"]/g);
    for(const m of imports){
      const target=path.posix.normalize(path.posix.join(path.posix.dirname(f),m[1]));
      const tsRewrite=/\.m?js$/.test(target)?[target.replace(/\.mjs$/,'.mts'),target.replace(/\.js$/,'.ts'),target.replace(/\.js$/,'.tsx')]:[];
      const candidates=[target,...['.js','.ts','.tsx','.jsx','.mjs','.cjs','.mts','.cts','/index.js','/index.ts','/index.tsx','/index.jsx'].map(e=>target+e),...tsRewrite];
      const found=candidates.find(p=>files.has(p));if(!found)continue;
      const a=group(f),b=group(found);if(a===b||!kept.has(b))continue;
      const key=JSON.stringify([a,b]);links.set(key,(links.get(key)||0)+1);
    }
  }
  const nodes=names.map((g,i)=>createNode({id:id('repo',g),seed:seed(g),x:(i%5)*250,y:Math.floor(i/5)*145,w:210,h:90,label:g+'\n'+groups.get(g)+' tracked files',style:{fill:'#e0f2fe',stroke:'#0369a1'}}));
  const edges=[...links].map(([key,count])=>{const [a,b]=JSON.parse(key);return createEdge({id:id('dep',key),seed:seed(key),from:id('repo',a),to:id('repo',b),label:count+' local imports',routing:'curved'});});
  return createDocument({boardId:id('architecture',tracked.join('\n')),title:'Repository architecture (tracked paths; inferred JS/TS imports)',nodes,edges});
}


// The namespace is scoped to the explicitly selected local Git worktree.
// Existing layout is preserved; new nodes are appended, removed nodes/links
// are proposals, and unrelated user content cannot be silently deleted.
export function buildArchitectureProposal(board,source,root,styleNode){
  const scope=id('scope',fs.realpathSync(root)),prefix='arch:'+scope+':';
  const ownedNodes=board.nodes.filter(n=>n.id.startsWith(prefix)),ownedEdges=board.edges.filter(e=>e.id.startsWith(prefix));
  if([...ownedNodes,...ownedEdges].some(n=>n.diff?.state!=='committed'||n.locked))throw Error('Review or unlock the existing architecture proposal first');
  const oldNodes=new Map(ownedNodes.map(n=>[n.id,n])),oldEdges=new Map(ownedEdges.map(e=>[e.id,e]));
  const newNodes=source.nodes.map(n=>({...n,id:prefix+n.id})),newEdges=source.edges.map(e=>({...e,id:prefix+e.id,from:prefix+e.from,to:prefix+e.to}));
  const newIds=new Set(newNodes.map(n=>n.id)),newEdgeIds=new Set(newEdges.map(e=>e.id)),removed=ownedNodes.filter(n=>!newIds.has(n.id)).map(n=>n.id),removing=new Set(removed);
  if(board.edges.some(e=>!e.id.startsWith(prefix)&&(removing.has(e.from)||removing.has(e.to))))throw Error('A removed architecture node has a manual connector; review that connector first');
  const addNodes=[],editNodes=[],addEdges=[],editEdges=[],deleteEdgeIds=ownedEdges.filter(e=>!newEdgeIds.has(e.id)).map(e=>e.id);
  const right=board.nodes.reduce((m,n)=>Number.isFinite(n.x+n.w)?Math.max(m,n.x+n.w):m,-160)+160;
  const prepared=newNodes.filter(n=>!oldNodes.has(n.id)).map(n=>styleNode?styleNode({...n,component:undefined,role:'service'},{theme:'auto'}):n);
  const strideX=Math.max(360,...prepared.map(n=>n.w+80)),strideY=Math.max(180,...prepared.map(n=>n.h+70));
  prepared.forEach((n,i)=>addNodes.push({...n,component:null,x:right+(i%4)*strideX,y:Math.floor(i/4)*strideY}));
  for(const n of newNodes){
    const old=oldNodes.get(n.id);if(!old||old.label===n.label)continue;
    const sized=styleNode?styleNode({...old,label:n.label},{theme:old.style?.theme||'auto'}):old;
    editNodes.push({id:n.id,updates:{label:n.label,w:Math.max(old.w,sized.w),h:Math.max(old.h,sized.h)}});
  }
  for(const e of newEdges){const old=oldEdges.get(e.id);if(!old)addEdges.push({...e,routing:'elbow',style:{...e.style,roughness:0}});else if(old.label!==e.label)editEdges.push({id:e.id,updates:{label:e.label}});}
  const count=addNodes.length+editNodes.length+removed.length+addEdges.length+editEdges.length+deleteEdgeIds.length;
  return {scope,count,proposal:{agentId:'agt_arch',reason:'Local Git architecture synchronization (tracked paths and inferred JS/TS imports)',diffGroupId:'architecture:'+scope,design:'sketch',layout:'manual',addNodes,editNodes,deleteNodeIds:removed,addEdges,editEdges,deleteEdgeIds}};
}
