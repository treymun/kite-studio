import { test } from 'node:test'
import assert from 'node:assert/strict'
import { garden,html } from './orbit-player.mjs'

test('Orbit Garden is a standalone inline project with deterministic Studio edits',()=>{
  assert.ok(html.includes('<!--kite:three-->'))
  for(const f of ['rings=true','binary=false','comets=false'])assert.equal(html.split(f).length,2)
  assert.doesNotMatch(html,/\b(?:fetch|WebSocket|localStorage|sessionStorage|XMLHttpRequest|AudioContext)\b/)
  assert.doesNotMatch(html,/<(?:link|img|script[^>]+src=)|https?:\/\//i)
})

test('real Three.js geometry and textures fit the initial view and survive context loss',()=>{
  const g=garden({webgl:true})
  const {output,size}=g.report()
  assert.deepEqual(size,[765,490])
  assert.equal(output.filter(m=>m.geometry.type==='SphereGeometry').length,6)
  assert.equal(output.filter(m=>m.geometry.type==='RingGeometry').length,1)
  for(const body of g.state().frame){
    const mesh=output[body.id]
    assert.equal(mesh.material.uniforms.skin.value.image,g.state().maps[body.id])
    const {image,width,height}=g.state().maps[body.id]
    const rgba=new Uint32Array(image.data.buffer)
    for(let y=0;y<height;y++)assert.equal(rgba[y*width],rgba[(y+1)*width-1],'continuous longitude seam')
    for(let x=0;x<width;x++)assert.equal(rgba[x],rgba[0],'continuous pole')
    assert.equal(mesh.position.x,body.x)
    assert.equal(mesh.position.y,490-body.y)
    assert.equal(g.state().hit(body.x,body.y),body.id)
    assert.ok(body.x>body.r&&body.x+body.r<765&&body.y-body.r>55&&body.y+body.r<425)
  }
  const before=g.report().draws
  g.nodes.worlds.emit('webglcontextlost',{preventDefault:()=>{}});g.tick()
  assert.equal(g.state().engine,null)
  assert.ok(g.report().draws>before)
  assert.equal(g.report().disposed,1)
  g.nodes.worlds.emit('webglcontextrestored');g.tick()
  assert.ok(g.state().engine)
  g.env.emit('pagehide',{persisted:false})
  assert.equal(g.report().disposed,2)
  assert.equal(g.scheduled(),0)
})

test('Canvas fallback supports all worlds, mouse and keyboard navigation, and responsive layouts',()=>{
  const g=garden({reduced:true})
  assert.equal(g.state().engine,null)
  assert.equal(g.scheduled(),0)
  for(const [w,h] of [[765,490],[310,660],[1024,375],[221,198]]){
    g.resize(w,h)
    for(const p of g.state().frame){
      assert.ok(p.x>=0&&p.x<=w&&p.y>=0&&p.y<=h)
      assert.ok(p.r>0)
      g.state().buttons[p.id].onclick();g.tick()
      assert.equal(g.state().selected,p.id)
      assert.equal(g.nodes.name.textContent,p.b.name)
      assert.equal(g.state().transition,null)
      g.click('back')
    }
  }
  g.resize(765,490)
  const {x,y}=g.state().frame[3]
  g.pointer('move',x,y);g.tick();assert.equal(g.state().hover,3)
  g.pointer('down',x,y);g.pointer('up',x,y);g.tick()
  assert.equal(g.nodes.name.textContent,'Cove')
  g.click('previous');assert.equal(g.state().selected,2)
  g.key('ArrowRight');assert.equal(g.state().selected,3)
  g.key('6');g.click('next');assert.equal(g.state().selected,0)
  g.key('ArrowLeft');assert.equal(g.state().selected,5)
  g.key('Escape');assert.equal(g.state().selected,-1)
  assert.equal(g.key(' ',g.nodes.play),false)
  assert.equal(g.key('1',g.nodes.stage,{ctrlKey:true}),false)
  assert.equal(g.key(' '),true);assert.equal(g.state().playing,true)
  assert.ok(g.report().draws>1000)
})

test('drag, two-finger zoom, interrupted taps and focus transitions stay independent',()=>{
  const g=garden()
  g.click('play')
  const {x,y}=g.state().frame[4]
  g.pointer('down',x,y);g.pointer('move',x+25,y+15);g.pointer('up',x+25,y+15);g.tick()
  assert.equal(g.state().selected,-1)
  assert.notEqual(g.state().turn,0)
  g.pointer('down',100,100,1);g.pointer('down',180,100,2);g.pointer('move',240,100,2)
  g.pointer('up',240,100,2);g.pointer('up',100,100,1)
  assert.ok(g.state().zoom>1)
  g.click('reset')
  assert.equal(g.state().turn,0);assert.equal(g.state().zoom,1)
  g.pointer('down',x,y);g.pointer('cancel',x,y);g.pointer('up',x,y)
  assert.equal(g.state().pointers.size,0);assert.equal(g.state().selected,-1)
  g.key('5');g.tick(60);g.key('2');g.settle()
  assert.equal(g.state().transition,null)
  assert.ok(g.state().frame[1].r>70)
  assert.equal(g.scheduled(),0)
  g.pointer('down',380,200);g.pointer('move',425,230);g.pointer('up',425,230);g.tick()
  assert.ok(g.state().dragSpin>0)
  assert.ok(g.state().frame[1].tilt>0)
  g.click('plus');assert.ok(g.state().focusZoom>1)
  g.click('back');g.settle();assert.equal(g.state().selected,-1)
  assert.equal(g.scheduled(),0)
})

test('playback freezes while hidden or paused and honors motion changes and page lifecycle',()=>{
  const g=garden()
  g.tick(40);const t=g.state().time
  assert.ok(t>0)
  g.doc.hidden=true;g.doc.emit('visibilitychange')
  g.tick(30000);assert.equal(g.state().time,t);assert.equal(g.scheduled(),0)
  g.doc.hidden=false;g.doc.emit('visibilitychange');g.tick()
  assert.equal(g.state().time,t)
  g.visible(false);assert.equal(g.scheduled(),0)
  g.visible(true);g.tick(7000);assert.equal(g.state().time,t)
  g.key('2');g.media.matches=true;g.media.emit('change',{matches:true});g.tick()
  assert.equal(g.state().transition,null)
  assert.equal(g.state().playing,false)
  assert.equal(g.scheduled(),0)
  g.click('play');g.env.emit('pagehide',{persisted:true});assert.equal(g.scheduled(),0)
  g.env.emit('pageshow');g.tick();assert.equal(g.scheduled(),1)
  g.env.emit('pagehide',{persisted:false});g.env.emit('pageshow')
  assert.equal(g.scheduled(),0)
})

test('three independent source edits switch rings, comets and the companion star',()=>{
  const g=garden({webgl:true,flags:['rings=true','binary=false','comets=false']})
  const {output}=g.report()
  assert.equal(output.length,7)
  assert.ok(output.every(m=>m.geometry.type==='SphereGeometry'))
  const companion=g.state().frame[6]
  assert.equal(g.state().hit(companion.x,companion.y),0)
  assert.equal(output[6].material.uniforms.sun.value,2)
  g.key('1');g.settle()
  assert.equal(g.nodes.kind.textContent,'Twin stars')
  assert.equal(g.state().frame[6].alpha,1)
  g.key('5');g.settle()
  assert.equal(g.nodes.kind.textContent,'Gas giant')
  assert.equal(g.state().frame[6].alpha,0)
})

test('a playable six-world expedition, optional gold stars, victory lap and replay',()=>{
  const g=garden({webgl:true})
  const sent=[]
  g.env.parent.postMessage=(msg,origin)=>sent.push([{...msg},origin])
  g.key(' ');g.click('plus')
  const before=g.state()
  g.click('fly')
  const m=g.state().mission
  assert.ok(m)
  assert.equal(g.nodes.dock.hidden,true)
  assert.equal(g.nodes.flight.hidden,false)
  assert.equal(g.report().output.at(-1).geometry.type,'BufferGeometry')
  assert.equal(g.report().perspective,true)
  for(let i=0;i<3;i++){
    g.key(String(7+i));g.advance(3000)
    assert.ok(m.gems.has(i))
  }
  for(let i=0;i<6;i++){
    g.key(String(i+1));g.advance(3800)
    assert.ok(m.visited.has(i))
  }
  assert.equal(m.done,true)
  assert.deepEqual(sent,[[{type:'kite-orbit-record',seconds:m.elapsed},'*']])
  assert.equal(g.nodes.reward.hidden,false)
  assert.match(g.nodes.report.textContent,/3 of 3 stars/)
  assert.match(g.nodes.record.textContent,/Perfect survey/)
  const best=g.state().record,prev=m.x
  g.advance(1300)
  assert.equal(sent.length,1)
  assert.equal(m.elapsed,best)
  assert.notEqual(m.x,prev)
  g.click('again')
  assert.equal(g.nodes.reset.hidden,false)
  assert.equal(g.state().mission.visited.size,0)
  assert.equal(g.state().record,best)
  g.key('Escape')
  assert.equal(g.nodes.dock.hidden,false)
  assert.equal(g.state().mission,null)
  assert.equal(g.state().playing,before.playing)
  assert.equal(g.state().zoom,before.zoom)
  assert.equal(g.state().time,before.time)
  assert.equal(g.report().output.length,7)
  assert.equal(g.report().perspective,false)
})

test('touch survey on a narrow Canvas viewport, pause, recall and reduced motion',()=>{
  const g=garden({reduced:true})
  g.resize(310,660);g.key('f')
  const m=g.state().mission
  const target=g.state().frame[3]
  g.pointer('down',target.x,target.y);g.pointer('up',target.x,target.y)
  g.advance(3600)
  assert.ok(m.visited.has(3))
  assert.equal(g.state().time,0)
  assert.equal(m.trail.length,0)
  g.click('play');const t=m.elapsed,oldX=m.x
  g.key('a');g.advance(900)
  assert.equal(m.elapsed,t);assert.equal(m.x,oldX)
  g.click('play');g.key('Home')
  assert.ok(m.visited.has(3))
  assert.equal(m.charge,0)
  const origin=m.x
  g.key('d');g.advance(270)
  assert.ok(m.x>origin)
  g.env.emit('keyup',{key:'d'})
  assert.equal(m.keys.size,0)
  g.pointer('down',270,200);g.pointer('cancel',270,200)
  assert.equal(m.finger,null);assert.equal(m.goal,null)
  g.click('back');assert.equal(g.scheduled(),0)
})

test('zero-sized and hidden panes release controls without running the mission clock',()=>{
  const g=garden()
  g.click('fly');g.key('ArrowLeft');g.advance(240)
  const m=g.state().mission
  assert.ok(m.keys.size)
  g.env.emit('blur');assert.equal(m.keys.size,0);assert.equal(m.vx,0)
  g.pointer('down',260,226);g.advance(180)
  const elapsed=m.elapsed
  g.resize(0,0)
  assert.equal(m.finger,null);assert.equal(g.scheduled(),0)
  g.tick(36000);g.resize(600,250)
  assert.equal(m.elapsed,elapsed)
  g.visible(false);g.tick(4000);g.visible(true);g.tick()
  assert.equal(m.elapsed,elapsed)
  assert.ok(Number.isFinite(m.x)&&m.x>0&&m.x<600)
})

test('only validated parent preferences update live geometry without losing a survey',()=>{
  const g=garden({webgl:true})
  g.click('fly');g.key('1');g.advance(3100)
  const m=g.state().mission
  assert.ok(m.visited.has(0))
  const flags={rings:false,comets:true,binary:true}
  const send=(source,data)=>{g.env.emit('message',{source,data});g.tick()}
  send({}, {type:'kite-demo-prefs',flags})
  send(g.env.parent,{type:'anything',flags})
  send(g.env.parent,{type:'kite-demo-prefs',flags:{rings:'false',binary:1}})
  assert.equal(g.state().rings,true);assert.equal(g.state().binary,false)
  send(g.env.parent,{type:'kite-demo-prefs',flags})
  assert.equal(g.state().rings,false);assert.equal(g.state().comets,true)
  assert.equal(g.state().frame.length,7)
  assert.equal(g.report().output.filter(m=>m.geometry.type==='RingGeometry').length,0)
  assert.equal(g.state().mission,m);assert.ok(m.visited.has(0))
  g.click('back');g.key('5')
  assert.equal(g.nodes.kind.textContent,'Gas giant')
  send(g.env.parent,{type:'kite-demo-prefs',flags:{rings:true,binary:false}})
  assert.equal(g.nodes.kind.textContent,'Ringed giant')
  assert.equal(g.state().selected,4)
  assert.equal(g.state().frame.length,6)
})

test('records accept only a finite bounded improvement from the embedding parent',()=>{
  const g=garden()
  const send=(seconds,source=g.env.parent)=>g.env.emit('message',{source,data:{type:'kite-orbit-record',seconds}})
  for(const s of [null,'5',false,-10,0,Infinity,NaN,86401,{}])send(s)
  send(10,{})
  assert.equal(g.state().record,Infinity)
  send(86400);assert.equal(g.state().record,86400)
  send(19.6);send(55)
  assert.equal(g.state().record,19.6)
})

test('the two personal bests update independently and never exceed their limits',()=>{
  const g=garden()
  const send=(seconds,race,source=g.env.parent)=>g.env.emit('message',{source,data:{type:'kite-orbit-record',seconds,race}})
  for(const n of [null,false,{},NaN,-1,0,25.1,'6',Infinity])send(undefined,n)
  send(1,1,{})
  assert.equal(g.state().fastest,Infinity)
  assert.equal(g.state().record,Infinity)
  send('10',25)
  assert.equal(g.state().fastest,25)
  send(35,12.25)
  send(99,13.15)
  assert.equal(g.state().record,35)
  assert.equal(g.state().fastest,12.25)
  send(19,26)
  send(undefined,12.1)
  assert.equal(g.state().record,19)
  assert.equal(g.state().fastest,12.1)
})

test('the drone banks into a close orbital sweep with a bounded exhaust ribbon',()=>{
  const g=garden({webgl:true})
  g.click('fly');g.key('5');g.advance(2400)
  const m=g.state().mission
  assert.equal(m.visited.has(4),true)
  const angle=m.angle,x=m.x,bank=m.bank
  g.advance(430)
  assert.ok(Math.abs(x-m.x)>1)
  assert.notEqual(m.angle,angle)
  assert.ok(Math.abs(bank)>.08)
  assert.ok(m.trail.length>0&&m.trail.length<=65)
  assert.ok(m.trail.every(p=>p.life<=1&&p.life>0&&Number.isFinite(p.x+p.y)))
  assert.equal(g.report().perspective,true)
  g.resize(320,690)
  g.advance(420)
  assert.ok(Number.isFinite(m.z))
})

test('all six moving targets remain reachable across portrait and short landscape screens',()=>{
  const g=garden({flags:['binary=false','comets=false']})
  for(const [w,h] of [[300,660],[815,247],[240,185]]){
    g.resize(w,h)
    g.click('fly')
    const m=g.state().mission
    for(const i of [5,4,1,3,2,0]){
      g.key(String(i+1))
      g.advance(4250)
      assert.ok(m.visited.has(i),'missed '+i+' on '+w+' x '+h)
    }
    assert.ok(m.done)
    g.click('explore')
  }
})

function finishedSurvey(options={}){
  const g=garden(options)
  g.click('fly')
  for(let i=1;i<=6;i++){
    g.key(String(i))
    g.advance(3600)
  }
  assert.ok(g.state().mission.done)
  return g
}
function hitCurrentRing(g){
  const m=g.state().mission,t=m.trial
  const {x,y}=t.gates[0],index=t.index
  g.pointer('down',x,y);g.pointer('up',x,y)
  for(let step=0;step<60&&!m.done&&index===t.index;step++)g.tick(65)
  assert.equal(t.index,index+1)
}
function clearCourse(g){
  for(let i=g.state().mission.trial.index;i<8;i++)hitCurrentRing(g)
  assert.ok(g.state().mission.trial.won)
}

test('the Ring run shortcut waits for a valid survey or race record and respects the current view',()=>{
  const g=garden()
  const record=(data,source=g.env.parent)=>g.env.emit('message',{source,data:{type:'kite-orbit-record',...data}})
  assert.ok(g.nodes.quickRace.hidden)
  record({seconds:7,race:13},{})
  for(const n of [0,-1,'13',NaN,Infinity,86401])record({seconds:n,race:n})
  assert.ok(g.nodes.quickRace.hidden)
  assert.equal(g.key('r'),false)
  g.click('quickRace')
  assert.equal(g.state().mission,null)
  g.click('fly');g.key('1');g.advance(3600);g.key('Escape')
  assert.ok(g.nodes.quickRace.hidden,'one scan is insufficient')
  g.key('2')
  record({seconds:33})
  assert.ok(g.nodes.quickRace.hidden)
  assert.equal(g.key('r'),false)
  g.key('Escape')
  assert.equal(g.nodes.quickRace.hidden,false)
  assert.equal(g.nodes.bestRace.textContent,'')
  assert.match(g.nodes.quickRace.title,/Ring run \(R\)/)
  g.click('fly')
  record({race:14.34})
  assert.ok(g.nodes.quickRace.hidden)
  assert.equal(g.key('r'),false)
  g.click('back')
  assert.equal(g.nodes.quickRace.hidden,false)
  assert.equal(g.nodes.bestRace.textContent,'14.34s')
})

test('direct entry, retries and ghost rematches return to the saved orrery without reporting a survey',()=>{
  const g=garden({webgl:true})
  const sent=[]
  g.env.parent.postMessage=msg=>sent.push({...msg})
  g.env.emit('message',{source:g.env.parent,data:{type:'kite-orbit-record',race:24.2}})
  g.click('play');g.click('plus')
  const before=g.state()
  assert.equal(g.nodes.quickRace.hidden,false)
  assert.match(g.nodes.quickRace.title,/24\.20s/)
  assert.ok(g.key('R'))
  assert.equal(g.state().mission.trial.survey,null)
  assert.equal(g.nodes.returnLabel.textContent,'All orbits')
  assert.ok(g.nodes.reward.hidden&&g.nodes.quickRace.hidden&&g.nodes.dock.hidden)
  assert.equal(g.nodes.signals.hidden,false)
  assert.equal(g.nodes.returnSurvey.hidden,false)
  assert.match(g.nodes.stage['aria-label'],/all orbits/)
  g.resize(300,650);hitCurrentRing(g);g.resize(765,490)
  g.key('r')
  assert.equal(g.state().mission.trial.survey,null)
  assert.equal(g.state().mission.trial.index,0)
  clearCourse(g)
  const race=g.state().mission.elapsed
  assert.deepEqual(sent,[{type:'kite-orbit-record',race}])
  g.click('ghost')
  assert.ok(g.state().mission.trial.ghost)
  assert.equal(g.state().mission.trial.survey,null)
  g.click('reset')
  assert.ok(g.state().mission.trial.ghost)
  g.key('Escape')
  const after=g.state()
  assert.equal(after.mission,null)
  assert.equal(after.record,Infinity)
  for(const key of ['playing','zoom','pitch','time','turn'])assert.equal(after[key],before[key])
  assert.equal(g.nodes.quickRace.hidden,false)
  assert.equal(g.doc.activeElement,g.nodes.quickRace)
  assert.equal(g.nodes.bestRace.textContent,race.toFixed(2)+'s')
  assert.ok(g.nodes.reward.hidden&&g.nodes.trialResult.hidden&&g.nodes.returnSurvey.hidden)
  assert.equal(g.nodes.readings.hidden,false)
  assert.equal(g.nodes.dock.hidden,false)
  assert.equal(g.nodes.signals.hidden,true)
  assert.equal(g.report().perspective,false)
  assert.equal(g.scheduled(),0)
  g.click('quickRace')
  g.key('d');g.advance(26000);g.up('d')
  assert.equal(g.state().mission.trial.won,false)
  g.click('retry')
  assert.equal(g.state().mission.trial.survey,null)
  g.click('returnSurvey')
  assert.equal(g.state().mission,null)
  assert.deepEqual(sent,[{type:'kite-orbit-record',race}])
})

test('a completed local survey unlocks future direct races while survey launches retain their results',()=>{
  const g=finishedSurvey({reduced:true})
  const survey=g.state().mission
  g.click('race')
  assert.equal(g.state().mission.trial.survey,survey)
  assert.equal(g.nodes.returnLabel.textContent,'Survey')
  g.click('returnSurvey')
  assert.equal(g.state().mission,survey)
  g.click('explore')
  assert.equal(g.nodes.quickRace.hidden,false)
  g.click('quickRace')
  assert.equal(g.state().mission.trial.survey,null)
  g.click('returnSurvey')
  assert.equal(g.state().mission,null)
  assert.equal(g.state().record,survey.elapsed)
  assert.ok(g.nodes.reward.hidden)
  g.click('fly')
  assert.equal(g.state().mission.visited.size,0)
  for(let i=1;i<=6;i++){g.key(String(i));g.advance(3600)}
  const next=g.state().mission
  g.click('race')
  assert.equal(g.nodes.returnLabel.textContent,'Survey')
  g.key('Escape')
  assert.equal(g.state().mission,next)
  assert.equal(g.nodes.reward.hidden,false)
})

test('only a clean finish unlocks a ghost, independent of the best time on the device',()=>{
  const g=finishedSurvey({webgl:true})
  const sent=[]
  g.env.parent.postMessage=msg=>sent.push({...msg})
  g.env.emit('message',{source:g.env.parent,data:{type:'kite-orbit-record',race:11,ghost:{path:[1,2]}}})
  g.click('race')
  assert.equal(g.state().mission.trial.ghost,null)
  g.key('ArrowRight');g.advance(3000);g.up('ArrowRight')
  assert.equal(g.state().mission.trial.misses,1)
  assert.equal(g.state().mission.trial.recording,null)
  clearCourse(g)
  assert.equal(g.state().bestFlight,null)
  assert.notEqual(g.nodes.trialTitle.textContent,'Perfect run')
  assert.equal(g.nodes.ghost.hidden,true)
  assert.match(g.nodes.comparison.textContent,/without a miss/)
  assert.equal(g.key('g'),false)
  g.click('retry')
  clearCourse(g)
  const {mission,fastest,bestFlight}=g.state()
  assert.equal(fastest,11)
  assert.equal(bestFlight.time,mission.elapsed)
  assert.equal(bestFlight.splits.length,8)
  assert.equal(bestFlight.splits[7],mission.elapsed)
  assert.ok(bestFlight.splits.every((t,i)=>t>0&&(!i||t>bestFlight.splits[i-1])))
  assert.equal(bestFlight.count,1+Math.floor(24*mission.elapsed))
  assert.equal(bestFlight.path.length,2*(1+24*25))
  assert.ok(bestFlight.path.every(Number.isFinite))
  assert.equal(g.nodes.ghost.hidden,false)
  assert.match(g.nodes.comparison.textContent,/this session/)
  assert.deepEqual(sent,Array.from({length:2},()=>({type:'kite-orbit-record',race:11})))
  assert.equal(garden().state().bestFlight,null)
})

test('rematches show signed splits and promote only a faster clean flight after comparing the finish',()=>{
  const g=finishedSurvey()
  g.click('race')
  g.key('d');g.advance(320);g.up('d')
  clearCourse(g)
  const first=g.state().bestFlight
  assert.ok(g.key('G'))
  assert.equal(g.state().mission.trial.ghost,first)
  assert.match(g.nodes.missionHint.textContent,/Ghost/)
  g.advance(2500)
  assert.equal(g.state().mission.elapsed,0)
  hitCurrentRing(g)
  assert.match(g.nodes.missionHint.textContent,/s ahead/)
  assert.equal(g.state().bestFlight,first)
  clearCourse(g)
  const second=g.state().bestFlight
  assert.ok(second.time<first.time)
  assert.match(g.nodes.comparison.textContent,/s ahead of your /)
  assert.ok(g.nodes.comparison.textContent.includes(first.time.toFixed(2)))
  assert.ok(g.nodes.ghost.title.includes(second.time.toFixed(2)))
  g.click('ghost')
  g.key('r')
  assert.equal(g.state().mission.trial.ghost,second)
  g.key('ArrowRight');g.advance(3000);g.up('ArrowRight')
  hitCurrentRing(g)
  assert.match(g.nodes.missionHint.textContent,/s behind/)
  clearCourse(g)
  assert.match(g.nodes.comparison.textContent,/s behind your /)
  assert.equal(g.state().bestFlight,second)
  g.click('ghost')
  hitCurrentRing(g)
  assert.match(g.nodes.missionHint.textContent,/Even/)
  clearCourse(g)
  assert.match(g.nodes.comparison.textContent,/Matched your /)
  assert.equal(g.state().bestFlight,second)
  g.click('retry')
  assert.equal(g.state().mission.trial.ghost,null)
  g.key('Escape')
  assert.equal(g.nodes.reward.hidden,false)
  assert.equal(g.state().bestFlight,second)
})

test('a ghost follows the same course coordinates through resize, pause and high frame rates',()=>{
  const g=finishedSurvey({webgl:true})
  g.click('race')
  const m=g.state().mission
  const gate=m.trial.gates[0]
  g.pointer('down',gate.x,gate.y);g.pointer('up',gate.x,gate.y)
  for(let i=0;i<375;i++)g.tick(1)
  assert.equal(m.trial.recording.count,10)
  const x=m.x,y=m.y
  clearCourse(g)
  const {bestFlight:flight,ghostAt,courseField,pen}=g.state()
  const at=ghostAt(flight,.375,courseField())
  assert.ok(Math.hypot(at.x-x,at.y-y)<.01)
  const finish=ghostAt(flight,flight.time,courseField())
  assert.ok(Math.hypot(m.x-finish.x,m.y-finish.y)<.01)
  const saved=flight.path.slice()
  g.click('ghost');g.press('d')
  const translations=[],translate=pen.translate
  pen.translate=(...args)=>{translations.push(args);translate(...args)}
  for(let i=0;i<15;i++)g.tick(25)
  g.up('d')
  assert.ok(translations.some(([u,v])=>Math.hypot(u-x,v-y)<.01),'the rematch draws the recorded ship')
  g.click('play')
  const t=g.state().mission.elapsed
  g.advance(5000)
  assert.equal(g.state().mission.elapsed,t)
  g.resize(310,660)
  const point=ghostAt(flight,flight.splits[0],courseField())
  const target=g.state().mission.trial.gates[0]
  assert.ok(Math.hypot(target.x-point.x,target.y-point.y)<target.radius*.29)
  g.click('play');g.advance(26000)
  assert.equal(g.state().mission.trial.won,false)
  assert.equal(g.state().bestFlight,flight)
  assert.deepEqual(flight.path,saved)
  assert.equal(g.scheduled(),0)
})

test('reduced motion keeps timed ghost splits but omits the moving rival',()=>{
  const g=finishedSurvey({reduced:true})
  g.resize(320,660)
  g.click('race');clearCourse(g)
  g.click('ghost')
  const {bestFlight,ghostAt,courseField,pen}=g.state()
  const point=ghostAt(bestFlight,.4,courseField()),translations=[],translate=pen.translate
  pen.translate=(...args)=>{translations.push(args);translate(...args)}
  g.press('d')
  for(let i=0;i<10;i++)g.tick(40)
  g.up('d')
  assert.ok(!translations.some(([x,y])=>Math.hypot(x-point.x,y-point.y)<.01))
  hitCurrentRing(g)
  assert.match(g.nodes.missionHint.textContent,/s behind/)
  clearCourse(g)
  assert.equal(g.scheduled(),0)
  assert.equal(g.state().bestFlight,bestFlight)
})

test('a completed survey unlocks eight perspective gates and keeps its own record on return',()=>{
  const g=finishedSurvey({webgl:true}),survey=g.state().mission,best=g.state().record
  const sent=[]
  g.env.parent.postMessage=msg=>sent.push({...msg})
  g.click('race')
  const run=g.state().mission,t=run.trial
  assert.ok(t)
  assert.equal(g.report().output.filter(m=>m.geometry.type==='TorusGeometry').length,2)
  assert.equal(g.nodes.reward.hidden,true)
  g.advance(3300)
  assert.equal(run.elapsed,0,'the countdown waits for deliberate input')
  const first=t.gates[0]
  g.pointer('down',first.x,first.y);g.pointer('up',first.x,first.y)
  g.advance(460)
  assert.ok(t.gates[0].r>first.r&&t.gates[0].z>first.z)
  g.click('play')
  const at=run.elapsed
  g.advance(2600)
  assert.equal(run.elapsed,at)
  g.click('play')
  for(let i=0;i<8;i++)hitCurrentRing(g)
  assert.ok(run.done&&t.won)
  assert.equal(t.perfect,8)
  assert.ok(run.elapsed>0&&run.elapsed<25)
  assert.equal(g.nodes.trialResult.hidden,false)
  assert.equal(g.report().output.filter(m=>m.geometry.type==='TorusGeometry').length,0)
  assert.equal(g.nodes.trialTitle.textContent,'Perfect run')
  assert.equal(g.nodes.trialReport.textContent,run.elapsed.toFixed(2)+'s · New best time')
  g.advance(2750)
  assert.equal(g.scheduled(),0)
  g.click('returnSurvey')
  assert.equal(g.state().mission,survey)
  assert.equal(survey.visited.size,6)
  assert.equal(g.state().record,best)
  assert.equal(g.nodes.reward.hidden,false)
  assert.deepEqual(sent,[{type:'kite-orbit-record',race:run.elapsed}])
  assert.equal(g.state().fastest,run.elapsed)
})

test('a missed hoop can be recovered, timeout is explicit, and retry leaves the survey intact',()=>{
  const g=finishedSurvey(),survey=g.state().mission
  const messages=[]
  g.env.parent.postMessage=m=>messages.push(m)
  g.click('race')
  const missed=g.state().mission
  g.key('ArrowRight');g.advance(3000);g.env.emit('keyup',{key:'ArrowRight'})
  assert.equal(missed.trial.misses,1)
  assert.equal(missed.trial.index,0)
  assert.match(g.nodes.missionHint.textContent,/Missed ring/)
  hitCurrentRing(g)
  g.advance(27000)
  assert.ok(missed.done&&!missed.trial.won)
  assert.equal(g.nodes.trialTitle.textContent,'Time’s up')
  assert.deepEqual(messages,[])
  assert.equal(g.scheduled(),0)
  g.click('retry')
  assert.equal(g.state().mission.elapsed,0)
  assert.equal(g.state().mission.trial.misses,0)
  g.key('r')
  assert.equal(g.state().mission.trial.survey,survey)
  g.key('Escape')
  assert.equal(g.state().mission,survey)
  assert.equal(g.nodes.returnSurvey.hidden,true)
})

test('the ring course supports keyboard steering, mid-course resize and motion-reduced Canvas',()=>{
  const g=finishedSurvey({reduced:true})
  g.click('race')
  const m=g.state().mission,t=m.trial
  const goal=t.gates[0]
  g.key('a')
  for(let step=0;step<60&&m.x>goal.x+22;step++)g.tick(16)
  g.env.emit('keyup',{key:'a'})
  g.advance(1900)
  assert.equal(t.index,1)
  assert.equal(m.trail.length,0)
  g.resize(320,660)
  const next=t.gates[0]
  assert.equal(next.r,next.radius)
  assert.equal(t.travel,0)
  assert.equal(t.pace,0)
  assert.equal(t.panX,0)
  g.visible(false)
  const old=m.elapsed
  g.advance(10000);g.visible(true);g.tick()
  assert.equal(m.elapsed,old)
  for(let i=1;i<8;i++){
    if(i===5)g.resize(810,300)
    hitCurrentRing(g)
  }
  assert.ok(t.won)
  assert.equal(g.scheduled(),0)
  g.click('returnSurvey')
  assert.equal(g.state().playing,false)
})

test('a race photo requests the visible layers in order without advancing flight or the clock',()=>{
  const g=finishedSurvey({webgl:true})
  g.click('race')
  const m=g.state().mission,t=m.trial
  const {x,y}=t.gates[0]
  g.pointer('down',x,y);g.pointer('up',x,y);g.advance(760)
  assert.ok(t.travel>0&&t.pace>0&&t.panX<0)
  assert.ok(g.state().frame[4].x<90&&g.state().frame[3].x>640)
  const messages=[]
  g.env.parent.postMessage=(message,origin)=>messages.push({...message,origin})
  const shoot=(id,source=g.env.parent)=>g.env.emit('message',{source,data:{type:'kite-photo',id}})
  shoot('invalid',{});shoot('x'.repeat(51));shoot(123)
  assert.equal(messages.length,0)
  const before=[m.x,m.y,m.elapsed,t.phase,t.travel,g.state().time,g.scheduled()]
  shoot('test-1')
  assert.deepEqual([m.x,m.y,m.elapsed,t.phase,t.travel,g.state().time,g.scheduled()],before)
  assert.deepEqual(messages[0],{type:'kite-photo',origin:'*',id:'test-1',
    blob:{type:'image/png',width:765,height:490,layers:['sky','worlds','signals']}})
  hitCurrentRing(g)
  assert.ok(t.afterglow>0)
  g.click('play')
  const stopped=t.travel
  g.advance(1200)
  assert.equal(t.travel,stopped)
  g.click('returnSurvey');g.click('explore')
  g.resize(3200,800);shoot('test-2')
  const {width,height}=messages[1].blob
  assert.ok(width<=2560&&width===g.nodes.sky.width&&width/height===4)
  assert.deepEqual(messages[1].blob.layers,['sky','worlds'])
})

test('the Canvas fallback omits the unavailable WebGL layer in a saved photo',()=>{
  const g=garden({reduced:true})
  const out=[]
  g.env.parent.postMessage=msg=>out.push(msg.blob)
  g.env.emit('message',{source:g.env.parent,data:{type:'kite-photo',id:'canvas'}})
  assert.deepEqual(out[0].layers,['sky'])
  assert.equal(g.scheduled(),0)
})
