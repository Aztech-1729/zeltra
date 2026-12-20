import test from 'node:test';
import assert from 'node:assert/strict';
import { createDocument } from '../schema/index.js';
import { buildStateAtStep, countDiffStats, proposeAddNode, proposeEditNode, resolveAllDiffs, resolveItemDiff } from './diff.js';

test('proposes diffs, resolves accept/reject, and replays history accurately', () => {
  const doc = createDocument({ boardId: 'engine-test' });
  const node = proposeAddNode(doc, { id: 'n1', kind: 'rectangle', x: 0, y: 0, label: 'Gateway' }, { reason: 'Add entry' });
  assert.equal(countDiffStats(doc).added, 1);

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
  const s2 = buildStateAtStep(doc, 2);
  assert.equal(s2.nodes[0].label, 'Gateway v2');

  // Resolve all leaves zero pending diffs
  proposeAddNode(doc, { id: 'n2', kind: 'cylinder', x: 240, y: 0, label: 'DB' });
  resolveAllDiffs(doc, 'accept');
  assert.equal(countDiffStats(doc).total, 0);
  assert.ok(node.id === 'n1');
});
