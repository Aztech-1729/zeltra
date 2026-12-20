import test from 'node:test';
import assert from 'node:assert/strict';
import {createDocument,validateDocument} from '../schema/index.js';
import {proposeEditEdge,proposeDeleteEdge,resolveItemDiff,buildStateAtStep} from './diff.js';
const fixture=()=>createDocument({nodes:[{id:'a',x:0,y:0},{id:'b',x:300,y:0}],edges:[{id:'e',from:'a',to:'b',label:'HTTP'}]});
test('connector edit and reject preserve defaults through JSON and history',()=>{
  const d=fixture();proposeEditEdge(d,'e',{label:'gRPC',routing:'elbow',fromPort:'north',arrowStart:true,style:{stroke:'#ff0000'}});
  const saved=validateDocument(JSON.parse(JSON.stringify(d)));assert.ok(saved.ok,saved.errors?.join('; '));
  assert.equal(saved.document.edges[0].diff.state,'modified');
  assert.equal(saved.document.edges[0].label,'gRPC');
  assert.throws(()=>proposeDeleteEdge(saved.document,'e'),/pending/);
  resolveItemDiff(saved.document,'e','reject');assert.equal(saved.document.edges[0].label,'HTTP');assert.equal(saved.document.edges[0].fromPort,undefined);assert.equal(saved.document.edges[0].arrowStart,undefined);
  assert.ok(validateDocument(saved.document).ok);
});
test('connector deletion is reviewable and replayable',()=>{
  const d=fixture();proposeDeleteEdge(d,'e');assert.equal(d.edges[0].diff.state,'deleted');resolveItemDiff(d,'e','reject');assert.equal(d.edges[0].diff.state,'committed');
  proposeDeleteEdge(d,'e');resolveItemDiff(d,'e','accept');assert.equal(d.edges.length,0);assert.ok(validateDocument(d).ok);
  assert.equal(buildStateAtStep(d,1).edges[0].diff.state,'deleted');
});
test('invalid connector edits are atomic and cannot change endpoints',()=>{
  const d=fixture(),before=structuredClone(d);
  assert.throws(()=>proposeEditEdge(d,'e',{label:'bad',routing:'invalid'}));assert.deepEqual(d,before);
  assert.throws(()=>proposeEditEdge(d,'e',{to:'missing'}),/rewire/);assert.deepEqual(d,before);
});
