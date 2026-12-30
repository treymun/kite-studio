import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const asset = file => readFileSync(new URL('../web/' + file, import.meta.url), 'utf8')
const source = asset('signal.html')

// The same library that the client injects into its offline preview.
// Only the browser input, animation clock and drawing surface are simulated.
const navigation = asset('rot.min.js')
const code = source.match(/<script>([\s\S]*?)<\/script>/)[1]
const noop = () => {}
function target(values = {}) {
  const handlers = new Map()
  return Object.assign(values, {
    addEventListener(name, cb) {
      if (!handlers.has(name)) handlers.set(name, [])
      handlers.get(name).push(cb)
    },
    emit(type, values = {}) {
      const event = { type, target:this, preventDefault() { this.defaultPrevented = true }, ...values }
      this['on' + type]?.(event)
      for (const fn of handlers.get(type) || []) fn(event)
      return event
    },
  })
}

function station({ width = 364, height = 240, reduced = false, touch = false } = {}) {
  let pixels, current = 0, ticket = 0, observer, drawCount = 0
  const paints=[], messages = [], sounds = [], frames = new Map(), controls = {}
  const gradient = () => ({ addColorStop: noop })
  const point = (...values) => {
    drawCount++
    if (!values.every(Number.isFinite)) throw Error('Bad rendering coordinates ' + values)
  }
  const raster = (w,h) => ({width:w,height:h,data:new Uint8ClampedArray(w*h*4)})
  const brush = {
    createImageData:raster,
    getImageData:(x,y,w,h) => raster(w,h),
    putImageData(image) { pixels=image;paints.length=0 },
    fillText:noop,drawImage:noop, beginPath: noop, closePath: noop, fill: noop, stroke: noop,
    fillRect(...args) { point(...args);paints.push(this.fillStyle) }, strokeRect: point, ellipse: point, moveTo: point, lineTo: point,
    quadraticCurveTo: point, bezierCurveTo: point, setTransform: point, save: noop, restore: noop,
    createLinearGradient: gradient, createRadialGradient: gradient,
    rotate: point, scale: point, translate: point,
  }
  const doc = target({
    hidden: false,
    activeElement: null,
    body: { classList: { toggle: noop } },
    getElementById(id) { assert.ok(controls[id],id); return controls[id] },
    createElement(tag) {
      const attributes = {}
      return target({
        tagName: tag.toUpperCase(), style:{},
        setAttribute(k,v) { attributes[k]=v },
        getAttribute(k) { return attributes[k] },
        getContext() { return brush },
        getBoundingClientRect: () => ({left:0,top:0}),
        focus() { doc.activeElement=this },
        setPointerCapture(id) { this.capture=id },
        hasPointerCapture(id) { return this.capture===id },
        releasePointerCapture() { this.capture=null },
        click() { this.emit('click') },
        toBlob(callback,type='image/png') { callback({type,source:this.id,overlays:[...paints]}) },
      })
    },
  })
  for (const [,tag,id,attr] of source.matchAll(/<(\w+)[^>]*? id="([^"]+)"([^>]*)>/g)) {
    controls[id] = Object.assign(doc.createElement(tag), { id, hidden: attr.includes('hidden'), textContent:id })
  }
  const motion = target({ matches: reduced })
  const env = target({
    document:doc, parent:{ postMessage(data) { messages.push(data) } },
    matchMedia: q => q.includes('pointer') ? {matches:touch} : motion, innerWidth:width, innerHeight:height, devicePixelRatio:1.5,
    performance:{ now:() => current },
    requestAnimationFrame(callback) { frames.set(++ticket, callback);return ticket },
    IntersectionObserver: class {
      constructor(fn) { observer=fn }
      observe() {}
    },
    kiteFX(cue) { sounds.push(cue) },
  })
  env.window = env
  const status = runInNewContext(navigation + '\n' + code +
    '\n;()=>({state,player,foe,targets,route,rooms,initial,open,at,lift,elapsed,ready,grace,flash,stun,pursuit,best,path,'+
    'touch,stick,drag,lookMap,keys,chart,quietWatch,nightVision,distance,advance,W,H,depth})', env)
  const tick = (ms = 40) => {
    current+=ms
    const queued=[...frames.values()]
    frames.clear()
    for(const fn of queued)fn(current)
    assert.ok(frames.size<=1)
  }
  // Advance the original simulation between display frames. Real raycasting
  // is exercised separately without painting 2,000 frames per playthrough.
  const move = seconds => {
    const run=status().advance
    const n=Math.ceil(seconds*60)
    for(let i=0;i<n;i++)run(seconds/n)
  }
  const click = id => controls[id].click()
  const key = (key,on=true) => env.emit(on?'keydown':'keyup',{key,target:doc.activeElement??controls.scene})
  const tap = keyName => { key(keyName);key(keyName,false) }
  const pointer = (type,id,x,y) => controls.scene.emit(type==='lost'?'lostpointercapture':'pointer'+type,{
    pointerId:id, pointerType:'touch',clientX:x,clientY:y,
  })
  const send = (data,source=env.parent) => env.emit('message',{data,source})
  const flags = flags => send({type:'kite-demo-prefs',flags})
  const visible = value => observer([{isIntersecting:value}])
  const size = (w,h) => {env.innerWidth=w;env.innerHeight=h;env.emit('resize');tick()}
  return {status,move,click,key,tap,pointer,send,flags,visible,size,env,doc,controls,
    frames,messages,sounds,paints,tick,draws:()=>drawCount,pixels:()=>pixels}
}

