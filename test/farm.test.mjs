import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const html=readFileSync(new URL('../web/farm.html',import.meta.url),'utf8')
const source=html.match(/<script>([\s\S]*?)<\/script>/)[1]

// Keep real handlers, plot state, timing and save logic. The browser smoke
// covers the artwork. Here the small SVG.js facade only records group state.
function element(id){
  const events=new Map(),classes=new Set()
  return {id,dataset:{},attributes:{},children:[],classList:{
    toggle(name,on){if(on)classes.add(name);else classes.delete(name)},
    contains(name){return classes.has(name)},
  },append(...nodes){this.children.push(...nodes)},
  replaceChildren(){this.children=[]},
  setAttribute(k,v){this.attributes[k]=String(v)},
  showModal(){this.open=true},close(){this.open=false},
  addEventListener(k,handler){events.set(k,handler)},
  emit(type,props={}){
    const event={type,target:this,preventDefault(){this.defaultPrevented=true},...props}
    if(!this.disabled)this['on'+type]?.(event)
    events.get(type)?.(event)
    return event
  },
  cloneNode(){return element('svg')},
  getContext(){return {drawImage(){}}},
  toBlob(cb){cb({type:'image/png',width:this.width,height:this.height})}}
}
function svg(){
  const part=Object.assign(element('g'),{
    attr(k,v){
      if(typeof k==='object')Object.assign(this.attributes,k)
      else this.attributes[k]=v
      return this
    },
    hide(){this.hidden=true;return this},
    show(){this.hidden=false;return this},
    on(key,fn){this.addEventListener(key,fn);return this},
    group:svg,
    viewbox(...values){this.box=values;return this},
    opacity(n){this.alpha=n;return this},
    gradient(type,fn){return svg().update(fn)},
    update(fn){fn(this);return this},
    width(n){this.barWidth=n;return this},
  })
  // Shape primitives never contain interactive targets.
  for(const method of ['rect','ellipse','polygon','polyline','path','plain','fill','move','radius','stroke',
    'rotate','center','addTo','addClass','clear','stop','from','to','font','remove']){
    part[method]=function(){return this}
  }
  part.node=part
  return part
}
function cove({width=811,height=524,reduced=false}={}){
  let now=0,frameId=0,visibility
  const frames=new Map(),nodes={},saved=[],cues=[]
  const doc=element('document'),win=element('window')
  for(const [,id] of html.matchAll(/\bid="(\w+)"/g))nodes[id]=element(id)
  Object.assign(doc,{hidden:false,getElementById:id=>nodes[id],createElement:element})
  Object.assign(win,{
    window:win,document:doc,SVG:svg,innerWidth:width,innerHeight:height,
    performance:{now:()=>now},matchMedia:()=>({matches:reduced}),
    kiteFX:name=>cues.push(name),parent:{postMessage:data=>saved.push(data)},
    requestAnimationFrame(fn){frames.set(++frameId,fn);return frameId},
    IntersectionObserver:class{constructor(fn){visibility=fn}observe(){}},
    XMLSerializer:class{serializeToString(){return '<svg></svg>'}},
    Image:class{set src(url){if(url.startsWith('data:image/svg+xml'))this.onload()}},
  })
  // Window functions are also callable as globals.
  win.addEventListener=win.addEventListener.bind(win)
  const state=runInNewContext(source+'\n;()=>({plots,cells,money,level,stock,selected,clock,shipTime,light,'+
    'fireflies,sunset,quickGrow,stars,draw,canDeliver:canDeliver(),farm:pack()})',win)
  function tick(ms){
    now+=ms
    const due=[...frames.values()]
    frames.clear()
    for(const fn of due)fn(now)
    assert.ok(frames.size<=1,'one animation loop')
  }
  function advance(ms){
    for(let t=0;t<ms;t+=200)tick(Math.min(200,ms-t))
  }
  function tool(id){
    const button=nodes.bar.children.find(n=>Number(n.dataset.id)===id)
    assert.ok(button,'toolbar action '+id)
    button.emit('click')
  }
  const tap=(i,key)=>key?state().cells[i].a.emit('keydown',{key}):state().cells[i].a.emit('click')
  const send=(data,source=win.parent)=>win.emit('message',{data,source})
  const restore=farm=>send({type:'kite-farm-record',farm})
  const visible=yes=>visibility([{isIntersecting:yes}])
  const resize=(w,h)=>{win.innerWidth=w;win.innerHeight=h;win.emit('resize')}
  return {nodes,win,doc,state,tool,tap,send,restore,saved,cues,visible,resize,tick,advance}
}

