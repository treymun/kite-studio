import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const html = readFileSync(new URL('../web/ink.html', import.meta.url), 'utf8')
export const script = html.match(/<script>([\s\S]*?)<\/script>/)[1]
export const samplePng = 'data:image/png;base64,iVBORw0KGgo='

class Element {
  constructor() {
    this.handlers = new Map()
    this.attributes = new Map()
    this.children = []
    this.classes = new Set()
    this.style = { setProperty(key, value) { this[key] = value } }
    this.classList = { toggle: (name, flag) => flag ? this.classes.add(name) : this.classes.delete(name) }
    this.dataset = {}
    this.offsetWidth = 32
  }
  get firstElementChild() { return this.children[0] }
  setAttribute(key, value) { this.attributes.set(key, value) }
  addEventListener(name, handler) { this.handlers.set(name, handler) }
  append(child) { this.children.push(child) }
  emit(name, event = {}) { this.handlers.get(name)?.({ target: this, preventDefault() {}, ...event }) }
  click() { if (!this.disabled) this.emit('click') }
}

class Path2D {
  constructor(d) { this.path = d }
}

// Record ink operations independently of the visible background, cursor and
// menus. No browser, native canvas package or installed app is needed.
class Context {
  constructor() {
    this.operations = []
    this.stack = []
    this.lineWidth = 1
    this.globalCompositeOperation = 'source-over'
    this.resetTransform()
  }
  setTransform(x, b, c, y, dx, dy) { Object.assign(this, { x, b, c, y, dx, dy }) }
  resetTransform() { this.setTransform(1, 0, 0, 1, 0, 0) }
  save() {
    const { x, b, c, y, dx, dy, lineWidth, globalAlpha, globalCompositeOperation, filter } = this
    this.stack.push({ x, b, c, y, dx, dy, lineWidth, globalAlpha, globalCompositeOperation, filter })
  }
  restore() { Object.assign(this, this.stack.pop()) }
  position(x, y) { return [this.dx + x * this.x + y * this.c, this.dy + x * this.b + y * this.y] }
  translate(x, y) { [this.dx, this.dy] = this.position(x, y) }
  scale(x, y) { this.x *= x; this.b *= x; this.c *= y; this.y *= y }
  rotate(a) {
    const cos = Math.cos(a), sin = Math.sin(a)
    this.setTransform(this.x * cos + this.c * sin, this.b * cos + this.y * sin,
      this.c * cos - this.x * sin, this.y * cos - this.b * sin, this.dx, this.dy)
  }
  createLinearGradient() { return { addColorStop() {} } }
  createRadialGradient() { return { addColorStop() {} } }
  clearRect() { this.operations.length = 0 }
  fillRect() {}
  fillText(text, x, y) { this.operations.push({ kind: 'text', text, center: this.position(x, y) }) }
  strokeText() {}
  beginPath() { this.kind = '' }
  moveTo() {}
  lineTo(x, y) { this.kind = 'line'; this.end = this.position(x, y) }
  quadraticCurveTo(cx, cy, x, y) { this.lineTo(x, y); this.bend = [cx, cy] }
  setLineDash() {}
  arc() { this.kind = 'dot' }
  ellipse() { this.kind = 'petal' }
  clip(path) { assert.ok(path instanceof Path2D) }
  // Treat nonempty ink as full-frame artwork when cropping a wing print.
  getImageData(x, y, w, h) {
    assert.ok(w <= 128 && h <= 80)
    const data = new Uint8ClampedArray(w * h * 4)
    if (this.operations.at(-1)?.canvas?.context.operations.length) data.fill(255)
    return { data }
  }
  fill(path) { this.operations.push({ kind: path ? 'shape' : this.kind, color: this.fillStyle, mode: this.globalCompositeOperation }) }
  stroke(path) {
    this.operations.push({
      kind: path ? 'curve' : this.kind, end: this.end, bend: this.bend, size: this.lineWidth, color: this.strokeStyle, mode: this.globalCompositeOperation,
    })
    this.bend = null
  }
  drawImage(canvas, ...rect) { this.operations.push({ kind: 'image', canvas, filter: this.filter, rect }) }
}
class Canvas extends Element {
  context = new Context()
  constructor() {
    super()
    Object.defineProperty(this.context, 'canvas', { value: this })
  }
  png = samplePng
  rect = { width: 765, height: 490, left: 0, top: 0 }
  set width(value) { this.w = value; this.context.clearRect() }
  get width() { return this.w }
  getContext(kind) { assert.equal(kind, '2d'); return this.context }
  getBoundingClientRect() { return this.rect }
  focus() {}
  setPointerCapture(id) { this.capture = id }
  hasPointerCapture(id) { return this.capture === id }
  releasePointerCapture() { this.capture = null }
  toBlob(done, type) {
    assert.equal(type, 'image/png')
    this.photo = this.context.operations.at(-1)
    done(new Blob([this.png], { type }))
  }
  toDataURL(type) {
    assert.equal(type, 'image/png')
    this.exported = this.context.operations.at(-1)
    return this.png
  }
}

