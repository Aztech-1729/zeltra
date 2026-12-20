import { createDocument, createEdge, createNode, validateDocument } from '../schema/index.js';
import {
  buildStateAtStep,
  buildShowcaseDocument,
  CHOREOGRAPHIES,
  countDiffStats,
  exportToPNG,
  exportMermaid,
  exportExcalidraw,
  importMermaid,
  importExcalidraw,
  exportToSVG,
  findNodesInBounds,
  getDocumentBounds,
  getPendingDiffs,
  hitTestNode,
  interpolateCursor,
  proposeAddEdge,
  proposeAddNode,
  renderAgentCursor,
  renderEdge,
  renderNode,
  renderSpatialPrompt,
  mergeBoards,
  recordBoardChanges,
  resolveAllDiffs,
  resolveItemDiff,
} from '../engine/index.js';

// Local invoker fallback: no remote script or font downloads.
if (!('commandForElement' in HTMLButtonElement.prototype)) {
  document.addEventListener('click', event => {
    const b=event.target.closest?.('button[commandfor]');
    if (!b) return;
    const target=document.getElementById(b.getAttribute('commandfor'));
    const command=b.getAttribute('command');
    if (command==='toggle-popover' && target?.togglePopover) target.togglePopover();
    if (command==='show-modal' && target?.showModal && !target.open) target.showModal();
    if (command==='close' && target?.close) target.close();
  });
}
if (!('closedBy' in HTMLDialogElement.prototype)) {
  document.querySelectorAll('dialog[closedby="any"]').forEach((d) => {
    d.addEventListener('click', (e) => {
      if (e.target !== d) return;
      const r = d.getBoundingClientRect();
      if (!(r.top <= e.clientY && e.clientY <= r.top + r.height && r.left <= e.clientX && e.clientX <= r.left + r.width)) d.close();
    });
  });
}

// Focusgroup roving-tabindex fallback
const toolbar = document.getElementById('main-toolbar');
if (toolbar && !('focusGroup' in HTMLElement.prototype)) {
  const items = [...toolbar.querySelectorAll('button')];
  items.forEach((b, i) => (b.tabIndex = i ? -1 : 0));
  toolbar.addEventListener('focusin', ({ target }) => {
    if (items.includes(target)) items.forEach((b) => (b.tabIndex = b === target ? 0 : -1));
  });
  toolbar.addEventListener('keydown', (e) => {
    const i = items.indexOf(document.activeElement);
    if (i === -1) return;
    let n = -1;
    if (e.key === 'ArrowRight') n = (i + 1) % items.length;
    else if (e.key === 'ArrowLeft') n = (i - 1 + items.length) % items.length;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = items.length - 1;
    if (n !== -1) { e.preventDefault(); items[n].focus(); }
  });
}

const STORAGE_KEY = 'zeltra-doc-v1';
const THEME_KEY = 'zeltra-color-scheme';
const SYNC_KEY = 'zeltra-sync-v1';
const viewport = document.getElementById('viewport');
const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const toastEl = document.getElementById('toast');
const srStatus = document.getElementById('sr-status');
const metaScheme = document.querySelector('meta[name="color-scheme"]');
const reviewCard = document.getElementById('review-card');
const inlineEditor = document.getElementById('inline-editor');
const tlScrubber = document.getElementById('tl-scrubber');
const tlMeta = document.getElementById('tl-meta');
const tlPlayBtn = document.getElementById('tl-play');
const tlSpeedBtn = document.getElementById('tl-speed');
const sideDrawer = document.getElementById('side-drawer');
const drawerToggle = document.getElementById('drawer-toggle');

const state = {
  doc: buildShowcaseDocument(),
  camera: { x: 0, y: 0, zoom: 1 },
  tool: 'select',
  showGrid: true,
  selectedId: null,
  interaction: null,
  spacePressed: false,
  replayStep: null, // null = live head
  playing: false,
  speed: 1, // 1, 3, or 0 (instant)
  trails: new Map(),
  pendingLoop: null,
  edgeFromId: null,
  editingNodeId: null,
  needsRender: false,
  ws: null,
};

function isDark() {
  if (metaScheme.content === 'dark') return true;
  if (metaScheme.content === 'light') return false;
  return matchMedia('(prefers-color-scheme: dark)').matches;
}

let toastTimer;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  srStatus.textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
}

// Revision and local draft are persisted together; never silently overwrite a conflict.
const sync={storeId:null,revision:null,baseDoc:null,dirty:false,generation:0,pending:null,conflict:null,ready:false,clientId:crypto.randomUUID?.()||Math.random().toString(36).slice(2),retry:0};
let retryTimer;
let choreographyActive=false;
function persistLocal() {
  try {
    localStorage.setItem(SYNC_KEY,JSON.stringify({doc:state.doc,storeId:sync.storeId,revision:sync.revision,baseDoc:sync.baseDoc,dirty:sync.dirty}));
  } catch { toast('Local storage unavailable. Export your board to avoid losing edits.'); }
}
function setSyncStatus(text,online=false) {
  document.getElementById('mcp-dot').classList.toggle('online',online);
  document.getElementById('mcp-text').textContent=text;
  for (const id of ['menu-use-shared','menu-publish-draft']) document.getElementById(id).hidden=!sync.conflict;
}
function busyEditing() {
  return Boolean(state.interaction && state.interaction.mode!=='pan' || state.editingNodeId || choreographyActive);
}
function flushSync() {
  if (!sync.ready || !sync.dirty || sync.pending || sync.conflict || busyEditing() || state.ws?.readyState!==WebSocket.OPEN) return;
  const check=validateDocument(state.doc);
  if(!check.ok){setSyncStatus('Invalid local draft');toast(check.errors[0]);return;}
  const requestId=crypto.randomUUID?.()||String(Date.now())+'-'+sync.generation;
  sync.pending={requestId,generation:sync.generation};
  try {
    state.ws.send(JSON.stringify({type:'doc_update',doc:state.doc,storeId:sync.storeId,revision:sync.revision,clientId:sync.clientId,requestId}));
    setSyncStatus('Syncing…',true);
  } catch {
    sync.pending=null;sync.ready=false;setSyncStatus('Offline draft');
    state.ws?.close();
  }
}
function save() {
  recordBoardChanges(state.doc);
  sync.generation++;sync.dirty=true;
  persistLocal();queueMicrotask(flushSync);
}