// Follow the same turn-by-turn hints the receiver shows on screen. With
// no rotation, WASD maps to the four cardinal directions of the station.
function walk(g,destination) {
  const {player}=g.status()
  const dx=destination.x-player.x,dy=destination.y-player.y
  const k=Math.abs(dx)>Math.abs(dy)?dx>0?'w':'s':dy>0?'d':'a'
  g.key(k);g.move(1/2.35);g.key(k,false)
}
function follow(g,stop=()=>false,pulse=true) {
  for(let i=0;i<145;i++){
    const s=g.status()
    if(s.state!=='play'||stop(s))break
    if(pulse&&s.targets.length<3&&!s.ready&&s.distance(s.foe,s.player)<4.72)g.tap(' ')
    assert.ok(s.path[1],'the receiver offers a next step')
    walk(g,s.path[1])
  }
}

test('every floor tile connects to a fuse and the lift by a cardinal path through open tiles', () => {
  const g=station(),s=g.status()
  assert.match(source,/<!--kite:rot-->/)
  for(const name of ['nightVision','quietWatch','chart']){
    assert.equal(source.split(name+'=false').length,2)
  }
  const open = p => s.open(Math.floor(p.x),Math.floor(p.y))
  const lengths = new Map()
  // Independently find the minimum distance to the lift by a breadth-first
  // flood, then compare every route from the bundled ROT.js pathfinder.
  const key = p => p.x+','+p.y
  const queue=[s.lift]
  lengths.set(key(s.lift),0)
  for(const p of queue) {
    for(const [dx,dy] of [[0,1],[1,0],[-1,0],[0,-1]]) {
      const next={x:p.x+dx,y:p.y+dy}
      if(open(next)&&!lengths.has(key(next))){
        queue.push(next)
        lengths.set(key(next),lengths.get(key(p))+1)
      }
    }
  }
  for(let y=0;y<s.rooms.length;y++)for(let x=0;x<s.rooms[y].length;x++){
    if(!s.open(x,y))continue
    const from=s.at(x,y),route=s.route(from,s.lift)
    assert.ok(route.length>0)
    assert.equal(key(route[0]),key(from))
    assert.equal(key(route.at(-1)),key(s.lift))
    assert.equal(route.length-1,lengths.get(key(from)))
    for(let j=1;j<route.length;j++){
      assert.ok(open(route[j]))
      assert.equal(s.distance(route[j],route[j-1]),1)
    }
  }
  assert.equal(s.initial.length,3)
  for(const f of s.initial)assert.ok(lengths.has(key(f)))
})

test('a player can recover three fuses, stun the diver and reach the lift using only keyboard input',()=>{
  const g=station()
  g.tap('Enter')
  assert.equal(g.status().state,'play')
  const collected=new Set()
  follow(g,s=>{
    collected.add(3-s.targets.length)
    return false
  })
  const s=g.status()
  assert.equal(s.state,'won')
  assert.deepEqual([...collected],[0,1,2,3])
  assert.ok(s.distance(s.player,s.lift)<.65)
  assert.equal(g.sounds.filter(n=>n==='pickup').length,3)
  assert.ok(g.sounds.includes('scan')&&g.sounds.includes('clear'))
  assert.equal(s.best,Math.round(s.elapsed*1000))
  assert.equal(g.messages.length,1)
  assert.deepEqual({...g.messages[0]},{type:'kite-signal-record',ms:s.best})
  assert.equal(s.keys.size,0)
  g.click('start')
  const again=g.status()
  assert.equal(again.elapsed,0)
  assert.equal(again.best,s.best)
  assert.equal(again.targets.length,3)
  assert.equal(again.ready,0)
  assert.equal(again.stun,0)
})

