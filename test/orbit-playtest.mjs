// node test/orbit-playtest.mjs 4 --fast
// node test/orbit-playtest.mjs 72 --realtime --ghost
// Drive the same survey and race with keys and taps. Only observe game state;
// navigation, waypoint selection, scans and scores all go through game controls.
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { garden } from './orbit-player.mjs'

const args=process.argv.slice(2),realtime=args.includes('--realtime')
const rematch=args.includes('--ghost')
const counts=args.filter(arg=>arg!=='--realtime'&&arg!=='--fast'&&arg!=='--ghost')
const rounds=Number(counts[0]??4)
if(counts.length>1||!Number.isSafeInteger(rounds)||rounds<1||realtime&&args.includes('--fast')){
  throw Error('Usage: node test/orbit-playtest.mjs [rounds] [--fast | --realtime] [--ghost]')
}
const sizes=[[811,524],[360,700],[1150,430],[560,400]]
const cadence=[17,33,25,40,21,29]
const seconds=n=>Math.round(n*100)/100

async function pilot(g,round,webgl){
  const pair=Math.floor(round/2),touch=round%2===1
  const [width,height]=sizes[pair%sizes.length]
  const delays=[145,255,370],reaction=delays[pair%delays.length],reduced=pair%5===3
  g.resize(width,height)
  g.media.matches=reduced;g.media.emit('change',{matches:reduced})
  g.env.emit('message',{source:g.env.parent,data:{type:'kite-demo-prefs',
    flags:{binary:pair%3===1,comets:pair%2===1,rings:pair%4!==2}}})
  g.activate('reset')
  if(g.state().playing===reduced)g.activate('play')

  const started=performance.now()
  let last=started,elapsed=0,frames=0,slowest=0
  async function frame(){
    const target=cadence[(pair+Math.floor(frames/53))%cadence.length]
    if(realtime)await delay(Math.max(1,target-(performance.now()-last)))
    const now=realtime?performance.now():last+target
    const dt=now-last
    g.tick(dt)
    elapsed+=dt;slowest=Math.max(dt,slowest);last=now
    assert.ok(++frames<6000,'The flight did not finish')
  }
  async function wait(ms){
    const end=elapsed+ms
    while(elapsed<end)await frame()
  }
  function press(k){assert.ok(g.press(k));g.up(k)}
  function pointer(type,x,y){g.pointer(type,x,y,1,0,touch?'touch':'mouse')}
  function tap({x,y}){pointer('down',x,y);pointer('up',x,y)}

  // Inspect the miniature, turn it in both directions, then launch.
  g.activate('plus');await wait(reaction)
  assert.ok(g.state().zoom>1)
  pointer('down',width/2,height/2)
  pointer('move',width*.67,height*.57);await wait(reaction)
  const turn=g.state().turn
  pointer('move',width*.37,height*.46);pointer('up',width*.37,height*.46)
  assert.notEqual(g.state().turn,turn)
  g.activate('minus')
  if(touch)g.state().buttons[0].onclick()
  else press('ArrowRight')
  await wait(500)
  assert.equal(g.state().selected,0)
  if(touch)g.activate('previous')
  else press('ArrowLeft')
  assert.equal(g.state().selected,5)
  await wait(reaction)
  if(touch){g.activate('back');g.activate('fly')}
  else{press('Escape');press('f')}
  await wait(reaction)
  const survey=g.state().mission
  for(const k of ['ArrowLeft','ArrowRight']){
    if(touch)tap({x:k==='ArrowLeft'?width*.17:width*.73,y:height*.49})
    else g.press(k)
    await wait(reaction)
    if(!touch)g.up(k)
  }
  // Visit the optional stars first. Courses alternate to vary travel distance.
  const course=pair%2?[9,7,8,6,3,5,1,2,4]:[7,8,9,4,5,6,2,1,3]
  for(const digit of course){
    const star=digit>6,id=star?digit-7:digit-1
    const collected=star?survey.gems:survey.visited
    if(collected.has(id))continue
    await wait(reaction)
    const since=elapsed
    let aimAt=since
    while(!collected.has(id)){
      if(elapsed>=aimAt){
        if(touch)tap(star?g.state().bonusAt(id):g.state().frame[id])
        else press(String(digit))
        aimAt=elapsed+2200
      }
      await frame()
      assert.ok(elapsed-since<10000,'Waypoint '+digit+' was unreachable')
    }
  }
  assert.ok(survey.done&&survey.visited.size===6&&survey.gems.size===3)
  assert.ok(g.state().record<=survey.elapsed)
  await wait(500)
  g.activate('race')
  async function flyCourse(reactionMs){
    const race=g.state().mission,trial=race.trial
    let gate=-1,ready=0,aimed=false,horizontal='',vertical=''
    const axis=(held,wanted)=>{
      if(held!==wanted){if(held)g.up(held);if(wanted)g.press(wanted)}
      return wanted
    }
    while(!race.done){
      // Reacquire the next ring after a human-sized reaction delay. Keyboard
      // control allows for the ship coasting briefly after a key is released.
      const attempt=trial.index+trial.misses
      if(gate!==attempt){
        gate=attempt;ready=elapsed+reactionMs;aimed=false
        horizontal=axis(horizontal,'');vertical=axis(vertical,'')
      }
      if(elapsed>=ready){
        const goal=trial.gates[0]
        if(touch){
          if(!aimed){tap(goal);aimed=true}
        }else{
          const margin=Math.max(5,goal.radius*.18)
          const dx=goal.x-race.x-race.vx*.045,dy=goal.y-race.y-race.vy*.045
          horizontal=axis(horizontal,Math.abs(dx)<margin?'':dx<0?'ArrowLeft':'ArrowRight')
          vertical=axis(vertical,Math.abs(dy)<margin?'':dy<0?'ArrowUp':'ArrowDown')
        }
      }
      const before=trial.index
      await frame()
      if(trial.ghost&&trial.index>before&&!race.done){
        assert.match(g.nodes.missionHint.textContent,/(ahead|behind|Even)$/)
      }
    }
    axis(horizontal,'');axis(vertical,'')
    assert.equal(trial.won,trial.index===8)
    assert.ok(race.elapsed>0&&race.elapsed<=25)
    await wait(400)
    return race
  }
  const race=await flyCourse(reaction),trial=race.trial
  let ghostDetails={}
  if(rematch){
    const flight=g.state().bestFlight
    assert.ok(flight&&!g.nodes.ghost.hidden,'A clean run should unlock the ghost')
    if(touch)g.activate('ghost')
    else press('g')
    const ghostReactionMs=delays[(pair+1)%delays.length]
    const replay=await flyCourse(ghostReactionMs)
    assert.equal(replay.trial.ghost,flight)
    assert.ok(replay.trial.won)
    assert.ok(g.nodes.comparison.textContent.includes(flight.time.toFixed(2)+'s ghost'))
    const bestTime=replay.trial.misses?flight.time:Math.min(replay.elapsed,flight.time)
    assert.equal(g.state().bestFlight.time,bestTime)
    ghostDetails={ghostReactionMs,ghostSec:seconds(flight.time),rematchSec:seconds(replay.elapsed),ghostBestSec:seconds(bestTime)}
  }
  g.activate('returnSurvey')
  assert.equal(g.state().mission,survey)
  g.activate('explore')
  assert.equal(g.state().mission,null)
  return {round,time:new Date().toISOString(),realtime,width,height,input:touch?'touch':'keys',
    scene:webgl?'three':'canvas',reduced,reactionMs:reaction,scans:survey.visited.size,
    stars:survey.gems.size,surveySec:seconds(survey.elapsed),rings:trial.index,perfect:trial.perfect,
    misses:trial.misses,won:trial.won,raceSec:seconds(race.elapsed),...ghostDetails,frames,slowestMs:Math.round(slowest),
    elapsedMs:Math.round(elapsed),wallMs:Math.round(performance.now()-started)}
}

// Reuse one player for each renderer across all rounds. Emit results directly
// so a long run can be monitored without retaining a history of game snapshots.
const players=new Map()
try{
  for(let round=0;round<rounds;round++){
    const webgl=round%4<2
    if(!players.has(webgl))players.set(webgl,garden({webgl}))
    console.log(JSON.stringify(await pilot(players.get(webgl),round,webgl)))
  }
}finally{
  for(const player of players.values())player.env.emit('pagehide',{persisted:false})
}
