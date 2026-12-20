(function(){
  let token='',pendingRead=null,live=true;
  const headers=async()=>{if(!token){const r=await fetch('/api/session',{cache:'no-store'});if(!r.ok)throw Error('Local bridge unavailable');const d=await r.json();token=d.token;}return {Authorization:'Bearer '+token};};
  async function request(path,opts={}){
    const h=await headers(),r=await fetch(path,{...opts,cache:'no-store',headers:{...h,...opts.headers}}),data=await r.json();
    if(!r.ok){if(r.status===403||r.status===401)token='';throw Error(data.error||'Workspace request failed');}return data;
  }
  const ui=window.ZeltraWorkspaceUI({
    read:async args=>{const q=new URLSearchParams();for(const key of ['view','theme','planId'])if(args[key])q.set(key,args[key]);return request('/api/workspace?'+q);},
    update:data=>request('/api/workspace',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}),
    open:async url=>{window.open(url,'_blank','noopener');},
    download:(text,name)=>{const blob=URL.createObjectURL(new Blob([text],{type:'text/markdown;charset=utf-8'})),a=document.createElement('a');a.href=blob;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(blob),1000);},
    fullscreen:async()=>{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();},
    setLive:v=>{live=v;if(v)poll();}
  });
  const params=new URLSearchParams(location.search);ui.initial(Object.fromEntries(params)); 
  async function poll(){if(pendingRead||document.hidden)return;pendingRead=ui.refresh();try{await pendingRead;}finally{pendingRead=null;}}
  setInterval(()=>{if(live)poll();},1000);document.addEventListener('visibilitychange',()=>{if(live&&!document.hidden)poll();});window.addEventListener('pagehide',ui.dispose);poll();
})();