function screenToWorld(sx, sy) {
  return {
    x: (sx - window.innerWidth / 2) / state.camera.zoom + state.camera.x,
    y: (sy - window.innerHeight / 2) / state.camera.zoom + state.camera.y,
  };
}

function worldToScreen(wx, wy) {
  return {
    x: (wx - state.camera.x) * state.camera.zoom + window.innerWidth / 2,
    y: (wy - state.camera.y) * state.camera.zoom + window.innerHeight / 2,
  };
}

function requestRender() {
  if (!state.needsRender) {
    state.needsRender = true;
    requestAnimationFrame(draw);
  }
}

function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  requestRender();
}
addEventListener('resize', resize);

function fitBoard() {
  const b = getDocumentBounds(state.doc, 72);
  const rightPad = sideDrawer.classList.contains('hidden') ? 40 : 350;
  const topPad = 110;
  const botPad = 90;
  const availW = Math.max(200, innerWidth - rightPad - 40);
  const availH = Math.max(200, innerHeight - topPad - botPad);
  const zoom = Math.max(0.35, Math.min(1.18, Math.min(availW / b.w, availH / b.h)));
  const shiftX = -((rightPad - 40) / 2);
  state.camera = { x: b.x + b.w / 2 - shiftX / zoom, y: b.y + b.h / 2 - ((topPad - botPad) / 2) / zoom, zoom };
  document.getElementById('zoom-val').textContent = `${Math.round(zoom * 100)}%`;
  requestRender();
}

function updateGrid() {
  viewport.classList.toggle('show-grid', state.showGrid);
  if (!state.showGrid) return;
  const step = Math.max(10, 24 * state.camera.zoom);
  const ox = ((-state.camera.x * state.camera.zoom + innerWidth / 2) % step + step) % step;
  const oy = ((-state.camera.y * state.camera.zoom + innerHeight / 2) % step + step) % step;
  viewport.style.backgroundSize = `${step}px ${step}px`;
  viewport.style.backgroundPosition = `${ox}px ${oy}px`;
}

