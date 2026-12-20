// @zeltra/engine — Pure state diff resolver & append-only Flight Recorder replay engine

import { createDiffMeta, createEdge, createNode, validateDocument } from '../schema/index.js';

export function countDiffStats(doc) {
  let added = 0, modified = 0, deleted = 0;
  for (const item of [...doc.nodes, ...doc.edges]) {
    const s = item.diff?.state;
    if (s === 'added') added++;
    else if (s === 'modified') modified++;
    else if (s === 'deleted') deleted++;
  }
  return { added, modified, deleted, total: added + modified + deleted };
}

export function getPendingDiffs(doc) {
  const nodes = doc.nodes.filter((n) => n.diff && n.diff.state !== 'committed');
  const edges = doc.edges.filter((e) => e.diff && e.diff.state !== 'committed');
  return [
    ...nodes.map((item) => ({ kind: 'node', item })),
    ...edges.map((item) => ({ kind: 'edge', item })),
  ];
}

function appendHistory(doc, entry) {
  const nextStep = doc.history.length ? doc.history[doc.history.length - 1].step + 1 : 1;
  doc.history.push({
    step: nextStep,
    ts: entry.ts ?? Date.now(),
    agentId: entry.agentId || 'human',
    action: entry.action,
    targetId: entry.targetId,
    cursorPath: entry.cursorPath || [],
    reason: entry.reason || '',
    patch: entry.patch || {},
  });
}

export function resolveItemDiff(doc, targetId, decision) {
  if (!['accept', 'reject'].includes(decision)) throw new Error('Invalid diff decision');
  const listKeys = [
    { key: 'nodes', kind: 'node' },
    { key: 'edges', kind: 'edge' },
  ];

  for (const { key, kind } of listKeys) {
    const idx = doc[key].findIndex((el) => el.id === targetId);
    if (idx === -1) continue;
    const item = doc[key][idx];
    const dState = item.diff?.state || 'committed';
    if (dState === 'committed') return false;

    const before = structuredClone(item);
    const removeNode = kind === 'node' && ((decision === 'accept' && dState === 'deleted') || (decision === 'reject' && dState === 'added'));
    if (removeNode) {
      for (const edge of doc.edges.filter(e => e.from === targetId || e.to === targetId)) {
        doc.edges.splice(doc.edges.indexOf(edge),1);
        appendHistory(doc,{ action:'delete_edge', targetId:edge.id, reason:'Remove connector with endpoint', patch:{kind:'edge', before:structuredClone(edge),after:null} });
      }
    }

    if (decision === 'accept') {
      if (dState === 'deleted') {
        doc[key].splice(idx, 1);
      } else {
        item.diff = createDiffMeta({ state: 'committed' });
      }
      appendHistory(doc, {
        agentId: 'human',
        action: 'resolve_accept',
        targetId,
        reason: `Accepted ${dState} ${kind} "${item.label || item.id}"`,
        patch: { kind, before, after: dState === 'deleted' ? null : structuredClone(item) },
      });
    } else if (decision === 'reject') {
      if (dState === 'added') {
        doc[key].splice(idx, 1);
      } else if (dState === 'modified' && item.diff?.previous) {
        Object.assign(item, structuredClone(item.diff.previous));
        if(kind==='edge')for(const k of ['fromPort','toPort','arrowStart','arrowEnd'])if(item[k]===null)delete item[k];
        item.diff = createDiffMeta({ state: 'committed' });
      } else if (dState === 'deleted') {
        if (item.diff.previous) Object.assign(item, structuredClone(item.diff.previous));
        item.diff = createDiffMeta({ state: 'committed' });
      }
      appendHistory(doc, {
        agentId: 'human',
        action: 'resolve_reject',
        targetId,
        reason: `Rejected ${dState} ${kind} "${item.label || item.id}"`,
        patch: { kind, before, after: dState === 'added' ? null : structuredClone(item) },
      });
    }
    return true;
  }
  return false;
}

