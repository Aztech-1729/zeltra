// @zeltra/schema — Zero-dependency .zeltra.json schema, factories, and validator
// Shared cleanly between browser (@zeltra/web), engine (@zeltra/engine), and MCP server (@zeltra/mcp-server).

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
  }[kind];

  return {
    id: partial.id || generateId('node'),
    kind,
    x: Number.isFinite(partial.x) ? partial.x : 0,
    y: Number.isFinite(partial.y) ? partial.y : 0,
    w: Number.isFinite(partial.w) ? partial.w : defaults.w,
    h: Number.isFinite(partial.h) ? partial.h : defaults.h,
    label: partial.label ?? '',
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

export function validateDocument(input) {
  const errors = [];
  if (!input || typeof input !== 'object') {
    return { ok: false, errors: ['Document must be a JSON object.'] };
  }
  if (input.schemaVersion !== undefined && input.schemaVersion !== SCHEMA_VERSION) {
    errors.push(`Unsupported schemaVersion "${input.schemaVersion}" (expected "${SCHEMA_VERSION}").`);
  }
  if (input.nodes !== undefined && !Array.isArray(input.nodes)) {
    errors.push('"nodes" must be an array.');
  }
  if (input.edges !== undefined && !Array.isArray(input.edges)) {
    errors.push('"edges" must be an array.');
  }
  const nodeIds = new Set();
  if (Array.isArray(input.nodes)) {
    input.nodes.forEach((n, i) => {
      if (!n || typeof n !== 'object') return errors.push(`nodes[${i}] must be an object.`);
      if (!n.id) errors.push(`nodes[${i}] is missing "id".`);
      else nodeIds.add(n.id);
      if (n.kind && !NODE_KINDS.includes(n.kind)) errors.push(`nodes[${i}].kind "${n.kind}" is invalid.`);
      if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) errors.push(`nodes[${i}] requires numeric x and y.`);
      if (n.diff?.state && !DIFF_STATES.includes(n.diff.state)) errors.push(`nodes[${i}].diff.state "${n.diff.state}" is invalid.`);
    });
  }
  if (Array.isArray(input.edges)) {
    input.edges.forEach((e, i) => {
      if (!e || typeof e !== 'object') return errors.push(`edges[${i}] must be an object.`);
      if (!e.from || !e.to) errors.push(`edges[${i}] requires "from" and "to" node ids.`);
      if (e.routing && !EDGE_ROUTINGS.includes(e.routing)) errors.push(`edges[${i}].routing "${e.routing}" is invalid.`);
      if (e.diff?.state && !DIFF_STATES.includes(e.diff.state)) errors.push(`edges[${i}].diff.state "${e.diff.state}" is invalid.`);
    });
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], document: createDocument(input) };
}

export function normalizeDocument(input) {
  const res = validateDocument(input);
  if (!res.ok) {
    throw new Error(`Invalid .zeltra.json: ${res.errors.join(' ')}`);
  }
  return res.document;
}
