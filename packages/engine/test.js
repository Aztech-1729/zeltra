import test from 'node:test';
import assert from 'node:assert/strict';
import { createDocument } from '../schema/index.js';
import { buildStateAtStep, countDiffStats, proposeAddNode, proposeAddEdge, proposeDeleteNode, proposeEditNode, resolveAllDiffs, resolveItemDiff } from './diff.js';

test('proposes diffs, resolves accept/reject, and replays history accurately', () => {
  const doc = createDocument({ boardId: 'engine-test' });
  const node = proposeAddNode(doc, { id: 'n1', kind: 'rectangle', x: 0, y: 0, label: 'Gateway' }, { reason: 'Add entry' });
  assert.equal(countDiffStats(doc).added, 1);

  resolveItemDiff(doc, 'n1', 'accept');
  proposeEditNode(doc, 'n1', { label: 'Gateway v2' }, { reason: 'Add versioning' });
  assert.equal(doc.nodes[0].label, 'Gateway v2');
  assert.equal(countDiffStats(doc).modified, 1);

  // Reject edit -> rolls back label to 'Gateway'
  resolveItemDiff(doc, 'n1', 'reject');
  assert.equal(doc.nodes[0].label, 'Gateway');
  assert.equal(doc.nodes[0].diff.state, 'committed');

  // Replay step 1 vs step 2
  const s1 = buildStateAtStep(doc, 1);
  assert.equal(s1.nodes[0].label, 'Gateway');
  const s2 = buildStateAtStep(doc, 3);
  assert.equal(s2.nodes[0].label, 'Gateway v2');

  // Resolve all leaves zero pending diffs
  proposeAddNode(doc, { id: 'n2', kind: 'cylinder', x: 240, y: 0, label: 'DB' });
  resolveAllDiffs(doc, 'accept');
  assert.equal(countDiffStats(doc).total, 0);
  assert.ok(node.id === 'n1');
});

test('editing a pending addition keeps it rejectable as a unit', () => {
  const doc=createDocument();
  proposeAddNode(doc,{id:'a'});
  proposeEditNode(doc,'a',{label:'revised'});
  assert.equal(doc.nodes[0].diff.state,'added');
  resolveItemDiff(doc,'a','reject');
  assert.equal(doc.nodes.length,0);
  assert.equal(buildStateAtStep(doc,doc.history.length).nodes.length,0);
});
test('rejecting a deletion rolls back earlier unaccepted edits', () => {
  const doc=createDocument({nodes:[{id:'a',label:'original'}]});
  proposeEditNode(doc,'a',{label:'modified'});
  proposeDeleteNode(doc,'a');
  resolveItemDiff(doc,'a','reject');
  assert.equal(doc.nodes[0].label,'original');
});
test('accepting deletion removes incident connectors and replays their removal', () => {
  const doc=createDocument();
  proposeAddNode(doc,{id:'a'}); proposeAddNode(doc,{id:'b'});
  proposeAddEdge(doc,{id:'e',from:'a',to:'b'});
  resolveAllDiffs(doc,'accept');
  proposeDeleteNode(doc,'a'); resolveItemDiff(doc,'a','accept');
  assert.equal(doc.edges.length,0);
  assert.equal(buildStateAtStep(doc,doc.history.length).edges.length,0);
  assert.throws(()=>proposeAddEdge(doc,{from:'a',to:'b'}),/endpoints/);
});
test('identity cannot be changed through edit', () => {
  const doc=createDocument({nodes:[{id:'a'}]});
  assert.throws(()=>proposeEditNode(doc,'a',{id:'b'}),/fields/);
  assert.throws(()=>proposeAddNode(doc,{id:'a'}),/Duplicate/);
  assert.throws(()=>resolveItemDiff(doc,'a','maybe'),/decision/);
});
