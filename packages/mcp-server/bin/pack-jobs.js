// Browser-only installer controller. Never execute shell strings, accept URLs,
// or permit MCP clients to start downloads. One job per local bridge.
import {spawn} from 'node:child_process';
export function createPackJobs({cli,targets=[],env=process.env,launch=spawn}={}){
  let child=null,state={status:'idle',target:null,completed:0,total:0,logs:[]};
  function add(line){
    if(!line.trim())return;
    state.logs.push(line.slice(0,600));if(state.logs.length>16)state.logs.shift();
    if(/^\S+: \d+ installed, \d+ unsupported\/skipped;/.test(line))state.completed=Math.min(state.total,state.completed+1);
  }
  const snapshot=()=>structuredClone(state);
  function start(target){
    if(child)throw Object.assign(Error('An asset job is already running'),{status:409});
    if(typeof target!=='string'||target==='all'&&!targets.length||target!=='all'&&(!targets.includes(target)))throw Error('Unknown or restricted asset pack');
    state={status:'running',target,completed:0,total:target==='all'?targets.length:1,logs:[]};
    let p;
    try{p=launch(process.execPath,[cli,'--assets','install',target],{env,stdio:['ignore','pipe','pipe'],windowsHide:true});}
    catch(e){add(e.message);state.status='failed';throw e;}
    child=p;
    let out='',err='';
    const consume=(buf,chunk)=>{buf+=String(chunk);const parts=buf.split(/\r?\n/);parts.slice(0,-1).forEach(add);return parts.at(-1).slice(-2000);};
    p.stdout?.on('error',()=>{});p.stderr?.on('error',()=>{});
    p.stdout?.on('data',chunk=>{out=consume(out,chunk);});p.stderr?.on('data',chunk=>{err=consume(err,chunk);});
    p.once('error',e=>{if(child!==p)return;add(e.message);state.status='failed';child=null;});
    p.once('close',(code,signal)=>{if(child!==p)return;add(out);add(err);state.status=state.status==='cancelling'?'cancelled':code===0?'completed':'failed';state.exitCode=code;state.signal=signal;child=null;});
    return snapshot();
  }
  function cancel(){if(child&&state.status==='running'){state.status='cancelling';try{child.kill();}catch{}}return snapshot();}
  return {start,cancel,snapshot,close:cancel};
}
