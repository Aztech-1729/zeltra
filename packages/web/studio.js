// Offline-first studio library. Remote (loopback) pages add installed pack
// results; static/offline mode continues to use bundled core and local SVGs.
import {CORE,CATEGORIES,searchEntries} from '../components/catalog.js';
import {componentSVG,parseVector,encodeVector,validateComponent} from '../schema/vector.js';
import {TEMPLATES,searchTemplates} from '../components/templates.js';
const $=id=>document.getElementById(id);
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const PAGE=30;
const CUSTOM_KEY='zeltra-local-components-v1';
const OPEN_KEY='zeltra-studio-library-open';
function localCustom(){
  try{const raw=JSON.parse(localStorage.getItem(CUSTOM_KEY)||'[]');return Array.isArray(raw)?raw.filter(validateComponent).slice(0,100):[];}catch{return [];}
}
function importSVG(source,name){
  if(source.length>256*1024)throw Error('SVG exceeds 256 KiB');
  const m=source.trim().match(/^(?:<\?xml[^>]*\?>\s*)?<svg\b([^>]*)>([\s\S]*)<\/svg>\s*$/i);
  const v=m?.[1].match(/\bviewBox\s*=\s*["']([^"']+)["']/i)?.[1].trim().split(/[\s,]+/).map(Number);
  if(!v||v.length!==4||!v.every(Number.isFinite)||v[2]<=0||v[3]<=0)throw Error('SVG requires a valid viewBox');
  let body=m[2].replace(/<title>[^<]*<\/title>/gi,'').replace(/<desc>[^<]*<\/desc>/gi,'');
  const fill=m[1].match(/\bfill\s*=\s*["']([^"']+)["']/)?.[1],rule=m[1].match(/\bfill-rule\s*=\s*["']([^"']+)["']/)?.[1];
  if(fill||rule)body='<g'+(fill?' fill="'+fill+'"':'')+(rule?' fill-rule="'+rule+'"':'')+'>'+body+'</g>';
  body=encodeVector(parseVector(body));
  const c={id:'local:'+crypto.randomUUID(),name:name.slice(0,120)||'Custom icon',category:'Custom',source:'user-local',license:'User-provided; verify usage rights',revision:'local',pack:'local',kind:'rectangle',aliases:[name.slice(0,120)],icon:{body,left:v[0],top:v[1],width:v[2],height:v[3],color:'#475569'}};
  if(!validateComponent(c))throw Error('Invalid vector asset');return c;
}
export function mountStudio({insert,template,layout,smartStyle,onOpen,onClose,showAgents,showHistory,toast,getSuggestions=()=>[],applySuggestion=()=>{},getSuggestionTargets=()=>({items:[],selected:''}),selectSuggestionTarget=()=>{}}){
  const panel=$('component-library'),search=$('component-query'),categories=$('component-category'),packFilter=$('component-pack-filter'),results=$('component-results'),status=$('component-status'),pages=$('component-pages'),title=$('component-panel-title');
  let opened=false,tab='components',offset=0,timer,seq=0,controller,remoteToken=null,packInfo=null,jobTimer=null,jobState=null,custom=localCustom(),lastItems=new Map();
  for(const c of ['All',...CATEGORIES,'Custom']){const o=el('option','',c);o.value=c==='All'?'':c;categories.appendChild(o);}
  function setPackOptions(){
    const currentCategory=categories.value;
    const allCategories=[...new Set([...CATEGORIES,...(packInfo?.available||[]).filter(p=>p.installed&&p.category).map(p=>p.category),'Custom'])];
    categories.replaceChildren();for(const c of ['All',...allCategories]){const o=el('option','',c);o.value=c==='All'?'':c;categories.appendChild(o);}
    if([...categories.options].some(o=>o.value===currentCategory))categories.value=currentCategory;
    const old=packFilter.value;packFilter.replaceChildren();for(const [v,name] of [['','All native & local components'],['core','Zeltra Core'],...((packInfo?.installed||[]).map(p=>[p.id,p.name])),...(custom.length?[['local','My SVG assets']]:[])]){
      const o=el('option','',name);o.value=v;packFilter.appendChild(o);
    }
    if([...packFilter.options].some(o=>o.value===old))packFilter.value=old;
  }
  setPackOptions();
  async function request(path,signal,init={},retried=false){
    if(!['127.0.0.1','localhost'].includes(location.hostname)||location.protocol!=='http:')throw Error('Offline');
    if(!remoteToken){const r=await fetch('/api/session',{signal,cache:'no-store'});if(!r.ok)throw Error('Offline');remoteToken=(await r.json()).token;}
    const r=await fetch(path,{...init,headers:{...init.headers,Authorization:'Bearer '+remoteToken},signal,cache:'no-store'});
    if(r.status===401){remoteToken=null;if(!retried)return request(path,signal,init,true);throw Error('Session changed');}
    if(!r.ok){let msg='Catalog unavailable';try{msg=(await r.json()).error||msg;}catch{}throw Error(msg);}return r.json();
  }
  const copy=async command=>{try{await navigator.clipboard.writeText(command);toast('Copied local install command');}catch{toast(command);}};

  const jobPanel=$('component-job'),jobText=$('component-job-text'),jobProgress=$('component-job-progress'),jobLog=$('component-job-log'),jobCancel=$('component-job-cancel');
  const busy=()=>['running','cancelling'].includes(jobState?.status);
  function renderJob(){
    jobPanel.hidden=!jobState||jobState.status==='idle';
    if(jobPanel.hidden)return;
    jobText.textContent=jobState.target+' · '+jobState.status+' · '+jobState.completed+'/'+jobState.total+' packs';
    jobProgress.max=Math.max(1,jobState.total);jobProgress.value=Math.min(jobProgress.max,jobState.completed);
    jobLog.textContent=(jobState.logs||[]).slice(-4).join('\n');jobCancel.disabled=!busy();jobCancel.hidden=!busy();
    for(const b of results.querySelectorAll('[data-pack-install]'))b.disabled=busy()||b.dataset.restricted==='true';
  }
  async function pollJob(){
    clearTimeout(jobTimer);
    try{
      const prior=jobState?.status;jobState=await request('/api/asset-job');renderJob();
      if(busy())jobTimer=setTimeout(pollJob,850);
      else if(prior==='running'||prior==='cancelling'){
        packInfo=null;toast(jobState.status==='completed'?'Asset packs installed':'Asset job '+jobState.status);
        if(opened)refresh();
      }
    }catch{if(busy()){jobText.textContent='Reconnecting to installer…';jobTimer=setTimeout(pollJob,1800);}}
  }
  async function install(target){
    if(busy())return;
    if(!confirm(target==='all'?'Download all eligible collections? This may take substantial disk space and network traffic. Artwork licenses still apply.':'Download '+target+' from the pinned upstream source? Artwork licenses still apply.'))return;
    try{jobState=await request('/api/asset-job',undefined,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'install',target})});renderJob();pollJob();}catch(e){toast('Install failed: '+e.message);}
  }
  jobCancel.addEventListener('click',async()=>{try{jobState=await request('/api/asset-job',undefined,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'cancel'})});renderJob();pollJob();}catch(e){toast(e.message);}});

  let suggestionKey='',targetKey='';
  const target=$('component-suggestion-target');
  target.addEventListener('change',()=>selectSuggestionTarget(target.value));
  function refreshSuggestions(){
    const list=$('component-suggestion-list'),section=$('component-suggestions');
    if(!opened||tab!=='components'){section.hidden=true;return;}
    const {items,selected}=getSuggestionTargets();
    section.hidden=!items.length;if(section.hidden)return;
    const tk=JSON.stringify(items);
    if(tk!==targetKey){
      targetKey=tk;target.replaceChildren();const hint=el('option','','Choose a diagram element');hint.value='';target.append(hint);
      for(const item of items){const option=el('option','',item.label);option.value=item.id;target.append(option);}
    }
    target.value=selected;
    const suggestions=getSuggestions(),key=JSON.stringify([selected,suggestions]);
    if(key===suggestionKey)return;suggestionKey=key;list.replaceChildren();
    if(!suggestions.length){list.append(el('small','suggestion-empty',selected?'No additional suggestions for this element.':'Select an element on the canvas or use the menu.'));return;}
    for(const s of suggestions){
      const row=el('div','studio-suggestion'),text=el('div','suggestion-text');text.append(el('strong','',s.component.name),el('small','',s.reason));
      const b=el('button','btn suggestion-insert','Propose');b.type='button';b.dataset.suggestionId=s.component.id;b.addEventListener('click',()=>applySuggestion(s));row.append(text,b);list.append(row);
    }
  }
  function setTab(value){
    tab=value;offset=0;search.value='';title.textContent=value==='templates'?'Template Library':value==='packs'?'Component Packs':'Component Library';
    search.placeholder=value==='templates'?'Search editable templates…':value==='packs'?'Find an upstream collection…':'Search MongoDB, Claude, Kubernetes…';
    for(const b of panel.querySelectorAll('[data-library-tab]'))b.setAttribute('aria-pressed',String(b.dataset.libraryTab===tab));
    categories.hidden=tab!=='components';packFilter.hidden=tab!=='components';
    for(const b of document.querySelectorAll('[data-studio-view]'))b.setAttribute('aria-pressed',String(opened&&b.dataset.studioView===tab));
    refreshSuggestions();refresh();if(tab==='packs')pollJob();
  }
  function open(value='components'){
    opened=true;panel.hidden=false;document.body.classList.add('studio-library-open');
    try{localStorage.setItem(OPEN_KEY,'1');}catch{}
    setTab(value);onOpen?.();
  }
  function close(notify=true){
    if(!opened)return;opened=false;panel.hidden=true;document.body.classList.remove('studio-library-open');controller?.abort();
    for(const b of document.querySelectorAll('[data-studio-view]'))b.setAttribute('aria-pressed','false');
    try{localStorage.setItem(OPEN_KEY,'0');}catch{}
    if(notify)onClose?.();
  }
  function tile(c){
    const b=el('button','component-tile');b.type='button';b.draggable=true;b.dataset.componentId=c.id;b.title=c.name+' · '+c.source+' · '+c.license;
    const icon=el('span','component-icon'),img=el('img');img.alt='';img.loading='lazy';img.decoding='async';
    const svg=componentSVG(c);if(svg)img.src='data:image/svg+xml,'+encodeURIComponent(svg);
    icon.appendChild(img);b.append(icon,el('span','component-name',c.name),el('span','component-type',c.category));
    b.addEventListener('click',e=>insert(c,undefined,e.shiftKey));
    b.addEventListener('dragstart',e=>{e.dataTransfer.setData('application/x-zeltra-component',c.id);e.dataTransfer.effectAllowed='copy';});
    return b;
  }
  function renderComponents(data,offline){
    lastItems=new Map(data.items.map(c=>[c.id,c]));results.className='component-grid';results.replaceChildren();
    for(const c of data.items)results.appendChild(tile(c));
    if(!data.items.length)results.appendChild(el('div','component-empty','No matching components. Try a shorter name or choose a collection.'));
    status.textContent=data.total.toLocaleString()+' matching · '+(offline?'Bundled / local':'Local catalog');
    $('component-prev').disabled=offset===0;$('component-next').disabled=offset+PAGE>=data.total;
    pages.hidden=data.total<=PAGE;$('component-page-label').textContent=data.total?Math.min(offset+1,data.total)+'–'+Math.min(offset+PAGE,data.total)+' of '+data.total:'0';
  }
  function renderTemplates(){
    results.className='template-grid';results.replaceChildren();pages.hidden=true;
    const found=searchTemplates(search.value);
    for(const t of found){const b=el('button','template-tile');b.type='button';b.dataset.templateId=t.id;
      const mini=el('div','template-mini');for(let i=0;i<Math.min(4,t.nodes.length);i++)mini.append(el('span','template-mini-node',String(i+1)));b.append(mini,el('strong','',t.name),el('span','template-description',t.description),el('span','template-count',t.nodes.length+' nodes · '+t.edges.length+' connectors'));b.addEventListener('click',()=>template(t));results.append(b);}
    if(!found.length)results.append(el('div','component-empty','No matching templates.'));
    status.textContent=found.length+' editable templates';
  }
  function renderPacks(info){
    results.className='component-pack-list';results.replaceChildren();pages.hidden=true;
    const q=search.value.toLowerCase().trim(),list=info?.available||[];
    if(!info){results.append(el('div','component-empty','Connect the local bridge to browse installed and available packs.'));status.textContent='Offline';return;}
    const missing=info.available.filter(p=>p.eligible&&!p.installed);
    if(info.native){const summary=el('div','component-empty',info.nativeTotal.toLocaleString()+' safe native components across '+info.nativeCollections+' collections. '+(info.nativeStorage==='compressed'?'Compressed offline library':'Included with Zeltra')+'; no additional download.');results.append(summary);}
    if(missing.length){const installAll=el('button','pack-install-all','Install missing eligible packs');installAll.type='button';installAll.dataset.packInstall='all';installAll.disabled=busy();installAll.addEventListener('click',()=>install('all'));results.append(installAll);}
    const matching=list.filter(p=>!q||[p.id,p.name,p.category].join(' ').toLowerCase().includes(q));
    for(const p of matching.slice(0,80)){
      const row=el('div','pack-row'),meta=el('div','pack-meta');meta.append(el('strong','',p.name),el('small','',p.id+' · '+(p.installed?p.installedCount+' installed':p.total+' upstream')+' · '+(p.license||'unknown license')));
      if(p.bundled){const tag=el('span','pack-action',p.installedCount?'Included':'No safe vectors');tag.dataset.nativePack=p.id;row.append(meta,tag);}else{const b=el('button','pack-action',p.installed?'Update':p.eligible?'Install':'Restricted');b.type='button';b.dataset.packInstall=p.id;b.dataset.restricted=String(!p.eligible);b.disabled=!p.eligible||busy();b.addEventListener('click',()=>install(p.id));row.append(meta,b);}results.append(row);
    }
    renderJob();
    status.textContent=info.total.toLocaleString()+' installed components · '+matching.length+' collections'+(matching.length>80?' (refine search)':'');
  }
  async function refresh(){
    if(!opened)return;const id=++seq;controller?.abort();controller=new AbortController();const signal=controller.signal;
    if(tab==='templates'){renderTemplates();return;}
    if(tab==='packs'){status.textContent='Reading local pack registry…';try{const p=await request('/api/component-packs',signal);if(id!==seq||signal.aborted)return;packInfo=p;setPackOptions();renderPacks(p);}catch{if(id===seq&&!signal.aborted)renderPacks(packInfo);}return;}
    const opts={query:search.value,category:categories.value,pack:packFilter.value,limit:PAGE,offset};
    // Custom icons are scoped to the local browser, while CLI packs are shared.
    if(opts.pack==='local'||opts.category==='Custom'){renderComponents(searchEntries(custom,{...opts,pack:opts.pack==='local'?'local':''}),true);return;}
    status.textContent='Searching local catalog…';
    try{
      const p=new URLSearchParams({q:opts.query,category:opts.category,pack:opts.pack,limit:String(PAGE),offset:String(offset)});
      const data=await request('/api/components?'+p,signal);
      if(id!==seq||signal.aborted)return;
      renderComponents(data,false);
      if(!packInfo){request('/api/component-packs',signal).then(v=>{if(!signal.aborted){packInfo=v;setPackOptions();}}).catch(()=>{});}
    }catch{
      if(id!==seq||signal.aborted)return;renderComponents(searchEntries([...CORE,...custom],opts),true);
    }
  }
  function schedule(){offset=0;clearTimeout(timer);timer=setTimeout(refresh,100);}
  search.addEventListener('input',schedule);categories.addEventListener('change',schedule);packFilter.addEventListener('change',schedule);
  $('component-prev').addEventListener('click',()=>{offset=Math.max(0,offset-PAGE);refresh();});$('component-next').addEventListener('click',()=>{offset+=PAGE;refresh();});
  $('component-close').addEventListener('click',()=>close());$('studio-board').addEventListener('click',()=>{close();onClose?.();});
  $('studio-agents').addEventListener('click',()=>{close(false);showAgents();});$('studio-history').addEventListener('click',()=>{close(false);showHistory();});$('studio-layout').addEventListener('click',layout);$('component-smart-style').addEventListener('click',smartStyle);
  for(const b of document.querySelectorAll('[data-studio-view]'))b.addEventListener('click',()=>{if(opened&&tab===b.dataset.studioView)close();else open(b.dataset.studioView);});
  for(const b of panel.querySelectorAll('[data-library-tab]'))b.addEventListener('click',()=>setTab(b.dataset.libraryTab));
  $('component-import-svg').addEventListener('click',()=>$('component-svg-input').click());
  $('component-svg-input').addEventListener('change',async e=>{
    const f=e.target.files?.[0];try{if(!f)return;if(f.size>256*1024)throw Error('SVG exceeds 256 KiB');
      if(!confirm('Import this local SVG as a reusable component? You must have rights to use its artwork.'))return;
      const c=importSVG(await f.text(),f.name.replace(/\.svg$/i,''));
      if(custom.length>=100)throw Error('Local SVG library is limited to 100 icons; use CLI packs for larger libraries');
      custom.push(c);try{localStorage.setItem(CUSTOM_KEY,JSON.stringify(custom));}catch{toast('SVG stored for this session only');}
      setPackOptions();setTab('components');packFilter.value='local';refresh();toast('Imported safe SVG component');
    }catch(err){toast('SVG import failed: '+err.message);}finally{e.target.value='';}
  });
  return {open,close,isOpen:()=>opened,drag:id=>lastItems.get(id),refresh,refreshSuggestions,init(){
    let show=innerWidth>=1400;try{const saved=localStorage.getItem(OPEN_KEY);if(saved!==null)show=saved==='1';}catch{}
    if(show)open();
  }};
}
