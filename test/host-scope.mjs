// node --test test/host-scope.mjs
// This standalone packaging check needs neither a relay package nor a live host.
import test from 'node:test'
import assert from 'node:assert/strict'
import {copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {revokeProfiles} from '../host/studio.mjs'

test('a public host cannot open a relay or revoke configured-device grants', t => {
  const dir=mkdtempSync(join(tmpdir(),'kite-scope-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const sdk=join(dir,'host','node_modules','@opentunnel','client')
  mkdirSync(sdk,{recursive:true})
  copyFileSync(new URL('../host/relay.mjs',import.meta.url),join(dir,'host','relay.mjs'))
  writeFileSync(join(sdk,'package.json'),JSON.stringify({type:'module',exports:'./index.js'}))
  writeFileSync(join(sdk,'index.js'),"export const create=()=>{throw Error('unexpected relay')},OpenTunnelStorage={},publicUrl=null")
  const probe=(scope,local)=>{
    const env={LOCALAPPDATA:dir,KITE_HOST_SCOPE:scope}
    if(process.platform==='win32')env.SystemRoot=process.env.SystemRoot
    const result=spawnSync(process.execPath,['--input-type=module','-e',
      "import {dataRoot,relay} from './host/relay.mjs';"+
      "import assert from 'node:assert/strict';"+
      (local?"await assert.rejects(relay(), /local access only/);":"")+
      "process.stdout.write(dataRoot)"
    ],{cwd:dir,env,windowsHide:true,timeout:10000,encoding:'utf8'})
    assert.equal(result.status,0,result.stderr)
    return result.stdout
  }
  const home=probe('configured',false)
  const local=probe('local-only',true)
  assert.equal(home,join(dir,'Kite Studio','Host'))
  assert.equal(local,join(dir,'Kite Studio','LocalHost'))
  writeFileSync(join(dir,'local-only.txt'),'local build')
  assert.equal(probe('configured',true),local)

  const store=root=>join(root,'studio-0123456789abcd')
  for(const root of [home,local]){
    mkdirSync(store(root),{recursive:true})
    writeFileSync(join(store(root),'devices.json'),'["test"]')
    writeFileSync(join(store(root),'projects.json'),'["preserve"]')
  }
  revokeProfiles(local,join(local,'demo'))
  assert.equal(readFileSync(join(store(local),'devices.json'),'utf8'),'[]')
  assert.equal(readFileSync(join(store(home),'devices.json'),'utf8'),'["test"]')
  for(const root of [home,local])
    assert.equal(readFileSync(join(store(root),'projects.json'),'utf8'),'["preserve"]')
})
