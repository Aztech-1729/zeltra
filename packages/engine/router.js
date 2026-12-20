// Bounded orthogonal router. All drawing, hit-testing and SVG exports share
// the same path. Obstacle clearance is best effort for overlapping endpoints
// or exceptionally dense boards; a port-aware fallback always renders.
const DIR={north:[0,-1],south:[0,1],east:[1,0],west:[-1,0]};
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
const len=(a,b)=>Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1]);
const move=(p,dir,d)=>[p[0]+DIR[dir][0]*d,p[1]+DIR[dir][1]*d];
const rect=n=>({l:n.x-4,r:n.x+n.w+4,t:n.y-4,b:n.y+n.h+4});
function clear(a,b,boxes){
  if(a[0]===b[0])return !boxes.some(r=>a[0]>r.l&&a[0]<r.r&&Math.max(a[1],b[1])>r.t&&Math.min(a[1],b[1])<r.b);
  if(a[1]===b[1])return !boxes.some(r=>a[1]>r.t&&a[1]<r.b&&Math.max(a[0],b[0])>r.l&&Math.min(a[0],b[0])<r.r);
  return false;
}
function simplify(points){
  const out=[];
  for(const p of points){if(out.length&&same(out.at(-1),p))continue;
    if(out.length>=2){const a=out.at(-2),b=out.at(-1);
      if((a[0]===b[0]&&b[0]===p[0]||a[1]===b[1]&&b[1]===p[1])&&len(a,b)+len(b,p)===len(a,p))out.pop();}
    out.push(p);
  }return out;
}
const pathCost=p=>p.slice(1).reduce((s,b,i)=>s+len(p[i],b),0)+Math.max(0,p.length-2)*18;
export function edgePorts(a,b,edge={}){
  const dx=b.x+b.w/2-a.x-a.w/2,dy=b.y+b.h/2-a.y-a.h/2,h=Math.abs(dx)>=Math.abs(dy);
  return {from:DIR[edge.fromPort]?edge.fromPort:h?(dx>=0?'east':'west'):(dy>=0?'south':'north'),to:DIR[edge.toPort]?edge.toPort:h?(dx>=0?'west':'east'):(dy>=0?'north':'south')};
}
export function anchor(n,port,pad=6){
  return {north:[n.x+n.w/2,n.y-pad],south:[n.x+n.w/2,n.y+n.h+pad],west:[n.x-pad,n.y+n.h/2],east:[n.x+n.w+pad,n.y+n.h/2]}[port];
}

// Bounded rectilinear visibility grid for cases where 2–4 bends are
// insufficient. Grid coordinates lie on obstacle boundaries; A* penalizes
// bends and never accepts an intersection as a successful route.
function gridPath(s,t,boxes,range){
  if(boxes.length>40)return null;
  const xs=[...new Set([s[0],t[0],range.l,range.r,...boxes.flatMap(r=>[Math.max(range.l,r.l),Math.min(range.r,r.r)])])].filter(x=>x>=range.l&&x<=range.r).sort((a,b)=>a-b);
  const ys=[...new Set([s[1],t[1],range.t,range.b,...boxes.flatMap(r=>[Math.max(range.t,r.t),Math.min(range.b,r.b)])])].filter(y=>y>=range.t&&y<=range.b).sort((a,b)=>a-b);
  if(xs.length*ys.length>8000)return null;
  const cols=xs.length,rows=ys.length,point=i=>[xs[i%cols],ys[Math.floor(i/cols)]],start=ys.indexOf(s[1])*cols+xs.indexOf(s[0]),end=ys.indexOf(t[1])*cols+xs.indexOf(t[0]);
  const blocked=new Uint8Array(cols*rows);
  for(let i=0;i<blocked.length;i++){const [x,y]=point(i);blocked[i]=boxes.some(r=>x>r.l&&x<r.r&&y>r.t&&y<r.b)?1:0;}
  if(blocked[start]||blocked[end])return null;
  const heap=[],dist=new Map(),previous=new Map();
  const push=v=>{let i=heap.length;heap.push(v);while(i){const p=(i-1)>>1;if(heap[p].f<=v.f)break;heap[i]=heap[p];i=p;}heap[i]=v;};
  const pop=()=>{const top=heap[0],v=heap.pop();if(heap.length){let i=0;while(i*2+1<heap.length){let j=i*2+1;if(j+1<heap.length&&heap[j+1].f<heap[j].f)j++;if(heap[j].f>=v.f)break;heap[i]=heap[j];i=j;}heap[i]=v;}return top;};
  const root=start*3+2;dist.set(root,0);push({id:root,g:0,f:len(s,t)});
  let expansions=0;
  while(heap.length&&expansions++<16000){
    const current=pop();if(dist.get(current.id)!==current.g)continue;
    const at=Math.floor(current.id/3),axis=current.id%3;
    if(at===end){const path=[];let id=current.id;while(id!==undefined){path.push(point(Math.floor(id/3)));id=previous.get(id);}return simplify(path.reverse());}
    const x=at%cols,y=Math.floor(at/cols),choices=[[x-1,y,0],[x+1,y,0],[x,y-1,1],[x,y+1,1]],a=point(at);
    for(const [nx,ny,dir] of choices){
      if(nx<0||ny<0||nx>=cols||ny>=rows)continue;
      const index=ny*cols+nx;if(blocked[index])continue;const b=point(index);
      if(!clear(a,b,boxes))continue;
      const id=index*3+dir,g=current.g+len(a,b)+(axis!==2&&axis!==dir?18:0);
      if(g>=(dist.get(id)??Infinity))continue;
      dist.set(id,g);previous.set(id,current.id);push({id,g,f:g+len(b,t)});
    }
  }
  return null;
}

