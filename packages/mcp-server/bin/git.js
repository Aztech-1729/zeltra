// Explicit local Git operations; never exposed as an MCP tool.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const BOARD='.zeltra/board.zeltra.json';
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
function renameWithRetrySync(tmp,file,attempts=5){
  for(let i=0;i<attempts;i++){
    try{fs.renameSync(tmp,file);return;}
    catch(err){
      if(i===attempts-1||!['EPERM','EBUSY','EACCES'].includes(err.code))throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,15*(i+1));
    }
  }
}
function atomic(file,content){
  const tmp=file+'.'+crypto.randomUUID()+'.tmp';
  try{fs.writeFileSync(tmp,content,{flag:'wx',mode:0o600,flush:true});renameWithRetrySync(tmp,file);}
  finally{try{fs.unlinkSync(tmp);}catch{}}
}
function git(cwd,args){
  return execFileSync('git',args,{cwd,encoding:'utf8',maxBuffer:16*1024*1024,windowsHide:true,stdio:['ignore','pipe','pipe']}).trimEnd();
}
function boardPath(root){
  const dir=path.join(root,'.zeltra'),file=path.join(root,BOARD);
  if(fs.existsSync(dir)&&(!fs.lstatSync(dir).isDirectory()||fs.lstatSync(dir).isSymbolicLink()))throw Error('Unsafe .zeltra directory');
  if(fs.existsSync(file)&&(!fs.lstatSync(file).isFile()||fs.lstatSync(file).isSymbolicLink()))throw Error('Unsafe board path');
  return file;
}
function validate(doc,check){
  const result=check(doc);if(!result.ok)throw Error(result.errors.join('; '));return result.document;
}
export async function runGitCommand(args,{validateDocument,mergeBoards,getBoard,architecture,syncArchitecture,cwd=process.cwd()}){
  const [command,...rest]=args;
  if(command==='merge-driver'){
    if(rest.length!==3)throw Error('Usage: --git merge-driver BASE OURS THEIRS');
    const [base,ours,theirs]=rest;
    const result=mergeBoards(read(base),read(ours),read(theirs));
    if(!result.ok){console.error(JSON.stringify(result.conflicts,null,2));return 1;}
    atomic(ours,JSON.stringify(validate(result.document,validateDocument),null,2)+'\n');return 0;
  }
  const root=git(cwd,['rev-parse','--show-toplevel']);
  const file=boardPath(root);
  if(command==='status'){
    console.log(git(root,['status','--short','--',BOARD])||'Board working tree is clean');
  }else if(command==='branches'){
    console.log(git(root,['branch','--list','--no-color']));
  }else if(command==='branch'){
    if(rest.length!==1||!(/^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/).test(rest[0]))throw Error('Usage: --git branch NAME');
    git(root,['check-ref-format','--branch',rest[0]]);git(root,['branch','--',rest[0]]);
    console.log('Created branch '+rest[0]+' (use git switch to switch branches)');
  }else if(command==='read'){
    console.log(JSON.stringify(validate(read(file),validateDocument),null,2));
  }else if(command==='architecture'){
    console.log(JSON.stringify(architecture(root),null,2));
  }else if(command==='sync-architecture'||command==='watch-architecture'){
    if(typeof syncArchitecture!=='function')throw Error('Architecture sync unavailable');
    if(command==='sync-architecture'){
      if(rest.length)throw Error('Usage: --git sync-architecture');
      const result=await syncArchitecture(root);console.log(JSON.stringify(result,null,2));
    }else{
      const seconds=rest.length?Number(rest[0]):10;
      if(rest.length>1||!Number.isFinite(seconds)||seconds<5||seconds>300)throw Error('Usage: --git watch-architecture [5–300 seconds]');
      console.log('Watching tracked repository structure. Ctrl+C stops. Review changes in Zeltra; no auto-approval.');
      let last='';
      for(;;){
        try{const result=await syncArchitecture(root),text=JSON.stringify(result);if(text!==last){console.log(text);last=text;}}
        catch(err){const text='Architecture sync paused: '+err.message;if(text!==last){console.error(text);last=text;}}
        await new Promise(r=>setTimeout(r,seconds*1000));
      }
    }
  }else if(command==='save'||command==='commit'){
    if(command==='commit'&&(rest.length!==1||!rest[0].trim()))throw Error('Usage: --git commit "message"');
    const doc=validate(await getBoard(),validateDocument);
    fs.mkdirSync(path.dirname(file),{recursive:true});boardPath(root);
    atomic(file,JSON.stringify(doc,null,2)+'\n');
    if(command==='commit'){
      git(root,['add','--',BOARD]);
      console.log(git(root,['commit','--only','-m',rest[0],'--',BOARD]));
    }else console.log('Saved '+BOARD);
  }else throw Error('Usage: --git status|branches|branch NAME|save|commit MESSAGE|read|architecture|sync-architecture|watch-architecture [SECONDS]|merge-driver BASE OURS THEIRS');
  return 0;
}
