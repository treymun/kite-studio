// Optional endurance run. Uses disposable data, synthetic devices, localhost and no paid services.
import { mkdtempSync,rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { createStudio } from '../host/studio.mjs'
import { ExampleAgent } from '../host/example.mjs'
import assert from 'node:assert/strict'

const seconds=Number(process.argv[2]||15)
const cadence=Number(process.argv[3]||2)
if(!Number.isFinite(seconds)||seconds<1||seconds>86400||!Number.isFinite(cadence)||cadence<1||cadence>60)throw Error('Usage: node test/soak.mjs [seconds] [intervalSeconds]')
const dir=mkdtempSync(join(tmpdir(),'kite-endurance-'))
let gateway,base,tokens=[],projects=[],expected=new Map()
let cycle=0,edits=0,stops=0,reopens=0,revocations=0,requests=0,maxHeap=0,expiryChecks=0
let versionsRead=0,conflicts=0
const history=new Map(),priorJobs=new Map()
const started=Date.now(),deadline=started+seconds*1000
let expiryCode,expiryAt
// Hold only the fixture while the other devices observe the in-progress build.
// Never assume that several loopback requests finish within a single animation.
let release
class ControlledAgent extends ExampleAgent{
  async run(request){
    const {signal}=request
    await new Promise(resolve=>{
      release=resolve
      if(signal.aborted)resolve()
      else signal.addEventListener('abort',resolve,{once:true})
    })
    signal.removeEventListener('abort',release)
    release=null
    signal.throwIfAborted()
    return super.run(request)
  }
}
const report=(phase)=>{
  const heap=Math.round(process.memoryUsage().heapUsed/1048576)
  maxHeap=Math.max(heap,maxHeap)
  console.log(JSON.stringify({time:new Date().toISOString(),phase,cycle,edits,stops,reopens,requests,revocations,expiryChecks,conflicts,versionsRead,heapMB:heap,peakSampleMB:maxHeap}))
}
async function api(path,body,token,expectedStatus=200){
  requests++
  const response=await fetch(base+'/api/'+path,{method:body?'POST':'GET',headers:{
    'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})
  },...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(45000),redirect:'error'})
  const data=await response.json()
  assert.equal(response.status,expectedStatus,path)
  return data
}
async function close(){
  if(gateway?.server.listening){
    const ending=once(gateway.server,'close')
    gateway.server.close();gateway.server.closeAllConnections();await ending
  }
}
async function boot(){
  await close()
  gateway=createStudio({dir,agent:new ControlledAgent(),apiOnly:true,persist:true})
  gateway.server.listen(0,'127.0.0.1')
  await once(gateway.server,'listening')
  base='http://127.0.0.1:'+gateway.server.address().port
}
async function devices(){
  tokens=[]
  for(let j=0;j<3;j++){
    const data=await api('pair',{code:gateway.issueCode()})
    assert.ok(data.test&&data.token)
    tokens.push(data.token)
  }
  expiryCode=gateway.issueCode();expiryAt=Date.now()+601000
}
async function checkSnapshot(){
  for(const p of projects){
    const full=await api('projects/'+p.id,null,tokens[0])
    assert.equal(full.title,p.title);assert.equal(full.busy,false)
    assert.equal(full.html===expected.get(p.id),true,'Previous project state must persist')
    assert.ok(full.messages.length<=50)
    await checkHistory(full)
  }
}
async function checkHistory(full){
  const path='projects/'+full.id+'/versions'
  const {versions}=await api(path,null,tokens[1])
  const previous=history.get(full.id)||[]
  assert.equal(versions.length,previous.length)
  assert.equal(versions.length,full.versionCount)
  for(const [i,v] of versions.entries()){
    const saved=await api(path+'/'+v.id,null,tokens[2])
    assert.ok(saved.html===previous[i],'Saved versions must remain in order across restarts')
    versionsRead++
  }
}
try{
  await boot();await devices()
  for(let i=0;i<8;i++){
    const p=await api('projects',{title:'Studio '+i+' — 風 ✨'},tokens[i%3],201)
    projects.push(p);expected.set(p.id,'')
  }
  report('ready')
  do{
    const next=Date.now()+cadence*1000
    const id=projects[cycle%projects.length].id
    const other=projects[(cycle+1)%projects.length].id
    const [prompt,flag]=[['add a scarf','scarf=true'],['sunset sky','sunset=true'],['aurora','aurora=true'],['more stars','extraStars=true'],['remove scarf','scarf=false'],['twilight sky','sunset=false'],['fewer stars','extraStars=false']][cycle%7]
    const user=tokens[cycle%3]
    const path='projects/'+id
    const before=await api(path+'/status',null,user)
    const sent=await api(path+'/send',{prompt,expectedRevision:before.revision,compact:true},user,202)
    assert.equal(sent.busy,true)
    assert.equal(sent.compact,true)
    assert.equal(sent.revision,before.revision+1)
    assert.ok(!('html' in sent))
    assert.equal(sent.message.text,prompt)
    if(priorJobs.has(id)){
      await api(path+'/stop',{buildId:priorJobs.get(id)},tokens[2],409)
      conflicts++
    }
    priorJobs.set(id,sent.buildId)
    await Promise.all([
      api('projects/'+other+'/send',{prompt:'An overlapping draft'},tokens[1],409),
      api('projects',null,tokens[0]).then(data=>assert.equal(data.projects.length,projects.length)),
      api(path+'/status',null,tokens[2]).then(status=>assert.equal(status.busy,true))
    ])
    const stop=cycle%5===3
    if(stop){await api(path+'/stop',{buildId:sent.buildId},user);stops++}
    else release()
    let full
    for(let n=0;n<30;n++){
      await delay(155)
      if(!(await api(path+'/status',null,user)).busy){full=await api(path,null,user);break}
    }
    assert.ok(full&&!full.busy)
    assert.equal(full.revision,sent.revision+1)
    await api(path+'/send',{prompt:'Stale revision',expectedRevision:before.revision},tokens[1],409)
    conflicts++
    if(stop){
      assert.ok(full.html===expected.get(id))
      assert.match(full.messages.at(-1).text,/stopped/i)
    }else{
      assert.ok(full.html.includes(flag),flag)
      // A late Stop must be a no-op once a result has been committed.
      await api(path+'/stop',{},user)
      const settled=await api(path,null,user)
      assert.ok(settled.html===full.html)
      assert.equal(settled.messages.at(-1).role,'assistant')
      const last=expected.get(id)
      if(last&&full.html!==last){
        const saved=(history.get(id)||[]).filter(html=>html!==full.html&&html!==last)
        history.set(id,[last,...saved].slice(0,6))
      }
      expected.set(id,full.html);edits++
    }
    cycle++
    if(expiryAt&&Date.now()>=expiryAt){
      await api('pair',{code:expiryCode},null,403);expiryAt=0;expiryChecks++
    }
    if(cycle%41===0){
      await boot();reopens++;await checkSnapshot()
      gateway.revoke();revocations++
      for(const token of tokens)await api('projects',null,token,401)
      await devices()
    }
    if(cycle%10===0)report('progress')
    if(next>=deadline)break
    await delay(Math.max(0,next-Date.now()))
  }while(Date.now()<deadline)
  await checkSnapshot();report('passed')
}finally{
  await close()
  rmSync(dir,{recursive:true,force:true})
}
