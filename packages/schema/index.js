import {validWorkflow} from './workflow.js';
// @zeltra/schema — Zero-dependency .zeltra.json schema, factories, and validator
// Shared cleanly between browser (@zeltra/web), engine (@zeltra/engine), and MCP server (@zeltra/mcp-server).

import { componentSnapshot, validateComponent } from './vector.js';

export const SCHEMA_VERSION = '1.0';

export const NODE_KINDS = Object.freeze([
  'rectangle',
  'diamond',
  'ellipse',
  'cylinder',
  'sticky',
  'text',
  'frame',
  'freehand',
  'image',
]);

export const EDGE_ROUTINGS = Object.freeze(['straight', 'curved', 'elbow']);
export const DIFF_STATES = Object.freeze(['committed', 'added', 'modified', 'deleted']);
export const DEFAULT_AGENTS = Object.freeze([
  { id: 'agt_planner', role: 'Planner', color: '#8b5cf6', cursor: { x: -240, y: -120, active: false } },
  { id: 'agt_arch', role: 'Architect', color: '#06b6d4', cursor: { x: 80, y: 20, active: false } },
  { id: 'agt_reviewer', role: 'Reviewer', color: '#10b981', cursor: { x: 340, y: 120, active: false } },
]);

export function generateId(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createDiffMeta(partial = {}) {
  return {
    state: DIFF_STATES.includes(partial.state) ? partial.state : 'committed',
    proposedBy: partial.proposedBy ?? null,
    reason: partial.reason ?? null,
    diffGroupId: partial.diffGroupId ?? null,
    previous: partial.previous ? structuredClone(partial.previous) : null,
  };
}

export function createNode(partial = {}) {
  const kind = NODE_KINDS.includes(partial.kind) ? partial.kind : 'rectangle';
  const defaults = {
    rectangle: { w: 185, h: 76, fill: '#f8fafc', stroke: '#0f172a' },
    diamond: { w: 170, h: 108, fill: '#ede9fe', stroke: '#6d28d9' },
    ellipse: { w: 160, h: 86, fill: '#e0f2fe', stroke: '#0369a1' },
    cylinder: { w: 168, h: 98, fill: '#fef3c7', stroke: '#b45309' },
    sticky: { w: 180, h: 128, fill: '#fef08a', stroke: 'rgba(15,23,42,0.22)' },
    text: { w: 180, h: 40, fill: 'transparent', stroke: '#0f172a' },
    frame: { w: 380, h: 240, fill: 'rgba(99,102,241,0.05)', stroke: '#6366f1' },
    freehand: { w: 10, h: 10, fill: 'transparent', stroke: '#ef4444' },
    image: { w: 280, h: 190, fill: 'transparent', stroke: '#475569' },
  }[kind];

  return {
    id: partial.id || generateId('node'),
    kind,
    x: Number.isFinite(partial.x) ? partial.x : 0,
    y: Number.isFinite(partial.y) ? partial.y : 0,
    w: Number.isFinite(partial.w) ? partial.w : defaults.w,
    h: Number.isFinite(partial.h) ? partial.h : defaults.h,
    label: partial.label ?? '',
    component: partial.component == null ? undefined : componentSnapshot(partial.component),
    workflow: partial.workflow==null?undefined:structuredClone(partial.workflow),
    src: typeof partial.src === 'string' ? partial.src : undefined,
    locked: partial.locked === true ? true : undefined,
    groupId: typeof partial.groupId === 'string' && partial.groupId.length > 0 ? partial.groupId : undefined,
    points: Array.isArray(partial.points) ? partial.points.map((p) => ({ x: Number(p.x) || 0, y: Number(p.y) || 0 })) : undefined,
    seed: Number.isFinite(partial.seed) ? partial.seed : Math.floor(Math.random() * 1_000_000),
    style: {
      fill: partial.style?.fill ?? defaults.fill,
      stroke: partial.style?.stroke ?? defaults.stroke,
      strokeWidth: Number.isFinite(partial.style?.strokeWidth) ? partial.style.strokeWidth : 2,
      strokeStyle: partial.style?.strokeStyle ?? (kind === 'frame' ? 'dashed' : 'solid'),
      fillStyle: partial.style?.fillStyle ?? 'solid',
      roughness: Number.isFinite(partial.style?.roughness) ? partial.style.roughness : kind === 'frame' ? 0.6 : 1.0,
      opacity: Number.isFinite(partial.style?.opacity) ? partial.style.opacity : 100,
      fontSize: Number.isFinite(partial.style?.fontSize) ? partial.style.fontSize : kind === 'text' ? 28 : 18,
      fontStyle: partial.style?.fontStyle ?? 'hand',
      textAlign: ['left', 'center', 'right'].includes(partial.style?.textAlign) ? partial.style.textAlign : undefined,
      presentation: partial.style?.presentation,
      accent: partial.style?.accent,
      eyebrow: partial.style?.eyebrow,
      theme: partial.style?.theme,
    },
    diff: createDiffMeta(partial.diff),
  };
}

export function createEdge(partial = {}) {
  return {
    id: partial.id || generateId('edge'),
    from: String(partial.from || ''),
    to: String(partial.to || ''),
    label: partial.label ?? '',
    routing: EDGE_ROUTINGS.includes(partial.routing) ? partial.routing : 'curved',
    fromPort: ['north','east','south','west'].includes(partial.fromPort) ? partial.fromPort : undefined,
    toPort: ['north','east','south','west'].includes(partial.toPort) ? partial.toPort : undefined,
    arrowStart: partial.arrowStart === true ? true : undefined,
    arrowEnd: partial.arrowEnd === false ? false : undefined,
    style: {
      stroke: partial.style?.stroke ?? '#475569',
      strokeWidth: Number.isFinite(partial.style?.strokeWidth) ? partial.style.strokeWidth : 2,
      strokeStyle: partial.style?.strokeStyle ?? 'solid',
      roughness: Number.isFinite(partial.style?.roughness) ? partial.style.roughness : 0.9,
    },
    seed: Number.isFinite(partial.seed) ? partial.seed : Math.floor(Math.random() * 1_000_000),
    diff: createDiffMeta(partial.diff),
  };
}

export function createDocument(overrides = {}) {
  return {
    schemaVersion: SCHEMA_VERSION,
    boardId: overrides.boardId || generateId('board'),
    title: overrides.title || 'Untitled Zeltra Board',
    viewport: {
      x: Number.isFinite(overrides.viewport?.x) ? overrides.viewport.x : 0,
      y: Number.isFinite(overrides.viewport?.y) ? overrides.viewport.y : 0,
      zoom: Number.isFinite(overrides.viewport?.zoom) ? overrides.viewport.zoom : 1,
    },
    agents: Array.isArray(overrides.agents) && overrides.agents.length
      ? structuredClone(overrides.agents)
      : structuredClone(DEFAULT_AGENTS),
    nodes: Array.isArray(overrides.nodes) ? overrides.nodes.map(createNode) : [],
    edges: Array.isArray(overrides.edges) ? overrides.edges.map(createEdge) : [],
    spatialPrompts: Array.isArray(overrides.spatialPrompts) ? structuredClone(overrides.spatialPrompts) : [],
    history: Array.isArray(overrides.history) ? structuredClone(overrides.history) : [],
  };
}

const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const idOK = (v) => typeof v === 'string' && v.length > 0 && v.length <= 256;
const coord = (v) => Number.isFinite(v) && Math.abs(v) <= 1e6;
const point = (v) => object(v) && coord(v.x) && coord(v.y);
const color = (v) => typeof v === 'string' && /^(?:#[0-9a-f]{3,8}|[a-z]{1,32}|rgba?\([\d., %]+\)|hsla?\([\d., %]+\))$/i.test(v);
const textOK = (v) => typeof v === 'string' && v.length <= 100000;
const imageSrcOK = (v) => typeof v === 'string' && v.length > 0 && v.length <= 5_500_000 && (
  /^data:image\/(?:png|jpeg|jpg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ||
  /^(?:\/|\.{1,2}\/)?[A-Za-z0-9._\-/]+\.(?:png|jpe?g|gif|webp)$/i.test(v)
);
const actions = new Set(['create_node','update_node','delete_node','create_edge','update_edge','delete_edge','propose_add','propose_edit','propose_delete','resolve_accept','resolve_reject','spatial_prompt']);

export function validateDocument(input) {
  const errors = [];
  const bad = (p, why) => { if (errors.length < 100) errors.push(p + ': ' + why); };
  if (!object(input)) return { ok: false, errors: ['Document must be a JSON object.'] };
  if (input.schemaVersion !== undefined && input.schemaVersion !== SCHEMA_VERSION) bad('schemaVersion','unsupported version');
  if (input.boardId !== undefined && !idOK(input.boardId)) bad('boardId','invalid id');
  if (input.title !== undefined && !textOK(input.title)) bad('title','invalid text');
  for (const key of ['nodes','edges','agents','spatialPrompts','history']) {
    if (input[key] !== undefined && (!Array.isArray(input[key]) || input[key].length > 50000)) bad(key,'expected bounded array');
  }
  const arr = (key) => Array.isArray(input[key]) ? input[key] : [];
  const checkStyle = (s, p) => {
    if (s === undefined) return;
    if (!object(s)) return bad(p,'expected object');
    if(s.presentation!==undefined&&!['card','heading','note','badge'].includes(s.presentation))bad(p+'.presentation','invalid presentation style');
    if(s.accent!==undefined&&(typeof s.accent!=='string'||!/^#[0-9a-f]{6}$/i.test(s.accent)))bad(p+'.accent','invalid accent');
    if(s.eyebrow!==undefined&&(typeof s.eyebrow!=='string'||s.eyebrow.length>100))bad(p+'.eyebrow','invalid eyebrow');
    if(s.theme!==undefined&&!['light','dark','auto'].includes(s.theme))bad(p+'.theme','invalid theme');
    for (const k of ['fill','stroke']) if (s[k] !== undefined && !color(s[k])) bad(p+'.'+k,'invalid color');
    for (const [k,min,max] of [['strokeWidth',0,100],['roughness',0,10],['opacity',0,100],['fontSize',1,500]]) {
      if (s[k] !== undefined && (!Number.isFinite(s[k]) || s[k] < min || s[k] > max)) bad(p+'.'+k,'outside allowed range');
    }
    for (const [k,values] of [['strokeStyle',['solid','dashed','dotted']],['fillStyle',['solid','sketch','cross']],['fontStyle',['hand','sans','code']],['textAlign',['left','center','right']]]) {
      if (s[k] !== undefined && !values.includes(s[k])) bad(p+'.'+k,'unsupported value');
    }
  };
  const checkDiff = (d,p) => {
    if (d === undefined) return;
    if (!object(d)) return bad(p,'expected object');
    if (d.state !== undefined && !DIFF_STATES.includes(d.state)) bad(p+'.state','invalid state');
    for (const k of ['proposedBy','reason','diffGroupId']) if (d[k] != null && !textOK(d[k])) bad(p+'.'+k,'invalid text');
    if (d.previous != null) {
      if (!object(d.previous)) bad(p+'.previous','expected object');
      else {
        const allowed = ['kind','x','y','w','h','label','component','workflow','src','locked','groupId','points','seed','style','from','to','routing','fromPort','toPort','arrowStart','arrowEnd'];
        if (Object.keys(d.previous).some(k => !allowed.includes(k))) bad(p+'.previous','invalid rollback fields');
        checkItem(d.previous,p+'.previous',true);
      }
    }
  };
  const checkItem = (n,p,partial=false) => {
    if (!object(n)) return bad(p,'expected object');
    if ((!partial || n.id !== undefined) && !idOK(n.id)) bad(p+'.id','invalid id');
    if (n.kind !== undefined && !NODE_KINDS.includes(n.kind)) bad(p+'.kind','invalid node kind');
    for (const k of ['x','y']) if (n[k] !== undefined && !coord(n[k])) bad(p+'.'+k,'invalid coordinate');
    for (const k of ['w','h']) if (n[k] !== undefined && (!coord(n[k]) || n[k] <= 0 || n[k] > 50000)) bad(p+'.'+k,'invalid size');
    if (n.label !== undefined && !textOK(n.label)) bad(p+'.label','invalid text');
    if(n.workflow!=null&&!validWorkflow(n.workflow))bad(p+'.workflow','invalid project workflow metadata');
    if (n.component != null && !validateComponent(n.component)) bad(p+'.component','invalid or unsafe component');
    if (n.src !== undefined && !imageSrcOK(n.src)) bad(p+'.src','invalid or unsafe image src');
    if (n.locked !== undefined && typeof n.locked !== 'boolean') bad(p+'.locked','expected boolean');
    if (n.groupId !== undefined && !idOK(n.groupId)) bad(p+'.groupId','invalid groupId');
    if (n.arrowStart !== undefined && !(partial && n.arrowStart===null) && typeof n.arrowStart !== 'boolean') bad(p+'.arrowStart','expected boolean');
    if (n.arrowEnd !== undefined && !(partial && n.arrowEnd===null) && typeof n.arrowEnd !== 'boolean') bad(p+'.arrowEnd','expected boolean');
    if (n.points !== undefined && (!Array.isArray(n.points) || n.points.length > 50000 || !n.points.every(point))) bad(p+'.points','invalid points');
    if (n.seed !== undefined && !Number.isFinite(n.seed)) bad(p+'.seed','invalid seed');
    for(const k of ['fromPort','toPort'])if(n[k]!==undefined&&!(partial&&n[k]===null)&&!['north','east','south','west'].includes(n[k]))bad(p+'.'+k,'invalid connection port');
    if (n.routing !== undefined && !EDGE_ROUTINGS.includes(n.routing)) bad(p+'.routing','invalid routing');
    for (const k of ['from','to']) if (n[k] !== undefined && !idOK(n[k])) bad(p+'.'+k,'invalid endpoint');
    checkStyle(n.style,p+'.style');
    if (!partial) checkDiff(n.diff,p+'.diff');
  };
  const ids = new Set(), nodeIds = new Set();
  const unique = (n,p) => {
    if (!idOK(n?.id)) return;
    if (ids.has(n.id)) bad(p+'.id','duplicate id');
    ids.add(n.id);
  };
  arr('nodes').forEach((n,i) => {
    const p='nodes['+i+']'; checkItem(n,p); if (!object(n)) return;
    unique(n,p); nodeIds.add(n.id);
    if (!coord(n.x) || !coord(n.y)) bad(p,'requires numeric x and y');
  });
  arr('edges').forEach((e,i) => {
    const p='edges['+i+']'; checkItem(e,p); if (!object(e)) return;
    unique(e,p);
    if (!nodeIds.has(e.from) || !nodeIds.has(e.to)) bad(p,'dangling node reference');
  });
  const agentIds = new Set();
  arr('agents').forEach((a,i) => {
    const p='agents['+i+']';
    if (!object(a) || !idOK(a.id) || agentIds.has(a.id) || !textOK(a.role) || !color(a.color) || !point(a.cursor) || typeof a.cursor.active !== 'boolean') bad(p,'invalid or duplicate agent');
    else agentIds.add(a.id);
  });
  const promptIds = new Set();
  arr('spatialPrompts').forEach((a,i) => {
    if (!object(a) || !idOK(a.id) || promptIds.has(a.id) || !point(a.bounds) || !coord(a.bounds.w) || !coord(a.bounds.h) || a.bounds.w < 0 || a.bounds.h < 0 || !Array.isArray(a.targetIds) || !a.targetIds.every(idOK) || !textOK(a.instruction) || !['pending','resolved','dismissed'].includes(a.status) || (a.loopPoints !== undefined && (!Array.isArray(a.loopPoints) || !a.loopPoints.every(point)))) bad('spatialPrompts['+i+']','invalid prompt');
    else promptIds.add(a.id);
  });
  arr('history').forEach((h,i) => {
    const p='history['+i+']';
    if (!object(h) || h.step !== i+1 || !Number.isFinite(h.ts) || !idOK(h.agentId) || !idOK(h.targetId) || !actions.has(h.action) || !object(h.patch) || (h.reason !== undefined && !textOK(h.reason)) || (h.cursorPath !== undefined && (!Array.isArray(h.cursorPath) || !h.cursorPath.every(q=>point(q)&&Number.isFinite(q.t))))) return bad(p,'invalid history event');
    if (h.patch.kind !== undefined && !['node','edge','spatialPrompt'].includes(h.patch.kind)) bad(p+'.patch','invalid kind');
    if (h.patch.kind !== 'spatialPrompt') {
      if (h.patch.before != null) checkItem(h.patch.before,p+'.patch.before',true);
      if (h.patch.after != null) checkItem(h.patch.after,p+'.patch.after',true);
    }
  });
  if (input.viewport !== undefined && (!point(input.viewport) || !Number.isFinite(input.viewport.zoom) || input.viewport.zoom <= 0)) bad('viewport','invalid viewport');
  if (errors.length) return { ok: false, errors };
  try { return { ok: true, errors: [], document: createDocument(input) }; }
  catch { return { ok: false, errors: ['Document cannot be normalized.'] }; }
}

export function normalizeDocument(input) {
  const res = validateDocument(input);
  if (!res.ok) throw new Error('Invalid .zeltra.json: ' + res.errors.join(' '));
  return res.document;
}
