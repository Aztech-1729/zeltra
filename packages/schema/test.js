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

test('rejects duplicate ids and dangling edges', () => {
  const a=createNode({id:'a'});
  assert.equal(validateDocument(createDocument({nodes:[a,a]})).ok,false);
  assert.equal(validateDocument(createDocument({nodes:[a],edges:[{id:'e',from:'a',to:'missing'}]})).ok,false);
  assert.equal(validateDocument(createDocument({nodes:[a],edges:[{id:'a',from:'a',to:'a'}]})).ok,false);
});
test('rejects malformed agent, history, and unsafe style', () => {
  const doc=createDocument({nodes:[{id:'a'}]});
  doc.nodes[0].style.fill='" onload="bad';
  assert.equal(validateDocument(doc).ok,false);
  doc.nodes[0].style.fill='#fff';
  doc.agents=[{id:'a'}];
  assert.equal(validateDocument(doc).ok,false);
  doc.agents=[];
  doc.history=[{step:1,action:'bad'}];
  assert.equal(validateDocument(doc).ok,false);
});
