// Reproducible storage, cold/warm block lookup, search and paging metrics.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
export function directoryBytes(dir){
  let total=0;for(const d of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,d.name);if(d.isDirectory())total+=directoryBytes(p);else if(d.isFile())total+=fs.statSync(p).size;}return total;
}
function sample(fn,items){
  const samples=[];for(const item of items){const t=performance.now();fn(item);samples.push(performance.now()-t);}
  samples.sort((a,b)=>a-b);
  const at=p=>Math.round(samples[Math.max(0,Math.ceil(samples.length*p)-1)]*100)/100;
  return {samples:samples.length,p50Ms:at(.5),p95Ms:at(.95),maxMs:at(1)};
}
export async function benchmarkNativeAssets(componentsDir){
  const mod=await import(pathToFileURL(path.join(componentsDir,'native-assets.js')).href);
  const reg=await import(pathToFileURL(path.join(componentsDir,'registry.js')).href);
  const arch=await import(pathToFileURL(path.join(componentsDir,'native-archive.js')).href);
  const archiveFile=path.join(componentsDir,'native-assets.zasset'),build=JSON.parse(fs.readFileSync(path.join(componentsDir,'native-credits','build-metrics.json'),'utf8'));
  const start=performance.now(),native=mod.createNativeCatalog({archiveFile,disabled:false}),initializationMs=Math.round((performance.now()-start)*100)/100;
  assert.equal(native.storage,'compressed');
  const reader=arch.openArchive(archiveFile),all=Object.entries(reader.index.collections).filter(([,p])=>p.keys.length);
  const registry=reg.createRegistry(path.join(componentsDir,'nonexistent-custom-packs'),{native});
  const coldIDs=Array.from({length:96},(_,i)=>{const [p,v]=all[(i*31)%all.length];return p+':'+v.keys[Math.floor(v.keys.length*.53)];});
  const cold=sample(id=>assert.equal(native.get(id)?.id,id),coldIDs);
  const warmIDs=coldIDs.slice(-8);for(const id of warmIDs)assert.ok(native.get(id));
  const warm=sample(id=>assert.equal(native.get(id)?.id,id),Array.from({length:96},(_,i)=>warmIDs[i%warmIDs.length]));
  const search=sample(q=>assert.ok(registry.search({query:q,limit:24}).total>0),['database','docker','kubernetes','claude','server','arrow','cloud','database','docker','kubernetes','claude','server']);
  const pagination=sample(offset=>assert.equal(registry.search({offset,limit:30}).items.length,30),[0,100,10000,100000,200000,300000,400000,500000]);
  const cache=native.archiveStats();assert.ok(cache.estimatedCacheBytes<=8*1024*1024);assert.ok(cache.cachedBlocks<=24);
  const metrics={...build,archiveBytes:fs.statSync(archiveFile).size,initializationMs,coldLookup:cold,warmLookup:warm,globalSearch:search,pagination,cache,rssBytes:process.memoryUsage().rss,heapUsedBytes:process.memoryUsage().heapUsed};
  console.log('Native archive benchmark: '+JSON.stringify(metrics));
  return metrics;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  await benchmarkNativeAssets(path.resolve(process.argv[2]||'packages/components'));
}
