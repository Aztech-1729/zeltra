// @zeltra/engine — Built-in Zeltra demo scenes (100% free, zero API keys)
import { createDocument, createEdge, createNode } from '../schema/index.js';
import { proposeAddEdge, proposeAddNode, proposeDeleteNode, proposeEditNode } from './diff.js';

export function buildShowcaseDocument() {
  const doc = createDocument({
    boardId: 'arch-auth-flow',
    title: 'Payments & Auth Architecture (PR #42)',
    agents: [
      { id: 'agt_planner', role: 'Planner', color: '#8b5cf6', cursor: { x: -340, y: -110, active: true } },
      { id: 'agt_arch', role: 'Architect', color: '#06b6d4', cursor: { x: 245, y: 172, active: true } },
      { id: 'agt_reviewer', role: 'Reviewer', color: '#10b981', cursor: { x: 465, y: -25, active: true } },
    ],
  });

  // Step 1-5: Committed baseline drawn by Planner (recorded in history for replay!)
  const baseNodes = [
    {
      node: createNode({
        id: 'node_client',
        kind: 'ellipse',
        x: -440,
        y: -25,
        w: 145,
        h: 78,
        label: 'Client App',
        style: { fill: '#e0f2fe', stroke: '#0369a1' },
      }),
      reason: 'Start with web & mobile entry point',
      agentId: 'agt_planner',
    },
    {
      node: createNode({
        id: 'node_legacy',
        kind: 'rectangle',
        x: -220,
        y: 120,
        w: 175,
        h: 76,
        label: 'Legacy Monolith',
        style: { fill: '#e0f2fe', stroke: '#0369a1' },
      }),
      reason: 'Existing monolith handling sessions',
      agentId: 'agt_planner',
    },
    {
      node: createNode({
        id: 'node_api',
        kind: 'rectangle',
        x: -220,
        y: -25,
        w: 185,
        h: 78,
        label: 'API Gateway',
        style: { fill: '#f8fafc', stroke: '#334155' },
      }),
      reason: 'Route all incoming HTTPS traffic',
      agentId: 'agt_planner',
    },
    {
      node: createNode({
        id: 'node_db',
        kind: 'cylinder',
        x: 385,
        y: 80,
        w: 185,
        h: 98,
        label: 'Postgres Primary',
        style: { fill: '#fef3c7', stroke: '#b45309' },
      }),
      reason: 'Primary transactional database',
      agentId: 'agt_planner',
    },
  ];

  baseNodes.forEach((b, i) => {
    doc.nodes.push(b.node);
    doc.history.push({
      step: i + 1,
      ts: 1797736800000 + i * 900,
      agentId: b.agentId,
      action: 'create_node',
      targetId: b.node.id,
      reason: b.reason,
      cursorPath: [
        { x: b.node.x - 100, y: b.node.y - 50, t: 0 },
        { x: b.node.x + b.node.w / 2, y: b.node.y + b.node.h / 2, t: 380 },
      ],
      patch: { kind: 'node', before: null, after: structuredClone(b.node) },
    });
  });

  const baseEdge = createEdge({
    id: 'edge_client_api',
    from: 'node_client',
    to: 'node_api',
    label: 'HTTPS',
    routing: 'curved',
  });
  doc.edges.push(baseEdge);
  doc.history.push({
    step: doc.history.length + 1,
    ts: 1797736804000,
    agentId: 'agt_planner',
    action: 'create_edge',
    targetId: baseEdge.id,
    reason: 'Connect client requests to gateway',
    cursorPath: [
      { x: -300, y: 14, t: 0 },
      { x: -220, y: 14, t: 280 },
    ],
    patch: { kind: 'edge', before: null, after: structuredClone(baseEdge) },
  });

  // Proposed Visual Diffs ("PR #42" from Architect & Reviewer!)
  proposeEditNode(
    doc,
    'node_api',
    { label: 'API Gateway v2\n(Rate Limited)', style: { fill: '#fef3c7', stroke: '#d97706' } },
    { agentId: 'agt_arch', reason: 'Add edge token-bucket rate limiting', diffGroupId: 'pr_42' }
  );

  proposeAddNode(
    doc,
    {
      id: 'node_auth',
      kind: 'diamond',
      x: 55,
      y: -145,
      w: 185,
      h: 112,
      label: 'Auth Service',
      style: { fill: '#d1fae5', stroke: '#059669' },
    },
    { agentId: 'agt_arch', reason: 'Extract JWT verification from monolith', diffGroupId: 'pr_42' }
  );

  proposeAddNode(
    doc,
    {
      id: 'node_redis',
      kind: 'rectangle',
      x: 55,
      y: 80,
      w: 185,
      h: 78,
      label: 'Redis Cache\n& Job Queue',
      style: { fill: '#d1fae5', stroke: '#059669' },
    },
    { agentId: 'agt_arch', reason: 'Cache sessions & buffer webhook bursts', diffGroupId: 'pr_42' }
  );

  proposeDeleteNode(doc, 'node_legacy', {
    agentId: 'agt_reviewer',
    reason: 'Fully replaced by Auth Service + Redis Queue',
    diffGroupId: 'pr_42',
  });

  proposeAddEdge(
    doc,
    { id: 'edge_api_auth', from: 'node_api', to: 'node_auth', label: 'verify', routing: 'curved' },
    { agentId: 'agt_arch', reason: 'Route token checks to Auth Service', diffGroupId: 'pr_42' }
  );
  proposeAddEdge(
    doc,
    { id: 'edge_api_redis', from: 'node_api', to: 'node_redis', label: 'enqueue', routing: 'curved' },
    { agentId: 'agt_arch', reason: 'Offload async jobs to Redis', diffGroupId: 'pr_42' }
  );
  proposeAddEdge(
    doc,
    { id: 'edge_redis_db', from: 'node_redis', to: 'node_db', label: 'write-behind', routing: 'elbow' },
    { agentId: 'agt_reviewer', reason: 'Persist drained batches to Postgres', diffGroupId: 'pr_42' }
  );

  // Subtle Reviewer sticky note
  const note = createNode({
    id: 'node_review_note',
    kind: 'sticky',
    x: 390,
    y: -135,
    w: 180,
    h: 120,
    label: '✓ Schema verified\nReady to merge\nPR #42!',
    style: { fill: '#fef08a', fontSize: 18 },
  });
  doc.nodes.push(note);
  doc.history.push({
    step: doc.history.length + 1,
    ts: 1797736811500,
    agentId: 'agt_reviewer',
    action: 'create_node',
    targetId: note.id,
    reason: 'Reviewer sign-off pinned next to DB',
    cursorPath: [
      { x: 240, y: -90, t: 0 },
      { x: 435, y: -75, t: 360 },
    ],
    patch: { kind: 'node', before: null, after: structuredClone(note) },
  });

  // Sample Circle-to-Edit spatial prompt ready to demonstrate!
  doc.spatialPrompts.push({
    id: 'sel_demo_db',
    bounds: { x: 367, y: 62, w: 222, h: 134 },
    targetIds: ['node_db'],
    instruction: 'Split into read replica + PgBouncer pool',
    status: 'pending',
    createdAt: Date.now(),
  });

  return doc;
}
