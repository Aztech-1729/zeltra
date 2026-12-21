// Read-only local diagnostics for Zeltra. Zero external dependencies, zero side effects.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const MAGIC = 'zeltra-bridge-v5';

function checkNode() {
  const major = Number(process.versions.node.split('.')[0]) || 0;
  return { version: process.version, major, ok: major >= 20 };
}

function checkAssets({ isBundled, vendorRoot, pkgRoot }) {
  const candidates = isBundled
    ? [path.join(vendorRoot, 'components', 'native-assets.zasset')]
    : [path.resolve(pkgRoot, '..', 'components', 'native-assets.zasset')];
  for (const file of candidates) {
    try {
      const stat = fs.statSync(file);
      if (stat.isFile()) {
        return {
          ok: true,
          bundled: isBundled,
          path: file,
          bytes: stat.size,
          sizeMB: Number((stat.size / (1024 * 1024)).toFixed(2)),
        };
      }
    } catch {}
  }
  return { ok: false, bundled: isBundled, path: candidates[0], bytes: 0, sizeMB: 0, reason: 'native-assets.zasset not found' };
}

function checkBoardFile(port, stateFile) {
  const resolved = stateFile || (port === 0 ? ':memory:' : path.join(os.homedir(), '.zeltra', `board-${port}.json`));
  if (resolved === ':memory:') {
    return { ok: true, mode: 'memory', path: ':memory:', exists: false };
  }
  const abs = path.resolve(resolved);
  if (!fs.existsSync(abs)) {
    return { ok: true, mode: 'file', path: abs, exists: false, bytes: 0 };
  }
  try {
    const stat = fs.statSync(abs);
    if (!stat.isFile()) return { ok: false, mode: 'file', path: abs, exists: true, reason: 'State path is not a regular file' };
    const parsed = JSON.parse(fs.readFileSync(abs, 'utf8'));
    const doc = parsed?.doc && typeof parsed.doc === 'object' ? parsed.doc : parsed;
    return {
      ok: true,
      mode: 'file',
      path: abs,
      exists: true,
      bytes: stat.size,
      revision: Number.isSafeInteger(parsed?.revision) ? parsed.revision : null,
      nodes: Array.isArray(doc?.nodes) ? doc.nodes.length : 0,
      edges: Array.isArray(doc?.edges) ? doc.edges.length : 0,
      history: Array.isArray(doc?.history) ? doc.history.length : 0,
    };
  } catch (err) {
    return { ok: false, mode: 'file', path: abs, exists: true, reason: err.message };
  }
}

function runGitReadOnly(cwd, args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    timeout: 3000,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function checkGit(cwd = process.cwd()) {
  try {
    const inRepo = runGitReadOnly(cwd, ['rev-parse', '--is-inside-work-tree']) === 'true';
    if (!inRepo) return { ok: true, available: true, inRepo: false, mergeDriver: null };
    let mergeDriver = null;
    try { mergeDriver = runGitReadOnly(cwd, ['config', '--get', 'merge.zeltra.driver']) || null; } catch {}
    return { ok: true, available: true, inRepo: true, mergeDriver };
  } catch (err) {
    if (err?.code === 'ENOENT') return { ok: true, available: false, inRepo: false, mergeDriver: null };
    return { ok: true, available: true, inRepo: false, mergeDriver: null };
  }
}

async function checkBridge(port) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return { ok: true, status: 'disabled', port };
  }
  const base = `http://127.0.0.1:${port}`;
  try {
    const r = await fetch(`${base}/health`, { headers: { Connection: 'close' }, signal: AbortSignal.timeout(1200) });
    if (!r.ok) return { ok: false, status: 'incompatible', port, httpStatus: r.status };
    const h = await r.json();
    if (h.service && h.service !== MAGIC) {
      return { ok: false, status: 'incompatible', port, service: h.service };
    }
    return {
      ok: true,
      status: 'running',
      port,
      service: h.service || null,
      version: h.version || null,
      clients: Number.isInteger(h.clients) ? h.clients : 0,
      activeCursors: Number.isInteger(h.activeCursors) ? h.activeCursors : null,
      revision: Number.isSafeInteger(h.revision) ? h.revision : null,
      nodes: Number.isInteger(h.nodes) ? h.nodes : null,
      edges: Number.isInteger(h.edges) ? h.edges : null,
      pending: h.pending && typeof h.pending === 'object' ? h.pending : null,
      uptimeMs: Number.isFinite(h.uptimeMs) ? h.uptimeMs : null,
    };
  } catch {
    return { ok: true, status: 'offline', port };
  }
}

export async function runDoctor({ port = 4477, stateFile, pkgRoot, isBundled = false, vendorRoot, version = '0.0.0', cwd = process.cwd() } = {}) {
  const node = checkNode();
  const bridge = await checkBridge(port);
  const assets = checkAssets({ isBundled, vendorRoot, pkgRoot });
  const git = checkGit(cwd);
  const board = checkBoardFile(port, stateFile);
  const ok = Boolean(node.ok && bridge.ok && board.ok && (!isBundled || assets.ok));
  return {
    ok,
    version,
    protocol: MAGIC,
    node,
    bridge,
    assets,
    git,
    board,
  };
}

export function formatDoctorReport(report) {
  const mark = ok => (ok ? 'OK' : 'WARN');
  const lines = [
    `Zeltra Doctor (${report.version}, ${report.protocol})`,
    `  [${mark(report.node.ok)}] Node.js: ${report.node.version} (requires >= 20)`,
    report.bridge.status === 'running'
      ? `  [OK] Bridge: running on 127.0.0.1:${report.bridge.port} (v${report.bridge.version || '?'}, clients=${report.bridge.clients}, cursors=${report.bridge.activeCursors ?? '?'}, rev=${report.bridge.revision ?? '?'})`
      : report.bridge.status === 'offline'
        ? `  [INFO] Bridge: offline on 127.0.0.1:${report.bridge.port} (start with --serve or MCP client)`
        : report.bridge.status === 'disabled'
          ? `  [INFO] Bridge: ephemeral port 0`
          : `  [WARN] Bridge: incompatible service on 127.0.0.1:${report.bridge.port}`,
    report.assets.ok
      ? `  [OK] Native icons: ${report.assets.sizeMB} MB (${report.assets.bundled ? 'bundled' : 'source checkout'})`
      : `  [${mark(false)}] Native icons: missing (${report.assets.reason})`,
    report.git.inRepo
      ? `  [OK] Git: repository detected (merge driver: ${report.git.mergeDriver ? 'configured' : 'not configured'})`
      : `  [INFO] Git: ${report.git.available ? 'not inside a Git worktree' : 'git unavailable'}`,
    report.board.mode === 'memory'
      ? `  [OK] Board file: :memory:`
      : !report.board.exists
        ? `  [INFO] Board file: not yet created (${report.board.path})`
        : report.board.ok
          ? `  [OK] Board file: ${report.board.nodes} nodes, ${report.board.edges} edges, ${report.board.history} steps, ${report.board.bytes} bytes`
          : `  [WARN] Board file: unreadable (${report.board.reason})`,
  ];
  return lines.join('\n');
}
