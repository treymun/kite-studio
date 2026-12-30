import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { OpenCode } from '../host/opencode.mjs'

const command='clang++.exe -std=c++17 -O2 -static main.cpp -o game.exe'
const model='local-test-model'
const password='fixture-only'
async function mock(t,approve,overrides={}) {
  const state={paths:[],decisions:[],pending:true,id:randomUUID(),...overrides}
  const sessionID='ses_fixture'
  const permission={
    id:'per_fixture',action:'shell',sessionID,source:{type:'tool',id:'call_1',messageID:'msg_main'},
    resources:['clang++.exe ...'],...state.request,
  }
  const server=createServer(async(req,res)=>{
    const chunks=[]
    for await(const chunk of req)chunks.push(chunk)
    const raw=Buffer.concat(chunks).toString()
    const body=raw && req.headers['content-type']==='application/json'?JSON.parse(raw):raw
    const {pathname:path,searchParams:query}=new URL(req.url,'http://localhost')
    const send=data=>res.end(JSON.stringify({data}))
    state.paths.push(path)
    if(path==='/api/experimental/fs/write')return send({path:query.get('location[directory]')+'/'+query.get('path')})
    if(path==='/api/session')return send(state.settings={...body,id:sessionID})
    if(path==='/api/session/ses_fixture/prompt')return send(state.turn={...body,sessionID})
    if(path==='/api/session/ses_fixture/permission')return send(state.pending?[permission]:[])
    if(path==='/api/session/ses_fixture/form')return send(state.form?[{id:'form'}]:[])
    if(path==='/api/session/ses_fixture/message'){
      const activity=!state.pending&&state.activity?.shift()
      if(activity)return send([activity,{type:'user',id:state.turn.id}])
      const entries=state.pending?[{type:'assistant',id:'msg_main',content:[{
        type:'tool',id:'call_1',name:'shell',state:{status:'running',input:{command,...state.tool}}
      }]}]:[{type:'idle',outcome:'succeeded'},{type:'assistant',content:[{type:'text',text:state.answer||'Review the host build log.'}]}]
      return send([...entries,{type:'user',id:state.turn.id}])
    }
    if(path==='/api/session/ses_fixture/permission/per_fixture/reply'){
      state.decisions.push(body)
      state.pending=!!state.replay
      res.writeHead(204);return res.end()
    }
    if(path==='/api/session/ses_fixture/interrupt')return send({interrupted:true})
    if(path==='/api/fs/read/main.cpp'&&!state.noFile)return res.end('int main() {}')
    res.writeHead(404);res.end()
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.close();server.closeAllConnections()})
  const client=new OpenCode({model,password,approve,native:true,url:'http://127.0.0.1:'+server.address().port,root:'/projects'})
  state.run=options=>client.run({id:state.id,prompt:'Create a Windows game.',...options})
  return state
}

test('native mode pairs one approval to the actual pending command, returns source and never transfers binaries',async t=>{
  const asks=[]
  const updates=[]
  const state=await mock(t,async request=>{asks.push(request);return true})
  const result=await state.run({onUpdate:update=>updates.push(update.status)})
  assert.deepEqual(asks,[{command,id:state.id}])
  assert.deepEqual(state.decisions,[{decision:'once'}])
  assert.deepEqual(updates,['Working in OpenCode','Waiting for the host to review a command',
    'Running the approved command','Checking for a preview and source code'])
  assert.equal(result.cpp,'int main() {}')
  assert.equal(result.html,undefined)
  assert.ok(state.paths.every(path=>!path.endsWith('.exe')))
  assert.match(state.turn.text,/clang\+\+\.exe -std=c\+\+17 -O2 -static/)
  const {permissions,location}=state.settings
  assert.equal(location.directory,'/projects/'+state.id)
  for(const action of ['read','edit','grep','glob'])assert.ok(permissions.some(p=>p.action===action&&p.effect==='allow'))
  assert.ok(permissions.some(p=>p.action==='external_directory'&&p.effect==='deny'))
  assert.deepEqual(permissions.filter(p=>p.action==='shell'),[{action:'shell',resource:'*',effect:'ask'}])
})

