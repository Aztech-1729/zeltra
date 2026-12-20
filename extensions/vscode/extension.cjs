const vscode=require('vscode');
const path=require('node:path');
const fs=require('node:fs');
const {execFile}=require('node:child_process');
function activate(context){
  const cfg=()=>vscode.workspace.getConfiguration('zeltra');
  const open=()=>vscode.env.openExternal(vscode.Uri.parse('http://127.0.0.1:'+cfg().get('port',4477)));
  async function run(args){
    if(!vscode.workspace.isTrusted)throw Error('Trust the workspace before running local Git commands.');
    const folder=vscode.workspace.workspaceFolders?.[0];
    if(!folder||folder.uri.scheme!=='file')throw Error('Open a local Git workspace first.');
    const cli=cfg().get('cliPath','');
    if(!path.isAbsolute(cli)||!fs.existsSync(cli)||!fs.statSync(cli).isFile())throw Error('Set zeltra.cliPath to the absolute path of zeltra-mcp.js.');
    return await new Promise((resolve,reject)=>execFile('node',[cli,'--git',...args],{cwd:folder.uri.fsPath,env:{...process.env,ZELTRA_PORT:String(cfg().get('port',4477))},timeout:30000,maxBuffer:12*1024*1024,windowsHide:true},(err,stdout,stderr)=>err?reject(Error(stderr||err.message)):resolve(stdout)));
  }
  const register=(name,fn)=>context.subscriptions.push(vscode.commands.registerCommand(name,async()=>{
    try{await fn();}catch(e){vscode.window.showErrorMessage('Zeltra: '+e.message);}
  }));
  register('zeltra.openBoard',open);
  register('zeltra.architecture',async()=>{
    const content=await run(['architecture']);
    const doc=await vscode.workspace.openTextDocument({language:'json',content});
    await vscode.window.showTextDocument(doc);
    vscode.window.showInformationMessage('Save this JSON as .zeltra.json and import it into the Zeltra board.');
  });
  register('zeltra.saveBoard',async()=>{await run(['save']);vscode.window.showInformationMessage('Zeltra board snapshot saved.');});
  register('zeltra.commitBoard',async()=>{
    const message=await vscode.window.showInputBox({prompt:'Commit only .zeltra/board.zeltra.json',validateInput:s=>s.trim()?undefined:'Enter a message'});
    if(!message)return;
    await run(['commit',message]);vscode.window.showInformationMessage('Zeltra board snapshot committed.');
  });
}
module.exports={activate};