function draw() {
  state.needsRender = false;
  const dark = isDark();
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  updateGrid();

  const viewState = state.replayStep !== null
    ? buildStateAtStep(state.doc, state.replayStep)
    : { nodes: state.doc.nodes, edges: state.doc.edges };

  const nodeMap = new Map(viewState.nodes.map((n) => [n.id, n]));

  ctx.save();
  ctx.translate(innerWidth / 2, innerHeight / 2);
  ctx.scale(state.camera.zoom, state.camera.zoom);
  ctx.translate(-state.camera.x, -state.camera.y);

  // Frames behind
  for (const n of viewState.nodes) {
    if (n.kind === 'frame') renderNode(ctx, n, { isDark: dark, zoom: state.camera.zoom });
  }
  // Edges
  for (const e of viewState.edges) {
    renderEdge(ctx, e, nodeMap, { isDark: dark });
  }
  // Nodes
  for (const n of viewState.nodes) {
    if (n.kind !== 'frame') renderNode(ctx, n, { isDark: dark, zoom: state.camera.zoom });
    if (n.id === state.selectedId && state.replayStep === null) {
      ctx.save();
      ctx.strokeStyle = dark ? '#818cf8' : '#5b50e6';
      ctx.lineWidth = 1.6 / state.camera.zoom;
      ctx.setLineDash([4 / state.camera.zoom, 3 / state.camera.zoom]);
      ctx.strokeRect(n.x - 5, n.y - 5, n.w + 10, n.h + 10);
      ctx.restore();
    }
  }

  // Pending Circle-to-Edit prompts
  if (state.replayStep === null) {
    for (const sp of state.doc.spatialPrompts || []) renderSpatialPrompt(ctx, sp);
  }

  // Active red lasso stroke while drawing Circle-to-Edit
  if (state.interaction?.mode === 'circle-edit' && state.interaction.pts.length > 1) {
    ctx.save();
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 3;
    ctx.shadowColor = 'rgba(239,68,68,0.5)';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(state.interaction.pts[0].x, state.interaction.pts[0].y);
    for (const p of state.interaction.pts.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.restore();
  }

  // Live Multi-Agent Cursors with trails
  for (const agent of state.doc.agents || []) {
    renderAgentCursor(ctx, agent, state.trails.get(agent.id) || []);
  }

  ctx.restore();
}

function updateUI() {
  const stats = countDiffStats(state.doc);
  const diffBar = document.getElementById('diff-bar');
  diffBar.classList.toggle('hidden', stats.total === 0);
  document.getElementById('stat-added').textContent = stats.added;
  document.getElementById('stat-mod').textContent = stats.modified;
  document.getElementById('stat-del').textContent = stats.deleted;

  const total = state.doc.history.length;
  tlScrubber.max = String(total);
  const curr = state.replayStep === null ? total : state.replayStep;
  tlScrubber.value = String(curr);
  tlMeta.textContent = state.replayStep === null ? `Step ${curr} / ${total} • Live` : `Step ${curr} / ${total}`;

  // Replay list
  const replayList = document.getElementById('replay-list');
  replayList.innerHTML = '';
  for (const h of state.doc.history) {
    const ag = state.doc.agents.find((a) => a.id === h.agentId) || { role: 'Human', color: '#64748b' };
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `step-card${curr === h.step ? ' active' : ''}`;
    btn.innerHTML = `<div class="step-top"><span class="step-agent"><i style="background:${escapeHTML(ag.color)}"></i>${escapeHTML(ag.role)}</span><span>#${h.step}</span></div><div class="step-reason">${escapeHTML(h.reason || h.action)}</div>`;
    btn.addEventListener('click', () => {
      state.playing = false;
      tlPlayBtn.textContent = '▶';
      state.replayStep = h.step === total ? null : h.step;
      const last = h.cursorPath?.at(-1);
      if (last && ag.cursor) {
        ag.cursor.x = last.x; ag.cursor.y = last.y; ag.cursor.active = true;
      }
      updateUI();
      requestRender();
    });
    replayList.appendChild(btn);
  }

  // Diffs list
  const diffList = document.getElementById('diff-list');
  const pending = getPendingDiffs(state.doc);
  diffList.innerHTML = pending.length ? '' : '<p style="margin:8px 0;font-size:0.8rem;color:var(--text-muted);">All changes committed. No pending diffs!</p>';
  for (const { kind, item } of pending) {
    const dState = item.diff.state;
    const card = document.createElement('div');
    card.className = 'step-card';
    card.innerHTML = `
      <div class="step-top">
        <span>${escapeHTML(item.label || `${kind} ${item.id}`)}</span>
        <span class="review-badge ${dState}">${dState.toUpperCase()}</span>
      </div>
      <div class="step-reason">${escapeHTML(item.diff.reason || 'Proposed change')}</div>
      <div class="review-actions" style="margin-top:6px;">
        <button type="button" class="btn btn-reject" data-act="reject" data-id="${escapeHTML(item.id)}">Reject</button>
        <button type="button" class="btn btn-accept" data-act="accept" data-id="${escapeHTML(item.id)}">Accept</button>
      </div>`;
    card.querySelectorAll('button').forEach((b) => {
      b.addEventListener('click', () => {
        resolveItemDiff(state.doc, b.dataset.id, b.dataset.act);
        hideReviewCard();
        save(); updateUI(); requestRender();
        toast(b.dataset.act === 'accept' ? 'Change accepted!' : 'Change rejected');
      });
    });
    diffList.appendChild(card);
  }

  // JSON tab sync
  if (!sideDrawer.classList.contains('hidden')) {
    document.getElementById('json-input').value = JSON.stringify(state.doc, null, 2);
  }
}

function escapeHTML(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function showReviewCardForNode(node) {
  if (!node || !node.diff || node.diff.state === 'committed' || state.replayStep !== null) {
    return hideReviewCard();
  }
  const ag = state.doc.agents.find((a) => a.id === node.diff.proposedBy);
  document.getElementById('review-agent').textContent = ag ? `${ag.role} proposed` : 'Agent proposed';
  const badge = document.getElementById('review-badge');
  badge.className = `review-badge ${node.diff.state}`;
  badge.textContent = node.diff.state === 'added' ? '+ ADDED' : node.diff.state === 'modified' ? '~ MODIFIED' : '− REMOVED';
  document.getElementById('review-reason').textContent = node.diff.reason || 'No reason provided.';

  const sp = worldToScreen(node.x + node.w + 14, node.y);
  reviewCard.style.left = `${Math.max(14, Math.min(innerWidth - 278, sp.x))}px`;
  reviewCard.style.top = `${Math.max(70, Math.min(innerHeight - 150, sp.y))}px`;
  reviewCard.dataset.targetId = node.id;
  reviewCard.classList.remove('hidden');
}

function hideReviewCard() {
  reviewCard.classList.add('hidden');
  delete reviewCard.dataset.targetId;
}

document.getElementById('review-accept').addEventListener('click', () => {
  const id = reviewCard.dataset.targetId;
  if (id && resolveItemDiff(state.doc, id, 'accept')) {
    hideReviewCard(); save(); updateUI(); requestRender(); toast('Change accepted!');
  }
});
document.getElementById('review-reject').addEventListener('click', () => {
  const id = reviewCard.dataset.targetId;
  if (id && resolveItemDiff(state.doc, id, 'reject')) {
    hideReviewCard(); save(); updateUI(); requestRender(); toast('Change rejected');
  }
});
document.getElementById('btn-accept-all').addEventListener('click', () => {
  const n = resolveAllDiffs(state.doc, 'accept');
  hideReviewCard(); save(); updateUI(); requestRender(); toast(`Accepted ${n} changes!`);
});
document.getElementById('btn-reject-all').addEventListener('click', () => {
  const n = resolveAllDiffs(state.doc, 'reject');
  hideReviewCard(); save(); updateUI(); requestRender(); toast(`Rejected ${n} changes`);
});

// Live Replay Playback Loop (Smooth Cursor Paths + Trails!)
let replayTimer = null;
function startReplay() {
  if (!state.doc.history.length) return;
  if (state.speed === 0) {
    state.replayStep = null;
    state.playing = false;
    tlPlayBtn.textContent = '▶';
    updateUI(); requestRender();
    return;
  }
  state.playing = true;
  tlPlayBtn.textContent = '⏸';
  let stepIdx = state.replayStep !== null && state.replayStep < state.doc.history.length ? state.replayStep : 0;
  state.trails.clear();
  hideReviewCard();

  const stepDuration = state.speed === 3 ? 280 : 720;

  function playStep() {
    if (!state.playing) return;
    if (stepIdx >= state.doc.history.length) {
      state.playing = false;
      state.replayStep = null;
      tlPlayBtn.textContent = '▶';
      updateUI(); requestRender();
      toast('Replay complete — back to Live!');
      return;
    }

    const entry = state.doc.history[stepIdx];
    const ag = state.doc.agents.find((a) => a.id === entry.agentId);
    const startTime = performance.now();

    function frame(now) {
      if (!state.playing) return;
      const p = Math.min(1, (now - startTime) / stepDuration);
      if (ag && entry.cursorPath?.length) {
        const pt = interpolateCursor(entry.cursorPath, p);
        if (pt) {
          ag.cursor = { x: pt.x, y: pt.y, active: true };
          const arr = state.trails.get(ag.id) || [];
          arr.push({ x: pt.x, y: pt.y });
          if (arr.length > 18) arr.shift();
          state.trails.set(ag.id, arr);
        }
      }
      requestRender();
      if (p < 1) {
        replayTimer = requestAnimationFrame(frame);
      } else {
        stepIdx++;
        state.replayStep = stepIdx;
        updateUI();
        requestRender();
        setTimeout(playStep, state.speed === 3 ? 40 : 120);
      }
    }
    replayTimer = requestAnimationFrame(frame);
  }
  playStep();
}

function stopReplay() {
  state.playing = false;
  cancelAnimationFrame(replayTimer);
  tlPlayBtn.textContent = '▶';
}

tlPlayBtn.addEventListener('click', () => (state.playing ? stopReplay() : startReplay()));
tlScrubber.addEventListener('input', () => {
  stopReplay();
  const v = Number(tlScrubber.value);
  state.replayStep = v >= state.doc.history.length ? null : v;
  hideReviewCard();
  updateUI(); requestRender();
});
tlSpeedBtn.addEventListener('click', () => {
  state.speed = state.speed === 1 ? 3 : state.speed === 3 ? 0 : 1;
  tlSpeedBtn.textContent = state.speed === 0 ? 'Instant' : `${state.speed}x`;
});
document.getElementById('btn-replay-play').addEventListener('click', () => {
  state.replayStep = 0;
  startReplay();
});

// Export WebM Replay Video (100% browser-native MediaRecorder!)
function exportReplayVideo() {
  if (!canvas.captureStream || !window.MediaRecorder) {
    return toast('Video recording not supported in this browser');
  }
  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
  const chunks = [];
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  recorder.onstop = () => {
    const blob = new Blob(chunks, { type: 'video/webm' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `zeltra-replay-${state.doc.boardId}.webm`;
    a.click();
    toast('Replay video saved (.webm)!');
  };
  toast('Recording live replay…');
  recorder.start();
  state.replayStep = 0;
  startReplay();
  const estMs = Math.min(14000, Math.max(2500, state.doc.history.length * (state.speed === 3 ? 340 : 880)));
  setTimeout(() => { if (recorder.state !== 'inactive') recorder.stop(); }, estMs);
}

// Tool Switching
function setTool(tool) {
  state.tool = tool;
  state.edgeFromId = null;
  viewport.dataset.tool = state.spacePressed ? 'hand' : tool;
  document.querySelectorAll('#main-toolbar .tool-btn').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.tool === tool));
  });
}
document.querySelectorAll('#main-toolbar .tool-btn').forEach((b) => {
  b.addEventListener('click', () => setTool(b.dataset.tool));
});

