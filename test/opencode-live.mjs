import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { randomBytes, randomUUID, createHash } from 'node:crypto'
import { join } from 'node:path'
import { existsSync, mkdirSync, writeFileSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { OpenCode } from '../host/opencode.mjs'
import { createProviderBridge } from '../host/provider.mjs'
import assert from 'node:assert/strict'
// Optional Windows integration test. Deliberately excluded from the default offline suite.
// Run node test/opencode-live.mjs --local-smoke with the pinned binary in windows/.cache.
// No upstream requests are made. The CLI receives only an isolated profile and fake keys.
if (!process.argv.includes('--local-smoke')) {
  console.log('Skipping optional OpenCode integration smoke test.')
  process.exit(0)
}
const base = join(import.meta.dirname, '../windows/.cache/opencode-test')
const textOnly = process.argv.includes('--text-only')
const native=process.argv.includes('--native')
const compile=native&&process.argv.includes('--compile')
const cmd=compile?'clang++.exe -std=c++17 -O2 -static main.cpp -o game.exe -mwindows -luser32':'echo kiteverified'
const source=compile?'#include <windows.h>\nint WINAPI WinMain(HINSTANCE,HINSTANCE,LPSTR,int){return GetSystemMetrics(SM_CXSCREEN)>0?0:1;}':'int main() { return 0; }'
assert.ok(!(native&&textOnly))
let approvals=0
let shellOutput=''
const packaged = join(import.meta.dirname, '../dist/Kite Home/runtime/opencode.exe')
const exe = existsSync(packaged)?packaged:join(base, 'package/bin/opencode.exe')
const sha = createHash('sha256').update(readFileSync(exe)).digest('hex')
assert.equal(sha, 'c5b30f63511b44e04f3d1c4a5474ee03133e2549047032f932d9e7cb4f121522')
mkdirSync(base,{recursive:true})
const home = mkdtempSync(join(base, 'profile-'))
const project = join(home,'work')
const password = randomBytes(24).toString('hex')
const token = randomBytes(22).toString('hex')
const listen = async s => { s.listen(0, '127.0.0.1'); await once(s,'listening'); return s.address().port }
const reservation = createServer()
const port = await listen(reservation)
let calls = 0
const go=process.argv.includes('--go')
const model = go?(native?'kimi-k3':'kimi-k3.2-flash'):'gpt-5.4-mini'
let effort=native?'default':'high'
const id=randomUUID()
const fake = createProviderBridge({
  KITE_PROVIDER:go?'opencode-go':'openai',
  KITE_MODEL:model, KITE_VM_TOKEN:token, KITE_PROVIDER_KEY:'fixture-key-for-tests-only',
  KITE_TEXT_ONLY:textOnly ? '1' : '0'
}, {
  usageDir:join(home,'fake-usage'),
  getSessionId:()=>id,
  getEffort:()=>effort,
  request:async (destination, request) => {
    if(go){
      assert.equal(destination,'https://opencode.ai/inference/go/openai/v1/chat/completions')
      assert.equal(request.headers['x-opencode-session'],id)
      assert.match(request.headers['user-agent'],/^Kite-Studio\//)
    }
    const body=JSON.parse(request.body)
    assert.equal(body.model, model)
    assert.equal(body.reasoning_effort,effort==='default'?undefined:effort)
    if (textOnly) {
      assert.equal(body.stream,false)
      assert.ok(!('tools' in body))
      assert.ok(!('tool_choice' in body))
      calls++
      if(calls===2)assert.ok(body.messages.some(entry=>entry.role==='assistant' && entry.content.includes('<main>1</main>')))
      const content='Test response\n```html\n<main>'+calls+'</main>\n```'
      return Response.json({choices:[{message:{role:'assistant',content},finish_reason:'stop'}]})
    }
    assert.ok(body.stream)
    calls++
    const reply={id:'chatcmpl_test',model,created:Math.round(Date.now()/1000)}
    const toolTurn=calls===1 || (native && calls===2)
    if(native && calls===3)shellOutput=body.messages.at(-1)?.content?.trim()
    if(native && calls===1)assert.deepEqual(body.tools.map(t=>t.function.name).sort(),['edit','glob','grep','read','shell','write'])
    const message=toolTurn?{role:'assistant',tool_calls:[{index:0,id:'call_example_'+calls,type:'function',function:{
      name:calls===2?'shell':'write',arguments:JSON.stringify(calls===2?{command:cmd}:native?{path:'main.cpp',content:source}:{path:'index.html',content:'<main>Static preview</main>'})
    }}]}:{role:'assistant',content:'Test response'}
    let sse=''
    for(const [delta,finish_reason] of [[message,null],[{},toolTurn?'tool_calls':'stop']]) {
      sse+='data: '+JSON.stringify({...reply,object:'chat.completion.chunk',choices:[{index:0,delta,finish_reason}]})+'\n\n'
    }
    return new Response(sse+'data: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}})
  }
})
const aiPort=await listen(fake)
const env={
  SystemRoot:process.env.SystemRoot, WINDIR:process.env.SystemRoot, PATH:join(process.env.SystemRoot,'System32'),
  HOME:home,USERPROFILE:home, HOMEDRIVE:home.slice(0,2), HOMEPATH:home.slice(2),
  APPDATA:join(home,'roaming'),LOCALAPPDATA:join(home,'local'),PROGRAMDATA:join(home,'programdata'),
  TEMP:join(home,'tmp'), TMP:join(home,'tmp'), TMPDIR:join(home,'tmp'),
  XDG_DATA_HOME:join(home,'data'),XDG_CONFIG_HOME:join(home,'config'),XDG_STATE_HOME:join(home,'state'),XDG_CACHE_HOME:join(home,'cache'),
  OPENCODE_TEST_HOME:home,OPENCODE_CONFIG_DIR:join(home,'config','opencode'),
  OPENCODE_DISABLE_AUTOUPDATE:'1',OPENCODE_DISABLE_PROJECT_CONFIG:'1',OPENCODE_DISABLE_CLAUDE_CODE:'1',
  OPENCODE_DISABLE_MODELS_FETCH:'1',OPENCODE_DISABLE_FREE_MODELS:'1', OPENCODE_DISABLE_FILEWATCHER:'1',
  DO_NOT_TRACK:'1', OTEL_SDK_DISABLED:'true', OPENCODE_DISABLE_TELEMETRY:'1', OPENCODE_DISABLE_GZIP:'1',
  HTTP_PROXY:'http://127.0.0.1:1', HTTPS_PROXY:'http://127.0.0.1:1',NO_PROXY:'127.0.0.1,localhost',
  OPENCODE_PASSWORD:password, KITE_VM_TOKEN:token, CI:'true'
}
if(native) {
  if(compile){
    const local=join(import.meta.dirname,'../dist/Kite Home/compiler/bin')
    env.PATH=(existsSync(join(local,'clang++.exe'))?local:join(process.env.LOCALAPPDATA,'Programs','Kite-Studio-Home','compiler','bin'))+';'+env.PATH
  }
  env.PATH+=';'+join(env.SystemRoot,'System32','WindowsPowerShell','v1.0')
  env.ComSpec=join(env.SystemRoot,'System32','cmd.exe')
  env.SHELL=join(env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
}
for(const dir of [project,env.APPDATA,env.LOCALAPPDATA,env.PROGRAMDATA,env.TEMP,env.XDG_DATA_HOME,env.XDG_CONFIG_HOME,env.XDG_STATE_HOME,env.XDG_CACHE_HOME,env.OPENCODE_CONFIG_DIR])mkdirSync(dir,{recursive:true})
writeFileSync(join(env.OPENCODE_CONFIG_DIR,'opencode.jsonc'), JSON.stringify({
  model:'kite/'+model,
  plugins:['-opencode.provider.ollama','-opencode.provider.lmstudio','-opencode.provider.vllm','-opencode.provider.discovery',...(native?['-opencode.tools']:[])],
  permissions:[{action:'*',resource:'*',effect:'deny'}],
  providers:{kite:{name:'Kite',env:['KITE_VM_TOKEN'],package:'@opencode/ai/providers/openai-compatible',
    settings:{baseURL:'http://127.0.0.1:'+aiPort+'/v1',encoding:'none'},
    models:{[model]:{name:'Kite coding',capabilities:{tools:true,input:['text'],output:['text']},limit:{context:24576,output:4096}}}}}
}))
const url='http://127.0.0.1:'+port
reservation.close()
const client=new OpenCode({url,password,root:project,model,timeoutMs:compile?25000:11000,textOnly,native,approve:async req=>{
  approvals++
  return req.command===cmd && req.id===id && approvals===1
}})
const proc = spawn(exe,['serve','--hostname','127.0.0.1','--port',String(port)],{cwd:project,env,windowsHide:true,stdio:['ignore','pipe','pipe']})
const timer=setTimeout(()=>proc.kill(),30000)
proc.stdout.resume()
proc.stderr.resume()
try{
  let status=0
  for(let i=0;i<45&&proc.exitCode===null;i++) {
    const res=await fetch(url+'/api/info').catch(()=>null)
    if(res){status=res.status;break}
    await sleep(220)
  }
  assert.equal(status,401)
  await client.check()
  const one=await client.run({id,prompt:native?'Write a trivial main.cpp, then run '+cmd:'Create a static greeting in index.html in the current workspace.'})
  assert.equal(one.text,'Test response')
  if(native){
    assert.equal(approvals,1)
    if(compile){
      console.log('Compiler reply:',String(shellOutput).slice(0,1500))
      let image;
      for(let attempt=0;attempt<40;attempt++){
        try{image=readFileSync(join(project,id,'game.exe'));break}
        catch(error){if(error.code!=='ENOENT'||attempt===39)throw error;await sleep(150)}
      }
      assert.equal(image.subarray(0,2).toString(),'MZ')
      console.log('Win32 executable compiled, bytes:',image.length)
    }else assert.equal(shellOutput,'kiteverified')
    assert.equal(one.cpp,source)
  }else if(!textOnly)assert.equal(readFileSync(join(project,id,'index.html'),'utf8'), '<main>Static preview</main>')
  if(!native)assert.equal(one.html,textOnly?'<main>1</main>':'<main>Static preview</main>')
  effort='default'
  const two=await client.run({id,prompt:'Say hello again. Never call tools.',sessionId:one.sessionId})
  assert.equal(two.text,'Test response')
  if(native)assert.equal(two.cpp,one.cpp)
  else assert.equal(two.html,textOnly?'<main>2</main>':'<main>Static preview</main>')
  assert.equal(calls,native?4:textOnly?2:3)
  if(textOnly)assert.deepEqual(readdirSync(project),[])
  console.log('PASS OpenCode 2.7 + Kite bridge + 2 simulated '+(go?'Go':'OpenAI')+' model turns + '+
    (compile?'once-approved native C++ build':native?'native main.cpp + once-approved echo':textOnly?'text-only preview (no project files)':'actual file write + preview'))
}finally{
  clearTimeout(timer)
  if(proc.exitCode===null){proc.kill();await once(proc,'exit')}
  fake.closeAllConnections(); fake.close()
  rmSync(home,{recursive:true,force:true,maxRetries:4,retryDelay:300})
}
