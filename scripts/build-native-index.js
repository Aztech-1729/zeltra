// Build-only inputs. The resulting single archive is shipped in the npm
// tarball; no npm data libraries or install scripts are needed by end users.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {performance} from 'node:perf_hooks';
import {NATIVE_ARCHIVE,writeNativeArchive,dataRoots,NATIVE_PACKS,ICONIFY_VERSION,LOBE_VERSION} from '../packages/components/native-assets.js';
import {openArchive} from '../packages/components/native-archive.js';
const require=createRequire(import.meta.url);
const roots=dataRoots();
if(!roots.iconify||!roots.lobe)throw Error('Install the pinned build dependencies with npm install');
const dir=path.dirname(NATIVE_ARCHIVE),credits=path.join(dir,'native-credits');
const spdxRoot=path.dirname(require.resolve('spdx-license-list/package.json'));
const spdx=JSON.parse(fs.readFileSync(path.join(spdxRoot,'package.json'),'utf8'));
assert.equal(spdx.version,'6.10.0');
function sizeOf(dir){let total=0;for(const d of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,d.name);if(d.isDirectory())total+=sizeOf(p);else if(d.isFile())total+=fs.statSync(p).size;}return total;}
const rawBytes=sizeOf(roots.iconify)+sizeOf(roots.lobe),start=performance.now();
const built=writeNativeArchive(NATIVE_ARCHIVE,roots,{log:s=>console.log(s)});
assert.equal(built.index.total,590479,'Pinned catalog ID count changed');
assert.equal(built.index.skipped,77670,'Pinned catalog exclusion count changed');
assert.equal(Object.keys(built.index.collections).length,296);
const verification=openArchive(NATIVE_ARCHIVE).verifyAll();
assert.equal(verification.entries,built.index.total);
assert.ok(built.bytes<rawBytes*.4,'Archive must reduce raw artwork storage by at least 60%');
fs.mkdirSync(credits,{recursive:true});
const licenses=new Set();
const manifest=Object.entries(built.index.collections).map(([id,p])=>{
  const m=NATIVE_PACKS[id];licenses.add(m.license.spdx);
  return {id,name:m.name,author:m.author,authorUrl:m.authorUrl,license:m.license,entries:p.keys.length,skipped:p.skipped,digest:p.digest,source:id==='lobe'?'https://registry.npmjs.org/@lobehub/icons-static-svg/-/icons-static-svg-'+LOBE_VERSION+'.tgz':'https://registry.npmjs.org/@iconify/json/-/json-'+ICONIFY_VERSION+'.tgz',modification:'Static SVG normalization, exact deduplication, lossless compression; transformed aliases are preserved.'};
});
fs.writeFileSync(path.join(credits,'collections.json'),JSON.stringify(manifest,null,2)+'\n');
for(const license of licenses){
  const data=JSON.parse(fs.readFileSync(path.join(spdxRoot,'licenses',license+'.json'),'utf8'));
  if(typeof data.licenseText!=='string'||!data.licenseText.trim())throw Error('Missing SPDX license text '+license);
  fs.writeFileSync(path.join(credits,license+'.txt'),data.licenseText+'\n');
}
// Preserve any notices and collection documentation shipped by the exact
// original data packages, in addition to the generated attribution manifest.
for(const [name,root] of Object.entries(roots)){
  for(const e of fs.readdirSync(root,{withFileTypes:true})){
    if(e.isFile()&&/^(license|licence|notice|copyright|readme|collections)([.-].*)?$/i.test(e.name)){
      fs.copyFileSync(path.join(root,e.name),path.join(credits,name+'-'+e.name));
    }
  }
}
fs.writeFileSync(path.join(credits,'README.txt'),'Third-party artwork: each collection retains its upstream license and trademarks. See collections.json for original authors, license/source URLs, and modifications. SPDX texts are standard license forms, not replacements for author-specific copyright notices. Original pinned data sources are linked in the manifest. Zeltra code is separately MIT licensed.\n');
const metrics={format:'zeltra-native-v1',entries:verification.entries,collections:verification.collections,skipped:built.index.skipped,uniqueVectors:verification.uniqueVectors,blocks:verification.blocks,rawBytes,archiveBytes:built.bytes,indexBytes:built.indexBytes,reductionPercent:Math.round((1-built.bytes/rawBytes)*10000)/100,buildAndVerifyMs:Math.round(performance.now()-start)};
fs.writeFileSync(path.join(credits,'build-metrics.json'),JSON.stringify(metrics,null,2)+'\n');
console.log('Native archive metrics: '+JSON.stringify(metrics));
