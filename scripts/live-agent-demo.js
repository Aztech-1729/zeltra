// External Live AI Agent Demo Script — drives an open Zeltra browser tab over WebSocket!
// Usage: first run `npm start`, open http://127.0.0.1:4477, then run `npm run demo`

const PORT = Number(process.env.ZELTRA_PORT || 4477);
const WS_URL = `ws://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ws = new WebSocket(WS_URL);

ws.addEventListener('error', () => {
  console.error(`Could not connect to ${WS_URL}. Run "npm start" in another terminal first!`);
  process.exit(1);
});

ws.addEventListener('open', async () => {
  console.log(`Connected to Zeltra live bridge at ${WS_URL}`);
  let doc = null;

  ws.addEventListener('message', (ev) => {
    try {
      const msg = JSON.parse(String(ev.data));
      if (msg.type === 'doc_update' && msg.doc) doc = msg.doc;
    } catch {}
  });

  await sleep(350);
  if (!doc) {
    console.error('Did not receive initial board state.');
    process.exit(1);
  }

  // Animate Architect cursor gliding across canvas
  const waypoints = [
    [120, -210], [220, -180], [320, -160], [390, -135],
    [435, -75], [470, 0], [450, 90], [390, 140],
  ];
  for (const [x, y] of waypoints) {
    ws.send(JSON.stringify({ type: 'cursor_move', agentId: 'agt_arch', x, y }));
    await sleep(95);
  }

  // Propose a live green Diff node directly from this external Node agent!
  const newNode = {
    id: `node_live_${Date.now().toString(36)}`,
    kind: 'rectangle',
    x: 615,
    y: 80,
    w: 175,
    h: 78,
    label: 'Read Replica\n(Live Agent)',
    style: { fill: '#d1fae5', stroke: '#059669' },
    diff: {
      state: 'added',
      proposedBy: 'agt_arch',
      reason: 'Streamed live from scripts/live-agent-demo.js over WebSocket!',
      diffGroupId: 'live_cli_demo',
      previous: null,
    },
  };
  doc.nodes.push(newNode);
  if (doc.nodes.some((n) => n.id === 'node_db')) {
    doc.edges.push({
      id: `edge_live_${Date.now().toString(36)}`,
      from: 'node_db',
      to: newNode.id,
      label: 'replicate',
      routing: 'curved',
      style: { stroke: '#10b981', strokeWidth: 2, strokeStyle: 'solid', roughness: 0.9 },
      seed: 12345,
      diff: {
        state: 'added',
        proposedBy: 'agt_arch',
        reason: 'Stream async replication traffic',
        diffGroupId: 'live_cli_demo',
        previous: null,
      },
    });
  }
  doc.history.push({
    step: doc.history.length + 1,
    ts: Date.now(),
    agentId: 'agt_arch',
    action: 'propose_add',
    targetId: newNode.id,
    reason: 'External CLI agent added Read Replica live!',
    cursorPath: [{ x: 470, y: 120, t: 0 }, { x: 700, y: 118, t: 380 }],
    patch: { kind: 'node', before: null, after: newNode },
  });

  ws.send(JSON.stringify({ type: 'doc_update', doc }));
  console.log('Proposed live Read Replica diff on connected browser board(s)!');
  await sleep(300);
  ws.close();
});
