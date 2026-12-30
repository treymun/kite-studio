import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {test} from 'node:test'
import assert from 'node:assert/strict'

const src=readFileSync(new URL('../web/studio.js',import.meta.url),'utf8')
const records=src.slice(0,src.indexOf('const toolButton='))+'\n;demoRecord'
const sample={},orbit={},ink={},vault={}
function launch(project,storage=new Map()){
  const frames=new Map([sample,orbit,ink,vault].map(item=>[item,{contentWindow:{}}]))
  let receive
  const read=runInNewContext(records,{
    document:{documentElement:{}},sample,orbit,ink,vault,project,demoFrames:frames,
    isDemo:item=>frames.has(item),
    window:{addEventListener(key,fn){if(key==='message')receive=fn}},
    localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,val)=>storage.set(key,val)}
  })
  const send=(data,from=project)=>receive({data,source:frames.get(from)?.contentWindow})
  return {send,record:()=>({...read(project)}),storage}
}

for(const [game,type,field,limit,key] of [
  [vault,'kite-vault-record','score',999999,'vault'],
  [sample,'kite-fox-record','stormMs',86400000,'storm-ms'],
  [ink,'kite-bloom-record','tideScore',999999,'tide']
]){
  test(type+' validates '+field+' on input and after device restart',()=>{
    const session=launch(game)
    const initial=session.record()
    if(game===vault)assert.deepEqual(initial,{type,score:0})
    else assert.equal(field in initial,false)
    const report=n=>({type,[field]:n})
    session.send(report(20),orbit)
    session.send(report(20),{})
    session.send({...report(20),type:'kite-orbit-record'})
    session.send(report('12'))
    for(const n of [null,false,true,0,-1,1.5,Infinity,NaN,limit+1]){
      session.send(report(n))
      assert.deepEqual(launch(game,new Map([['kite-best-'+key,String(n)]])).record(),initial)
    }
    assert.equal(session.storage.size,0)
    const restored=()=>launch(game,session.storage).record()
    for(const n of game===sample?[limit,15823,1]:[1,15823,limit]){
      session.send(report(n))
      assert.deepEqual(restored(),{...initial,[field]:n})
    }
    session.send(report(500))
    assert.deepEqual(restored(),{...initial,[field]:game===sample?1:limit})
  })
}

test('Ink Tide win and high score persist independently of Star Bloom',()=>{
  const session=launch(ink)
  const type='kite-bloom-record'
  const restored=()=>launch(ink,session.storage).record()
  session.send({type,tideWon:true},vault)
  for(const tideWon of [1,'true',{},false,null])session.send({type,tideWon})
  assert.deepEqual(restored(),{type,stage:0})
  session.send({type,tideWon:true})
  assert.deepEqual(restored(),{type,stage:0,tideWon:true})
  session.send({type,tideScore:4200,tideWon:false})
  session.send({type,stage:2,tideScore:50})
  assert.deepEqual(restored(),{type,stage:2,tideWon:true,tideScore:4200})
})

test('Sky ride unlock survives a restart before collecting any lanterns',()=>{
  const game=launch(sample)
  const report={type:'kite-fox-record',rush:61,unlocked:true}
  game.send(report,orbit)
  game.send(report,{})
  game.send({...report,type:'kite-orbit-record'})
  assert.equal(game.storage.size,0)
  game.send({...report,unlocked:'true',ride:31})
  assert.equal(game.record().unlocked,false)
  game.send(report)
  assert.deepEqual(launch(sample,game.storage).record(),{type:report.type,meadow:0,rush:61,ride:0,unlocked:true})
  game.send({...report,ride:30})
  game.send({...report,ride:5,rush:0,unlocked:false})
  assert.equal(game.record().ride,30)
  assert.equal(game.record().rush,61)
  assert.equal(launch(sample,new Map([['kite-best-ride','1']])).record().unlocked,true)
})

test('Stage unlocks and race times are bounded, per game and never regress on replay',()=>{
  const drawing=launch(ink)
  const stars=stage=>drawing.send({type:'kite-bloom-record',stage})
  for(const n of [4,-1,0,1.5,'3'])stars(n)
  assert.equal(drawing.record().stage,0)
  stars(3);stars(1)
  const flight=launch(orbit,drawing.storage)
  const time=(seconds,race)=>flight.send({type:'kite-orbit-record',seconds,race})
  time(NaN,26)
  assert.deepEqual(flight.record(),{type:'kite-orbit-record',seconds:0,race:0})
  time(15.128,13.179);time(19,20)
  assert.deepEqual(launch(orbit,flight.storage).record(),{type:'kite-orbit-record',seconds:15.128,race:13.179})
  assert.deepEqual(launch(ink,flight.storage).record(),{type:'kite-bloom-record',stage:3})
  assert.equal(launch(sample,flight.storage).record().unlocked,false)
})
