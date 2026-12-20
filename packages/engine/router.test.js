import test from 'node:test';
import assert from 'node:assert/strict';
import {createDocument} from '../schema/index.js';
import {getEdgeGeometry,hitTestEdge,exportToSVG} from './index.js';
const doc=createDocument({nodes:[{id:'a',x:0,y:0,w:100,h:80},{id:'b',x:400,y:0,w:100,h:80},{id:'obstacle',x:200,y:-20,w:80,h:120}],edges:[{id:'e',from:'a',to:'b',routing:'elbow',fromPort:'east',toPort:'west'}]});
const map=()=>new Map(doc.nodes.map(n=>[n.id,n]));
test('orthogonal route detours around a card and shares SVG and hit-test geometry',()=>{
  const g=getEdgeGeometry(doc.edges[0],map());assert.equal(g.clear,true);
  assert.ok(g.points.length>=4);
  assert.ok(g.points.some(p=>p[1]<=-24||p[1]>=104));
  for(let i=1;i<g.points.length;i++){const a=g.points[i-1],b=g.points[i];assert.ok(a[0]===b[0]||a[1]===b[1]);assert.ok(hitTestEdge(doc.edges[0],map(),(a[0]+b[0])/2,(a[1]+b[1])/2,1));}
  const route=g.points.map(([x,y],i)=>(i?'L ':'M ')+x+' '+y).join(' ');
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