// Canvas Pointer Interactions
function findNodeAt(pt) {
  for (let i = state.doc.nodes.length - 1; i >= 0; i--) {
    if (hitTestNode(state.doc.nodes[i], pt.x, pt.y)) return state.doc.nodes[i];
  }
  return null;
}

canvas.addEventListener('pointerdown', (e) => {
  if(state.replayStep!==null||choreographyActive){toast('Return to Live before editing the board');return;}
  if (state.editingNodeId) commitInlineEdit();
  canvas.setPointerCapture(e.pointerId);
  const pt = screenToWorld(e.clientX, e.clientY);

  if (e.button === 1 || state.spacePressed || state.tool === 'hand') {
    state.interaction = { mode: 'pan', sx: e.clientX, sy: e.clientY, cx: state.camera.x, cy: state.camera.y };
    viewport.classList.add('panning');
    return;
  }

  if (state.tool === 'circle-edit') {
    state.interaction = { mode: 'circle-edit', pts: [pt] };
    return;
  }

  if (state.tool === 'eraser') {
    const hit = findNodeAt(pt);
    if (hit) {
      state.doc.nodes = state.doc.nodes.filter((n) => n.id !== hit.id);
      state.doc.edges = state.doc.edges.filter((ed) => ed.from !== hit.id && ed.to !== hit.id);
      save(); updateUI(); requestRender();
    }
    return;
  }

  if (state.tool === 'edge') {
    const hit = findNodeAt(pt);
    if (!hit) return;
    if (!state.edgeFromId) {
      state.edgeFromId = hit.id;
      toast(`Click target node to connect from "${hit.label || hit.id}"`);
    } else if (state.edgeFromId !== hit.id) {
      const edge = createEdge({ from: state.edgeFromId, to: hit.id, routing: 'curved' });
      state.doc.edges.push(edge);
      state.edgeFromId = null;
      save(); updateUI(); requestRender();
      setTool('select');
    }
    return;
  }

  if (state.tool === 'select') {
    const hit = findNodeAt(pt);
    if (hit) {
      state.selectedId = hit.id;
      state.interaction = { mode: 'drag', id: hit.id, sx: pt.x, sy: pt.y, ox: hit.x, oy: hit.y, moved: false };
      showReviewCardForNode(hit);
    } else {
      state.selectedId = null;
      hideReviewCard();
    }
    requestRender();
    return;
  }

  // Create new node
  const node = createNode({
    kind: state.tool,
    x: pt.x,
    y: pt.y,
    w: state.tool === 'text' ? 160 : state.tool === 'sticky' ? 180 : 170,
    h: state.tool === 'text' ? 38 : state.tool === 'sticky' ? 120 : 84,
    label: state.tool === 'text' ? 'New note' : state.tool === 'sticky' ? 'Sticky note' : state.tool.toUpperCase(),
  });
  state.doc.nodes.push(node);
  state.selectedId = node.id;
  state.interaction = { mode: 'create', id: node.id, sx: pt.x, sy: pt.y };
  requestRender();
});

canvas.addEventListener('pointermove', (e) => {
  const inter = state.interaction;
  if (!inter) return;
  const pt = screenToWorld(e.clientX, e.clientY);

  if (inter.mode === 'pan') {
    state.camera.x = inter.cx - (e.clientX - inter.sx) / state.camera.zoom;
    state.camera.y = inter.cy - (e.clientY - inter.sy) / state.camera.zoom;
    hideReviewCard();
    requestRender();
  } else if (inter.mode === 'drag') {
    const n = state.doc.nodes.find((x) => x.id === inter.id);
    if (n) {
      n.x = inter.ox + (pt.x - inter.sx);
      n.y = inter.oy + (pt.y - inter.sy);
      inter.moved = true;
      showReviewCardForNode(n);
      requestRender();
    }
  } else if (inter.mode === 'create') {
    const n = state.doc.nodes.find((x) => x.id === inter.id);
    if (n) {
      n.x = Math.min(inter.sx, pt.x);
      n.y = Math.min(inter.sy, pt.y);
      n.w = Math.max(40, Math.abs(pt.x - inter.sx));
      n.h = Math.max(36, Math.abs(pt.y - inter.sy));
      requestRender();
    }
  } else if (inter.mode === 'circle-edit') {
    inter.pts.push(pt);
    requestRender();
  }
});

