// Transient presence is never part of the board, undo stack or history.
export const CURSOR_TTL_MS = 30_000;
export const MAX_LIVE_CURSORS = 64;
const ID = /^[A-Za-z0-9_.:-]{1,48}$/;
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const text = (v,max) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,max) : undefined;
const valid = m => typeof m?.agentId === 'string' && ID.test(m.agentId) &&
  [m.x,m.y].every(v=>Number.isFinite(v)&&Math.abs(v)<=1e6) &&
  (m.active===undefined||typeof m.active==='boolean');
const validSeq = v=>Number.isSafeInteger(v)&&v>=0;

export class CursorPresence {
  constructor({now=()=>Date.now(),monotonic=()=>performance.now()}={}) {
    this.now=now;this.monotonic=monotonic;
    this.entries=new Map();
    this.serverSeq=-1;
    // Local API has no server sequence. Bounded per-ID watermarks plus a
    // conservative floor for evicted recent watermarks prevent resurrection.
    this.localMarks=new Map();this.localFloor=-Infinity;
  }
  clear(){
    this.entries.clear();this.serverSeq=-1;this.localMarks.clear();this.localFloor=-Infinity;
  }
  prune(){
    const now=this.monotonic(),wall=this.now();let changed=false;
    for(const [id,c] of this.entries)if(now>=c.deadline){this.entries.delete(id);changed=true;}
    for(const [id,ts] of this.localMarks)if(wall-ts>=CURSOR_TTL_MS)this.localMarks.delete(id);
    if(wall-this.localFloor>=CURSOR_TTL_MS)this.localFloor=-Infinity;
    return changed;
  }
  upsert(m,remaining,source){
    const id=m.agentId,old=this.entries.get(id);
    if(m.active===false||remaining<=0){this.entries.delete(id);return;}
    const now=this.now(),age=CURSOR_TTL_MS-remaining;
    const c=old||{renderX:m.x,renderY:m.y,trail:[{x:m.x,y:m.y,ts:now}]};
    c.targetX=m.x;c.targetY=m.y;c.lastRecvTs=now-age;c.deadline=this.monotonic()+remaining;
    c.active=true;c.source=source;c.serverTs=m.ts;
    if(typeof m.role==='string')c.role=text(m.role,32);
    if(typeof m.color==='string'&&HEX.test(m.color.trim()))c.color=m.color.trim().toLowerCase();
    if(typeof m.label==='string')c.label=text(m.label,40);
    this.entries.delete(id);
    if(this.entries.size>=MAX_LIVE_CURSORS)this.entries.delete(this.entries.keys().next().value);
    this.entries.set(id,c);
  }
  serverMove(m){
    if(!valid(m)||!validSeq(m.seq)||m.seq<=this.serverSeq||!Number.isFinite(m.ts)||!Number.isFinite(m.serverNow))return false;
    this.prune();this.serverSeq=m.seq;
    this.upsert(m,CURSOR_TTL_MS-Math.max(0,m.serverNow-m.ts),'server');
    return true;
  }
  snapshot(s){
    if(!s||!validSeq(s.seq)||s.seq<this.serverSeq||!Number.isFinite(s.serverNow)||
      !Array.isArray(s.cursors)||s.cursors.length>MAX_LIVE_CURSORS)return false;
    if(s.cursors.some(m=>!valid(m)||m.active!==true||!validSeq(m.seq)||m.seq>s.seq||!Number.isFinite(m.ts)))return false;
    if(new Set(s.cursors.map(m=>m.agentId)).size!==s.cursors.length)return false;
    this.prune();
    const ids=new Set(s.cursors.map(m=>m.agentId));
    for(const [id,c] of this.entries)if(c.source==='server'&&!ids.has(id))this.entries.delete(id);
    for(const m of s.cursors)this.upsert(m,CURSOR_TTL_MS-Math.max(0,s.serverNow-m.ts),'server');
    this.serverSeq=s.seq;
    return true;
  }
  localMove(m){
    if(!valid(m))return false;
    this.prune();
    const now=this.now(),explicit=Number.isFinite(m.ts);
    const prev=this.localMarks.get(m.agentId);
    const ts=explicit?m.ts:Math.max(now,(prev??-Infinity)+1,this.localFloor+1);
    if(ts>now+1000||now-ts>=CURSOR_TTL_MS||ts<=this.localFloor||(prev!==undefined&&ts<=prev))return false;
    this.localMarks.delete(m.agentId);this.localMarks.set(m.agentId,ts);
    if(this.localMarks.size>MAX_LIVE_CURSORS*2){
      const id=this.localMarks.keys().next().value;
      this.localFloor=Math.max(this.localFloor,this.localMarks.get(id));this.localMarks.delete(id);
    }
    this.upsert({...m,ts},CURSOR_TTL_MS-Math.max(0,now-ts),'local');
    return true;
  }
  nextExpiry(){
    return this.entries.size?Math.max(0,Math.min(...Array.from(this.entries.values(),c=>c.deadline))-this.monotonic()):null;
  }
}
