// Single-owner, loopback-only board server. No external runtime dependencies.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const MAX_BYTES = 8 * 1024 * 1024;
const MAGIC='zeltra-bridge-v5';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.map':'application/json; charset=utf-8','.txt':'text/plain; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.webp':'image/webp','.ico':'image/x-icon','.woff2':'font/woff2'};
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const safeJson=(s)=>{try{return JSON.parse(s);}catch{throw fail('Invalid JSON');}};
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b));
const validCursor=m=>typeof m.agentId==='string'&&m.agentId.length>0&&[m.x,m.y].every(v=>Number.isFinite(v)&&Math.abs(v)<=1e6);
const safeId=v=>typeof v==='string'&&v.length>0&&v.length<=128?v:undefined;
const CURSOR_TTL_MS=30_000;
const MAX_LIVE_CURSORS=64;
const NO_CACHE={'Cache-Control':'no-store, no-cache, must-revalidate','Pragma':'no-cache','Expires':'0','X-Content-Type-Options':'nosniff'};
function renameWithRetrySync(tmp,dest,attempts=5){
  for(let i=0;i<attempts;i++){
    try{fs.renameSync(tmp,dest);return;}
    catch(err){
      if(i===attempts-1||!['EPERM','EBUSY','EACCES'].includes(err.code))throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,15*(i+1));
    }
  }
}

export function encodeFrame(payload,opcode=1) {
  const data=Buffer.isBuffer(payload)?payload:Buffer.from(payload);
  const n=data.length;
  const header=Buffer.alloc(n<126?2:n<=65535?4:10);
  header[0]=0x80|opcode;
  if(n<126)header[1]=n;
  else if(n<=65535){header[1]=126;header.writeUInt16BE(n,2);}
  else{header[1]=127;header.writeBigUInt64BE(BigInt(n),2);}
  return Buffer.concat([header,data]);
}

// A decoder owns its TCP remainder and fragmented-message state per connection.
export function createFrameDecoder(onMessage,onControl,maxBytes=MAX_BYTES) {
  let buffer=Buffer.alloc(0), fragments=[], total=0, fragmented=false;
  const utf8=new TextDecoder('utf-8',{fatal:true});
  const finish=data=>{let str;try{str=utf8.decode(data);}catch{throw fail('Invalid UTF-8');}onMessage(str);};
  return chunk=>{
    if(buffer.length+chunk.length>maxBytes+65536)throw fail('Frame buffer too large');
    buffer=Buffer.concat([buffer,chunk]);
    let offset=0;
    while(buffer.length-offset>=2){
      const first=buffer[offset],second=buffer[offset+1],fin=Boolean(first&128),op=first&15,control=op>=8;
      if((first&112)||!(second&128)||![0,1,8,9,10].includes(op))throw fail('Invalid WebSocket frame');
      let n=second&127, p=offset+2;
      if(n===126){if(buffer.length-p<2)break;n=buffer.readUInt16BE(p);p+=2;if(n<126)throw fail('Noncanonical length');}
      else if(n===127){if(buffer.length-p<8)break;const big=buffer.readBigUInt64BE(p);p+=8;if(big<65536n||big>BigInt(maxBytes))throw fail('Frame too large');n=Number(big);}
      if(n>maxBytes||(control&&(!fin||n>125)))throw fail('Invalid frame length');
      if(buffer.length-p<4+n)break;
      const mask=buffer.subarray(p,p+4);p+=4;
      const data=Buffer.from(buffer.subarray(p,p+n));
      for(let i=0;i<n;i++)data[i]^=mask[i%4];
      offset=p+n;
      if(control){onControl(op,data);if(op===8){buffer=Buffer.alloc(0);return;}continue;}
      if(op===1){if(fragmented)throw fail('Unexpected text frame');if(fin){finish(data);continue;}fragmented=true;}
      else if(!fragmented)throw fail('Unexpected continuation');
      fragments.push(data);total+=n;
      if(total>maxBytes||fragments.length>4096)throw fail('Fragmented message too large');
      if(fin){finish(Buffer.concat(fragments,total));fragments=[];total=0;fragmented=false;}
    }
    buffer=Buffer.from(buffer.subarray(offset));
  };
}

