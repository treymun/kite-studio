import {test} from 'node:test'
import assert from 'node:assert/strict'
import {game as starcatcher,html} from './star-player.mjs'

// Legacy route tests start in Moon meadow. The default route is exercised
// independently, including the first Play action, in star-storm.test.mjs.
function game(options){
  const g=starcatcher(options)
  g.click('next')
  g.tick()
  return g
}

test('Starcatcher remains an inline game with all four Studio toggles',()=>{
  for(const f of ['sunset','extraStars','scarf','aurora'])assert.equal(html.split(f+'=false').length,2)
  assert.match(html,/STARCATCHER/)
  assert.doesNotMatch(html,/\b(?:fetch|WebSocket|localStorage|sessionStorage|navigator\.|XMLHttpRequest|AudioContext)\b/)
  assert.doesNotMatch(html,/<(?:link|img|script[^>]+src=)|https?:\/\//i)
})

test('all three scenes render in desktop, mobile and compact layouts',()=>{
  for(const flags of [[],['sunset'],['aurora'],['aurora','scarf','sunset','extraStars']]){
    for(const [width,height] of [[740,550],[320,760],[1040,390],[200,175]]){
      const g=game({width,height,flags})
      assert.equal(g.state().moon[2]===0,flags.includes('sunset')&&!flags.includes('aurora'))
      assert.equal(g.nodes.start.hidden,false)
      assert.ok(g.draws()>100)
      g.click('start')
      g.catchStar()
      assert.equal(g.state().points,1)
      g.tick(30000)
      assert.equal(g.state().playing,false)
      assert.equal(g.nodes.start.textContent,'PLAY AGAIN')
      assert.ok(g.state().best>0)
      assert.ok(g.state().motes.length>0)
    }
  }
})

test('an initially collapsed preview paints at first layout without a second resize event',()=>{
  for(const [width,height] of [[0,0],[811,0],[0,524]]){
    const g=game({width,height,reduced:true})
    const initial=g.draws()
    g.advance(800)
    assert.equal(g.draws(),initial)
    // Reproduce a WebView assigning its iframe dimensions without notifying
    // the child frame. Do not call the harness resize helper here.
    g.env.innerWidth=811;g.env.innerHeight=524
    g.tick()
    assert.ok(g.state().W>0&&g.state().H>0)
    assert.ok(g.draws()>initial)
    const painted=g.draws()
    g.advance(200)
    assert.equal(g.draws(),painted)
    g.click('start');g.tick()
    assert.equal(g.state().playing,true)
    assert.ok(g.state().stars.length)
  }
})

test('Play and Resume can arrive before the first frame after a hidden layout',()=>{
  const g=game({width:0,height:0})
  g.click('start')
  assert.equal(g.state().playing,false)
  g.env.innerWidth=811;g.env.innerHeight=524
  g.click('start')
  assert.ok(g.state().playing)
  g.advance(1300)
  const clock=g.state().clock
  g.resize(0,0);g.tick(5000)
  assert.equal(g.state().paused,true)
  g.env.innerWidth=320;g.env.innerHeight=700
  g.click('resume')
  assert.equal(g.state().paused,false)
  assert.equal(g.state().clock,clock)
  assert.ok(g.state().W<g.state().H)
})

test('pause freezes play, score, motion, and timing, without a jump on resume',()=>{
  const g=game()
  g.click('start');g.advance(4500);g.key('ArrowRight');g.tick()
  g.click('pause')
  assert.equal(g.doc.activeElement,g.nodes.resume)
  assert.equal(g.nodes.veil.hidden,false)
  const frozen=JSON.stringify(g.state())
  g.tick(123000);g.key('ArrowLeft');g.pointer('sky','pointerdown',1,250);g.tick(4000)
  assert.equal(JSON.stringify(g.state()),frozen)
  g.click('resume');g.tick(200)
  assert.equal(g.state().paused,false)
  assert.ok(Math.abs(g.state().clock-25.26)<1e-6)
  assert.equal(g.state().x,JSON.parse(frozen).x)
  assert.equal(g.doc.activeElement,g.nodes.sky)
  g.advance(25260)
  assert.equal(g.state().playing,false)
  assert.equal(g.nodes.hud.hidden,true)
})

test('restart and title controls clear stale input, urgency, effects and unfinished scores',()=>{
  const g=game()
  g.click('start');g.advance(25050);g.catchStar();g.key('p')
  assert.ok(g.nodes.time.classList.has('urgent'))
  g.click('restart')
  assert.equal(g.state().clock,30)
  assert.equal(g.state().x,g.state().W/2)
  for(const k of ['points','streak','best','flash'])assert.equal(g.state()[k],0)
  for(const k of ['stars','motes','balloons'])assert.equal(g.state()[k].length,0)
  assert.equal(g.nodes.time.classList.has('urgent'),false)
  assert.equal(g.nodes.track.style.transform,'scaleX(1)')
  assert.equal(g.nodes.veil.hidden,true)
  g.catchStar();g.tick(30000);const high=g.state().best
  g.click('start');g.key('p');g.click('home')
  assert.equal(g.nodes.start.textContent,'PLAY')
  assert.equal(g.nodes.start.attrs['aria-label'],'Play Starcatcher')
  assert.equal(g.nodes.veil.hidden,true)
  assert.equal(g.nodes.pad.hidden,true)
  assert.equal(g.state().best,high)
  assert.equal(g.state().playing,false)
})

test('keyboard supports arrows, A/D, pause keys, focus navigation, escape, R restart and native buttons',()=>{
  const g=game()
  assert.ok(g.key('Enter'))
  const middle=g.state().x
  g.key('D');g.tick(100);g.up('D')
  assert.ok(g.state().x>middle)
  g.key('ArrowLeft');g.tick(200);g.up('ArrowLeft')
  assert.ok(g.state().x<middle)
  g.key('Escape');assert.ok(g.state().paused)
  g.key('p',{repeat:true});assert.ok(g.state().paused)
  g.key('Tab');assert.equal(g.doc.activeElement,g.nodes.restart)
  g.key('Tab',{shiftKey:true});assert.equal(g.doc.activeElement,g.nodes.resume)
  assert.equal(g.key('Enter'),false,'Native focused buttons handle Enter')
  g.key('p');assert.equal(g.state().paused,false)
  g.key(' ');assert.ok(g.state().paused)
  g.key('r');assert.equal(g.state().clock,30)
  g.tick(150);g.key('p',{ctrlKey:true});assert.equal(g.state().paused,false)
  g.key('a');g.tick(160);g.up('a')
  assert.equal(g.state().dirFace,-1)
})

test('backgrounding, focus loss and a hidden viewport pause safely',()=>{
  const g=game()
  g.click('start');g.advance(2120);g.hide(true)
  const clock=g.state().clock
  g.tick(100000);g.click('resume');assert.ok(g.state().paused)
  g.hide(false);g.tick();assert.equal(g.state().clock,clock)
  g.click('resume');g.tick(100);g.env.emit('blur')
  assert.ok(g.state().paused)
  g.click('resume');g.resize(0,0);g.tick(5000)
  assert.ok(g.state().paused)
  g.resize(400,480);g.click('resume')
  assert.ok(g.state().playing&&!g.state().paused)
  assert.ok(Math.abs(g.state().clock-(clock-.1))<1e-7)
})

test('multi-touch, canceled capture, short tap, drag ownership and edge limits',()=>{
  const g=game();g.click('start')
  const center=g.state().x
  g.pointer('left','pointerdown',1);g.pointer('left','pointerup',1);g.tick(150)
  assert.ok(g.state().x<center,'Short tap moves one step')
  g.pointer('right','pointerdown',2);g.pointer('left','pointerdown',3);g.tick(120)
  assert.ok(g.nodes.left.classList.has('pressed'))
  g.pointer('left','pointercancel',3);g.tick(160)
  assert.ok(g.nodes.right.classList.has('pressed'))
  g.pointer('right','lostpointercapture',2);g.tick(50)
  assert.equal(g.nodes.right.classList.has('pressed'),false)
  g.pointer('sky','pointerdown',4,900);g.pointer('sky','pointermove',5,0);g.tick(1200)
  const right=g.state().W-10*g.state().unit
  assert.equal(g.state().x,right)
  g.pointer('sky','pointermove',4,0);g.pointer('sky','pointercancel',4)
  g.tick(50);assert.equal(g.state().x,right)
  g.pointer('sky','pointerdown',6,-1);g.pointer('sky','pointerup',6);g.tick(2000)
  assert.equal(g.state().x,10*g.state().unit)
})

test('resize preserves star position, vertical speed, user position and drop sequence',()=>{
  const a=game(), b=game()
  for(const g of [a,b]){g.click('start');g.tick(120);g.key('d');g.tick(100);g.up('d')}
  const before=a.state(),star={...before.stars[0]}
  a.resize(300,750)
  const next=a.state()
  const near=(u,v)=>assert.ok(Math.abs(u-v)<1e-6)
  near(star.x/before.W,next.stars[0].x/next.W)
  near(star.y/before.H,next.stars[0].y/next.H)
  near(star.v/before.H,next.stars[0].v/next.H)
  near(before.x/before.W,next.x/next.W)
  a.resize(740,550)
  a.advance(920);b.advance(920)
  near(a.state().stars[1].x,b.state().stars[1].x)
})

test('slow devices still catch stars and see exactly 30 seconds of play',()=>{
  const a=game(), b=game()
  for(const g of [a,b]){
    g.click('start')
    const {stars,x,lawn}=g.state()
    stars.push({x,y:lawn-80,v:115})
  }
  a.tick(1000);b.advance(1000,10)
  assert.equal(a.state().points,1);assert.equal(b.state().points,1)
  a.tick(28975);b.advance(28975,125)
  assert.ok(a.state().playing&&b.state().playing)
  a.tick(25);b.tick(25)
  assert.equal(a.state().playing,false)
  assert.equal(b.state().playing,false)
  assert.equal(a.state().points,b.state().points)
})

test('streak resets only on a miss, respects collisions and keeps the longest run',()=>{
  const g=game();g.click('start')
  for(let i=0;i<5;i++)g.catchStar()
  assert.equal(g.state().points,5)
  assert.equal(g.state().roundBest,5)
  assert.equal(g.nodes.run.hidden,false)
  const {stars,lawn}=g.state();stars.push({x:0,y:lawn-1,v:100})
  g.tick(50)
  assert.equal(g.state().streak,0)
  assert.equal(g.nodes.run.hidden,true)
  g.catchStar();assert.equal(g.state().roundBest,5)
})

test('more stars increases the drop rate, reduced movement suppresses effects and needless redraws',()=>{
  const normal=game(),more=game({flags:['extraStars'],reduced:true})
  const before=more.draws();more.tick(5000);assert.equal(more.draws(),before)
  for(const g of [normal,more]){g.click('start');g.advance(1100)}
  assert.ok(more.state().stars.length>normal.state().stars.length)
  more.catchStar()
  assert.equal(more.state().motes.length,0)
  assert.equal(more.state().balloons.length,0)
  more.motion(false);more.catchStar();assert.ok(more.state().motes.length)
  more.motion(true);assert.equal(more.state().motes.length,0)
  more.tick(30000);assert.equal(more.state().motes.length,0)
})

test('only trusted parent preferences retheme in place without replacing a paused round or record',()=>{
  const g=game()
  const prefs=(flags,source=g.env.parent,type='kite-demo-prefs')=>g.env.emit('message',{source,data:{type,flags}})
  prefs({aurora:true},{})
  prefs({sunset:true},g.env.parent,'unrelated')
  prefs({sunset:1,aurora:'true'})
  assert.ok(!g.state().aurora&&!g.state().sunset)
  g.click('start');g.catchStar();g.tick(30000)
  const best=g.state().best
  g.click('start');g.catchStar();g.tick(500)
  const saved=g.state()
  g.resize(0,0);g.tick(50000)
  prefs({sunset:true,scarf:true,extraStars:true});g.click('resume')
  assert.ok(g.state().paused)
  g.resize(320,720);g.tick()
  const a=g.state()
  assert.ok(a.playing&&a.paused&&a.sunset&&a.scarf&&a.extraStars)
  assert.equal(a.moon[2],0)
  assert.equal(a.points,saved.points)
  assert.equal(a.stars.length,saved.stars.length)
  assert.equal(a.best,best);assert.equal(a.clock,saved.clock)
  g.click('resume')
  prefs({aurora:true,extraStars:false})
  assert.ok(g.doc.body.classList.has('north'))
  assert.ok(g.state().moon[2]>0&&!g.state().extraStars&&g.state().scarf)
  g.tick(100)
  assert.ok(Math.abs(g.state().clock-saved.clock+.1)<1e-7)
})

test('pulse sweeps a cluster, preserves its cooldown through pause, and works by touch',()=>{
  const g=game();g.click('start')
  const {x,lawn,stars}=g.state()
  stars.push({x:x-50,y:lawn-32,v:1},{x:x+52,y:lawn-29,v:1,kind:'blue'})
  assert.ok(g.key('ArrowUp'));g.tick(330)
  assert.equal(g.state().points,5,'gold, blue and one sweep bonus')
  assert.equal(g.state().caught,2)
  assert.equal(g.state().bonus,1)
  const charge=g.state().cooldown
  assert.ok(charge>2&&g.nodes.pulse.classList.has('charging'))
  g.key('x');assert.equal(g.state().cooldown,charge)
  g.key('p');g.tick(18000);assert.equal(g.state().cooldown,charge)
  g.key('p');g.advance(2400)
  assert.equal(g.state().cooldown,0)
  g.pointer('pulse','pointerdown',17)
  assert.ok(g.state().wave&&g.state().cooldown>0)
  g.click('pause');g.click('restart')
  assert.equal(g.state().cooldown,0);assert.equal(g.state().wave,null)
  assert.ok(!g.nodes.pulse.classList.has('charging'))
})

test('route selection, storm hazards, close pulse deflection and separate personal scores',()=>{
  const g=game()
  g.click('next');assert.ok(g.state().storm)
  g.click('start');g.catchStar();g.catchStar();g.catchStar()
  const impact=()=>{
    const {stars,x,lawn}=g.state()
    stars.push({x,y:lawn-12,v:10,kind:'meteor'})
    g.tick(18)
  }
  impact()
  assert.equal(g.state().points,1)
  assert.equal(g.state().streak,0)
  assert.ok(g.state().hurt>0)
  g.key('w')
  const {stars,x,lawn,unit}=g.state()
  stars.push({x,y:lawn-12*unit,v:5,kind:'meteor'})
  g.tick(18)
  assert.equal(g.state().points,6);assert.equal(g.state().meteors,1)
  assert.equal(g.state().caught,3,'meteors do not count toward the chart')
  g.advance(2500)
  assert.ok(g.state().stars.some(s=>s.kind==='meteor'))
  g.tick(30000)
  const first=g.state().best
  g.click('prior');assert.ok(!g.state().storm);assert.equal(g.state().best,0)
  g.key('ArrowDown');assert.equal(g.state().best,first)
})

test('constellations award double points after 18 catches, even with reduced motion',()=>{
  const g=game({reduced:true});g.click('start')
  for(let i=0;i<18;i++)g.catchStar()
  assert.equal(g.state().points,18);assert.equal(g.nodes.progress.textContent,'Sky lit!')
  g.catchStar()
  assert.equal(g.state().points,20)
  assert.deepEqual([g.state().balloons.length,g.state().motes.length],[0,0])
  g.click('pulse');g.tick(90)
  assert.ok(g.state().wave)
  g.key('p');g.click('home')
  assert.ok(!g.state().playing&&!g.state().wave&&!g.state().caught)
})

test('meteor fireworks reward timing, preserve a paused flight and reset cleanly',()=>{
  for(const close of [true,false])for(const reduced of [true,false]){
    const g=game({reduced})
    g.click('next');g.click('start');g.tick(50)
    const {x,lawn,unit,stars}=g.state()
    stars.push({x,y:lawn-(close?12:40)*unit,v:0,kind:'meteor'})
    g.key('ArrowUp');g.advance(370,16)
    assert.equal(g.state().meteors,1)
    const sparks=()=>g.state().stars.filter(s=>s.kind==='spark')
    assert.equal(sparks().length,0)
    g.click('pause');g.advance(5000)
    assert.equal(sparks().length,0)
    g.resize(320,700);g.click('resume');g.advance(530,16)
    assert.equal(sparks().length,close?3:2)
    assert.ok(sparks().every(s=>s.x>0&&s.x<g.state().W&&s.y>0&&s.y<g.state().lawn))
    g.click('pause');g.click('restart');g.advance(900)
    assert.equal(sparks().length,0)
  }
})

test('a sky fox collects nearby stars after the chart is complete and retains its route crown',()=>{
  const g=game();g.click('start')
  for(let i=0;i<18;i++)g.catchStar()
  assert.ok(g.state().kit)
  g.advance(1050)
  const {kit,x,unit,stars}=g.state()
  assert.ok(Math.abs(x-kit.x)>11*unit)
  stars.push({x:kit.x,y:kit.y,v:1,kind:'blue'})
  g.tick(35)
  assert.equal(g.state().points,24)
  g.tick(30000)
  assert.ok(g.state().kit&&g.state().crowns[0])
  assert.match(g.nodes.sub.textContent,/Crown earned/)
  g.click('next')
  assert.ok(!g.state().kit&&!g.state().crowns[1])
  g.click('prior');assert.ok(g.state().kit)
  g.click('start');assert.equal(g.state().kit,null)
})

test('only complete rounds send the two scores, and only a parent can merge bounded integer records',()=>{
  const g=game(),messages=[]
  g.env.parent.postMessage=(data,to)=>messages.push([JSON.parse(JSON.stringify(data)),to])
  const send=(meadow,rush,source=g.env.parent)=>g.env.emit('message',{source,data:{type:'kite-fox-record',meadow,rush}})
  for(const value of ['15',null,-1,100001,Infinity,NaN,15.1,undefined]){
    send(value,4);send(4,value)
  }
  send(3,4,{})
  assert.deepEqual([...g.state().records],[0,0])
  send(35,99);send(1,20)
  assert.equal(g.state().best,35)
  g.click('next');assert.equal(g.state().best,99)
  g.click('start');g.catchStar()
  send(70,100000)
  assert.equal(g.state().points,1)
  assert.equal(g.state().best,100000)
  g.key('p');g.click('restart')
  assert.equal(messages.length,0)
  g.tick(30000)
  assert.deepEqual(messages,[[{type:'kite-fox-record',meadow:70,rush:100000},'*']])
  send(100,50)
  assert.deepEqual([...g.state().records],[100,100000])
  assert.equal(messages.length,1,'No score update echo')
})

function win(g){
  g.click('start')
  for(let i=0;i<18;i++)g.catchStar()
  assert.equal(g.nodes.ride.hidden,true)
  g.tick(30000)
  assert.equal(g.nodes.ride.hidden,false)
}

test('only a completed chart unlocks Sky ride, keeping both standard routes and Play again',()=>{
  const g=game()
  assert.ok(g.nodes.ride.hidden)
  g.click('ride');assert.ok(!g.state().playing)
  g.click('start');g.tick(30000)
  assert.ok(g.nodes.ride.hidden)
  assert.equal(g.key('f'),false)
  win(g)
  assert.equal(g.nodes.start.hidden,false)
  assert.equal(g.nodes.route.hidden,false)
  g.click('next')
  assert.equal(g.nodes.ride.hidden,true)
  assert.ok(g.state().storm)
  win(g);g.click('start')
  assert.equal(g.state().flight,null)
  assert.equal(g.nodes.ride.hidden,true)
  assert.equal(g.state().clock,30)
  assert.equal(g.state().caught,0)
})

test('all five sky ribbons are reachable by drag on every sky, even in reduced motion and slow frames',()=>{
  for(const [width,height,flags,reduced] of [[740,550,[],false],[320,760,['sunset','scarf'],true],[1000,420,['aurora'],false],[200,175,['aurora','extraStars'],true]]){
    const g=game({width,height,flags,reduced})
    if(reduced)g.click('next')
    const sent=[]
    g.env.parent.postMessage=(data,to)=>sent.push({...data,to})
    win(g)
    const normal=g.state()
    g.click('ride')
    assert.ok(g.nodes.pulse.hidden&&g.nodes.start.hidden&&g.nodes.route.hidden)
    assert.equal(g.nodes.left.textContent,'↑')
    assert.equal(g.nodes.right.textContent,'↓')
    assert.equal(g.nodes.track.style.transform,'scaleX(1)')
    assert.equal(g.nodes.time.textContent,'20s')
    g.pointer('sky','pointerdown',1)
    let elapsed=0
    for(const row of g.state().flight.rows)for(const light of row){
      g.pointer('sky','pointermove',1,0,0,height*light.y)
      const ms=Math.round(light.at*1000)
      g.tick(ms-elapsed);elapsed=ms
      assert.ok(light.hit)
      if(reduced)assert.equal(g.state().motes.length,0)
    }
    assert.equal(g.state().flight.tally,30)
    assert.equal(g.state().flight.perfect,5)
    assert.equal(g.nodes.score.textContent,'30 / 30')
    g.tick(19990-elapsed);assert.ok(g.state().playing)
    g.tick(10)
    assert.equal(g.state().flight,null)
    assert.equal(g.state().rideBest,30)
    assert.deepEqual([...g.state().records],[...normal.records])
    assert.equal(g.state().points,normal.points)
    assert.ok(g.state().kit)
    assert.equal(g.nodes.start.textContent,'PLAY AGAIN')
    assert.equal(g.nodes.ride.hidden,false)
    assert.match(g.nodes.sub.textContent,/Perfect flight!/)
    assert.equal(sent.length,2)
    assert.deepEqual(sent[1],{...sent[0],ride:30})
    g.click('start');g.key('w')
    assert.ok(!g.nodes.pulse.hidden&&g.state().wave)
    assert.equal(g.nodes.left.textContent,'←')
    assert.equal(g.nodes.right.textContent,'→')
  }
})

test('ride input, pause, visibility, retheme, resize and restart preserve the right session',()=>{
  const g=game()
  win(g)
  const high=g.state().best
  assert.ok(g.key('F'))
  assert.ok(g.key('w'));g.tick(120);g.up('w')
  assert.ok(g.state().flight.y<.5&&!g.state().wave)
  g.key('ArrowDown');g.tick(300);g.up('ArrowDown')
  assert.ok(g.state().flight.y>.5)
  g.pointer('left','pointerdown',11);g.tick(100)
  assert.ok(g.nodes.left.classList.has('pressed'))
  g.pointer('left','pointercancel',11)
  g.tick(270)
  const y=g.state().flight.y
  g.pointer('sky','pointerdown',2,100,0,1)
  g.pointer('sky','pointermove',3,100,0,500)
  assert.ok(g.state().flight.aim<y)
  g.pointer('sky','pointercancel',2)
  assert.equal(g.state().flight.aim,y)
  const clock=g.state().clock
  g.resize(0,0);g.tick(8000)
  assert.ok(g.state().paused)
  assert.match(g.nodes.guide.textContent,/ribbon/)
  g.env.emit('message',{source:g.env.parent,data:{type:'kite-demo-prefs',flags:{aurora:true}}})
  g.resize(400,770);g.tick()
  assert.ok(g.state().aurora)
  assert.equal(g.state().clock,clock)
  assert.equal(g.state().flight.y,y)
  g.hide(true);g.click('resume')
  assert.equal(g.state().paused,true)
  g.hide(false);g.click('resume');g.tick(100)
  assert.ok(Math.abs(clock-g.state().clock-.1)<1e-6)
  g.key('p');g.key('r')
  assert.equal(g.state().clock,20)
  assert.equal(g.state().flight.tally,0)
  g.advance(4000);assert.ok(g.state().flight.tally>0)
  g.key('p');g.click('home')
  assert.equal(g.state().flight,null)
  assert.ok(g.nodes.ride.hidden&&g.state().kit)
  assert.equal(g.state().rideBest,0)
  assert.equal(g.state().best,high)
})

test('ride record merges only bounded values from a valid parent score message',()=>{
  const g=game()
  const merge=(ride,source=g.env.parent,meadow=0)=>g.env.emit('message',{source,data:{type:'kite-fox-record',ride,meadow,rush:0}})
  for(const value of [undefined,'14',-1,8.2,31,100001,null])merge(value)
  merge(20,{});merge(20,g.env.parent,1.5)
  assert.equal(g.state().rideBest,0)
  merge(23);merge(9)
  assert.equal(g.state().rideBest,23)
  assert.equal(g.nodes.ride.hidden,true)
})

test('the carousel adds Sky ride after a complete chart, including before the first flight',()=>{
  const g=game(),messages=[]
  g.env.parent.postMessage=data=>messages.push({...data})
  g.click('start')
  for(let i=0;i<18;i++)g.catchStar()
  g.click('pause');g.click('home')
  assert.equal(messages.length,0)
  assert.equal(g.key('f'),false)
  g.click('prior')
  assert.equal(g.nodes.routeName.textContent,'Stormbreak')
  g.click('prior')
  assert.equal(g.nodes.routeName.textContent,'Star dragon')
  g.click('prior')
  assert.equal(g.nodes.routeName.textContent,'Meteor rush')
  g.click('next')
  assert.equal(g.nodes.routeName.textContent,'Star dragon')
  g.click('next')
  assert.equal(g.nodes.routeName.textContent,'Stormbreak')
  g.click('next')
  assert.equal(g.nodes.routeName.textContent,'Moon meadow')
  win(g)
  assert.equal(messages.length,1)
  assert.equal(messages[0].unlocked,true)
  assert.equal(messages[0].ride,undefined)
  assert.equal(g.nodes.ride.hidden,false)
  const returning=starcatcher({width:320,height:700,reduced:true})
  returning.env.emit('message',{source:returning.env.parent,data:messages[0]})
  assert.equal(returning.nodes.routeName.textContent,'Stormbreak')
  assert.match(returning.nodes.prior.attrs['aria-label'],/Sky ride/)
  returning.click('prior');returning.tick()
  assert.equal(returning.nodes.routeName.textContent,'Sky ride')
  assert.match(returning.nodes.hint.innerHTML,/Fly or drag/)
  assert.equal(returning.nodes.ride.hidden,true)
  returning.click('start')
  assert.equal(returning.state().clock,20)
  assert.ok(returning.state().flight)
  assert.equal(returning.state().caught,0)
  returning.click('pause');returning.click('home')
  assert.equal(returning.nodes.routeName.textContent,'Sky ride')
  assert.equal(returning.nodes.start.attrs['aria-label'],'Play Sky ride')
  returning.click('start');returning.tick(20000)
  assert.equal(returning.state().flight,null)
  assert.equal(returning.nodes.start.textContent,'PLAY AGAIN')
  assert.equal(returning.nodes.ride.hidden,true)
  assert.ok(!returning.nodes.actions.classList.has('reward'))
  assert.deepEqual([...returning.state().records],[messages[0].meadow,messages[0].rush])
  returning.click('start')
  assert.equal(returning.state().clock,20)
  returning.click('pause');returning.click('home')
  returning.click('next')
  assert.equal(returning.nodes.routeName.textContent,'Stormbreak')
  returning.click('next')
  assert.equal(returning.nodes.routeName.textContent,'Moon meadow')
  returning.click('next')
  assert.equal(returning.nodes.routeName.textContent,'Meteor rush')
  returning.click('prior')
  assert.equal(returning.nodes.routeName.textContent,'Moon meadow')
  returning.click('start')
  assert.equal(returning.state().flight,null)
  assert.equal(returning.state().clock,30)
})

test('the first meadow catch removes the gentle opening hint early',()=>{
  const g=game()
  g.click('start')
  assert.equal(g.nodes.run.hidden,false)
  assert.match(g.nodes.run.textContent,/under a star/i)
  g.catchStar()
  assert.equal(g.nodes.run.hidden,true)
  g.click('pause');g.click('restart');g.advance(5500)
  assert.equal(g.nodes.run.hidden,true)
})

test('early hints explain Pulse in each route and disappear when the button is used',()=>{
  for(const storm of [false,true]){
    const g=game({width:360,height:700})
    if(storm)g.click('next')
    g.click('start');g.advance(3300)
    assert.equal(g.nodes.run.hidden,false)
    assert.match(g.nodes.run.textContent,storm?/red meteor/:/reach farther/)
    g.click('pulse')
    assert.equal(g.nodes.run.hidden,true)
    assert.ok(g.state().wave)
  }
})

test('the route list works with touch and keyboard, and explains the locked Sky ride',()=>{
  const g=game({width:320,height:700,reduced:true})
  const {nodes:n,doc}=g
  g.click('routeName')
  assert.equal(n.routes.hidden,false)
  assert.equal(n.routeName.attrs['aria-expanded'],'true')
  assert.equal(doc.activeElement,n.meadowPlay)
  assert.equal(n.ridePlay.disabled,true)
  assert.match(n.rideNote.textContent,/18 stars/)
  g.click('ridePlay')
  assert.equal(n.routes.hidden,false)
  assert.equal(g.key('ArrowUp'),true)
  assert.equal(doc.activeElement,n.stormPlay)
  g.key('ArrowUp')
  assert.equal(doc.activeElement,n.dragonPlay)
  g.key('Tab');assert.equal(doc.activeElement,n.return)
  g.key('Tab');assert.equal(doc.activeElement,n.stormPlay)
  g.key('Tab',{shiftKey:true});assert.equal(doc.activeElement,n.return)
  g.key('Escape')
  assert.equal(doc.activeElement,n.routeName)
  assert.equal(n.routes.hidden,true)
  g.key('ArrowRight')
  assert.equal(n.routeName.textContent,'Meteor rush')
  g.click('next')
  assert.equal(n.routeName.textContent,'Star dragon')
  g.click('routeName')
  assert.equal(doc.activeElement,n.dragonPlay)
  g.click('dragonPlay')
  assert.equal(n.routeName.attrs['aria-expanded'],'false')
  assert.equal(doc.activeElement,n.start)
  assert.match(n.hint.innerHTML,/star.*blue light/)
  assert.equal(g.state().playing,false)
  g.click('start')
  assert.equal(g.state().dragon.phase,'seek')
  assert.equal(g.key('g'),false)
  g.click('pause');g.click('home')
  g.env.emit('message',{source:g.env.parent,data:{type:'kite-fox-record',meadow:18,rush:0,unlocked:true}})
  g.click('routeName')
  assert.equal(n.ridePlay.disabled,false)
  g.click('ridePlay')
  assert.equal(n.routeName.textContent,'Sky ride')
  g.click('start')
  assert.ok(g.state().flight)
  assert.equal(g.state().dragon,null)
})

test('the dragon shortcut in the chooser opens a fresh walkthrough after leaving midway',()=>{
  const g=game()
  for(let i=0;i<2;i++){
    g.click('routeName')
    assert.equal(g.key('f'),false)
    assert.equal(g.key('g'),true)
    assert.ok(g.nodes.routes.hidden)
    assert.equal(g.state().dragon.phase,'seek')
    assert.equal(g.nodes.progress.attrs['aria-label'],'Catch the gold star')
    assert.match(g.nodes.pulse.attrs['aria-label'],/Move/)
    assert.match(g.nodes.time.attrs['aria-label'],/perfect throws/)
    g.key('Escape');g.click('home')
    assert.equal(g.state().dragonBest,-1)
  }
})

test('Star dragon waits indefinitely, teaches each step, and rewards a throw from inside the light',()=>{
  const g=game()
  assert.equal(g.key('G'),true)
  g.advance(75_000,2500)
  const d=g.state().dragon
  assert.equal(d.phase,'seek')
  assert.equal(d.lit,0)
  assert.equal(g.state().clock,0)
  assert.match(g.nodes.progress.textContent,/gold star/)
  g.key('ArrowLeft');g.tick(200);g.up('ArrowLeft')
  assert.equal(d.phase,'carry')
  assert.match(g.nodes.progress.textContent,/blue light/)
  g.key('w');g.up('w');g.tick(150)
  assert.equal(d.guide,true)
  assert.equal(d.charge,0)
  assert.equal(d.phase,'carry')
  g.advance(600)
  assert.ok(d.charge>0&&d.charge<.9)
  assert.match(g.nodes.progress.textContent,/press ↑/)
  assert.equal(g.nodes.pulse.textContent,'↑ Send')
  g.key('ArrowUp',{repeat:true})
  assert.equal(d.phase,'carry')
  g.key('ArrowUp');g.up('ArrowUp')
  assert.equal(d.phase,'send')
  g.tick(300)
  assert.equal(d.lit,0)
  g.hide(true);g.tick(5000)
  assert.equal(g.state().paused,true)
  const age=d.age
  g.resize(360,700);g.hide(false);g.tick(2000)
  assert.equal(d.age,age)
  g.click('resume');g.advance(360)
  assert.equal(d.phase,'seek')
  assert.equal(d.lit,1)
  assert.equal(d.gold.filter(v=>v===2).length,1)
  assert.equal(d.perfect,1)
  assert.equal(g.nodes.score.textContent,'1/9')
  assert.equal(g.nodes.time.textContent,'★ 1')
  assert.equal(g.nodes.time.attrs.role,'status')
})

test('Star dragon can be finished by tapping each goal just once, without a timed input',()=>{
  for(const [width,height,flags,reduced] of [
    [811,524,[],false],[360,700,['scarf','aurora'],false],[1150,430,['sunset'],false],[256,480,[],true]
  ]){
    const g=game({width,height,flags,reduced}),messages=[]
    g.env.parent.postMessage=data=>messages.push(data)
    g.key('g')
    const d=g.state().dragon
    const steps=[]
    for(let i=0;i<210&&g.state().playing;i++){
      const {phase,lane}=d
      if(steps.at(-1)!==phase){
        steps.push(phase)
        if(phase==='seek'||phase==='carry'){
          assert.ok(lane>0&&lane<1)
          g.pointer('sky','pointerdown',7,lane*width)
          g.pointer('sky','pointerup',7,lane*width)
        }
      }
      g.tick(i%2===0?180:340)
      if(reduced)assert.equal(g.state().motes.length,0)
    }
    assert.equal(steps.filter(phase=>phase==='send').length,9)
    assert.equal(steps.filter(phase=>phase==='spark').length,2)
    assert.equal(steps.at(-1),'awake')
    assert.equal(d.lit,9)
    assert.ok(d.gold.every(v=>v===1))
    assert.equal(g.state().dragon,null)
    assert.equal(g.state().dragonBest,0)
    assert.equal(g.state().rideUnlocked,false)
    assert.deepEqual([...g.state().records],[0,0])
    assert.equal(messages.length,0)
    assert.match(g.nodes.sub.textContent,/Dragon awake/)
    assert.equal(g.nodes.start.textContent,'PLAY AGAIN')
    assert.equal(g.nodes.ride.hidden,true)
  }
})

test('one-button play can earn all nine gold scales and never changes a meadow, rush or ride score',()=>{
  const g=game({width:320,height:640}),messages=[]
  g.env.parent.postMessage=data=>messages.push(data)
  g.env.emit('message',{source:g.env.parent,data:{type:'kite-fox-record',meadow:43,rush:50,ride:16}})
  g.click('routeName');g.click('dragonPlay');g.click('start')
  const d=g.state().dragon
  for(let i=0;i<220&&g.state().playing;i++){
    g.pointer('pulse','pointerdown',1)
    if(i===22){
      g.motion(true)
      g.resize(1150,430)
      g.env.emit('message',{source:g.env.parent,data:{type:'kite-demo-prefs',flags:{sunset:true,scarf:true}}})
      assert.equal(g.state().dragon,d)
    }
    g.tick(180)
  }
  assert.ok(d.gold.every(v=>v===2))
  assert.equal(d.perfect,9)
  assert.equal(g.state().dragonBest,9)
  assert.equal(g.state().dragon,null)
  assert.equal(g.state().dragonRoute,true)
  assert.deepEqual([...g.state().records],[43,50])
  assert.equal(g.state().rideBest,16)
  assert.equal(g.state().motes.length,0)
  assert.match(g.nodes.hint.textContent,/9 \/ 9/)
  assert.equal(messages.length,0)
  g.click('start')
  g.click('pulse');g.advance(1200)
  g.click('pause')
  assert.match(g.nodes.guide.textContent,/no timer/)
  g.click('restart')
  assert.equal(g.state().dragon.lit,0)
  assert.equal(g.state().dragon.perfect,0)
  assert.equal(g.state().dragonBest,9)
  g.click('pause');g.click('home')
  g.click('prior')
  assert.equal(g.nodes.routeName.textContent,'Meteor rush')
  g.click('start')
  assert.equal(g.state().clock,30)
  assert.equal(g.nodes.time.attrs.role,'timer')
  assert.equal(g.nodes.time.attrs['aria-label'],undefined)
  assert.equal(g.nodes.pulse.textContent,'↑ Pulse')
  assert.equal(g.nodes.progress.attrs['aria-live'],'off')
  assert.equal(g.nodes.hud.classList.has('dragon'),false)
})

test('only trusted records unlock the shortcut and old positive ride scores still work',()=>{
  const g=starcatcher()
  const send=(fields,source=g.env.parent)=>g.env.emit('message',{source,data:{type:'kite-fox-record',meadow:2,rush:7,...fields}})
  send({unlocked:true},{})
  send({unlocked:true,meadow:'20'})
  for(const unlocked of [undefined,'true',false,1,{},null])send({unlocked,ride:0})
  send({ride:31})
  assert.equal(g.key('f'),false)
  send({ride:21})
  send({unlocked:false,ride:0})
  assert.equal(g.nodes.routeName.textContent,'Stormbreak')
  g.key('ArrowUp')
  assert.equal(g.nodes.routeName.textContent,'Sky ride')
  assert.match(g.nodes.hint.innerHTML,/Best 21/)
  g.key('ArrowDown')
  assert.equal(g.nodes.routeName.textContent,'Stormbreak')
  g.click('start')
  assert.equal(g.key('f'),false)
  g.click('pause');g.click('home')
  assert.equal(g.key('F'),true)
  assert.ok(g.state().flight)
  assert.equal(g.state().clock,20)
  g.click('pause');g.click('restart')
  assert.ok(g.state().flight)
  g.tick(20000)
  assert.equal(g.nodes.ride.hidden,true)
  assert.equal(g.nodes.routeName.textContent,'Sky ride')
  assert.deepEqual([...g.state().records],[2,7])
})

test('each Sky ride sky has distinct, repeatable scenery while the same lanterns stay in play',()=>{
  for(const [width,height] of [[811,524],[320,760]]){
    const g=game({width,height})
    win(g)
    const create=g.doc.createElement,marks=new WeakMap()
    // Record only integer geometry so changing colors alone cannot pass this test.
    g.doc.createElement=tag=>{
      const item=create(tag)
      if(tag!=='canvas')return item
      const context=Object.create(item.getContext()),rectangles=[]
      const fill=context.fillRect
      context.fillRect=(...rect)=>{
        fill(...rect)
        rectangles.push(rect)
      }
      marks.set(item,rectangles)
      item.getContext=()=>context
      return item
    }
    g.click('ride')
    g.tick(3870)
    const {clock,flight}=g.state(),lights=JSON.stringify(flight.rows)
    function change(flags){
      g.env.emit('message',{source:g.env.parent,data:{type:'kite-demo-prefs',flags}})
      const state=g.state()
      assert.equal(state.clock,clock)
      assert.equal(state.flight,flight)
      assert.equal(JSON.stringify(flight.rows),lights)
      const {far,mountains,islands,clouds}=flight.layers
      for(const layer of [far,mountains,islands,clouds]){
        assert.ok(layer.width>=state.W&&layer.height===state.H)
        assert.ok(marks.get(layer).length>100)
      }
      return [marks.get(far),marks.get(islands),marks.get(mountains)]
    }
    const twilight=change({})
    const sunset=change({sunset:true})
    const aurora=change({aurora:true,sunset:false})
    for(const layer of [0,1]){
      assert.notDeepEqual(twilight[layer],sunset[layer])
      assert.notDeepEqual(sunset[layer],aurora[layer])
      assert.notDeepEqual(aurora[layer],twilight[layer])
    }
    assert.notDeepEqual(twilight[2],aurora[2])
    assert.deepEqual(change({aurora:false}),twilight)
    assert.deepEqual(change({scarf:true}),twilight)
  }
})

test('Sky ride reuses cached layers, and reduced motion holds parallax still',()=>{
  const g=game({flags:['aurora']})
  win(g)
  g.click('ride')
  const layers=g.state().flight.layers
  const context=g.nodes.sky.getContext(),draw=context.drawImage
  const offsets=new Map()
  context.drawImage=(item,...args)=>{
    draw(item,...args)
    if(!offsets.has(item))offsets.set(item,args[0])
  }
  function frame(){
    offsets.clear()
    g.tick(1000)
    assert.equal(g.state().flight.layers,layers)
    return [layers.far,layers.mountains,layers.islands,layers.clouds].map(item=>Math.abs(offsets.get(item)))
  }
  const [sky,far,middle,near]=frame()
  assert.equal(sky,0)
  assert.ok(far>0&&far<middle&&middle<near)
  g.motion(true)
  assert.deepEqual(frame(),[0,0,0,0])
  assert.deepEqual(frame(),[0,0,0,0])
  assert.ok(Math.abs(g.state().clock-17)<1e-6)
})

test('only a parent photo request with a bounded string ID captures the visible canvas',()=>{
  const g=game(),sent=[],photo={type:'image/png'}
  let captures=0
  g.nodes.sky.toBlob=(done,type)=>{assert.equal(type,photo.type);captures++;done(photo)}
  g.env.parent.postMessage=(data,to)=>sent.push({...data,to})
  const request=(id,source=g.env.parent)=>g.env.emit('message',{source,data:{type:'kite-photo',id}})
  request(2);request('x'.repeat(51));request('test',{})
  assert.equal(captures,0)
  request('frame')
  assert.equal(captures,1)
  assert.deepEqual(sent,[{type:'kite-photo',id:'frame',blob:photo,to:'*'}])
})
