import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createArchiveWriter,openArchive} from './native-archive.js';
import {buildNativeIndex,writeNativeArchive,createNativeCatalog} from './native-assets.js';
import {createRegistry} from './registry.js';
const fixture={prefix:'lucide',width:24,height:24,icons:{database:{body:'<path d="M0 0H24V24H0Z"/>'},server:{body:'<rect x="2" y="2" width="20" height="20"/>'},unsafe:{body:'<script/>'}},aliases:{'database-copy':{parent:'database'},'database-flip':{parent:'database',hFlip:true,rotate:1},bad:{parent:'unsafe'},loop:{parent:'loop'}}};
function setup(dir){
  const iconify=path.join(dir,'iconify'),lobe=path.join(dir,'lobe');
  fs.mkdirSync(path.join(iconify,'json'),{recursive:true});fs.mkdirSync(path.join(lobe,'icons'),{recursive:true});
  fs.writeFileSync(path.join(iconify,'json','lucide.json'),JSON.stringify(fixture));
  fs.writeFileSync(path.join(lobe,'icons','model.svg'),'<svg viewBox="0 0 24 24" fill="none"><path stroke="#123456" d="M0 0L24 24"/></svg>');
  return {iconify,lobe};
}
test('compressed archive preserves every accepted ID, exact geometry, alias, and attribution without raw inputs',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'zeltra-archive-'));
  try{
    const roots=setup(dir),archiveFile=path.join(dir,'assets.zasset'),options={packs:['lucide','lobe','ps']};
    const rawIndex=buildNativeIndex(roots,options),raw=createNativeCatalog({roots,index:rawIndex,disabled:false});
    const a=writeNativeArchive(archiveFile,roots,options),reader=openArchive(archiveFile);
    assert.equal(a.index.total,5);assert.equal(a.index.skipped,3);assert.equal(a.uniqueVectors,4);
    assert.deepEqual(reader.verifyAll(),{entries:5,collections:2,uniqueVectors:4,blocks:2});
    const expected=new Map();for(const p of raw.packs())for(const x of raw.candidates({pack:p.id}))expected.set(x.id,raw.get(x.id));
    fs.rmSync(roots.iconify,{recursive:true});fs.rmSync(roots.lobe,{recursive:true});
    const native=createNativeCatalog({archiveFile,disabled:false});assert.equal(native.storage,'compressed');
    assert.equal(native.get('lucide:unsafe'),null);assert.equal(native.get('ps:database'),null);
    for(const [id,entry] of expected)assert.deepEqual(native.get(id),entry,id);
    assert.equal(native.get('lucide:database-flip').icon.body.includes('rotate('),true);
    const r=createRegistry(path.join(dir,'not-installed'),{native});
    assert.equal(r.packs().nativeStorage,'compressed');assert.equal(r.packs().nativeTotal,5);
    assert.equal(r.search({pack:'lucide',offset:1,limit:2}).items.length,2);
    assert.deepEqual(r.search({pack:'lucide',offset:1,limit:2}).items.map(x=>x.id),Array.from(native.candidates({pack:'lucide'})).slice(1,3).map(x=>x.id));
    assert.equal(r.search({pack:'lucide',offset:99,limit:2}).total,4);
    assert.equal(r.search({query:'database',pack:'lucide',includeIcons:true}).items.length,3);
    assert.equal(r.resolve('lucide:database-copy').entry.id,'lucide:database-copy');
    assert.ok(!fs.existsSync(path.join(dir,'not-installed')));
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('archive corruption, truncation and failed rebuild are detected without replacing a good archive',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'zeltra-corrupt-'));
  try{
    const roots=setup(dir),file=path.join(dir,'good.zasset');writeNativeArchive(file,roots,{packs:['lucide']});
    const before=fs.readFileSync(file),bad=path.join(dir,'bad.zasset'),reader=openArchive(file);
    const changed=Buffer.from(before);changed[reader.index.blocks[0][0]+4]^=255;fs.writeFileSync(bad,changed);
    assert.throws(()=>openArchive(bad).get('lucide','database'));
    fs.writeFileSync(bad,before.subarray(0,before.length-2));assert.throws(()=>openArchive(bad),/index range|truncated/i);
    fs.writeFileSync(bad,Buffer.from('untrusted'));assert.throws(()=>openArchive(bad),/size/);
    fs.rmSync(path.join(roots.iconify,'json','lucide.json'));
    assert.throws(()=>writeNativeArchive(file,roots,{packs:['lucide']}));
    assert.deepEqual(fs.readFileSync(file),before);
    assert.ok(!fs.readdirSync(dir).some(x=>x.includes('.tmp-')));
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('block reads are bounded, seekable and warm lookups reuse decompressed data',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'zeltra-cache-'));
  try{
    const file=path.join(dir,'assets.zasset'),writer=createArchiveWriter(file),keys=[];
    for(let i=0;i<5000;i++){const key='icon-'+String(i).padStart(5,'0');keys.push(key);writer.add('lucide',key,{body:'<path d="M0 0L'+i+' 24"/>',left:0,top:0,width:24,height:24,color:'#475569'});}
    const m=writer.complete({iconify:'2.2.572',lobe:'1.107.0',collections:{lucide:{keys,skipped:0}},excluded:[],total:keys.length,skipped:0});writer.abort();
    assert.ok(m.blocks>24);const r=openArchive(file);
    assert.equal(r.get('lucide',keys[0]).body,'<path d="M0 0L0 24"/>');r.get('lucide',keys[0]);assert.equal(r.stats().hits,1);
    for(let i=0;i<keys.length;i+=192)assert.ok(r.get('lucide',keys[i]));
    assert.ok(r.stats().cachedBlocks<=24);assert.ok(r.stats().estimatedCacheBytes<=8*1024*1024);
    assert.equal(r.verifyAll().entries,keys.length);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
