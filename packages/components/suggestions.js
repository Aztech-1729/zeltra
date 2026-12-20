// Local explainable architecture suggestions. No model, network requests or
// assumptions that the user's system necessarily needs a particular vendor.
import {CORE,exactComponent,componentSummary} from './catalog.js';
const choices={
  'core:web-client':[['core:api-gateway','Route client traffic through an API gateway','HTTPS']],
  'core:mobile-client':[['core:api-gateway','Centralize mobile API requests','HTTPS']],
  'core:web-mobile':[['core:api-gateway','Route client traffic through an API gateway','HTTPS']],
  'core:api-gateway':[['core:service','Route requests to an application service','HTTP'],['core:identity','Consider centralizing request authentication','Auth']],
  'core:service':[['core:database','Consider persistent storage for application data','Read/write'],['core:queue','Consider a queue for asynchronous tasks','Publish'],['core:metrics','Consider monitoring service health','Metrics']],
  'core:fastapi':[['core:database','Consider persistent storage for API data','Read/write'],['core:queue','Consider asynchronous processing','Publish'],['core:metrics','Consider monitoring API latency and errors','Metrics']],
  'core:worker':[['core:metrics','Consider monitoring worker throughput','Metrics'],['core:logs','Consider collecting worker logs','Logs']],
  'core:ai-agent':[['core:mcp','Connect tools through an MCP interface','MCP']],
  'core:claude-code':[['core:mcp','Connect local tools through MCP','MCP']],
  'core:codex':[['core:mcp','Connect local tools through MCP','MCP']],
  'core:llm':[['core:metrics','Consider monitoring inference latency','Metrics']],
  'core:embeddings':[['core:vector-database','Store vectors for retrieval if needed','Vectors']],
  'core:kubernetes':[['core:metrics','Consider monitoring cluster health','Metrics'],['core:logs','Consider centralized log collection','Logs']]
};
const categoryChoices={
  Databases:[['core:metrics','Consider database health and query monitoring','Metrics'],['core:cloud-storage','Consider a backup destination','Backup']],
  Queues:[['core:worker','Consider a consumer for queued events','Consume']],
  Monitoring:[['core:alert','Consider alerting on significant failures','Alert']],
};
function identity(n){if(n.component)return {id:n.component.id,category:n.component.category};const label=String(n.label||'').trim().split(/\n|\(/)[0].trim();const e=exactComponent(CORE,label)?.entry;return e?{id:e.id,category:e.category}:{};}
const matchConnected=(suggested,other)=>suggested.id===other.id||suggested.id==='core:database'&&other.category==='Databases'||suggested.id==='core:queue'&&other.category==='Queues'||suggested.id==='core:metrics'&&other.category==='Monitoring';
export function contextualSuggestions(doc,nodeId){
  const n=doc.nodes.find(n=>n.id===nodeId);
  if(!n||n.diff?.state!=='committed'||n.locked||['frame','text','image','freehand','sticky'].includes(n.kind))return [];
  const source=identity(n),neighbors=new Set();
  for(const e of doc.edges)if(e.diff?.state!=='deleted'){if(e.from===nodeId)neighbors.add(e.to);if(e.to===nodeId)neighbors.add(e.from);}
  const connected=doc.nodes.filter(n=>neighbors.has(n.id)&&n.diff?.state!=='deleted').map(identity);
  const options=choices[source.id]||categoryChoices[source.category]||[];
  return options.flatMap(([id,reason,edgeLabel])=>{
    const c=CORE.find(c=>c.id===id);if(!c||connected.some(x=>matchConnected(c,x)))return [];
    return [{sourceId:n.id,component:componentSummary(c),reason,edgeLabel}];
  }).slice(0,3);
}