test('plots are labeled keyboard buttons. Harvest, plant, water, and collect through the toolbar',()=>{
  const g=cove()
  const first=g.state()
  assert.equal(first.cells.length,16)
  assert.equal(first.plots.length,16)
  for(const {a} of first.cells){
    assert.equal(a.attributes.tabindex,0)
    assert.equal(a.attributes.role,'button')
    assert.ok(a.attributes['aria-label'])
  }
  assert.match(first.cells[4].a.attributes['aria-label'],/Harvest Carrot/i)
  const money=first.money
  g.tap(4,'x')
  assert.equal(g.state().money,money)
  assert.equal(g.tap(4,'Enter').defaultPrevented,true)
  assert.equal(g.state().money,money+1)
  assert.equal(g.state().stock[0],1)
  assert.match(first.cells[4].a.attributes['aria-label'],/Empty/)
  g.tool(1)
  assert.equal(g.tap(4,' ').defaultPrevented,true)
  const berry=g.state().plots[4]
  assert.equal(berry.type,1)
  assert.equal(berry.age,0)
  assert.match(first.cells[4].a.attributes['aria-label'],/Growing Berry/)
  g.tap(4)
  assert.ok(berry.age>0)
  g.advance(11000)
  assert.match(first.cells[4].a.attributes['aria-label'],/Harvest Berry/i)
  g.tap(4)
  assert.equal(g.state().money,money+3)
  assert.equal(g.state().stock[1],1)
  assert.equal(g.state().plots[4].type,-1)
  assert.ok(g.cues.includes('pickup'))
})

test('complete the three boat orders from the opening island, restore the lighthouse, and keep farming',()=>{
  const g=cove({width:360,height:630})
  assert.equal(g.state().light.hidden,true)
  g.nodes.market.emit('click')
  assert.equal(g.nodes.sheet.open,true)
  assert.equal(g.state().level,0)
  g.nodes.close.emit('click')
  for(const [i,order] of [[0,[3,0,0]],[1,[1,3,0]],[2,[0,2,3]],[3,[4,3,2]]]){
    for(const [crop,total] of order.entries()){
      g.tool(crop)
      for(let n=0;n<total;n++){
        const plots=g.state().plots
        let ix=plots.findIndex(p=>p.type===crop)
        if(ix<0){
          ix=plots.findIndex(p=>p.type===-1)
          assert.ok(ix>=0)
          g.tap(ix)
        }
        g.advance(15500)
        g.tap(ix)
      }
    }
    assert.ok(g.state().canDeliver)
    assert.ok(g.nodes.market.classList.contains('ready'))
    const coins=g.state().money
    g.nodes.market.emit('click')
    assert.equal(g.state().level,i+1)
    assert.equal(g.state().money,coins+6)
    assert.deepEqual([...g.state().stock],[0,0,0])
    assert.ok(g.state().shipTime>0)
    assert.equal(g.state().light.hidden,i<2)
    g.advance(4600)
    assert.equal(g.state().shipTime,0)
  }
  assert.equal(g.cues.filter(k=>k==='clear').length,4)
  const next=cove()
  next.restore(g.saved.at(-1).farm)
  assert.equal(next.state().level,4)
  assert.equal(next.state().light.hidden,false)
})

test('buy, place and move furniture without spending on occupied beds or collecting repeated refunds',()=>{
  const g=cove()
  const shopButton=label=>g.nodes.panel.children.find(b=>b.textContent.startsWith(label))
  const buy=label=>{
    g.tool(3)
    const b=shopButton(label)
    assert.ok(b&&!b.disabled)
    b.emit('click')
    assert.equal(g.nodes.sheet.open,false)
  }
  g.tool(3)
  assert.equal(shopButton('Bench').disabled,true)
  g.nodes.close.emit('click')
  g.tap(4)
  for(const [name,type,price] of [['Pine',3,3],['Lamp',4,4],['Bench',5,5]]){
    const coins=g.state().money
    buy(name)
    assert.equal(g.state().selected,type)
    g.tap(0) // The opening island has a lamp here.
    assert.equal(g.state().money,coins)
    assert.equal(g.state().selected,type)
    g.tap(2)
    assert.equal(g.state().plots[2].type,type)
    assert.equal(g.state().money,coins-price)
    assert.equal(g.state().selected,0)
    const loaded=cove()
    loaded.restore(g.saved.at(-1).farm)
    assert.equal(loaded.state().plots[2].type,type)
    assert.equal(loaded.state().money,coins-price)
    g.tool(6)
    g.tap(2)
    assert.equal(g.state().plots[2].type,-1)
    assert.equal(g.state().money,coins)
    g.tap(2)
    assert.equal(g.state().money,coins)
  }
  g.tool(6);g.tap(7)
  assert.equal(g.state().stock[2],0,'clearing a ripe crop is not a harvest')
})

