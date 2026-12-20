// External agent demo via the same authenticated bridge used by MCP clients.
const PORT=Number(process.env.ZELTRA_PORT||4477);
const url='http://127.0.0.1:'+PORT;
const sessionResponse=await fetch(url+'/api/session');
if(!sessionResponse.ok)throw Error('Run npm start first');
const session=await sessionResponse.json();
if(session.service!=='zeltra-bridge-v2')throw Error('Unexpected bridge');
async function call(name,args={}){
  const r=await fetch(url+'/api/tool',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+session.token},body:JSON.stringify({name,args})});
  const result=await r.json();if(!r.ok)throw Error(result.error);return JSON.parse(result.text);
}
for(const [x,y] of [[120,-210],[220,-180],[320,-160],[390,-135],[435,-75],[470,0],[450,90],[390,140]]){
  await call('move_agent_cursor',{agentId:'agt_arch',x,y});await new Promise(r=>setTimeout(r,95));
}
const doc=await call('get_board');
const id='node_live_'+Date.now().toString(36);
await call('propose_diagram_diff',{agentId:'agt_arch',diffGroupId:'live_cli_demo',reason:'External agent proposes a live read replica',addNodes:[{id,kind:'cylinder',x:685,y:80,label:'Read Replica (Live Agent)'}],addEdges:doc.nodes.some(n=>n.id==='node_db'&&n.diff?.state!=='deleted')?[{from:'node_db',to:id,label:'replicate'}]:[]});
console.log('Proposed a live read replica on the shared board.');
