import { performance } from 'node:perf_hooks';
import { createDocument } from '../packages/schema/index.js';
import { validateDocument } from '../packages/schema/index.js';
import { buildStateAtStep, proposeAddNode, resolveAllDiffs } from '../packages/engine/diff.js';
import { mergeBoards } from '../packages/engine/merge.js';
import { exportToSVG } from '../packages/engine/exporter.js';

const NODE_COUNT = Number(process.env.ZELTRA_BENCH_NODES || 1000);
const EDGE_COUNT = Number(process.env.ZELTRA_BENCH_EDGES || 1200);

function measure(name, fn) {
  const t0 = performance.now();
  const result = fn();
  const ms = performance.now() - t0;
  console.log(`${name.padEnd(36)} ${ms.toFixed(2).padStart(8)} ms`);
  return result;
}

const nodes = Array.from({ length: NODE_COUNT }, (_, i) => ({
  id: `n_${i}`,
  kind: i % 5 === 0 ? 'cylinder' : i % 4 === 0 ? 'diamond' : i % 3 === 0 ? 'ellipse' : 'rectangle',
  x: (i % 40) * 230,
  y: Math.floor(i / 40) * 140,
  w: 175,
  h: 78,
  label: `Service ${i}\nRegion ${(i % 3) + 1}`,
  style: { fill: '#eef2ff', stroke: '#4f46e5', fontSize: 15 },
}));

const edges = Array.from({ length: EDGE_COUNT }, (_, i) => ({
  id: `e_${i}`,
  from: `n_${i % NODE_COUNT}`,
  to: `n_${(i * 7 + 13) % NODE_COUNT}`,
  label: `rpc_${i % 10}`,
  routing: i % 3 === 0 ? 'elbow' : i % 2 === 0 ? 'curved' : 'straight',
}));

const base = createDocument({ boardId: 'bench-board', nodes, edges });
const ours = structuredClone(base);
const theirs = structuredClone(base);
ours.nodes[0].label = 'Service 0 (ours)';
theirs.nodes[NODE_COUNT - 1].label = `Service ${NODE_COUNT - 1} (theirs)`;

console.log(`Zeltra Scale Benchmark — ${NODE_COUNT} nodes, ${EDGE_COUNT} edges`);
console.log('─'.repeat(48));

const valid = measure('validateDocument()', () => validateDocument(base));
if (!valid.ok) throw Error('Benchmark doc invalid: ' + valid.errors.join(', '));

const proposed = structuredClone(base);
measure('proposeAddNode() (100 proposals)', () => {
  for (let i = 0; i < 100; i++) {
    proposeAddNode(proposed, { id: `prop_${i}`, kind: 'rectangle', x: i * 10, y: 0, label: `New ${i}` }, { reason: 'bench' });
  }
});

measure('resolveAllDiffs(accept, 100)', () => resolveAllDiffs(proposed, 'accept'));
measure('buildStateAtStep(head)', () => buildStateAtStep(proposed, proposed.history.length));
const merged = measure('mergeBoards(3-way)', () => mergeBoards(base, ours, theirs));
if (!merged.ok) throw Error('Merge benchmark failed');
const svg = measure('exportToSVG()', () => exportToSVG(base));
console.log('─'.repeat(48));
console.log(`SVG size: ${(svg.length / 1024).toFixed(1)} KB`);
