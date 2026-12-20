import test from 'node:test';
import assert from 'node:assert/strict';
import { createDocument } from '../schema/index.js';
import { buildStateAtStep, countDiffStats, proposeAddNode, proposeAddEdge, proposeDeleteNode, proposeEditNode, resolveAllDiffs, resolveItemDiff } from './diff.js';
import { fitLabelLayout } from './renderer.js';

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

import { recordBoardChanges } from './diff.js';
import { exportToSVG } from './exporter.js';

test('direct human edits and existing boards reconstruct at replay head',()=>{
  const doc=createDocument({nodes:[{id:'a',label:'initial'},{id:'b'}],edges:[{id:'link',from:'a',to:'b'}]});
  recordBoardChanges(doc);
  const count=doc.history.length;recordBoardChanges(doc);assert.equal(doc.history.length,count);
  doc.nodes[0].label='edited';doc.edges=[];recordBoardChanges(doc);
  const head=buildStateAtStep(doc,doc.history.length);
  assert.equal(head.nodes[0].label,'edited');assert.equal(head.edges.length,0);
});
test('SVG exports shapes, connector routing and escaped labels',()=>{
  const doc=createDocument({nodes:[{id:'a',kind:'diamond',label:'<bad>',x:0,y:0},{id:'b',kind:'cylinder',x:300,y:0},{id:'c',kind:'freehand',points:[{x:0,y:0},{x:3,y:4}]}],edges:[{id:'e',from:'a',to:'b',routing:'elbow',label:'edge label'}]});
  const svg=exportToSVG(doc);
  for(const expected of ['<polygon','<ellipse','<polyline',' H ','edge label','&lt;bad&gt;'])assert.ok(svg.includes(expected),expected);
  assert.ok(!svg.includes('<bad>'));
});

import { computeFreehandBounds, getResizeHandles, getSelectionBounds, hitTestEdge, hitTestNode } from './renderer.js';

test('getResizeHandles returns 8 handles at exact corners and midpoints', () => {
  const handles = getResizeHandles({ x: 10, y: 20, w: 100, h: 60 });
  assert.equal(handles.length, 8);
  const byId = Object.fromEntries(handles.map((h) => [h.id, h]));
  assert.deepEqual({ x: byId.nw.x, y: byId.nw.y }, { x: 10, y: 20 });
  assert.deepEqual({ x: byId.n.x, y: byId.n.y }, { x: 60, y: 20 });
  assert.deepEqual({ x: byId.ne.x, y: byId.ne.y }, { x: 110, y: 20 });
  assert.deepEqual({ x: byId.e.x, y: byId.e.y }, { x: 110, y: 50 });
  assert.deepEqual({ x: byId.se.x, y: byId.se.y }, { x: 110, y: 80 });
  assert.deepEqual({ x: byId.s.x, y: byId.s.y }, { x: 60, y: 80 });
  assert.deepEqual({ x: byId.sw.x, y: byId.sw.y }, { x: 10, y: 80 });
  assert.deepEqual({ x: byId.w.x, y: byId.w.y }, { x: 10, y: 50 });
  assert.ok(handles.every((h) => typeof h.cursor === 'string' && h.cursor.includes('resize')));
  assert.deepEqual(getResizeHandles(null), []);
});

test('getSelectionBounds handles multiple nodes and empty arrays', () => {
  assert.equal(getSelectionBounds([]), null);
  assert.equal(getSelectionBounds(null), null);
  const bounds = getSelectionBounds([
    { x: 10, y: 20, w: 100, h: 50 },
    { x: -30, y: 40, w: 60, h: 120 },
  ]);
  assert.deepEqual(bounds, { x: -30, y: 20, w: 140, h: 140 });
});

test('hitTestEdge detects straight, curved, and elbow midpoints and misses far away', () => {
  const a = { id: 'a', kind: 'rectangle', x: 0, y: 0, w: 100, h: 60 };
  const b = { id: 'b', kind: 'rectangle', x: 300, y: 120, w: 100, h: 60 };
  const nodeMap = new Map([['a', a], ['b', b]]);
  // Anchors: x1 = 106, y1 = 30, x2 = 294, y2 = 150, dir = 'h', mx = 200, my = 90
  const straight = { id: 'e1', from: 'a', to: 'b', routing: 'straight' };
  const curved = { id: 'e2', from: 'a', to: 'b', routing: 'curved' };
  const elbow = { id: 'e3', from: 'a', to: 'b', routing: 'elbow' };

  assert.equal(hitTestEdge(straight, nodeMap, 200, 90), true);
  assert.equal(hitTestEdge(straight, nodeMap, 200, 200), false);

  assert.equal(hitTestEdge(curved, nodeMap, 200, 90), true);
  assert.equal(hitTestEdge(curved, nodeMap, 120, 150), false);

  assert.equal(hitTestEdge(elbow, nodeMap, 200, 90), true);
  assert.equal(hitTestEdge(elbow, nodeMap, 200, 30), true);
  assert.equal(hitTestEdge(elbow, nodeMap, 140, 120), false);

  assert.equal(hitTestEdge({ id: 'bad', from: 'a', to: 'missing' }, nodeMap, 0, 0), false);
});

