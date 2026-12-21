import {CursorPresence} from './cursor-presence.js';
import {worldViewport,visibleNode,visibleEdge} from '../engine/viewport.js';
import {contextualSuggestions} from '../components/suggestions.js';
import {mountStudio} from './studio.js';
import {CORE,exactComponent,nodeFromComponent} from '../components/catalog.js';
import {professionalNode,professionalLayout,auditPresentation} from '../components/professional.js';
import {compileDiagram,materializeNode} from '../components/diagram.js';
import {layoutGraph} from '../components/layout.js';
import { createDocument, createEdge, createNode, generateId, validateDocument } from '../schema/index.js';
import {
  buildStateAtStep,
  buildShowcaseDocument,
  CHOREOGRAPHIES,
  computeFreehandBounds,
  countDiffStats,
  exportExcalidraw,
  exportMermaid,
  exportToPNG,
  exportToSVG,
  exportAssetNotices,
  findNodesInBounds,
  getDocumentBounds,
  getPendingDiffs,
  getResizeHandles,
  getSelectionBounds,
  hitTestEdge,
  hitTestNode,
  importExcalidraw,
  importMermaid,
  interpolateCursor,
  mergeBoards,
  proposeAddEdge,
  proposeAddNode,
  recordBoardChanges,
  renderAgentCursor,
  renderAlignmentGuides,
  renderEdge,
  renderEdgeLabel,
  renderNode,
  renderSpatialPrompt,
  resolveAllDiffs,
  resolveItemDiff,
} from '../engine/index.js';

