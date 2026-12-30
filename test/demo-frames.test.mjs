import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Script} from 'node:vm'

// Exercise boot, navigation, preview generation and the record listener together.
// Substitute the browser frame boundary so each message has a distinct sender.
const web=file=>readFileSync(new URL('../web/'+file,import.meta.url),'utf8')
const studio=web('studio.js'),workbench=web('workbench.js')
const script=new Script([
  web('app.js'),
  studio.slice(0,studio.indexOf('const toolButton=')),
  workbench.slice(workbench.indexOf('function previewFrame('),workbench.indexOf('function remix(')),
  ';({start,show,preview,previewFrame,changeDemo,vault,ink,sample,orbit,demos,coverOf,frame:item=>demoFrames.get(item),get current(){return project}})'
].join('\n'))

async function boot(){
  const nodes={},listeners=[],storage=new Map()
  const noop=()=>{}
  const element=tag=>({
    style:{},dataset:{},value:'',children:[],classList:{toggle:noop,contains:()=>false},
    setAttribute:noop,hasAttribute(key){return key==='data-demo'&&!!this.dataset.demo},
    addEventListener(key,fn){this[key]=fn},
    append(child){this.children.push(child);child.parent=this},
    remove(){this.parent.children=this.parent.children.filter(el=>el!==this)},
    contains(child){return this.children.includes(child)},
    querySelector(){return this.children.find(item=>!item.dataset.demo)},
    contentWindow:tag==='iframe'?{messages:[],postMessage(data){this.messages.push(structuredClone(data))}}:undefined
  })
  const context={
    window:{addEventListener(key,fn){if(key==='message')listeners.push(fn)}},
    document:{documentElement:element(),body:element(),createElement:element,querySelectorAll:()=>[],
      getElementById:id=>nodes[id]??=element()},
    location:{hostname:'localhost',protocol:'http:'},
    localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)},
    fetch:async file=>({ok:true,text:async()=>file==='three.min.js'?'/* Three */':web(file)}),
    ResizeObserver:class{observe(){}disconnect(){}},
    setTimeout:noop,clearTimeout:noop,endInspection:noop,updateTools:noop,
    demoSound:false,installDemoSound:noop
  }
  const app=script.runInNewContext(context)
  Object.assign(context,{paint:noop,mobile:noop})
  await app.start()
  const receive=(frame,data)=>listeners.forEach(fn=>fn({source:frame.contentWindow,data}))
  return {...app,storage,receive,screen:nodes.screen}
}

const locked='allow-scripts allow-pointer-lock'
const vaultRecord=score=>({type:'kite-vault-record',score})

test('Only the bundled Cinder Vault preview gets pointer lock, even with identical copies',async()=>{
  const {current,demos,coverOf,frame,vault,show,screen,preview,previewFrame}=await boot()
  assert.equal(current,vault)
  assert.deepEqual(Array.from(demos,coverOf),['vault','ridge','signal',0,'ember','wreck',2,'farm',1])
  for(const item of demos){
    show(item)
    assert.equal(frame(item).sandbox,item===vault?locked:'allow-scripts')
    assert.equal(frame(item).referrerPolicy,'no-referrer')
  }
  show(vault)
  const original=frame(vault)
  assert.equal(previewFrame(vault.html).sandbox,'allow-scripts')
  for(const copy of [{...vault},{...vault,id:'draft'},{...vault,id:'edit',html:vault.html+'<!-- edit -->'}]){
    show(copy)
    assert.equal(original.hidden,true)
    const live=screen.children.find(item=>!item.hidden)
    assert.equal(live.sandbox,'allow-scripts')
    assert.equal(live.dataset.demo,undefined)
    assert.equal(live.load,undefined)
  }
  show(vault)
  assert.equal(frame(vault),original)
  vault.html+='<!-- edit -->'
  preview(true)
  assert.equal(frame(vault).sandbox,'allow-scripts')
})

