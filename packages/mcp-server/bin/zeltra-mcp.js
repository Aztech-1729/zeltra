#!/usr/bin/env node
// zeltra-mcp — Zero-dependency MCP Server (stdio JSON-RPC 2.0) + Live HTTP/WebSocket Bridge
// Usage:
//   node packages/mcp-server/bin/zeltra-mcp.js          -> runs stdio MCP + optional WS bridge on :4477
//   node packages/mcp-server/bin/zeltra-mcp.js --serve  -> serves Zeltra web app on http://127.0.0.1:4477

import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, '..');
const vendorRoot = path.join(pkgRoot, 'vendor');
const isBundled = fs.existsSync(path.join(vendorRoot, 'engine/index.js'));
const PACKAGES_ROOT = isBundled ? vendorRoot : path.resolve(pkgRoot, '..');
const PORT = process.env.ZELTRA_PORT !== undefined ? Number(process.env.ZELTRA_PORT) : 4477;
const SERVE_MODE = process.argv.includes('--serve');

const engineMod = await import(
  isBundled ? '../vendor/engine/index.js' : '../../engine/index.js'
);
const {
  buildShowcaseDocument,
  exportToSVG,
  proposeAddEdge,
  proposeAddNode,
  proposeDeleteNode,
  proposeEditNode,
  resolveAllDiffs,
  resolveItemDiff,
} = engineMod;

let doc = buildShowcaseDocument();
const wsClients = new Set();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.md': 'text/markdown; charset=utf-8',
};

// Minimal RFC 6455 WebSocket frame encoder/decoder (zero dependencies!)
function sendWS(socket, obj) {
  try {
    const payload = Buffer.from(JSON.stringify(obj), 'utf8');
    let header;
    if (payload.length < 126) {
      header = Buffer.from([0x81, payload.length]);
    } else if (payload.length < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x81; header[1] = 126;
      header.writeUInt16BE(payload.length, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x81; header[1] = 127;
      header.writeBigUInt64BE(BigInt(payload.length), 2);
    }
    socket.write(Buffer.concat([header, payload]));
  } catch {
    wsClients.delete(socket);
  }
}

function broadcast(obj) {
  for (const s of wsClients) sendWS(s, obj);
}

function decodeWSFrames(buffer) {
  const messages = [];
  let offset = 0;
  while (offset + 2 <= buffer.length) {
    const opcode = buffer[offset] & 0x0f;
    if (opcode === 0x8) return { messages, closed: true };
    const masked = (buffer[offset + 1] & 0x80) !== 0;
    let len = buffer[offset + 1] & 0x7f;
    offset += 2;
    if (len === 126) {
      if (offset + 2 > buffer.length) break;
      len = buffer.readUInt16BE(offset); offset += 2;
    } else if (len === 127) {
      if (offset + 8 > buffer.length) break;
      len = Number(buffer.readBigUInt64BE(offset)); offset += 8;
    }
    const mask = masked ? buffer.subarray(offset, offset + 4) : null;
    if (masked) offset += 4;
    if (offset + len > buffer.length) break;
    const data = Buffer.from(buffer.subarray(offset, offset + len));
    offset += len;
    if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4];
    if (opcode === 0x1) messages.push(data.toString('utf8'));
  }
  return { messages, closed: false };
}

function startBridgeServer() {
  const server = http.createServer((req, res) => {
    const cleanUrl = (req.url || '/').split('?')[0];
    if (cleanUrl === '/api/board' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(doc, null, 2));
    }
    if (cleanUrl === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, clients: wsClients.size }));
    }

    let filePath;
    if (cleanUrl === '/' || cleanUrl === '/index.html') {
      filePath = path.join(PACKAGES_ROOT, 'web/index.html');
    } else if (cleanUrl.startsWith('/packages/')) {
      filePath = path.join(PACKAGES_ROOT, cleanUrl.replace(/^\/packages\//, ''));
    } else if (cleanUrl.startsWith('/schema/') || cleanUrl.startsWith('/engine/')) {
      filePath = path.join(PACKAGES_ROOT, cleanUrl);
    } else {
      filePath = path.join(PACKAGES_ROOT, 'web', cleanUrl);
    }

    const resolved = path.resolve(filePath);
    if (!resolved.startsWith(PACKAGES_ROOT)) {
      res.writeHead(403); return res.end('Forbidden');
    }

    fs.readFile(resolved, (err, content) => {
      if (err) {
        res.writeHead(404); return res.end('Not found');
      }
      const ext = path.extname(resolved).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      res.end(content);
    });
  });

  server.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    if (!key) return socket.destroy();
    const accept = crypto
      .createHash('sha1')
      .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    );
    wsClients.add(socket);
    sendWS(socket, { type: 'doc_update', doc });

    socket.on('data', (chunk) => {
      const { messages, closed } = decodeWSFrames(chunk);
      if (closed) { wsClients.delete(socket); socket.end(); return; }
      for (const raw of messages) {
        try {
          const msg = JSON.parse(raw);
          if (msg.type === 'spatial_prompt' && msg.prompt) {
            doc.spatialPrompts.push(msg.prompt);
            broadcast({ type: 'doc_update', doc });
          } else if (msg.type === 'doc_update' && msg.doc) {
            doc = msg.doc;
            broadcast({ type: 'doc_update', doc });
          } else if (msg.type === 'cursor_move') {
            const ag = doc.agents.find((a) => a.id === msg.agentId);
            if (ag) ag.cursor = { x: msg.x, y: msg.y, active: true };
            broadcast(msg);
          }
        } catch {}
      }
    });
    socket.on('close', () => wsClients.delete(socket));
    socket.on('error', () => wsClients.delete(socket));
  });

  server.on('error', (err) => {
    if (SERVE_MODE) {
      console.error(`Zeltra bridge error: ${err.message}`);
      process.exit(1);
    }
  });

  server.listen(PORT, '127.0.0.1', () => {
    if (SERVE_MODE) {
      console.log(`Zeltra live server running at http://127.0.0.1:${PORT}`);
      console.log(`MCP WebSocket bridge listening at ws://127.0.0.1:${PORT}`);
    }
  });
}

