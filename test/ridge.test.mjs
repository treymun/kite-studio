import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

// The actual inline project runs with a deterministic clock and local Babylon
// math. Capture mesh submissions without depending on the test machine's GPU.
const read=name=>readFileSync(new URL('../web/'+name,import.meta.url),'utf8')
const html=read('ridge.html'),source=html.match(/<script>([\s\S]*?)<\/script>/)[1]
const B=runInNewContext(read('babylon.min.js')+';BABYLON')
const noop=()=>{}
function target(o={}){
  const listeners=new Map()
  return Object.assign(o,{
    addEventListener(name,fn){
      if(!listeners.has(name))listeners.set(name,new Set())
      listeners.get(name).add(fn)
    },
    send(name,props={}){
      const e={target:this,preventDefault:noop,...props}
      for(const fn of listeners.get(name)||[])fn(e)
    }
  })
}
function game({touch=false,quiet=false,available=true}={}){
  let now=0,frames=new Map(),count=0,intersection
  const elements={},sounds=[],messages=[],meshes=[]
  const doc=target({hidden:false,getElementById:id=>elements[id]})
  const pen={
    setTransform:noop,clearRect:noop,beginPath:noop,fill:noop,stroke:noop,fillText:noop,
    save:noop,restore:noop,moveTo:noop,lineTo:noop,arc:noop,closePath:noop,scale:noop,translate:noop,fillRect:noop,
    createLinearGradient:()=>({addColorStop:noop})
  }
  for(const [,tag,id,attrs] of html.matchAll(/<(\w+) id="(\w+)"([^>]*)>/g)){
    elements[id]=target({
      id,tagName:tag.toUpperCase(),hidden:attrs.includes('hidden'),disabled:attrs.includes('disabled'),
      focus(){doc.activeElement=this},getContext:()=>pen,
      setAttribute(name,value){this[name]=value},
      setPointerCapture:noop,classList:{add:noop,remove:noop,toggle:noop},
      toBlob(cb,type){cb({type,width:this.width,id})}
    })
  }
  class Mesh {
    constructor(name){
      this.name=name
      this.rotation=new B.Vector3()
      this.position=new B.Vector3()
      this.scaling=new B.Vector3(1,1,1)
      meshes.push(this)
    }
    freezeWorldMatrix(){}
    setEnabled(v){this.enabled=v}
    updateVerticesData(key,values){this.data[key]=values}
  }
  const gpu={
    ...B,Mesh,TransformNode:Mesh,
    VertexData:class extends B.VertexData{applyToMesh(mesh){mesh.data=this}},
    Engine:class {
      constructor(view){this.canvas=view;this.onContextRestoredObservable={add:fn=>this.restore=fn}}
      setHardwareScalingLevel(){}
      setSize(w,h){this.canvas.width=w;this.canvas.height=h}
      beginFrame(){}
      endFrame(){}
    },
    Scene:class{render(){} isReady(){return true}},
    FreeCamera:class {
      constructor(){this.position=new B.Vector3();this.upVector=new B.Vector3()}
      setTarget(p){this.target=p}
    },
    ShaderMaterial:class{setFloat(){} setVector3(){}}
  }
  const env=target({
    console:{warn(){if(available)throw Error('Renderer fixture failure')}},
    document:doc,parent:{postMessage:m=>messages.push(m)},BABYLON:available?gpu:null,
    matchMedia:q=>({matches:q.includes('coarse')?touch:quiet}),
    innerWidth:920,innerHeight:580,devicePixelRatio:1.5,
    performance:{now:()=>now},
    requestAnimationFrame(fn){frames.set(++count,fn);return count},
    IntersectionObserver:class{constructor(fn){intersection=fn}observe(){}},
    kiteFX:name=>sounds.push(name)
  })
  env.window=env
  const state=runInNewContext(source+'\n;()=>({at,path,sections,lengthM,mode,run,trial,ghost,count,live,ready,camera,engine,night,turbo,nightRace,autoDrive,bestLap,readInput,scene,time,vehicles})',env)
  const key=(key,down=true)=>env.send(down?'keydown':'keyup',{key,target:elements.view})
  const tap=k=>{key(k);key(k,false)}
  function tick(ms=16){
    now+=ms
    const queued=frames
    frames=new Map()
    for(const fn of queued.values())fn(now)
    assert.ok(frames.size<=1)
  }
  function advance(ms){for(let t=0;t<ms;t+=40)tick(Math.min(ms-t,40))}
  function click(id){
    const b=elements[id]
    assert.ok(!b.hidden&&!b.disabled,'usable control '+id)
    b.onclick()
  }
  const signal=(data,source=env.parent)=>env.send('message',{data,source})
  tick()
  return {state,key,tap,tick,advance,click,signal,env,elements,sounds,meshes,messages,
    visible:v=>intersection([{isIntersecting:v}]),scheduled:()=>frames.size}
}