export function resolveAllDiffs(doc, decision, diffGroupId = null) {
  const pending = getPendingDiffs(doc)
    .filter(({ item }) => !diffGroupId || item.diff?.diffGroupId === diffGroupId)
    .map(({ item }) => item.id);
  let resolved = 0;
  for (const id of pending) {
    if (resolveItemDiff(doc, id, decision)) resolved++;
  }
  return resolved;
}

export function proposeAddNode(doc, partial, { agentId = 'agt_arch', reason = '', diffGroupId = null, cursorPath } = {}) {
  const node = createNode({
    ...partial,
    diff: { state: 'added', proposedBy: agentId, reason, diffGroupId, previous: null },
  });
  if ([...doc.nodes,...doc.edges].some(n=>n.id===node.id)) throw new Error('Duplicate item id');
  doc.nodes.push(node);
  appendHistory(doc, {
    agentId,
    action: 'propose_add',
    targetId: node.id,
    reason,
    cursorPath: cursorPath || [
      { x: node.x - 110, y: node.y - 60, t: 0 },
      { x: node.x + node.w / 2, y: node.y + node.h / 2, t: 380 },
    ],
    patch: { kind: 'node', before: null, after: structuredClone(node) },
  });
  return node;
}

export function proposeEditNode(doc, id, updates, { agentId = 'agt_arch', reason = '', diffGroupId = null, cursorPath } = {}) {
  const node = doc.nodes.find((n) => n.id === id);
  if (!node) return null;
  if (node.diff?.state === 'deleted') throw new Error('Resolve deletion before editing');
  const prior = structuredClone(node);
  const allowed = new Set(['kind','x','y','w','h','label','component','points','seed','style']);
  if (!updates || typeof updates !== 'object' || Object.keys(updates).some(k=>!allowed.has(k))) throw new Error('Invalid node edit fields');
  const previous = {};
  for (const k of Object.keys(updates)) {
    if (k === 'style' && updates.style) {
      previous.style = structuredClone(node.style || {});
      node.style = { ...(node.style || {}), ...updates.style };
    } else {
      previous[k] = k==='component'&&node[k]===undefined?null:structuredClone(node[k]);
      node[k] = structuredClone(updates[k]);
    }
  }
  node.diff = createDiffMeta({
    state: prior.diff?.state === 'added' ? 'added' : 'modified',
    proposedBy: agentId,
    reason,
    diffGroupId,
    previous: prior.diff?.state === 'added' ? null : prior.diff?.previous ? { ...previous, ...prior.diff.previous } : previous,
  });
  appendHistory(doc, {
    agentId,
    action: 'propose_edit',
    targetId: node.id,
    reason,
    cursorPath: cursorPath || [
      { x: node.x - 80, y: node.y + 10, t: 0 },
      { x: node.x + node.w / 2, y: node.y + node.h / 2, t: 340 },
    ],
    patch: { kind: 'node', before: previous, after: structuredClone(node) },
  });
  return node;
}

export function proposeDeleteNode(doc, id, { agentId = 'agt_reviewer', reason = '', diffGroupId = null } = {}) {
  const node = doc.nodes.find((n) => n.id === id);
  if (!node) return null;
  if (node.diff?.state === 'added') { resolveItemDiff(doc,id,'reject'); return node; }
  if (node.diff?.state === 'deleted') return node;
  const before = structuredClone(node);
  node.diff = createDiffMeta({ state: 'deleted', proposedBy: agentId, reason, diffGroupId, previous: before.diff?.previous || null });
  appendHistory(doc, {
    agentId,
    action: 'propose_delete',
    targetId: node.id,
    reason,
    cursorPath: [
      { x: node.x - 70, y: node.y - 40, t: 0 },
      { x: node.x + node.w / 2, y: node.y + node.h / 2, t: 300 },
    ],
    patch: { kind: 'node', before, after: structuredClone(node) },
  });
  return node;
}

