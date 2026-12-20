import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {buildNativeIndex,createNativeCatalog,nativeIcon,nativeSVG} from './native-assets.js';
import {createRegistry} from './registry.js';
const raw={prefix:'lucide',width:24,height:24,icons:{database:{body:'<path d="M0 0H24V24H0Z"/>'},unsafe:{body:'<script/>'}},aliases:{'database-copy':{parent:'database'},'database-flip':{parent:'database',hFlip:true,rotate:1},bad:{parent:'unsafe'},loop:{parent:'loop'}}};
test('native catalog is preinstalled, safe, searchable, alias-aware and excludes restricted collections',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'zeltra-native-')),iconify=path.join(dir,'iconify'),lobe=path.join(dir,'lobe');
  try{
    fs.mkdirSync(path.join(iconify,'json'),{recursive:true});fs.mkdirSync(path.join(lobe,'icons'),{recursive:true});
    fs.writeFileSync(path.join(iconify,'json','lucide.json'),JSON.stringify(raw));
    fs.writeFileSync(path.join(lobe,'icons','model.svg'),'<svg viewBox="0 0 24 24" fill="none"><path stroke="#123456" d="M0 0L24 24"/></svg>');
    const roots={iconify,lobe},index=buildNativeIndex(roots,{packs:['lucide','lobe','ps']});
    assert.equal(index.total,4);assert.equal(index.skipped,3);assert.deepEqual(index.excluded,['ps']);
    const native=createNativeCatalog({roots,index,disabled:false}),r=createRegistry(path.join(dir,'no-installs'),{native});
    assert.equal(r.packs().nativeTotal,4);assert.equal(r.packs().nativeCollections,2);
    assert.ok(r.packs().available.find(p=>p.id==='lucide').bundled);
    assert.equal(r.get('lucide:database-flip').icon.body.includes('rotate('),true);
    assert.equal(r.get('lucide:unsafe'),null);assert.equal(r.get('ps:database'),null);
    assert.equal(r.get('lobe:model').icon.body.includes('fill="none"'),true);
    assert.equal(r.resolve('lucide:database-copy').entry.id,'lucide:database-copy');
    assert.ok(r.search({query:'database',pack:'lucide',includeIcons:true}).items.some(c=>c.id==='lucide:database'));
    assert.equal(r.search({pack:'lucide',limit:1,offset:1}).total,3);
    assert.ok(!fs.existsSync(path.join(dir,'no-installs')));
    // A previously downloaded partial pack must never mask the full included pack.
    const oldRoot=path.join(dir,'old-packs');fs.mkdirSync(oldRoot);
    fs.writeFileSync(path.join(oldRoot,'lucide.index.json'),JSON.stringify({schema:1,pack:'lucide',name:'Old',entries:[]}));
    fs.writeFileSync(path.join(oldRoot,'lucide.icons.json'),JSON.stringify({schema:1,pack:'lucide',icons:{}}));
    const migrated=createRegistry(oldRoot,{native});assert.equal(migrated.packs().available.find(p=>p.id==='lucide').installedCount,3);
    assert.equal(migrated.get('lucide:database-flip').id,'lucide:database-flip');
    assert.ok(fs.existsSync(path.join(oldRoot,'lucide.index.json')));
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('native rotation and unsafe markup are validated before insertion',()=>{
  assert.ok(nativeIcon(raw,'database-flip').body.includes('scale(-1 1)'));
  assert.throws(()=>nativeIcon(raw,'loop'),/cyclic/);
  assert.throws(()=>nativeSVG('<svg viewBox="0 0 24 24"><image href="https://invalid.example"/></svg>'));
});