test('a record is packed on change and hidden frames can receive their first saved island',()=>{
  const first=cove()
  first.tap(4)
  first.tool(2)
  first.tap(2)
  first.advance(2800)
  first.win.emit('pagehide')
  const snapshot=first.saved.at(-1)
  assert.equal(snapshot.type,'kite-farm-record')
  assert.equal(snapshot.farm.length,21)
  assert.equal(snapshot.farm[7],302)
  assert.ok(snapshot.farm.every(Number.isSafeInteger))
  const count=first.saved.length
  first.win.emit('pagehide')
  assert.equal(first.saved.length,count,'do not re-send unchanged snapshots')
  const g=cove({width:0,height:0})
  g.visible(false)
  g.tick(200)
  assert.ok(g.state().draw.box.every(Number.isFinite))
  g.restore(snapshot.farm)
  assert.deepEqual([...g.state().farm],[...snapshot.farm])
  assert.equal(g.saved.length,0)
  g.resize(390,600)
  g.visible(true);g.advance(2000)
  const changed=[...g.state().farm]
  assert.notDeepEqual(changed,[...snapshot.farm])
  g.restore(snapshot.farm)
  assert.deepEqual([...g.state().farm],changed,'late hydration cannot overwrite play')
  const fresh=cove()
  fresh.tap(4)
  const local=[...fresh.state().farm]
  fresh.restore(snapshot.farm)
  assert.deepEqual([...fresh.state().farm],local,'an edit before the first message wins')
})

test('reject malformed records, sparse arrays, impossible plot ages, and a foreign sender',()=>{
  const g=cove(),before=[...g.state().farm]
  const valid=before.with(0,77)
  g.send({type:'kite-farm-record',farm:valid},{})
  const sparse=[...valid];delete sparse[9]
  const bad=[null,[],{},new Array(21),sparse,valid.slice(1),[...valid,0],
    valid.with(0,-1),valid.with(1,Infinity),valid.with(2,'5'),valid.with(3,NaN),
    valid.with(4,1.2),valid.with(1,1000000)]
  // A plot encodes (type + 1) * 100 + whole growth seconds.
  for(const n of [1,108,212,316,401,501,601,700,999999])bad.push(valid.with(8,n))
  for(const record of bad){
    g.restore(record)
    assert.deepEqual([...g.state().farm],before)
  }
  g.restore(valid)
  assert.deepEqual([...g.state().farm],valid)
})

test('the shop, switching demos and a hidden document stop the clock and resume without catch-up',()=>{
  const g=cove({reduced:true})
  g.advance(400)
  for(const [pause,resume] of [
    [()=>g.tool(3),()=>g.nodes.close.emit('click')],
    [()=>g.visible(false),()=>g.visible(true)],
    [()=>{g.doc.hidden=true;g.doc.emit('visibilitychange')},()=>{g.doc.hidden=false;g.doc.emit('visibilitychange')}],
  ]){
    const before=g.state().clock
    pause();g.advance(9000)
    assert.equal(g.state().clock,before)
    resume();g.advance(400)
    assert.ok(g.state().clock>before&&g.state().clock<=before+.401)
  }
})

test('only trusted messages can change scenery or speed, and the photo leaves progress intact',()=>{
  const g=cove()
  const prefs={type:'kite-demo-prefs',flags:{sunset:true,fireflies:false,quickGrow:true}}
  const photo={type:'kite-photo',id:'test-1'}
  g.send(prefs,{});g.send(photo,{})
  g.send({...photo,id:4})
  g.send({...photo,id:'x'.repeat(51)})
  g.send({...prefs,flags:{sunset:1,quickGrow:'yes',fireflies:0}})
  assert.equal(g.saved.length,0)
  assert.equal(g.state().quickGrow,false)
  assert.equal(g.state().sunset,false)
  assert.equal(g.state().fireflies,true)
  g.tool(2);g.tap(2)
  const first=[...g.state().farm]
  g.send(prefs)
  assert.equal(g.state().sunset,true)
  assert.equal(g.state().fireflies,false)
  assert.equal(g.state().quickGrow,true)
  assert.ok(g.state().stars.every(([star])=>star.alpha===0))
  g.resize(420,610)
  g.send(photo)
  const snap=g.saved.at(-1)
  assert.equal(snap.type,'kite-photo')
  assert.equal(snap.id,photo.id)
  assert.deepEqual(snap.blob,{type:'image/png',width:420,height:610})
  assert.deepEqual([...g.state().farm],first)
  g.advance(5200)
  assert.match(g.state().cells[2].a.attributes['aria-label'],/Harvest Sunflower/)
})