export function proposeAddEdge(doc, partial, { agentId = 'agt_arch', reason = '', diffGroupId = null } = {}) {
  const edge = createEdge({
    ...partial,
    diff: { state: 'added', proposedBy: agentId, reason, diffGroupId, previous: null },
  });
  if ([...doc.nodes,...doc.edges].some(n=>n.id===edge.id)) throw new Error('Duplicate item id');
  if (![edge.from,edge.to].every(id=>doc.nodes.some(n=>n.id===id && n.diff?.state!=='deleted'))) throw new Error('Invalid connector endpoints');
  doc.edges.push(edge);
  const src = doc.nodes.find((n) => n.id === edge.from);
  const dst = doc.nodes.find((n) => n.id === edge.to);
  const cursorPath = src && dst
    ? [
        { x: src.x + src.w / 2, y: src.y + src.h / 2, t: 0 },
        { x: dst.x + dst.w / 2, y: dst.y + dst.h / 2, t: 320 },
      ]
    : [];
  appendHistory(doc, {
    agentId,
    action: 'propose_add',
    targetId: edge.id,
    reason,
    cursorPath,
    patch: { kind: 'edge', before: null, after: structuredClone(edge) },
  });
  return edge;
}


// Connector changes use the same review/replay transaction as nodes.
// Endpoint changes deliberately require a delete + add proposal: a pending
// rewire would otherwise introduce dependencies on deleted rollback endpoints.
export function proposeEditEdge(doc,id,updates,{agentId='agt_arch',reason='',diffGroupId=null}={}){
  const edge=doc.edges.find(e=>e.id===id);
  if(!edge)throw Error('Unknown connector: '+id);
  if(edge.diff?.state!=='committed')throw Error('Review pending connector before editing');
  const fields=new Set(['label','routing','fromPort','toPort','arrowStart','arrowEnd','style']);
  if(!updates||typeof updates!=='object'||Array.isArray(updates)||!Object.keys(updates).length||Object.keys(updates).some(k=>!fields.has(k)))throw Error('Invalid connector edit fields; rewire using delete and add');
  const before=structuredClone(edge),next=structuredClone(edge);
  const previous={};
  for(const [k,v] of Object.entries(updates)){
    // JSON preserves null as an explicit reset of optional defaults.
    previous[k]=before[k]===undefined?null:structuredClone(before[k]);
    if(k==='style'){
      if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Invalid connector style');
      next.style={...next.style,...v};
    }else if(v===null&&['fromPort','toPort','arrowStart','arrowEnd'].includes(k))delete next[k];
    else next[k]=structuredClone(v);
  }
  next.diff=createDiffMeta({state:'modified',proposedBy:agentId,reason,diffGroupId,previous});
  const check=validateDocument({...doc,edges:doc.edges.map(e=>e.id===id?next:e)});
  if(!check.ok)throw Error(check.errors.slice(0,3).join('; '));
  Object.assign(edge,next);
  for(const k of ['fromPort','toPort','arrowStart','arrowEnd'])if(!Object.hasOwn(next,k))delete edge[k];
  appendHistory(doc,{agentId,action:'propose_edit',targetId:id,reason,patch:{kind:'edge',before,after:structuredClone(edge)}});
  return edge;
}
export function proposeDeleteEdge(doc,id,{agentId='agt_arch',reason='',diffGroupId=null}={}){
  const edge=doc.edges.find(e=>e.id===id);
  if(!edge)throw Error('Unknown connector: '+id);
  if(edge.diff?.state!=='committed')throw Error('Review pending connector before deleting');
  const before=structuredClone(edge);
  edge.diff=createDiffMeta({state:'deleted',proposedBy:agentId,reason,diffGroupId,previous:null});
  appendHistory(doc,{agentId,action:'propose_delete',targetId:id,reason,patch:{kind:'edge',before,after:structuredClone(edge)}});
  return edge;
}

