// @zeltra/engine — Live Multi-Agent Choreography scripts
// Each scene returns timed parallel events where Planner, Architect & Reviewer draw together!

import { createDocument, createEdge, createNode } from '../schema/index.js';
import { buildShowcaseDocument } from './demo.js';

function makeEvent(t, agentId, action, target, reason, fromXY) {
  const tx = target.x !== undefined ? target.x + (target.w || 0) / 2 : 0;
  const ty = target.y !== undefined ? target.y + (target.h || 0) / 2 : 0;
  return {
    t,
    agentId,
    action,
    target,
    reason,
    cursorPath: [
      { x: fromXY[0], y: fromXY[1], t: 0 },
      { x: (fromXY[0] + tx) / 2 + 24, y: (fromXY[1] + ty) / 2 - 28, t: 320 },
      { x: tx, y: ty, t: 620 },
    ],
  };
}

export function buildMicroservicesChoreography() {
  const baseDoc = createDocument({
    boardId: 'choreo-microservices',
    title: 'Event-Driven Microservices (Live Build)',
    agents: [
      { id: 'agt_planner', role: 'Planner', color: '#8b5cf6', cursor: { x: -420, y: -160, active: true } },
      { id: 'agt_arch', role: 'Architect', color: '#06b6d4', cursor: { x: 40, y: -180, active: true } },
      { id: 'agt_reviewer', role: 'Reviewer', color: '#10b981', cursor: { x: 380, y: 180, active: true } },
    ],
  });

  const nClient = createNode({ id: 'ms_client', kind: 'ellipse', x: -440, y: -40, w: 145, h: 78, label: 'Web & Mobile\nClients', style: { fill: '#e0f2fe', stroke: '#0369a1' } });
  const nGw = createNode({ id: 'ms_gw', kind: 'rectangle', x: -230, y: -40, w: 165, h: 78, label: 'API Gateway\n(HTTP/3)', style: { fill: '#ede9fe', stroke: '#6d28d9' } });
  const nOrders = createNode({ id: 'ms_orders', kind: 'rectangle', x: 10, y: -135, w: 168, h: 76, label: 'Order Service', style: { fill: '#d1fae5', stroke: '#047857' }, diff: { state: 'added', proposedBy: 'agt_arch', reason: 'Isolate order transactions', previous: null } });
  const nKafka = createNode({ id: 'ms_kafka', kind: 'rectangle', x: 10, y: 55, w: 168, h: 76, label: 'Event Bus\n(Kafka)', style: { fill: '#fef3c7', stroke: '#b45309' }, diff: { state: 'added', proposedBy: 'agt_arch', reason: 'Decouple async domain events', previous: null } });
  const nWorker = createNode({ id: 'ms_worker', kind: 'rectangle', x: 255, y: 55, w: 165, h: 76, label: 'Async Workers\n(x4 Pods)', style: { fill: '#e0e7ff', stroke: '#4338ca' } });
  const nDb = createNode({ id: 'ms_db', kind: 'cylinder', x: 255, y: -145, w: 165, h: 96, label: 'Postgres\nPrimary', style: { fill: '#fef3c7', stroke: '#b45309' } });
  const nNote = createNode({ id: 'ms_note', kind: 'sticky', x: 465, y: -55, w: 175, h: 122, label: '✓ Zero-downtime\nready · SLO 99.9%\nReviewed!', style: { fill: '#fef08a', fontSize: 18 } });

  const e1 = createEdge({ id: 'ms_e1', from: 'ms_client', to: 'ms_gw', label: 'HTTPS', routing: 'curved' });
  const e2 = createEdge({ id: 'ms_e2', from: 'ms_gw', to: 'ms_orders', label: 'gRPC', routing: 'curved', diff: { state: 'added', proposedBy: 'agt_arch', reason: 'Low-latency typed RPC', previous: null } });
  const e3 = createEdge({ id: 'ms_e3', from: 'ms_gw', to: 'ms_kafka', label: 'publish', routing: 'curved', diff: { state: 'added', proposedBy: 'agt_arch', reason: 'Emit order.created event', previous: null } });
  const e4 = createEdge({ id: 'ms_e4', from: 'ms_orders', to: 'ms_db', label: 'ACID', routing: 'curved' });
  const e5 = createEdge({ id: 'ms_e5', from: 'ms_kafka', to: 'ms_worker', label: 'consume', routing: 'elbow' });
  const e6 = createEdge({ id: 'ms_e6', from: 'ms_worker', to: 'ms_db', label: 'update', routing: 'curved' });

  return {
    name: 'Microservices Build',
    baseDoc,
    events: [
      makeEvent(0, 'agt_planner', 'add_node', nClient, 'Entry point for all client traffic', [-460, -180]),
      makeEvent(250, 'agt_arch', 'add_node', nOrders, 'Propose isolated Order microservice', [60, -210]),
      makeEvent(800, 'agt_planner', 'add_node', nGw, 'Place API Gateway in front of services', [-360, 0]),
      makeEvent(1050, 'agt_arch', 'add_node', nKafka, 'Add Kafka event bus for bursts', [90, -100]),
      makeEvent(1650, 'agt_planner', 'add_edge', e1, 'Connect clients over HTTPS', [-230, 0]),
      makeEvent(1850, 'agt_reviewer', 'add_node', nDb, 'Add transactional Postgres store', [360, -210]),
      makeEvent(2350, 'agt_arch', 'add_edge', e2, 'Wire gRPC path to Order Service', [-65, -95]),
      makeEvent(2550, 'agt_reviewer', 'add_node', nWorker, 'Add autoscaling worker pool', [360, 175]),
      makeEvent(3100, 'agt_arch', 'add_edge', e3, 'Publish events to Kafka', [-65, 90]),
      makeEvent(3350, 'agt_reviewer', 'add_edge', e4, 'Order Service persists to Postgres', [175, -95]),
      makeEvent(3850, 'agt_arch', 'add_edge', e5, 'Workers drain event queue', [175, 90]),
      makeEvent(4150, 'agt_reviewer', 'add_edge', e6, 'Workers commit state updates', [340, 20]),
      makeEvent(4650, 'agt_reviewer', 'add_node', nNote, 'Pin SLO verification sign-off', [420, -120]),
    ],
  };
}