function defaultFile(port){return port===0?':memory:':path.join(os.homedir(),'.zeltra','board-'+port+'.json');}
function createStore(file,makeDocument,validate){
  const normalized=doc=>{const r=validate(doc);if(!r.ok)throw fail(r.errors.join('; ').slice(0,1000));return r.document;};
  let state={storeId:crypto.randomUUID(),revision:0,doc:normalized(makeDocument())};
  if(file!==':memory:'&&fs.existsSync(file)){
    const saved=safeJson(fs.readFileSync(file,'utf8'));
    if(typeof saved.storeId!=='string'||!Number.isSafeInteger(saved.revision)||saved.revision<0)throw Error('Invalid board state file; restore it before starting Zeltra');
    state={storeId:saved.storeId,revision:saved.revision,doc:normalized(saved.doc)};
  }
  function persist(next){
    const content=JSON.stringify(next);
    if(Buffer.byteLength(content)>MAX_BYTES-4096)throw fail('Board exceeds size limit',413);
    if(file!==':memory:'){
      const dir=path.dirname(path.resolve(file));fs.mkdirSync(dir,{recursive:true,mode:0o700});
      const tmp=path.join(dir,'.zeltra-'+crypto.randomUUID()+'.tmp');
      try{fs.writeFileSync(tmp,content,{mode:0o600,flag:'wx',flush:true});renameWithRetrySync(tmp,path.resolve(file));}
      finally{try{fs.unlinkSync(tmp);}catch{}}
    }
  }
  persist(state);
  return {
    get:()=>state,
    replace(doc,revision,storeId){
      if(revision!==state.revision||storeId!==state.storeId)throw fail('Board revision conflict',409);
      const next={storeId:state.storeId,revision:state.revision+1,doc:normalized(doc)};
      persist(next);state=next;return state;
    }
  };
}

export async function discoverBridge(port){
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid bridge port');
  const r=await fetch('http://127.0.0.1:'+port+'/api/session',{signal:AbortSignal.timeout(1500)});
  if(!r.ok)throw Error('Session unavailable');
  const s=await r.json();
  if(s.service!==MAGIC||typeof s.token!=='string'||s.port!==port)
    throw Object.assign(new Error('Incompatible service on port '+port+'. Stop the old Zeltra bridge before starting this version.'),{code:'ZELTRA_INCOMPATIBLE'});
  return s;
}

function defaultDiffStats(doc){
  let added=0,modified=0,deleted=0;
  for(const item of [...(doc.nodes||[]),...(doc.edges||[])]){
    const s=item.diff?.state;
    if(s==='added')added++;
    else if(s==='modified')modified++;
    else if(s==='deleted')deleted++;
  }
  return {added,modified,deleted,total:added+modified+deleted};
}