// Local invoker fallback: zero remote script or font downloads (strict CSP safe).
if (!('commandForElement' in HTMLButtonElement.prototype)) {
  document.addEventListener('click', (event) => {
    const b = event.target.closest?.('button[commandfor]');
    if (!b) return;
    const target = document.getElementById(b.getAttribute('commandfor'));
    const command = b.getAttribute('command');
    if (command === 'toggle-popover' && target?.togglePopover) target.togglePopover();
    if (command === 'show-modal' && target?.showModal && !target.open) target.showModal();
    if (command === 'close' && target?.close) target.close();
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

// Focusgroup roving-tabindex fallback for toolbar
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
const GRID_STEP = 12;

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
const tlSpeedSlider = document.getElementById('tl-speed-slider');
const tlFollowBtn = document.getElementById('tl-follow');
const replayPlayDrawerBtn = document.getElementById('btn-replay-play');
const sideDrawer = document.getElementById('side-drawer');
const drawerToggle = document.getElementById('drawer-toggle');
const inspector = document.getElementById('inspector');
const inspectorToggle = document.getElementById('inspector-toggle');
const edgeProps = document.getElementById('edge-props');
const contextMenu = document.getElementById('context-menu');
const contextAnchor = document.getElementById('context-anchor');
const undoBtn = document.getElementById('btn-undo');
const redoBtn = document.getElementById('btn-redo');
const snapBtn = document.getElementById('btn-snap');
const minimapBtn = document.getElementById('btn-minimap');
const minimapWrap = document.getElementById('minimap-wrap');
const minimapCanvas = document.getElementById('minimap-canvas');
const minimapCtx = minimapCanvas?.getContext('2d') || null;
const presentBar = document.getElementById('present-bar');
const presentMeta = document.getElementById('present-meta');
const presentBtn = document.getElementById('btn-present');
const MINIMAP_KEY = 'zeltra-minimap';
const imageInput = document.getElementById('image-input');
const cmdDialog = document.getElementById('command-dialog');
const cmdInput = document.getElementById('cmd-input');
const cmdList = document.getElementById('cmd-list');
const helpDialog = document.getElementById('help-dialog');

let studio;
const state = {
  doc: buildShowcaseDocument(),
  camera: { x: 0, y: 0, zoom: 1 },
  tool: 'select',
  showGrid: true,
  snapToGrid: false,
  selectedIds: new Set(),
  selectedEdgeId: null,
  inspectorPinned: false,
  clipboard: { nodes: [], edges: [] },
  lastPointerWorld: { x: 0, y: 0 },
  defaultStyle: {
    stroke: '#0f172a',
    fill: '#e0e7ff',
    fillStyle: 'solid',
    strokeWidth: 2,
    strokeStyle: 'solid',
    roughness: 1,
    fontStyle: 'hand',
    textAlign: 'center',
    fontSize: 18,
    opacity: 100,
  },
  undoStack: [],
  redoStack: [],
  interaction: null,
  spacePressed: false,
  replayStep: null, // null = live head
  playing: false,
  followCamera: true,
  speed: 1, // 1, 3, or 0 (instant)
  trails: new Map(),
  pendingLoop: null,
  edgeFromId: null,
  editingTarget: null, // { kind: 'node' | 'edge', id }
  alignmentGuides: [],
  minimapEnabled: (() => { try { return localStorage.getItem(MINIMAP_KEY) !== '0'; } catch { return true; } })(),
  presenting: false,
  slides: [],
  slideIndex: 0,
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

function escapeHTML(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function snap(val) {
  return state.snapToGrid ? Math.round(val / GRID_STEP) * GRID_STEP : val;
}

function canEdit() {
  if (state.replayStep !== null || choreographyActive) {
    toast('Return to Live before editing the board');
    return false;
  }
  return true;
}

// Local Undo / Redo Snapshot Stack (independent of replay PR history)
function pushUndo() {
  try {
    state.undoStack.push(JSON.stringify(state.doc));
    if (state.undoStack.length > 60) state.undoStack.shift();
    state.redoStack.length = 0;
    updateUndoUI();
  } catch {}
}

function updateUndoUI() {
  undoBtn?.setAttribute('aria-disabled', String(state.undoStack.length === 0));
  redoBtn?.setAttribute('aria-disabled', String(state.redoStack.length === 0));
}

function performUndo() {
  if (!state.undoStack.length || !canEdit()) return;
  cancelAutoAccept();
  state.redoStack.push(JSON.stringify(state.doc));
  state.doc = JSON.parse(state.undoStack.pop());
  state.selectedIds.clear();
  state.selectedEdgeId = null;
  state.edgeFromId = null;
  hideReviewCard();
  updateUndoUI();
  let pausedAutoAccept = false;
  if (autoAcceptAI && countDiffStats(state.doc).total > 0) {
    autoAcceptAI = false;
    try { localStorage.setItem(AUTO_ACCEPT_KEY, '0'); } catch {}
    updateAutoAcceptUI();
    pausedAutoAccept = true;
  }
  save();
  updateUI();
  requestRender();
  toast(pausedAutoAccept ? 'Undo restored pending changes — Auto-Accept paused' : 'Undo');
}

function performRedo() {
  if (!state.redoStack.length || !canEdit()) return;
  cancelAutoAccept();
  state.undoStack.push(JSON.stringify(state.doc));
  state.doc = JSON.parse(state.redoStack.pop());
  state.selectedIds.clear();
  state.selectedEdgeId = null;
  state.edgeFromId = null;
  hideReviewCard();
  updateUndoUI();
  save();
  updateUI();
  requestRender();
  toast('Redo');
}

// Revision and local draft are persisted together; never silently overwrite a genuine human conflict.
const sync = { storeId: null, revision: null, baseDoc: null, dirty: false, dirtySource: null, generation: 0, pending: null, conflict: null, ready: false, clientId: crypto.randomUUID?.() || Math.random().toString(36).slice(2), retry: 0 };
let retryTimer;
let connectionGeneration = 0;
let autoAcceptTimer;
let choreographyActive = false;

// Smooth 60fps AI cursor animation engine (survives doc_update snapshots cleanly)
const CURSOR_TRAIL_MAX_AGE = 1650;
const CURSOR_TRAIL_MAX_PTS = 36;
const CURSOR_FALLBACK_COLORS = [
  '#8b5cf6', '#0ea5e9', '#10b981', '#f59e0b',
  '#ec4899', '#6366f1', '#06b6d4', '#f43f5e',
  '#84cc16', '#f97316', '#14b8a6', '#a855f7',
];
const presence = new CursorPresence();
const cursorAnim = presence.entries;
const replayAgents = new Map();
let cursorExpiryTimer = null;
let cursorRAF = null;
let lastCursorFrame = 0;

function agentColorFor(agentId) {
  const existing = state.doc.agents?.find((a) => a.id === agentId);
  if (existing?.color) return existing.color;
  let hash = 0;
  const s = String(agentId || '');
  for (let i = 0; i < s.length; i++) hash = ((hash << 5) - hash + s.charCodeAt(i)) | 0;
  return CURSOR_FALLBACK_COLORS[Math.abs(hash) % CURSOR_FALLBACK_COLORS.length];
}

function agentRoleFor(agentId) {
  const existing = state.doc.agents?.find((a) => a.id === agentId);
  if (existing?.role) return existing.role;
  const raw = String(agentId || 'Agent').replace(/^agt_/, '').replace(/[_.:-]+/g, ' ').trim();
  return raw ? raw.split(/\s+/).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ').slice(0, 32) : 'Agent';
}

function updateActiveAgentsPill() {
  const pillSpan = drawerToggle?.querySelector('span:last-child');
  if (!pillSpan) return;
  presence.prune();
  const shown = cursorAnim.size;
  const label = shown === 1 ? '1 AI Agent Live' : `${shown} AI Agents Live`;
  if (pillSpan.textContent !== label) pillSpan.textContent = label;
}

function startCursorLoop() {
  if (cursorRAF !== null || document.hidden || !cursorAnim.size) return;
  lastCursorFrame = performance.now();
  const tick = (now) => {
    cursorRAF = null;
    if (document.hidden) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastCursorFrame) / 1000));
    lastCursorFrame = now;
    const wallNow = Date.now();
    // Critically-damped exponential easing: silky smooth glide between waypoints with zero jitter
    const alpha = 1 - Math.exp(-14 * dt);
    const minStep = 0.6 / Math.max(0.15, state.camera.zoom);
    if (presence.prune()) updateActiveAgentsPill();
    let keepAnimating = false;

    for (const [agentId, c] of cursorAnim) {
      const dx = c.targetX - c.renderX;
      const dy = c.targetY - c.renderY;
      const dist = Math.hypot(dx, dy);

      if (dist > 0.15) {
        c.renderX += dx * alpha;
        c.renderY += dy * alpha;
        if (Math.hypot(c.targetX - c.renderX, c.targetY - c.renderY) < 0.2) {
          c.renderX = c.targetX;
          c.renderY = c.targetY;
        }
        keepAnimating = true;
      }

      const lastPt = c.trail.at(-1);
      if (!lastPt || Math.hypot(c.renderX - lastPt.x, c.renderY - lastPt.y) >= minStep) {
        if (dist > 0.15 || !lastPt) {
          c.trail.push({ x: c.renderX, y: c.renderY, ts: wallNow });
          if (c.trail.length > CURSOR_TRAIL_MAX_PTS) c.trail.shift();
        }
      }

      // Gracefully prune old trail points
      while (c.trail.length > 0 && wallNow - c.trail[0].ts > CURSOR_TRAIL_MAX_AGE) {
        c.trail.shift();
      }
      if (c.trail.length > 0) keepAnimating = true;

      keepAnimating = true; // Pulse only while a live entry exists.
    }

    requestRender();
    if (keepAnimating) {
      cursorRAF = requestAnimationFrame(tick);
    }
  };
  cursorRAF = requestAnimationFrame(tick);
}

function refreshPresence() {
  updateActiveAgentsPill();
  clearTimeout(cursorExpiryTimer);
  const delay = presence.nextExpiry();
  cursorExpiryTimer = delay === null ? null : setTimeout(refreshPresence, Math.max(1, Math.ceil(delay)));
  if (!cursorAnim.size && cursorRAF !== null) {
    cancelAnimationFrame(cursorRAF); cursorRAF = null;
  }
  requestRender();
  startCursorLoop();
}

function updateAgentCursorTarget(agentId, x, y, meta = {}) {
  if (presence.localMove({...meta,agentId,x,y})) refreshPresence();
}

function clearPresence() {
  presence.clear();
  refreshPresence();
}

function historicalAgent(id, cursor) {
  return {id,role:agentRoleFor(id),color:agentColorFor(id),cursor};
}

function historicalCursorsAt(step) {
  const agents = new Map();
  for (const h of state.doc.history.slice(0,Math.max(0,step))) {
    const pt = h.cursorPath?.at(-1);
    if (pt && h.agentId !== 'human') agents.set(h.agentId,historicalAgent(h.agentId,{x:pt.x,y:pt.y,active:true}));
  }
  return agents;
}

function persistLocal() {
  try {
    localStorage.setItem(SYNC_KEY, JSON.stringify({ doc: state.doc, storeId: sync.storeId, revision: sync.revision, baseDoc: sync.baseDoc, dirty: sync.dirty, dirtySource: sync.dirtySource }));
  } catch { toast('Local storage unavailable. Export your board to avoid losing edits.'); }
}

function setSyncStatus(text, online = false) {
  document.getElementById('mcp-dot').classList.toggle('online', online);
  document.getElementById('mcp-text').textContent = text;
  const pill = document.getElementById('studio-sync-pill');
  if (pill) {
    pill.textContent = sync.conflict ? 'CONFLICT' : online ? 'LOCAL LIVE' : 'OFFLINE';
    pill.classList.toggle('online', online && !sync.conflict);
    pill.classList.toggle('conflict', Boolean(sync.conflict));
  }
  const boardMeta = document.getElementById('studio-board-meta');
  if (boardMeta) {
    const statusLabel = sync.conflict ? 'Sync conflict' : online ? 'Live synced' : 'Local workspace';
    boardMeta.textContent = `${state.doc.nodes.length} elements · ${state.doc.edges.length} connections · ${statusLabel}`;
  }
  for (const id of ['menu-use-shared', 'menu-publish-draft']) document.getElementById(id).hidden = !sync.conflict;
  const conflictBar = document.getElementById('conflict-bar');
  if (conflictBar) conflictBar.classList.toggle('hidden', !sync.conflict);
}

function sameBoardContent(a, b) {
  if (!a || !b) return false;
  if (a.title !== b.title || a.nodes.length !== b.nodes.length || a.edges.length !== b.edges.length) return false;
  return JSON.stringify(a.nodes) === JSON.stringify(b.nodes) && JSON.stringify(a.edges) === JSON.stringify(b.edges);
}

function busyEditing() {
  return Boolean((state.interaction && state.interaction.mode !== 'pan') || state.editingTarget || choreographyActive);
}

function flushSync() {
  if (!sync.ready || !sync.dirty || sync.pending || sync.conflict || busyEditing() || state.ws?.readyState !== WebSocket.OPEN) return;
  const check = validateDocument(state.doc);
  if (!check.ok) { setSyncStatus('Invalid local draft'); toast(check.errors[0]); return; }
  const requestId = crypto.randomUUID?.() || String(Date.now()) + '-' + sync.generation;
  sync.pending = { requestId, generation: sync.generation };
  try {
    state.ws.send(JSON.stringify({ type: 'doc_update', doc: state.doc, storeId: sync.storeId, revision: sync.revision, clientId: sync.clientId, requestId }));
    setSyncStatus('Syncing…', true);
  } catch {
    sync.pending = null; sync.ready = false; setSyncStatus('Offline draft');
    state.ws?.close();
  }
}

function save(opts = {}) {
  recordBoardChanges(state.doc);
  sync.generation++;
  sync.dirty = true;
  if (opts.source === 'auto-accept') {
    if (sync.dirtySource !== 'human') sync.dirtySource = 'auto-accept';
  } else {
    sync.dirtySource = 'human';
  }
  persistLocal();
  queueMicrotask(flushSync);
}

// Coordinates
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

function getSelectedNodes() {
  return state.doc.nodes.filter((n) => state.selectedIds.has(n.id));
}

function expandSelectionWithGroups(seedIds) {
  const out = new Set(seedIds);
  const groupIds = new Set();
  for (const n of state.doc.nodes) {
    if (out.has(n.id) && n.groupId) groupIds.add(n.groupId);
  }
  if (groupIds.size) {
    for (const n of state.doc.nodes) {
      if (n.groupId && groupIds.has(n.groupId)) out.add(n.id);
    }
  }
  return out;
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

function getFitCamera(targetNodes = null) {
  const subset = targetNodes && targetNodes.length ? { nodes: targetNodes } : state.doc;
  const b = getDocumentBounds(subset, 72);
  const leftPad = !inspector.classList.contains('hidden') && innerWidth > 900 ? 305 : innerWidth>760?84:32;
  const rightPad = studio?.isOpen() && innerWidth>760 ? Math.min(385,innerWidth*.32) : sideDrawer.classList.contains('hidden') ? 40 : 350;
  const topPad = 110;
  const botPad = 90;
  const availW = Math.max(200, innerWidth - leftPad - rightPad);
  const availH = Math.max(200, innerHeight - topPad - botPad);
  const zoom = Math.max(0.15, Math.min(1.25, Math.min(availW / b.w, availH / b.h)));
  const shiftX = (leftPad - rightPad) / 2;
  return { x: b.x + b.w / 2 - shiftX / zoom, y: b.y + b.h / 2 - ((topPad - botPad) / 2) / zoom, zoom };
}

function fitBoard(targetNodes = null) {
  const cam = getFitCamera(targetNodes);
  state.camera = cam;
  document.getElementById('zoom-val').textContent = `${Math.round(cam.zoom * 100)}%`;
  requestRender();
}

function getReplayStepCamera(entry, activeDoc, fallbackPt = null) {
  const nodes = activeDoc?.nodes || [];
  const edges = activeDoc?.edges || [];
  const targetId = entry?.targetId;
  const edge = targetId ? edges.find((e) => e.id === targetId) : null;
  let focusNodes = [];
  if (edge) {
    const a = nodes.find((n) => n.id === edge.from);
    const b = nodes.find((n) => n.id === edge.to);
    if (a) focusNodes.push(a);
    if (b) focusNodes.push(b);
  } else if (targetId) {
    const n = nodes.find((x) => x.id === targetId);
    if (n) focusNodes.push(n);
  }
  if (!focusNodes.length) {
    const snap = entry?.patch?.after || entry?.patch?.before;
    if (snap && Number.isFinite(snap.x) && Number.isFinite(snap.y)) {
      focusNodes.push({ x: snap.x, y: snap.y, w: Number.isFinite(snap.w) ? snap.w : 200, h: Number.isFinite(snap.h) ? snap.h : 100 });
    }
  }
  const leftPad = !inspector.classList.contains('hidden') && innerWidth > 900 ? 305 : innerWidth > 760 ? 96 : 36;
  const rightPad = studio?.isOpen() && innerWidth > 760 ? Math.min(385, innerWidth * 0.32) : sideDrawer.classList.contains('hidden') ? 48 : 350;
  const topPad = 148;
  const botPad = 104;
  const availW = Math.max(240, innerWidth - leftPad - rightPad);
  const availH = Math.max(200, innerHeight - topPad - botPad);
  const shiftX = (leftPad - rightPad) / 2;
  const shiftY = (topPad - botPad) / 2;

  if (focusNodes.length) {
    const b = getDocumentBounds({ nodes: focusNodes }, focusNodes.length > 1 ? 120 : 180);
    const rawZoom = Math.min(availW / Math.max(120, b.w), availH / Math.max(100, b.h));
    const zoom = Math.max(0.28, Math.min(focusNodes.length > 1 ? 0.92 : 0.98, rawZoom));
    let cx = b.x + b.w / 2;
    let cy = b.y + b.h / 2;
    if (fallbackPt && Number.isFinite(fallbackPt.x) && Number.isFinite(fallbackPt.y)) {
      cx = cx * 0.78 + fallbackPt.x * 0.22;
      cy = cy * 0.78 + fallbackPt.y * 0.22;
    }
    return { x: cx - shiftX / zoom, y: cy - shiftY / zoom, zoom };
  }
  if (fallbackPt && Number.isFinite(fallbackPt.x) && Number.isFinite(fallbackPt.y)) {
    const zoom = 0.78;
    return { x: fallbackPt.x - shiftX / zoom, y: fallbackPt.y - shiftY / zoom, zoom };
  }
  return getFitCamera();
}

function lerpCamera(target, alpha) {
  if (!target) return;
  const z = state.camera.zoom + (target.zoom - state.camera.zoom) * alpha;
  const x = state.camera.x + (target.x - state.camera.x) * alpha;
  const y = state.camera.y + (target.y - state.camera.y) * alpha;
  if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
    state.camera.x = x;
    state.camera.y = y;
    state.camera.zoom = z;
    document.getElementById('zoom-val').textContent = `${Math.round(z * 100)}%`;
  }
}

let cameraGlideRAF = null;
function glideCameraTo(target, duration = 480) {
  cancelAnimationFrame(cameraGlideRAF);
  if (!target) return;
  const start = { ...state.camera };
  const t0 = performance.now();
  function step(now) {
    if (state.playing) return;
    const p = Math.min(1, (now - t0) / duration);
    const e = 1 - Math.pow(1 - p, 3);
    state.camera.x = start.x + (target.x - start.x) * e;
    state.camera.y = start.y + (target.y - start.y) * e;
    state.camera.zoom = start.zoom + (target.zoom - start.zoom) * e;
    document.getElementById('zoom-val').textContent = `${Math.round(state.camera.zoom * 100)}%`;
    requestRender();
    if (p < 1) cameraGlideRAF = requestAnimationFrame(step);
  }
  cameraGlideRAF = requestAnimationFrame(step);
}

function setFollowCamera(enabled) {
  state.followCamera = Boolean(enabled);
  if (tlFollowBtn) tlFollowBtn.setAttribute('aria-pressed', String(state.followCamera));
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
  const visible=worldViewport(state.camera,innerWidth,innerHeight);
  const onImageLoad = () => requestRender();

  ctx.save();
  ctx.translate(innerWidth / 2, innerHeight / 2);
  ctx.scale(state.camera.zoom, state.camera.zoom);
  ctx.translate(-state.camera.x, -state.camera.y);

  // Frames behind
  for (const n of viewState.nodes) {
    if (n.kind === 'frame'&&visibleNode(n,visible)) {
      renderNode(ctx, n, { isDark: dark, zoom: state.camera.zoom, onImageLoad, isSelected: state.selectedIds.has(n.id) });
    }
  }
  // Edge lines & arrowheads (labels render above foreground nodes so text is never clipped)
  for (const e of viewState.edges) {
    if(!visibleEdge(e,nodeMap,visible))continue;
    renderEdge(ctx, e, nodeMap, { isDark: dark, isSelected: e.id === state.selectedEdgeId && state.replayStep === null, drawLabel: false });
  }
  // Foreground Nodes
  for (const n of viewState.nodes) {
    if (n.kind !== 'frame'&&visibleNode(n,visible)) {
      renderNode(ctx, n, { isDark: dark, zoom: state.camera.zoom, onImageLoad, isSelected: state.selectedIds.has(n.id) });
    }
  }
  // Edge Labels above all lines & card edges so labels like "single binary" or "local route" never clip
  for (const e of viewState.edges) {
    if (!e.label || !visibleEdge(e, nodeMap, visible)) continue;
    renderEdgeLabel(ctx, e, nodeMap, { isDark: dark });
  }

  // Selection Bounding Box & 8 Resize Handles
  if (state.replayStep === null && state.selectedIds.size > 0) {
    const selNodes = viewState.nodes.filter((n) => state.selectedIds.has(n.id));
    const accent = dark ? '#818cf8' : '#5b50e6';
    const pad = 6 / state.camera.zoom;

    if (selNodes.length > 1) {
      for (const n of selNodes) {
        ctx.save();
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 1.2 / state.camera.zoom;
        ctx.strokeRect(n.x - 3 / state.camera.zoom, n.y - 3 / state.camera.zoom, n.w + 6 / state.camera.zoom, n.h + 6 / state.camera.zoom);
        ctx.restore();
      }
    }

    const sb = getSelectionBounds(selNodes);
    if (sb) {
      const box = { x: sb.x - pad, y: sb.y - pad, w: sb.w + pad * 2, h: sb.h + pad * 2 };
      const allLocked = selNodes.every((n) => n.locked);
      ctx.save();
      ctx.strokeStyle = allLocked ? '#f59e0b' : accent;
      ctx.lineWidth = 1.6 / state.camera.zoom;
      ctx.setLineDash([5 / state.camera.zoom, 4 / state.camera.zoom]);
      ctx.strokeRect(box.x, box.y, box.w, box.h);
      ctx.setLineDash([]);

      if (selNodes.length === 1 && !allLocked && selNodes[0].kind !== 'freehand') {
        const hs = 8 / state.camera.zoom;
        for (const h of getResizeHandles(box)) {
          ctx.fillStyle = dark ? '#0f172a' : '#ffffff';
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1.6 / state.camera.zoom;
          ctx.fillRect(h.x - hs / 2, h.y - hs / 2, hs, hs);
          ctx.strokeRect(h.x - hs / 2, h.y - hs / 2, hs, hs);
        }
      }
      ctx.restore();
    }
  }

  // Pending edge preview line while connecting
  if (state.edgeFromId && (state.tool === 'edge' || state.tool === 'line')) {
    const src = nodeMap.get(state.edgeFromId);
    if (src) {
      ctx.save();
      ctx.strokeStyle = dark ? '#818cf8' : '#5b50e6';
      ctx.lineWidth = 2 / state.camera.zoom;
      ctx.setLineDash([6 / state.camera.zoom, 4 / state.camera.zoom]);
      ctx.beginPath();
      ctx.moveTo(src.x + src.w / 2, src.y + src.h / 2);
      ctx.lineTo(state.lastPointerWorld.x, state.lastPointerWorld.y);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Pending Circle-to-Edit prompts
  if (state.replayStep === null) {
    for (const sp of state.doc.spatialPrompts || []) renderSpatialPrompt(ctx, sp);
  }

  // Active Marquee Selection Box
  if (state.interaction?.mode === 'marquee') {
    const m = state.interaction;
    const x = Math.min(m.sx, m.cx);
    const y = Math.min(m.sy, m.cy);
    const w = Math.abs(m.cx - m.sx);
    const h = Math.abs(m.cy - m.sy);
    ctx.save();
    ctx.fillStyle = dark ? 'rgba(129, 140, 248, 0.14)' : 'rgba(91, 80, 230, 0.1)';
    ctx.strokeStyle = dark ? '#818cf8' : '#5b50e6';
    ctx.lineWidth = 1.4 / state.camera.zoom;
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }

  // Active Freehand Pen Preview
  if (state.interaction?.mode === 'pen' && state.interaction.pts.length > 1) {
    ctx.save();
    ctx.strokeStyle = isDark() && ['#0f172a', '#1e293b', '#1e1e1e', '#000000'].includes(state.defaultStyle.stroke.toLowerCase()) ? '#e2e8f0' : state.defaultStyle.stroke;
    ctx.lineWidth = state.defaultStyle.strokeWidth || 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(state.interaction.pts[0].x, state.interaction.pts[0].y);
    for (const p of state.interaction.pts.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.restore();
  }

  // Active Circle-to-Edit Lasso Preview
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

  // Smart Magnetic Alignment Guides while dragging
  if (state.alignmentGuides?.length) {
    renderAlignmentGuides(ctx, state.alignmentGuides, { zoom: state.camera.zoom, isDark: dark });
  }

  // Historical replay/choreography are separate from connected presence.
  const nowWall = Date.now();
  const isReplaying = state.playing || state.replayStep !== null;
  if (isReplaying || choreographyActive) {
    const agents = choreographyActive ? state.doc.agents : state.playing ? replayAgents.values() : historicalCursorsAt(state.replayStep).values();
    for (const agent of agents) {
      if (!agent?.cursor?.active) continue;
      renderAgentCursor(ctx, agent, state.trails.get(agent.id) || [], { zoom: state.camera.zoom, now: nowWall, isDark: dark, trailMaxAgeMs: CURSOR_TRAIL_MAX_AGE });
    }
  } else {
    if (presence.prune()) updateActiveAgentsPill();
    for (const [agentId, anim] of cursorAnim) {
      const idleAge = Math.max(0, nowWall - anim.lastRecvTs);
      const idleFade = idleAge < 15000 ? 1 : 1 - Math.min(1,(idleAge-15000)/20000)*0.28;
      renderAgentCursor(ctx, {
        id: agentId, role: anim.role || agentRoleFor(agentId), color: anim.color || agentColorFor(agentId),
        cursor: {x:anim.renderX,y:anim.renderY,active:true,ts:anim.lastRecvTs,label:anim.label||undefined}
      }, anim.trail, {zoom:state.camera.zoom,now:nowWall,isDark:dark,trailMaxAgeMs:CURSOR_TRAIL_MAX_AGE,idleFade});
    }
  }

  ctx.restore();
  drawMinimap(viewState, dark);
}

// ============================================================================
// Interactive Live Minimap (v0.5.0) — scaled overview + live cursors + drag pan
// ============================================================================
let minimapTransform = null;
function setMinimapEnabled(enabled) {
  state.minimapEnabled = Boolean(enabled);
  minimapWrap?.classList.toggle('hidden', !state.minimapEnabled);
  minimapBtn?.setAttribute('aria-pressed', String(state.minimapEnabled));
  try { localStorage.setItem(MINIMAP_KEY, state.minimapEnabled ? '1' : '0'); } catch {}
  if (state.minimapEnabled) requestRender();
}

function drawMinimap(viewState, dark) {
  if (!minimapCtx || !minimapCanvas || !minimapWrap || !state.minimapEnabled || state.presenting) return;
  const style = getComputedStyle(minimapWrap);
  if (style.display === 'none') return;

  const w = minimapCanvas.width;
  const h = minimapCanvas.height;
  minimapCtx.clearRect(0, 0, w, h);

  // Subtle surface tint
  minimapCtx.fillStyle = dark ? 'rgba(13, 15, 22, 0.92)' : 'rgba(248, 250, 252, 0.92)';
  minimapCtx.fillRect(0, 0, w, h);

  const nodes = viewState?.nodes || state.doc.nodes || [];
  const viewLeft = state.camera.x - innerWidth / (2 * state.camera.zoom);
  const viewTop = state.camera.y - innerHeight / (2 * state.camera.zoom);
  const viewRight = state.camera.x + innerWidth / (2 * state.camera.zoom);
  const viewBottom = state.camera.y + innerHeight / (2 * state.camera.zoom);

  let minX = viewLeft, minY = viewTop, maxX = viewRight, maxY = viewBottom;
  for (const n of nodes) {
    if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) continue;
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + n.w);
    maxY = Math.max(maxY, n.y + n.h);
  }
  const pad = 60;
  minX -= pad; minY -= pad; maxX += pad; maxY += pad;
  const bw = Math.max(200, maxX - minX);
  const bh = Math.max(120, maxY - minY);
  const scale = Math.min((w - 8) / bw, (h - 8) / bh);
  const ox = (w - bw * scale) / 2 - minX * scale;
  const oy = (h - bh * scale) / 2 - minY * scale;
  minimapTransform = { scale, ox, oy };

  // Frames behind
  for (const n of nodes) {
    if (n.kind !== 'frame') continue;
    minimapCtx.fillStyle = dark ? 'rgba(99, 102, 241, 0.14)' : 'rgba(99, 102, 241, 0.12)';
    minimapCtx.strokeStyle = dark ? 'rgba(129, 140, 248, 0.45)' : 'rgba(79, 70, 229, 0.45)';
    minimapCtx.lineWidth = 1;
    minimapCtx.fillRect(n.x * scale + ox, n.y * scale + oy, Math.max(2, n.w * scale), Math.max(2, n.h * scale));
    minimapCtx.strokeRect(n.x * scale + ox, n.y * scale + oy, Math.max(2, n.w * scale), Math.max(2, n.h * scale));
  }

  // Node blocks
  for (const n of nodes) {
    if (n.kind === 'frame') continue;
    const nx = n.x * scale + ox;
    const ny = n.y * scale + oy;
    const nw = Math.max(2.5, n.w * scale);
    const nh = Math.max(2, n.h * scale);
    if (n.diff?.state === 'added') minimapCtx.fillStyle = '#10b981';
    else if (n.diff?.state === 'modified') minimapCtx.fillStyle = '#f59e0b';
    else if (n.diff?.state === 'deleted') minimapCtx.fillStyle = '#ef4444';
    else if (n.kind === 'cylinder') minimapCtx.fillStyle = dark ? '#2dd4bf' : '#0f766e';
    else if (n.kind === 'sticky') minimapCtx.fillStyle = '#eab308';
    else minimapCtx.fillStyle = dark ? '#64748b' : '#475569';
    minimapCtx.globalAlpha = n.diff?.state === 'deleted' ? 0.55 : 0.85;
    minimapCtx.fillRect(nx, ny, nw, nh);
  }
  minimapCtx.globalAlpha = 1;

  // Live AI agent cursor dots (glowing!)
  const liveList = (state.playing || state.replayStep !== null)
    ? [...(state.playing ? replayAgents.values() : historicalCursorsAt(state.replayStep).values())]
        .filter((a) => a?.cursor?.active)
        .map((a) => ({ x: a.cursor.x, y: a.cursor.y, color: a.color || '#8b5cf6' }))
    : Array.from(cursorAnim, ([id, c]) => ({ x: c.renderX, y: c.renderY, color: c.color || agentColorFor(id) }));

  for (const cur of liveList) {
    const cx = cur.x * scale + ox;
    const cy = cur.y * scale + oy;
    if (cx < -4 || cx > w + 4 || cy < -4 || cy > h + 4) continue;
    minimapCtx.save();
    minimapCtx.fillStyle = cur.color;
    minimapCtx.globalAlpha = 0.35;
    minimapCtx.beginPath();
    minimapCtx.arc(cx, cy, 4.5, 0, Math.PI * 2);
    minimapCtx.fill();
    minimapCtx.globalAlpha = 1;
    minimapCtx.beginPath();
    minimapCtx.arc(cx, cy, 2.3, 0, Math.PI * 2);
    minimapCtx.fill();
    minimapCtx.strokeStyle = '#ffffff';
    minimapCtx.lineWidth = 0.8;
    minimapCtx.stroke();
    minimapCtx.restore();
  }

  // Current camera viewport rect
  const vx = viewLeft * scale + ox;
  const vy = viewTop * scale + oy;
  const vw = Math.max(6, (viewRight - viewLeft) * scale);
  const vh = Math.max(6, (viewBottom - viewTop) * scale);
  minimapCtx.fillStyle = dark ? 'rgba(129, 140, 248, 0.14)' : 'rgba(79, 70, 229, 0.1)';
  minimapCtx.strokeStyle = dark ? '#a5b4fc' : '#4f46e5';
  minimapCtx.lineWidth = 1.4;
  minimapCtx.fillRect(vx, vy, vw, vh);
  minimapCtx.strokeRect(vx, vy, vw, vh);
}

function panFromMinimapEvent(e) {
  if (!minimapCanvas || !minimapTransform) return;
  const r = minimapCanvas.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const mx = ((e.clientX - r.left) / r.width) * minimapCanvas.width;
  const my = ((e.clientY - r.top) / r.height) * minimapCanvas.height;
  const wx = (mx - minimapTransform.ox) / minimapTransform.scale;
  const wy = (my - minimapTransform.oy) / minimapTransform.scale;
  if (!Number.isFinite(wx) || !Number.isFinite(wy)) return;
  if (state.playing && state.followCamera) setFollowCamera(false);
  cancelAnimationFrame(cameraGlideRAF);
  state.camera.x = wx;
  state.camera.y = wy;
  hideReviewCard();
  requestRender();
}

let minimapDragging = false;
minimapCanvas?.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  minimapDragging = true;
  try { minimapCanvas.setPointerCapture(e.pointerId); } catch {}
  panFromMinimapEvent(e);
});
minimapCanvas?.addEventListener('pointermove', (e) => {
  if (!minimapDragging) return;
  panFromMinimapEvent(e);
});
const endMinimapDrag = (e) => {
  if (!minimapDragging) return;
  minimapDragging = false;
  try { if (minimapCanvas?.hasPointerCapture?.(e.pointerId)) minimapCanvas.releasePointerCapture(e.pointerId); } catch {}
};
minimapCanvas?.addEventListener('pointerup', endMinimapDrag);
minimapCanvas?.addEventListener('pointercancel', endMinimapDrag);
minimapBtn?.addEventListener('click', () => setMinimapEnabled(!state.minimapEnabled));
setMinimapEnabled(state.minimapEnabled);

// ============================================================================
// Smart Magnetic Alignment Guides (v0.5.0)
// ============================================================================
function computeAlignmentGuides(draggedBounds, siblings, tol) {
  let bestDx = null, bestDy = null;
  let bestXMatch = null, bestYMatch = null;
  const dXs = [
    { key: 'left', val: draggedBounds.x },
    { key: 'centerX', val: draggedBounds.x + draggedBounds.w / 2 },
    { key: 'right', val: draggedBounds.x + draggedBounds.w },
  ];
  const dYs = [
    { key: 'top', val: draggedBounds.y },
    { key: 'centerY', val: draggedBounds.y + draggedBounds.h / 2 },
    { key: 'bottom', val: draggedBounds.y + draggedBounds.h },
  ];

  for (const s of siblings) {
    if (!Number.isFinite(s.x) || !Number.isFinite(s.y) || !Number.isFinite(s.w) || !Number.isFinite(s.h)) continue;
    const sXs = [s.x, s.x + s.w / 2, s.x + s.w];
    const sYs = [s.y, s.y + s.h / 2, s.y + s.h];
    for (const d of dXs) {
      for (const sx of sXs) {
        const diff = sx - d.val;
        if (Math.abs(diff) <= tol && (bestDx === null || Math.abs(diff) < Math.abs(bestDx))) {
          bestDx = diff;
          bestXMatch = { pos: sx, s };
        }
      }
    }
    for (const d of dYs) {
      for (const sy of sYs) {
        const diff = sy - d.val;
        if (Math.abs(diff) <= tol && (bestDy === null || Math.abs(diff) < Math.abs(bestDy))) {
          bestDy = diff;
          bestYMatch = { pos: sy, s };
        }
      }
    }
  }

  const snapDx = bestDx ?? 0;
  const snapDy = bestDy ?? 0;
  const snappedTop = draggedBounds.y + snapDy;
  const snappedBottom = snappedTop + draggedBounds.h;
  const snappedLeft = draggedBounds.x + snapDx;
  const snappedRight = snappedLeft + draggedBounds.w;
  const guides = [];

  if (bestXMatch) {
    const start = Math.min(snappedTop, bestXMatch.s.y) - 12;
    const end = Math.max(snappedBottom, bestXMatch.s.y + bestXMatch.s.h) + 12;
    guides.push({ axis: 'x', pos: bestXMatch.pos, start, end });
  }
  if (bestYMatch) {
    const start = Math.min(snappedLeft, bestYMatch.s.x) - 12;
    const end = Math.max(snappedRight, bestYMatch.s.x + bestYMatch.s.w) + 12;
    guides.push({ axis: 'y', pos: bestYMatch.pos, start, end });
  }
  return { snapDx, snapDy, guides };
}

// ============================================================================
// Keynote Presentation Mode (v0.5.0)
// ============================================================================
function collectPresentationSlides() {
  const nodes = state.doc.nodes || [];
  const frames = nodes.filter((n) => n.kind === 'frame' && n.diff?.state !== 'deleted');
  if (frames.length) {
    frames.sort((a, b) => (Math.abs(a.y - b.y) > 140 ? a.y - b.y : a.x - b.x));
    return frames.map((f, i) => ({
      title: f.label || `Frame ${i + 1}`,
      nodes: [f],
    }));
  }
  // Auto-group logical board zones when no explicit frames exist (plans, typed diagrams, or full board)
  const zoneMap = new Map();
  for (const n of nodes) {
    if (n.diff?.state === 'deleted') continue;
    let key = null;
    if (n.workflow?.planId) key = 'Plan: ' + n.workflow.planId.replace(/^plan:/, '');
    else if (typeof n.id === 'string' && n.id.startsWith('typed:')) {
      const parts = n.id.split(':');
      key = 'Diagram: ' + (parts[1] || 'typed');
    }
    if (key) {
      if (!zoneMap.has(key)) zoneMap.set(key, []);
      zoneMap.get(key).push(n);
    }
  }
  const slides = [];
  if (nodes.length) {
    slides.push({ title: state.doc.title || 'Overview', nodes: nodes.filter((n) => n.diff?.state !== 'deleted') });
  }
  for (const [title, list] of zoneMap) {
    if (list.length) slides.push({ title, nodes: list });
  }
  return slides;
}

function getSlideCamera(targetNodes) {
  const b = getDocumentBounds({ nodes: targetNodes }, 56);
  const availW = Math.max(240, innerWidth - 88);
  const availH = Math.max(200, innerHeight - 120);
  const zoom = Math.max(0.15, Math.min(1.5, Math.min(availW / b.w, availH / b.h)));
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 + 12 / zoom, zoom };
}

