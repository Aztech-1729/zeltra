// Lossless, seekable, independently compressed static vector blocks.
// Runtime uses only Node built-ins. The index contains names, refs and
// provenance; bodies are inflated on demand with strict byte limits.
import fs from 'node:fs';
import crypto from 'node:crypto';
import {brotliCompressSync,brotliDecompressSync,constants} from 'node:zlib';
const MAGIC=Buffer.from('ZELTRA01'),HEADER=64,MAX_BLOCK=512*1024,MAX_INDEX=64*1024*1024,MAX_FILE=1024*1024*1024;
const MAX_ITEMS=192,MAX_BLOCKS=100000,MAX_CACHE=8*1024*1024;
const hash=b=>crypto.createHash('sha256').update(b).digest();
const hex=b=>hash(b).toString('hex');
const eq=(a,b)=>a.length===b.length&&crypto.timingSafeEqual(a,b);
const compress=(raw,quality=5)=>brotliCompressSync(raw,{params:{[constants.BROTLI_PARAM_QUALITY]:quality,[constants.BROTLI_PARAM_SIZE_HINT]:raw.length}});
function inflate(data,size,digest,max){
  if(!Number.isSafeInteger(size)||size<1||size>max)throw Error('Invalid archive inflate length');
  const raw=brotliDecompressSync(data,{maxOutputLength:size});
  if(raw.length!==size||hex(raw)!==digest)throw Error('Native archive checksum mismatch');
  return raw;
}
function writeAll(fd,b,offset){for(let i=0;i<b.length;){const n=fs.writeSync(fd,b,i,b.length-i,offset+i);if(!n)throw Error('Short archive write');i+=n;}}
function readAll(fd,n,offset){const b=Buffer.allocUnsafe(n);for(let i=0;i<n;){const got=fs.readSync(fd,b,i,n-i,offset+i);if(!got)throw Error('Truncated native archive');i+=got;}return b;}
const stableIcon=i=>[i.body,i.left??0,i.top??0,i.width,i.height,i.color||'#475569'];
const iconFrom=a=>({body:a[0],left:a[1],top:a[2],width:a[3],height:a[4],color:a[5]});
function validRecord(a){return Array.isArray(a)&&a.length===6&&typeof a[0]==='string'&&a[0].length<=48000&&a.slice(1,5).every(Number.isFinite)&&a[3]>0&&a[4]>0&&typeof a[5]==='string';}
const digestEntry=(h,key,digest)=>h.update(key,'utf8').update('\0').update(digest);
// A writer receives the same canonical icons that the raw catalog accepts.
// Deduplication is exact within a collection, including transformed aliases.
export function createArchiveWriter(file){
  const tmp=file+'.tmp-'+process.pid+'-'+crypto.randomBytes(6).toString('hex');
  const fd=fs.openSync(tmp,'wx',0o644);
  let closed=false,offset=HEADER,pack=null,records=[],bytes=2,refs=[],seen=new Map(),packHash=null;
  const blocks=[],collections=Object.create(null);
  function flush(){
    if(!records.length)return;
    const raw=Buffer.from('['+records.join(',')+']');
    if(raw.length>MAX_BLOCK)throw Error('Archive block exceeds limit');
    const compressed=compress(raw);if(offset+compressed.length>MAX_FILE||blocks.length>=MAX_BLOCKS)throw Error('Archive exceeds format limits');
    writeAll(fd,compressed,offset);
    blocks.push([offset,compressed.length,raw.length,records.length,hex(raw)]);offset+=compressed.length;
    records=[];bytes=2;
  }
  function finishPack(){
    if(pack===null)return;flush();
    collections[pack]={refs,digest:packHash.digest('hex')};
    pack=null;refs=[];seen=new Map();packHash=null;
  }
  function add(p,key,icon){
    if(p!==pack){finishPack();pack=p;packHash=crypto.createHash('sha256');}
    const record=JSON.stringify(stableIcon(icon)),recordBytes=Buffer.byteLength(record)+1,digest=hash(record);
    // Use the complete serialized record as key: no probabilistic equality.
    let ref=seen.get(record);
    if(ref===undefined){
      if(records.length&&(records.length>=MAX_ITEMS||bytes+recordBytes>MAX_BLOCK))flush();
      ref=blocks.length*256+records.length;records.push(record);bytes+=recordBytes;seen.set(record,ref);
    }
    refs.push(ref);digestEntry(packHash,key,digest);
  }
  function complete(index){
    finishPack();
    for(const [id,info] of Object.entries(index.collections)){
      const c=collections[id]||{refs:[],digest:crypto.createHash('sha256').digest('hex')};
      if(c.refs.length!==info.keys.length)throw Error('Archive/index entry mismatch: '+id);
      Object.assign(info,c);
    }
    const meta={...index,schema:2,blocks};
    const raw=Buffer.from(JSON.stringify(meta));
    if(raw.length>MAX_INDEX)throw Error('Native archive index exceeds size limit');
    const compressed=compress(raw,7);
    if(offset+compressed.length>MAX_FILE)throw Error('Native archive exceeds size limit');
    writeAll(fd,compressed,offset);
    const head=Buffer.alloc(HEADER);MAGIC.copy(head);
    head.writeBigUInt64LE(BigInt(offset),8);head.writeUInt32LE(compressed.length,16);head.writeUInt32LE(raw.length,20);hash(raw).copy(head,24);
    writeAll(fd,head,0);fs.fsyncSync(fd);fs.closeSync(fd);closed=true;
    fs.renameSync(tmp,file);
    return {index:meta,bytes:offset+compressed.length,indexBytes:compressed.length,blocks:blocks.length,uniqueVectors:blocks.reduce((s,b)=>s+b[3],0)};
  }
  function abort(){if(!closed){fs.closeSync(fd);closed=true;}fs.rmSync(tmp,{force:true});}
  return {add,complete,abort};
}
function locate(keys,key){
  let lo=0,hi=keys.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(keys[mid]<key)lo=mid+1;else hi=mid;}
  return keys[lo]===key?lo:-1;
}
export function openArchive(file){
  const fd=fs.openSync(file,'r');let meta,indexOffset;
  try{
    const size=fs.fstatSync(fd).size;
    if(size<HEADER||size>MAX_FILE)throw Error('Invalid native archive size');
    const header=readAll(fd,HEADER,0);
    if(!eq(header.subarray(0,8),MAGIC))throw Error('Unknown native archive format');
    indexOffset=Number(header.readBigUInt64LE(8));const zipped=header.readUInt32LE(16),raw=header.readUInt32LE(20);
    if(!Number.isSafeInteger(indexOffset)||indexOffset<HEADER||zipped<1||zipped>MAX_INDEX||indexOffset+zipped!==size)throw Error('Invalid native archive index range');
    meta=JSON.parse(inflate(readAll(fd,zipped,indexOffset),raw,header.subarray(24,56).toString('hex'),MAX_INDEX));
  }finally{fs.closeSync(fd);}
  if(meta?.schema!==2||!Array.isArray(meta.blocks)||meta.blocks.length>MAX_BLOCKS||!meta.collections||typeof meta.collections!=='object')throw Error('Invalid native archive index');
  let end=HEADER;
  for(const b of meta.blocks){
    if(!Array.isArray(b)||b.length!==5||b.slice(0,4).some(x=>!Number.isSafeInteger(x))||b[0]!==end||b[1]<1||b[1]>MAX_BLOCK+1024||b[2]<1||b[2]>MAX_BLOCK||b[3]<1||b[3]>MAX_ITEMS||!/^[a-f0-9]{64}$/.test(b[4]))throw Error('Invalid native archive block');
    end+=b[1];
  }
  if(end!==indexOffset)throw Error('Native archive block ranges do not cover data');
  const used=new Set();let total=0;
  for(const [id,p] of Object.entries(meta.collections)){
    if(!Array.isArray(p.keys)||!Array.isArray(p.refs)||p.keys.length!==p.refs.length||p.keys.length>100000||!/^[a-f0-9]{64}$/.test(p.digest)||!Number.isSafeInteger(p.skipped)||p.skipped<0)throw Error('Invalid archive collection '+id);
    const packBlocks=new Set();
    for(let i=0;i<p.keys.length;i++){
      const ref=p.refs[i],block=Math.floor(ref/256),slot=ref%256;
      if(typeof p.keys[i]!=='string'||(i&&p.keys[i-1]>=p.keys[i])||!Number.isSafeInteger(ref)||ref<0||!meta.blocks[block]||slot>=meta.blocks[block][3])throw Error('Invalid archive entry '+id);
      packBlocks.add(block);
    }
    for(const b of packBlocks){if(used.has(b))throw Error('Archive block shared across collections');used.add(b);}
    total+=p.keys.length;
  }
  if(total!==meta.total||used.size!==meta.blocks.length||Object.values(meta.collections).reduce((s,p)=>s+p.skipped,0)!==meta.skipped)throw Error('Native archive count mismatch');
  const cache=new Map();let cacheBytes=0,reads=0,hits=0;
  function readBlock(n){
    if(cache.has(n)){const c=cache.get(n);cache.delete(n);cache.set(n,c);hits++;return c.records;}
    const b=meta.blocks[n];if(!b)throw Error('Unknown archive block');
    const fd=fs.openSync(file,'r');let raw;
    try{raw=inflate(readAll(fd,b[1],b[0]),b[2],b[4],MAX_BLOCK);}finally{fs.closeSync(fd);}
    const records=JSON.parse(raw);if(!Array.isArray(records)||records.length!==b[3]||!records.every(validRecord))throw Error('Invalid archive vector records');
    // Allow for JS string/object overhead, not just compressed payload bytes.
    const cost=raw.length*2+records.length*160;
    while(cache.size&&(cacheBytes+cost>MAX_CACHE||cache.size>=24)){const first=cache.keys().next().value;cacheBytes-=cache.get(first).cost;cache.delete(first);}
    if(cost<=MAX_CACHE){cache.set(n,{records,cost});cacheBytes+=cost;}
    reads++;return records;
  }
  function get(pack,key){
    const p=Object.hasOwn(meta.collections,pack)?meta.collections[pack]:null;if(!p)return null;
    const i=locate(p.keys,key);if(i<0)return null;
    const ref=p.refs[i];return iconFrom(readBlock(Math.floor(ref/256))[ref%256]);
  }
  // Full verification recomputes the ordered ID+vector digest from the
  // archive, decoding each unique block once per collection.
  function verifyAll(){
    let entries=0;
    for(const [id,p] of Object.entries(meta.collections)){
      const digests=new Map(),h=crypto.createHash('sha256');
      for(let i=0;i<p.keys.length;i++){
        const ref=p.refs[i],block=Math.floor(ref/256),slot=ref%256;
        if(!digests.has(block))digests.set(block,readBlock(block).map(a=>hash(JSON.stringify(a))));
        digestEntry(h,p.keys[i],digests.get(block)[slot]);entries++;
      }
      if(h.digest('hex')!==p.digest)throw Error('Lossless archive digest mismatch: '+id);
    }
    return {entries,collections:Object.keys(meta.collections).length,uniqueVectors:meta.blocks.reduce((s,b)=>s+b[3],0),blocks:meta.blocks.length};
  }
  return {index:meta,get,verifyAll,clearCache(){cache.clear();cacheBytes=0;},stats:()=>({cachedBlocks:cache.size,estimatedCacheBytes:cacheBytes,reads,hits})};
}
