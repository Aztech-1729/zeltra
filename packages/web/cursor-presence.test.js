import test from 'node:test';
import assert from 'node:assert/strict';
import {CursorPresence, CURSOR_TTL_MS, MAX_LIVE_CURSORS} from './cursor-presence.js';

function fixture(){
  let now=100_000, mono=0;
  const p=new CursorPresence({now:()=>now,monotonic:()=>mono});
  const advance=ms=>{now+=ms;mono+=ms;};
  const event=(id,seq,extra={})=>({agentId:id,x:10,y:20,seq,ts:now,serverNow:now,active:true,...extra});
  return {p,advance,event,now:()=>now};
}
test('presence dismisses and rejects duplicate or stale server events even after deletion',()=>{
  const {p,event}=fixture();
  assert.equal(p.serverMove(event('a',1)),true);
  assert.equal(p.serverMove(event('a',2,{active:false})),true);
  assert.equal(p.entries.size,0);
  assert.equal(p.serverMove(event('a',1)),false);
  assert.equal(p.serverMove(event('a',2)),false);
  assert.equal(p.entries.size,0);
  assert.equal(p.serverMove(event('a',3)),true);
  assert.equal(p.entries.size,1);
  assert.equal(p.serverMove(event('a',2,{active:false})),false);
  assert.equal(p.entries.size,1);
});
test('presence expires using server age, not receipt time, including exact TTL',()=>{
  const {p,event,advance,now}=fixture();
  p.serverMove(event('a',1,{ts:now()-CURSOR_TTL_MS+10}));
  assert.equal(p.nextExpiry(),10);
  advance(10);assert.equal(p.prune(),true);assert.equal(p.entries.size,0);
  assert.equal(p.nextExpiry(),null);
  assert.equal(p.serverMove(event('a',1)),false);
  p.serverMove(event('b',2,{ts:now()-CURSOR_TTL_MS}));
  assert.equal(p.entries.size,0);
});
test('snapshot reconciles missing agents, preserves metadata and rejects old replay frames',()=>{
  const {p,event,now,advance}=fixture();
  p.serverMove(event('a',1,{role:'A',color:'#abc',label:'A label'}));
  p.serverMove(event('b',2));
  advance(5000);
  assert.equal(p.snapshot({seq:2,serverNow:now(),cursors:[event('a',1,{ts:now()-5000,role:'A',color:'#abc',label:'A label'})]}),true);
  assert.deepEqual([...p.entries.keys()],['a']);
  assert.equal(p.nextExpiry(),25000);
  assert.equal(p.entries.get('a').role,'A');
  assert.equal(p.serverMove(event('b',2)),false);
  assert.equal(p.snapshot({seq:1,serverNow:now(),cursors:[]}),false);
  assert.equal(p.snapshot({seq:3,serverNow:now(),cursors:[]}),true);
  assert.equal(p.entries.size,0);
  p.clear();
  assert.equal(p.serverMove(event('a',1)),true);
});
test('capacity uses LRU and memory is bounded under unique agent churn',()=>{
  const {p,event,advance}=fixture();
  for(let i=1;i<=64;i++)p.serverMove(event('a'+i,i));
  p.serverMove(event('a1',65));
  p.serverMove(event('a65',66));
  assert.equal(p.entries.size,MAX_LIVE_CURSORS);
  assert.equal(p.entries.has('a1'),true);
  assert.equal(p.entries.has('a2'),false);
  for(let i=67;i<5000;i++)p.serverMove(event('a'+i,i));
  assert.equal(p.entries.size,64);
  advance(CURSOR_TTL_MS);p.prune();assert.equal(p.entries.size,0);
});
test('local API rejects stale dismissals and expired updates, bounds tombstones',()=>{
  const {p,now,advance}=fixture();
  const m={agentId:'a',x:0,y:0,ts:now()};
  assert.equal(p.localMove(m),true);
  advance(1);
  assert.equal(p.localMove({...m,ts:now(),active:false}),true);
  assert.equal(p.localMove(m),false);
  for(let i=0;i<1000;i++)p.localMove({...m,agentId:'id'+i,ts:now()+i});
  assert.ok(p.localMarks.size<=128);assert.ok(p.entries.size<=64);
  advance(CURSOR_TTL_MS+1001);p.prune();assert.equal(p.localMarks.size,0);assert.equal(p.entries.size,0);
  assert.equal(p.localMove(m),false);
});
test('malformed snapshots and unsafe metadata cannot poison cursor state',()=>{
  const {p,event,now}=fixture();
  assert.equal(p.serverMove(event('bad id',1)),false);
  assert.equal(p.serverMove(event('a',1,{x:Infinity})),false);
  assert.equal(p.snapshot({seq:1,serverNow:now(),cursors:[event('a',1),event('a',1)]}),false);
  assert.equal(p.serverMove(event('a',1,{color:'url(x)',role:'x'.repeat(100),label:'z'.repeat(100)})),true);
  assert.equal(p.entries.get('a').color,undefined);
  assert.equal(p.entries.get('a').role.length,32);
  assert.equal(p.entries.get('a').label.length,40);
});