function updatePresentUI() {
  if (!presentMeta) return;
  const total = Math.max(1, state.slides.length);
  const curr = Math.min(total, state.slideIndex + 1);
  const title = state.slides[state.slideIndex]?.title;
  presentMeta.textContent = title ? `Slide ${curr} / ${total} · ${title.slice(0, 28)}` : `Slide ${curr} / ${total}`;
}

function goToSlide(idx, instant = false) {
  if (!state.slides.length) return;
  const next = ((idx % state.slides.length) + state.slides.length) % state.slides.length;
  state.slideIndex = next;
  const cam = getSlideCamera(state.slides[next].nodes);
  if (instant) {
    state.camera = cam;
    document.getElementById('zoom-val').textContent = `${Math.round(cam.zoom * 100)}%`;
    requestRender();
  } else {
    glideCameraTo(cam, 520);
  }
  updatePresentUI();
}

function enterPresentation() {
  const slides = collectPresentationSlides();
  if (!slides.length) return toast('Nothing to present — add shapes or frames first');
  stopReplay();
  hideReviewCard();
  closeContextMenu();
  state.slides = slides;
  state.slideIndex = 0;
  state.presenting = true;
  state.selectedIds.clear();
  state.selectedEdgeId = null;
  document.body.classList.add('presenting');
  presentBar?.classList.remove('hidden');
  goToSlide(0, false);
  toast(`Presentation Mode (${slides.length} slide${slides.length === 1 ? '' : 's'}) · Esc to exit`);
}

function exitPresentation() {
  if (!state.presenting) return;
  state.presenting = false;
  document.body.classList.remove('presenting');
  presentBar?.classList.add('hidden');
  fitBoard();
}

presentBtn?.addEventListener('click', enterPresentation);
document.getElementById('present-prev')?.addEventListener('click', () => goToSlide(state.slideIndex - 1));
document.getElementById('present-next')?.addEventListener('click', () => goToSlide(state.slideIndex + 1));
document.getElementById('present-exit')?.addEventListener('click', exitPresentation);

// Inspector Sync & Actions
function setInspectorOpen(open) {
  inspector.classList.toggle('hidden', !open);
  inspectorToggle?.setAttribute('aria-pressed', String(open));
}

inspectorToggle?.addEventListener('click', () => {
  state.inspectorPinned = inspector.classList.contains('hidden');
  setInspectorOpen(state.inspectorPinned);
  requestRender();
});

function syncInspector() {
  studio?.refreshSuggestions();
  const selNodes = getSelectedNodes();
  const selEdge = state.selectedEdgeId ? state.doc.edges.find((e) => e.id === state.selectedEdgeId) : null;
  edgeProps?.classList.toggle('hidden', !selEdge);

  const srcStyle = selNodes.length
    ? { ...state.defaultStyle, ...(selNodes[0].style || {}) }
    : selEdge
      ? { ...state.defaultStyle, ...(selEdge.style || {}) }
      : state.defaultStyle;

  document.querySelectorAll('#stroke-swatches .swatch').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.color?.toLowerCase() === (srcStyle.stroke || '').toLowerCase()));
  });
  document.querySelectorAll('#bg-swatches .swatch').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.color?.toLowerCase() === (srcStyle.fill || '').toLowerCase()));
  });

  if (/^#[0-9a-f]{6}$/i.test(srcStyle.stroke || '')) document.getElementById('stroke-custom').value = srcStyle.stroke;
  if (/^#[0-9a-f]{6}$/i.test(srcStyle.fill || '')) document.getElementById('bg-custom').value = srcStyle.fill;

  document.querySelectorAll('.seg-row[data-prop]').forEach((row) => {
    const prop = row.dataset.prop;
    const val = String(srcStyle[prop] ?? (prop === 'textAlign' ? 'center' : ''));
    row.querySelectorAll('.seg-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === val)));
  });

  const fs = srcStyle.fontSize || 18;
  document.getElementById('fontsize-slider').value = String(fs);
  document.getElementById('fontsize-val').textContent = `${fs}px`;

  const op = srcStyle.opacity ?? 100;
  document.getElementById('opacity-slider').value = String(op);
  document.getElementById('opacity-val').textContent = `${op}%`;

  if (selEdge) {
    document.querySelectorAll('.seg-row[data-edge-prop="routing"] .seg-btn').forEach((b) => {
      b.setAttribute('aria-pressed', String((selEdge.routing || 'curved') === b.dataset.value));
    });
    document.getElementById('edge-arrow-start').setAttribute('aria-pressed', String(selEdge.arrowStart === true));
    document.getElementById('edge-arrow-end').setAttribute('aria-pressed', String(selEdge.arrowEnd !== false));
  }

  const lockBtn = document.getElementById('act-lock');
  if (lockBtn) lockBtn.setAttribute('aria-pressed', String(selNodes.length > 0 && selNodes.every((n) => n.locked)));
}

function applyStyleProp(key, val) {
  state.defaultStyle[key] = val;
  const selNodes = getSelectedNodes().filter((n) => !n.locked);
  const selEdge = state.selectedEdgeId ? state.doc.edges.find((e) => e.id === state.selectedEdgeId) : null;
  if (!selNodes.length && !selEdge) { syncInspector(); return; }
  if (!canEdit()) return;
  pushUndo();
  for (const n of selNodes) {
    n.style = { ...(n.style || {}), [key]: val };
  }
  if (selEdge && ['stroke', 'strokeWidth', 'strokeStyle', 'roughness'].includes(key)) {
    selEdge.style = { ...(selEdge.style || {}), [key]: val };
  }
  save(); syncInspector(); requestRender();
}

document.querySelectorAll('#stroke-swatches .swatch').forEach((b) => b.addEventListener('click', () => applyStyleProp('stroke', b.dataset.color)));
document.getElementById('stroke-custom')?.addEventListener('input', (e) => applyStyleProp('stroke', e.target.value));
document.querySelectorAll('#bg-swatches .swatch').forEach((b) => b.addEventListener('click', () => applyStyleProp('fill', b.dataset.color)));
document.getElementById('bg-custom')?.addEventListener('input', (e) => applyStyleProp('fill', e.target.value));

document.querySelectorAll('.seg-row[data-prop]').forEach((row) => {
  const prop = row.dataset.prop;
  row.querySelectorAll('.seg-btn').forEach((b) => {
    b.addEventListener('click', () => {
      const raw = b.dataset.value;
      const val = prop === 'strokeWidth' || prop === 'roughness' ? Number(raw) : raw;
      applyStyleProp(prop, val);
    });
  });
});

document.getElementById('fontsize-slider')?.addEventListener('input', (e) => {
  const val = Number(e.target.value);
  document.getElementById('fontsize-val').textContent = `${val}px`;
  applyStyleProp('fontSize', val);
});
document.getElementById('opacity-slider')?.addEventListener('input', (e) => {
  const val = Number(e.target.value);
  document.getElementById('opacity-val').textContent = `${val}%`;
  applyStyleProp('opacity', val);
});

// Edge props
document.querySelectorAll('.seg-row[data-edge-prop="routing"] .seg-btn').forEach((b) => {
  b.addEventListener('click', () => {
    const edge = state.doc.edges.find((e) => e.id === state.selectedEdgeId);
    if (!edge || !canEdit()) return;
    pushUndo();
    edge.routing = b.dataset.value;
    save(); syncInspector(); requestRender();
  });
});
document.getElementById('edge-arrow-start')?.addEventListener('click', () => {
  const edge = state.doc.edges.find((e) => e.id === state.selectedEdgeId);
  if (!edge || !canEdit()) return;
  pushUndo();
  edge.arrowStart = edge.arrowStart === true ? undefined : true;
  save(); syncInspector(); requestRender();
});
document.getElementById('edge-arrow-end')?.addEventListener('click', () => {
  const edge = state.doc.edges.find((e) => e.id === state.selectedEdgeId);
  if (!edge || !canEdit()) return;
  pushUndo();
  edge.arrowEnd = edge.arrowEnd === false ? undefined : false;
  save(); syncInspector(); requestRender();
});

// Core Editing Actions (shared by Context Menu, Inspector, Shortcuts & Command Palette)
function selectAll() {
  state.selectedIds = new Set(state.doc.nodes.map((n) => n.id));
  state.selectedEdgeId = null;
  hideReviewCard();
  syncInspector();
  requestRender();
  toast(`Selected ${state.selectedIds.size} elements`);
}

function deleteSelected() {
  if (!canEdit()) return;
  if (state.selectedEdgeId) {
    pushUndo();
    state.doc.edges = state.doc.edges.filter((e) => e.id !== state.selectedEdgeId);
    state.selectedEdgeId = null;
    save(); updateUI(); syncInspector(); requestRender();
    toast('Connector deleted');
    return;
  }
  const removable = getSelectedNodes().filter((n) => !n.locked);
  if (!removable.length) {
    if (state.selectedIds.size) toast('Selection is locked — unlock first');
    return;
  }
  pushUndo();
  const remIds = new Set(removable.map((n) => n.id));
  state.doc.nodes = state.doc.nodes.filter((n) => !remIds.has(n.id));
  state.doc.edges = state.doc.edges.filter((ed) => !remIds.has(ed.from) && !remIds.has(ed.to));
  if (state.edgeFromId && remIds.has(state.edgeFromId)) state.edgeFromId = null;
  state.selectedIds.clear();
  hideReviewCard();
  save(); updateUI(); syncInspector(); requestRender();
  toast(`Deleted ${remIds.size} element${remIds.size === 1 ? '' : 's'}`);
}

function copySelected() {
  const nodes = getSelectedNodes();
  if (!nodes.length) return false;
  const ids = new Set(nodes.map((n) => n.id));
  const edges = state.doc.edges.filter((e) => ids.has(e.from) && ids.has(e.to));
  state.clipboard = { nodes: structuredClone(nodes), edges: structuredClone(edges) };
  try {
    navigator.clipboard?.writeText?.(JSON.stringify({ app: 'zeltra-clipboard', ...state.clipboard })).catch(() => {});
  } catch {}
  toast(`Copied ${nodes.length} element${nodes.length === 1 ? '' : 's'}`);
  return true;
}

function cutSelected() {
  if (!canEdit()) return;
  if (copySelected()) deleteSelected();
}

function pasteClipboard(targetWorld = null) {
  if (!canEdit()) return;
  const { nodes, edges } = state.clipboard;
  if (!nodes.length) return toast('Clipboard is empty');
  pushUndo();
  const sb = getSelectionBounds(nodes);
  const dx = targetWorld && sb ? targetWorld.x - (sb.x + sb.w / 2) : 32;
  const dy = targetWorld && sb ? targetWorld.y - (sb.y + sb.h / 2) : 32;
  const idMap = new Map();
  const groupMap = new Map();
  const pastedNodes = nodes.map((n) => {
    const newId = generateId('node');
    idMap.set(n.id, newId);
    let newGroup;
    if (n.groupId) {
      if (!groupMap.has(n.groupId)) groupMap.set(n.groupId, generateId('grp'));
      newGroup = groupMap.get(n.groupId);
    }
    return createNode({
      ...structuredClone(n),
      id: newId,
      workflow: undefined, // copied cards are visuals, not duplicate live task IDs
      groupId: newGroup,
      locked: false,
      x: snap(n.x + dx),
      y: snap(n.y + dy),
      seed: Math.floor(Math.random() * 1_000_000),
      diff: { state: 'committed', proposedBy: null, reason: null, diffGroupId: null, previous: null },
    });
  });
  const pastedEdges = edges
    .filter((e) => idMap.has(e.from) && idMap.has(e.to))
    .map((e) => createEdge({
      ...structuredClone(e),
      id: generateId('edge'),
      from: idMap.get(e.from),
      to: idMap.get(e.to),
      diff: { state: 'committed', proposedBy: null, reason: null, diffGroupId: null, previous: null },
    }));

  state.doc.nodes.push(...pastedNodes);
  state.doc.edges.push(...pastedEdges);
  state.selectedIds = new Set(pastedNodes.map((n) => n.id));
  state.selectedEdgeId = null;
  save(); updateUI(); syncInspector(); requestRender();
  toast(`Pasted ${pastedNodes.length} element${pastedNodes.length === 1 ? '' : 's'}`);
}

function duplicateSelected() {
  if (!canEdit()) return;
  if (copySelected()) pasteClipboard(null);
}

function reorderLayer(mode) {
  if (!canEdit() || !state.selectedIds.size) return;
  pushUndo();
  const arr = state.doc.nodes;
  if (mode === 'front') {
    state.doc.nodes = [...arr.filter((n) => !state.selectedIds.has(n.id)), ...arr.filter((n) => state.selectedIds.has(n.id))];
  } else if (mode === 'back') {
    state.doc.nodes = [...arr.filter((n) => state.selectedIds.has(n.id)), ...arr.filter((n) => !state.selectedIds.has(n.id))];
  } else if (mode === 'up') {
    for (let i = arr.length - 2; i >= 0; i--) {
      if (state.selectedIds.has(arr[i].id) && !state.selectedIds.has(arr[i + 1].id)) {
        [arr[i], arr[i + 1]] = [arr[i + 1], arr[i]];
      }
    }
  } else if (mode === 'down') {
    for (let i = 1; i < arr.length; i++) {
      if (state.selectedIds.has(arr[i].id) && !state.selectedIds.has(arr[i - 1].id)) {
        [arr[i], arr[i - 1]] = [arr[i - 1], arr[i]];
      }
    }
  }
  save(); requestRender();
}

function groupSelected() {
  if (!canEdit()) return;
  const sel = getSelectedNodes();
  if (sel.length < 2) return toast('Select 2+ elements to group');
  pushUndo();
  const gid = generateId('grp');
  sel.forEach((n) => (n.groupId = gid));
  save(); requestRender();
  toast(`Grouped ${sel.length} elements`);
}

function ungroupSelected() {
  if (!canEdit()) return;
  const sel = getSelectedNodes().filter((n) => n.groupId);
  if (!sel.length) return;
  pushUndo();
  sel.forEach((n) => delete n.groupId);
  save(); requestRender();
  toast('Ungrouped selection');
}

function toggleLockSelected() {
  if (!canEdit()) return;
  const sel = getSelectedNodes();
  if (!sel.length) return;
  pushUndo();
  const next = !sel.every((n) => n.locked);
  sel.forEach((n) => {
    if (next) n.locked = true;
    else delete n.locked;
  });
  save(); syncInspector(); requestRender();
  toast(next ? 'Locked selection' : 'Unlocked selection');
}

function alignSelected(axis) {
  if (!canEdit()) return;
  const sel = getSelectedNodes().filter((n) => !n.locked);
  if (sel.length < 2) return toast('Select 2+ unlocked elements to align');
  const sb = getSelectionBounds(sel);
  if (!sb) return;
  pushUndo();
  for (const n of sel) {
    if (axis === 'left') n.x = sb.x;
    else if (axis === 'right') n.x = sb.x + sb.w - n.w;
    else if (axis === 'center') n.x = sb.x + (sb.w - n.w) / 2;
    else if (axis === 'top') n.y = sb.y;
    else if (axis === 'bottom') n.y = sb.y + sb.h - n.h;
    else if (axis === 'middle') n.y = sb.y + (sb.h - n.h) / 2;
  }
  save(); requestRender();
  toast(`Aligned ${axis}`);
}

function distributeSelected(axis = 'h') {
  if (!canEdit()) return;
  const sel = getSelectedNodes().filter((n) => !n.locked);
  if (sel.length < 3) return toast('Select 3+ unlocked elements to distribute');
  pushUndo();
  if (axis === 'h') {
    const sorted = [...sel].sort((a, b) => a.x - b.x);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const totalW = sorted.reduce((acc, n) => acc + n.w, 0);
    const span = (last.x + last.w) - first.x;
    const gap = (span - totalW) / (sorted.length - 1);
    let cursor = first.x;
    for (const n of sorted) {
      n.x = cursor;
      cursor += n.w + gap;
    }
  } else {
    const sorted = [...sel].sort((a, b) => a.y - b.y);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const totalH = sorted.reduce((acc, n) => acc + n.h, 0);
    const span = (last.y + last.h) - first.y;
    const gap = (span - totalH) / (sorted.length - 1);
    let cursor = first.y;
    for (const n of sorted) {
      n.y = cursor;
      cursor += n.h + gap;
    }
  }
  save(); requestRender();
  toast(axis === 'h' ? 'Distributed horizontally' : 'Distributed vertically');
}

async function copyPNGToClipboard() {
  try {
    const dataURL = exportToPNG(state.doc, { isDark: isDark(), withBackground: true });
    const blob = await (await fetch(dataURL)).blob();
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    toast('Copied board image to clipboard!');
  } catch {
    toast('Clipboard image copy blocked — use Export → PNG instead');
  }
}

// Wire Inspector buttons
document.getElementById('align-left')?.addEventListener('click', () => alignSelected('left'));
document.getElementById('align-center')?.addEventListener('click', () => alignSelected('center'));
document.getElementById('align-right')?.addEventListener('click', () => alignSelected('right'));
document.getElementById('align-top')?.addEventListener('click', () => alignSelected('top'));
document.getElementById('align-middle')?.addEventListener('click', () => alignSelected('middle'));
document.getElementById('align-bottom')?.addEventListener('click', () => alignSelected('bottom'));

document.getElementById('act-back')?.addEventListener('click', () => reorderLayer('back'));
document.getElementById('act-down')?.addEventListener('click', () => reorderLayer('down'));
document.getElementById('act-up')?.addEventListener('click', () => reorderLayer('up'));
document.getElementById('act-front')?.addEventListener('click', () => reorderLayer('front'));
document.getElementById('act-group')?.addEventListener('click', () => {
  const sel = getSelectedNodes();
  if (sel.length && sel.every((n) => n.groupId)) ungroupSelected();
  else groupSelected();
});
document.getElementById('act-lock')?.addEventListener('click', toggleLockSelected);
document.getElementById('act-dup')?.addEventListener('click', duplicateSelected);
document.getElementById('act-del')?.addEventListener('click', deleteSelected);

// Image Insertion (File Picker, Drag-Drop & Clipboard Paste!)
function insertImageDataURL(dataUrl, label = 'Image', posWorld = null) {
  if (!canEdit()) return;
  if (!/^data:image\/(?:png|jpeg|jpg|gif|webp);base64,/i.test(dataUrl)) {
    return toast('Only PNG, JPEG, GIF, or WebP images are supported');
  }
  if (dataUrl.length > 5_400_000) return toast('Image exceeds 4 MB safe limit');
  const img = new Image();
  img.onload = () => {
    const maxW = 420;
    const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
    const w = Math.max(48, Math.round(img.naturalWidth * scale));
    const h = Math.max(48, Math.round(img.naturalHeight * scale));
    const center = posWorld || state.camera;
    pushUndo();
    const node = createNode({
      kind: 'image',
      x: snap(center.x - w / 2),
      y: snap(center.y - h / 2),
      w,
      h,
      label,
      src: dataUrl,
      style: { stroke: '#64748b', strokeWidth: 1, fill: 'transparent' },
    });
    state.doc.nodes.push(node);
    state.selectedIds = new Set([node.id]);
    state.selectedEdgeId = null;
    save(); updateUI(); syncInspector(); requestRender();
    toast('Image added!');
  };
  img.onerror = () => toast('Could not load image');
  img.src = dataUrl;
}

function readAndInsertImageFile(file, posWorld = null) {
  if (!file || !/^image\/(?:png|jpeg|jpg|gif|webp)$/i.test(file.type)) {
    return toast('Unsupported image type (use PNG, JPG, GIF, or WebP)');
  }
  if (file.size > 3.8 * 1024 * 1024) return toast('Image exceeds 3.8 MB limit');
  const reader = new FileReader();
  reader.onload = () => insertImageDataURL(String(reader.result), file.name, posWorld);
  reader.readAsDataURL(file);
}

imageInput?.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) readAndInsertImageFile(file, state.lastPointerWorld);
  e.target.value = '';
});