canvas.addEventListener('pointerup', () => {
  const inter = state.interaction;
  state.interaction = null;
  viewport.classList.remove('panning');
  if (!inter) return;

  if (inter.mode === 'circle-edit' && inter.pts.length > 5) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of inter.pts) {
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
    }
    const bounds = { x: minX, y: minY, w: Math.max(40, maxX - minX), h: Math.max(40, maxY - minY) };
    const targets = findNodesInBounds(state.doc.nodes, bounds);
    state.pendingLoop = { bounds, loopPoints: inter.pts, targetIds: targets.map((t) => t.id) };
    document.getElementById('circle-targets').textContent = targets.length
      ? `Selected ${targets.length} node(s): ${targets.map((t) => t.label || t.id).join(', ')}`
      : 'No nodes enclosed — instruction will apply to this region.';
    document.getElementById('circle-dialog').showModal();
    setTool('select');
    requestRender();
    return;
  }

  if (inter.mode === 'drag' && inter.moved) save();
  if (inter.mode === 'create') { save(); updateUI(); setTool('select'); }
  flushSync();
});
canvas.addEventListener('pointercancel',()=>{const inter=state.interaction;state.interaction=null;viewport.classList.remove('panning');if(inter?.mode==='create'||inter?.mode==='drag')save();requestRender();flushSync();});

canvas.addEventListener('dblclick', (e) => {
  const pt = screenToWorld(e.clientX, e.clientY);
  const hit = findNodeAt(pt);
  if (!hit) return;
  state.editingNodeId = hit.id;
  const sp = worldToScreen(hit.x, hit.y);
  inlineEditor.hidden = false;
  inlineEditor.value = hit.label || '';
  inlineEditor.style.left = `${sp.x}px`;
  inlineEditor.style.top = `${sp.y}px`;
  inlineEditor.style.width = `${Math.max(150, hit.w * state.camera.zoom)}px`;
  inlineEditor.style.height = `${Math.max(46, hit.h * state.camera.zoom)}px`;
  inlineEditor.focus();
  inlineEditor.select();
});

function commitInlineEdit() {
  if (!state.editingNodeId) return;
  const n = state.doc.nodes.find((x) => x.id === state.editingNodeId);
  if (n) n.label = inlineEditor.value;
  state.editingNodeId = null;
  inlineEditor.hidden = true;
  save(); requestRender();
}
inlineEditor.addEventListener('blur', commitInlineEdit);
inlineEditor.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.preventDefault(); inlineEditor.blur(); }
  e.stopPropagation();
});

// Circle-to-Edit submission -> proposes real visual diff!
document.getElementById('circle-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const instruction = document.getElementById('circle-input').value.trim();
  const loop = state.pendingLoop;
  state.pendingLoop = null;
  document.getElementById('circle-dialog').close();
  if (!loop || !instruction) return;

  const sp = {
    id: `sel_${Date.now().toString(36)}`,
    bounds: loop.bounds,
    loopPoints: loop.loopPoints,
    targetIds: loop.targetIds,
    instruction,
    status: 'pending',
    createdAt: Date.now(),
  };
  state.doc.spatialPrompts.push(sp);

  toast(sync.ready ? 'Circle-to-Edit prompt queued for connected agents' : 'Prompt saved locally; it will sync when connected');
  save(); updateUI(); fitBoard();
});

// Wheel zoom
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const before = screenToWorld(e.clientX, e.clientY);
  state.camera.zoom = Math.max(0.25, Math.min(3.5, state.camera.zoom * (e.deltaY < 0 ? 1.09 : 0.92)));
  const after = screenToWorld(e.clientX, e.clientY);
  state.camera.x += before.x - after.x;
  state.camera.y += before.y - after.y;
  document.getElementById('zoom-val').textContent = `${Math.round(state.camera.zoom * 100)}%`;
  hideReviewCard();
  requestRender();
}, { passive: false });

// Zoom buttons
document.getElementById('zoom-in').addEventListener('click', () => { state.camera.zoom = Math.min(3.5, state.camera.zoom * 1.16); document.getElementById('zoom-val').textContent = `${Math.round(state.camera.zoom * 100)}%`; requestRender(); });
document.getElementById('zoom-out').addEventListener('click', () => { state.camera.zoom = Math.max(0.25, state.camera.zoom / 1.16); document.getElementById('zoom-val').textContent = `${Math.round(state.camera.zoom * 100)}%`; requestRender(); });
document.getElementById('zoom-val').addEventListener('click', () => { state.camera.zoom = 1; document.getElementById('zoom-val').textContent = '100%'; requestRender(); });
document.getElementById('zoom-fit').addEventListener('click', fitBoard);
document.getElementById('brand-btn').addEventListener('click', fitBoard);

// Drawer Controls
function setDrawer(open) {
  sideDrawer.classList.toggle('hidden', !open);
  drawerToggle.setAttribute('aria-expanded', String(open));
  if (open) { hideReviewCard(); updateUI(); }
  fitBoard();
}
drawerToggle.addEventListener('click', () => setDrawer(sideDrawer.classList.contains('hidden')));
document.getElementById('drawer-close').addEventListener('click', () => setDrawer(false));

document.querySelectorAll('.drawer-tabs .tab-btn').forEach((t) => {
  t.addEventListener('click', () => {
    const target = t.dataset.tab;
    document.querySelectorAll('.drawer-tabs .tab-btn').forEach((x) => x.setAttribute('aria-selected', String(x === t)));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('hidden', p.dataset.panel !== target));
  });
});