export function buildAIPipelineChoreography() {
  const baseDoc = createDocument({
    boardId: 'choreo-ai-pipeline',
    title: 'Multi-Agent AI Pipeline (Live Build)',
    agents: [
      { id: 'agt_planner', role: 'Planner', color: '#8b5cf6', cursor: { x: -420, y: 0, active: true } },
      { id: 'agt_arch', role: 'Architect', color: '#06b6d4', cursor: { x: 0, y: -170, active: true } },
      { id: 'agt_reviewer', role: 'Reviewer', color: '#10b981', cursor: { x: 350, y: 120, active: true } },
    ],
  });

  const nPrompt = createNode({ id: 'ai_prompt', kind: 'ellipse', x: -430, y: -35, w: 145, h: 78, label: 'User Prompt\n+ Context', style: { fill: '#ede9fe', stroke: '#6d28d9' } });
  const nPlan = createNode({ id: 'ai_plan', kind: 'rectangle', x: -225, y: -35, w: 168, h: 78, label: 'Planner LLM\n(Task Graph)', style: { fill: '#e0f2fe', stroke: '#0369a1' } });
  const nRouter = createNode({ id: 'ai_router', kind: 'diamond', x: 10, y: -52, w: 175, h: 112, label: 'Tool Router\n(MCP)', style: { fill: '#d1fae5', stroke: '#047857' }, diff: { state: 'added', proposedBy: 'agt_arch', reason: 'Route calls across MCP tools safely', previous: null } });
  const nMem = createNode({ id: 'ai_mem', kind: 'cylinder', x: 255, y: -160, w: 160, h: 94, label: 'Vector\nMemory', style: { fill: '#fef3c7', stroke: '#b45309' } });
  const nTools = createNode({ id: 'ai_tools', kind: 'rectangle', x: 255, y: 55, w: 160, h: 78, label: 'Sandbox Tools\n(Code / Web)', style: { fill: '#fce7f3', stroke: '#be185d' } });
  const nEval = createNode({ id: 'ai_eval', kind: 'rectangle', x: 470, y: -35, w: 155, h: 78, label: 'Evaluator &\nVerifier', style: { fill: '#d1fae5', stroke: '#059669' }, diff: { state: 'added', proposedBy: 'agt_reviewer', reason: 'Catch hallucinations before reply', previous: null } });

  const e1 = createEdge({ id: 'ai_e1', from: 'ai_prompt', to: 'ai_plan', routing: 'curved' });
  const e2 = createEdge({ id: 'ai_e2', from: 'ai_plan', to: 'ai_router', label: 'plan', routing: 'curved' });
  const e3 = createEdge({ id: 'ai_e3', from: 'ai_router', to: 'ai_mem', label: 'recall', routing: 'curved' });
  const e4 = createEdge({ id: 'ai_e4', from: 'ai_router', to: 'ai_tools', label: 'invoke', routing: 'curved' });
  const e5 = createEdge({ id: 'ai_e5', from: 'ai_mem', to: 'ai_eval', routing: 'curved' });
  const e6 = createEdge({ id: 'ai_e6', from: 'ai_tools', to: 'ai_eval', routing: 'curved' });

  return {
    name: 'AI Agent Pipeline',
    baseDoc,
    events: [
      makeEvent(0, 'agt_planner', 'add_node', nPrompt, 'Capture user prompt & spatial context', [-460, -140]),
      makeEvent(300, 'agt_arch', 'add_node', nRouter, 'Add MCP Tool Router decision node', [95, -180]),
      makeEvent(850, 'agt_planner', 'add_node', nPlan, 'Decompose goal into DAG steps', [-290, -20]),
      makeEvent(1100, 'agt_reviewer', 'add_node', nEval, 'Add verification guardrail stage', [540, 140]),
      makeEvent(1650, 'agt_planner', 'add_edge', e1, 'Feed prompt into Planner LLM', [-290, 0]),
      makeEvent(1900, 'agt_arch', 'add_node', nMem, 'Attach vector memory store', [280, -210]),
      makeEvent(2400, 'agt_arch', 'add_node', nTools, 'Attach sandboxed execution tools', [280, 160]),
      makeEvent(2950, 'agt_planner', 'add_edge', e2, 'Dispatch structured plan to Router', [-60, 0]),
      makeEvent(3200, 'agt_arch', 'add_edge', e3, 'Query memory for past context', [180, -80]),
      makeEvent(3500, 'agt_arch', 'add_edge', e4, 'Execute selected MCP tools', [180, 70]),
      makeEvent(3950, 'agt_reviewer', 'add_edge', e5, 'Check memory citations', [415, -110]),
      makeEvent(4250, 'agt_reviewer', 'add_edge', e6, 'Verify tool outputs before sending', [415, 90]),
    ],
  };
}

export const CHOREOGRAPHIES = {
  microservices: { label: 'Microservices Build', fn: buildMicroservicesChoreography },
  'ai-pipeline': { label: 'AI Agent Pipeline', fn: buildAIPipelineChoreography },
  'pr-sprint': {
    label: 'PR #42 Diff Sprint',
    fn: () => {
      const doc = buildShowcaseDocument();
      return {
        name: 'PR #42 Diff Sprint',
        baseDoc: doc,
        events: doc.history.map((h, i) => ({
          t: i * 480,
          agentId: h.agentId,
          action: h.action,
          target: h.patch?.after || {},
          reason: h.reason,
          cursorPath: h.cursorPath || [],
          replayOnlyStep: h.step,
        })),
      };
    },
  },
};