// MCP Tool Definitions
const TOOLS = [
  {
    name: 'get_board',
    description: 'Read the full .zeltra.json document (nodes, edges, agents, pending diffs, spatialPrompts).',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_circled_context',
    description: 'Return pending Circle-to-Edit spatial prompts and the exact nodes enclosed by the user.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'propose_diagram_diff',
    description: 'Propose adding, modifying, or deleting nodes/edges as visual diffs (green/amber/red) with reasoning.',
    inputSchema: {
      type: 'object',
      properties: {
        agentId: { type: 'string', description: 'e.g. agt_planner, agt_arch, agt_reviewer' },
        diffGroupId: { type: 'string' },
        addNodes: { type: 'array', items: { type: 'object' } },
        editNodes: { type: 'array', items: { type: 'object' } },
        deleteNodeIds: { type: 'array', items: { type: 'string' } },
        addEdges: { type: 'array', items: { type: 'object' } },
        reason: { type: 'string' },
      },
    },
  },
  {
    name: 'move_agent_cursor',
    description: 'Broadcast live named AI cursor movement to connected browser boards.',
    inputSchema: {
      type: 'object',
      required: ['agentId', 'x', 'y'],
      properties: {
        agentId: { type: 'string' },
        x: { type: 'number' },
        y: { type: 'number' },
      },
    },
  },
  {
    name: 'resolve_diff',
    description: 'Accept or reject a specific diff id or all pending diffs.',
    inputSchema: {
      type: 'object',
      required: ['decision'],
      properties: {
        targetId: { type: 'string' },
        decision: { type: 'string', enum: ['accept', 'reject'] },
        all: { type: 'boolean' },
      },
    },
  },
  {
    name: 'export_board',
    description: 'Export the current board as .zeltra.json or crisp SVG vector markup.',
    inputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['json', 'svg'] },
      },
    },
  },
];

function handleToolCall(name, args = {}) {
  if (name === 'get_board') {
    return JSON.stringify(doc, null, 2);
  }
  if (name === 'get_circled_context') {
    const prompts = (doc.spatialPrompts || []).filter((p) => p.status === 'pending');
    const enriched = prompts.map((p) => ({
      ...p,
      targetNodes: doc.nodes.filter((n) => p.targetIds.includes(n.id)),
    }));
    return JSON.stringify(enriched, null, 2);
  }
  if (name === 'propose_diagram_diff') {
    const opts = {
      agentId: args.agentId || 'agt_arch',
      reason: args.reason || 'Proposed by AI agent',
      diffGroupId: args.diffGroupId || `pr_${Date.now().toString(36)}`,
    };
    const added = (args.addNodes || []).map((n) => proposeAddNode(doc, n, opts).id);
    const edited = (args.editNodes || []).map((u) => proposeEditNode(doc, u.id, u.updates || u, opts)?.id).filter(Boolean);
    const deleted = (args.deleteNodeIds || []).map((id) => proposeDeleteNode(doc, id, opts)?.id).filter(Boolean);
    const edges = (args.addEdges || []).map((e) => proposeAddEdge(doc, e, opts).id);
    broadcast({ type: 'doc_update', doc });
    return JSON.stringify({ ok: true, added, edited, deleted, edges });
  }
  if (name === 'move_agent_cursor') {
    const ag = doc.agents.find((a) => a.id === args.agentId);
    if (ag) ag.cursor = { x: args.x, y: args.y, active: true };
    broadcast({ type: 'cursor_move', agentId: args.agentId, x: args.x, y: args.y });
    return JSON.stringify({ ok: true });
  }
  if (name === 'resolve_diff') {
    const count = args.all
      ? resolveAllDiffs(doc, args.decision)
      : resolveItemDiff(doc, args.targetId, args.decision) ? 1 : 0;
    broadcast({ type: 'doc_update', doc });
    return JSON.stringify({ ok: true, resolved: count });
  }
  if (name === 'export_board') {
    if (args.format === 'svg') return exportToSVG(doc, { isDark: true });
    return JSON.stringify(doc, null, 2);
  }
  throw new Error(`Unknown tool: ${name}`);
}

// Start HTTP + WebSocket bridge
startBridgeServer();

// If not running in --serve standalone web mode, speak MCP JSON-RPC 2.0 over stdio
if (!SERVE_MODE) {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  const reply = (id, result) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`);
  const fail = (id, message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32000, message } })}\n`);

  rl.on('close', () => {
    setTimeout(() => process.exit(0), 20);
  });

  rl.on('line', (rawLine) => {
    const line = rawLine.replace(/^\uFEFF/, '');
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { return; }
    const { id, method, params } = msg;
    try {
      if (method === 'initialize') {
        reply(id, {
          protocolVersion: '2024-11-05',
          serverInfo: { name: 'zeltra-mcp', version: '0.1.0' },
          capabilities: { tools: {} },
        });
      } else if (method === 'tools/list') {
        reply(id, { tools: TOOLS });
      } else if (method === 'tools/call') {
        const text = handleToolCall(params?.name, params?.arguments || {});
        reply(id, { content: [{ type: 'text', text }] });
      } else if (id !== undefined) {
        reply(id, {});
      }
    } catch (err) {
      if (id !== undefined) fail(id, err.message);
    }
  });
}
