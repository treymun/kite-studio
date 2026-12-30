// Optional control-only playtest with the actual game script. It sends ordinary
// pointer and key events and observes scores. It never injects points or stars.
import {game} from './star-player.mjs'
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'

const rounds=Number(process.argv[2]||4)
const realtime=process.argv.includes('--realtime')
const ride=process.argv.includes('--ride')
const dragon=process.argv.includes('--dragon')
if(!Number.isInteger(rounds)||rounds<1||rounds>500)throw Error('Choose 1 to 500 rounds.')
const sizes=[[811,524],[360,700],[1150,430],[560,400]]
const devices=sizes.map(([width,height],i)=>game({width,height,reduced:i===3}))
for(const player of devices)player.click('next') // Moon meadow
for(let round=0;round<rounds;round++){
  const size=round%4
  const player=devices[size]
  const [width,height]=sizes[size]
  const storm=(round>>2)%2===1
  const reaction=[225,380,125][Math.floor(round/8)%3]
  const pulse=Math.floor(round/24)%2===0
  const more=Math.floor(round/48)%2===1
  const key=round%3===0
  const sky=['twilight','sunset','aurora'][(round+Math.floor(round/sizes.length))%3]
  const message={type:'kite-demo-prefs',flags:{extraStars:more,aurora:sky==='aurora',sunset:sky==='sunset',scarf:true}}
  player.env.emit('message',{source:player.env.parent,data:message})
  if(player.state().storm!==storm)player.click(storm?'next':'prior')
  player.click('start')
  const start=performance.now()
  let last=start,next=start,frames=0,slowest=0,direction=null
  if(!key)player.pointer('sky','pointerdown',1,width/2)
  while(player.state().playing){
    const s=player.state()
    if(last>=next){
      next=last+reaction
      const closing=s.stars.filter(a=>a.y>0&&a.y<s.lawn&&a.kind!=='meteor')
        .sort((a,b)=>(s.lawn-a.y)/a.v-(s.lawn-b.y)/b.v)
      const target=closing.find(a=>(s.lawn-a.y)/a.v* Math.max(185,s.W*.68)+9*s.unit>Math.abs(a.x-s.x))||closing[0]
      if(target){
        if(key){
          const nextDirection=Math.abs(target.x-s.x)<s.unit*7?null:target.x<s.x?'ArrowLeft':'ArrowRight'
          if(direction!==nextDirection){
            if(direction)player.up(direction)
            direction=nextDirection
            if(direction)player.key(direction)
          }
        }else player.pointer('sky','pointermove',1,target.x/s.W*width)
      }
      if(pulse&&!s.cooldown&&s.stars.some(a=>Math.hypot(a.x-s.x,a.y-(s.lawn-s.unit*9))<Math.min(s.W*.33,s.H*.55))){
        player.key('ArrowUp');player.up('ArrowUp')
      }
    }
    const ms=[33,25,40,16][(round+Math.floor(frames/90))%4]
    if(realtime)await delay(ms)
    const now=realtime?performance.now():last+ms
    slowest=Math.max(slowest,now-last)
    player.tick(now-last);last=now;frames++
    assert.ok(frames<4000,'The round did not finish.')
  }
  if(!key)player.pointer('sky','pointerup',1,width/2)
  if(direction)player.up(direction)
  const {points,caught,best,records,clock}=player.state()
  assert.ok(best>=points&&best===records[Number(storm)]&&clock<.001)
  let lanterns
  if(ride){
    assert.ok(caught>=18 && !player.nodes.ride.hidden)
    player.click('ride')
    const duration=player.state().clock
    assert.ok(player.state().flight)
    if(!key)player.pointer('sky','pointerdown',3,width/3)
    direction=null
    next=last
    while(player.state().playing){
      const {flight,clock}=player.state()
      if(last>=next){
        next=last+reaction
        const target=flight.rows.flat().find(light=>!light.hit&&light.at>duration-clock-.075)
        if(key){
          const aim=!target||Math.abs(target.y-flight.y)<reaction*.00032?null:target.y<flight.y?'ArrowUp':'ArrowDown'
          if(direction!==aim){
            if(direction)player.up(direction)
            direction=aim
            if(aim)player.key(aim)
          }
        }else if(target)player.pointer('sky','pointermove',3,width/3,0,target.y*height)
      }
      const ms=[16,25,33,40][(round+Math.floor(frames/60))%4]
      if(realtime)await delay(ms)
      const now=realtime?performance.now():last+ms
      slowest=Math.max(slowest,now-last)
      player.tick(now-last);last=now;frames++
      lanterns=flight.tally
      assert.ok(frames<5500,'Sky ride did not finish.')
    }
    if(direction)player.up(direction)
    if(!key)player.pointer('sky','pointerup',3)
    assert.ok(!player.state().flight&&player.state().rideBest>=lanterns&&lanterns<=30)
  }
  let perfect
  if(dragon){
    // Alternate the one-button path with direct touches. Wait every other
    // touch round to give the automatic throw a chance to finish.
    player.key('g')
    const trip=player.state().dragon
    assert.ok(trip)
    next=last
    const started=last
    while(player.state().playing){
      if(last>=next&&['seek','carry'].includes(trip.phase)){
        next=last+reaction
        if(key){
          player.key('ArrowUp');player.up('ArrowUp')
        }else if(round%2&&trip.charge>0){
          player.pointer('pulse','pointerdown',9)
        }else{
          player.pointer('sky','pointerdown',5,trip.lane*width)
          player.pointer('sky','pointerup',5,trip.lane*width)
        }
      }
      const ms=[16,25,33,40][(round+Math.floor(frames/60))%4]
      if(realtime)await delay(ms)
      const now=realtime?performance.now():last+ms
      slowest=Math.max(slowest,now-last)
      player.tick(now-last);last=now;frames++
      assert.ok(last-started<75_000,'Star dragon did not finish.')
    }
    assert.equal(trip.lit,9)
    assert.ok(trip.gold.every(v=>v===1||v===2))
    perfect=trip.perfect
    assert.equal(perfect,trip.gold.filter(v=>v===2).length)
    assert.ok(player.state().dragonBest>=perfect)
    player.click('routeName');player.click(storm?'rushPlay':'meadowPlay')
  }
  console.log(JSON.stringify({round,time:new Date().toISOString(),width,height,sky,storm,more,pulse,key,reaction,caught,points,lanterns,perfect,frames,slowest:Math.round(slowest)}))
}
