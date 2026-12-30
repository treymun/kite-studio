import {test} from 'node:test'
import assert from 'node:assert/strict'
import {game} from './star-player.mjs'

function start(options) {
  const g=game(options)
  assert.equal(g.nodes.routeName.textContent,'Stormbreak')
  g.click('start')
  assert.equal(g.state().trail.phase,'run')
  return g
}

function tap(g,key) {
  g.key(key)
  g.up(key)
}

test('the first Play launches Stormbreak, with original routes in the same chooser',()=>{
  const g=start({width:360,height:700})
  assert.equal(g.nodes.jump.hidden,false)
  assert.equal(g.nodes.dash.hidden,false)
  assert.equal(g.nodes.pulse.hidden,true)
  assert.equal(g.nodes.score.textContent,'♥♥♥')
  g.key('Escape')
  assert.match(g.nodes.guide.textContent,/Jump twice/)
  g.click('home')
  g.click('routeName')
  assert.equal(g.doc.activeElement,g.nodes.stormPlay)
  assert.equal(g.nodes.ridePlay.disabled,true)
  g.click('meadowPlay');g.click('start')
  assert.ok(!g.state().trail&&g.nodes.jump.hidden&&g.nodes.dash.hidden)
  assert.equal(g.state().clock,30)
  g.click('pause');g.click('home')
  assert.equal(g.key('j'),true)
  assert.ok(g.state().trail)
})

test('zero-size iframe recovery also starts a new platform run on Play before the first visible frame',()=>{
  const g=game({width:0,height:0,reduced:true})
  g.click('start')
  assert.equal(g.state().playing,false)
  g.env.innerWidth=811;g.env.innerHeight=524
  g.click('start')
  assert.equal(g.state().trail.hp,3)
  g.tick()
  assert.ok(g.draws()>500&&g.state().W>0)
})

test('run and jump across a pit with the camera following. The first wall blocks a late jump',()=>{
  const g=start(),s=g.state().trail
  g.key('ArrowRight');g.advance(900,30);tap(g,' ');g.advance(600,30)
  assert.ok(s.y< -20&&!s.ground)
  assert.ok(s.camX>0)
  g.up('ArrowRight');g.advance(330,30)
  assert.equal(s.ground.id,1)
  assert.equal(s.y,s.ground.y)
  assert.equal(s.hp,3)
  assert.ok(s.stars>=3)
  g.click('pause');g.click('restart')
  const f=g.state().trail
  g.key('ArrowRight');g.advance(1590,15)
  assert.ok(f.y>0)
  assert.equal(f.x,f.platforms[1].x-5)
  assert.equal(f.vx,0)
  g.advance(850,25)
  assert.equal(f.hp,2)
  assert.ok(f.x<150)
})

test('coyote time, one air jump, one air dash, a brief landing buffer and single-use keys',()=>{
  const g=start(),s=g.state().trail
  g.key('d')
  for(let i=0;i<110&&s.ground;i++)g.tick(16)
  assert.ok(!s.ground&&s.grace>0)
  g.up('d');g.tick(36);tap(g,'ArrowUp');g.tick(16)
  assert.ok(s.vy<0&&s.jumps===1)
  g.tick(160);g.key('ArrowUp',{repeat:true});g.tick()
  assert.equal(s.jumps,1)
  tap(g,'w');g.tick(16)
  assert.equal(s.jumps,2)
  const vy=s.vy
  tap(g,' ');g.tick(16)
  assert.ok(s.vy>vy)
  const x=s.x
  tap(g,'x');g.tick(135)
  assert.ok(s.dash>0&&s.x-x>42)
  const cooldown=s.dashDelay
  tap(g,'Shift')
  assert.equal(s.dashDelay,cooldown)
  assert.equal(g.nodes.dash.attrs['aria-disabled'],'true')
  for(let i=0;i<100&&!(s.y> -24&&s.vy>0);i++)g.tick(16)
  assert.equal(s.jumps,2)
  tap(g,' ');g.advance(120,10)
  assert.equal(s.jumps,1)
  assert.ok(s.vy<0)
})

test('multi-touch run, jump and dash are independent. Blur and changing the phone view freeze play',()=>{
  const g=start({width:360,height:700}),s=g.state().trail
  g.pointer('right','pointerdown',7)
  g.advance(560,20)
  g.pointer('jump','pointerdown',8)
  g.advance(200,20)
  assert.ok(s.x>123&&s.y<0)
  g.pointer('dash','pointerdown',9);g.tick(50)
  assert.ok(s.dash>0&&s.vx>300)
  g.pointer('right','pointercancel',7)
  g.env.emit('blur')
  const frozen=JSON.stringify(s)
  g.resize(1024,520)
  g.env.emit('message',{source:g.env.parent,data:{type:'kite-demo-prefs',flags:{aurora:true,scarf:true,extraStars:true}}})
  g.tick(123456)
  assert.equal(JSON.stringify(s),frozen)
  g.click('resume')
  g.advance(300,20)
  assert.ok(s.dash===0&&s.vx<100)
  assert.equal(g.state().aurora,true)
  assert.equal(g.state().scarf,true)
  assert.equal(g.state().extraStars,true)
})

