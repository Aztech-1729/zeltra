// Conservative view culling. Never changes native document/export geometry.
// Edges whose endpoints are offscreen may still cross the visible viewport.
const intersects=(a,b)=>a.x<=b.x+b.w&&a.x+a.w>=b.x&&a.y<=b.y+b.h&&a.y+a.h>=b.y;
export function worldViewport(camera,width,height){
 const z=Math.max(.001,camera.zoom);return {x:camera.x-width/(2*z),y:camera.y-height/(2*z),w:width/z,h:height/z};
}
export function visibleNode(n,viewport){
 if(n.kind==='freehand')return true; // imported freehand points may exceed stored bounds
 const pad=Math.max(24,(n.style?.strokeWidth||2)+12);
 return intersects({x:n.x-pad,y:n.y-pad,w:n.w+2*pad,h:n.h+2*pad},viewport);
}
export function visibleEdge(e,map,viewport){
 const a=map.get(e.from),b=map.get(e.to);if(!a||!b)return false;
 // Curved controls are bounded at 500 world units; router search corridor
 // is 240. Include label/arrow extent conservatively.
 const pad=540+Math.min(100000,String(e.label||'').length*12),x=Math.min(a.x,b.x)-pad,y=Math.min(a.y,b.y)-pad;
 return intersects({x,y,w:Math.max(a.x+a.w,b.x+b.w)+pad-x,h:Math.max(a.y+a.h,b.y+b.h)+pad-y},viewport);
}