test('computeFreehandBounds normalizes relative points and enforces min 8px size', () => {
  const b = computeFreehandBounds([
    { x: 50, y: 80 },
    { x: 52, y: 83 },
  ]);
  assert.equal(b.x, 50);
  assert.equal(b.y, 80);
  assert.equal(b.w, 8);
  assert.equal(b.h, 8);
  assert.deepEqual(b.points, [
    { x: 0, y: 0 },
    { x: 2, y: 3 },
  ]);

  const wide = computeFreehandBounds([
    { x: -10, y: 20 },
    { x: 30, y: 65 },
  ]);
  assert.deepEqual({ x: wide.x, y: wide.y, w: wide.w, h: wide.h }, { x: -10, y: 20, w: 40, h: 45 });
  assert.deepEqual(wide.points, [
    { x: 0, y: 0 },
    { x: 40, y: 45 },
  ]);

  assert.deepEqual(computeFreehandBounds([]), { x: 0, y: 0, w: 8, h: 8, points: [] });
});

test('hitTestNode supports frame edgeOrHeader mode without breaking default hit test', () => {
  const frame = { id: 'f1', kind: 'frame', x: 0, y: 0, w: 300, h: 200 };
  // Inside interior of frame
  assert.equal(hitTestNode(frame, 150, 120), true);
  assert.equal(hitTestNode(frame, 150, 120, 6, true), false);
  // Header bar (top 28px)
  assert.equal(hitTestNode(frame, 150, 16, 6, true), true);
  // Outer edge
  assert.equal(hitTestNode(frame, 298, 120, 6, true), true);
});

test('SVG exports image nodes, arrowStart/arrowEnd flags, and textAlign', () => {
  const dataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const doc = createDocument({
    nodes: [
      { id: 'img1', kind: 'image', x: 0, y: 0, w: 120, h: 80, src: dataUrl },
      { id: 'imgBad', kind: 'image', x: 0, y: 120, w: 120, h: 80, src: 'javascript:alert(1)' },
      { id: 'r1', kind: 'rectangle', x: 200, y: 0, w: 180, h: 80, label: 'Left text', style: { textAlign: 'left' } },
      { id: 'r2', kind: 'rectangle', x: 500, y: 0, w: 180, h: 80, label: 'Right text', style: { textAlign: 'right' } },
    ],
    edges: [
      { id: 'plain', from: 'r1', to: 'r2', routing: 'straight', arrowEnd: false },
    ],
  });
  const svg = exportToSVG(doc);
  assert.ok(svg.includes(`<image href="${dataUrl}" x="0" y="0" width="120" height="80" preserveAspectRatio="xMidYMid meet"/>`));
  assert.ok(!svg.includes('javascript:alert'));
  assert.ok(svg.includes('text-anchor="start"'));
  assert.ok(svg.includes('text-anchor="end"'));
  // Plain line edge (arrowEnd: false, arrowStart undefined) emits only 1 <path> (no arrowhead path)
  const edgeGroupMatch = svg.match(/<g fill="none" stroke="[^"]+" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">(.*?)<\/g>/);
  assert.ok(edgeGroupMatch);
  assert.equal((edgeGroupMatch[1].match(/<path /g) || []).length, 1);

  // Bidirectional edge emits arrowhead path containing both start and end tips (4 'M ' subpaths)
  const biDoc = createDocument({
    nodes: [
      { id: 'r1', kind: 'rectangle', x: 0, y: 0, w: 100, h: 60 },
      { id: 'r2', kind: 'rectangle', x: 250, y: 0, w: 100, h: 60 },
    ],
    edges: [{ id: 'bi', from: 'r1', to: 'r2', routing: 'straight', arrowStart: true, arrowEnd: true }],
  });
  const biSvg = exportToSVG(biDoc);
  const biGroup = biSvg.match(/<g fill="none" stroke="[^"]+" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">(.*?)<\/g>/);
  assert.ok(biGroup);
  const paths = biGroup[1].match(/<path d="[^"]+"/g) || [];
  assert.equal(paths.length, 2);
  assert.equal((paths[1].match(/M /g) || []).length, 4);
});

test('fitLabelLayout shrinks overflowing multi-line labels to stay inside maxH', () => {
  const mockCtx = {
    font: '600 18px sans-serif',
    measureText(text) {
      const m = /([0-9.]+)px/.exec(this.font);
      const px = m ? Number(m[1]) : 18;
      return { width: String(text).length * px * 0.56 };
    },
  };
  const fitted = fitLabelLayout(mockCtx, 'Loopback Bridge v2\nWS + Auth + CSP\n127.0.0.1:4477', 165, 76, { fontSize: 18, fontStyle: 'hand' });
  assert.ok(fitted.size < 18, `expected fontSize < 18, got ${fitted.size}`);
  assert.ok(fitted.lines.length * fitted.lh <= fitted.innerH + 0.5, 'expected wrapped lines to fit inside innerH');
});
