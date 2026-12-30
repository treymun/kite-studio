import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { OpenCode } from '../host/opencode.mjs'
import { createProviderBridge } from '../host/provider.mjs'

async function local(t,server) {
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.close();server.closeAllConnections()})
  return 'http://127.0.0.1:'+server.address().port
}

// Simulate just the session transport. Never compile, write or execute a program.
async function session(t,reply) {
  let active,turn,result
  const url=await local(t,createServer(async(req,res)=>{
    const input=[]
    for await(const chunk of req)input.push(chunk)
    const body=input.length?JSON.parse(Buffer.concat(input).toString()):undefined
    const path=req.url.split('?')[0]
    const send=data=>res.end(JSON.stringify({data}))
    if(path==='/api/session')return send(active={...body,id:'ses_fixture'})
    if(path.endsWith('/prompt')){
      result=await reply(body.text)
      return send(turn={id:body.id,sessionID:active.id})
    }
    if(path.endsWith('/message'))return send([
      {type:'idle',outcome:'succeeded'},
      {type:'assistant',finish:'stop',content:[{type:'text',text:result}]},
      {type:'user',id:turn.id}
    ])
    if(path.endsWith('/form')||path.endsWith('/permission'))return send([])
    res.writeHead(404);res.end()
  }))
  const client=new OpenCode({url,root:'/empty',model:'fixture',password:'test-only',textOnly:true})
  return prompt=>client.run({id:randomUUID(),prompt})
}
const fence=(tag,code)=>'```'+tag+'\n'+code+'\n```'

test('C++ code is isolated from prose, preserves inline backticks, and remains source only',async t=>{
  const cpp='// Marker ``` is data\r\nint main() { return 0; }'
  const run=await session(t,async()=>'Requires a C++17 compiler.\r\n  ```C++\r\n'+cpp+'\r\n  ```\r\n')
  const result=await run('Create a C++ program.')
  assert.equal(result.cpp,cpp)
  assert.equal(result.text,'Requires a C++17 compiler.')
  assert.equal(result.html,undefined)
})

test('a cpp source block and Three.js preview remain separate artifacts',async t=>{
  const cpp='int main() {}'
  const html='<!doctype html><!--kite:three--><script>const scene=new THREE.Scene()</script>'
  const run=await session(t,async()=>fence('cpp',cpp)+'\n'+fence('html',html))
  const result=await run('Make both versions.')
  assert.equal(result.cpp,cpp)
  assert.equal(result.html,html)
  assert.match(result.text,/not been compiled or run/)
})

test('the source size cap allows 900,000 characters and rejects oversized or ambiguous exports',async t=>{
  const source='//'+ 'a'.repeat(899998)
  let output=fence('cpp',source)
  const run=await session(t,async()=>output)
  assert.equal((await run('Prepare source.')).cpp.length,900000)
  output=fence('c++',source+'x')
  await assert.rejects(run('Prepare source.'),/900,000/)
  output=fence('cpp','int a;')+'\n'+fence('cpp','int b;')
  await assert.rejects(run('Prepare source.'),/one complete/)
  output='```cpp\nint main() {'
  assert.equal((await run('Prepare source.')).cpp,undefined)
})

test('the coding bridge forwards the entire request and gives the offline source contract',async t=>{
  const env={KITE_VM_TOKEN:'fixture-token-'.repeat(3),KITE_PROVIDER_KEY:'test-only-no-network',KITE_TEXT_ONLY:'1',KITE_MODEL:'fixture'}
  const usageDir=mkdtempSync(join(tmpdir(),'kite-cpp-'))
  t.after(()=>rmSync(usageDir,{recursive:true,force:true}))
  let sent
  const host=await local(t,createProviderBridge(env,{usageDir,request:async(_url,init)=>{
    sent=JSON.parse(init.body)
    return Response.json({choices:[{message:{role:'assistant',content:fence('cpp','int main(){}')},finish_reason:'stop'}]})
  }}))
  const run=await session(t,async content=>{
    const response=await fetch(host+'/v1/chat/completions',{
      method:'POST',headers:{authorization:'Bearer '+env.KITE_VM_TOKEN,'content-type':'application/json'},
      body:JSON.stringify({model:'fixture',messages:[{role:'user',content}]})
    })
    return (await response.json()).choices[0].message.content
  })
  const prompt='Make a C++ game.\n'+'é'.repeat(4910)+'\nPreserve this exact final line: 🌻'
  assert.equal((await run(prompt)).cpp,'int main(){}')
  assert.ok(sent.messages.at(-1).content.endsWith('\n'+prompt))
  for(const item of sent.messages) {
    assert.match(item.content,/\.cpp/)
    assert.match(item.content,/compiler/i)
    assert.match(item.content,/<!--kite:three-->/)
    assert.match(item.content,/window\.THREE/)
    assert.doesNotMatch(item.content,/young user/i)
  }
  assert.equal(sent.tools,undefined)
})
