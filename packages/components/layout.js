// Deterministic layered layout. Graph cycles are placed in stable bounded
// lanes instead of failing or overlapping. No external runtime dependency.
export function layoutGraph(nodes,edges,{direction='LR',gap=100,laneGap=42,origin={x:0,y:0},refineOrder=false}={}){
  if(!Array.isArray(nodes)||!Array.isArray(edges)||nodes.length>1000||edges.length>4000)throw Error('Layout is limited to 1000 nodes / 4000 edges');
  if(!['LR','TB'].includes(direction))throw Error('Direction must be LR or TB');
  if(!Number.isFinite(gap)||gap<24||gap>1000||!Number.isFinite(laneGap)||laneGap<12||laneGap>1000||!Number.isFinite(origin.x)||!Number.isFinite(origin.y))throw Error('Invalid layout geometry');
  const map=new Map(nodes.map(n=>[n.id,n]));if(map.size!==nodes.length||nodes.some(n=>typeof n.id!=='string'||!Number.isFinite(n.w)||n.w<=0||!Number.isFinite(n.h)||n.h<=0))throw Error('Invalid layout nodes');
  const outgoing=new Map(nodes.map(n=>[n.id,[]])),incoming=new Map(nodes.map(n=>[n.id,[]])),indegree=new Map(nodes.map(n=>[n.id,0])),rank=new Map(nodes.map(n=>[n.id,0]));
  for(const e of edges){if(!map.has(e.from)||!map.has(e.to)||e.from===e.to)continue;outgoing.get(e.from).push(e.to);incoming.get(e.to).push(e.from);indegree.set(e.to,indegree.get(e.to)+1);}
  const q=nodes.filter(n=>indegree.get(n.id)===0).map(n=>n.id),seen=new Set();let maxRank=0;
  for(let i=0;i<q.length;i++){const id=q[i];seen.add(id);const r=rank.get(id);maxRank=Math.max(maxRank,r);for(const dst of outgoing.get(id)){rank.set(dst,Math.max(rank.get(dst),r+1));indegree.set(dst,indegree.get(dst)-1);if(indegree.get(dst)===0)q.push(dst);}}
  let cycleIndex=0;for(const n of nodes)if(!seen.has(n.id))rank.set(n.id,maxRank+(seen.size?1:0)+Math.floor(cycleIndex++/12));
  const layers=new Map();for(const n of nodes){const r=rank.get(n.id);if(!layers.has(r))layers.set(r,[]);layers.get(r).push(n);}
  const sorted=[...layers.keys()].sort((a,b)=>a-b),orders=new Map();
  for(const r of sorted){const list=layers.get(r);const bary=n=>{const peers=incoming.get(n.id).filter(x=>orders.has(x));return peers.length?peers.reduce((s,x)=>s+orders.get(x),0)/peers.length:Number.MAX_SAFE_INTEGER;};list.sort((a,b)=>bary(a)-bary(b)||a.id.localeCompare(b.id));list.forEach((n,i)=>orders.set(n.id,i));}
  // Optional alternating barycentric sweeps minimize crossings in both
  // directions. Existing callers keep the original ordering by default.
  if(refineOrder){
    const sweep=(ranks,peers)=>{for(const r of ranks){const list=layers.get(r);const bary=n=>{const p=peers.get(n.id).filter(x=>orders.has(x)&&rank.get(x)!==r);return p.length?p.reduce((s,x)=>s+orders.get(x),0)/p.length:orders.get(n.id);};list.sort((a,b)=>bary(a)-bary(b)||orders.get(a.id)-orders.get(b.id)||a.id.localeCompare(b.id));list.forEach((n,i)=>orders.set(n.id,i));}};
    for(let i=0;i<3;i++){sweep([...sorted].reverse(),outgoing);sweep(sorted,incoming);}
  }
  let axis=direction==='LR'?origin.x:origin.y;const out=[];
  for(const r of sorted){const list=layers.get(r),along=n=>direction==='LR'?n.w:n.h,across=n=>direction==='LR'?n.h:n.w,extent=Math.max(...list.map(along)),total=list.reduce((s,n)=>s+across(n),0)+laneGap*(list.length-1);let cross=(direction==='LR'?origin.y:origin.x)-total/2;
    for(const n of list){out.push({id:n.id,x:direction==='LR'?axis+(extent-n.w)/2:cross,y:direction==='LR'?cross:axis+(extent-n.h)/2});cross+=across(n)+laneGap;}axis+=extent+gap;}
  return out;
}
export function inspectDiagram(nodes,edges,{maxIssues=100}={}){
  if(!Array.isArray(nodes)||!Array.isArray(edges)||nodes.length>5000||edges.length>10000)throw Error('Diagram inspection limit exceeded');
  const issues=[],map=new Map(),ids=new Set(),add=(type,data)=>{if(issues.length<maxIssues)issues.push({type,...data});};
  for(const n of nodes){if(ids.has(n.id))add('duplicate-id',{id:n.id});ids.add(n.id);map.set(n.id,n);if(![n.x,n.y,n.w,n.h].every(Number.isFinite)||n.w<=0||n.h<=0)add('invalid-geometry',{id:n.id});}
  for(const e of edges){if(e.id&&ids.has(e.id))add('duplicate-id',{id:e.id});if(e.id)ids.add(e.id);if(!map.has(e.from)||!map.has(e.to))add('dangling-edge',{id:e.id,from:e.from,to:e.to});}
  const boxes=nodes.filter(n=>n.kind!=='frame'&&n.diff?.state!=='deleted'&&[n.x,n.y,n.w,n.h].every(Number.isFinite)&&n.w>0&&n.h>0).sort((a,b)=>a.x-b.x);
  for(let i=0;i<boxes.length&&issues.length<maxIssues;i++){const a=boxes[i];for(let j=i+1;j<boxes.length&&boxes[j].x<a.x+a.w&&issues.length<maxIssues;j++){const b=boxes[j];if(a.y<b.y+b.h&&b.y<a.y+a.h)add('overlap',{nodes:[a.id,b.id]});}}
  return {ok:issues.length===0,issues,truncated:issues.length>=maxIssues};
}
