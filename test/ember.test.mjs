import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

// The real client smoke checks exercise Phaser's renderer in WebView.
// Here, step the simulation on a manual clock and drive the DOM controls.
const html=readFileSync(new URL('../web/ember.html',import.meta.url),'utf8')
const source=html.match(/<script>([\s\S]*?)<\/script>/)[1]
function target(){
  const events={}
  return {classList:{toggle(){}},style:{},focus(){},hidden:false,
    addEventListener(k,f){(events[k]??=[]).push(f)},
    emit(type,props={}){
      const e={type,target:this,preventDefault(){this.defaultPrevented=true},...props}
      this['on'+type]?.(e)
      for(const f of events[type]||[])f(e)
      return e
    },getContext(){return {fillRect(){}}},replaceChildren(...nodes){this.children=nodes},
    setPointerCapture(id){this.capture=id},toBlob(cb,type){cb({name:this.id,type})}}
}
function hollow({touch=false,reduced=false,width=811,height=524}={}){
  const nodes={},doc=target(),env=target(),events=[],sounds=[]
  let observe
  for(const [,id] of html.matchAll(/\bid="(\w+)"/g))nodes[id]={...target(),id}
  Object.assign(doc,{hidden:false,getElementById:id=>nodes[id],createElement:target})
  Object.assign(env,{window:env,document:doc,innerWidth:width,innerHeight:height,
    devicePixelRatio:1,matchMedia:q=>({matches:q.includes('coarse')?touch:reduced}),
    parent:{postMessage:msg=>events.push(msg)},kiteFX:key=>sounds.push(key),
    IntersectionObserver:class{constructor(fn){observe=fn}observe(){}}})
  const g=runInNewContext(source+'\n'+
    'loaded=true;scene={scale:{resize(){}},cameras:{main:{setSize(){}}},changeRoom(){}};size();'+
    '({startRun,step,spawn,shoot,arena,slide,size,distance,friend,moveHero,'+
    'get:()=>({run,W,H,best,held,stick,companion,rapid,ward,visible,help})})',env)
  const key=(key,down=true,props={})=>env.emit(down?'keydown':'keyup',{key,...props})
  const tap=k=>{key(k);key(k,false)}
  const click=id=>nodes[id].emit('click')
  const frame=()=>{for(let i=0;i<3;i++)g.step(1/90)}
  const advance=n=>{for(let i=0;i<n;i++)frame()}
  const send=(data,source=env.parent)=>env.emit('message',{data,source})
  const resize=(x,y)=>{env.innerWidth=x;env.innerHeight=y;g.size()}
  return {...g,key,tap,click,nodes,env,doc,send,events,sounds,frame,advance,resize,visible:yes=>observe([{isIntersecting:yes}])}
}

function pilot(g,seed=182,autoplay=true,touch=false){
  g.startRun(seed)
  const {run:s}=g.get()
  const stages=new Set(),attacks=new Set(),arms=new Set()
  let dashes=0
  const pad=g.nodes.field
  let dragging=false
  function drag(x,y){
    if(!dragging)pad.emit('pointerdown',{pointerId:4,button:0,clientX:90,clientY:90})
    dragging=true
    pad.emit('pointermove',{pointerId:4,clientX:90+x*35,clientY:90+y*35})
  }
  function move(x,y){
    if(touch){drag(x,y);return}
    for(const [key,on] of [['w',y<0],['s',y>0],['a',x<0],['d',x>0]]){
      if(g.get().held.has(key)!==on)g.key(key,on)
    }
  }
  for(let i=0;i<30*180;i++){
    if(s.mode==='choice'){
      const pick=s.hearts<4&&s.options[1].index===0?1:s.weapon===1||s.weapon===4?1:i%2
      if(touch)g.click(pick?'right':'left')
      else g.tap(pick?'2':'1')
      dragging=false
    }
    if(s.mode!=='play')break
    stages.add(s.room);arms.add(s.weapon)
    const owl=s.foes.find(a=>a.boss)
    if(owl)attacks.add(owl.phase)
    if(autoplay&&i%4===0){
      const h=s.hero,b=g.arena()
      const near=s.foes.filter(a=>!a.entry).map(p=>({p,d:g.distance(h,p)-p.r})).sort((a,b)=>a.d-b.d)[0]
      // Choose an open direction that leads away from the nearest hazards.
      const hazards=[...s.foes,...s.shots.filter(q=>q.weapon===-1)]
      let high=-Infinity,dx=0,dy=0
      for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++){
        const t={x:h.x+x*25,y:h.y+y*25}
        if(t.x<b.x||t.x>b.x+b.w||t.y<b.y||t.y>b.y+b.h)continue
        let v=-g.distance(t,{x:b.x+b.w/2,y:b.y+b.h/2})*.09
        for(const p of hazards){
          const d=g.distance(t,p)-p.r
          v-=220/Math.max(1,d)
        }
        for(const p of s.pillars)if(g.distance(t,p)<p.r+8)v-=40
        if(v>high){dx=x;dy=y;high=v}
      }
      move(dx,dy)
      if(near&&near.d<13&&!h.delay){
        if(touch)g.nodes.dash.emit('pointerdown',{pointerId:5})
        else g.tap(' ')
        dashes++
      }
    }
    g.frame()
  }
  return {mode:s.mode,stages:[...stages],arms:[...arms],attacks:[...attacks],dashes,score:s.score,hp:s.hearts,clock:s.clock}
}

