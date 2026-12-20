import test from 'node:test';
import assert from 'node:assert/strict';
import {createDocument} from '../schema/index.js';
import {getEdgeGeometry,hitTestEdge,exportToSVG,orthogonalSVGPath,polylineGeometry,resolveEdgeLabelPosition,routeOrthogonal} from './index.js';
import {contrastInk,estimateWidth,textBox} from './typography.js';
const doc=createDocument({nodes:[{id:'a',x:0,y:0,w:100,h:80},{id:'b',x:400,y:0,w:100,h:80},{id:'obstacle',x:200,y:-20,w:80,h:120}],edges:[{id:'e',from:'a',to:'b',routing:'elbow',fromPort:'east',toPort:'west'}]});
const map=()=>new Map(doc.nodes.map(n=>[n.id,n]));
test('orthogonal route detours around a card and shares SVG and hit-test geometry',()=>{
  const g=getEdgeGeometry(doc.edges[0],map());assert.equal(g.clear,true);
  assert.ok(g.points.length>=4);
  assert.ok(g.points.some(p=>p[1]<=-24||p[1]>=104));
  for(let i=1;i<g.points.length;i++){const a=g.points[i-1],b=g.points[i];assert.ok(a[0]===b[0]||a[1]===b[1]);assert.ok(hitTestEdge(doc.edges[0],map(),(a[0]+b[0])/2,(a[1]+b[1])/2,1));}
  const route=orthogonalSVGPath(g.points);
  assert.ok(exportToSVG(doc).includes(route));
});
test('mixed port orientations point outward and invalidate cache after moving nodes',()=>{
  const edge={...doc.edges[0],fromPort:'south',toPort:'north'};
  const g=getEdgeGeometry(edge,map());assert.ok(g.points[1][1]>g.points[0][1]);
  assert.ok(g.points.at(-2)[1]<g.points.at(-1)[1]);
  const moved=structuredClone(doc);moved.nodes[1].y=300;
  const h=getEdgeGeometry(edge,new Map(moved.nodes.map(n=>[n.id,n])));
  assert.notDeepEqual(g.points,h.points);
  const curved=getEdgeGeometry({...edge,routing:'curved'},map());
  assert.ok(curved.cy1>curved.y1&&curved.cy2<curved.y2);
});
test('router and typography guard degenerate coordinates and translucent fills',()=>{
  assert.doesNotThrow(()=>polylineGeometry([]));
  assert.equal(polylineGeometry([[10,20]]).lx,10);
  const bad=routeOrthogonal({id:'a',x:NaN,y:0,w:10,h:10},{id:'b',x:100,y:0,w:10,h:10},{},new Map());
  assert.equal(bad.clear,false);
  assert.equal(orthogonalSVGPath([[0,0],[10,20]]),'M 0 0 L 10 20');
  assert.equal(estimateWidth(null,14),0);
  assert.ok(textBox({kind:'diamond',x:0,y:0,w:-10,h:0}).w>0);
  assert.equal(contrastInk('#0f172a80',true),'#ffffff');
  assert.equal(contrastInk('rgba(255, 255, 255, 0.9)',true),'#111827');
  assert.equal(contrastInk('rgba(15.5, 23.2, 42.1, 0.95)',false),'#ffffff');
});
test('edge labels avoid overlapping cards and render above foreground nodes and connector lines in SVG',()=>{
  const overlapDoc=createDocument({
    nodes:[
      {id:'src',x:0,y:0,w:180,h:90,label:'SHA256 Signed Releases'},
      {id:'dst',x:220,y:0,w:180,h:90,label:'Daemon'},
      {id:'blocker',x:150,y:-10,w:120,h:110,label:'Card'}
    ],
    edges:[{id:'e1',from:'src',to:'dst',label:'single binary',routing:'straight'}]
  });
  const nmap=new Map(overlapDoc.nodes.map(n=>[n.id,n]));
  const g=getEdgeGeometry(overlapDoc.edges[0],nmap);
  const pos=resolveEdgeLabelPosition(g,nmap,96,20);
  const b=overlapDoc.nodes[2];
  const overlaps=pos.x+48>b.x&&pos.x-48<b.x+b.w&&pos.y+10>b.y&&pos.y-10<b.y+b.h;
  assert.equal(overlaps,false);
  const svg=exportToSVG(overlapDoc);
  const cardIdx=svg.indexOf('SHA256');
  const lblIdx=svg.indexOf('single binary');
  assert.ok(cardIdx>-1&&lblIdx>cardIdx,'edge label must render above foreground nodes');
});
