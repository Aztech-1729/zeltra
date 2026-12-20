import test from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, createEdge, createNode, validateDocument } from './index.js';

test('creates and validates a valid .zeltra.json document', () => {
  const n1 = createNode({ id: 'n_api', kind: 'rectangle', x: 0, y: 0, label: 'API' });
  const n2 = createNode({
    id: 'n_db',
    kind: 'cylinder',
    x: 280,
    y: 0,
    label: 'Postgres',
    diff: { state: 'added', proposedBy: 'agt_arch', reason: 'Add storage' },
  });
  const e1 = createEdge({ id: 'e_1', from: 'n_api', to: 'n_db', routing: 'elbow', label: 'SQL' });
  const doc = createDocument({ boardId: 'test', nodes: [n1, n2], edges: [e1] });

  const result = validateDocument(doc);
  assert.equal(result.ok, true);
  assert.equal(result.document.nodes.length, 2);
  assert.equal(result.document.nodes[1].diff.state, 'added');
});

test('rejects invalid node kind and missing coordinates', () => {
  const result = validateDocument({
    schemaVersion: '1.0',
    nodes: [{ id: 'bad', kind: 'hexagon', x: 'oops', y: 10 }],
    edges: [],
  });
  assert.equal(result.ok, false);
  assert.ok(result.errors.length >= 2);
});
