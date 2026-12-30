import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
const base=new URL('./',import.meta.url);
const children=new Set();
function shutdown(){for(const p of children){if(p.exitCode===null)p.kill()}}
process.once('exit',shutdown);
process.on('SIGINT',()=>{shutdown();process.exit(0)});
async function launch(name,values={},args=[]){
  process.stdin.unref?.();
  const env={};
  for(const k of ['HOME','USERPROFILE','LOCALAPPDATA','APPDATA','SystemRoot','TEMP','TMP','PATH','WINDIR','ProgramData']){
    if(process.env[k])env[k]=process.env[k];
  }
  const child=spawn(process.execPath,[fileURLToPath(new URL(name,base)), ...args],{env:{...env,...values},stdio:'inherit'});
  children.add(child);
  try{
    const [status]=await once(child,'exit');
    if(status)process.exitCode=status;
  }finally{children.delete(child)}
}
async function guide(){
  let muted=false;
  const output=new Writable({write(chunk,encoding,cb){if(!muted)process.stdout.write(chunk);cb()}});
  const rl=createInterface({input:process.stdin,output,terminal:!!process.stdin.isTTY,historySize:0});
  const ask=async(label,secret=false)=>{
    if(secret){process.stdout.write(label);muted=true}
    let answer;
    try {answer=(await rl.question(secret?'':label)).trim()}
    finally{if(secret){muted=false;console.log()}}
    return answer;
  };
  console.log('\n  KITE STUDIO    /    Windows host\n');
  console.log('  1   Local test host    (no network setup or credits needed)');
  console.log('  2   Model bridge       (live API billing, private VM only)');
  console.log('  3   Studio host        (live OpenCode, private client access)\n');
  console.log('  Use options 2 and 3 in separate windows after completing the setup guide.');
  console.log('  This tool never opens ports on your router or installs software.\n');
  try{
    const choice=await ask('Choose 1, 2 or 3  ');
    if(choice==='1'){
      rl.close();
      return launch('studio.mjs',{},['--demo']);
    }
    if(!['2','3'].includes(choice))throw Error('Choose a listed option.');
    if(!process.stdin.isTTY)throw Error('Use a private interactive terminal for live credentials.');
    const settings={};
    if(choice==='2'){
      settings.KITE_PROVIDER=(await ask('Coding API provider (openai, anthropic or openrouter)  ')).toLowerCase();
      if(!['openai','anthropic','openrouter'].includes(settings.KITE_PROVIDER))throw Error('Unrecognized provider.');
      settings.KITE_MODEL=await ask('Exact model ID set in the VM  ');
      settings.KITE_DAILY_CALLS=await ask('Model calls allowed per UTC day [30]  ')||'30';
      settings.KITE_VM_TOKEN=await ask('Dedicated VM token (hidden)  ',true);
      settings.KITE_PROVIDER_KEY=await ask('Provider API key (hidden)  ',true);
      rl.close();
      return launch('provider.mjs',settings);
    }
    settings.KITE_OPENCODE_URL=await ask('OpenCode private HTTPS address in VM  ');
    settings.KITE_PUBLIC_ORIGIN=await ask('Client-facing private HTTPS origin, no trailing slash [local only]  ');
    settings.KITE_MODEL=await ask('Exact model ID configured in the VM and bridge  ');
    settings.KITE_OPENCODE_PASSWORD=await ask('OpenCode service password (hidden)  ',true);
    if((await ask('Enable separately billed OpenAI pictures? [y/N]  ')).toLowerCase()==='y'){
      settings.KITE_ART_DAILY=await ask('Pictures per UTC day [3]  ')||'3';
      settings.KITE_ART_KEY=await ask('Dedicated OpenAI image key (hidden)  ',true);
    }
    rl.close();
    return launch('studio.mjs',settings);
  }finally{rl.close()}
}
guide().catch(e=>{console.error('Could not start. '+e.message);process.exitCode=1});
