// Explicit integration smoke against real pinned upstream assets.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {assetsCLI} from '../packages/components/installer.js';
import {createRegistry} from '../packages/components/registry.js';
process.env.ZELTRA_TEST_MINIMAL_ASSETS='1';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'zeltra-online-'));
try{
  for(const id of ['lucide','logos','gcp']){
    assert.equal(await assetsCLI(['install',id],dir),0,id);
    const r=createRegistry(dir),pack=r.packs().installed.find(p=>p.id===id);
    assert.ok(pack?.total>50,id);
    const found=r.search({pack:id,includeIcons:true,limit:10});
    assert.ok(found.items.length>0,id);
    console.log('Verified '+id+': '+pack.total+' safe vectors; '+pack.skipped+' skipped');
  }
  const r=createRegistry(dir),before=r.packs().total;
  assert.equal(await assetsCLI(['install','lucide'],dir),0);
  assert.equal(r.packs().total,before);
  // Existing pack files are read with no network calls.
  assert.ok(r.get('lucide:database')?.icon.body);
  assert.equal(await assetsCLI(['remove','lucide'],dir),0);assert.equal(r.get('lucide:database'),null);
}finally{fs.rmSync(dir,{recursive:true,force:true});}