viewport.addEventListener('dragover', (e) => e.preventDefault());
viewport.addEventListener('drop', async (e) => {
  const componentId=e.dataTransfer?.getData('application/x-zeltra-component');
  if(componentId){e.preventDefault();const component=studio?.drag(componentId);if(component)insertStudioComponent(component,screenToWorld(e.clientX,e.clientY));return;}
  e.preventDefault();
  const file = e.dataTransfer?.files?.[0];
  if (!file) return;
  const pt = screenToWorld(e.clientX, e.clientY);
  if (/^image\//i.test(file.type)) {
    readAndInsertImageFile(file, pt);
  } else if (/\.(json|mmd|mermaid|excalidraw)$/i.test(file.name)) {
    await importDiagramFile(file);
  }
});

addEventListener('paste', (e) => {
  if (document.activeElement?.matches('input, textarea') || state.editingTarget) return;
  const items = [...(e.clipboardData?.items || [])];
  const imgItem = items.find((it) => /^image\/(?:png|jpeg|gif|webp)$/i.test(it.type));
  if (imgItem) {
    e.preventDefault();
    readAndInsertImageFile(imgItem.getAsFile(), state.lastPointerWorld);
    return;
  }
  const text = e.clipboardData?.getData('text/plain');
  if (text && text.includes('"zeltra-clipboard"')) {
    e.preventDefault();
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed.nodes)) {
        state.clipboard = { nodes: parsed.nodes, edges: parsed.edges || [] };
        pasteClipboard(state.lastPointerWorld);
      }
    } catch {}
    return;
  }
  if (state.clipboard.nodes.length) {
    e.preventDefault();
    pasteClipboard(state.lastPointerWorld);
  }
});

// Right-Click Native Context Menu (Modern Web Guidance Popover + Anchor Positioning)
function closeContextMenu() {
  try { contextMenu?.hidePopover(); } catch {}
}

function openContextMenu(clientX, clientY) {
  if (!contextMenu) return;
  closeContextMenu();
  const worldPt = screenToWorld(clientX, clientY);
  state.lastPointerWorld = worldPt;

  const hit = findNodeAt(worldPt);
  const edgeHit = !hit ? findEdgeAt(worldPt) : null;
  if (hit && !state.selectedIds.has(hit.id)) {
    state.selectedIds = expandSelectionWithGroups([hit.id]);
    state.selectedEdgeId = null;
    syncInspector();
    requestRender();
  } else if (edgeHit) {
    state.selectedIds.clear();
    state.selectedEdgeId = edgeHit.id;
    syncInspector();
    requestRender();
  }

  const mw = 232;
  const mh = 430;
  const x = Math.max(8, Math.min(innerWidth - mw, clientX));
  const y = Math.max(8, Math.min(innerHeight - Math.min(mh, innerHeight - 20), clientY));

  if (CSS.supports('anchor-name: --a') && contextAnchor) {
    contextAnchor.style.left = `${x}px`;
    contextAnchor.style.top = `${y}px`;
    try { contextMenu.showPopover({ source: contextAnchor }); } catch { contextMenu.showPopover(); }
  } else {
    contextMenu.style.left = `${x}px`;
    contextMenu.style.top = `${y}px`;
    contextMenu.showPopover();
  }
}

canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  openContextMenu(e.clientX, e.clientY);
});

contextMenu?.querySelectorAll('[data-ctx]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const act = btn.dataset.ctx;
    closeContextMenu();
    if (act === 'cut') cutSelected();
    else if (act === 'copy') copySelected();
    else if (act === 'paste') pasteClipboard(state.lastPointerWorld);
    else if (act === 'copy-png') copyPNGToClipboard();
    else if (act === 'duplicate') duplicateSelected();
    else if (act === 'bring-front') reorderLayer('front');
    else if (act === 'bring-forward') reorderLayer('up');
    else if (act === 'send-backward') reorderLayer('down');
    else if (act === 'send-back') reorderLayer('back');
    else if (act === 'group') groupSelected();
    else if (act === 'ungroup') ungroupSelected();
    else if (act === 'distribute-h') distributeSelected('h');
    else if (act === 'distribute-v') distributeSelected('v');
    else if (act === 'lock') toggleLockSelected();
    else if (act === 'insert-image') imageInput?.click();
    else if (act === 'select-all') selectAll();
    else if (act === 'fit') fitBoard();
    else if (act === 'delete') deleteSelected();
  });
});

// UI Update
function updateUI() {
  const planCount=state.doc.nodes.filter(n=>n.workflow?.type==='plan'&&n.workflow.planId===n.id).length;
  const planBtn=document.getElementById('studio-workspace');if(planBtn){planBtn.title=planCount?planCount+' project plan'+(planCount===1?'':'s')+' · focus on canvas':'No project plans on canvas yet';planBtn.setAttribute('aria-label',planBtn.title);}
  const boardName=document.getElementById('studio-board-name'),boardMeta=document.getElementById('studio-board-meta');
  if(boardName)boardName.textContent=state.doc.title;
  const syncLabel=sync.conflict?'Sync conflict':(sync.ready&&state.ws?.readyState===WebSocket.OPEN)?'Live synced':'Local workspace';
  if(boardMeta)boardMeta.textContent=state.doc.nodes.length+' elements · '+state.doc.edges.length+' connections · '+syncLabel;
  updateActiveAgentsPill();
  studio?.refreshSuggestions();
  const stats = countDiffStats(state.doc);
  document.getElementById('diff-bar').classList.toggle('hidden', stats.total === 0);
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
    const ag = state.doc.agents.find((a) => a.id === h.agentId) || { role: h.agentId?.startsWith('agent:')?h.agentId.slice(6):'Human', color: '#64748b' };
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `step-card${curr === h.step ? ' active' : ''}`;
    btn.innerHTML = `<div class="step-top"><span class="step-agent"><i style="background:${escapeHTML(ag.color)}"></i>${escapeHTML(ag.role)}</span><span>#${h.step}</span></div><div class="step-reason">${escapeHTML(h.reason || h.action)}</div>`;
    btn.addEventListener('click', () => {
      stopReplay();
      state.replayStep = h.step === total ? null : h.step;
      updateUI(); requestRender();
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
        if (!canEdit()) return;
        pushUndo();
        resolveItemDiff(state.doc, b.dataset.id, b.dataset.act);
        hideReviewCard(); save(); updateUI(); requestRender();
        toast(b.dataset.act === 'accept' ? 'Change accepted!' : 'Change rejected');
      });
    });
    diffList.appendChild(card);
  }

  if (!sideDrawer.classList.contains('hidden')) {
    document.getElementById('json-input').value = JSON.stringify(state.doc, null, 2);
  }
  syncInspector();
}

function showReviewCardForNode(node) {
  if (!node || !node.diff || node.diff.state === 'committed' || state.replayStep !== null) return hideReviewCard();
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
  if (!canEdit()) return;
  const id = reviewCard.dataset.targetId;
  if (id) { pushUndo(); if (resolveItemDiff(state.doc, id, 'accept')) { hideReviewCard(); save(); updateUI(); requestRender(); toast('Change accepted!'); } }
});
document.getElementById('review-reject').addEventListener('click', () => {
  if (!canEdit()) return;
  const id = reviewCard.dataset.targetId;
  if (id) { pushUndo(); if (resolveItemDiff(state.doc, id, 'reject')) { hideReviewCard(); save(); updateUI(); requestRender(); toast('Change rejected'); } }
});
const AUTO_ACCEPT_KEY = 'zeltra-auto-accept-ai';
let autoAcceptAI = (() => {
  try { return localStorage.getItem(AUTO_ACCEPT_KEY) === '1'; } catch { return false; }
})();

function updateAutoAcceptUI() {
  const btn = document.getElementById('btn-auto-accept');
  const menuState = document.getElementById('menu-auto-accept-state');
  if (btn) {
    btn.setAttribute('aria-pressed', String(autoAcceptAI));
    btn.textContent = autoAcceptAI ? 'Auto: ON' : 'Auto';
  }
  if (menuState) menuState.textContent = autoAcceptAI ? 'ON' : 'OFF';
}

const autoAcceptDialog = document.getElementById('auto-accept-dialog');

function applyAutoAcceptPending() {
  autoAcceptAI = true;
  try { localStorage.setItem(AUTO_ACCEPT_KEY, '1'); } catch {}
  updateAutoAcceptUI();
  const stats = countDiffStats(state.doc);
  if (stats.total > 0) {
    pushUndo();
    const count = resolveAllDiffs(state.doc, 'accept');
    hideReviewCard(); save(); updateUI(); requestRender();
    toast(`Auto-Accept ON · Accepted ${count} change${count === 1 ? '' : 's'} (Ctrl+Z to undo)`);
    return;
  }
  toast('Auto-Accept AI ON — direct draws with no preview overlays');
}

function toggleAutoAcceptAI(force) {
  const target = typeof force === 'boolean' ? force : !autoAcceptAI;
  if (!target) {
    autoAcceptAI = false;
    cancelAutoAccept();
    try { localStorage.setItem(AUTO_ACCEPT_KEY, '0'); } catch {}
    updateAutoAcceptUI();
    toast('Auto-Accept AI OFF — PR review required');
    return;
  }
  const stats = countDiffStats(state.doc);
  if (stats.total > 0 && autoAcceptDialog) {
    document.getElementById('confirm-added').textContent = String(stats.added);
    document.getElementById('confirm-mod').textContent = String(stats.modified);
    document.getElementById('confirm-del').textContent = String(stats.deleted);
    document.getElementById('confirm-del-warn')?.classList.toggle('hidden', stats.deleted === 0);
    autoAcceptDialog.returnValue = '';
    autoAcceptDialog.showModal();
    return;
  }
  applyAutoAcceptPending();
}

autoAcceptDialog?.addEventListener('close', () => {
  const decision = autoAcceptDialog.returnValue;
  autoAcceptDialog.returnValue = ''; // Reset so stale values never leak on Esc dismissal.
  if (decision === 'confirm') applyAutoAcceptPending();
});

document.getElementById('btn-auto-accept')?.addEventListener('click', () => toggleAutoAcceptAI());
document.getElementById('menu-auto-accept')?.addEventListener('click', () => { hideMenu(); toggleAutoAcceptAI(); });
updateAutoAcceptUI();

document.getElementById('btn-accept-all').addEventListener('click', () => {
  if (!canEdit()) return;
  pushUndo();
  const n = resolveAllDiffs(state.doc, 'accept');
  hideReviewCard(); save(); updateUI(); requestRender(); toast(`Accepted ${n} changes!`);
});
document.getElementById('btn-reject-all').addEventListener('click', () => {
  if (!canEdit()) return;
  pushUndo();
  const n = resolveAllDiffs(state.doc, 'reject');
  hideReviewCard(); save(); updateUI(); requestRender(); toast(`Rejected ${n} changes`);
});

