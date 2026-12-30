import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {revokeProfiles} from '../host/studio.mjs'

test('disconnect all also clears inactive provider pairings without editing projects or unrelated files',t=>{
  const root=mkdtempSync(join(tmpdir(),'kite-profile-test-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const active=join(root,'studio-00000000000000')
  const list=[active,join(root,'studio-1234567890abcd'),join(root,'studio-eeeeeeeeeeeeee'),join(root,'studio-other'),join(root,'Projects')]
  for(const dir of list){
    mkdirSync(dir)
    writeFileSync(join(dir,'devices.json'),'["old"]')
    writeFileSync(join(dir,'projects.json'),'["keep"]')
  }
  revokeProfiles(root,active)
  for(const [i,dir] of list.entries()){
    assert.equal(readFileSync(join(dir,'devices.json'),'utf8'),i===1||i===2?'[]':'["old"]')
    assert.equal(readFileSync(join(dir,'projects.json'),'utf8'),'["keep"]')
  }
})