test('a missed pit costs a heart. Losing three returns to the flag with a fresh attempt',()=>{
  const g=start(),s=g.state().trail
  g.key('ArrowRight')
  for(let n=0;n<360&&!g.state().paused;n++)g.tick(25)
  assert.equal(s.phase,'lost')
  assert.equal(s.hp,0)
  assert.equal(g.nodes.resume.textContent,'Retry from flag')
  g.click('resume')
  assert.equal(s.phase,'run')
  assert.equal(s.hp,3)
  assert.equal(s.ground,s.flags[0])
  assert.equal(g.state().paused,false)
  assert.ok(s.stars>0)
  g.click('pause');g.click('restart')
  assert.equal(g.state().trail.stars,0)
  assert.equal(g.state().trail.clock,0)
})

test('a horizontal lift carries the fox. A cracked bridge drops and reforms',()=>{
  const g=start({reduced:true}),s=g.state().trail
  const landOn=p=>Object.assign(s,{x:p.x+20,y:p.y,ground:p})
  const lift=s.platforms.find(p=>p.kind==='shuttle')
  landOn(lift);const x=s.x
  g.advance(500,20)
  assert.ok(Math.abs(s.x-x)>2)
  assert.ok(Math.abs(s.x-lift.x-20)<1e-6)
  const brittle=s.platforms.find(p=>p.kind==='break')
  landOn(brittle);g.advance(600,40)
  assert.ok(brittle.decay>0&&brittle.decay<.2)
  g.advance(200,40)
  assert.ok(brittle.gone>0&&!s.ground)
  g.advance(2900)
  assert.equal(brittle.gone,0)
  assert.equal(s.hp,2)
  assert.equal(s.dust.length,0)
})

test('dashing breaks a clockwork guard and bare contact removes one heart with a recovery window',()=>{
  for(const dash of [true,false]){
    const g=start(),s=g.state().trail
    const e=s.enemies[0],p=e.platform
    g.tick(20)
    Object.assign(s,{x:e.x-16,y:p.y,ground:p})
    g.key('ArrowRight')
    if(dash)g.click('dash')
    g.advance(200,20)
    assert.equal(e.dead,dash)
    assert.equal(s.hp,dash?3:2)
    if(!dash)assert.ok(s.hurt>0)
  }
})

// The long test only observes the level and sends real control inputs.
// It never changes a position, platform, damage value or encounter phase.
function playStorm(g,step,touch) {
  const s=g.state().trail
  const zones=new Set(),hits=new Set(),stages=new Set()
  let dir=0,retries=0
  function steer(next){
    if(dir===next)return
    if(dir){
      if(touch)g.pointer(dir>0?'right':'left','pointerup',7)
      else g.up(dir>0?'ArrowRight':'ArrowLeft')
    }
    dir=next
    if(dir){
      if(touch)g.pointer(dir>0?'right':'left','pointerdown',7)
      else g.key(dir>0?'ArrowRight':'ArrowLeft')
    }
  }
  const press=action=>touch?g.pointer(action,'pointerdown',9):tap(g,action==='jump'?' ':'x')
  steer(1)
  for(let i=0;g.state().playing&&i*step<160000;i++){
    if(g.state().paused){
      assert.equal(s.phase,'lost')
      retries++
      g.click('resume');steer(0);steer(1)
    }
    zones.add(s.zone)
    if(s.boss){
      const b=s.boss,mid=s.arena.x+133
      stages.add(b.phase);hits.add(b.hp)
      if(b.phase==='open'){
        const dx=b.x-s.x
        steer(Math.sign(dx))
        if(Math.abs(dx)<54)press('dash')
      }else if(b.phase==='strike'){
        steer(0)
        if(Math.abs(b.x-s.x)<70&&s.ground)press('jump')
      }else if(b.phase==='mark'||b.phase==='fire'){
        const goal=mid+(b.mark>mid?-51:52)
        steer(Math.abs(goal-s.x)<12?0:Math.sign(goal-s.x))
      }else steer(Math.abs(mid-s.x)<14?0:Math.sign(mid-s.x))
    }else{
      if(s.ground&&s.ground!==s.flags.at(-1)&&s.ground.x+s.ground.width-s.x<24)press('jump')
      if(s.ground&&s.dashDelay<=0&&s.enemies.some(e=>!e.dead&&Math.abs(e.y-s.y)<17&&e.x-s.x<30&&e.x>s.x))press('dash')
      if(!s.ground&&s.jumps<2&&s.vy>0&&s.enemies.some(e=>e.kind==='spike'&&e.x-s.x>2&&e.x-s.x<40))press('jump')
      if(!s.ground&&s.vy>140&&s.jumps<2&&s.y>s.lastFloor+32)press('jump')
    }
    g.tick(step)
    if(g.state().paused)steer(0)
  }
  assert.equal(s.phase,'won','The pilot should finish every act')
  assert.equal(g.state().playing,false)
  assert.deepEqual([...zones],[0,1,2])
  assert.deepEqual([...hits],[3,2,1,0])
  for(const name of ['mark','fire','wind','strike','open','won'])assert.ok(stages.has(name))
  assert.equal(s.flagsHit,s.flags.length-1)
  assert.ok(s.stars>=25&&retries<6)
  assert.equal(g.state().trailBest,s.clock)
  assert.equal(g.nodes.start.textContent,'PLAY AGAIN')
  assert.match(g.nodes.sub.textContent,/Sun Engine down/)
}