// Replay Loop
let replayTimer = null;
let replayStepTimer = null;
function syncReplayButtons() {
  tlPlayBtn.textContent = state.playing ? '⏸' : '▶';
  tlPlayBtn.setAttribute('aria-label', state.playing ? 'Pause replay' : 'Play replay');
  if (replayPlayDrawerBtn) replayPlayDrawerBtn.textContent = state.playing ? 'Pause Replay' : 'Play Live Replay';
}
function formatReplaySpeed(v) {
  if (v === 0) return 'Instant';
  const rounded = Math.round(v * 100) / 100;
  return `${Number.isInteger(rounded) ? rounded : rounded.toString()}x`;
}
function setReplaySpeed(next) {
  const num = Number(next);
  const clamped = num === 0 ? 0 : Math.max(0.25, Math.min(10, Number.isFinite(num) ? Math.round(num * 4) / 4 : 1));
  state.speed = clamped;
  const label = formatReplaySpeed(clamped);
  tlSpeedBtn.textContent = label;
  if (tlSpeedSlider) {
    if (clamped > 0) tlSpeedSlider.value = String(clamped);
    tlSpeedSlider.setAttribute('aria-valuetext', label);
  }
}
function startReplay() {
  if (!state.doc.history.length) return;
  stopReplay();
  cancelAnimationFrame(cameraGlideRAF);
  if (state.speed === 0) {
    state.replayStep = null; state.playing = false; syncReplayButtons();
    updateUI(); fitBoard(); return;
  }
  state.playing = true;
  setFollowCamera(true);
  syncReplayButtons();
  let stepIdx = state.replayStep !== null && state.replayStep < state.doc.history.length ? state.replayStep : 0;
  state.trails.clear(); hideReviewCard();
  const replayCursorPos = new Map();
  replayAgents.clear();
  for (const [id,agent] of historicalCursorsAt(stepIdx)) replayAgents.set(id,agent);

  function resolveStepTargetPoint(entry, previewDoc) {
    const nodes = previewDoc?.nodes || [];
    const edges = previewDoc?.edges || [];
    const tid = entry?.targetId;
    if (tid) {
      const n = nodes.find((x) => x.id === tid);
      if (n) return { x: n.x + n.w * 0.55, y: n.y + n.h * 0.45 };
      const e = edges.find((x) => x.id === tid);
      if (e) {
        const a = nodes.find((x) => x.id === e.from);
        const b = nodes.find((x) => x.id === e.to);
        if (a && b) return { x: (a.x + a.w / 2 + b.x + b.w / 2) / 2, y: (a.y + a.h / 2 + b.y + b.h / 2) / 2 };
      }
    }
    const snap = entry?.patch?.after || entry?.patch?.before;
    if (snap && Number.isFinite(snap.x) && Number.isFinite(snap.y)) {
      return { x: snap.x + (Number.isFinite(snap.w) ? snap.w : 180) * 0.55, y: snap.y + (Number.isFinite(snap.h) ? snap.h : 80) * 0.45 };
    }
    return null;
  }

  function ensureCursorPath(entry, previewDoc, agId) {
    if (Array.isArray(entry?.cursorPath) && entry.cursorPath.length >= 2) return entry.cursorPath;
    const end = resolveStepTargetPoint(entry, previewDoc);
    if (!end) return null;
    const prev = replayCursorPos.get(agId) || { x: end.x - 110, y: end.y - 70 };
    const mx = (prev.x + end.x) / 2;
    const my = (prev.y + end.y) / 2 - Math.min(48, Math.hypot(end.x - prev.x, end.y - prev.y) * 0.14);
    return [
      { x: prev.x, y: prev.y, t: 0 },
      { x: mx, y: my, t: 0.5 },
      { x: end.x, y: end.y, t: 1 },
    ];
  }

  function playStep() {
    if (!state.playing) return;
    if (stepIdx >= state.doc.history.length) {
      stopReplay(); state.replayStep = null;
      updateUI(); requestRender();
      if (state.followCamera) glideCameraTo(getFitCamera(), 620);
      toast('Replay complete — back to Live!'); return;
    }
    const entry = state.doc.history[stepIdx];
    const previewDoc = buildStateAtStep(state.doc, stepIdx + 1);
    let ag = replayAgents.get(entry.agentId);
    if (!ag && entry.agentId && entry.agentId !== 'human') {
      ag = historicalAgent(entry.agentId,{x:0,y:0,active:false});
      replayAgents.set(ag.id,ag);
    }
    const activePath = ag ? ensureCursorPath(entry, previewDoc, ag.id) : null;
    const startTime = performance.now();
    let lastFrame = startTime;
    let progress = 0;
    const stepCamBase = getReplayStepCamera(entry, previewDoc);
    function frame(now) {
      if (!state.playing) return;
      if (state.speed === 0) {
        stopReplay(); state.replayStep = null; updateUI(); fitBoard();
        toast('Replay complete — back to Live!'); return;
      }
      const dt = Math.min(80, Math.max(8, now - lastFrame));
      lastFrame = now;
      const liveSpeed = Math.max(0.25, state.speed || 1);
      // Accumulate progress using live slider speed so dragging speeds up or slows down immediately mid-step
      progress = Math.min(1, progress + dt / (720 / liveSpeed));
      const p = progress;
      let cursorPt = null;
      if (ag && activePath?.length) {
        cursorPt = interpolateCursor(activePath, p);
        if (cursorPt) {
          ag.cursor = { x: cursorPt.x, y: cursorPt.y, active: true, ts: Date.now() };
          replayCursorPos.set(ag.id, { x: cursorPt.x, y: cursorPt.y });
          const arr = state.trails.get(ag.id) || [];
          arr.push({ x: cursorPt.x, y: cursorPt.y, ts: Date.now() });
          if (arr.length > 26) arr.shift();
          state.trails.set(ag.id, arr);
        }
      }
      if (state.followCamera) {
        const target = cursorPt ? getReplayStepCamera(entry, previewDoc, cursorPt) : stepCamBase;
        // Scale camera responsiveness smoothly with live playback speed
        const camRate = Math.min(18, Math.max(2.8, 4.8 * Math.pow(liveSpeed, 0.55)));
        const alpha = 1 - Math.exp(-camRate * (dt / 1000));
        lerpCamera(target, alpha);
      }
      requestRender();
      if (p < 1) replayTimer = requestAnimationFrame(frame);
      else {
        stepIdx++; state.replayStep = stepIdx; updateUI(); requestRender();
        const pauseMs = Math.max(12, Math.round(140 / liveSpeed));
        replayStepTimer = setTimeout(playStep, pauseMs);
      }
    }
    replayTimer = requestAnimationFrame(frame);
  }
  playStep();
}

function stopReplay() {
  state.playing = false;
  cancelAnimationFrame(replayTimer);
  replayTimer = null;
  clearTimeout(replayStepTimer);
  replayStepTimer = null;
  replayAgents.clear(); state.trails.clear();
  syncReplayButtons();
}

tlPlayBtn.addEventListener('click', () => (state.playing ? stopReplay() : startReplay()));
tlScrubber.addEventListener('input', () => {
  stopReplay();
  const v = Number(tlScrubber.value);
  state.replayStep = v >= state.doc.history.length ? null : v;
  hideReviewCard(); updateUI();
  if (state.followCamera && v > 0 && v < state.doc.history.length) {
    const entry = state.doc.history[v - 1];
    glideCameraTo(getReplayStepCamera(entry, buildStateAtStep(state.doc, v)), 260);
  } else if (state.followCamera && v >= state.doc.history.length) {
    glideCameraTo(getFitCamera(), 320);
  }
  requestRender();
});
tlSpeedSlider?.addEventListener('input', () => setReplaySpeed(tlSpeedSlider.value));
tlSpeedBtn.addEventListener('click', () => setReplaySpeed(1));
tlSpeedBtn.addEventListener('dblclick', () => {
  setReplaySpeed(state.speed === 0 ? 1 : 0);
  if (state.speed === 0 && state.playing) {
    stopReplay(); state.replayStep = null; updateUI(); fitBoard();
  }
});
tlFollowBtn?.addEventListener('click', () => {
  setFollowCamera(!state.followCamera);
  toast(state.followCamera ? 'Replay Auto-Cam ON' : 'Replay Auto-Cam paused');
});
replayPlayDrawerBtn?.addEventListener('click', () => {
  if (state.playing) { stopReplay(); return; }
  state.replayStep = 0; startReplay();
});
undoBtn?.addEventListener('click', performUndo);
redoBtn?.addEventListener('click', performRedo);
snapBtn?.addEventListener('click', () => {
  state.snapToGrid = !state.snapToGrid;
  snapBtn.setAttribute('aria-pressed', String(state.snapToGrid));
  toast(state.snapToGrid ? 'Snap to grid ON' : 'Snap to grid OFF');
});
document.getElementById('btn-help')?.addEventListener('click', () => helpDialog?.showModal());

// WebM Export
function exportReplayVideo() {
  if (!canvas.captureStream || !window.MediaRecorder) return toast('Video recording not supported in this browser');
  const mimeType = MediaRecorder.isTypeSupported?.('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : MediaRecorder.isTypeSupported?.('video/webm') ? 'video/webm' : '';
  const stream = canvas.captureStream(30);
  let recorder;
  try {
    recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  } catch {
    return toast('Video recording codec not supported in this browser');
  }
  const chunks = [];
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  recorder.onerror = () => toast('Video recording failed');
  recorder.onstop = () => {
    const a = document.createElement('a');
    const url = URL.createObjectURL(new Blob(chunks, { type: mimeType || 'video/webm' }));
    a.href = url;
    a.download = `zeltra-replay-${state.doc.boardId}.webm`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Replay video saved (.webm)!');
  };
  toast('Recording live replay…');
  recorder.start();
  state.replayStep = 0; startReplay();
  const estMs = Math.min(14000, Math.max(2500, state.doc.history.length * (860 / Math.max(0.25, state.speed || 1))));
  setTimeout(() => { if (recorder.state !== 'inactive') recorder.stop(); }, estMs);
}

// Tool Switching
function setTool(tool) {
  if (tool === 'image') {
    imageInput?.click();
    return;
  }
  state.tool = tool;
  state.edgeFromId = null;
  viewport.dataset.tool = state.spacePressed ? 'hand' : tool;
  document.querySelectorAll('#main-toolbar .tool-btn').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.tool === tool));
  });
  requestRender();
}
document.querySelectorAll('#main-toolbar .tool-btn').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));

// Smart Hit Testing (foreground nodes first, frames via header/border, then edges)
function findNodeAt(pt) {
  const tol = 6 / state.camera.zoom;
  for (let i = state.doc.nodes.length - 1; i >= 0; i--) {
    const n = state.doc.nodes[i];
    if (n.kind !== 'frame' && hitTestNode(n, pt.x, pt.y, tol)) return n;
  }
  for (let i = state.doc.nodes.length - 1; i >= 0; i--) {
    const n = state.doc.nodes[i];
    if (n.kind === 'frame' && hitTestNode(n, pt.x, pt.y, tol, true)) return n;
  }
  return null;
}

function findEdgeAt(pt) {
  const map = new Map(state.doc.nodes.map((n) => [n.id, n]));
  const tol = 8 / state.camera.zoom;
  for (let i = state.doc.edges.length - 1; i >= 0; i--) {
    if (hitTestEdge(state.doc.edges[i], map, pt.x, pt.y, tol)) return state.doc.edges[i];
  }
  return null;
}

function getResizeHandleHit(pt) {
  if (state.selectedIds.size !== 1) return null;
  const node = getSelectedNodes()[0];
  if (!node || node.locked || node.kind === 'freehand') return null;
  const pad = 6 / state.camera.zoom;
  const box = { x: node.x - pad, y: node.y - pad, w: node.w + pad * 2, h: node.h + pad * 2 };
  const tol = 9 / state.camera.zoom;
  for (const h of getResizeHandles(box)) {
    if (Math.hypot(pt.x - h.x, pt.y - h.y) <= tol) return { node, handle: h };
  }
  return null;
}

// Canvas Pointer Events
canvas.addEventListener('pointerdown', (e) => {
  if (e.button === 2) return; // handled by contextmenu
  if (state.editingTarget) commitInlineEdit();
  const pt = screenToWorld(e.clientX, e.clientY);
  state.lastPointerWorld = pt;

  if (e.button === 1 || state.spacePressed || state.tool === 'hand') {
    if (state.playing && state.followCamera) setFollowCamera(false);
    cancelAnimationFrame(cameraGlideRAF);
    canvas.setPointerCapture(e.pointerId);
    state.interaction = { mode: 'pan', sx: e.clientX, sy: e.clientY, cx: state.camera.x, cy: state.camera.y };
    viewport.classList.add('panning');
    return;
  }

  if (!canEdit()) return;
  canvas.setPointerCapture(e.pointerId);

  if (state.tool === 'circle-edit') {
    state.interaction = { mode: 'circle-edit', pts: [pt] };
    return;
  }

  if (state.tool === 'pen') {
    state.interaction = { mode: 'pen', pts: [pt] };
    return;
  }

  if (state.tool === 'eraser') {
    const hit = findNodeAt(pt);
    if (hit && !hit.locked) {
      pushUndo();
      state.doc.nodes = state.doc.nodes.filter((n) => n.id !== hit.id);
      state.doc.edges = state.doc.edges.filter((ed) => ed.from !== hit.id && ed.to !== hit.id);
      state.selectedIds.delete(hit.id);
      save(); updateUI(); requestRender();
    } else {
      const eh = findEdgeAt(pt);
      if (eh) {
        pushUndo();
        state.doc.edges = state.doc.edges.filter((ed) => ed.id !== eh.id);
        save(); updateUI(); requestRender();
      }
    }
    return;
  }

  if (state.tool === 'edge' || state.tool === 'line') {
    const hit = findNodeAt(pt);
    if (!hit) return;
    if (!state.edgeFromId) {
      state.edgeFromId = hit.id;
      toast(`Click target node to connect from "${hit.label || hit.id}"`);
    } else if (state.edgeFromId !== hit.id) {
      pushUndo();
      const isLine = state.tool === 'line';
      const edge = createEdge({
        from: state.edgeFromId,
        to: hit.id,
        routing: isLine ? 'straight' : 'curved',
        arrowEnd: isLine ? false : true,
        style: { stroke: state.defaultStyle.stroke, strokeWidth: state.defaultStyle.strokeWidth, strokeStyle: state.defaultStyle.strokeStyle },
      });
      state.doc.edges.push(edge);
      state.selectedEdgeId = edge.id;
      state.selectedIds.clear();
      state.edgeFromId = null;
      save(); updateUI(); setTool('select');
    }
    requestRender();
    return;
  }

  if (state.tool === 'select') {
    const hh = getResizeHandleHit(pt);
    if (hh) {
      const n = hh.node;
      state.interaction = { mode: 'resize', id: n.id, handle: hh.handle.id, sx: pt.x, sy: pt.y, orig: { x: n.x, y: n.y, w: n.w, h: n.h }, undoSaved: false };
      return;
    }

    const hit = findNodeAt(pt);
    if (hit) {
      const nextSet = e.shiftKey
        ? (() => {
            const s = new Set(state.selectedIds);
            if (s.has(hit.id)) s.delete(hit.id);
            else s.add(hit.id);
            return expandSelectionWithGroups(s);
          })()
        : state.selectedIds.has(hit.id)
          ? state.selectedIds
          : expandSelectionWithGroups([hit.id]);

      state.selectedIds = nextSet;
      state.selectedEdgeId = null;

      const movable = getSelectedNodes().filter((n) => !n.locked);
      if (movable.length) {
        state.interaction = {
          mode: 'drag',
          sx: pt.x,
          sy: pt.y,
          origins: movable.map((n) => ({ id: n.id, x: n.x, y: n.y })),
          moved: false,
          undoSaved: false,
        };
      }
      showReviewCardForNode(state.selectedIds.size === 1 ? hit : null);
      syncInspector();
      requestRender();
      return;
    }

    const edgeHit = findEdgeAt(pt);
    if (edgeHit) {
      state.selectedIds.clear();
      state.selectedEdgeId = edgeHit.id;
      hideReviewCard();
      syncInspector();
      requestRender();
      return;
    }

    if (!e.shiftKey) state.selectedIds.clear();
    state.selectedEdgeId = null;
    hideReviewCard();
    syncInspector();
    state.interaction = { mode: 'marquee', sx: pt.x, sy: pt.y, cx: pt.x, cy: pt.y };
    requestRender();
    return;
  }

  // Create Shape / Sticky / Frame / Text
  pushUndo();
  const isText = state.tool === 'text';
  const node = createNode({
    kind: state.tool,
    x: snap(pt.x),
    y: snap(pt.y),
    w: isText ? 160 : state.tool === 'sticky' ? 185 : state.tool === 'frame' ? 320 : 170,
    h: isText ? 40 : state.tool === 'sticky' ? 128 : state.tool === 'frame' ? 210 : 84,
    label: isText ? '' : state.tool === 'sticky' ? 'Sticky note' : state.tool === 'frame' ? 'Frame' : state.tool.toUpperCase(),
    style: {
      stroke: state.defaultStyle.stroke,
      fill: state.tool === 'sticky' ? '#fef08a' : state.tool === 'frame' ? 'rgba(99,102,241,0.06)' : isText ? 'transparent' : state.defaultStyle.fill,
      fillStyle: state.defaultStyle.fillStyle,
      strokeWidth: state.defaultStyle.strokeWidth,
      strokeStyle: state.tool === 'frame' ? 'dashed' : state.defaultStyle.strokeStyle,
      roughness: state.defaultStyle.roughness,
      fontStyle: state.defaultStyle.fontStyle,
      fontSize: isText ? Math.max(20, state.defaultStyle.fontSize) : state.defaultStyle.fontSize,
      textAlign: isText ? 'left' : state.defaultStyle.textAlign,
      opacity: state.defaultStyle.opacity,
    },
  });
  state.doc.nodes.push(node);
  state.selectedIds = new Set([node.id]);
  state.selectedEdgeId = null;

  if (isText) {
    save(); updateUI(); setTool('select');
    setTimeout(() => openInlineEditor('node', node), 0);
    return;
  }
  state.interaction = { mode: 'create', id: node.id, sx: snap(pt.x), sy: snap(pt.y), dragged: false };
  requestRender();
});

