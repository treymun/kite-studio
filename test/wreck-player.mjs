import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const asset = file => readFileSync(new URL('../web/' + file, import.meta.url), 'utf8')
export const source = asset('wreck.html')

// The same library that the client injects into its offline preview.
// Only the browser input, animation clock and drawing surface are simulated.
const physics = asset('matter.min.js')
const code = source.match(/<script>([\s\S]*?)<\/script>/)[1]
const noop = () => {}
function target(values = {}) {
  const handlers = new Map()
  return Object.assign(values, {
    addEventListener(name, cb) {
      if (!handlers.has(name)) handlers.set(name, [])
      handlers.get(name).push(cb)
    },
    emit(type, values = {}) {
      const event = { type, target:this, preventDefault() { this.defaultPrevented = true }, ...values }
      this['on' + type]?.(event)
      for (const fn of handlers.get(type) || []) fn(event)
      return event
    },
  })
}

export function harbor({ width = 811, height = 524, reduced = false } = {}) {
  let current = 0, ticket = 0, observer, drawCount = 0
  const messages = [], sounds = [], frames = new Map(), controls = {}
  const gradient = () => ({ addColorStop: noop })
  const point = (...values) => {
    drawCount++
    if (!values.every(Number.isFinite)) throw Error('Bad rendering coordinates ' + values)
  }
  const brush = {
    drawImage: noop, beginPath: noop, closePath: noop, fill: noop, stroke: noop,
    fillRect: point, strokeRect: point, ellipse: point, moveTo: point, lineTo: point,
    quadraticCurveTo: point, bezierCurveTo: point, setTransform: point, save: noop, restore: noop,
    createLinearGradient: gradient, createRadialGradient: gradient,
    rotate: point, scale: point, translate: point,
  }
  const doc = target({
    hidden: false,
    activeElement: null,
    body: { classList: { toggle: noop } },
    getElementById(id) { assert.ok(controls[id],id); return controls[id] },
    createElement(tag) {
      const attributes = {}
      return target({
        tagName: tag.toUpperCase(),
        setAttribute(k,v) { attributes[k]=v },
        getAttribute(k) { return attributes[k] },
        getContext() { return brush },
        getBoundingClientRect: () => ({left:0,top:0}),
        focus() { doc.activeElement=this },
        setPointerCapture(id) { this.capture=id },
        hasPointerCapture(id) { return this.capture===id },
        releasePointerCapture() { this.capture=null },
        click() { this.emit('click') },
        toBlob(callback,type) { callback({type,source:this.id}) },
      })
    },
  })
  for (const [,tag,id,attr] of source.matchAll(/<(\w+)[^>]*? id="([^"]+)"([^>]*)>/g)) {
    controls[id] = Object.assign(doc.createElement(tag), { id, hidden: attr.includes('hidden'), textContent:id })
  }
  const motion = target({ matches: reduced })
  const env = target({
    document:doc, parent:{ postMessage(data) { messages.push(data) } },
    matchMedia: () => motion, innerWidth:width, innerHeight:height, devicePixelRatio:1.5,
    performance:{ now:() => current },
    requestAnimationFrame(callback) { frames.set(++ticket, callback);return ticket },
    IntersectionObserver: class {
      constructor(fn) { observer=fn }
      observe() {}
    },
    kiteFX(cue) { sounds.push(cue) },
  })
  env.window = env
  const state = runInNewContext(physics + '\n' + code + '\n;()=>({mode,stage,cleared,tally,bells,moves,'+
    'blocks,charges,time,spray,trail,grip,aim,tool,stock,held,engine,finish,resting,scale,left,topEdge,'+
    'slowMo,heavyShot,night,portrait,reload,step,flight,pulses,pointer,seaLevel,snapshots,cursor,rolling,finish})', env)
  const tick = (ms = 1000/30) => {
    current+=ms
    const list = [...frames.values()]
    frames.clear()
    for (const fn of list) fn(current)
    assert.ok(frames.size <= 1)
  }
  const advance = ms => {
    for(let i=0;i<ms;i+=50)tick(Math.min(50,ms-i))
  }
  function press(id) {
    const b=controls[id]
    assert.equal(b.hidden,false,id)
    b.click()
  }
  const key = (key, down=true) => env.emit(down?'keydown':'keyup',{key,target:doc.activeElement})
  const tap = name => { key(name);key(name,false) }
  const pointer = (event,x,y,id=2) => {
    const {scale,left,topEdge} = state()
    return controls.sea.emit('pointer'+event,{
      pointerId:id, button:0, pointerType:'touch', clientX:(x-left)*scale,clientY:(y-topEdge)*scale,
    })
  }
  function shoot(x,y) { pointer('down',x,y);pointer('up',x,y) }
  function size(w,h) { env.innerWidth=w;env.innerHeight=h;env.emit('resize');tick() }
  const send = (data, source=env.parent) => env.emit('message',{data,source})
  const visible = value => observer([{isIntersecting:value}])
  tick()
  return { controls, state, press, key, tap, shoot, pointer, env, doc, visible, messages, sounds,
    send, tick, advance, size, frames, draws:() => drawCount }
}
