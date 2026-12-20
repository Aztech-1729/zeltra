export type NodeKind =
  | 'rectangle'
  | 'diamond'
  | 'ellipse'
  | 'cylinder'
  | 'sticky'
  | 'text'
  | 'frame'
  | 'freehand'
  | 'image';

export type EdgeRouting = 'straight' | 'curved' | 'elbow';

export type DiffState = 'committed' | 'added' | 'modified' | 'deleted';

export interface DiffMeta {
  state: DiffState;
  proposedBy: string | null;
  reason?: string | null;
  diffGroupId?: string | null;
  previous: Record<string, unknown> | null;
}

export interface NodeStyle {
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  strokeStyle?: 'solid' | 'dashed' | 'dotted';
  fillStyle?: 'solid' | 'sketch' | 'cross';
  roughness?: number;
  opacity?: number;
  fontSize?: number;
  fontStyle?: 'hand' | 'sans' | 'code';
  textAlign?: 'left' | 'center' | 'right';
  presentation?: 'card' | 'heading' | 'note' | 'badge';
  accent?: string;
  eyebrow?: string;
  theme?: 'light' | 'dark' | 'auto';
}

export interface CursorPoint {
  x: number;
  y: number;
  t: number;
}

export interface AgentCursor {
  x: number;
  y: number;
  active: boolean;
}

export interface ZeltraAgent {
  id: string;
  role: string;
  color: string;
  cursor: AgentCursor;
}

export type TaskStatus='todo'|'in_progress'|'blocked'|'done';
export type WorkflowMetadata={type:'plan',planId:string}|{type:'phase',planId:string,order:number}|{type:'task',planId:string,phaseId:string,order:number,status:TaskStatus,version:number,assignee:string,acceptance:string,dependencies:string[],evidence:string,updatedBy:string,updatedAt:number};

export interface ZeltraNode {
  workflow?: WorkflowMetadata;
  component?: ComponentSnapshot;
  id: string;
  kind: NodeKind;
  x: number;
  y: number;
  w: number;
  h: number;
  label?: string;
  src?: string;
  locked?: boolean;
  groupId?: string;
  points?: Array<{ x: number; y: number }>;
  seed?: number;
  style?: NodeStyle;
  diff: DiffMeta;
}

export interface ZeltraEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
  routing?: EdgeRouting;
  fromPort?: 'north' | 'east' | 'south' | 'west';
  toPort?: 'north' | 'east' | 'south' | 'west';
  arrowStart?: boolean;
  arrowEnd?: boolean;
  style?: Pick<NodeStyle, 'stroke' | 'strokeWidth' | 'strokeStyle' | 'roughness'>;
  seed?: number;
  diff: DiffMeta;
}

export interface SpatialPrompt {
  id: string;
  bounds: { x: number; y: number; w: number; h: number };
  loopPoints?: Array<{ x: number; y: number }>;
  targetIds: string[];
  instruction: string;
  status: 'pending' | 'resolved' | 'dismissed';
  createdAt?: number;
}

export interface HistoryEntry {
  step: number;
  ts: number;
  agentId: string;
  action:
    | 'create_node'
    | 'update_node'
    | 'delete_node'
    | 'create_edge'
    | 'update_edge'
    | 'delete_edge'
    | 'propose_add'
    | 'propose_edit'
    | 'propose_delete'
    | 'resolve_accept'
    | 'resolve_reject'
    | 'spatial_prompt';
  targetId: string;
  cursorPath?: CursorPoint[];
  reason?: string;
  patch: {
    kind?: 'node' | 'edge' | 'spatialPrompt';
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
  };
}

export interface ZeltraDocument {
  schemaVersion: '1.0';
  boardId: string;
  title?: string;
  viewport: { x: number; y: number; zoom: number };
  agents: ZeltraAgent[];
  nodes: ZeltraNode[];
  edges: ZeltraEdge[];
  spatialPrompts: SpatialPrompt[];
  history: HistoryEntry[];
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  document?: ZeltraDocument;
}

export const NODE_KINDS: readonly NodeKind[];
export const EDGE_ROUTINGS: readonly EdgeRouting[];
export const DIFF_STATES: readonly DiffState[];

export function createDocument(overrides?: Partial<ZeltraDocument>): ZeltraDocument;
export function createNode(partial?: Partial<ZeltraNode>): ZeltraNode;
export function createEdge(partial: Partial<ZeltraEdge> & { from: string; to: string }): ZeltraEdge;
export function createDiffMeta(partial?: Partial<DiffMeta>): DiffMeta;
export function validateDocument(input: unknown): ValidationResult;
export function normalizeDocument(input: unknown): ZeltraDocument;
export function generateId(prefix?: string): string;

export interface ComponentSnapshot { id: string; name: string; category: string; source: string; license: string; sourceId?: string; revision?: string; icon: { body: string; width: number; height: number; left?: number; top?: number; color?: string }; }
