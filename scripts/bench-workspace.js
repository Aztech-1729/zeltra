import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {performance} from 'node:perf_hooks';
import {createDocument,validateDocument} from '../packages/schema/index.js';
import {compileDiagram} from '../packages/components/diagram.js';
import {compileTypedDiagram} from '../packages/components/typed-diagrams.js';
import {assistantIntro} from '../packages/components/professional-fixture.js';
import {specs} from '../packages/components/typed-fixtures.js';
import {exportToSVG} from '../packages/engine/exporter.js';
import {worldViewport,visibleNode,visibleEdge} from '../packages/engine/viewport.js';
const dir=process.argv[2]||'test-results/diagram-benchmarks';mkdirSync(dir,{recursive:true});
const report={node:process.version,platform:process.platform,arch:process.arch,fixtures:[],viewport:[],limitations:'Node-side compilation, validation, SVG export and viewport selection only; not browser FPS, GPU render latency or external competitor scores.'};
const ms=n=>Math.round(n*100)/100;
for(const [id,spec] of [['professional',assistantIntro],...specs.map(s=>[s.diagramType,s])]){
 const start=performance.now(),g=spec.diagramType?compileTypedDiagram(spec):compileDiagram(spec),compileMs=ms(performance.now()-start);
 const d=createDocument({title:spec.title,nodes:g.nodes,edges:g.edges});assert.ok(validateDocument(d).ok);
 const bad=g.quality.issues.filter(i=>['overlap','text-overflow','small-text','invalid-geometry','dangling-edge'].includes(i.type));
 assert.deepEqual(bad,[],id+' quality gate');
 const t=performance.now(),svg=exportToSVG(d,{isDark:false,showDiff:false}),exportMs=ms(performance.now()-t);
 writeFileSync(join(dir,id+'.input.json'),JSON.stringify(spec,null,2)+'\n');writeFileSync(join(dir,id+'.zeltra.json'),JSON.stringify(d,null,2)+'\n');writeFileSync(join(dir,id+'.svg'),svg);
 report.fixtures.push({id,nodes:d.nodes.length,edges:d.edges.length,compileMs,exportMs,quality:g.quality});
}
for(const count of [1000,5000,10000]){
 const nodes=Array.from({length:count},(_,i)=>({id:'n'+i,x:i%100*220,y:Math.floor(i/100)*130,w:160,h:90,kind:'rectangle'}));
 const edges=Array.from({length:Math.floor(count*1.2)},(_,i)=>({id:'e'+i,from:'n'+(i%count),to:'n'+((i%count+1)%count)}));
 const map=new Map(nodes.map(n=>[n.id,n])),times=[];let visibleNodes=0,visibleEdges=0;
 for(let i=0;i<65;i++){
   const viewport=worldViewport({x:1100+(i%10)*22,y:550,zoom:1},1440,900),start=performance.now();
   visibleNodes=nodes.filter(n=>visibleNode(n,viewport)).length;visibleEdges=edges.filter(e=>visibleEdge(e,map,viewport)).length;
   if(i>=5)times.push(performance.now()-start);
 }
 times.sort((a,b)=>a-b);assert.ok(visibleNodes<count&&visibleEdges<edges.length);
 report.viewport.push({nodes:count,edges:edges.length,visibleNodes,visibleEdges,p50Ms:ms(times[Math.floor(times.length*.5)]),p95Ms:ms(times[Math.floor(times.length*.95)]),heapMiB:ms(process.memoryUsage().heapUsed/1048576)});
}
writeFileSync(join(dir,'report.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
