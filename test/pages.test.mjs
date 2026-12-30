import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Script } from 'node:vm'
import { buildPages } from '../pages/build.mjs'

const read = name => readFileSync(new URL('../'+name,import.meta.url),'utf8')
function site(t){
  const dir=mkdtempSync(join(tmpdir(),'kite-pages-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const output=join(dir,'site')
  buildPages(output)
  return output
}

test('only the public app and browser-specific resources can enter a fresh build',t=>{
  const output=site(t)
  assert.throws(()=>buildPages(output),{code:'EEXIST'})
  const files=readdirSync(output)
  assert.ok(files.includes('.nojekyll'))
  for(const name of files){
    assert.ok(statSync(join(output,name)).isFile())
    assert.doesNotMatch(name,/connection|device|\.json$|\.exe$|\.mjs$|\.env|\.key$/i)
    if(!['browser.js','browser.css','.nojekyll'].includes(name))
      assert.ok(read('host/studio.mjs').includes("'"+name+"'"),'Unexpected asset '+name)
  }
  const html=readFileSync(join(output,'index.html'),'utf8')
  assert.match(html,/data-pages/)
  assert.match(html,/name="referrer" content="no-referrer"/)
  assert.ok(html.indexOf('browser.js')>0&&html.indexOf('browser.js')<html.indexOf('studio.js'))
  assert.doesNotMatch(html,/connection\.json|127\.0\.0\.1/)
  for(const [,resource] of html.matchAll(/(?:href|src)="([^"]+)"/g))assert.ok(files.includes(resource),resource)
  for(const name of files.filter(n=>n.endsWith('.js')))new Script(readFileSync(join(output,name),'utf8'),{filename:name})
  const manifest=JSON.parse(readFileSync(join(output,'app.webmanifest'),'utf8'))
  assert.equal(manifest.start_url,'./index.html')
  for(const engine of ['three','phaser','rot','svg','babylon','matter']){
    for(const ext of ['.min.js','-license.txt'])assert.ok(files.includes(engine+ext))
  }
})

test('the README opens nine distinct game links with matching playable files and covers',t=>{
  const files=readdirSync(site(t))
  const games=new Set(Array.from(read('README.md').matchAll(/treymun\.github\.io\/kite-studio\/#game=(\w+)/g),m=>m[1]))
  assert.equal(games.size,9)
  for(const id of games){
    assert.ok(files.includes((id==='sample'?'starcatcher':id)+'.html'),id)
    assert.ok(files.includes(id+'.jpg'),id)
  }
})

test('the browser app rejects insecure destinations, paths, credentials and GitHub itself',()=>{
  const context={window:{},URL}
  const app=read('web/app.js')
  new Script(app.slice(app.indexOf('function originOf('),app.indexOf('async function api('))+read('pages/browser.js')).runInNewContext(context)
  const {address,canPair}=context.window.KitePages
  assert.equal(address(' https://host.example/ '),'https://host.example')
  for(const url of ['bad','http://host.example','http://127.0.0.1:5231','https://a@host.example','https://host.example/a','https://host.example?code=x','https://host.example/#token','https://treymun.github.io','https://other.github.io.']){
    assert.throws(()=>address(url),/private HTTPS address/)
  }
  context.location={origin:'https://treymun.github.io'}
  context.self=context.top={}
  assert.equal(canPair(),true)
})