test('only unambiguous running tools produce activity, without echoing private details',async t=>{
  const tool=(name,status='running')=>({
    type:'tool',id:'call_1',name,state:{status,title:'private label',input:{
      command,path:'private-file',content:'private code',pattern:'private search'
    },output:'private output'}
  })
  const cases=[
    [[tool('edit','completed'),tool('read')],'Reading project files'],
    [[tool('edit')],'Editing project files'],
    [[tool('write')],'Writing project files'],
    [[tool('glob'),tool('grep')],'Searching project files'],
    [[tool('read','completed'),tool('write','pending')]],
    [[tool('shell')]],
    [[tool('read'),tool('write')]],
    [[tool('private tool')]],
    [[tool('constructor')]],
  ]
  await Promise.all(cases.map(async([content,expected])=>{
    const state=await mock(t,undefined,{pending:false,activity:[{type:'assistant',id:'msg_main',content}]})
    const updates=[]
    const result=await state.run({onUpdate:update=>updates.push(update.status)})
    assert.deepEqual(updates,['Working in OpenCode',...(expected?[expected]:[]),'Checking for a preview and source code'])
    assert.equal(result.cpp,'int main() {}')
    assert.deepEqual(state.decisions,[])
  }))
})

test('command status stays on the reviewed call and never transfers to another command',async t=>{
  const shell=command=>({type:'assistant',id:'msg_main',content:[
    {type:'tool',id:'call_1',name:'shell',state:{status:'running',input:{command}}}
  ]})
  const state=await mock(t,async()=>true,{activity:[shell(command),shell('unreviewed command')]})
  const updates=[]
  await state.run({onUpdate:update=>updates.push([state.activity.length,update.status])})
  assert.deepEqual(updates,[[2,'Working in OpenCode'],[2,'Waiting for the host to review a command'],
    [2,'Running the approved command'],[0,'Working in OpenCode'],[0,'Checking for a preview and source code']])
  assert.deepEqual(state.decisions,[{decision:'once'}])
})

test('native mode returns fenced C++ when the project file is absent',async t=>{
  const state=await mock(t,async()=>true,{noFile:true,answer:'```cpp\nint main() {return 1;}\n```'})
  assert.equal((await state.run()).cpp,'int main() {return 1;}')
})

test('denial, missing handler, callback failure and truthy nonbooleans never approve shell execution',async t=>{
  for(const approve of [async()=>false,undefined,async()=>{throw Error('unavailable')},async()=>'true']){
    const state=await mock(t,approve)
    await assert.rejects(state.run(),/declined/)
    assert.deepEqual(state.decisions,[{decision:'reject'}])
    assert.ok(state.paths.at(-1).endsWith('/interrupt'))
  }
})

test('permissions from other sessions, other tools, ambiguous commands or forms never reach the callback',async t=>{
  for(const overrides of [
    {request:{sessionID:'ses_other'}},{request:{action:'external_directory'}},{request:{action:'edit'}},
    {request:{id:'../../other'}},{request:{source:{type:'tool',id:'call_2',messageID:'msg_main'}}},
    {tool:{command:'echo good\nsecond command'}},{tool:{command:'echo \u202ehidden'}},
    {tool:{command:'a'.repeat(1501)}},{tool:{background:true}},{tool:{workdir:'../other'}},{form:true},
  ]){
    let asked=false
    const state=await mock(t,async()=>{asked=true;return true},overrides)
    await assert.rejects(state.run(),/permission|decision/)
    assert.equal(asked,false)
    assert.deepEqual(state.decisions,[])
    assert.ok(state.paths.at(-1).endsWith('/interrupt'))
  }
})

test('cancel and replay cannot turn one host choice into a second approval',async t=>{
  let requests=0
  const replay=await mock(t,async()=>{requests++;return true},{replay:true})
  await assert.rejects(replay.run(),/repeated/)
  assert.equal(requests,1)
  assert.deepEqual(replay.decisions,[{decision:'once'}])
  const controller=new AbortController()
  const cancelled=await mock(t,async()=>{controller.abort();return true})
  await assert.rejects(cancelled.run({signal:controller.signal}),{name:'AbortError'})
  assert.deepEqual(cancelled.decisions,[])
})

test('canceling a pending tool review aborts its host prompt and ignores a late decision',async t=>{
  const controller=new AbortController()
  let canceled=0
  const state=await mock(t,(_,signal)=>new Promise(resolve=>{
    signal.addEventListener('abort',()=>{canceled++;resolve(true)},{once:true})
    controller.abort()
  }))
  await assert.rejects(state.run({signal:controller.signal}),{name:'AbortError'})
  assert.equal(canceled,1)
  assert.deepEqual(state.decisions,[])
  assert.ok(state.paths.includes('/api/session/ses_fixture/interrupt'))
})

test('native mode must be explicit and cannot be enabled together with text-only',()=>{
  const options={model,password,url:'http://127.0.0.1'}
  assert.throws(()=>new OpenCode({...options,native:'yes'}))
  assert.throws(()=>new OpenCode({...options,native:true,textOnly:true}))
  assert.throws(()=>new OpenCode({...options,native:true,approve:true}))
})