// JSON Apply / Copy
document.getElementById('btn-apply-json').addEventListener('click', () => {
  try {
    const parsed = JSON.parse(document.getElementById('json-input').value);
    const res = validateDocument(parsed);
    if (!res.ok) return toast(`Schema error: ${res.errors[0]}`);
    state.doc = res.document;
    state.replayStep = null;
    save(); updateUI(); fitBoard();
    toast('Loaded .zeltra.json!');
  } catch (err) {
    toast(`Invalid JSON: ${err.message}`);
  }
});
document.getElementById('btn-copy-json').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(JSON.stringify(state.doc, null, 2)); toast('Copied .zeltra.json!'); } catch {}
});

// Theme Toggle
document.getElementById('theme-toggle').addEventListener('click', () => {
  const target = isDark() ? 'light' : 'dark';
  metaScheme.content = target;
  try { localStorage.setItem(THEME_KEY, target); } catch {}
  requestRender();
  toast(`Switched to ${target} mode`);
});

// Menu actions
const menu = document.getElementById('main-menu');
const hideMenu = () => { try { menu.hidePopover(); } catch {} };
document.getElementById('menu-load-demo').addEventListener('click', () => {
  state.doc = buildShowcaseDocument(); state.replayStep = null; hideReviewCard(); save(); updateUI(); fitBoard(); hideMenu();
});
document.getElementById('menu-new-blank').addEventListener('click', () => {
  state.doc = createDocument({ title: 'Untitled Board' }); state.replayStep = null; hideReviewCard(); save(); updateUI(); fitBoard(); hideMenu();
});
document.getElementById('menu-toggle-grid').addEventListener('click', () => { state.showGrid = !state.showGrid; requestRender(); hideMenu(); });
document.getElementById('menu-replay-live').addEventListener('click', () => { hideMenu(); state.replayStep = 0; startReplay(); });
document.getElementById('menu-import').addEventListener('click', () => { hideMenu(); document.getElementById('import-input').click(); });
document.getElementById('import-input').addEventListener('change', async (e) => {
  const f = e.target.files?.[0]; if (!f) return;
  try {
    if(f.size>8*1024*1024)throw Error('File exceeds 8 MiB limit');
    const source=await f.text();
    let doc,warnings=[];
    if(/\.(mmd|mermaid)$/i.test(f.name))doc=importMermaid(source);
    else{
      const parsed=JSON.parse(source);
      if(parsed?.type==='excalidraw'){const imported=importExcalidraw(parsed);doc=imported.document;warnings=imported.warnings;}
      else {const res=validateDocument(parsed);if(!res.ok)throw Error(res.errors[0]);doc=res.document;}
    }
    if(warnings.length&&!confirm('Some unsupported elements will be omitted:\n'+warnings.slice(0,8).join('\n')+'\nContinue importing?'))return;
    state.doc=doc;state.replayStep=null;save();updateUI();fitBoard();toast('Imported '+f.name);
  }catch(err){toast('Import failed: '+err.message);}
  finally{e.target.value='';}
});

// Export Dialog
function download(content, name, mime) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type: mime }));
  a.download = name; a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
document.getElementById('exp-json').addEventListener('click', () => { download(JSON.stringify(state.doc, null, 2), `${state.doc.boardId}.zeltra.json`, 'application/json'); toast('Exported .zeltra.json'); });
document.getElementById('exp-svg').addEventListener('click', () => { download(exportToSVG(state.doc, { isDark: isDark() }), `${state.doc.boardId}.svg`, 'image/svg+xml'); toast('Exported SVG'); });
document.getElementById('exp-png').addEventListener('click', () => { const a = document.createElement('a'); a.href = exportToPNG(state.doc, { isDark: isDark() }); a.download = `${state.doc.boardId}.png`; a.click(); toast('Exported PNG (2×)'); });
document.getElementById('exp-mermaid').addEventListener('click',()=>{download(exportMermaid(state.doc),state.doc.boardId+'.mmd','text/plain');toast('Exported Mermaid flowchart');});
document.getElementById('exp-excalidraw').addEventListener('click',()=>{download(JSON.stringify(exportExcalidraw(state.doc),null,2),state.doc.boardId+'.excalidraw','application/json');toast('Exported Excalidraw scene');});
document.getElementById('exp-webm').addEventListener('click', () => { document.getElementById('export-dialog').close(); exportReplayVideo(); });
document.getElementById('btn-record-webm').addEventListener('click', exportReplayVideo);

// Keyboard Shortcuts
addEventListener('keydown', (e) => {
  if (document.activeElement?.matches('input, textarea') || state.editingNodeId) return;
  if (e.code === 'Space' && !state.spacePressed) { state.spacePressed = true; viewport.dataset.tool = 'hand'; return; }
  const map = { v: 'select', h: 'hand', r: 'rectangle', d: 'diamond', o: 'ellipse', b: 'cylinder', n: 'sticky', a: 'edge', t: 'text', c: 'circle-edit', e: 'eraser' };
  const k = e.key.toLowerCase();
  if (!e.ctrlKey && !e.metaKey && map[k]) setTool(map[k]);
  if ((k === 'delete' || k === 'backspace') && state.replayStep===null && !choreographyActive) {
    if (state.selectedId) {
      state.doc.nodes = state.doc.nodes.filter((n) => n.id !== state.selectedId);
      state.doc.edges = state.doc.edges.filter((ed) => ed.from !== state.selectedId && ed.to !== state.selectedId);
      state.selectedId = null; hideReviewCard(); save(); updateUI(); requestRender();
    }
  }
});
addEventListener('keyup', (e) => { if (e.code === 'Space') { state.spacePressed = false; viewport.dataset.tool = state.tool; } });