// Reconstruct exact board snapshot at any history step (instant forward/backward scrubbing)
export function buildStateAtStep(doc, maxStep) {
  const nodesMap = new Map();
  const edgesMap = new Map();
  const entries = doc.history.slice(0, Math.max(0, maxStep));

  for (const h of entries) {
    const isEdge = h.patch?.kind ? h.patch.kind === 'edge' : h.action.includes('edge') || String(h.targetId).startsWith('edge_');
    if (h.patch?.kind === 'spatialPrompt') continue;
    const map = isEdge ? edgesMap : nodesMap;

    if (h.action === 'create_node' || h.action === 'create_edge' || h.action === 'propose_add') {
      if (h.patch?.after) map.set(h.targetId, structuredClone(h.patch.after));
    } else if (h.action === 'update_node' || h.action === 'update_edge' || h.action === 'propose_edit') {
      if (h.patch?.after && h.patch.after.id) {
        map.set(h.targetId, structuredClone(h.patch.after));
      } else if (map.has(h.targetId) && h.patch?.after) {
        Object.assign(map.get(h.targetId), structuredClone(h.patch.after));
      }
    } else if (h.action === 'delete_node' || h.action === 'delete_edge') {
      map.delete(h.targetId);
    } else if (h.action === 'propose_delete') {
      if (h.patch?.after) map.set(h.targetId, structuredClone(h.patch.after));
    } else if (h.action === 'resolve_accept' || h.action === 'resolve_reject') {
      if (h.patch?.after) map.set(h.targetId, structuredClone(h.patch.after));
      else map.delete(h.targetId);
    }
  }

  return {
    nodes: [...nodesMap.values()],
    edges: [...edgesMap.values()],
  };
}

export function findNodesInBounds(nodes, bounds) {
  return nodes.filter((n) => {
    if (n.kind === 'freehand' || n.kind === 'frame') return false;
    const cx = n.x + n.w / 2;
    const cy = n.y + n.h / 2;
    return (
      cx >= bounds.x &&
      cx <= bounds.x + bounds.w &&
      cy >= bounds.y &&
      cy <= bounds.y + bounds.h
    );
  });
}

export function interpolateCursor(cursorPath, progress) {
  if (!Array.isArray(cursorPath) || cursorPath.length === 0) return null;
  if (cursorPath.length === 1) return { x: cursorPath[0].x, y: cursorPath[0].y };
  const clamped = Math.max(0, Math.min(1, progress));
  const totalT = cursorPath[cursorPath.length - 1].t || 1;
  const targetT = clamped * totalT;
  for (let i = 1; i < cursorPath.length; i++) {
    const prev = cursorPath[i - 1];
    const curr = cursorPath[i];
    if (targetT <= curr.t || i === cursorPath.length - 1) {
      const span = Math.max(1, curr.t - prev.t);
      const local = Math.max(0, Math.min(1, (targetT - prev.t) / span));
      // Smooth easeOutCubic
      const e = 1 - Math.pow(1 - local, 3);
      return {
        x: prev.x + (curr.x - prev.x) * e,
        y: prev.y + (curr.y - prev.y) * e,
      };
    }
  }
  const last = cursorPath[cursorPath.length - 1];
  return { x: last.x, y: last.y };
}

// Record direct human edits/imported baselines not already represented in the
// event log. The replay head must agree with the live graph, including edges.
export function recordBoardChanges(doc) {
  const previous=buildStateAtStep(doc,doc.history.length);
  const canon=v=>v===undefined?'undefined':Array.isArray(v)?'['+v.map(canon).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}':JSON.stringify(v);
  for(const [key,kind] of [['edges','edge'],['nodes','node']]){
    const now=new Map(doc[key].map(x=>[x.id,x]));
    for(const before of previous[key]){
      if(!now.has(before.id))appendHistory(doc,{action:'delete_'+kind,targetId:before.id,reason:'Human removed '+kind,patch:{kind,before:structuredClone(before),after:null}});
    }
  }
  for(const [key,kind] of [['nodes','node'],['edges','edge']]){
    const before=new Map(previous[key].map(x=>[x.id,x]));
    for(const after of doc[key]){
      const old=before.get(after.id);
      if(canon(old)!==canon(after))appendHistory(doc,{action:(old?'update_':'create_')+kind,targetId:after.id,reason:'Human '+(old?'updated ':'created ')+kind,patch:{kind,before:old?structuredClone(old):null,after:structuredClone(after)}});
    }
  }
}