test('the first fuse wakes the pursuer, a pulse stuns it only briefly, and waiting loses the run',()=>{
  const g=station()
  g.click('start')
  const pos=()=>JSON.stringify(g.status().foe)
  const initial=pos()
  g.move(10)
  assert.equal(pos(),initial)
  g.tap(' ')
  assert.equal(g.status().stun,0)
  follow(g,s=>s.targets.length===2)
  assert.ok(g.status().grace>0)
  g.move(1)
  assert.equal(pos(),initial)
  for(let i=0;i<350;i++){
    const s=g.status()
    if(s.distance(s.foe,s.player)<2)break
    g.move(.06)
    assert.ok(s.open(Math.floor(s.foe.x),Math.floor(s.foe.y)))
  }
  assert.notEqual(pos(),initial)
  assert.equal(g.status().grace,0)
  g.flags({quietWatch:false,nightVision:true})
  assert.equal(g.status().grace,0,'a graphics preference cannot reset the grace period')
  g.click('flash')
  assert.ok(g.status().stun>4)
  const frozen=pos()
  g.move(1.5)
  const remaining=g.status().ready
  g.tap(' ')
  assert.equal(g.status().ready,remaining)
  g.move(2)
  assert.equal(pos(),frozen)
  g.move(6)
  assert.equal(g.status().state,'lost')
  assert.equal(g.messages.length,0)
  g.click('start')
  assert.equal(g.status().state,'play')
  assert.equal(pos(),initial)
})

test('Quiet watch hides the diver and disqualifies that run even if disabled just before escape',()=>{
  for(const preselected of [true,false]){
    const g=station()
    if(preselected)g.flags({quietWatch:true})
    g.click('start')
    follow(g,s=>s.targets.length===2)
    if(!preselected)g.flags({quietWatch:true})
    const enemy=JSON.stringify(g.status().foe)
    g.move(32)
    assert.equal(JSON.stringify(g.status().foe),enemy)
    follow(g,s=>s.targets.length===0&&s.path.length<=3,false)
    assert.equal(g.status().state,'play')
    g.flags({quietWatch:false})
    follow(g)
    assert.equal(g.status().state,'won')
    assert.equal(g.messages.length,0)
    assert.equal(g.status().best,0)
    g.click('start')
    follow(g)
    assert.equal(g.status().state,'won')
    assert.equal(g.messages.length,1)
  }
})

test('movement slides along walls, respects player radius and normalizes diagonal speed',()=>{
  const g=station()
  g.click('start')
  const {player}=g.status()
  g.key('a');g.key('w')
  g.move(.1)
  assert.ok(Math.abs(Math.hypot(player.x-1.5,player.y-1.5)-.235)<.0001)
  g.move(2)
  assert.ok(player.x>4&&player.y>=1.19&&player.y<1.25)
  g.key('a',false)
  g.move(4)
  assert.ok(player.x<5.81&&player.x>5.7)
  g.key('w',false)
  g.key('ArrowRight');g.move(.42);g.key('ArrowRight',false)
  assert.ok(player.a>.72)
  g.key('ArrowLeft');g.move(.42);g.key('ArrowLeft',false)
  assert.ok(Math.abs(player.a)<.001)
})

test('movement and touch aiming release independently, and hide, pause and blur clear every held control',()=>{
  const g=station({width:318,height:540,touch:true,reduced:true})
  g.tick()
  assert.equal(g.frames.size,0)
  g.click('start')
  assert.equal(g.controls.stick.hidden,false)
  g.pointer('down',1,43,9)
  g.pointer('down',2,210,190)
  g.pointer('move',2,240,188)
  g.move(.25)
  const {player}=g.status()
  assert.ok(player.a>0&&player.x>1.9)
  g.pointer('lost',2,240,188)
  assert.equal(g.status().drag.aim,null)
  assert.ok(g.status().stick.y<0)
  g.pointer('lost',1,43,9)
  assert.equal(g.status().stick.y,0)
  for(const stop of [
    ()=>g.tap('Escape'),
    ()=>g.env.emit('blur'),
    ()=>g.visible(false),
    ()=>{g.doc.hidden=true;g.doc.emit('visibilitychange')},
  ]){
    g.key('w')
    g.pointer('down',3,43,9)
    g.pointer('down',4,232,230)
    stop()
    const s=g.status(),frozen=JSON.stringify([s.player,s.foe,s.elapsed])
    assert.equal(s.state,'pause')
    assert.equal(s.keys.size,0)
    assert.equal(s.stick.y,0)
    assert.equal(s.drag.move,null)
    assert.equal(s.drag.aim,null)
    g.tick(850)
    assert.equal(g.frames.size,0)
    g.doc.hidden=false;g.doc.emit('visibilitychange');g.visible(true)
    g.click('start')
    const resumed=g.status()
    assert.equal(JSON.stringify([resumed.player,resumed.foe,resumed.elapsed]),frozen)
    g.tick()
    assert.equal(g.frames.size,1)
  }
})