test('Cinder Vault receives only game records and flags and rejects stale senders',async()=>{
  const {vault,ink,frame,show,preview,changeDemo,receive,storage}=await boot()
  const old=frame(vault)
  changeDemo('Turn off aim help')
  changeDemo('Low gravity')
  changeDemo('Overdrive')
  const flags={assist:false,lightJump:true,overdrive:true}
  old.load()
  assert.deepEqual(old.contentWindow.messages.slice(-2),[vaultRecord(0),{type:'kite-demo-prefs',flags}])
  receive(old,vaultRecord(1234))
  show(ink)
  receive(old,vaultRecord(9000))
  receive(old,{type:'kite-bloom-record',tideWon:true})
  receive(frame(ink),vaultRecord(9000))
  show(vault)
  assert.equal(frame(vault),old)
  preview(true)
  const live=frame(vault)
  assert.notEqual(live,old)
  assert.equal(live.sandbox,locked)
  receive(old,vaultRecord(9000))
  receive(frame(ink),vaultRecord(9000))
  receive(live,vaultRecord(123))
  live.load()
  assert.deepEqual(live.contentWindow.messages,[vaultRecord(1234)])
  assert.equal(storage.has('kite-tide-won'),false)
})

test('Delayed iframe loads hydrate each game from its own device record',async()=>{
  const {vault,sample,orbit,ink,frame,show,preview,receive}=await boot()
  const reports=[
    [vault,vaultRecord(230)],
    [sample,{type:'kite-fox-record',stormMs:10504,meadow:30,rush:0,ride:0,unlocked:false}],
    [orbit,{type:'kite-orbit-record',seconds:42.2,race:21.123}],
    [ink,{type:'kite-bloom-record',stage:1,tideWon:true,tideScore:2048}]
  ]
  for(const [item,report] of reports){
    show(item)
    frame(item).load()
    receive(frame(item),{...report,unrelated:'ignored'})
    preview(true)
  }
  for(const [item,report] of reports){
    frame(item).load()
    assert.deepEqual(frame(item).contentWindow.messages,[report])
  }
})

test('Each new game saves only its own valid record and restores it after a restart',async()=>{
  const {demos,vault,show,frame,preview,receive,storage}=await boot()
  for(const [id,field,values,best] of [
    ['ridge','lapMs',[96000,80000,108500],80000],
    ['signal','ms',[66000,40000,50000],40000],
    ['wreck','stage',[1,2,1],2],
    ['ember','score',[200,6500,40],6500]
  ]){
    const item=demos.find(d=>d.id===id),type='kite-'+id+'-record'
    show(item)
    const send=n=>receive(frame(item),{type,[field]:n})
    for(const n of [-3,0,NaN,Infinity,5.3,'2',item.record[1]+1])send(n)
    assert.equal(storage.has('kite-best-'+id),false)
    for(const n of values)send(n)
    const old=frame(item)
    preview(true)
    receive(old,{type,[field]:item.record[1]===86400000?1:item.record[1]})
    receive(frame(vault),{type,[field]:1})
    frame(item).load()
    assert.deepEqual(frame(item).contentWindow.messages,[{type,[field]:best}])
  }
  const item=demos.find(d=>d.id==='farm'),type='kite-farm-record'
  show(item)
  const farm=[5,1,2,3,1,107,211,315,400,500,600,...Array(10).fill(0)]
  const send=value=>receive(frame(item),{type,farm:value})
  send(farm)
  for(const n of [108,212,316,401,601,700,-1,1.5,NaN,'1'])send(farm.with(5,n))
  send(farm.slice(1))
  send({...farm})
  send(Array(21))
  show(vault)
  send(Array(21).fill(0))
  show(item)
  preview(true)
  frame(item).load()
  assert.deepEqual(frame(item).contentWindow.messages,[{type,farm}])
})

test('A copy of each demo runs with its licensed engine inside the offline preview',async()=>{
  const {demos,previewFrame}=await boot()
  const expected={ridge:'babylon',signal:'rot',ember:'phaser',wreck:'matter',farm:'svg'}
  for(const item of demos){
    const {srcdoc}=previewFrame(item.html)
    assert.ok(srcdoc.includes('Content-Security-Policy'))
    assert.ok(srcdoc.includes("connect-src 'none'"))
    for(const key of Object.values(expected)){
      assert.equal(srcdoc.includes(web(key+'.min.js')),expected[item.id]===key,item.id+' / '+key)
      if(expected[item.id]===key)assert.ok(srcdoc.includes(web(key+'-license.txt').replaceAll('*/','* /')))
    }
    assert.equal(srcdoc.includes('/* Three */'),['vault','orbit'].includes(item.id))
    assert.ok(!srcdoc.includes('kite-camera-key'))
  }
})
