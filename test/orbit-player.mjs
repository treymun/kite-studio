import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

// Exercise the bundled demo, never a user project. Use the real Three.js scene
// graph with only the GPU boundary substituted, and separately run Canvas mode.
export const html=readFileSync(new URL('../web/orbit.html',import.meta.url),'utf8')
const source=html.match(/<script>([\s\S]*?)<\/script>/)[1]
const three=runInNewContext(readFileSync(new URL('../web/three.min.js',import.meta.url),'utf8')+';THREE')
const noop=()=>{}
function target(props={}){
  const listeners=new Map()
  return Object.assign(props,{
    addEventListener(name,callback){listeners.set(name,callback)},
    emit(name,event={}){listeners.get(name)?.(event)}
  })
}
export function garden({webgl=false,reduced=false,flags=[]}={}){
  let now=0,next=0,queue=new Map(),size,output=[],observer,disposed=0,draws=0,perspective=false
  const testPoint=(...v)=>{assert.ok(v.every(Number.isFinite),'finite canvas coordinates');draws++}
  const gradient=(...v)=>{testPoint(...v);return {addColorStop:noop}}
  const canvas={
    globalAlpha:1,save:noop,restore:noop,beginPath:noop,closePath:noop,fill:noop,stroke:noop,clip:noop,
    fillRect:testPoint,clearRect:testPoint,setTransform:testPoint,translate:testPoint,rotate:testPoint,scale:testPoint,
    lineTo:testPoint,moveTo:testPoint,arc:testPoint,ellipse:testPoint,bezierCurveTo:testPoint,
    createLinearGradient:gradient,createRadialGradient:gradient,
    createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},
    putImageData:noop,drawImage(_, ...v){testPoint(...v)}
  }
  const doc=target({hidden:false,activeElement:null})
  const nodes={}
  function make(tag){
    const node=target({tagName:tag.toUpperCase(),style:{setProperty:noop},classList:{toggle:noop,add:noop,remove:noop},
      children:[],append(...items){this.children.push(...items)},contains(e){return this===e||this.children.some(c=>c.contains(e))},
      focus(){doc.activeElement=this},setAttribute(k,v){this[k]=v},setPointerCapture:noop,
      // Record the requested compositor layers and encoding options. A real
      // browser is still needed to verify WebGL pixels and PNG encoding.
      getContext:type=>type==='2d'?Object.assign(Object.create(canvas),{
        putImageData(img){node.image=img},
        drawImage(img,...coords){
          canvas.drawImage(img,...coords)
          if(!node.id&&img.id)(node.layers??=[]).push(img.id)
        }
      }):webgl?{}:null,
      toBlob(cb,type){cb({type,width:node.width,height:node.height,layers:node.layers})}
    })
    return node
  }
  for(const [,tag,id] of html.matchAll(/<(\w+) id="([^"]+)"/g))nodes[id]=Object.assign(make(tag),{id})
  doc.createElement=make;doc.getElementById=id=>nodes[id]
  const media=target({matches:reduced})
  const env=target({document:doc,parent:{},innerWidth:765,innerHeight:490,devicePixelRatio:1,
    matchMedia:()=>media,
    requestAnimationFrame(fn){assert.equal(queue.size,0,'one scheduled frame');queue.set(++next,fn);return next},
    cancelAnimationFrame(id){queue.delete(id)},
    IntersectionObserver:class{
      constructor(callback){observer=callback}
      observe(){}
      disconnect(){observer=null}
    }
  })
  env.window=env
  if(webgl){
    env.WebGL2RenderingContext=class{}
    env.THREE={...three,WebGLRenderer:class{
      setPixelRatio(dpr){assert.ok(dpr>0)}
      setSize(w,h){size=[w,h]}
      render(scene,camera){
        assert.ok(camera.isOrthographicCamera||camera.isPerspectiveCamera)
        perspective=!!camera.isPerspectiveCamera
        scene.updateMatrixWorld()
        output=scene.children
        for(const part of output)assert.ok(part.matrixWorld.elements.every(Number.isFinite))
      }
      dispose(){disposed++}
    }}
  }
  const script=flags.reduce((s,f)=>s.replace(f,f.replace(/true|false/,v=>v==='true'?'false':'true')),source)
  const state=runInNewContext('(()=>{'+script+'\nreturn ()=>({selected,playing,frame,transition,time,turn,pitch,zoom,focusZoom,engine,hover,dragSpin,pointers,sceneScale,buttons,hit,maps,mission,record,fastest,rings,binary,comets,bonusAt,bestFlight,ghostAt,courseField,pen})})()',env)
  const tick=(dt=20)=>{now+=dt;const pending=queue;queue=new Map();for(const fn of pending.values())fn(now)}
  const settle=()=>{for(let i=0;i<10;i++)tick(65)}
  const advance=ms=>{for(let i=0;i<ms;i+=65)tick(65)}
  const activate=key=>nodes[key].onclick()
  const click=key=>{activate(key);tick()}
  const press=(key,target=nodes.stage,extra={})=>{
    let handled=false
    env.emit('keydown',{key,target,preventDefault(){handled=true},...extra})
    return handled
  }
  const key=(...args)=>{const result=press(...args);tick();return result}
  const up=key=>env.emit('keyup',{key})
  const pointer=(type,x,y,id=1,button=0,pointerType='mouse')=>
    nodes.stage['onpointer'+type]({pointerId:id,clientX:x,clientY:y,button,pointerType})
  const resize=(w,h)=>{env.innerWidth=w;env.innerHeight=h;env.emit('resize');tick()}
  tick()
  return {state,nodes,env,doc,media,tick,settle,activate,click,press,key,up,pointer,resize,advance,
    visible:v=>observer([{isIntersecting:v}]),scheduled:()=>queue.size,report:()=>({size,disposed,draws,output,perspective})}
}