export function mount(source = script) {
  const window = new Element()
  const motion = new Element()
  motion.matches = false
  window.matchMedia = () => motion
  const sent = []
  const parent = { postMessage(data, origin) { sent.push({ data, origin }) } }
  const els = {}
  for (const [, id] of html.matchAll(/\bid="([^"]+)"/g)) els[id] = new Element()
  els.width.append(new Element())
  els.inks.hidden = els.weights.hidden = els.folds.hidden = true
  const canvas = els.art = new Canvas()
  const layers = []
  const document = {
    body: new Element(),
    getElementById(id) { assert.ok(els[id], id); return els[id] },
    createElement(kind) {
      if (kind !== 'canvas') return new Element()
      const layer = new Canvas()
      layers.push(layer)
      return layer
    },
  }
  const frames = new Map()
  let seq = 0, now = 0
  runInNewContext(source, {
    window, document, parent, Path2D,
    setTimeout: () => 1, clearTimeout() {},
    requestAnimationFrame(callback) { frames.set(++seq, callback); return seq },
    cancelAnimationFrame(id) { frames.delete(id) },
  })
  function flush(ms = 16) {
    now += ms
    for (const [id, callback] of [...frames]) { frames.delete(id); callback(now) }
  }
  flush()
  const ink = layers[0].context
  const pointer = (event, x, y, options = {}) => canvas.emit('pointer' + event, {
    pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: y, ...options,
  })
  const draw = (options = {}) => {
    pointer('down', 82, 164, options)
    pointer('move', 103, 195, options)
    pointer('up', 125, 214, options)
    flush()
  }
  return {
    canvas, els, sent, ink, pointer, draw, flush, window,
    layer: () => layers.at(-1).context,
    frames: () => frames.size,
    reduce(flag) { motion.matches = flag; motion.emit('change'); flush() },
    resize(width, height) { Object.assign(canvas.rect, { width, height }); window.emit('resize'); flush() },
    pressed(id) { return els[id].attributes.get('aria-pressed') === 'true' },
    key(key, options = {}) { window.emit('keydown', { key, ...options }); flush() },
    send(data, source = parent) { window.emit('message', { data, source }); flush() },
  }
}

export function beacon(els) {
  assert.equal(els.beacon.hidden, false)
  return [parseFloat(els.beacon.style.left), parseFloat(els.beacon.style.top)]
}

// A Path2D stroke has its own path, so the recorder's previous lineTo endpoint
// isn't part of the curve. Ignore context-local gradient function identities.
export const picture = ink => JSON.parse(JSON.stringify(ink.operations.map(op =>
  op.kind === 'image' ? { ...op, canvas: [op.canvas.width, op.canvas.height] } :
    op.kind === 'curve' ? { ...op, end: undefined, bend: undefined } : { ...op, bend: op.bend ?? undefined })))
