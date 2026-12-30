import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

// Run the actual, offline inline game script against a deterministic frame
// clock. Nothing executes from user projects, and no browser profile is used.
export const html=readFileSync(new URL('../web/starcatcher.html',import.meta.url),'utf8')
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1]
const noop=()=>{}
const palette={addColorStop:noop}
const valid=n=>{if(!Number.isFinite(n))throw Error('Non-finite canvas coordinate')}
export function game({width=740,height=550,flags=[],reduced=false}={}){
  let now=0,frame=null,draws=0
  const context={
    createRadialGradient:()=>palette,createLinearGradient:()=>palette,
    translate:noop,scale:noop,save:noop,restore:noop,rotate:noop,clearRect:noop,fillText:noop,
    fillRect(x,y,w,h){valid(x);valid(y);valid(w);valid(h);draws++},
    drawImage(item,...args){assert.ok(item);args.forEach(valid);draws++}
  }
  const eventTarget=o=>{
    const events=new Map()
    return Object.assign(o,{
      addEventListener(k,fn){events.set(k,fn)},
      emit(k,e={}){events.get(k)?.(e)}
    })
  }
  const doc=eventTarget({hidden:false,activeElement:null})
  const element=(tag,id)=>eventTarget({
    id,tagName:tag.toUpperCase(),hidden:false,textContent:'',innerHTML:'',attrs:{},style:{setProperty(k,v){this[k]=v}},
    classList:Object.assign(new Set(),{
      toggle(k,on){if(on)this.add(k);else this.delete(k)},remove(k){this.delete(k)}
    }),
    setAttribute(k,v){this.attrs[k]=v},
    removeAttribute(k){delete this.attrs[k]},
    getContext(){return context},
    setPointerCapture(i){this.pointer=i},
    focus(){doc.activeElement=this},
    width:300,height:150
  })
  const nodes={}
  for(const [,tag,id,attrs] of html.matchAll(/<(\w+) id="([^"]+)"([^>]*)>/g)){
    nodes[id]=element(tag,id)
    nodes[id].hidden=/\bhidden\b/.test(attrs)
  }
  nodes.hint.innerHTML='Move with arrow keys or drag'
  doc.body=element('body','body')
  doc.getElementById=id=>nodes[id];doc.createElement=tag=>element(tag,'')
  const pref=eventTarget({matches:reduced})
  const env=eventTarget({
    document:doc,parent:{},matchMedia:()=>pref,performance:{now:()=>now},
    innerWidth:width,innerHeight:height,
    requestAnimationFrame(fn){assert.equal(frame,null,'Only one animation loop should exist');frame=fn}
  })
  env.window=env
  const src=flags.reduce((s,f)=>s.replace(f+'=false',f+'=true'),script)
  const state=runInNewContext(src+'\n;()=>({playing,paused,points,streak,roundBest,best,clock,stars,motes,balloons,x,target,H,W,t,dirFace,nextDrop,unit,lawn,finale,flash,moon,storm,records,caught,meteors,cooldown,wave,bonus,hurt,scarf,extraStars,sunset,aurora,kit,crowns,flight,rideBest,rideUnlocked,dragon,dragonRoute,dragonBest,trail,trailRoute,trailBest})',env)
  const tick=(ms=40)=>{now+=ms;const fn=frame;frame=null;fn(now)}
  const advance=(ms,interval=100)=>{while(ms>0){const n=Math.min(ms,interval);tick(n);ms-=n}}
  const click=id=>nodes[id].onclick({detail:0})
  const key=(key,opts={})=>{
    let stopped=false
    env.emit('keydown',{key,target:doc.activeElement,preventDefault(){stopped=true},...opts})
    return stopped
  }
  const up=key=>env.emit('keyup',{key})
  const pointer=(id,action,pointerId=1,clientX=100,button=0,clientY=env.innerHeight*.5)=>nodes[id]['on'+action]({clientX,clientY,button,pointerId,preventDefault:noop})
  const resize=(w,h)=>{env.innerWidth=w;env.innerHeight=h;env.emit('resize')}
  const hide=hidden=>{doc.hidden=hidden;doc.emit('visibilitychange')}
  const motion=matches=>{pref.matches=matches;pref.emit('change')}
  const catchStar=()=>{
    const {stars,x,lawn}=state()
    stars.push({x,y:lawn-10,v:1});tick(22)
  }
  tick()
  return {nodes,state,advance,tick,click,key,up,pointer,hide,resize,env,doc,motion,catchStar,draws:()=>draws}
}
