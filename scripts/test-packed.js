// Test the actual installed tarball, not just its file listing.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {benchmarkNativeAssets,directoryBytes} from './bench-native-assets.js';
const npm=process.env.npm_execpath;
if(!npm)throw Error('Run through npm run test:packed');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'zeltra-pack-'));
try{
  execFileSync(process.execPath,[npm,'pack','--workspace=packages/mcp-server','--pack-destination',dir],{stdio:'inherit'});
  const tar=fs.readdirSync(dir).find(f=>f.endsWith('.tgz'));assert.ok(tar);
  fs.writeFileSync(path.join(dir,'package.json'),'{"private":true}');
  execFileSync(process.execPath,[npm,'install','--offline','--ignore-scripts','--no-audit','--no-fund','--cache',path.join(dir,'empty-npm-cache'),path.join(dir,tar)],{cwd:dir,stdio:'inherit'});
  const root=path.join(dir,'node_modules','zeltra-mcp'),version=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).version;
  assert.equal(execFileSync(process.execPath,[path.join(root,'bin','zeltra-mcp.js'),'--version'],{encoding:'utf8'}).trim(),version);
  const requests=[{id:1,method:'initialize',params:{}},{id:2,method:'tools/call',params:{name:'get_board',arguments:{}}},{id:3,method:'tools/call',params:{name:'resolve_diff',arguments:{all:true,decision:'accept'}}},{id:4,method:'tools/call',params:{name:'get_component',arguments:{id:'core:mongodb'}}},{id:5,method:'tools/list',params:{}},{id:6,method:'tools/call',params:{name:'list_component_packs',arguments:{}}},{id:7,method:'tools/call',params:{name:'get_component',arguments:{id:'lucide:database'}}},{id:8,method:'tools/call',params:{name:'search_components',arguments:{query:'database',pack:'lucide'}}},{id:9,method:'resources/read',params:{uri:'ui://zeltra/workspace.html'}},{id:10,method:'tools/call',params:{name:'show_workspace',arguments:{view:'board'}}}];
  const p=spawnSync(process.execPath,[path.join(root,'bin','zeltra-mcp.js')],{input:requests.map(r=>JSON.stringify({jsonrpc:'2.0',...r})).join('\n')+'\n',encoding:'utf8',timeout:120000,maxBuffer:16*1024*1024,env:{...process.env,ZELTRA_TEST_MINIMAL_ASSETS:'0',ZELTRA_ASSET_DIR:path.join(dir,'empty-assets'),ZELTRA_PORT:'0',ZELTRA_STATE_FILE:':memory:'}});
  assert.equal(p.status,0,p.stderr);const out=p.stdout.trim().split('\n').map(JSON.parse);
  assert.equal(out.find(x=>x.id===1).result.serverInfo.version,version);
  assert.ok(JSON.parse(out.find(x=>x.id===2).result.content[0].text).nodes.length);
  assert.equal(out.find(x=>x.id===3).result.isError,true);
  assert.equal(JSON.parse(out.find(x=>x.id===4).result.content[0].text).component.id,'core:mongodb');
  assert.equal(out.find(x=>x.id===5).result.tools.length,21);
  assert.equal(out.find(x=>x.id===5).result.tools.find(t=>t.name==='show_workspace')._meta.ui.resourceUri,'ui://zeltra/workspace.html');
  assert.equal(out.find(x=>x.id===9).result.contents[0].mimeType,'text/html;profile=mcp-app');
  assert.match(out.find(x=>x.id===9).result.contents[0].text,/ui\/initialize/);
  assert.equal(out.find(x=>x.id===10).result.structuredContent.kind,'zeltra-workspace');
  assert.match(out.find(x=>x.id===10).result.structuredContent.svg,/<svg/);
  const native=JSON.parse(out.find(x=>x.id===6).result.content[0].text);
  assert.equal(native.native,true);assert.equal(native.nativeStorage,'compressed');assert.equal(native.nativeCollections,296);
  assert.equal(native.nativeTotal,590479);assert.equal(native.nativeSkipped,77670);
  assert.ok(native.available.filter(p=>p.eligible).every(p=>p.bundled));
  assert.equal(JSON.parse(out.find(x=>x.id===7).result.content[0].text).component.id,'lucide:database');
  assert.ok(JSON.parse(out.find(x=>x.id===8).result.content[0].text).items.some(i=>i.id==='lucide:database'));
  assert.ok(!native.installed.some(p=>p.id==='ps'));
  assert.ok(!fs.existsSync(path.join(dir,'empty-assets')),'no separate local pack installation should occur');
  console.log('Installed standalone tarball initialized with '+native.nativeTotal+' safe native assets, '+native.nativeCollections+' collections and '+native.nativeSkipped+' unsupported assets, with no separate download.');
  const installedPackage=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
  assert.deepEqual(installedPackage.dependencies||{},{});
  assert.ok(!fs.existsSync(path.join(dir,'node_modules','@iconify')));
  assert.ok(!fs.existsSync(path.join(dir,'node_modules','@lobehub')));
  assert.ok(!fs.existsSync(path.join(dir,'node_modules','spdx-license-list')));
  const components=path.join(root,'vendor','components');
  const {createNativeCatalog}=await import(pathToFileURL(path.join(components,'native-assets.js')).href);
  const {openArchive}=await import(pathToFileURL(path.join(components,'native-archive.js')).href);
  const catalog=createNativeCatalog();for(const p of catalog.packs()){const first=catalog.candidates({pack:p.id}).next().value;if(first)assert.ok(catalog.get(first.id),first.id);}
  const full=openArchive(path.join(components,'native-assets.zasset')).verifyAll();assert.equal(full.entries,590479);assert.equal(full.collections,296);
  const benchmark=await benchmarkNativeAssets(components);
  const installedBytes=directoryBytes(root),tarballBytes=fs.statSync(path.join(dir,tar)).size;
  assert.ok(installedBytes<benchmark.rawBytes*.4,'Expected >=60% installed storage savings');
  assert.ok(tarballBytes<benchmark.rawBytes*.4,'Expected >=60% package storage savings');
  console.log('Verified final package footprint: '+JSON.stringify({installedBytes,tarballBytes,previousRawBytes:benchmark.rawBytes,reductionPercent:Math.round((1-installedBytes/benchmark.rawBytes)*10000)/100,entries:full.entries,uniqueVectors:full.uniqueVectors,externalRuntimeDependencies:0,emptyCacheOfflineInstall:true}));

}finally{fs.rmSync(dir,{recursive:true,force:true});}
