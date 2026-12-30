import {spawn} from 'node:child_process'
import {join} from 'node:path'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {setTimeout as sleep} from 'node:timers/promises'
import assert from 'node:assert/strict'

// node test/home-smoke.mjs --test-pairing [--native]
// Only the packaged program is shared. Never read the installed connection,
// register a relay or issue a revoke against the user's configured workspace.
if(!process.argv.includes('--test-pairing'))process.exit(0)
const home=join(import.meta.dirname,'../dist/Kite Home')
const node=join(home,'runtime','node.exe')
const appOrigin='https://studio.kite.example'
const script=join(home,'host','home.mjs')
assert.ok(existsSync(node)&&existsSync(script),'Build the Windows host first with windows/build-home.ps1.')
const temp=mkdtempSync(join(tmpdir(),'kite-home-check-'))
const env={HOME:temp,USERPROFILE:temp,KITE_HOST_SCOPE:'local-only'}
const local=join(temp,'local','Kite Studio','LocalHost')
const configured=join(temp,'local','Kite Studio','Host')
const devices=root=>join(root,'studio-0123456789abcd','devices.json')

async function test(native){
  const child=spawn(node,[script],{cwd:home,windowsHide:true,stdio:'pipe',env})
  let errBytes=0,pending='',code='',failed='',ready=false,amount,origin
  const exit=new Promise(resolve=>child.once('close',resolve))
  child.once('error',()=>{failed='Could not launch the packaged host.'})
  child.stdin.on('error',()=>{failed='The test host closed its input.'})
  child.stderr.on('data',b=>errBytes+=b.length)
  child.stdout.setEncoding('utf8')
  child.stdout.on('data',b=>{
    pending+=b
    const split=pending.split('\n')
    pending=split.pop()
    for(const line of split){
      let msg
      try{msg=JSON.parse(line)}catch{failed='Invalid response from the packaged host.';return}
      if(msg.code)code=msg.code
      if(msg.error)failed=msg.error
      if('ready' in msg)ready=msg.ready
      if(msg.ready)origin=msg.status?.match(/Local only at (http:\/\/127\.0\.0\.1:\d{1,5})$/)?.[1]
      if('paired' in msg)amount=msg.paired
    }
  })
  const send=value=>child.stdin.write(value+'\n')
  try{
    send(JSON.stringify({key:native?'inert-placeholder-for-startup-check':'',artKey:'',model:'gpt-5.4-mini',provider:'openai',daily:30,remote:false,effort:'medium',allowEffort:true}))
    for(let i=0;i<400&&!failed&&child.exitCode===null&&!(ready&&code);i++)await sleep(100)
    assert.ok(!failed&&ready&&code,failed||'No ready response, stderr bytes '+errBytes)
    assert.ok(origin,'Expected a loopback address from the test host.')
    if(!native)assert.ok(existsSync(join(local,'demo')),'Test host did not select the disposable local workspace.')
    async function call(path,expected,params={}){
      const r=await fetch(origin+path,{...params,headers:{origin:appOrigin,...params.headers},redirect:'error',signal:AbortSignal.timeout(15000)})
      const body=await r.text()
      assert.equal(r.status,expected,'Unexpected status '+r.status+' for '+path)
      assert.equal(r.headers.get('Access-Control-Allow-Origin'),appOrigin)
      return body?JSON.parse(body):{}
    }
    await call('/api/projects',401)
    await call('/api/info',401)
    await call('/api/pair',204,{method:'OPTIONS',headers:{'access-control-request-method':'POST','access-control-request-headers':'content-type'}})
    const pairOpts={method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({code})}
    const auth=await call('/api/pair',200,pairOpts)
    assert.ok(auth.token&&Boolean(auth.test)===!native)
    await call('/api/pair',403,pairOpts)
    const device={headers:{authorization:'Bearer '+auth.token}}
    const list=await call('/api/projects',200,device)
    assert.equal(list.projects.length,0)
    if(native){
      assert.ok(existsSync(join(local,'Projects')))
      assert.deepEqual(list.reasoning,{model:'gpt-5.4-mini',level:'medium',mode:'effort',choices:['default','none','low','medium','high','xhigh']})
      console.log('PASS packaged OpenCode started and paired with a device that received the selected level and allowed choices, no billing or prompts')
      return
    }
    assert.equal(list.reasoning,undefined)
    const project=await call('/api/projects',201,{
      method:'POST',headers:{...device.headers,'content-type':'application/json'},
      body:JSON.stringify({title:'Pairing fixture'})
    })
    const saved=JSON.parse(readFileSync(join(local,'demo','projects.json'),'utf8'))
    assert.equal(saved.length,1)
    assert.equal(saved[0].id,project.id)
    await call('/api/info',404,device)
    for(let i=0;i<20&&amount!==1;i++)await sleep(100)
    assert.equal(amount,1)
    send('revoke')
    for(let i=0;i<20&&amount!==0;i++)await sleep(100)
    assert.equal(amount,0)
    await call('/api/projects',401,device)
    assert.equal(readFileSync(devices(local),'utf8'),'[]')
    assert.equal(readFileSync(devices(configured),'utf8'),'["fixture"]')
    console.log('PASS isolated loopback pairing, CORS, one-use code, project storage and scoped revocation')
  }finally{
    if(child.exitCode===null){send('stop');await Promise.race([exit,sleep(4500,undefined,{ref:false})])}
    if(child.exitCode===null){child.kill();await exit}
  }
}
try{
  for(const key of ['SystemRoot','WINDIR','ProgramFiles','ComSpec','SystemDrive']){
    if(process.env[key])env[key]=process.env[key]
  }
  for(const [key,name] of Object.entries({LOCALAPPDATA:'local',APPDATA:'roaming',PROGRAMDATA:'programdata',TEMP:'tmp',TMP:'tmp',TMPDIR:'tmp'})){
    env[key]=join(temp,name)
    mkdirSync(env[key],{recursive:true})
  }
  for(const root of [local,configured]){
    mkdirSync(join(root,'studio-0123456789abcd'),{recursive:true})
    writeFileSync(devices(root),'["fixture"]')
  }
  await test(false)
  if(process.argv.includes('--native'))await test(true)
}finally{
  rmSync(temp,{recursive:true,force:true,maxRetries:12,retryDelay:120})
}
