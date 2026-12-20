import { performance } from 'node:perf_hooks';
import { createDocument, validateDocument } from '../packages/schema/index.js';
import { buildStateAtStep, proposeAddNode, resolveAllDiffs } from '../packages/engine/diff.js';
import { mergeBoards } from '../packages/engine/merge.js';
import { exportToSVG } from '../packages/engine/exporter.js';

function mb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function measure(name, fn) {
  const t0 = performance.now();
  const result = fn();
  const ms = performance.now() - t0;
  console.log(`  ${name.padEnd(34)} ${ms.toFixed(2).padStart(9)} ms`);
  return result;
}

function buildGraph(nodeCount, edgeCount) {
  const cols = Math.ceil(Math.sqrt(nodeCount * 1.4));
  const nodes = Array.from({ length: nodeCount }, (_, i) => ({
    id: `n_${i}`,
    kind: i % 5 === 0 ? 'cylinder' : i % 4 === 0 ? 'diamond' : i % 3 === 0 ? 'ellipse' : 'rectangle',
    x: (i % cols) * 230,
    y: Math.floor(i / cols) * 140,
    w: 175,
    h: 78,
    label: `Service ${i}\nRegion ${(i % 3) + 1}`,
    style: { fill: '#eef2ff', stroke: '#4f46e5', fontSize: 15 },
  }));
  const edges = Array.from({ length: edgeCount }, (_, i) => ({
    id: `e_${i}`,
    from: `n_${i % nodeCount}`,
    to: `n_${(i * 7 + 13) % nodeCount}`,
    label: `rpc_${i % 10}`,
    routing: i % 3 === 0 ? 'elbow' : i % 2 === 0 ? 'curved' : 'straight',
  }));
  return createDocument({ boardId: `bench-${nodeCount}`, nodes, edges });
}

function runSuite(nodeCount, edgeCount, includeMerge = true) {
  const memBefore = process.memoryUsage().heapUsed;
  const base = buildGraph(nodeCount, edgeCount);
  const memAfterGraph = process.memoryUsage().heapUsed;
  console.log(`\nZeltra Scale Benchmark — ${nodeCount.toLocaleString()} nodes, ${edgeCount.toLocaleString()} edges`);
  console.log('─'.repeat(50));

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

  if (includeMerge) {
    const ours = structuredClone(base);
    const theirs = structuredClone(base);
    ours.nodes[0].label = 'Service 0 (ours)';
    theirs.nodes[nodeCount - 1].label = `Service ${nodeCount - 1} (theirs)`;
    const merged = measure('mergeBoards(3-way)', () => mergeBoards(base, ours, theirs));
    if (!merged.ok) throw Error('Merge benchmark failed');
  }

  const svg = measure('exportToSVG()', () => exportToSVG(base));
  const memPeak = process.memoryUsage().heapUsed;
  console.log(`  SVG size:                          ${(svg.length / 1024).toFixed(1).padStart(9)} KB`);
  console.log(`  Graph heap delta:                  ${mb(Math.max(0, memAfterGraph - memBefore)).padStart(12)}`);
  console.log(`  Peak heap delta:                   ${mb(Math.max(0, memPeak - memBefore)).padStart(12)}`);
}

const tiers = process.env.ZELTRA_BENCH_NODES
  ? [[Number(process.env.ZELTRA_BENCH_NODES), Number(process.env.ZELTRA_BENCH_EDGES || process.env.ZELTRA_BENCH_NODES)]]
  : [
      [1000, 1200],
      [5000, 6000],
      [10000, 12000],
    ];

for (const [n, e] of tiers) {
  runSuite(n, e, n <= 5000);
}
