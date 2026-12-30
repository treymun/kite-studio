import { join,dirname,resolve } from 'node:path';
import {mkdirSync,readFileSync,existsSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:net';
import {createInterface} from 'node:readline';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {randomBytes,createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {createStudio,revokeProfiles} from './studio.mjs';
import {createArt} from './art.mjs';
import {OpenCode} from './opencode.mjs';
import {createProviderBridge,reasoningPolicy} from './provider.mjs';
import {relay,dataRoot} from './relay.mjs';
import {ExampleAgent} from './example.mjs';
import {seedFolder} from './remix.mjs';

const app=resolve(import.meta.dirname,'..');
const exe=join(app,'runtime','opencode.exe');
const clientFile=join(app,'Kite-Studio.exe');
const emit=update=>process.stdout.write(JSON.stringify(update)+'\n');
const loopback='127.0.0.1';
const rnd=()=>randomBytes(32).toString('base64url');
const listen=async server=>{server.listen(0,loopback);await once(server,'listening');return server.address().port};
const close=server=>{if(server?.listening){server.close();server.closeAllConnections?.()}};
const messages=createInterface({input:process.stdin,terminal:false});
let gateway,bridge,agentProcess,connection,shutting=false,codeTimer,job,busy=false;
const pending=new Map();
let profileDir;
function approve({command},signal){
  if(shutting||signal?.aborted||pending.size||typeof command!=='string'||!command.trim()||command.length>5500)return false;
  const id=randomBytes(16).toString('hex');
  return new Promise(resolve=>{
    const cancel=()=>{if(pending.has(id)){finish(false);emit({cancelApproval:id})}};
    const timer=setTimeout(cancel,65000);
    function finish(decision){
      if(!pending.delete(id))return;
      signal?.removeEventListener('abort',cancel);
      clearTimeout(timer);resolve(decision===true&&!signal?.aborted);
    }
    pending.set(id,finish);
    signal?.addEventListener('abort',cancel,{once:true});
    emit({approval:id,command});
  });
}
function rejectAll(){for(const [id,reject] of pending){reject(false);emit({cancelApproval:id})}}
async function stop(error){
  if(shutting)return;
  shutting=true;
  if(error)emit({ready:false,error});
  clearTimeout(codeTimer);rejectAll();
  const fallback=setTimeout(()=>process.exit(error?1:0),2700);
  try{
    close(gateway?.server);close(bridge);
    if(agentProcess && agentProcess.exitCode===null)agentProcess.kill();
    await connection?.close();
  }catch{}
  clearTimeout(fallback);process.exit(error?1:0);
}
function pair(){
  clearTimeout(codeTimer);
  const code=gateway.issueCode();
  emit({code});codeTimer=setTimeout(()=>emit({code:''}),600000);
}
function profileEnv(root,token,password,model,port){
  const sub=part=>join(root,part);
  const env={
    SystemRoot:process.env.SystemRoot,WINDIR:process.env.SystemRoot,ComSpec:join(process.env.SystemRoot,'System32','cmd.exe'),
    SHELL:join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
    PATH:[join(app,'compiler','bin'),join(app,'runtime'),join(process.env.SystemRoot,'System32'),process.env.SystemRoot,join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0'),join(process.env.ProgramFiles||'C:\\Program Files','PowerShell','7')].join(';'),
    HOME:root,USERPROFILE:root,HOMEDRIVE:root.slice(0,2),HOMEPATH:root.slice(2),
    APPDATA:sub('roaming'),LOCALAPPDATA:sub('local'),PROGRAMDATA:sub('programdata'),TEMP:sub('tmp'),TMP:sub('tmp'),TMPDIR:sub('tmp'),
    XDG_DATA_HOME:sub('data'),XDG_CONFIG_HOME:sub('config'),XDG_STATE_HOME:sub('state'),XDG_CACHE_HOME:sub('cache'),
    OPENCODE_TEST_HOME:root,OPENCODE_CONFIG_DIR:sub('config/opencode'),
    OPENCODE_DISABLE_AUTOUPDATE:'1',OPENCODE_DISABLE_PROJECT_CONFIG:'1',OPENCODE_DISABLE_CLAUDE_CODE:'1',
    OPENCODE_DISABLE_MODELS_FETCH:'1',OPENCODE_DISABLE_FREE_MODELS:'1',OPENCODE_DISABLE_FILEWATCHER:'1',
    DO_NOT_TRACK:'1',OTEL_SDK_DISABLED:'true',OPENCODE_DISABLE_TELEMETRY:'1',OPENCODE_DISABLE_GZIP:'1',
    OPENCODE_PASSWORD:password,KITE_VM_TOKEN:token,CI:'true'
  };
  for(const dir of [env.APPDATA,env.LOCALAPPDATA,env.PROGRAMDATA,env.TEMP,env.XDG_DATA_HOME,env.XDG_CONFIG_HOME,env.XDG_STATE_HOME,env.XDG_CACHE_HOME,env.OPENCODE_CONFIG_DIR])mkdirSync(dir,{recursive:true});
  writeFileSync(join(env.OPENCODE_CONFIG_DIR,'opencode.jsonc'),JSON.stringify({
    model:'kite/'+model,plugins:['-opencode.provider.ollama','-opencode.provider.lmstudio','-opencode.provider.vllm','-opencode.provider.discovery','-opencode.tools'],
    permissions:[{action:'*',resource:'*',effect:'deny'}],
    providers:{kite:{name:'Kite',env:['KITE_VM_TOKEN'],package:'@opencode/ai/providers/openai-compatible',
      settings:{baseURL:'http://127.0.0.1:'+port+'/v1',encoding:'none'},
      models:{[model]:{name:'Kite coding',capabilities:{tools:true,input:['text'],output:['text']},limit:{context:24576,output:8192}}}}}
  }));
  return env;
}
async function startOpenCode(config){
  const token=rnd(),password=rnd(),model=config.model;
  const folder=join(dataRoot,'Opencode');
  const projectRoot=join(dataRoot,'Projects');
  mkdirSync(projectRoot,{recursive:true});
  if(createHash('sha256').update(readFileSync(exe)).digest('hex')!=='c5b30f63511b44e04f3d1c4a5474ee03133e2549047032f932d9e7cb4f121522')throw Error('Unexpected OpenCode build');
  const options={KITE_VM_TOKEN:token,KITE_MODEL:model,KITE_PROVIDER:config.provider,KITE_PROVIDER_KEY:config.key,KITE_DAILY_CALLS:config.daily,KITE_MAX_TOKENS:8192};
  // Studio admits a single active build. Associate every tool turn with its
  // project for the duration of the run, never with a device or an account.
  const reasoning=reasoningPolicy(config);
  let conversation,effort;
  bridge=createProviderBridge(options,{usageDir:join(dataRoot,'usage','coding'),getSessionId:()=>conversation,getEffort:()=>effort,onStatus:emit});
  const localPort=await listen(bridge);
  const env=profileEnv(folder,token,password,model,localPort);
  const reservation=createServer();
  const port=await listen(reservation);
  const url='http://127.0.0.1:'+port;
  const agent=new OpenCode({url,password,root:projectRoot,model,timeoutMs:300000,native:true,approve});
  reservation.close();
  agentProcess=spawn(exe,['serve','--hostname',loopback,'--port',String(port)],{cwd:projectRoot,env,windowsHide:true,stdio:'ignore'});
  agentProcess.once('error',()=>void stop('OpenCode could not launch. Check its executable.'));
  agentProcess.once('exit',()=>{if(!shutting)void stop('OpenCode closed. Restart the host to reconnect.')});
  for(let n=0;n<65;n++){
    if(shutting)throw Error('Stopping');
    const r=await fetch(url+'/api/info',{signal:AbortSignal.timeout(900),redirect:'error'}).catch(()=>undefined);
    if(r){
      await r.body?.cancel();
      if(r.status!==401)throw Error('Expected authentication');
      await agent.check();
      return {remix:seedFolder(projectRoot),reasoning,async run(task){
        if(conversation)throw Error('Another session is active');
        conversation=task.id;
        effort=task.effort??reasoning.level;
        try{return await agent.run(task)}finally{conversation=effort=undefined}
      }};
    }
    await delay(240);
  }
  throw Error('Timed out');
}
async function boot(config){
  let stage='Check the host settings.';
  try{
    const demo=!config.key;
    let agent,art;
    if(demo)agent=new ExampleAgent();
    else{
      emit({status:'Starting OpenCode and the private model bridge…'});
      stage='Check the model ID, key format and local OpenCode files.';
      agent=await startOpenCode(config);
      if(config.artKey)art=createArt({KITE_ART_KEY:config.artKey},{usageDir:join(dataRoot,'usage','art')});
    }
    if(config.remote){
      stage='Could not confirm the HTTPS address. Check the connection and try again.';
      emit({status:'Checking the HTTPS certificate…'});
      connection=await relay();
      const configured=JSON.parse(readFileSync(join(dataRoot,'connection.json'),'utf8')).origin;
      if(configured!==connection.origin)throw Error('Host address changed');
    }
    if(shutting)return;
    stage='Could not open the project store. Check host storage.';
    const store=demo?'demo':'studio-'+createHash('sha256').update(config.provider+'|'+config.model).digest('hex').slice(0,14);
    profileDir=join(dataRoot,store);
    gateway=createStudio({dir:profileDir,agent,art,publicOrigin:connection?.origin,
      apiOnly:!!config.remote,persist:!demo,
      onDevices:(paired,used)=>{if(used)clearTimeout(codeTimer);emit({paired,...used?{code:''}:{}})}
    });
    const local=await listen(gateway.server);
    const status=(demo?'Demo · no billing. ':'Live · OpenCode. ')+(config.remote?'Ready for pairing.':'Local only at http://127.0.0.1:'+local);
    if(config.remote){
      stage='Could not open the relay. Check your internet or stop another instance.';
      emit({status:'Connecting the pairing service…'});
      const tunnel=await connection.attach(gateway.server,event=>{
        if(event.type==='reconnecting'&&!shutting)emit({status:'Reconnecting to OpenTunnel…'});
        if(event.type==='connected'&&busy)emit({status});
      });
      tunnel.closed.then(()=>void stop('The remote connection closed. Please restart.'),()=>void stop('Remote connection failed. Please restart.'));
    }
    if(shutting)return;
    busy=true;emit({status,ready:true,paired:gateway.paired(),client:config.remote&&existsSync(clientFile)?clientFile:''});pair();
  }catch{await stop(stage)}
}
messages.on('line',line=>{
  if(!job){
    try{job=boot(JSON.parse(line.replace(/^\uFEFF/,'')))}catch{void stop('Invalid host configuration.')}
    return;
  }
  if(line==='stop'){void stop();return}
  if(!gateway||!busy||shutting)return;
  if(line==='revoke'){
    clearTimeout(codeTimer);rejectAll();
    try{gateway.revoke();revokeProfiles(dataRoot,profileDir)}
    catch{void stop('Some pairings could not be cleared. Check host storage before restarting.')}
  }
  else if(line==='pair')pair();
  else{
    const answer=line.match(/^(allow|deny) ([0-9a-f]{32})$/);
    if(answer)pending.get(answer[2])?.(answer[1]==='allow');
  }
});
messages.once('close',()=>void stop());
process.once('SIGINT',()=>void stop());process.once('SIGTERM',()=>void stop());
process.on('uncaughtException',()=>void stop('Unexpected host error. Please restart.'));
process.on('unhandledRejection',()=>void stop('A host service failed. Please restart.'));