// The bridge is the authoritative board, with compare-and-swap writes.
function applyShared(msg) {
  const check=validateDocument(msg.doc);
  if(!check.ok)throw Error('Invalid shared board');
  state.doc=check.document;state.replayStep=null;state.selectedId=null;hideReviewCard();
  sync.storeId=msg.storeId;sync.revision=msg.revision;sync.baseDoc=structuredClone(msg.doc);sync.dirty=false;sync.pending=null;sync.conflict=null;
  persistLocal();updateUI();requestRender();setSyncStatus('MCP Live',true);
}
function conflict(msg) {
  // Merge only against a known common snapshot and never mid-gesture.
  if(!busyEditing() && !sync.conflict && sync.baseDoc && sync.storeId===msg.storeId && msg.revision>=sync.revision){
    const merged=mergeBoards(sync.baseDoc,state.doc,msg.doc);
    if(merged.ok){
      state.doc=merged.document;sync.storeId=msg.storeId;sync.revision=msg.revision;
      sync.baseDoc=structuredClone(msg.doc);sync.pending=null;sync.dirty=true;sync.generation++;
      persistLocal();updateUI();requestRender();setSyncStatus('Merged concurrent edits',true);
      queueMicrotask(flushSync);return;
    }
  }
  sync.conflict=msg;sync.dirty=true;sync.pending=null;persistLocal();
  setSyncStatus('Sync conflict',true);
  toast('Shared board changed. Your draft is preserved. Use Menu to download it or choose which board to keep.');
}
function receiveShared(msg) {
  if(typeof msg.storeId!=='string'||!Number.isSafeInteger(msg.revision)||!validateDocument(msg.doc).ok)return;
  if(sync.ready&&sync.storeId===msg.storeId&&msg.revision<sync.revision)return;
  const initial=!sync.ready;
  sync.ready=true;
  if(sync.conflict){conflict(msg);return;}
  const own=msg.clientId===sync.clientId&&sync.pending?.requestId===msg.requestId;
  if(own){
    const changed=sync.generation!==sync.pending.generation||busyEditing();
    sync.storeId=msg.storeId;sync.revision=msg.revision;sync.baseDoc=structuredClone(msg.doc);sync.pending=null;
    if(changed){sync.dirty=true;persistLocal();flushSync();}
    else applyShared(msg);
    return;
  }
  if(sync.dirty||sync.pending||busyEditing()){
    if(initial && sync.storeId===msg.storeId && sync.revision===msg.revision && !sync.pending){
      flushSync();return;
    }
    if(!busyEditing() && JSON.stringify(state.doc)===JSON.stringify(msg.doc)){applyShared(msg);return;}
    conflict(msg);return;
  }
  if(initial&&sync.storeId&&sync.storeId!==msg.storeId){conflict(msg);return;}
  applyShared(msg);
  if(initial)fitBoard();
}
function reconnect(){
  clearTimeout(retryTimer);
  retryTimer=setTimeout(connectMCP,Math.min(8000,500*2**Math.min(sync.retry++,4)));
}
async function connectMCP(){
  if(!['127.0.0.1','localhost'].includes(location.hostname)||!['http:','https:'].includes(location.protocol))return;
  try {
    const response=await fetch('/api/session',{cache:'no-store'});
    if(!response.ok)throw Error('Bridge unavailable');
    const session=await response.json();
    if(session.service!=='zeltra-bridge-v2'||typeof session.token!=='string')throw Error('Invalid bridge');
    const ws=new WebSocket((location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+'/ws?token='+encodeURIComponent(session.token));
    state.ws=ws;
    ws.onopen=()=>{sync.retry=0;setSyncStatus('Connecting…');};
    ws.onmessage=event=>{
      try {
        const msg=JSON.parse(event.data);
        if(msg.type==='doc_update')receiveShared(msg);
        else if(msg.type==='conflict'){
          // A newer broadcast may already have superseded this request.
          if(msg.requestId && sync.pending?.requestId!==msg.requestId)return;
          if(sync.storeId===msg.storeId && msg.revision<sync.revision)return;
          conflict(msg);
        }
        else if(msg.type==='error'){
          if(msg.requestId && sync.pending?.requestId!==msg.requestId)return;
          sync.pending=null;sync.dirty=true;persistLocal();setSyncStatus('Sync error',true);toast(msg.error||'Shared board rejected this draft');
        }else if(msg.type==='cursor_move'){
          const ag=state.doc.agents.find(a=>a.id===msg.agentId);
          if(ag&&Number.isFinite(msg.x)&&Number.isFinite(msg.y)){
            ag.cursor={x:msg.x,y:msg.y,active:true};
            const tr=state.trails.get(ag.id)||[];
            tr.push({x:msg.x,y:msg.y});if(tr.length>18)tr.shift();
            state.trails.set(ag.id,tr);requestRender();
          }
        }
      } catch(err){toast('Bridge update rejected: '+err.message);}
    };
    ws.onclose=()=>{
      if(state.ws!==ws)return;
      state.ws=null;sync.ready=false;sync.pending=null;persistLocal();setSyncStatus(sync.conflict?'Sync conflict':sync.dirty?'Offline draft':'Local Mode');reconnect();
    };
    ws.onerror=()=>ws.close();
  }catch{sync.ready=false;setSyncStatus(sync.dirty?'Offline draft':'Local Mode');reconnect();}
}
document.getElementById('menu-draft').addEventListener('click',()=>{
  download(JSON.stringify(state.doc,null,2),'zeltra-recovery.zeltra.json','application/json');hideMenu();
});
document.getElementById('menu-use-shared').addEventListener('click',()=>{
  if(sync.conflict&&!busyEditing()&&confirm('Discard the local draft and use the shared board? Download the draft first if needed.')){
    applyShared(sync.conflict);fitBoard();
  }hideMenu();
});
document.getElementById('menu-publish-draft').addEventListener('click',()=>{
  if(sync.conflict&&sync.ready&&!busyEditing()&&confirm('Replace the shared board with this local draft? Other clients will see the replacement.')){
    sync.storeId=sync.conflict.storeId;sync.revision=sync.conflict.revision;sync.baseDoc=structuredClone(sync.conflict.doc);sync.conflict=null;save();
  }hideMenu();
});

// Parallel Live Multi-Agent Choreography runner (3 cursors gliding simultaneously!)
let choreoRAF = null;
function runChoreography(name = 'microservices') {
  const entry = CHOREOGRAPHIES[name];
  if (!entry) return;
  stopReplay();
  cancelAnimationFrame(choreoRAF);
  choreographyActive=false;
  hideReviewCard();
  hideMenu();

  if (name === 'pr-sprint') {
    state.doc = buildShowcaseDocument();
    state.replayStep = 0;
    fitBoard();
    updateUI();
    startReplay();
    toast('Playing PR #42 Diff Sprint!');
    return;
  }

  const choreo = entry.fn();
  choreographyActive=true;
  state.doc = structuredClone(choreo.baseDoc);
  state.trails.clear();
  state.replayStep = null;

  // Pre-compute board bounds so camera frames the entire upcoming architecture smoothly!
  const previewDoc = structuredClone(choreo.baseDoc);
  for (const ev of choreo.events) {
    if (ev.action === 'add_node') previewDoc.nodes.push(ev.target);
    else if (ev.action === 'add_edge') previewDoc.edges.push(ev.target);
  }
  const b = getDocumentBounds(previewDoc, 72);
  const rightPad = sideDrawer.classList.contains('hidden') ? 40 : 350;
  const zoom = Math.max(0.38, Math.min(1.12, Math.min((innerWidth - rightPad - 40) / b.w, (innerHeight - 200) / b.h)));
  state.camera = { x: b.x + b.w / 2 - (-(rightPad - 40) / 2) / zoom, y: b.y + b.h / 2 - 10 / zoom, zoom };
  document.getElementById('zoom-val').textContent = `${Math.round(zoom * 100)}%`;

  const speedFactor = state.speed === 0 ? 100 : state.speed === 3 ? 2.4 : 1;
  const started = new Set();
  const completed = new Set();
  const t0 = performance.now();
  const endT = Math.max(...choreo.events.map((ev) => ev.t + 680));
  toast(`Live Choreography: ${choreo.name}`);

  function tick(now) {
    const elapsed = (now - t0) * speedFactor;

    choreo.events.forEach((ev, idx) => {
      if (elapsed < ev.t) return;
      const ag = state.doc.agents.find((a) => a.id === ev.agentId);
      const localP = Math.min(1, (elapsed - ev.t) / 620);

      if (ag && ev.cursorPath?.length && localP < 1) {
        const pt = interpolateCursor(ev.cursorPath, localP);
        if (pt) {
          ag.cursor = { x: pt.x, y: pt.y, active: true };
          const arr = state.trails.get(ag.id) || [];
          arr.push({ x: pt.x, y: pt.y });
          if (arr.length > 20) arr.shift();
          state.trails.set(ag.id, arr);
        }
      }

      if (!completed.has(idx) && localP >= 1) {
        completed.add(idx);
        started.add(idx);
        if (ev.action === 'add_node') {
          state.doc.nodes.push(structuredClone(ev.target));
        } else if (ev.action === 'add_edge') {
          state.doc.edges.push(structuredClone(ev.target));
        }
        state.doc.history.push({
          step: state.doc.history.length + 1,
          ts: Date.now(),
          agentId: ev.agentId,
          action: ev.action === 'add_edge' ? 'create_edge' : 'create_node',
          targetId: ev.target.id,
          cursorPath: ev.cursorPath,
          reason: ev.reason,
          patch: { kind: ev.action === 'add_edge' ? 'edge' : 'node', before: null, after: structuredClone(ev.target) },
        });
        updateUI();
      }
    });

    requestRender();
    if (elapsed < endT + 150) {
      choreoRAF = requestAnimationFrame(tick);
    } else {
      choreographyActive=false;
      save();
      updateUI();
      toast(`${choreo.name} complete!`);
    }
  }
  choreoRAF = requestAnimationFrame(tick);
}

document.querySelectorAll('[data-choreo]').forEach((btn) => {
  btn.addEventListener('click', () => runChoreography(btn.dataset.choreo));
});

// Public Browser Agent API (`window.ZeltraAI`)
window.ZeltraAI = {
  version: '0.2-preview',
  getBoard: () => structuredClone(state.doc),
  setBoard: (doc) => { const r = validateDocument(doc); if (!r.ok) throw new Error(r.errors.join(' ')); state.doc = r.document; state.replayStep = null; save(); updateUI(); fitBoard(); },
  proposeAddNode: (node, opts) => { const n = proposeAddNode(state.doc, node, opts); save(); updateUI(); requestRender(); return n.id; },
  proposeAddEdge: (edge, opts) => { const e = proposeAddEdge(state.doc, edge, opts); save(); updateUI(); requestRender(); return e.id; },
  resolveDiff: () => { throw new Error('Human review required in the Zeltra UI'); },
  resolveAll: () => { throw new Error('Human review required in the Zeltra UI'); },
  moveCursor: (agentId, x, y) => {
    const ag = state.doc.agents.find((a) => a.id === agentId);
    if (ag) { ag.cursor = { x, y, active: true }; requestRender(); }
  },
  getCircledContext: () => (state.doc.spatialPrompts || []).filter((p) => p.status === 'pending'),
  exportJSON: () => JSON.stringify(state.doc, null, 2),
  exportSVG: () => exportToSVG(state.doc, { isDark: isDark() }),
  exportPNG: () => exportToPNG(state.doc, { isDark: isDark() }),
  replay: () => { state.replayStep = 0; startReplay(); },
  runChoreography,
};

// Bootstrap
function init() {
  resize();
  try {
    const saved=JSON.parse(localStorage.getItem(SYNC_KEY)||'null');
    const legacy=saved?null:JSON.parse(localStorage.getItem(STORAGE_KEY)||'null');
    const res=validateDocument(saved?.doc||legacy);
    if(res.ok){
      state.doc=res.document;sync.storeId=saved?.storeId??null;sync.revision=saved?.revision??null;sync.baseDoc=validateDocument(saved?.baseDoc).ok?saved.baseDoc:null;sync.dirty=saved?saved.dirty===true:true;
    }
  } catch {}
  updateUI();
  fitBoard();
  connectMCP();
}
init();