test('project is an offline Phaser Canvas game with a separate HUD and editable toggles',()=>{
  assert.match(html,/<!--kite:phaser-->/)
  assert.match(source,/new Phaser\.Game\(/)
  assert.match(source,/class Hollow extends Phaser.Scene/)
  assert.match(source,/type:Phaser.CANVAS/)
  assert.doesNotMatch(source,/\b(fetch|WebSocket|XMLHttpRequest|localStorage|sessionStorage)\b|https?:\/\//)
  for(const tag of ['companion=false','rapid=false','ward=false'])assert.equal(html.split(tag).length,2)
})

test('new runs randomize spells, start fresh, and never roll the previous weapon twice',()=>{
  const g=hollow()
  g.click('play')
  const spells=new Set()
  let previous=g.get().run.weapon
  for(const seed of [1,200,750,1051,1307,1725,1891,2302,2480,3100,4403,4699,9001]){
    g.click('pause');g.click('quit')
    assert.equal(g.get().run.mode,'title')
    g.startRun(seed)
    const {run:s}=g.get()
    assert.notEqual(s.weapon,previous)
    assert.equal(s.hearts,6);assert.equal(s.score,0);assert.equal(s.room,1)
    assert.equal(s.wave,1);assert.equal(s.foes.length,3)
    spells.add(s.weapon);previous=s.weapon
  }
  assert.equal(spells.size,5)
})

test('spells shoot on their own and two fingers can dodge while steering',()=>{
  const g=hollow({touch:true,width:360,height:640})
  g.click('play')
  const p=g.get().run.hero
  g.advance(27)
  assert.ok(g.sounds.some(s=>s==='sweep'||s==='plasma'))
  const pad=g.nodes.field
  pad.emit('pointerdown',{pointerId:4,clientX:65,clientY:90,button:0})
  pad.emit('pointermove',{pointerId:4,clientX:125,clientY:90})
  pad.emit('pointerdown',{pointerId:5,clientX:210,clientY:90,button:0})
  assert.equal(g.get().stick.id,4)
  g.advance(4)
  const x=p.x
  g.nodes.dash.emit('pointerdown',{pointerId:5})
  g.frame()
  assert.ok(p.safe>0&&p.dash>0&&p.x>x+8)
  pad.emit('pointerup',{pointerId:5})
  assert.equal(g.get().stick.id,4)
  pad.emit('pointercancel',{pointerId:4})
  assert.equal(g.get().stick.id,null)
  assert.equal(g.nodes.stick.hidden,true)
  g.advance(6)
  g.tap(' ')
  g.frame()
  assert.equal(p.dash,0,'another dash needs to recharge')
  assert.equal(g.sounds.filter(x=>x==='dash').length,1)
  g.advance(38);g.tap(' ');g.frame()
  assert.ok(p.dash>0)
})

test('room edges stay solid, pillars stop the player and projectiles fly above them',()=>{
  const g=hollow()
  g.startRun(9831)
  const {run:s}=g.get(),h=s.hero,p=s.pillars[0],bounds=g.arena()
  g.slide(h,1,-500,500)
  assert.ok(h.x>=bounds.x&&h.y<=bounds.y+bounds.h)
  h.x=p.x-32;h.y=p.y
  for(let i=0;i<20;i++)g.slide(h,1,1,0)
  assert.ok(g.distance(h,p)>=h.r+p.r-.0001)
  g.shoot(h,0,s.weapon)
  const shot=s.shots.at(-1)
  g.advance(4)
  assert.ok(shot.x>p.x)
})

test('pause freezes combat, releases inputs and keeps the same encounter on a phone resize',()=>{
  const g=hollow()
  g.click('how');assert.equal(g.get().help,true)
  g.tap('Enter')
  const s=g.get().run
  g.key('w');g.advance(7)
  const check=()=>[s.clock,s.foes.length,s.foes[0].hp,s.hearts,s.score,s.hero.delay]
  for(const action of [()=>g.tap('p'),()=>g.env.emit('blur'),()=>g.visible(false),()=>{
    g.doc.hidden=true;g.doc.emit('visibilitychange')
  }]){
    action()
    assert.equal(s.mode,'pause')
    const before=check()
    assert.equal(g.get().held.size,0)
    g.advance(100)
    assert.deepEqual(check(),before)
    g.visible(true);g.doc.hidden=false;g.click('play')
    assert.equal(s.mode,'play')
  }
  const before=check()
  for(const [w,h] of [[360,640],[640,360],[420,323],[270,590]]){
    g.resize(w,h)
    const b=g.arena()
    assert.ok(s.hero.x>=b.x&&s.hero.x<=b.x+b.w&&s.hero.y>=b.y&&s.hero.y<=b.y+b.h)
    assert.deepEqual(check(),before)
  }
  g.key('d',true,{repeat:true})
  assert.equal(g.get().held.size,0)
})

test('parent-only score, photo and option messages are strictly validated',()=>{
  const g=hollow()
  const record=score=>({type:'kite-ember-record',score})
  const options={type:'kite-demo-prefs',flags:{companion:true,rapid:true,ward:true}}
  const photo={type:'kite-photo',id:'hollow'}
  for(const value of [record(44),options,photo])g.send(value,{})
  for(const score of [-1,1000000,'300',5.7,NaN])g.send(record(score))
  for(const id of [25,'a'.repeat(51)])g.send({...photo,id})
  g.send({...options,flags:{companion:1,rapid:'yes',ward:{}}})
  assert.equal(g.events.length,0)
  assert.equal(g.get().best,0)
  assert.ok(!g.get().companion&&!g.get().rapid&&!g.get().ward)
  g.send(record(500));g.send(record(100));g.send(options)
  assert.equal(g.get().best,500)
  assert.ok(g.get().companion&&g.get().rapid&&g.get().ward)
  g.click('play');g.advance(14)
  const elapsed=g.get().run.clock
  g.send(photo)
  assert.equal(g.events.length,1)
  assert.equal(g.events[0].blob.name,'field')
  assert.equal(g.events[0].blob.type,'image/png')
  assert.equal(g.get().run.clock,elapsed)
})

test('a shield blocks one attack, takes time to recharge and the companion shoots',()=>{
  const g=hollow()
  g.startRun(200)
  g.send({type:'kite-demo-prefs',flags:{ward:true,companion:true,rapid:true}})
  g.advance(21)
  const s=g.get().run,h=s.hero
  assert.ok(s.shots.some(q=>q.weapon===3))
  h.safe=0
  g.shoot(h,0,-1,0);g.frame()
  assert.equal(s.hearts,6);assert.ok(h.shield>5)
  h.safe=0
  g.shoot(h,0,-1,0);g.frame()
  assert.equal(s.hearts,5)
})

test('seeded five-room wins with only keyboard or touch actions, varied spells, loot and boss patterns',()=>{
  for(const touch of [false,true]){
    const g=hollow({width:touch?360:811,height:touch?640:524,touch,reduced:touch})
    const result=pilot(g,9831,true,touch)
    assert.deepEqual(result.stages,[1,2,3,4,5])
    assert.equal(result.mode,'won')
    assert.ok(result.attacks.length>=4)
    assert.ok(result.score>2000)
    assert.equal(g.get().run.gems.length,0)
    assert.ok(g.get().run.picked>50)
    assert.equal(g.events.length,1)
    assert.equal(g.events[0].type,'kite-ember-record')
    assert.equal(g.events[0].score,result.score)
    assert.equal(g.get().best,result.score)
    g.click('play')
    assert.equal(g.get().run.room,1)
    assert.equal(g.get().best,result.score)
  }
})

test('not dodging can cost the run and a worse score does not overwrite a better one',()=>{
  const g=hollow()
  g.send({type:'kite-ember-record',score:999999})
  const result=pilot(g,1,false)
  assert.equal(result.mode,'lost')
  assert.equal(g.get().run.hearts,0)
  assert.equal(g.events.length,0)
  g.click('quit')
  assert.equal(g.get().run.mode,'title')
})

test('after eight embers a dash sheds nearby fire and launches a ring exactly once',()=>{
  const g=hollow()
  g.startRun(9831)
  const {run:s}=g.get()
  const h=s.hero
  s.gems=Array.from({length:10},()=>({x:h.x,y:h.y,age:0,vx:0,vy:0}))
  g.frame()
  assert.equal(s.embers,8)
  assert.equal(s.picked,10)
  assert.equal(s.score,50)
  g.shoot({x:h.x+27,y:h.y},Math.PI,-1,60)
  g.tap(' ');g.frame()
  assert.equal(s.embers,0)
  assert.equal(s.shots.filter(q=>q.weapon===0).length,15)
  assert.equal(s.shots.filter(q=>q.weapon===-1).length,0)
  assert.equal(g.sounds.filter(v=>v==='burst').length,1)
  g.tap(' ');g.frame()
  assert.equal(g.sounds.filter(v=>v==='burst').length,1)
})

test('reward choices have distinct results and freeze the simulation until the next room',()=>{
  for(const take of [0,1]){
    const g=hollow()
    g.startRun(4511)
    const s=g.get().run,weapon=s.weapon
    for(let i=0;i<1200&&s.mode==='play';i++)g.frame()
    assert.equal(s.mode,'choice')
    const t=s.clock
    assert.equal(s.options.length,2)
    assert.equal(s.options[0].kind,'Weapon')
    assert.equal(s.options[1].kind,'Charm')
    assert.notEqual(s.options[0].index,weapon)
    g.advance(30);assert.equal(s.clock,t)
    const picked=s.options[take].index
    g.click(take?'right':'left')
    assert.equal(s.room,2)
    assert.equal(s.weapon,take?weapon:picked)
    assert.equal(s.history.length,take)
    assert.equal(s.mode,'play')
  }
})
