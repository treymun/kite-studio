import { createStudio } from '../host/studio.mjs'
import { ExampleAgent } from '../host/example.mjs'
import { seedFolder } from '../host/remix.mjs'
import { mkdtempSync,rmSync,existsSync,writeFileSync,readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
if(!process.argv[2])process.exit(0)
const app=resolve(process.argv[2])
const dir=mkdtempSync(join(tmpdir(),'kite-smoke-'))
const fixtureArt=async()=>({name:'art.png',dataUrl:'data:image/png;base64,'+readFileSync(join(app,'web','dawn.png')).toString('base64')})
const agent=new ExampleAgent()
agent.remix=seedFolder(dir)
const {server,issueCode}=createStudio({dir,agent,art:fixtureArt})
try{
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const url='http://127.0.0.1:'+server.address().port
  const preset=join(app,'web','connection.json')
  if(existsSync(preset))writeFileSync(preset,JSON.stringify({origin:url}))
  // A nested build stage plus Chromium's IndexedDB filename can exceed the
  // Windows path limit. Keep this profile beside the short-lived fixture.
  const child=spawn(join(app,'Smoke.exe'),[app,'ui',resolve('windows/.cache/preview.png'),url,issueCode(),join(dir,'profile')],{windowsHide:true,stdio:'inherit'})
  const [code]=await once(child,'exit')
  process.exitCode=code??1
}finally{
  server.closeAllConnections()
  server.close()
  rmSync(dir,{recursive:true,force:true,maxRetries:12,retryDelay:120})
}