canvas.addEventListener('pointermove', (e) => {
  const pt = screenToWorld(e.clientX, e.clientY);
  state.lastPointerWorld = pt;
  const inter = state.interaction;

  if (!inter) {
    if (state.tool === 'select' && !state.spacePressed) {
      const hh = getResizeHandleHit(pt);
      viewport.style.cursor = hh ? hh.handle.cursor : (findNodeAt(pt) || findEdgeAt(pt)) ? 'move' : 'default';
    } else {
      viewport.style.cursor = '';
    }
    if (state.edgeFromId) requestRender();
    return;
  }

  if (inter.mode === 'pan') {
    state.camera.x = inter.cx - (e.clientX - inter.sx) / state.camera.zoom;
    state.camera.y = inter.cy - (e.clientY - inter.sy) / state.camera.zoom;
    hideReviewCard();
    requestRender();
  } else if (inter.mode === 'drag') {
    const dx = pt.x - inter.sx;
    const dy = pt.y - inter.sy;
    if (Math.hypot(dx, dy) > 2) {
      if (!inter.undoSaved) { pushUndo(); inter.undoSaved = true; }
      inter.moved = true;
    }
    const draggedNodes = [];
    for (const orig of inter.origins) {
      const n = state.doc.nodes.find((x) => x.id === orig.id);
      if (n) { n.x = snap(orig.x + dx); n.y = snap(orig.y + dy); draggedNodes.push(n); }
    }
    // Smart magnetic alignment guides (hold Alt to temporarily bypass)
    if (!e.altKey && draggedNodes.length) {
      const dragIds = new Set(draggedNodes.map((n) => n.id));
      const dBounds = getSelectionBounds(draggedNodes);
      const siblings = state.doc.nodes.filter((n) => !dragIds.has(n.id) && n.kind !== 'frame' && n.kind !== 'freehand' && n.diff?.state !== 'deleted');
      if (dBounds && siblings.length) {
        const tol = 6 / Math.max(0.15, state.camera.zoom);
        const { snapDx, snapDy, guides } = computeAlignmentGuides(dBounds, siblings, tol);
        if (snapDx !== 0 || snapDy !== 0) {
          for (const n of draggedNodes) { n.x += snapDx; n.y += snapDy; }
        }
        state.alignmentGuides = guides;
      } else {
        state.alignmentGuides = [];
      }
    } else {
      state.alignmentGuides = [];
    }
    if (state.selectedIds.size === 1) {
      const n = getSelectedNodes()[0];
      showReviewCardForNode(n);
    }
    requestRender();
  } else if (inter.mode === 'resize') {
    const n = state.doc.nodes.find((x) => x.id === inter.id);
    if (!n || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return;
    if (!inter.undoSaved) { pushUndo(); inter.undoSaved = true; }
    const dx = pt.x - inter.sx;
    const dy = pt.y - inter.sy;
    const o = inter.orig;
    const h = inter.handle;
    let nx = o.x, ny = o.y, nw = o.w, nh = o.h;
    if (h.includes('e')) nw = Math.max(32, o.w + dx);
    if (h.includes('s')) nh = Math.max(28, o.h + dy);
    if (h.includes('w')) {
      const right = o.x + o.w;
      nw = Math.max(32, o.w - dx);
      nx = right - nw;
    }
    if (h.includes('n')) {
      const bottom = o.y + o.h;
      nh = Math.max(28, o.h - dy);
      ny = bottom - nh;
    }
    if (e.shiftKey && o.w > 0 && o.h > 0) {
      const ratio = o.w / o.h;
      if (Math.abs(dx) >= Math.abs(dy)) {
        nh = Math.max(28, nw / ratio);
        if (h.includes('n')) ny = o.y + o.h - nh;
      } else {
        nw = Math.max(32, nh * ratio);
        if (h.includes('w')) nx = o.x + o.w - nw;
      }
    }
    if (h.includes('w')) {
      const snappedX = snap(nx);
      const right = o.x + o.w;
      if (right - snappedX >= 32) { n.x = snappedX; n.w = right - snappedX; }
    } else {
      n.x = o.x; n.w = Math.max(32, snap(nw));
    }
    if (h.includes('n')) {
      const snappedY = snap(ny);
      const bottom = o.y + o.h;
      if (bottom - snappedY >= 28) { n.y = snappedY; n.h = bottom - snappedY; }
    } else {
      n.y = o.y; n.h = Math.max(28, snap(nh));
    }
    requestRender();
  } else if (inter.mode === 'marquee') {
    inter.cx = pt.x; inter.cy = pt.y;
    const mx = Math.min(inter.sx, inter.cx), my = Math.min(inter.sy, inter.cy);
    const mw = Math.abs(inter.cx - inter.sx), mh = Math.abs(inter.cy - inter.sy);
    const hits = state.doc.nodes
      .filter((n) => n.kind !== 'frame' && n.x + n.w >= mx && n.x <= mx + mw && n.y + n.h >= my && n.y <= my + mh)
      .map((n) => n.id);
    state.selectedIds = expandSelectionWithGroups(hits);
    requestRender();
  } else if (inter.mode === 'create') {
    const n = state.doc.nodes.find((x) => x.id === inter.id);
    if (n && Math.hypot(pt.x - inter.sx, pt.y - inter.sy) > 6) {
      inter.dragged = true;
      n.x = Math.min(inter.sx, snap(pt.x));
      n.y = Math.min(inter.sy, snap(pt.y));
      n.w = Math.max(40, Math.abs(snap(pt.x) - inter.sx));
      n.h = Math.max(36, Math.abs(snap(pt.y) - inter.sy));
      requestRender();
    }
  } else if (inter.mode === 'pen' || inter.mode === 'circle-edit') {
    inter.pts.push(pt);
    requestRender();
  }
});

canvas.addEventListener('pointerup', (e) => {
  try { if (canvas.hasPointerCapture?.(e.pointerId)) canvas.releasePointerCapture(e.pointerId); } catch {}
  const inter = state.interaction;
  state.interaction = null;
  state.alignmentGuides = [];
  viewport.classList.remove('panning');
  if (!inter) return;

  if (inter.mode === 'pen' && inter.pts.length > 1) {
    pushUndo();
    const b = computeFreehandBounds(inter.pts);
    const node = createNode({
      kind: 'freehand',
      x: b.x, y: b.y, w: b.w, h: b.h,
      points: b.points,
      style: { stroke: state.defaultStyle.stroke, strokeWidth: state.defaultStyle.strokeWidth, fill: 'transparent', opacity: state.defaultStyle.opacity },
    });
    state.doc.nodes.push(node);
    save(); updateUI(); requestRender();
    flushSync();
    return;
  }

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
  if (inter.mode === 'resize' && inter.undoSaved) save();
  if (inter.mode === 'create') {
    save(); updateUI(); syncInspector(); setTool('select');
  }
  if (inter.mode === 'marquee') syncInspector();
  flushSync();
});

canvas.addEventListener('pointercancel', (e) => {
  try { if (canvas.hasPointerCapture?.(e.pointerId)) canvas.releasePointerCapture(e.pointerId); } catch {}
  const inter = state.interaction;
  state.interaction = null;
  state.alignmentGuides = [];
  viewport.classList.remove('panning');
  if (inter?.mode === 'create' || inter?.mode === 'drag' || inter?.mode === 'resize') save();
  requestRender(); flushSync();
});

// Inline Text / Label Editor (Nodes & Edges!)
function openInlineEditor(kind, target) {
  if (!target || (kind === 'node' && target.locked)) return;
  const origLabel = target.label || '';
  state.editingTarget = { kind, id: target.id, origLabel, createdEmptyText: kind === 'node' && target.kind === 'text' && !origLabel };
  let sx, sy, w, h;
  if (kind === 'node') {
    const sp = worldToScreen(target.x, target.y);
    sx = sp.x; sy = sp.y;
    w = Math.min(innerWidth - 16, Math.max(150, target.w * state.camera.zoom));
    h = Math.min(innerHeight - 80, Math.max(44, target.h * state.camera.zoom));
  } else {
    const a = state.doc.nodes.find((n) => n.id === target.from);
    const b = state.doc.nodes.find((n) => n.id === target.to);
    const mx = a && b ? (a.x + a.w / 2 + b.x + b.w / 2) / 2 : 0;
    const my = a && b ? (a.y + a.h / 2 + b.y + b.h / 2) / 2 : 0;
    const sp = worldToScreen(mx, my);
    w = 160; h = 38;
    sx = sp.x - w / 2; sy = sp.y - h / 2;
  }
  sx = Math.max(8, Math.min(innerWidth - w - 8, sx));
  sy = Math.max(60, Math.min(innerHeight - h - 8, sy));
  inlineEditor.hidden = false;
  inlineEditor.value = origLabel;
  inlineEditor.style.left = `${sx}px`;
  inlineEditor.style.top = `${sy}px`;
  inlineEditor.style.width = `${w}px`;
  inlineEditor.style.height = `${h}px`;
  inlineEditor.focus();
  inlineEditor.select();
}

function commitInlineEdit() {
  if (!state.editingTarget) return;
  const { kind, id, origLabel, createdEmptyText } = state.editingTarget;
  state.editingTarget = null;
  const val = inlineEditor.value;
  inlineEditor.hidden = true;
  let changed = false;
  if (kind === 'node') {
    const n = state.doc.nodes.find((x) => x.id === id);
    if (n) {
      if (n.kind === 'text' && !val.trim()) {
        state.doc.nodes = state.doc.nodes.filter((x) => x.id !== id);
        state.selectedIds.delete(id);
        changed = !createdEmptyText;
      } else if (val !== origLabel) {
        n.label = val;
        changed = true;
      }
    }
  } else {
    const ed = state.doc.edges.find((x) => x.id === id);
    const next = val.trim();
    if (ed && next !== origLabel.trim()) {
      ed.label = next;
      changed = true;
    }
  }
  if (!changed) {
    if (!createdEmptyText && state.undoStack.length) { state.undoStack.pop(); updateUndoUI(); }
    requestRender();
    return;
  }
  save(); updateUI(); requestRender(); flushSync();
}

canvas.addEventListener('dblclick', (e) => {
  if (!canEdit()) return;
  const pt = screenToWorld(e.clientX, e.clientY);
  const hit = findNodeAt(pt);
  if (hit && hit.kind !== 'freehand' && hit.kind !== 'image') {
    pushUndo();
    openInlineEditor('node', hit);
    return;
  }
  const edgeHit = findEdgeAt(pt);
  if (edgeHit) {
    pushUndo();
    openInlineEditor('edge', edgeHit);
  }
});

inlineEditor.addEventListener('blur', commitInlineEdit);
inlineEditor.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
    e.preventDefault(); inlineEditor.blur();
  }
  e.stopPropagation();
});

// Circle-to-Edit Submission
document.getElementById('circle-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const instruction = document.getElementById('circle-input').value.trim();
  const loop = state.pendingLoop;
  state.pendingLoop = null;
  document.getElementById('circle-dialog').close();
  if (!loop || !instruction) return;
  pushUndo();
  state.doc.spatialPrompts.push({
    id: `sel_${Date.now().toString(36)}`,
    bounds: loop.bounds,
    loopPoints: loop.loopPoints,
    targetIds: loop.targetIds,
    instruction,
    status: 'pending',
    createdAt: Date.now(),
  });
  toast(sync.ready ? 'Circle-to-Edit prompt queued for connected agents' : 'Prompt saved locally; it will sync when connected');
  save(); updateUI(); fitBoard();
});

// Wheel Zoom
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (state.playing && state.followCamera) setFollowCamera(false);
  cancelAnimationFrame(cameraGlideRAF);
  const before = screenToWorld(e.clientX, e.clientY);
  state.camera.zoom = Math.max(0.12, Math.min(4, state.camera.zoom * (e.deltaY < 0 ? 1.09 : 0.92)));
  const after = screenToWorld(e.clientX, e.clientY);
  state.camera.x += before.x - after.x;
  state.camera.y += before.y - after.y;
  document.getElementById('zoom-val').textContent = `${Math.round(state.camera.zoom * 100)}%`;
  hideReviewCard();
  requestRender();
}, { passive: false });

document.getElementById('zoom-in').addEventListener('click', () => { state.camera.zoom = Math.min(4, state.camera.zoom * 1.16); document.getElementById('zoom-val').textContent = `${Math.round(state.camera.zoom * 100)}%`; requestRender(); });
document.getElementById('zoom-out').addEventListener('click', () => { state.camera.zoom = Math.max(0.12, state.camera.zoom / 1.16); document.getElementById('zoom-val').textContent = `${Math.round(state.camera.zoom * 100)}%`; requestRender(); });
document.getElementById('zoom-val').addEventListener('click', () => { state.camera.zoom = 1; document.getElementById('zoom-val').textContent = '100%'; requestRender(); });
document.getElementById('zoom-fit').addEventListener('click', () => fitBoard());
document.getElementById('brand-btn').addEventListener('click', () => fitBoard());

// Drawer Controls
function setDrawer(open) {
  if(open)studio?.close(false);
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

// JSON Console
document.getElementById('btn-apply-json').addEventListener('click', () => {
  try {
    const res = validateDocument(JSON.parse(document.getElementById('json-input').value));
    if (!res.ok) return toast(`Schema error: ${res.errors[0]}`);
    pushUndo();
    state.doc = res.document; state.replayStep = null;
    save(); updateUI(); fitBoard(); toast('Loaded .zeltra.json!');
  } catch (err) { toast(`Invalid JSON: ${err.message}`); }
});
document.getElementById('btn-copy-json').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(JSON.stringify(state.doc, null, 2)); toast('Copied .zeltra.json!'); } catch {}
});

// Theme Toggle
document.getElementById('theme-toggle').addEventListener('click', () => {
  const target = isDark() ? 'light' : 'dark';
  metaScheme.content = target;
  try { localStorage.setItem(THEME_KEY, target); } catch {}
  requestRender(); toast(`Switched to ${target} mode`);
});

// Main Menu + Import / Export
const menu = document.getElementById('main-menu');
const hideMenu = () => { try { menu.hidePopover(); } catch {} };

async function importDiagramFile(f) {
  try {
    if (f.size > 8 * 1024 * 1024) throw Error('File exceeds 8 MiB limit');
    const source = await f.text();
    let doc, warnings = [];
    if (/\.(mmd|mermaid)$/i.test(f.name)) doc = importMermaid(source);
    else {
      const parsed = JSON.parse(source);
      if (parsed?.type === 'excalidraw') { const imported = importExcalidraw(parsed); doc = imported.document; warnings = imported.warnings; }
      else { const res = validateDocument(parsed); if (!res.ok) throw Error(res.errors[0]); doc = res.document; }
    }
    if (warnings.length && !confirm('Some unsupported elements will be omitted:\n' + warnings.slice(0, 8).join('\n') + '\nContinue importing?')) return;
    pushUndo();
    state.doc = doc; state.replayStep = null; save(); updateUI(); fitBoard(); toast('Imported ' + f.name);
  } catch (err) { toast('Import failed: ' + err.message); }
}

document.getElementById('menu-load-demo').addEventListener('click', () => { cancelAutoAccept(); pushUndo(); state.doc = buildShowcaseDocument(); state.selectedIds.clear(); state.selectedEdgeId = null; state.edgeFromId = null; state.replayStep = null; hideReviewCard(); save(); updateUI(); fitBoard(); hideMenu(); });
document.getElementById('menu-new-blank').addEventListener('click', () => { cancelAutoAccept(); pushUndo(); state.doc = createDocument({ title: 'Untitled Board' }); state.selectedIds.clear(); state.selectedEdgeId = null; state.edgeFromId = null; state.replayStep = null; hideReviewCard(); save(); updateUI(); fitBoard(); hideMenu(); });
document.getElementById('menu-insert-image')?.addEventListener('click', () => { hideMenu(); imageInput?.click(); });
document.getElementById('menu-cmd-palette')?.addEventListener('click', () => { hideMenu(); openCommandPalette(); });
document.getElementById('menu-help')?.addEventListener('click', () => { hideMenu(); helpDialog?.showModal(); });
document.getElementById('menu-clear')?.addEventListener('click', () => {
  hideMenu();
  if (!canEdit()) return;
  if (confirm('Clear all nodes and edges from the board? You can Undo with Ctrl+Z.')) {
    cancelAutoAccept(); pushUndo(); state.doc.nodes = []; state.doc.edges = []; state.selectedIds.clear(); state.selectedEdgeId = null; state.edgeFromId = null;
    save(); updateUI(); requestRender(); toast('Board cleared');
  }
});
document.getElementById('menu-toggle-grid').addEventListener('click', () => { state.showGrid = !state.showGrid; requestRender(); hideMenu(); });
document.getElementById('menu-replay-live').addEventListener('click', () => { hideMenu(); state.replayStep = 0; startReplay(); });
document.getElementById('menu-import').addEventListener('click', () => { hideMenu(); document.getElementById('import-input').click(); });
document.getElementById('import-input').addEventListener('change', async (e) => {
  const f = e.target.files?.[0];
  if (f) await importDiagramFile(f);
  e.target.value = '';
});

function download(content, name, mime) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type: mime }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const exportBg = () => document.getElementById('export-bg-check')?.checked ?? true;
const exportDesign=()=>{const theme=document.getElementById('export-theme')?.value||'canvas';return {isDark:theme==='canvas'?isDark():theme==='dark',withBackground:exportBg(),showDiff:document.getElementById('export-diffs')?.checked===true};};
document.getElementById('exp-json').addEventListener('click', () => { download(JSON.stringify(state.doc, null, 2), `${state.doc.boardId}.zeltra.json`, 'application/json'); toast('Exported .zeltra.json'); });
document.getElementById('exp-svg').addEventListener('click', () => { download(exportToSVG(state.doc, exportDesign()), `${state.doc.boardId}.svg`, 'image/svg+xml'); toast('Exported SVG'); });
document.getElementById('exp-png').addEventListener('click', () => { const a = document.createElement('a'); a.href = exportToPNG(state.doc, exportDesign()); a.download = `${state.doc.boardId}.png`; a.click(); toast('Exported PNG (2×)'); });
document.getElementById('exp-credits').addEventListener('click',()=>{download(exportAssetNotices(state.doc),state.doc.boardId+'-asset-credits.txt','text/plain');toast('Exported asset credits');});
document.getElementById('exp-mermaid').addEventListener('click', () => { download(exportMermaid(state.doc), state.doc.boardId + '.mmd', 'text/plain'); toast('Exported Mermaid flowchart'); });
document.getElementById('exp-excalidraw').addEventListener('click', () => { download(JSON.stringify(exportExcalidraw(state.doc), null, 2), state.doc.boardId + '.excalidraw', 'application/json'); toast('Exported Excalidraw scene'); });
document.getElementById('exp-webm').addEventListener('click', () => { document.getElementById('export-dialog').close(); exportReplayVideo(); });
document.getElementById('btn-record-webm').addEventListener('click', exportReplayVideo);