export function createBridge({port=4477,root,makeDocument,validate,runTool,stateFile,catalog,packJobs,version='0.5.2',workspaceView,launchWorkspace,humanTaskUpdate,countDiffStats=defaultDiffStats}){
  const token=crypto.randomBytes(32).toString('hex'), browserToken=crypto.randomBytes(32).toString('hex'), clients=new Set(), liveCursors=new Map();
  const startedAt=Date.now();
  let store,session,lastLaunch=0,cursorSeq=0,cursorTimer=null;
  const rootReal=fs.realpathSync(root);
  function allowed(req){
    const host=req.headers.host;
    return (host==='127.0.0.1:'+session.port||host==='localhost:'+session.port)
      && (!req.headers.origin||req.headers.origin==='http://'+host)
      && !['cross-site','same-site'].includes(req.headers['sec-fetch-site']);
  }
  const authorized=req=>same(req.headers.authorization,'Bearer '+token);
  const json=(res,status,obj)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8',...NO_CACHE});res.end(JSON.stringify(obj));};
  function pruneClients(){
    for(const s of clients)if(s.destroyed||!s.writable)clients.delete(s);
    return clients.size;
  }
  function sendFrame(socket,frame,byteLen){
    if(socket.destroyed||!socket.writable){clients.delete(socket);return;}
    if(socket.writableLength>MAX_BYTES*2||byteLen>MAX_BYTES){clients.delete(socket);socket.destroy();return;}
    try{socket.write(frame);}catch{clients.delete(socket);socket.destroy();}
  }
  function send(socket,obj){
    if(socket.destroyed||!socket.writable){clients.delete(socket);return;}
    const payload=JSON.stringify(obj),len=Buffer.byteLength(payload);
    if(socket.writableLength>MAX_BYTES*2||len>MAX_BYTES){clients.delete(socket);socket.destroy();return;}
    try{socket.write(encodeFrame(payload));}catch{clients.delete(socket);socket.destroy();}
  }
  const snapshot=(extra={})=>({type:'doc_update',...store.get(),...extra});
  const AGENT_ID_RE=/^[A-Za-z0-9_.:-]{1,48}$/;
  const HEX_COLOR_RE=/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
  const cleanText=(v,max)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,max):undefined;
  // Presence is transient and ordered independently of document revisions.
  function cursorEvent(agentId,entry,now=Date.now()){
    return {type:'cursor_move',agentId,...entry,serverNow:now};
  }
  function removeCursor(agentId,reason,now=Date.now()){
    const prev=liveCursors.get(agentId);
    if(!prev)return;
    liveCursors.delete(agentId);
    broadcast(cursorEvent(agentId,{x:prev.x,y:prev.y,ts:now,seq:++cursorSeq,active:false,reason},now));
  }
  function expireCursors(now=Date.now()){
    for(const [id,cur] of liveCursors)if(now-cur.ts>=CURSOR_TTL_MS)removeCursor(id,'expired',now);
  }
  function scheduleCursorExpiry(){
    clearTimeout(cursorTimer);cursorTimer=null;
    if(!liveCursors.size)return;
    const now=Date.now();
    const next=Math.min(...Array.from(liveCursors.values(),c=>c.ts+CURSOR_TTL_MS));
    cursorTimer=setTimeout(()=>{expireCursors();scheduleCursorExpiry();},Math.max(1,next-now));
    cursorTimer.unref?.();
  }
  function recordCursor(agentId,x,y,meta={}){
    const ts=Date.now();
    expireCursors(ts);
    if(meta.active===false){
      liveCursors.delete(agentId);
      scheduleCursorExpiry();
      return {x,y,ts,seq:++cursorSeq,active:false,reason:'dismissed'};
    }
    const prev=liveCursors.get(agentId)||{};
    if(!liveCursors.has(agentId)&&liveCursors.size>=MAX_LIVE_CURSORS){
      removeCursor(liveCursors.keys().next().value,'capacity',ts);
    }
    const entry={x,y,ts,seq:++cursorSeq,active:true,
      ...(meta.role!==undefined?{role:meta.role}:prev.role!==undefined?{role:prev.role}:{}),
      ...(meta.color!==undefined?{color:meta.color}:prev.color!==undefined?{color:prev.color}:{}),
      ...(meta.label!==undefined?{label:meta.label}:prev.label!==undefined?{label:prev.label}:{}),
    };
    liveCursors.delete(agentId);
    liveCursors.set(agentId,entry);
    scheduleCursorExpiry();
    return entry;
  }
  function sendPresenceSync(socket,extra={}){
    const now=Date.now();
    expireCursors(now);scheduleCursorExpiry();
    const cursors=Array.from(liveCursors,([id,cur])=>cursorEvent(id,cur,now));
    // Atomic authoritative presence, including the empty case. Legacy clients
    // still receive the individual replay messages; new clients ignore duplicates.
    send(socket,snapshot({...extra,cursorSnapshot:{seq:cursorSeq,serverNow:now,cursors}}));
    for(const msg of cursors)send(socket,msg);
  }
  function broadcast(obj){
    if(!pruneClients())return;
    const payload=JSON.stringify(obj),len=Buffer.byteLength(payload);
    if(len>MAX_BYTES)return;
    const frame=encodeFrame(payload);
    for(const s of [...clients])sendFrame(s,frame,len);
  }
  function call(name,args={}){
    if(typeof name!=='string'||!name)throw fail('Tool name must be a non-empty string');
    if(!args||typeof args!=='object'||Array.isArray(args))throw fail('Tool arguments must be an object');
    if(name==='resolve_diff')throw fail('Human review required in Zeltra UI',403);
    const current=store.get();
    if(args.expectedRevision!==undefined||args.expectedStoreId!==undefined){if(args.expectedRevision!==current.revision||args.expectedStoreId!==current.storeId)throw fail('Board revision conflict; refresh before proposing',409);}
    if(name==='show_workspace'){
      if(!workspaceView)throw fail('Workspace unavailable');
      const result=workspaceView(current,args,session.port);
      if(args.openBrowser===true){
        const liveClients=pruneClients();
        if(liveClients>0&&args.forceNewWindow!==true){
          broadcast({type:'focus_plan',planId:result.plan?.id??null,view:result.view});
          result.launch={requested:false,reused:true,clients:liveClients,message:'Reused open Zeltra canvas window and focused workspace.'};
        }else if(Date.now()-lastLaunch<2000){
          result.launch={requested:false,message:'A browser launch was requested recently; use the URL.'};
        }else{
          lastLaunch=Date.now();
          result.launch=launchWorkspace?.(session.port,result.localUrl)||{requested:false};
        }
      }
      return JSON.stringify(result);
    }
    if(name==='move_agent_cursor'){
      if(typeof args.agentId!=='string'||!AGENT_ID_RE.test(args.agentId))throw fail('Invalid agentId');
      if(!validCursor(args))throw fail('Invalid cursor coordinates');
      if(args.color!==undefined&&(typeof args.color!=='string'||!HEX_COLOR_RE.test(args.color.trim())))throw fail('Invalid cursor color; expected #rgb or #rrggbb');
      if(args.active!==undefined&&typeof args.active!=='boolean')throw fail('Invalid cursor active flag');
      const role=cleanText(args.role,32);
      const label=cleanText(args.label,40);
      const color=args.color!==undefined?args.color.trim().toLowerCase():undefined;
      const meta={
        ...(role!==undefined?{role}:{}),
        ...(color!==undefined?{color}:{}),
        ...(label!==undefined?{label}:{}),
        active:args.active!==false,
      };
      const entry=recordCursor(args.agentId,args.x,args.y,meta);
      broadcast(cursorEvent(args.agentId,entry));
      return JSON.stringify({ok:true,agentId:args.agentId,active:entry.active,...(entry.role?{role:entry.role}:{}),...(entry.color?{color:entry.color}:{})});
    }
    const doc=structuredClone(current.doc);
    const text=runTool(doc,name,args);
    if(['propose_diagram_diff','propose_diagram','propose_typed_diagram','propose_project_plan','update_task_status'].includes(name)||(['auto_layout','refine_diagram'].includes(name)&&args.apply===true)){
      if(name!=='update_task_status'||!JSON.parse(text).unchanged){store.replace(doc,current.revision,current.storeId);broadcast(snapshot());}
    }
    return text;
  }
  async function readBody(req){
    const parts=[];let n=0;
    for await(const chunk of req){n+=chunk.length;if(n>MAX_BYTES)throw fail('Request too large',413);parts.push(chunk);}
    const parsed=safeJson(Buffer.concat(parts).toString('utf8'));
    if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw fail('JSON object required');
    return parsed;
  }
  const server=http.createServer(async(req,res)=>{
    try{
      if(!session||!allowed(req))return json(res,403,{error:'Forbidden host or origin'});
      if(typeof req.url!=='string'||!req.url.startsWith('/'))return json(res,400,{error:'Invalid request target'});
      const url=new URL(req.url,'http://'+req.headers.host);
      if(url.pathname==='/api/session'&&req.method==='GET'){
        if(req.headers['sec-fetch-site']==='same-origin' && req.headers['sec-fetch-mode']==='cors')
          return json(res,200,{...session,token:browserToken});
        // Native local clients get an agent-only credential, never the UI token.
        if(req.headers.origin||req.headers['sec-fetch-site'])return json(res,403,{error:'Use the same-origin browser UI'});
        return json(res,200,session);
      }
      if(url.pathname==='/health'&&req.method==='GET'){
        expireCursors();
        const current=store.get();
        return json(res,200,{
          ok:true,
          service:MAGIC,
          version,
          clients:pruneClients(),
          activeCursors:liveCursors.size,
          revision:current.revision,
          nodes:current.doc.nodes.length,
          edges:current.doc.edges.length,
          pending:countDiffStats(current.doc),
          uptimeMs:Math.max(0,Date.now()-startedAt),
        });
      }
      if(url.pathname==='/api/workspace'){
        if(!workspaceView)return json(res,404,{error:'Workspace unavailable'});
        if(!same(req.headers.authorization,'Bearer '+browserToken)||req.headers['sec-fetch-site']!=='same-origin'||req.headers['sec-fetch-mode']!=='cors')return json(res,403,{error:'Same-origin browser workspace authorization required'});
        if(req.method==='GET'){const args={};for(const key of ['planId','view','theme'])if(url.searchParams.has(key))args[key]=url.searchParams.get(key);return json(res,200,workspaceView(store.get(),args,session.port));}
        if(req.method==='POST'&&humanTaskUpdate){
          if(!String(req.headers['content-type']||'').startsWith('application/json'))return json(res,415,{error:'JSON required'});
          const body=await readBody(req),current=store.get();
          if(body.storeId!==current.storeId||body.revision!==current.revision)throw fail('Board changed; refresh the workspace',409);
          const doc=structuredClone(current.doc),result=humanTaskUpdate(doc,body);
          if(!result.unchanged){store.replace(doc,current.revision,current.storeId);broadcast(snapshot());}
          return json(res,200,result);
        }
        return json(res,405,{error:'Method not allowed'});
      }
      if(url.pathname==='/api/asset-job'){
        if(!packJobs)return json(res,404,{error:'Pack installation unavailable'});
        // UI credential + same-origin browser fetch only. Local OS processes remain trusted.
        if(!same(req.headers.authorization,'Bearer '+browserToken)||req.headers['sec-fetch-site']!=='same-origin'||req.headers['sec-fetch-mode']!=='cors')return json(res,403,{error:'Browser installation authorization required'});
        if(req.method==='GET')return json(res,200,packJobs.snapshot());
        if(req.method==='POST'){
          if(!String(req.headers['content-type']||'').startsWith('application/json'))return json(res,415,{error:'JSON required'});
          const body=await readBody(req);
          if(body?.action==='install')return json(res,202,packJobs.start(body.target));
          if(body?.action==='cancel')return json(res,200,packJobs.cancel());
          return json(res,400,{error:'Unsupported asset action'});
        }
        return json(res,405,{error:'Method not allowed'});
      }
      if((url.pathname==='/api/components'||url.pathname==='/api/component-packs')&&req.method==='GET'){
        if(!catalog)return json(res,404,{error:'Catalog unavailable'});
        if(!authorized(req)&&!same(req.headers.authorization,'Bearer '+browserToken))return json(res,401,{error:'Unauthorized'});
        if(url.pathname==='/api/component-packs')return json(res,200,catalog.packs());
        const p=url.searchParams;
        return json(res,200,catalog.search({query:p.get('q')||'',category:p.get('category')||'',pack:p.get('pack')||'',limit:Math.min(48,Number(p.get('limit'))||36),offset:Number(p.get('offset'))||0,includeIcons:true}));
      }
      if(url.pathname==='/api/board'&&req.method==='GET'){
        if(!authorized(req))return json(res,401,{error:'Unauthorized'});
        return json(res,200,store.get());
      }
      if(url.pathname==='/api/tool'&&req.method==='POST'){
        if(!authorized(req))return json(res,401,{error:'Unauthorized'});
        const body=await readBody(req);
        return json(res,200,{text:call(body.name,body.args)});
      }
      if(req.method!=='GET'&&req.method!=='HEAD')return json(res,405,{error:'Method not allowed'});
      const clean=decodeURIComponent(url.pathname);
      if(clean.includes('\0'))return json(res,403,{error:'Forbidden path'});
      const relative=clean==='/'?'web/index.html':clean.startsWith('/packages/')?clean.slice(10):/^\/(engine|schema|components)\//.test(clean)?clean.slice(1):'web'+clean;
      const parts=relative.split('/');
      if(!['web','engine','schema','components'].includes(parts[0])||parts.some(p=>!p||p==='..'||p.startsWith('.')||p.includes('\\')))return json(res,403,{error:'Forbidden path'});
      const publicComponentModules=new Set(['catalog.js','core.js','diagram.js','layout.js','templates.js','suggestions.js','professional.js']);
      if(parts[0]==='components'&&(parts.length!==2||!publicComponentModules.has(parts[1])))return json(res,403,{error:'Forbidden path'});
      let real;
      try{real=fs.realpathSync(path.resolve(rootReal,relative));}catch{return json(res,404,{error:'Not found'});}
      const within=path.relative(rootReal,real);
      const actualParts=within.split(path.sep);
      const publicRoot=['web','schema','engine'].includes(actualParts[0])||(actualParts[0]==='components'&&actualParts.length===2&&publicComponentModules.has(actualParts[1]));
      if(within.startsWith('..')||path.isAbsolute(within)||!publicRoot||!fs.statSync(real).isFile())return json(res,403,{error:'Forbidden path'});
      const type=mime[path.extname(real).toLowerCase()];
      if(!type)return json(res,404,{error:'Not found'});
      res.writeHead(200,{'Content-Type':type,...NO_CACHE,
        'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' ws://127.0.0.1:"+session.port+" ws://localhost:"+session.port+"; object-src 'none'; frame-ancestors 'none'; base-uri 'none'"});
      if(req.method==='HEAD')return res.end();
      fs.createReadStream(real).on('error',()=>res.destroy()).pipe(res);
    }catch(err){if(!res.headersSent)json(res,err.status||400,{error:err.message});else res.destroy();}
  });
  server.requestTimeout=15000;
  server.on('upgrade',(req,socket,head)=>{
    try{
      if(!session||!allowed(req)){
        socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return;
      }
      const url=new URL(req.url,'http://'+req.headers.host);
      const key=req.headers['sec-websocket-key'];
      if(req.method!=='GET'||url.pathname!=='/ws'||!same(url.searchParams.get('token'),browserToken)||req.headers.origin!=='http://'+req.headers.host||req.headers['sec-websocket-version']!=='13'||req.headers.upgrade?.toLowerCase()!=='websocket'||!String(req.headers.connection).toLowerCase().split(',').map(s=>s.trim()).includes('upgrade')||typeof key!=='string'||Buffer.from(key,'base64').length!==16||clients.size>=64){
        socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return;
      }
      const accept=crypto.createHash('sha1').update(key+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
      socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+accept+'\r\n\r\n');
      clients.add(socket);socket.setNoDelay(true);socket.setKeepAlive(true,30000);sendPresenceSync(socket);
      const decoder=createFrameDecoder(raw=>{
        let msg;
        try{
          msg=safeJson(raw);
          if(msg.type==='doc_update'){
            store.replace(msg.doc,msg.revision,msg.storeId);
            broadcast(snapshot({requestId:safeId(msg.requestId),clientId:safeId(msg.clientId)}));
          }else if(msg.type==='cursor_move'&&validCursor(msg)&&store.get().doc.agents.some(a=>a.id===msg.agentId)){
            const entry=recordCursor(msg.agentId,msg.x,msg.y);
            broadcast(cursorEvent(msg.agentId,entry));
          }else if(msg.type==='sync_request'){
            sendPresenceSync(socket,{requestId:safeId(msg.requestId)});
          }else throw fail('Unsupported bridge message');
        }catch(err){send(socket,{type:err.status===409?'conflict':'error',error:err.message,requestId:safeId(msg?.requestId),...(err.status===409?store.get():{})});}
      },(op,data)=>{
        if(socket.destroyed||!socket.writable){clients.delete(socket);return;}
        try{
          if(op===9)socket.write(encodeFrame(data,10));
          if(op===8){clients.delete(socket);socket.end(encodeFrame(Buffer.alloc(0),8));}
        }catch{clients.delete(socket);socket.destroy();}
      });
      const feed=chunk=>{try{decoder(chunk);}catch{clients.delete(socket);if(!socket.destroyed)socket.end(encodeFrame(Buffer.from([3,234]),8));socket.destroy();}};
      socket.on('data',feed);socket.on('end',()=>clients.delete(socket));socket.on('close',()=>clients.delete(socket));socket.on('error',()=>{clients.delete(socket);socket.destroy();});
      if(head.length)feed(head);
    }catch{socket.destroy();}
  });
  return {
    async start(){
      await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',()=>{server.removeListener('error',reject);resolve();});});
      try{
        store=createStore(stateFile||defaultFile(port),makeDocument,validate);
        session={service:MAGIC,port:server.address().port,token,ownerPid:process.pid,version};
        return session;
      }catch(err){server.closeAllConnections?.();server.close();throw err;}
    },
    call,
    close(){clearTimeout(cursorTimer);cursorTimer=null;packJobs?.close();for(const s of clients)s.destroy();clients.clear();liveCursors.clear();server.closeAllConnections?.();server.close();}
  };
}