test('the actual raycaster writes opaque pixels and finite depth in wide and portrait frames, including on the map',()=>{
  const g=station()
  g.tick()
  assert.ok(g.draws()>1000)
  g.click('start')
  g.flags({chart:true})
  for(const [width,height] of [[500,300],[316,525],[0,0]]){
    g.size(width,height)
    const {W,H,depth}=g.status()
    assert.ok(W>0&&H>0&&W<600&&H<=500)
    const pixels=g.pixels()
    assert.equal(pixels.width,W)
    assert.equal(pixels.height,H)
    assert.equal(depth.length,W)
    assert.ok(depth.every(d=>d>0&&Number.isFinite(d)))
    for(let i=3;i<pixels.data.length;i+=4)assert.equal(pixels.data[i],255)
  }
  assert.ok(g.paints.includes('#27606a'))
  g.tap('m');g.tick()
  assert.ok(!g.paints.includes('#27606a'))
  g.click('map');g.tick()
  assert.ok(g.paints.includes('#27606a'))
})

test('only the parent can restore faster records, send boolean options or take a photo without the map',()=>{
  const g=station()
  const record=ms=>({type:'kite-signal-record',ms})
  const photo={type:'kite-photo',id:'still'}
  const flags={chart:true,nightVision:true,quietWatch:true}
  for(const data of [record(1000),photo,{type:'kite-demo-prefs',flags}])g.send(data,{})
  for(const ms of [-1,0,1.1,'100',Infinity,86400001])g.send(record(ms))
  g.flags({chart:1,nightVision:'yes',quietWatch:42})
  g.send({...photo,id:42})
  g.send({...photo,id:'a'.repeat(51)})
  assert.equal(g.status().best,0)
  assert.equal(g.status().quietWatch||g.status().chart||g.status().nightVision,false)
  assert.equal(g.messages.length,0)
  g.send(record(10300));g.send(record(11500))
  assert.equal(g.status().best,10300)
  g.flags(flags)
  g.click('start')
  g.tick()
  const s=g.status()
  assert.ok(s.quietWatch&&s.chart&&s.nightVision)
  assert.ok(g.paints.includes('#27606a'))
  g.send(photo)
  assert.equal(g.messages.length,1)
  const [out]=g.messages
  assert.equal(out.id,photo.id)
  assert.equal(out.type,photo.type)
  assert.equal(out.blob.type,'image/png')
  assert.equal(out.blob.source,'scene')
  assert.ok(!out.blob.overlays.includes('#27606a'))
  assert.ok(g.paints.includes('#27606a'))
  assert.equal(g.status().elapsed,s.elapsed)
})

test('the lift stays locked when visited early, and the receiver still guides to the nearest missing fuse',()=>{
  const g=station()
  g.click('start')
  const start=g.status()
  for(const p of start.route(start.player,start.lift).slice(1))walk(g,p)
  const s=g.status()
  assert.equal(s.state,'play')
  assert.ok(s.distance(s.player,s.lift)<.01&&s.targets.length>0)
  assert.equal(g.messages.length,0)
  const closest=Math.min(...s.targets.map(f=>s.route(s.player,f).length))
  assert.equal(s.path.length,closest)
  assert.ok(s.targets.some(f=>s.distance(f,s.path.at(-1))===0))
})

test('Control help, touch detection and map visibility can change without restarting the run',()=>{
  const g=station()
  g.click('help')
  assert.match(g.controls.desc.textContent,/WASD/)
  g.click('start')
  g.key('w');g.move(.62);g.key('w',false)
  const s=g.status()
  assert.equal(s.touch,false)
  const x=s.player.x
  g.pointer('down',8,289,157)
  assert.equal(g.status().touch,true)
  assert.equal(g.controls.stick.hidden,false)
  g.pointer('move',8,308,155);g.pointer('lost',8,308,155)
  assert.ok(g.status().player.a>0)
  g.flags({chart:true})
  g.tick()
  assert.ok(g.paints.includes('#27606a'))
  g.click('map')
  assert.equal(g.controls.map.getAttribute('aria-pressed'),'false')
  g.tick()
  assert.ok(!g.paints.includes('#27606a'))
  g.flags({chart:false,nightVision:true})
  g.tick()
  assert.ok(!g.paints.includes('#27606a'))
  assert.equal(g.status().player.x,x)
  g.click('pause');g.click('help')
  assert.match(g.controls.desc.textContent,/Swipe/)
  g.tap('p')
  assert.equal(g.status().state,'play')
  assert.equal(g.status().player.x,x)
})
