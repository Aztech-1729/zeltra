// Shared, untrusted-data-safe UI. Never insert plan text or SVG into HTML.
(function(){
  const $=id=>document.getElementById(id),el=(tag,cls,text)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(text!==undefined)x.textContent=String(text);return x;};
  const labels={todo:'To do',in_progress:'In progress',blocked:'Blocked',done:'Done'};
  const safeLocal=value=>{try{const u=new URL(value);return u.protocol==='http:'&&u.hostname==='127.0.0.1'&&u.port&&!u.username&&!u.password&&['/','/workspace.html'].includes(u.pathname)?u.href:null;}catch{return null;}};
  window.ZeltraWorkspaceUI=function(adapter){
    let requestId=0,current=null,selection={view:undefined,planId:undefined,theme:'light'},edit=null,renderKey='',imageUrl=null;
    function connection(text,state=''){const x=$('connection');x.textContent=text;x.dataset.state=state;}
    function notice(text,error=false){const x=$('notice');x.hidden=!text;x.textContent=text||'';x.dataset.error=String(error);}
    function controls(){
      $('view-plan').setAttribute('aria-pressed',String(selection.view==='plan'));$('view-board').setAttribute('aria-pressed',String(selection.view==='board'));
      $('theme').value=selection.theme;document.body.dataset.theme=selection.theme;
      $('plan-view').hidden=selection.view!=='plan';$('board-view').hidden=selection.view!=='board';
    }
    function openTask(t,status){
      if(!adapter.update||!current?.plan?.active||t.reviewState!=='committed')return;
      edit={taskId:t.id,expectedVersion:t.version,storeId:current.storeId,revision:current.revision};
      $('task-dialog-summary').textContent=t.title;
      $('task-status').value=status||t.status;$('task-evidence').value=t.evidence||'';$('task-error').textContent='';
      $('task-dialog').showModal();
    }
    function taskRow(t,all,active){
      const row=el('article','task');row.dataset.taskId=t.id;row.dataset.status=t.status;
      const mark=el('button','task-mark',t.status==='done'?'✓':t.status==='blocked'?'!':t.status==='in_progress'?'◐':'○');mark.type='button';mark.dataset.status=t.status;mark.setAttribute('aria-label',t.status==='done'?'Reopen '+t.title:'Complete '+t.title);
      mark.disabled=!adapter.update||!active||t.reviewState!=='committed'||(t.status!=='done'&&t.waitingOn?.length>0);
      mark.addEventListener('click',()=>openTask(t,t.status==='done'?'todo':'done'));row.append(mark);
      const main=el('div','task-main');main.append(el('h4','',t.title));
      if(t.description)main.append(el('p','task-copy',t.description));
      const meta=el('div','task-meta'),badge=el('span','status',labels[t.status]||t.status);badge.dataset.status=t.status;meta.append(badge);
      if(t.reviewState!=='committed')meta.append(el('span','status','Review: '+t.reviewState));
      if(t.assignee)meta.append(el('span','muted','Owner: '+t.assignee));main.append(meta);
      if(t.waitingOn?.length)main.append(el('p','task-detail','Waiting for: '+t.waitingOn.map(id=>all.get(id)?.title||id).join(', ')));
      if(t.evidence){const who=t.updatedBy==='human'?'Human update':t.updatedBy?'Agent-reported ('+t.updatedBy.replace(/^agent:/,'')+')':'Reported';main.append(el('p','evidence',who+': '+t.evidence));}
      row.append(main);
      if(adapter.update){const b=el('button','task-edit','Update');b.type='button';b.disabled=!active||t.reviewState!=='committed';b.addEventListener('click',()=>openTask(t));row.append(b);}
      return row;
    }
    function renderPlan(){
      const p=current?.plan,container=$('phases');container.replaceChildren();$('progress-area').hidden=!p;
      if(!p){container.append(el('div','empty','No project plan yet. Ask your AI agent to create a plan with Zeltra MCP.'));return;}
      $('percent').textContent=p.percent+'%';$('progress').value=p.percent;
      $('progress-label').textContent=p.counts.done+' of '+p.total+' tasks complete';
      $('metrics').replaceChildren();
      for(const s of ['todo','in_progress','blocked','done']){const m=el('div','metric');m.dataset.status=s;m.append(el('strong','',p.counts[s]),el('span','',labels[s]));$('metrics').append(m);}
      const all=new Map([...p.phases.flatMap(v=>v.tasks),...(p.unassigned||[])].map(t=>[t.id,t])),filter=$('status-filter').value;
      const phases=[...p.phases,...((p.unassigned||[]).length?[{id:'unassigned',title:'Unassigned tasks',tasks:p.unassigned}]:[])];
      let shown=0;
      for(const [i,phase] of phases.entries()){
        const visible=phase.tasks.filter(t=>filter==='all'||t.status===filter);if(!visible.length)continue;shown+=visible.length;
        const section=el('section','phase');section.dataset.phaseId=phase.id;
        const head=el('div','phase-head'),text=el('div','phase-title');text.append(el('h3','',phase.title));if(phase.description)text.append(el('p','',phase.description));
        head.append(el('span','phase-num',String(i+1).padStart(2,'0')),text,el('span','phase-progress',phase.tasks.filter(t=>t.status==='done'&&t.reviewState==='committed').length+'/'+phase.tasks.length+' done'));section.append(head);
        for(const t of visible)section.append(taskRow(t,all,p.active));container.append(section);
      }
      if(!shown)container.append(el('div','empty','No tasks match this filter.'));
    }
    function renderBoard(){
      $('element-count').textContent=(current?.elementCount||0)+' elements · '+(current?.edgeCount||0)+' connectors';
      if(imageUrl){URL.revokeObjectURL(imageUrl);imageUrl=null;}
      const img=$('board-image');img.hidden=true;img.removeAttribute('src');$('preview-notice').hidden=false;
      if(current?.svg&&typeof current.svg==='string'&&current.svg.length<=2100000){
        // Image context does not execute scripts. SVG itself comes from the
        // validated native exporter, not a supplied raw user image string.
        if(adapter.embedded)img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(current.svg);
        else {imageUrl=URL.createObjectURL(new Blob([current.svg],{type:'image/svg+xml'}));img.src=imageUrl;}
        img.hidden=false;$('preview-notice').hidden=true;
      }else $('preview-notice').textContent=current?.previewNotice||'No diagram preview available.';
    }
    function apply(data){
      if(!data||data.kind!=='zeltra-workspace')throw Error('Invalid workspace snapshot');
      current=data;selection={view:data.view,planId:data.plan?.id,theme:data.theme};controls();
      const key=[data.storeId,data.revision,data.view,data.theme,data.plan?.id,$('status-filter').value].join('|');
      if(key!==renderKey){
        renderKey=key;$('workspace-title').textContent=data.view==='plan'?(data.plan?.title||'Project workspace'):(data.boardTitle||'Zeltra board');
        $('workspace-subtitle').textContent=data.view==='plan'?(data.plan?.description||'Track the work and report progress against clear acceptance criteria.'):'Presentation preview · edit the native board in Zeltra.';
        const select=$('plan-select');select.replaceChildren();if(!(data.plans||[]).length)select.append(el('option','','No plans'));
        else for(const p of data.plans){const o=el('option','',p.title+' · '+p.percent+'%');o.value=p.id;select.append(o);}
        select.value=data.plan?.id||'';select.disabled=!(data.plans||[]).length;
        if(data.view==='plan')renderPlan();else renderBoard();
        $('revision-label').textContent='Board revision '+data.revision+' · '+(data.pending||0)+' pending review';
      }
      $('download-plan').hidden=!adapter.download||!data.planMarkdown||data.view!=='plan';
      if(data.plan&&!data.plan.active&&data.view==='plan')notice(data.plan.issues?.length?'Plan needs repair: '+data.plan.issues.join('; '):'Plan proposal is awaiting human review. Open the canvas and accept the plan before reporting progress.');
      else if(data.view==='board'&&data.pending)notice(data.pending+' pending changes · preview includes proposed additions and excludes proposed deletions. Review in canvas.');
      else notice('');
      connection(adapter.embedded?'Live via MCP host':'Local live','live');
    }
    async function refresh(){
      const id=++requestId;try{const data=await adapter.read({...selection,openBrowser:false});if(id===requestId)apply(data);}catch(e){if(id===requestId){connection('Disconnected','error');notice(e.message||'Could not refresh the workspace',true);}}
    }
    function choose(view){selection.view=view;controls();refresh();}
    $('download-plan').addEventListener('click',()=>{if(adapter.download&&current?.planMarkdown)adapter.download(current.planMarkdown,(current.plan?.id||'plan').replace(/[^a-z0-9_-]/gi,'-')+'.md');});
    $('refresh').addEventListener('click',refresh);
    $('view-plan').addEventListener('click',()=>choose('plan'));$('view-board').addEventListener('click',()=>choose('board'));
    $('theme').addEventListener('change',()=>{selection.theme=$('theme').value;refresh();});
    $('plan-select').addEventListener('change',()=>{selection.planId=$('plan-select').value||undefined;selection.view='plan';refresh();});
    $('status-filter').addEventListener('change',()=>{if(current)renderPlan();});
    $('auto-refresh').addEventListener('change',()=>adapter.setLive?.($('auto-refresh').checked));
    $('fullscreen').addEventListener('click',async()=>{try{await adapter.fullscreen();}catch(e){notice(e.message,true);}});
    $('open-editor').addEventListener('click',()=>{const url=safeLocal(current?.editorUrl);if(url)adapter.open(url).catch(e=>notice(e.message,true));});
    $('open-workspace').hidden=!adapter.embedded;
    $('open-workspace').addEventListener('click',()=>{const url=safeLocal(current?.localUrl);if(url)adapter.open(url).catch(e=>notice(e.message,true));});
    $('cancel-task').addEventListener('click',()=>$('task-dialog').close());
    $('task-form').addEventListener('submit',async e=>{
      e.preventDefault();if(!adapter.update||!edit)return;const status=$('task-status').value,evidence=$('task-evidence').value.trim();
      if(['done','blocked'].includes(status)&&!evidence){$('task-error').textContent='Add evidence or a blocker description.';return;}
      $('save-task').disabled=true;
      try{await adapter.update({...edit,status,evidence});$('task-dialog').close();await refresh();}
      catch(e){$('task-error').textContent=e.message||'Update failed; refresh and try again.';}
      finally{$('save-task').disabled=false;}
    });
    function initial(args){selection={...selection,...Object.fromEntries(Object.entries(args||{}).filter(([k,v])=>['view','planId','theme'].includes(k)&&typeof v==='string'))};controls();}
    function dispose(){if(imageUrl)URL.revokeObjectURL(imageUrl);}
    return {apply,refresh,initial,connection,notice,dispose,selection:()=>({...selection})};
  };
})();