test('the personal best accepts only trusted, bounded milliseconds and keeps the fastest time',()=>{
  const g=game({width:320,height:700})
  const messages=[]
  g.env.parent.postMessage=data=>messages.push(data)
  function record(stormMs,source=g.env.parent,meadow=3){
    g.env.emit('message',{source,data:{type:'kite-fox-record',meadow,rush:8,stormMs}})
  }
  record(1,{})
  record(1,g.env.parent,'4')
  for(const time of [0,-1,1.2,'41000',null,true,undefined,Infinity,NaN,86400001])record(time)
  assert.equal(g.state().trailBest,0)
  record(86400000)
  assert.equal(g.state().trailBest,86400)
  record(71350);record(87100);record(undefined)
  assert.equal(g.state().trailBest,71.35)
  assert.match(g.nodes.sub.textContent,/Personal best.*1:11\.3/)
  g.click('routeName')
  assert.match(g.nodes.stormNote.textContent,/1:11\.3/)
  g.click('stormPlay');g.click('start')
  const run=g.state().trail
  record(1)
  assert.equal(g.state().trailBest,.001)
  assert.equal(g.state().trail,run)
  assert.equal(run.ghost,null)
  g.click('pause');g.click('home')
  assert.equal(g.nodes.ghost.hidden,true)
  assert.equal(messages.length,0)
})

test('a saved time coexists with existing scores and an unfinished run sends no update',()=>{
  const g=game(),messages=[]
  g.env.parent.postMessage=(data,to)=>messages.push([{...data},to])
  const data={type:'kite-fox-record',meadow:42,rush:61,unlocked:true,ride:26,stormMs:72017}
  g.env.emit('message',{source:g.env.parent,data})
  g.click('start');g.advance(2200);g.click('pause');g.click('home')
  assert.deepEqual(messages,[])
  g.click('next');g.click('start');g.tick(30000)
  assert.deepEqual(messages,[[data,'*']])
})

test('complete the three acts and beat the boss through keyboard and touch without affecting other game records',()=>{
  for(const [width,height,step,touch] of [[811,524,33,false],[360,700,50,true]]){
    const g=start({width,height,reduced:touch,flags:touch?['scarf','aurora']:['sunset']})
    const messages=[]
    g.env.parent.postMessage=(m,to)=>messages.push([{...m},to])
    assert.equal(g.nodes.ghost.hidden,true)
    assert.equal(g.state().trail.ghost,null)
    playStorm(g,step,touch)
    const stormMs=Math.round(g.state().trailBest*1000)
    assert.deepEqual(messages,[[{type:'kite-fox-record',meadow:0,rush:0,stormMs},'*']])
    const reopened=game()
    reopened.env.emit('message',{source:reopened.env.parent,data:messages[0][0]})
    assert.equal(reopened.state().trailBest,stormMs/1000)
    assert.equal(reopened.nodes.ghost.hidden,true)
    reopened.click('start')
    assert.equal(reopened.state().trail.ghost,null)
    assert.equal(g.nodes.ghost.hidden,false)
    assert.match(g.nodes.ghost.textContent,/Race my ghost/)
    g.click('ghost')
    assert.equal(g.nodes.ghost.attrs['aria-pressed'],'true')
    g.click('start')
    const replay=g.state().trail
    assert.ok(replay.ghost.frames.length>500)
    assert.equal(replay.ghost.time,g.state().trailBest)
    assert.equal(replay.record.frames.length,0)
    g.advance(2900,50)
    assert.ok(replay.cursor>50)
    assert.equal(g.nodes.time.attrs.role,'timer')
    assert.equal(replay.x,38)
    assert.equal(replay.hp,3)
    assert.ok(replay.ghost.frames[replay.cursor].x>180)
    const old=replay.cursor
    g.click('pause');g.tick(9500)
    assert.equal(replay.cursor,old)
    g.click('home');g.click('next')
    assert.equal(g.nodes.ghost.hidden,true)
    g.click('prior')
    assert.equal(g.nodes.ghost.hidden,false)
    g.click('ghost');g.click('start')
    assert.equal(g.state().trail.ghost,null)
    assert.equal(g.nodes.time.attrs.role,'status')
    assert.equal(messages.length,1)
    assert.deepEqual([...g.state().records],[0,0])
    assert.equal(g.state().rideUnlocked,false)
  }
})