const cache=new Map();
export function routeOrthogonal(a,b,edge,nodeMap){
  const ports=edgePorts(a,b,edge);
  if(![a?.x,a?.y,a?.w,a?.h,b?.x,b?.y,b?.w,b?.h].every(Number.isFinite))return {points:[[0,0],[0,0]],clear:false,ports};
  const start=anchor(a,ports.from),end=anchor(b,ports.to);
  const s=move(start,ports.from,16),t=move(end,ports.to,16);
  const minX=Math.min(s[0],t[0]),maxX=Math.max(s[0],t[0]),minY=Math.min(s[1],t[1]),maxY=Math.max(s[1],t[1]);
  // Limit candidates to nearby obstacles; retain all boxes intersecting the
  // corridor so we never claim a clear path when it crosses a nearby node.
  const margin=240,boxes=[];
  for(const n of nodeMap.values()){
    if(!n||n.kind==='frame'||n.kind==='freehand'||n.diff?.state==='deleted'||![n.x,n.y,n.w,n.h].every(Number.isFinite))continue;
    const r=rect(n);
    if(r.r>=minX-margin&&r.l<=maxX+margin&&r.b>=minY-margin&&r.t<=maxY+margin)boxes.push(r);
  }
  const key=JSON.stringify([start,end,ports,boxes]);if(key.length<16000&&cache.has(key))return cache.get(key);
  let best=null,cost=Infinity;
  function consider(middle){
    const p=simplify([start,...middle,end]);
    if(p.some(([x,y])=>x<minX-margin||x>maxX+margin||y<minY-margin||y>maxY+margin))return;
    if(!p.slice(1).every((q,i)=>clear(p[i],q,boxes)))return;
    // Stubs must not reverse into their own ports.
    if(p.length<2)return;
    const first=p[1],last=p.at(-2);
    if((first[0]-start[0])*DIR[ports.from][0]+(first[1]-start[1])*DIR[ports.from][1]<=0)return;
    if((last[0]-end[0])*DIR[ports.to][0]+(last[1]-end[1])*DIR[ports.to][1]<=0)return;
    const c=pathCost(p);if(c<cost){cost=c;best=p;}
  }
  // Preserve the familiar central elbow when it has equal routing cost.
  if(['east','west'].includes(ports.from)&&['east','west'].includes(ports.to)){
    const mid=(start[0]+end[0])/2;consider([s,[mid,s[1]],[mid,t[1]],t]);
  }else if(['north','south'].includes(ports.from)&&['north','south'].includes(ports.to)){
    const mid=(start[1]+end[1])/2;consider([s,[s[0],mid],[t[0],mid],t]);
  }
  consider([s,[t[0],s[1]],t]);consider([s,[s[0],t[1]],t]);
  const xs=[(s[0]+t[0])/2,minX-32,maxX+32],ys=[(s[1]+t[1])/2,minY-32,maxY+32];
  // Bounded corridor candidates include edges of the closest obstacles.
  if(boxes.length<=40)for(const r of boxes){xs.push(r.l,r.r);ys.push(r.t,r.b);}
  for(const x of xs)consider([s,[x,s[1]],[x,t[1]],t]);
  for(const y of ys)consider([s,[s[0],y],[t[0],y],t]);
  // For mixed ports and more complex blockages, search two additional bends.
  if(!best&&boxes.length<=24){
    const ux=[...new Set(xs)],uy=[...new Set(ys)];
    for(const x of ux)for(const y of uy){
      consider([s,[x,s[1]],[x,y],[t[0],y],t]);
      consider([s,[s[0],y],[x,y],[x,t[1]],t]);
    }
  }
  if(!best){const p=gridPath(s,t,boxes,{l:minX-margin,r:maxX+margin,t:minY-margin,b:maxY+margin});if(p)consider(p);}
  const result={points:best||simplify([start,s,[t[0],s[1]],t,end]),clear:!!best,ports};
  if(key.length<16000){if(cache.size>=512)cache.delete(cache.keys().next().value);cache.set(key,result);}
  return result;
}
export function polylineGeometry(points){
  if(!Array.isArray(points)||!points.length)return {startAngle:0,endAngle:0,lx:0,ly:-10};
  if(points.length===1)return {startAngle:0,endAngle:0,lx:points[0][0],ly:points[0][1]-10};
  const start=points[0],next=points[1],end=points.at(-1),prev=points.at(-2);
  let longest=0,label=[(start[0]+end[0])/2,(start[1]+end[1])/2];
  for(let i=1;i<points.length;i++){const l=len(points[i-1],points[i]);if(l>longest){longest=l;label=[(points[i-1][0]+points[i][0])/2,(points[i-1][1]+points[i][1])/2];}}
  return {startAngle:Math.atan2(start[1]-next[1],start[0]-next[0]),endAngle:Math.atan2(end[1]-prev[1],end[0]-prev[0]),lx:label[0],ly:label[1]-10};
}
export function orthogonalSVGPath(points){return points.map(([x,y],i)=>i===0?'M '+x+' '+y:points[i-1][1]===y?'H '+x:points[i-1][0]===x?'V '+y:'L '+x+' '+y).join(' ');}
export function portVector(port){return DIR[port]||[1,0];}
