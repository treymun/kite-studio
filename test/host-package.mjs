import {spawn} from 'node:child_process'
import {mkdtempSync,rmSync} from 'node:fs'
import {resolve} from 'node:path'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {setTimeout as sleep} from 'node:timers/promises'
if(!process.argv.includes('--check-host'))process.exit(0)
const home=mkdtempSync(resolve('windows/.cache/package-check-'))
const child=spawn('cmd.exe',['/d','/c','Kite Host.cmd'],{cwd:resolve('dist/Kite Host'),windowsHide:true,env:{...process.env,USERPROFILE:home}})
const exit=once(child,'exit')
let buffer=''
child.stderr.on('data',b=>console.error(b.toString().slice(0,240)))
child.stdout.on('data',b=>{buffer+=b})
async function awaitOutput(label){
  for(let n=0;n<40;n++){
    if(buffer.includes(label)) return
    await sleep(100)
  }
  throw Error('Missing launcher output '+label)
}
const pair=async(code)=>{
  const reply=await fetch('http://127.0.0.1:7473/api/pair',{method:'POST',body:JSON.stringify({code}),headers:{'content-type':'application/json',connection:'close'}})
  const data=await reply.json()
  assert.ok(data.test&&data.token)
  return data.token
}
try{
  await import('../dist/Kite Host/host/provider.mjs')
  await awaitOutput('Choose 1, 2 or 3')
  child.stdin.write('1\r\n')
  await awaitOutput('stop to quit')
  const token=await pair(buffer.match(/Pairing code  ([A-F0-9-]{19})/)[1])
  child.stdin.write('revoke\r\n')
  await awaitOutput('All devices disconnected.')
  const response=await fetch('http://127.0.0.1:7473/api/projects',{headers:{authorization:'Bearer '+token,connection:'close'}})
  await response.text()
  assert.equal(response.status,401)
  child.stdin.write('stop\r\n')
  await sleep(850)
  const stopped=await fetch('http://127.0.0.1:7473/').catch(()=>null)
  assert.equal(stopped,null)
  console.log('Packaged host launched, paired, revoked, and closed the local port.')
  if(child.exitCode===null)await sleep(350)
  assert.equal(child.exitCode,0)
}finally{
  child.stdin.end('stop\r\n')
  await exit
  rmSync(home,{recursive:true,force:true})
}