test('Sunset Ridge is local and builds a banked, closed coastal circuit from the Babylon subset',()=>{
  assert.match(html,/<!--kite:babylon-->/)
  for(const option of ['autoDrive=true','nightRace=false','turbo=false'])assert.equal(html.split(option).length,2)
  assert.doesNotMatch(source,/\b(fetch|WebSocket|XMLHttpRequest|localStorage|eval)\b|https?:\/\//)
  const g=game({quiet:true}),{at,path,sections,lengthM,ready}=g.state()
  assert.ok(ready&&lengthM>1000)
  assert.equal(g.scheduled(),0)
  assert.deepEqual(at(-1),at(lengthM-1))
  assert.deepEqual(at(0),at(lengthM))
  const y=path.map(p=>p[1])
  assert.ok(Math.max(...y)-Math.min(...y)>20)
  for(const [i,a] of sections.entries()){
    const b=at(i+1)
    assert.ok(Math.abs(Math.hypot(...b.p.map((x,j)=>x-a.p[j]))-1)<.025)
    assert.ok(Math.abs(a.bank)<=.16&&Math.abs(a.bend)<.064)
    for(const axis of [a.x,a.y,a.z])assert.ok(Math.abs(Math.hypot(...axis)-1)<1e-6)
  }
  let faces=0
  for(const mesh of g.meshes){
    if(!mesh.data)continue
    const {positions,indices,normals,colors}=mesh.data
    assert.ok(positions.length>0&&positions.length===normals.length)
    assert.ok(positions.every(Number.isFinite)&&normals.every(Number.isFinite))
    assert.equal(positions.length*4,colors.length*3)
    assert.ok(indices.every(i=>i<positions.length/3))
    faces+=indices.length/3
  }
  assert.ok(faces>30000)
  assert.equal(g.state().vehicles[0].wheels.length,4)
  assert.equal(game({available:false}).elements.fallback.hidden,false)
})

test('auto gas, steering, a charged drift, braking and a wall hit use real controls',()=>{
  const g=game()
  g.click('trial')
  g.click('start')
  const {run}=g.state()
  assert.equal(g.state().mode,'count')
  g.advance(1666);assert.equal(run.car.s,0)
  g.advance(2210)
  assert.ok(run.car.v>17)
  g.key('ArrowRight');g.key(' ')
  g.advance(460)
  assert.ok(run.car.charge>.28&&run.car.slide>.2)
  const speed=run.car.v
  g.key('ArrowRight',false);g.key(' ',false)
  g.tick(36)
  assert.equal(run.drifts,1)
  assert.ok(run.car.boost>0&&run.car.v>speed)
  assert.ok(g.state().vehicles[0].fire.enabled)
  g.advance(1250)
  g.key('a')
  g.advance(1700)
  assert.ok(run.car.hits>=1&&run.car.x>=-6.45&&g.sounds.includes('bump'))
  g.key('a',false);g.key('s')
  g.advance(2300)
  assert.equal(run.car.v,0)
  g.tap('r')
  assert.equal(g.state().mode,'count')
  assert.equal(g.state().run.car.hits,0)
  assert.equal(g.state().run.elapsed,0)
})

test('Turbo increases the speed earned by a drift and has no effect before release',()=>{
  const g=game()
  g.click('trial')
  function sprint(turbo){
    g.signal({type:'kite-demo-prefs',flags:{turbo}})
    g.click('start')
    g.advance(4090)
    g.key('ArrowRight');g.key(' ')
    g.advance(500)
    const {car}=g.state().run
    const before=car.v
    g.key('ArrowRight',false);g.key(' ',false)
    g.advance(240)
    const result={before,after:car.v}
    g.tap('p')
    g.click('exit')
    return result
  }
  const baseline=sprint(false),fast=sprint(true)
  assert.equal(fast.before,baseline.before)
  assert.ok(fast.after>baseline.after+2)
})

test('touch controls, quiet mode, pause on preview changes and context restoration',()=>{
  const g=game({touch:true,quiet:true})
  const {env,elements}=g
  env.innerWidth=342;env.innerHeight=547;env.send('resize');g.tick()
  assert.equal(elements.view.width,Math.round(342*1.22))
  g.signal({type:'kite-demo-prefs',flags:{autoDrive:false,turbo:true,nightRace:true}},{})
  assert.equal(g.state().autoDrive,true)
  g.signal({type:'kite-demo-prefs',flags:{autoDrive:false,turbo:true,nightRace:true}});g.tick()
  assert.equal(g.state().night,1)
  assert.equal(g.state().turbo,true)
  g.signal({type:'kite-demo-prefs',flags:{turbo:0}})
  assert.equal(g.state().turbo,true)
  g.click('start')
  assert.ok(!elements.controls.hidden&&!elements.gas.hidden)
  g.advance(3310)
  assert.equal(g.state().run.car.v,0)
  elements.gas.send('pointerdown',{pointerId:7})
  g.advance(2010)
  elements.right.send('pointerdown',{pointerId:1})
  elements.drift.send('pointerdown',{pointerId:2})
  g.advance(485)
  assert.ok(g.state().run.car.charge>.28)
  env.send('pointercancel',{pointerId:2})
  g.tick()
  assert.ok(g.state().run.car.boost>0&&g.state().readInput().gas)
  env.send('pointerup',{pointerId:1})
  assert.equal(g.state().readInput().steer,0)
  g.visible(false)
  assert.equal(g.state().mode,'pause')
  assert.equal(g.state().readInput().gas,false)
  const s=g.state().run.car.s
  g.advance(1000);g.visible(true);g.tick()
  assert.equal(g.state().run.car.s,s)
  assert.equal(g.scheduled(),0)
  g.click('start')
  env.send('blur');g.advance(340)
  assert.equal(g.state().mode,'pause')
  g.click('start')
  elements.view.send('webglcontextlost')
  assert.equal(elements.fallback.hidden,false)
  g.state().engine.restore()
  assert.equal(elements.fallback.hidden,true)
  assert.equal(g.state().mode,'pause')
  g.click('exit')
  assert.equal(g.state().mode,'title')
})

test('photos, best laps and game options accept messages only from the containing preview',()=>{
  const g=game()
  const report=lapMs=>({type:'kite-ridge-record',lapMs})
  for(const n of [0,1.5,-1,86400001,'1',NaN])g.signal(report(n))
  g.signal(report(25000),{})
  assert.equal(g.state().bestLap,0)
  g.signal(report(33124))
  g.signal(report(43124))
  assert.equal(g.state().bestLap,33124)
  assert.match(g.elements.record.textContent,/0:33\.12/)
  const request={type:'kite-photo',id:'lane'}
  g.signal(request,{})
  g.signal({...request,id:'x'.repeat(51)})
  assert.equal(g.messages.length,0)
  g.signal(request)
  assert.equal(g.messages[0].blob.id,'view')
  assert.equal(g.messages[0].blob.type,'image/png')
  assert.equal(g.messages[0].id,'lane')
})

test('keyboard and touchscreen can change the view without restarting a race or sacrificing photo mode',()=>{
  const g=game()
  g.click('start')
  g.advance(3040)
  const {camera,run}=g.state()
  const z=camera.position.z
  g.tap('v')
  g.tick()
  assert.equal(g.elements.camera['aria-pressed'],'true')
  assert.ok(camera.position.z>z+5)
  assert.ok(run.car.s>2)
  g.signal({type:'kite-photo',id:'cockpit'})
  assert.equal(g.messages[0].id,'cockpit')
  g.click('camera')
  g.tick()
  assert.equal(g.elements.camera['aria-pressed'],'false')
  assert.equal(g.state().run,run)
  assert.ok(camera.position.z<z+2)
})

// Only send key events. Read the upcoming bend as a driver would and
// steer gently towards the exit. The session state is never overwritten.
function race(g){
  g.click('start')
  g.advance(2100)
  let steering=0,ghost=false
  const {at,run}=g.state()
  const arrow=sign=>sign>0?'ArrowRight':'ArrowLeft'
  for(let i=0;i<2400&&g.state().mode==='play';i++){
    const a=run.car
    const next=Math.sign(Math.round(at(a.s+8).bend*24-a.x*.11))
    if(steering!==next){
      if(steering)g.key(arrow(steering),false)
      if(next)g.key(arrow(next))
      steering=next
    }
    g.tick(35)
    if(run.ghostCar)ghost=true
    for(const b of run.rivals)assert.ok(Math.abs(b.s-a.s)>=4.44||Math.abs(b.x-a.x)>=2.11)
    if(i%10===0){
      assert.ok(Math.abs(a.x)<=6.45)
      assert.ok(g.state().camera.position.asArray().every(Number.isFinite))
    }
  }
  assert.equal(g.state().mode,'end')
  assert.equal(run.lapTimes.length,2)
  assert.ok(run.finished&&run.lapTimes.every(t=>t>20&&t<42))
  assert.ok(g.sounds.includes('clear')&&g.sounds.includes('gate'))
  return {run,ghost}
}
test('the circuit and solo race can both finish, and the solo run can race the recorded ghost',()=>{
  const g=game()
  const {run}=race(g)
  assert.equal(run.place,1)
  assert.equal(run.rivals.length,3)
  assert.ok(g.messages.length>=1&&g.messages.every(m=>m.type==='kite-ridge-record'&&m.lapMs>0))
  assert.equal(g.state().bestLap,Math.round(run.best*1000))
  g.click('trial')
  const trial=race(g)
  assert.ok(trial.ghost)
  assert.equal(trial.run.rivals.length,0)
  assert.ok(g.state().ghost.length>400)
  g.click('start');g.advance(3050)
  assert.ok(g.state().run.ghostCar)
})
