(function(){
  document.body.classList.add('mcp-app');
  let seq=0,initialized=false,disposed=false,hostOrigin='*',hostContext={},pendingRefresh=false,auto=true;
  const pending=new Map();
  const send=message=>window.parent.postMessage({jsonrpc:'2.0',...message},hostOrigin);
  function rpc(method,params={}){
    if(disposed)return Promise.reject(Error('Workspace closed'));
    return new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('MCP host did not respond'));},15000);pending.set(id,{resolve,reject,timer});send({id,method,params});});
  }
  function fromResult(result){
    if(result?.isError)throw Error(result.content?.find(c=>c.type==='text')?.text||'Tool failed');
    if(result?.structuredContent?.kind==='zeltra-workspace')return result.structuredContent;
    const text=result?.content?.find(c=>c.type==='text')?.text;if(!text)throw Error('No workspace data');
    return JSON.parse(text);
  }
  const ui=window.ZeltraWorkspaceUI({
    embedded:true,
    read:async args=>{if(!initialized)throw Error('MCP host not initialized');return fromResult(await rpc('tools/call',{name:'show_workspace',arguments:{...args,openBrowser:false}}));},
    open:async url=>{await rpc('ui/open-link',{url});},
    fullscreen:async()=>{const mode=hostContext.displayMode==='fullscreen'?'inline':'fullscreen';if(!hostContext.availableDisplayModes?.includes(mode))throw Error('This host does not provide that display mode. Open the local workspace instead.');const r=await rpc('ui/request-display-mode',{mode});hostContext.displayMode=r.mode;},
    setLive:v=>{auto=v;}
  });
  function applyContext(c){hostContext={...hostContext,...c};if(c?.theme)ui.initial({theme:c.theme==='dark'?'dark':'light'});document.getElementById('fullscreen').disabled=!hostContext.availableDisplayModes?.includes('fullscreen');}
  window.addEventListener('message',event=>{
    if(event.source!==window.parent||disposed||!event.data||event.data.jsonrpc!=='2.0')return;
    if(hostOrigin!=='*'&&event.origin!==hostOrigin)return;
    const m=event.data;
    if(m.id!==undefined&&pending.has(m.id)&&(Object.hasOwn(m,'result')||Object.hasOwn(m,'error'))){const p=pending.get(m.id);if(!initialized&&event.origin!=='null'&&event.origin)hostOrigin=event.origin;pending.delete(m.id);clearTimeout(p.timer);if(m.error)p.reject(Error(m.error.message||'MCP host error'));else p.resolve(m.result);return;}
    if(!initialized)return;
    try{
      if(m.method==='ui/notifications/tool-input')ui.initial(m.params?.arguments);
      else if(m.method==='ui/notifications/tool-result')ui.apply(fromResult(m.params));
      else if(m.method==='ui/notifications/tool-cancelled')ui.notice('Workspace request cancelled.');
      else if(m.method==='ui/notifications/host-context-changed')applyContext(m.params);
      else if(m.method==='ping'&&m.id!==undefined)send({id:m.id,result:{}});
      else if(m.method==='ui/resource-teardown'){if(m.id!==undefined)send({id:m.id,result:{}});disposed=true;ui.dispose();for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('Workspace closed'));}pending.clear();}
      else if(m.id!==undefined&&typeof m.method==='string')send({id:m.id,error:{code:-32601,message:'Unsupported view request'}});
    }catch(e){ui.notice(e.message,true);}
  });
  rpc('ui/initialize',{protocolVersion:'2026-01-26',appInfo:{name:'Zeltra Live Workspace',version:'1.0.0'},appCapabilities:{availableDisplayModes:['inline','fullscreen']}}).then(r=>{
    initialized=true;applyContext(r.hostContext||{});send({method:'ui/notifications/initialized',params:{}});ui.connection('Connected to MCP host','live');
  }).catch(e=>{ui.connection('MCP host unavailable','error');ui.notice(e.message,true);});
  setInterval(async()=>{if(!initialized||disposed||!auto||document.hidden||pendingRefresh)return;pendingRefresh=true;try{await ui.refresh();}finally{pendingRefresh=false;}},4000);
  let lastHeight=0;new ResizeObserver(()=>{if(!initialized||disposed)return;const height=Math.ceil(document.body.scrollHeight);if(Math.abs(height-lastHeight)>4){lastHeight=height;send({method:'ui/notifications/size-changed',params:{height,width:Math.ceil(document.body.scrollWidth)}});}}).observe(document.body);
})();
