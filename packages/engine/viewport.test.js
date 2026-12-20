import test from 'node:test';
import assert from 'node:assert/strict';
import {worldViewport,visibleNode,visibleEdge} from './viewport.js';
import {routeOrthogonal} from './router.js';
import {createDocument} from '../schema/index.js';
test('viewport culling retains crossing connectors and excludes remote cards',()=>{
 const v=worldViewport({x:0,y:0,zoom:1},800,600),a={id:'a',x:-2000,y:0,w:100,h:80},b={id:'b',x:2000,y:0,w:100,h:80},far={id:'far',x:9000,y:9000,w:80,h:80};
 const map=new Map([a,b,far].map(n=>[n.id,n]));
 assert.equal(visibleNode(a,v),false);assert.equal(visibleNode({x:0,y:0,w:20,h:20},v),true);
 assert.equal(visibleEdge({from:'a',to:'b'},map,v),true);
 assert.equal(visibleEdge({from:'far',to:'far'},map,v),false);
});
test('extended routing corridor can avoid an obstacle taller than the old corridor',()=>{
 const d=createDocument({nodes:[{id:'a',x:0,y:0,w:100,h:80},{id:'b',x:600,y:0,w:100,h:80},{id:'wall',x:260,y:-125,w:120,h:330}],edges:[{id:'e',from:'a',to:'b',routing:'elbow',fromPort:'east',toPort:'west'}]});
 const m=new Map(d.nodes.map(n=>[n.id,n])),r=routeOrthogonal(m.get('a'),m.get('b'),d.edges[0],m);
 assert.ok(r.clear);assert.ok(r.points.some(p=>p[1]<=-129||p[1]>=209));assert.deepEqual(routeOrthogonal(m.get('a'),m.get('b'),d.edges[0],m),r);
});
