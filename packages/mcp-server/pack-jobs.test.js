import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {createPackJobs} from './bin/pack-jobs.js';
test('asset jobs validate target, never invoke shell and track install/cancellation',()=>{
  let called,child;
  const job=createPackJobs({cli:'/local/zeltra.js',targets:['lucide','logos'],launch:(command,args,options)=>{
    called={command,args,options};child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{child.emit('close',null,'SIGTERM');};return child;
  }});
  assert.throws(()=>job.start('https://unknown.invalid'),/restricted/);
  assert.equal(job.start('all').total,2);assert.deepEqual(called.args,['/local/zeltra.js','--assets','install','all']);assert.equal(called.options.shell,undefined);
  assert.throws(()=>job.start('lucide'),/already running/);
  child.stdout.write('lucide: 20 installed, 1 unsupported/skipped; ISC\n');
  assert.equal(job.snapshot().completed,1);
  child.stdout.write('logos: 100 installed, 0 unsupported/skipped; CC0-1.0\n');child.emit('close',0,null);
  assert.equal(job.snapshot().status,'completed');assert.equal(job.snapshot().completed,2);
  job.start('lucide');assert.equal(job.cancel().status,'cancelled');
});

test('asset jobs recover cleanly from synchronous launch failure',()=>{
  const job=createPackJobs({cli:'/local/zeltra.js',targets:['lucide'],launch:()=>{throw Error('spawn ENOENT');}});
  assert.throws(()=>job.start('lucide'),/ENOENT/);
  assert.equal(job.snapshot().status,'failed');
  assert.match(job.snapshot().logs[0],/ENOENT/);
  assert.equal(job.cancel().status,'failed');
});