// Command Palette (Ctrl+K / Ctrl+/)
const COMMANDS = [
  {label:'Polish diagram (professional presentation)',run:polishStudioDiagram},
  {label:'Open Component Library (/)',run:()=>studio?.open('components')},
  {label:'Open Template Library',run:()=>studio?.open('templates')},
  {label:'Manage Component Packs',run:()=>studio?.open('packs')},
  {label:'Smart style existing nodes',run:smartStyleBoard},
  {label:'Auto-layout diagram',run:layoutStudioBoard},
  { label: 'Toggle Auto-Accept AI Draws (No Preview Halos)', run: () => toggleAutoAcceptAI() },
  { label: 'Toggle Properties Inspector', run: () => setInspectorOpen(inspector.classList.contains('hidden')) },
  { label: 'Insert Image…', run: () => imageInput?.click() },
  { label: 'Cut Selection (Ctrl+X)', run: cutSelected },
  { label: 'Copy Selection (Ctrl+C)', run: copySelected },
  { label: 'Paste (Ctrl+V)', run: () => pasteClipboard(state.lastPointerWorld) },
  { label: 'Copy Board Image (PNG)', run: copyPNGToClipboard },
  { label: 'Duplicate Selection (Ctrl+D)', run: duplicateSelected },
  { label: 'Select All (Ctrl+A)', run: selectAll },
  { label: 'Group Selection (Ctrl+G)', run: groupSelected },
  { label: 'Ungroup Selection (Ctrl+Shift+G)', run: ungroupSelected },
  { label: 'Lock / Unlock Selection (Ctrl+Shift+L)', run: toggleLockSelected },
  { label: 'Align Left', run: () => alignSelected('left') },
  { label: 'Align Center', run: () => alignSelected('center') },
  { label: 'Align Right', run: () => alignSelected('right') },
  { label: 'Distribute Horizontally (3+ nodes)', run: () => distributeSelected('h') },
  { label: 'Distribute Vertically (3+ nodes)', run: () => distributeSelected('v') },
  { label: 'Keynote Presentation Mode (Shift+P)', run: enterPresentation },
  { label: 'Toggle Live Minimap', run: () => setMinimapEnabled(!state.minimapEnabled) },
  { label: 'Undo (Ctrl+Z)', run: performUndo },
  { label: 'Redo (Ctrl+Y)', run: performRedo },
  { label: 'Zoom to Fit (Shift+1)', run: () => fitBoard() },
  { label: 'Toggle Dark / Light Theme', run: () => document.getElementById('theme-toggle').click() },
  { label: 'Toggle Snap to Grid', run: () => snapBtn?.click() },
  { label: 'Choreography: Microservices Build', run: () => runChoreography('microservices') },
  { label: 'Choreography: AI Pipeline', run: () => runChoreography('ai-pipeline') },
  { label: 'Choreography: PR #42 Sprint', run: () => runChoreography('pr-sprint') },
  { label: 'Export Dialog…', run: () => document.getElementById('export-dialog').showModal() },
  { label: 'Keyboard Shortcuts (?)', run: () => helpDialog?.showModal() },
];

function renderCommandList(query = '') {
  if (!cmdList) return;
  const q = query.trim().toLowerCase();
  const hits = COMMANDS.filter((c) => c.label.toLowerCase().includes(q));
  cmdList.innerHTML = '';
  if (!hits.length) {
    cmdList.innerHTML = '<div class="cmd-empty">No matching commands</div>';
    return;
  }
  hits.forEach((cmd) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cmd-item';
    b.textContent = cmd.label;
    b.addEventListener('click', () => { cmdDialog.close(); cmd.run(); });
    cmdList.appendChild(b);
  });
}

function openCommandPalette() {
  if (!cmdDialog) return;
  cmdInput.value = '';
  renderCommandList('');
  cmdDialog.showModal();
  setTimeout(() => cmdInput.focus(), 0);
}
cmdInput?.addEventListener('input', () => renderCommandList(cmdInput.value));
cmdInput?.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    cmdDialog?.close();
  } else if (e.key === 'Enter') {
    const first = cmdList?.querySelector('.cmd-item, button');
    if (first) {
      e.preventDefault();
      first.click();
    }
  }
});

// Comprehensive Keyboard Shortcuts
addEventListener('keydown', (e) => {
  if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!document.activeElement?.matches('input,textarea,select,[contenteditable=true]')&&!document.querySelector('dialog[open]')){e.preventDefault();studio?.open('components');document.getElementById('component-query')?.focus();return;}
  if (document.activeElement?.matches('input, textarea') || state.editingTarget) return;
  if (state.presenting) {
    const pk = e.key.toLowerCase();
    if (pk === 'escape') { e.preventDefault(); exitPresentation(); return; }
    if (pk === 'arrowright' || pk === ' ' || pk === 'pagedown' || pk === 'enter') { e.preventDefault(); goToSlide(state.slideIndex + 1); return; }
    if (pk === 'arrowleft' || pk === 'pageup') { e.preventDefault(); goToSlide(state.slideIndex - 1); return; }
    if (pk === 'home') { e.preventDefault(); goToSlide(0); return; }
    if (pk === 'end') { e.preventDefault(); goToSlide(state.slides.length - 1); return; }
    return;
  }
  if (e.code === 'Space' && !state.spacePressed) { state.spacePressed = true; viewport.dataset.tool = 'hand'; return; }

  const k = e.key.toLowerCase();
  const mod = e.ctrlKey || e.metaKey;

  if (e.shiftKey && !mod && k === 'p') { e.preventDefault(); enterPresentation(); return; }

  if (mod && (k === 'k' || e.key === '/')) { e.preventDefault(); openCommandPalette(); return; }
  if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) performRedo(); else performUndo(); return; }
  if (mod && k === 'y') { e.preventDefault(); performRedo(); return; }
  if (mod && k === 'a') { e.preventDefault(); selectAll(); return; }
  if (mod && k === 'c') { e.preventDefault(); copySelected(); return; }
  if (mod && k === 'x') { e.preventDefault(); cutSelected(); return; }
  if (mod && k === 'd') { e.preventDefault(); duplicateSelected(); return; }
  if (mod && k === 'g') { e.preventDefault(); if (e.shiftKey) ungroupSelected(); else groupSelected(); return; }
  if (mod && e.shiftKey && k === 'l') { e.preventDefault(); toggleLockSelected(); return; }
  if (mod && e.key === ']') { e.preventDefault(); reorderLayer('front'); return; }
  if (mod && e.key === '[') { e.preventDefault(); reorderLayer('back'); return; }
  if (mod && e.key === '0') { e.preventDefault(); state.camera.zoom = 1; document.getElementById('zoom-val').textContent = '100%'; requestRender(); return; }

  if (!mod && e.key === ']') { reorderLayer('up'); return; }
  if (!mod && e.key === '[') { reorderLayer('down'); return; }
  if (e.shiftKey && (e.key === '!' || e.code === 'Digit1')) { e.preventDefault(); fitBoard(); return; }
  if (e.shiftKey && (e.key === '@' || e.code === 'Digit2')) { e.preventDefault(); fitBoard(getSelectedNodes()); return; }
  if (e.key === '?') { helpDialog?.showModal(); return; }
  if (k === 'escape') { state.selectedIds.clear(); state.selectedEdgeId = null; state.alignmentGuides = []; hideReviewCard(); setTool('select'); syncInspector(); requestRender(); return; }
  if (k === 'delete' || k === 'backspace') { deleteSelected(); return; }

  const map = { v: 'select', h: 'hand', r: 'rectangle', d: 'diamond', o: 'ellipse', b: 'cylinder', n: 'sticky', f: 'frame', a: 'edge', l: 'line', p: 'pen', t: 'text', i: 'image', c: 'circle-edit', e: 'eraser' };
  if (!mod && map[k]) setTool(map[k]);
});
addEventListener('keyup', (e) => { if (e.code === 'Space') { state.spacePressed = false; viewport.dataset.tool = state.tool; } });

// Authoritative Bridge Sync (PR #1 + PR #2 strict compare-and-swap + conservative 3-way merge)
function focusPlan(planId = null) {
  const activeNodes = state.doc.nodes.filter((n) => n.diff?.state !== 'deleted' && n.workflow?.type);
  if (!activeNodes.length) { toast('No project plan on canvas yet — ask an AI agent to propose one'); return false; }
  const normalized = planId ? (planId.startsWith('plan:') ? planId : 'plan:' + planId) : null;
  const scoped = normalized ? activeNodes.filter((n) => n.workflow.planId === normalized) : activeNodes;
  const target = scoped.length ? scoped : activeNodes;
  fitBoard(target);
  const planCount = new Set(target.map((n) => n.workflow.planId)).size;
  toast(planCount === 1 ? 'Focused project plan on canvas' : `Focused ${planCount} project plans on canvas`);
  return true;
}

function cancelAutoAccept() {
  clearTimeout(autoAcceptTimer);
  autoAcceptTimer = null;
}

function scheduleAutoAccept() {
  cancelAutoAccept();
  if (!autoAcceptAI || choreographyActive) return;
  // Small debounce + jitter prevents racing across multiple open windows or mid-stream bursts
  const delay = 220 + Math.floor(Math.random() * 220);
  autoAcceptTimer = setTimeout(() => {
    autoAcceptTimer = null;
    if (!autoAcceptAI || !sync.ready || sync.dirty || sync.pending || sync.conflict || busyEditing() || choreographyActive || state.replayStep !== null) return;
    const stats = countDiffStats(state.doc);
    if (stats.total > 0) {
      pushUndo();
      const accepted = resolveAllDiffs(state.doc, 'accept');
      hideReviewCard(); save({ source: 'auto-accept' }); updateUI(); requestRender();
      toast(`Auto-accepted ${accepted} AI change${accepted === 1 ? '' : 's'} (Ctrl+Z to undo)`);
    }
  }, delay);
}

function applyShared(msg) {
  const check = validateDocument(msg.doc);
  if (!check.ok) throw Error('Invalid shared board');
  stopReplay();
  state.alignmentGuides = [];
  state.doc = check.document; state.replayStep = null; state.selectedIds.clear(); state.selectedEdgeId = null; hideReviewCard();
  if (state.edgeFromId && !state.doc.nodes.some((n) => n.id === state.edgeFromId)) state.edgeFromId = null;
  sync.storeId = msg.storeId; sync.revision = msg.revision; sync.baseDoc = structuredClone(msg.doc); sync.dirty = false; sync.dirtySource = null; sync.pending = null; sync.conflict = null;
  if (countDiffStats(state.doc).total === 0) cancelAutoAccept();
  persistLocal(); updateUI(); requestRender(); setSyncStatus('MCP Live', true);
}

function conflict(msg) {
  if (!busyEditing() && sync.dirtySource === 'auto-accept') {
    // Auto-accept drafts are never precious human edits — adopt authoritative server state immediately
    applyShared(msg);
    return;
  }
  if (!busyEditing() && !sync.conflict && sync.baseDoc && sync.storeId === msg.storeId && msg.revision >= sync.revision) {
    const merged = mergeBoards(sync.baseDoc, state.doc, msg.doc);
    if (merged.ok) {
      stopReplay(); state.replayStep = null;
      state.doc = merged.document; sync.storeId = msg.storeId; sync.revision = msg.revision;
      sync.baseDoc = structuredClone(msg.doc); sync.pending = null; sync.dirty = true; sync.generation++;
      persistLocal(); updateUI(); requestRender(); setSyncStatus('Merged concurrent edits', true);
      queueMicrotask(flushSync); return;
    }
  }
  sync.conflict = msg; sync.dirty = true; sync.pending = null; persistLocal();
  setSyncStatus('Sync conflict', true);
  toast('Shared board changed. Your draft is preserved. Use Menu to download it or choose which board to keep.');
}

function receiveShared(msg) {
  if (typeof msg.storeId !== 'string' || !Number.isSafeInteger(msg.revision) || !validateDocument(msg.doc).ok) return;
  if (sync.ready && sync.storeId === msg.storeId && msg.revision < sync.revision) return;
  const initial = !sync.ready;
  sync.ready = true;
  if (!initial && !sync.dirty && !sync.pending && !sync.conflict && sync.storeId === msg.storeId && msg.revision === sync.revision) {
    setSyncStatus('MCP Live', true);
    return;
  }
  if (sync.conflict) {
    if (!busyEditing() && (sync.dirtySource === 'auto-accept' || JSON.stringify(state.doc) === JSON.stringify(msg.doc))) {
      applyShared(msg);
      return;
    }
    conflict(msg);
    return;
  }
  const own = msg.clientId === sync.clientId && sync.pending?.requestId === msg.requestId;
  if (own) {
    const changed = sync.generation !== sync.pending.generation || busyEditing();
    sync.storeId = msg.storeId; sync.revision = msg.revision; sync.baseDoc = structuredClone(msg.doc); sync.pending = null;
    if (changed) { sync.dirty = true; persistLocal(); flushSync(); }
    else applyShared(msg);
    return;
  }
  if (sync.dirty || sync.pending || busyEditing()) {
    if (!busyEditing() && sync.dirtySource === 'auto-accept') { applyShared(msg); return; }
    if (initial && !busyEditing() && sync.dirtySource === 'legacy' && sync.storeId !== msg.storeId) {
      // Back up pre-v0.4.1 offline draft before auto-syncing so stale sessions never lock out the live board
      try { localStorage.setItem('zeltra.conflict-backup.v1', JSON.stringify({ doc: state.doc, storeId: sync.storeId, revision: sync.revision, savedAt: Date.now() })); } catch {}
      applyShared(msg);
      fitBoard();
      toast('Synced to live board. Previous offline draft backed up.');
      return;
    }
    if (initial && sync.storeId === msg.storeId && sync.revision === msg.revision && !sync.pending) { flushSync(); return; }
    if (!busyEditing() && sameBoardContent(state.doc, msg.doc)) { applyShared(msg); return; }
    conflict(msg); return;
  }
  // Capture prior history length & pending count before applyShared overwrites sync.baseDoc
  const prevHistoryLen = sync.baseDoc?.history?.length ?? state.doc.history.length;
  const prevPending = sync.baseDoc ? countDiffStats(sync.baseDoc).total : 0;
  // Never trap an idle/clean client in conflict when the server restarted with a new storeId
  applyShared(msg);
  if (initial) {
    const targetPlanId = new URLSearchParams(location.search).get('planId');
    if (targetPlanId) focusPlan(targetPlanId);
    else fitBoard();
  }
  if (!initial && autoAcceptAI && !choreographyActive) {
    const nextPending = countDiffStats(state.doc).total;
    const newEntries = state.doc.history.slice(prevHistoryLen);
    const hasNewAgentProposal = newEntries.some((h) => typeof h?.action === 'string' && h.action.startsWith('propose_') && h.agentId !== 'human');
    // Only auto-accept genuinely new AI agent proposals — never re-accept a human Undo/rollback from another window
    if (nextPending > 0 && hasNewAgentProposal && nextPending >= prevPending) scheduleAutoAccept();
    else cancelAutoAccept();
  }
}

function requestAuthoritativeSync() {
  if (state.ws && state.ws.readyState === WebSocket.OPEN) {
    try {
      state.ws.send(JSON.stringify({ type: 'sync_request', requestId: crypto.randomUUID?.() || String(Date.now()) }));
    } catch {
      reconnect(true);
    }
    return;
  }
  sync.retry = 0;
  connectMCP(true);
}

function reconnect(immediate = false) {
  clearTimeout(retryTimer);
  const delay = immediate ? 0 : Math.min(8000, 500 * 2 ** Math.min(sync.retry++, 4));
  retryTimer = setTimeout(() => connectMCP(false), delay);
}

async function connectMCP(force = false) {
  if (!['127.0.0.1', 'localhost'].includes(location.hostname) || !['http:', 'https:'].includes(location.protocol)) return;
  if (!force && state.ws && (state.ws.readyState === WebSocket.CONNECTING || state.ws.readyState === WebSocket.OPEN)) return;
  const generation = ++connectionGeneration;
  if (force && state.ws) {
    const prev = state.ws;
    state.ws = null; sync.ready = false; sync.pending = null; clearPresence();
    try { prev.close(); } catch {}
  }
  try {
    const response = await fetch('/api/session', { cache: 'no-store' });
    if (!response.ok) throw Error('Bridge unavailable');
    const session = await response.json();
    if (generation !== connectionGeneration) return;
    if (session.service !== 'zeltra-bridge-v5' || typeof session.token !== 'string') throw Error('Invalid bridge');
    if(typeof session.version==='string'){window.ZeltraAI.version=session.version;const pill=document.querySelector('.version-pill');if(pill)pill.textContent='v'+session.version;}
    const ws = new WebSocket((location.protocol === 'https:' ? 'wss:' : 'ws:') + '//' + location.host + '/ws?token=' + encodeURIComponent(session.token));
    state.ws = ws;
    ws.onopen = () => {
      if (state.ws !== ws) return;
      sync.retry = 0;
      setSyncStatus('Connecting…');
    };
    ws.onmessage = (event) => {
      if (state.ws !== ws) return;
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'doc_update') {
          if (msg.cursorSnapshot && presence.snapshot(msg.cursorSnapshot)) refreshPresence();
          receiveShared(msg);
        }
        else if (msg.type === 'conflict') {
          if (msg.requestId && sync.pending?.requestId !== msg.requestId) return;
          if (sync.storeId === msg.storeId && msg.revision < sync.revision) return;
          if (!busyEditing() && sync.dirtySource === 'auto-accept') applyShared(msg);
          else conflict(msg);
        } else if (msg.type === 'error') {
          if (msg.requestId && sync.pending?.requestId !== msg.requestId) return;
          sync.pending = null; sync.dirty = true; persistLocal(); setSyncStatus('Sync error', true); toast(msg.error || 'Shared board rejected this draft');
        } else if (msg.type === 'focus_plan') {
          focusPlan(msg.planId || null);
          try { window.focus(); } catch {}
        } else if (msg.type === 'cursor_move') {
          if (presence.serverMove(msg)) refreshPresence();
        }
      } catch (err) { toast('Bridge update rejected: ' + err.message); }
    };
    ws.onclose = () => {
      if (state.ws !== ws) return;
      state.ws = null; sync.ready = false; sync.pending = null; clearPresence(); cancelAutoAccept(); persistLocal();
      setSyncStatus(sync.conflict ? 'Sync conflict' : sync.dirty ? 'Offline draft' : 'Local Mode');
      reconnect();
    };
    ws.onerror = () => {
      if (state.ws !== ws) return;
      ws.close();
    };
  } catch { if (generation !== connectionGeneration) return; sync.ready = false; clearPresence(); setSyncStatus(sync.dirty ? 'Offline draft' : 'Local Mode'); reconnect(); }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    requestAuthoritativeSync();
    refreshPresence();
  }
});
addEventListener('focus', () => requestAuthoritativeSync());
addEventListener('online', () => requestAuthoritativeSync());

