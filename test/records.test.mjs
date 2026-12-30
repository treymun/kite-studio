import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {test} from 'node:test'
import assert from 'node:assert/strict'

const src=readFileSync(new URL('../web/studio.js',import.meta.url),'utf8')
const records=src.slice(0,src.indexOf('const toolButton='))+'\n;demoRecord'
const sample={},orbit={},ink={}
function launch(project,storage=new Map()){
  const frames=new Map([sample,orbit,ink].map(item=>[item,{contentWindow:{}}]))
  let receive
  const read=runInNewContext(records,{
    document:{documentElement:{}},sample,orbit,ink,project,demoFrames:frames,
    isDemo:item=>frames.has(item),
    window:{addEventListener(key,fn){if(key==='message')receive=fn}},
    localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,val)=>storage.set(key,val)}
  })
  const send=(data,from=project)=>receive({data,source:frames.get(from)?.contentWindow})
  return {send,record:()=>({...read(project)}),storage}
}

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
