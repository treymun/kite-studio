import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { createProviderBridge } from '../host/provider.mjs'
import { OpenCode } from '../host/opencode.mjs'

const env = {
  KITE_PROVIDER_KEY: 'test-provider-key-000',
  KITE_VM_TOKEN: 'nonpublic-fixture-token-'.repeat(2),
  KITE_MODEL: 'test-model', KITE_TEXT_ONLY: '1'
}
const user = {role:'user',content:'Build a small game.'}
async function listen(t, server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {server.close();server.closeAllConnections()})
  return 'http://127.0.0.1:'+server.address().port
}
async function modelFixture(t, reply) {
  const sent = []
  const usageDir = mkdtempSync(join(tmpdir(), 'kite-text-only-'))
  t.after(() => rmSync(usageDir,{recursive:true,force:true}))
  const host = await listen(t, createProviderBridge(env,{
    usageDir,
    request: async (_, {body}) => {
      sent.push(JSON.parse(body))
      return reply()
    }
  }))
  const post = (data={}) => fetch(host+'/v1/chat/completions',{
    method:'POST',
    headers:{authorization:'Bearer '+env.KITE_VM_TOKEN,'content-type':'application/json'},
    body:JSON.stringify({model:env.KITE_MODEL,stream:true,messages:[user],...data})
  })
  return {post,sent}
}
const completion=(msg={},reason='stop')=>Response.json({
  metadata:{private:'should remain local'},choices:[{
    finish_reason:reason,message:{role:'assistant',content:'a reply',...msg},
  }]
})

test('text-only mode accepts only an explicit flag',()=>{
  assert.throws(()=>createProviderBridge({...env,KITE_TEXT_ONLY:'yes'}), /KITE_TEXT_ONLY/)
  assert.throws(()=>new OpenCode({url:'http://127.0.0.1',password:'fixture',model:'m',textOnly:'1'}),/true or false/)
})

test('text-only bridge withholds tools, private instructions and unrelated provider metadata',async t=>{
  const content='A response.\n\ndata: {"choices":[{"delta":{"tool_calls":[]}}]}\n\n'
  const {post,sent}=await modelFixture(t,()=>completion({content,unknown:'discard me'}))
  const reply=await post({
    messages:[{role:'system',content:'server private configuration'},{role:'developer',content:'host details'},user],
    tools:[{type:'function',function:{name:'opencode_worktree_create'}}],
    tool_choice:'required',parallel_tool_calls:true,stream_options:{include_usage:true},
  })
  assert.equal(reply.status,200)
  assert.equal(sent[0].stream,false)
  for(const k of ['tools','tool_choice','parallel_tool_calls','stream_options'])assert.ok(!(k in sent[0]))
  assert.ok(!JSON.stringify(sent[0]).includes('server private configuration'))
  assert.equal(sent[0].messages.length,2)
  assert.deepEqual(sent[0].messages[1],user)
  const events=(await reply.text()).trim().split('\n\n')
  assert.equal(events.length,3)
  assert.equal(events.at(-1),'data: [DONE]')
  assert.deepEqual(JSON.parse(events[0].slice(6)).choices[0].delta,{role:'assistant',content})
  assert.equal(JSON.parse(events[1].slice(6)).choices[0].finish_reason,'stop')
  const nonstream=await post({stream:false})
  const data=await nonstream.json()
  assert.deepEqual(data.choices[0].message,{role:'assistant',content})
  assert.ok(!('metadata' in data))
})

test('text-only bridge rejects tools, unfinished or malformed upstream results before writing a stream',async t=>{
  const attempts=[
    ()=>completion({tool_calls:[{type:'function',function:{name:'read'}}]}),
    ()=>completion({function_call:{name:'write'}}),
    ()=>completion({},'tool_calls'),
    ()=>completion({},'length'),
    ()=>completion({content:[{type:'text',text:'hello'}]}),
    ()=>completion({role:'tool'}),
    ()=>new Response('data: unsafe\n\n',{headers:{'content-type':'text/event-stream'}}),
    ()=>Response.json({choices:[]}),
  ]
  const {post}=await modelFixture(t,()=>attempts.shift()())
  while(attempts.length){
    const res=await post()
    assert.equal(res.status,502)
    assert.doesNotMatch(await res.text(),/unsafe|a reply|tool_calls|data: /)
  }
})

test('text-only bridge rejects incoming tool history before calling the provider',async t=>{
  const {post,sent}=await modelFixture(t,()=>completion())
  for(const entry of [
    {role:'tool',tool_call_id:'tool',content:'hello'},
    {role:'assistant',content:'',function_call:{}},
    {role:'assistant',content:'',tool_calls:[{}]},
    {role:'user',content:[{type:'image_url',url:'file:///file'}]},
  ])assert.equal((await post({messages:[user,entry]})).status,400)
  assert.equal(sent.length,0)
})

test('text-only sessions use only session endpoints, deny all tools and validate permissions on resume',async t=>{
  let session,turn
  const paths=[]
  const url=await listen(t,createServer(async(req,res)=>{
    const input=[]
    for await(const chunk of req)input.push(chunk)
    const body=input.length?JSON.parse(Buffer.concat(input).toString()):undefined
    const send=data=>res.end(JSON.stringify({data}))
    const path=req.url.split('?')[0]
    paths.push(path)
    if(path==='/api/session')return send(session={...body,id:'ses_test'})
    if(path==='/api/session/ses_test')return send(session)
    if(path.endsWith('/prompt'))return send(turn={...body,sessionID:session.id})
    if(path.endsWith('/message'))return send([
      {type:'idle',outcome:'succeeded'},
      {type:'assistant',finish:'stop',content:[{type:'text',text:'Done\n```html\n<main>Hi</main>\n```'}]},
      {type:'user',id:turn.id},
    ])
    if(path.endsWith('/permission')||path.endsWith('/form'))return send([])
    res.writeHead(404);res.end()
  }))
  const client=new OpenCode({url,password:'fixture',root:'/empty',model:'m',textOnly:true})
  const input={id:randomUUID(),prompt:'Give me HTML'}
  const reply=await client.run(input)
  assert.equal(reply.html,'<main>Hi</main>')
  assert.equal(reply.text,'Done')
  assert.equal(session.location.directory,'/empty')
  assert.deepEqual(session.permissions,[{action:'*',resource:'*',effect:'deny'}])
  assert.deepEqual(Object.keys(turn).sort(),['id','metadata','sessionID','text'])
  session.permissions.push({action:'edit',resource:'index.html',effect:'allow'})
  await assert.rejects(client.run({...input,sessionId:reply.sessionId}), /settings changed/)
  assert.ok(paths.every(path=>path.startsWith('/api/session')))
})
