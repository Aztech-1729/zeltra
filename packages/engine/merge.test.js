import test from 'node:test';
import assert from 'node:assert/strict';
import {createDocument,createNode,createEdge} from '../schema/index.js';
import {mergeBoards} from './merge.js';
function fixture(){return createDocument({boardId:'test',nodes:[createNode({id:'a'}),createNode({id:'b'})]});}
test('three way merge combines independent nodes and fields',()=>{
  const base=fixture(),l=structuredClone(base),r=structuredClone(base);
  l.nodes[0].label='local';r.nodes[0].x=100;r.nodes[1].label='remote';
  const m=mergeBoards(base,l,r);assert.equal(m.ok,true);assert.equal(m.document.nodes[0].label,'local');assert.equal(m.document.nodes[0].x,100);assert.equal(m.document.nodes[1].label,'remote');
});
test('same-field edits and deletion versus edit are conflicts',()=>{
  const base=fixture(),l=structuredClone(base),r=structuredClone(base);
  l.nodes[0].label='left';r.nodes[0].label='right';assert.equal(mergeBoards(base,l,r).ok,false);
  l.nodes.shift();assert.equal(mergeBoards(base,l,r).ok,false);
});
test('concurrent edge referencing a deleted node is rejected',()=>{
  const base=fixture(),l=structuredClone(base),r=structuredClone(base);
  l.nodes.shift();r.edges.push(createEdge({id:'e',from:'a',to:'b'}));
  assert.equal(mergeBoards(base,l,r).ok,false);
});
test('different boards and overlapping pending review cannot merge',()=>{
  const base=fixture(),l=structuredClone(base),r=structuredClone(base);
  r.boardId='other';assert.equal(mergeBoards(base,l,r).ok,false);r.boardId=base.boardId;
  l.nodes[0].diff.state='modified';l.nodes[0].label='proposal';r.nodes[0].x=100;
  assert.equal(mergeBoards(base,l,r).ok,false);
});