document.getElementById('menu-draft').addEventListener('click', () => {
  download(JSON.stringify(state.doc, null, 2), 'zeltra-recovery.zeltra.json', 'application/json'); hideMenu();
});
function resolveUseShared() {
  if (!sync.conflict || busyEditing()) return;
  try { localStorage.setItem('zeltra.conflict-backup.v1', JSON.stringify({ doc: state.doc, storeId: sync.storeId, revision: sync.revision, savedAt: Date.now() })); } catch {}
  applyShared(sync.conflict);
  fitBoard();
  toast('Loaded live board (previous draft backed up).');
}
function resolvePushDraft() {
  if (!sync.conflict || !sync.ready || busyEditing()) return;
  if (!confirm('Replace the shared board with this local draft? Other clients will see the replacement.')) return;
  sync.storeId = sync.conflict.storeId; sync.revision = sync.conflict.revision; sync.baseDoc = structuredClone(sync.conflict.doc); sync.conflict = null; sync.dirtySource = 'human'; save();
}
document.getElementById('menu-use-shared').addEventListener('click', () => {
  if (sync.conflict && !busyEditing() && confirm('Discard the local draft and use the shared board? Download the draft first if needed.')) {
    resolveUseShared();
  }
  hideMenu();
});
document.getElementById('menu-publish-draft').addEventListener('click', () => { resolvePushDraft(); hideMenu(); });
document.getElementById('btn-conflict-download')?.addEventListener('click', () => {
  download(JSON.stringify(state.doc, null, 2), 'zeltra-recovery.zeltra.json', 'application/json');
});
document.getElementById('btn-conflict-load')?.addEventListener('click', () => resolveUseShared());
document.getElementById('btn-conflict-push')?.addEventListener('click', () => resolvePushDraft());
document.getElementById('studio-sync-pill')?.addEventListener('click', () => {
  if (sync.conflict) document.getElementById('btn-conflict-load')?.focus();
  else requestAuthoritativeSync();
});

// Live Multi-Agent Choreography
let choreoRAF = null;
function runChoreography(name = 'microservices') {
  const entry = CHOREOGRAPHIES[name];
  if (!entry) return;
  stopReplay(); cancelAnimationFrame(choreoRAF); choreographyActive = false; hideReviewCard(); hideMenu();

  if (name === 'pr-sprint') {
    state.doc = buildShowcaseDocument(); state.replayStep = 0; fitBoard(); updateUI(); startReplay();
    toast('Playing PR #42 Diff Sprint!'); return;
  }

  const choreo = entry.fn();
  choreographyActive = true;
  state.doc = structuredClone(choreo.baseDoc);
  state.trails.clear(); state.replayStep = null;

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

  const speedFactor = state.speed === 0 ? 100 : Math.max(0.25, state.speed || 1);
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
          arr.push({ x: pt.x, y: pt.y }); if (arr.length > 20) arr.shift();
          state.trails.set(ag.id, arr);
        }
      }
      if (!completed.has(idx) && localP >= 1) {
        completed.add(idx);
        if (ev.action === 'add_node') state.doc.nodes.push(structuredClone(ev.target));
        else if (ev.action === 'add_edge') state.doc.edges.push(structuredClone(ev.target));
        state.doc.history.push({
          step: state.doc.history.length + 1, ts: Date.now(), agentId: ev.agentId,
          action: ev.action === 'add_edge' ? 'create_edge' : 'create_node',
          targetId: ev.target.id, cursorPath: ev.cursorPath, reason: ev.reason,
          patch: { kind: ev.action === 'add_edge' ? 'edge' : 'node', before: null, after: structuredClone(ev.target) },
        });
        updateUI();
      }
    });
    requestRender();
    if (elapsed < endT + 150) choreoRAF = requestAnimationFrame(tick);
    else { choreographyActive = false; save(); updateUI(); toast(`${choreo.name} complete!`); }
  }
  choreoRAF = requestAnimationFrame(tick);
}

document.querySelectorAll('[data-choreo]').forEach((btn) => btn.addEventListener('click', () => runChoreography(btn.dataset.choreo)));

// Public Browser Agent API (`window.ZeltraAI`) — preserves PR #2 human-review separation!
window.ZeltraAI = {
  version: '0.5.1',
  getBoard: () => structuredClone(state.doc),
  getLiveCursors: () => { presence.prune(); return Array.from(cursorAnim,([agentId,c])=>({agentId,x:c.targetX,y:c.targetY,role:c.role||agentRoleFor(agentId),color:c.color||agentColorFor(agentId),label:c.label||'',trailLength:c.trail.length})); },
  setBoard: (doc) => { const r = validateDocument(doc); if (!r.ok) throw new Error(r.errors.join(' ')); state.doc = r.document; state.selectedIds.clear(); state.selectedEdgeId = null; state.replayStep = null; hideReviewCard(); save(); updateUI(); fitBoard(); },
  proposeAddNode: (node, opts) => { const n = proposeAddNode(state.doc, materializeNode(node), opts); save(); updateUI(); requestRender(); return n.id; },
  proposeDiagram: (spec,opts) => { const graph=compileDiagram(spec,{existing:state.doc});const ids=graph.nodes.map(n=>proposeAddNode(state.doc,n,opts).id);graph.edges.forEach(e=>proposeAddEdge(state.doc,e,opts));save();updateUI();requestRender();return ids; },
  proposeAddEdge: (edge, opts) => { const e = proposeAddEdge(state.doc, edge, opts); save(); updateUI(); requestRender(); return e.id; },
  resolveDiff: () => { throw new Error('Human review required in the Zeltra UI'); },
  resolveAll: () => { throw new Error('Human review required in the Zeltra UI'); },
  moveCursor: (agentId, x, y, opts = {}) => {
    updateAgentCursorTarget(agentId, x, y, opts);
  },
  getCircledContext: () => (state.doc.spatialPrompts || []).filter((p) => p.status === 'pending'),
  exportJSON: () => JSON.stringify(state.doc, null, 2),
  exportSVG: (opts={}) => exportToSVG(state.doc, { isDark: opts.theme?opts.theme==='dark':isDark(),showDiff:opts.showDiff===true }),
  exportPNG: (opts={}) => exportToPNG(state.doc, { isDark: opts.theme?opts.theme==='dark':isDark(),showDiff:opts.showDiff===true }),
  validateDiagram: () => auditPresentation(state.doc.nodes,state.doc.edges),
  replay: () => { state.replayStep = 0; startReplay(); },
  runChoreography,
};


// Studio components remain normal editable native nodes with undo and review.
function insertStudioComponent(component,world,replace=false){
  if(!canEdit())return;
  const selected=getSelectedNodes().filter(n=>!n.locked&&n.diff?.state==='committed'&&!['frame','freehand','image','text'].includes(n.kind));
  if(replace&&selected.length){
    pushUndo();for(const n of selected){const next=nodeFromComponent(component,{id:n.id,x:n.x,y:n.y,w:n.w,h:n.h,label:n.label||component.name});n.kind=next.kind;n.component=next.component;n.style={...n.style,...next.style};}
    save();updateUI();requestRender();toast('Applied '+component.name+' to selection');return;
  }
  const node=createNode(nodeFromComponent(component,{id:generateId('component')}));
  const pt=world||screenToWorld(innerWidth/2-(studio?.isOpen()?Math.min(160,innerWidth*.14):0),innerHeight/2);
  let x=pt.x-node.w/2,y=pt.y-node.h/2;
  const overlaps=(x,y)=>state.doc.nodes.some(n=>n.kind!=='frame'&&x<n.x+n.w+16&&x+node.w+16>n.x&&y<n.y+n.h+16&&y+node.h+16>n.y);
  if(!world){for(let attempt=0;attempt<30&&overlaps(x,y);attempt++){x=pt.x-node.w/2+((attempt+1)%4)*(node.w+45);y=pt.y-node.h/2+Math.floor((attempt+1)/4)*(node.h+45);}if(overlaps(x,y))x=state.doc.nodes.reduce((m,n)=>Math.max(m,n.x+n.w+100),x);}
  node.x=snap(x);node.y=snap(y);pushUndo();state.doc.nodes.push(node);state.selectedIds=new Set([node.id]);state.selectedEdgeId=null;
  save();updateUI();requestRender();toast('Inserted '+component.name);
  if(!world&&Math.abs(worldToScreen(node.x,node.y).x-innerWidth/2)>innerWidth*.45)fitBoard([node]);
}
function insertStudioTemplate(t){
  if(!canEdit())return;
  try{
    const graph=compileDiagram({template:t.id},{existing:state.doc});
    pushUndo();state.doc.nodes.push(...graph.nodes);state.doc.edges.push(...graph.edges);state.selectedIds=new Set(graph.nodes.map(n=>n.id));state.selectedEdgeId=null;
    save();updateUI();fitBoard(graph.nodes);toast('Inserted '+t.name+' · '+graph.nodes.length+' editable elements');
  }catch(err){toast('Template failed: '+err.message);}
}
function smartStyleBoard(){
  if(!canEdit())return;const matches=[];
  const qualifiers=/\s+(?:primary|secondary|replica|cache|database|db|server|service|cluster|gateway|worker|api|instance)(?:\s.*)?$/i;
  const chosen=state.selectedIds.size?getSelectedNodes():state.doc.nodes;
  for(const n of chosen){
    if(n.component||n.locked||n.diff?.state!=='committed'||['frame','image','freehand','text','sticky'].includes(n.kind))continue;
    const label=String(n.label||'').trim().split(/\n|\(/)[0].trim();
    const r=exactComponent(CORE,label)||exactComponent(CORE,label.replace(qualifiers,''));
    if(r?.entry)matches.push([n,r.entry]);
  }
  if(!matches.length){toast('No exact component matches in selection');return;}
  pushUndo();for(const [n,c] of matches){const v=nodeFromComponent(c,{id:n.id,x:n.x,y:n.y,w:Math.max(n.w,180),h:Math.max(n.h,80),label:n.label});Object.assign(n,{component:v.component,kind:v.kind,style:v.style,w:v.w,h:v.h});}
  save();updateUI();requestRender();toast('Styled '+matches.length+' matching elements');
}
function layoutStudioBoard(){
  if(!canEdit())return;
  const chosen=state.selectedIds.size?getSelectedNodes():state.doc.nodes;
  const nodes=chosen.filter(n=>!n.locked&&!n.groupId&&!n.workflow&&!n.id.startsWith('typed:')&&n.diff?.state==='committed'&&!['frame','freehand','image','text'].includes(n.kind));
  if(!nodes.length){toast('Select committed, unlocked diagram elements');return;}
  try{
    const selected=new Set(nodes.map(n=>n.id)),others=state.doc.nodes.filter(n=>!selected.has(n.id));
    const origin={x:others.length?Math.max(...others.map(n=>n.x+n.w))+120:Math.min(...nodes.map(n=>n.x)),y:0};
    const positions=new Map(layoutGraph(nodes,state.doc.edges,{origin}).map(p=>[p.id,p]));
    pushUndo();for(const n of nodes)Object.assign(n,positions.get(n.id));
    save();updateUI();fitBoard(nodes);toast('Auto-layout applied to '+nodes.length+' elements');
  }catch(err){toast(err.message);}
}


function polishStudioDiagram(){
  if(!canEdit())return;
  const chosen=state.selectedIds.size?getSelectedNodes():state.doc.nodes;
  const nodes=chosen.filter(n=>!n.locked&&!n.groupId&&!n.workflow&&!n.id.startsWith('typed:')&&n.diff?.state==='committed'&&!['frame','freehand','image','text'].includes(n.kind));
  if(!nodes.length){toast('Select committed, unlocked diagram elements');return;}
  try{
    const ids=new Set(nodes.map(n=>n.id)),others=state.doc.nodes.filter(n=>!ids.has(n.id));
    const prepared=nodes.map(n=>professionalNode(n,{polish:true}));
    const origin={x:others.length?Math.max(...others.map(n=>n.x+n.w))+120:Math.min(...nodes.map(n=>n.x)),y:Math.min(...nodes.map(n=>n.y))};
    const result=professionalLayout(prepared,state.doc.edges,{origin}),byId=new Map(result.nodes.map(n=>[n.id,n]));
    const quality=auditPresentation(result.nodes,state.doc.edges.filter(e=>ids.has(e.from)&&ids.has(e.to)));
    pushUndo();
    for(const n of nodes)Object.assign(n,byId.get(n.id));
    for(const e of state.doc.edges)if(ids.has(e.from)&&ids.has(e.to)&&e.diff?.state==='committed'){e.routing='elbow';e.style={...e.style,roughness:0,strokeWidth:1.8,stroke:'#8292a9'};delete e.fromPort;delete e.toPort;}
    save();updateUI();fitBoard(nodes);toast('Polished '+nodes.length+' elements'+(quality.issues.length?' · '+quality.issues.length+' layout advisories':' · visual audit passed'));
  }catch(err){toast('Polish failed: '+err.message);}
}

function applyStudioSuggestion(s){
  if(!canEdit())return;
  const source=state.doc.nodes.find(n=>n.id===s.sourceId);
  // Recompute the suggestion on the live document; never apply stale suggestions.
  const valid=contextualSuggestions(state.doc,s.sourceId).find(x=>x.component.id===s.component.id);
  if(!source||!valid){toast('The board changed; suggestion is no longer available');studio?.refreshSuggestions();return;}
  try{
    const id=generateId('suggestion'),draft=structuredClone(state.doc);
    const graph=compileDiagram({nodes:[{id,component:valid.component.id}],edges:[{from:source.id,to:id,label:valid.edgeLabel}],direction:'LR'},{existing:draft});
    const opts={agentId:'agt_arch',reason:'Local smart suggestion: '+valid.reason,diffGroupId:generateId('suggest')};
    for(const n of graph.nodes)proposeAddNode(draft,n,opts);
    for(const e of graph.edges)proposeAddEdge(draft,e,opts);
    const check=validateDocument(draft);if(!check.ok)throw Error(check.errors[0]);
    pushUndo();state.doc=check.document;state.selectedIds=new Set([id]);state.selectedEdgeId=null;
    save();updateUI();fitBoard([source,...graph.nodes]);toast('Suggestion proposed for review');
  }catch(err){toast('Suggestion failed: '+err.message);}
}

studio=mountStudio({
  getSuggestionTargets:()=>{
    if(state.replayStep!==null)return {items:[],selected:''};
    const selected=state.selectedIds.size===1?[...state.selectedIds][0]:'';
    const nodes=state.doc.nodes.filter(n=>n.diff?.state==='committed'&&!n.locked&&!['frame','text','image','freehand','sticky'].includes(n.kind));
    const items=nodes.slice(0,500);const active=nodes.find(n=>n.id===selected);
    if(active&&!items.some(n=>n.id===active.id))items.unshift(active);
    return {selected:active?selected:'',items:items.map(n=>({id:n.id,label:String(n.label||n.component?.name||n.id).slice(0,120)}))};
  },
  selectSuggestionTarget:id=>{
    if(!canEdit())return;
    state.selectedIds=new Set(id?[id]:[]);state.selectedEdgeId=null;hideReviewCard();syncInspector();requestRender();
  },
  getSuggestions:()=>state.replayStep===null&&state.selectedIds.size===1?contextualSuggestions(state.doc,[...state.selectedIds][0]):[],applySuggestion:applyStudioSuggestion,insert:insertStudioComponent,template:insertStudioTemplate,layout:layoutStudioBoard,smartStyle:smartStyleBoard,
  onOpen:()=>{if(!sideDrawer.classList.contains('hidden'))setDrawer(false);else fitBoard();},onClose:()=>fitBoard(),
  showAgents:()=>{setDrawer(true);document.querySelector('[data-tab="diffs"]')?.click();},showHistory:()=>{setDrawer(true);document.querySelector('[data-tab="replay"]')?.click();},toast});
document.getElementById('studio-workspace')?.addEventListener('click', () => {
  focusPlan(null);
});
document.getElementById('menu-polish').addEventListener('click',()=>{hideMenu();polishStudioDiagram();});
document.getElementById('component-polish').addEventListener('click',polishStudioDiagram);
document.getElementById('menu-components').addEventListener('click',()=>{hideMenu();studio.open('components');});
document.getElementById('menu-studio-template').addEventListener('click',()=>{hideMenu();studio.open('templates');});

// Bootstrap
function init() {
  resize();
  try {
    const saved = JSON.parse(localStorage.getItem(SYNC_KEY) || 'null');
    const legacy = saved ? null : JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    const res = validateDocument(saved?.doc || legacy);
    if (res.ok) {
      state.doc = res.document;
      sync.storeId = saved?.storeId ?? null;
      sync.revision = saved?.revision ?? null;
      sync.baseDoc = validateDocument(saved?.baseDoc).ok ? saved.baseDoc : null;
      sync.dirty = saved ? saved.dirty === true : true;
      sync.dirtySource = sync.dirty ? (saved?.dirtySource === 'auto-accept' ? 'auto-accept' : saved?.dirtySource === 'human' ? 'human' : 'legacy') : null;
    }
  } catch {}
  updateUndoUI();
  updateUI();
  fitBoard();
  connectMCP();
  studio.init();
}
init();
