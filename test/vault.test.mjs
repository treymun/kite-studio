import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

// Run the bundled game with the actual Three.js scene graph. Only the GPU,
// canvas and the browser event loop are substituted. No game loop runs in real time.
const read = name => readFileSync(new URL('../web/' + name, import.meta.url), 'utf8')
const html = read('vault.html')
const source = html.match(/<script>([\s\S]*?)<\/script>/)[1]
const three = runInNewContext(read('three.min.js') + ';THREE')
const noop = () => {}

function target(values = {}) {
  const events = new Map()
  return Object.assign(values, {
    addEventListener(type, callback) {
      if (!events.has(type)) events.set(type, new Set())
      events.get(type).add(callback)
    },
    removeEventListener(type, callback) { events.get(type)?.delete(callback) },
    emit(type, fields = {}) {
      const event = { type, target: this, currentTarget: this, preventDefault() { this.defaultPrevented = true }, ...fields }
      this['on' + type]?.(event)
      for (const callback of events.get(type) || []) callback(event)
      return event
    },
  })
}

function arena({ reduced = false, touch = false, webgl = true } = {}) {
  let now = 0, ticket = 0, observer
  const frames = new Map(), controls = {}, messages = [], sounds = []
  const report = { frames: 0 }
  const gradient = () => ({ addColorStop: noop })
  const draw = {
    save: noop, restore: noop, translate: noop, scale: noop, rotate: noop, setTransform: noop,
    beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop, bezierCurveTo: noop, quadraticCurveTo: noop,
    fillRect: noop, strokeRect: noop, clearRect: noop, arc: noop, rect: noop, roundRect: noop, ellipse: noop,
    fill: noop, stroke: noop, clip: noop, setLineDash: noop, fillText: noop, strokeText: noop,
    measureText: text => ({ width: String(text).length * 7 }),
    createRadialGradient: gradient, createLinearGradient: gradient,
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(4 * w * h) }),
    putImageData: noop,
  }
  const doc = target({ hidden: false, pointerLockElement: null, activeElement: null,
    exitPointerLock() { doc.pointerLockElement = null; doc.emit('pointerlockchange') },
    getElementById: id => controls[id],
    createElement(tag) {
      const elem = target({
        tagName: tag.toUpperCase(), style: { setProperty: noop }, dataset: {},
        classList: { toggle: noop, add: noop, remove: noop },
        setAttribute(key, value) { this[key] = value },
        focus() { doc.activeElement = this },
        setPointerCapture: noop, releasePointerCapture: noop,
        requestPointerLock() { doc.pointerLockElement = this; doc.emit('pointerlockchange') },
        getBoundingClientRect: () => ({ x: 0, y: 0, left: 0, top: 0, width: 112, height: 112 }),
        getContext: type => type === '2d' ? {
          ...draw, drawImage(image) { (elem.layers ??= []).push(image.id) },
        } : webgl ? {} : null,
        toBlob(cb, type) { cb({ type, source: this.id, width: this.width, height: this.height }) },
      })
      return elem
    },
  })
  for (const [, tag, id, attrs] of html.matchAll(/<(\w+) id="([^"]+)"([^>]*)>/g)) {
    controls[id] = Object.assign(doc.createElement(tag), { id, hidden: attrs.includes('hidden'), disabled: attrs.includes('disabled') })
  }
  const media = target({ matches: reduced })
  const env = target({
    document: doc, navigator: { userActivation: { isActive: true } }, innerWidth: 960, innerHeight: 540, devicePixelRatio: 1, performance: { now: () => now },
    matchMedia: q => q.includes('reduced-motion') ? media : target({ matches: touch }),
    requestAnimationFrame(callback) { frames.set(++ticket, callback); return ticket },
    cancelAnimationFrame(id) { frames.delete(id) },
    parent: { postMessage(data) { messages.push(data) } },
    kiteFX: cue => sounds.push(cue),
    IntersectionObserver: class {
      constructor(fn) { observer = fn }
      observe() {}
      disconnect() { observer = null }
    },
    THREE: { ...three, WebGLRenderer: class {
      constructor() { if (!webgl) throw Error('No GPU'); this.info = { reset: noop, render: {} } }
      setSize(w, h) {
        report.size = [w, h]
        controls.view.width = Math.floor(w * report.dpr)
        controls.view.height = Math.floor(h * report.dpr)
      }
      setPixelRatio(ratio) { report.dpr = ratio }
      setClearColor() {}
      clear() {}
      clearDepth() {}
      dispose() { report.disposed = true }
      render(scene, camera) {
        assert.ok(scene.isScene && camera.isPerspectiveCamera)
        camera.updateMatrixWorld()
        report.frames++
      }
    } },
  })
  env.window = env
  const state = runInNewContext(source + '\n;()=>({state,stage,phase,score,best,elapsed,skill,hero,actors,' +
    'portalOpen,rounds,loot,boxes,gun,world,arms,camera,bossCall,weapon,pads,particles,locked,dragMode,assist,lightJump,overdrive,' +
    'blocked,ground,sight,eye,slide,surfaceDistance,center,keys,input})', env)
  function tick(ms = 32) {
    now += ms
    const queued = [...frames.values()]
    frames.clear()
    for (const callback of queued) callback(now)
    assert.ok(frames.size <= 1, 'only one animation loop')
  }
  function advance(ms) { for (let n = 0; n < ms; n += 32) tick(Math.min(ms - n, 32)) }
  function key(key, held = true) { return env.emit(held ? 'keydown' : 'keyup', { key, target: controls.view }) }
  function tap(k) { key(k); key(k, false) }
  function click(id) {
    assert.ok(!controls[id].hidden && !controls[id].disabled, 'available control ' + id)
    controls[id].emit('click')
  }
  const send = (data, source = env.parent) => env.emit('message', { source, data })
  const visible = value => observer([{ isIntersecting: value }])
  const size = (w, h) => { env.innerWidth = w; env.innerHeight = h; env.emit('resize'); tick() }
  tick()
  return { state, tick, advance, size, visible, send, click, key, tap, doc, controls, frames, sounds, messages, report, env }
}

test('Cinder Vault is standalone with all three Studio options editable', () => {
  assert.match(html, /<!--kite:three-->/)
  for (const flag of ['assist=true', 'lightJump=false', 'overdrive=false']) assert.equal(html.split(flag).length, 2)
  assert.doesNotMatch(html, /\b(fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage)\b|https?:\/\//i)
})

function begin(g) {
  g.click('primary')
  assert.equal(g.state().state, 'play')
  return g.state()
}

function until(g, predicate, count = 200) {
  for (let i = 0; i < count && !predicate(); i++) g.tick()
  assert.ok(predicate(), 'condition reached within ' + count + ' frames')
}

test('the same Foundry solids stop shots, slide along walls and let players climb the stairs', () => {
  const g = arena()
  const { actors, eye, center, sight, blocked, ground, slide, surfaceDistance } = begin(g)
  const first = actors.find(a => a.type === 'guard')
  const target = { x: first.x, y: center(first), z: first.z }
  const ray = from => new three.Vector3(target.x - from.x, target.y - from.y, target.z - from.z).normalize()
  assert.equal(blocked(eye(), target), false)
  assert.equal(sight(eye(), ray(eye())).victim, first)
  const shielded = { x: 11.1, y: 1.54, z: 10.55 }
  assert.equal(blocked(shielded, target), true)
  assert.ok(surfaceDistance(shielded, ray(shielded)) < 3)
  assert.equal(sight(shielded, ray(shielded), .08).victim, null, 'aim assist respects masonry')
  assert.equal(surfaceDistance(eye(), { x: 0, y: -1, z: 0 }), eye().y)
  assert.equal(surfaceDistance(eye(), { x: 0, y: 0, z: -1 }, 1), 1)
  const wall = { x: 0, y: 0, z: 21.49, r: .42 }
  assert.equal(slide(wall, 0, .18), false)
  assert.equal(slide(wall, .1, .18), true)
  assert.equal(wall.x, .1)
  assert.equal(wall.z, 21.49)
  const stairs = { x: 14.7, y: 0, z: 16.7, r: .42 }
  for (let i = 0; i < 45; i++) {
    const previous = stairs.y
    assert.ok(slide(stairs, 0, -.18))
    assert.ok(stairs.y >= previous && stairs.y - previous <= .34)
  }
  assert.equal(stairs.y, 3.5)
  assert.equal(ground(stairs.x, stairs.z), stairs.y)
})

test('the scattergun consumes a shell, pumps, reloads and swaps to moving plasma bolts', () => {
  const g = arena()
  const { hero, actors, gun } = begin(g)
  assert.deepEqual([...hero.ammo], [8, 24])
  const guard = actors.find(a => a.type === 'guard')
  g.key('f')
  g.advance(80)
  assert.equal(hero.ammo[0], 7)
  assert.ok(hero.kick > 0 && hero.wait > 0)
  assert.ok(guard.hp < guard.maxHp && g.sounds.includes('blast'))
  assert.equal(gun.children[0].visible, true)
  assert.equal(gun.children[1].visible, false)
  g.advance(170)
  assert.ok(gun.getObjectByName('Pump & bolt').position.z > .05)
  assert.equal(hero.ammo[0], 7, 'holding fire cannot bypass the cadence')
  until(g, () => hero.reload > 0)
  g.key('f', false)
  assert.equal(hero.ammo[0], 0)
  assert.ok(g.sounds.includes('reload'))
  until(g, () => hero.reload === 0)
  assert.equal(hero.ammo[0], 8)
  g.tap('q')
  g.advance(240)
  assert.equal(hero.gun, 1)
  assert.equal(gun.children[1].visible, true)
  g.key('f')
  until(g, () => hero.ammo[1] < 24)
  g.key('f', false)
  const round = g.state().rounds.find(b => !b.enemy)
  assert.ok(round && g.sounds.includes('plasma'))
  assert.equal(hero.ammo[1], 23)
  assert.ok(gun.getObjectByName('Induction collar').position.z > 0)
  const initial = round.obj.position.clone()
  g.tick()
  assert.ok(round.obj.position.distanceTo(initial) > .1)
  until(g, () => !g.state().rounds.includes(round))
  assert.equal(round.obj.parent, null)
  g.tap('q')
  assert.deepEqual([...hero.ammo], [8, 23])
})


test('the actual geometry and load indicators stay in frame after rotating the screen', () => {
  const g = arena({ reduced: true })
  assert.equal(g.state().state, 'intro')
  assert.equal(g.frames.size, 0, 'reduced motion leaves the idle menu still')
  g.click('guide')
  assert.match(g.controls.info.textContent, /WASD/)
  const { camera, arms, gun, world } = begin(g)
  assert.ok(world.isScene && camera.isPerspectiveCamera && arms.isPerspectiveCamera)
  assert.ok(world.children.some(m => m.isMesh && m.geometry.attributes.position.count > 10000))
  for (const [w, h] of [[360, 640], [1440, 656]]) {
    g.size(w, h)
    assert.deepEqual(g.report.size, [w, h])
    assert.equal(camera.aspect, w / h)
    assert.equal(arms.aspect, camera.aspect)
    for (const key of ['1', '2']) {
      g.tap(key)
      g.tick()
      gun.updateMatrixWorld(true)
      let cells = 0
      gun.traverseVisible(m => {
        assert.ok(m.matrixWorld.elements.every(Number.isFinite))
        if (!m.isMesh || m.parent.name !== 'Load meter' || !m.material.isMeshBasicMaterial) return
        const positions = m.geometry.attributes.position
        for (let i = 0; i < positions.count; i++) {
          const v = new three.Vector3().fromBufferAttribute(positions, i).applyMatrix4(m.matrixWorld).project(arms)
          assert.ok(Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && Math.abs(v.z) < 1, 'visible ammunition readout')
        }
        cells += m.geometry.drawRange.count / 12
      })
      assert.equal(cells, key === '1' ? 8 : 24)
    }
  }
  const missing = arena({ webgl: false })
  assert.equal(missing.controls.unavailable.hidden, false)
  assert.equal(missing.frames.size, 0)
  assert.equal(missing.report.frames, 0)
})

test('movement collects supplies, respects dash cooldown and cannot tunnel through the perimeter', () => {
  const g = arena()
  const { hero, loot } = begin(g)
  const armor = loot.find(p => p.kind === 'armor' && p.x < 0)
  const before = hero.armor
  g.key('a')
  until(g, () => armor.wait > 0)
  assert.ok(hero.armor > before && !armor.o.visible)
  assert.ok(g.sounds.includes('pickup'))
  g.tap('Shift')
  g.advance(180)
  assert.ok(hero.dash > 1 && g.sounds.includes('dash'))
  g.tap('Shift')
  g.advance(950)
  assert.equal(g.sounds.filter(c => c === 'dash').length, 1)
  assert.ok(hero.x >= -20 + hero.r && hero.x < -19)
  g.key('a', false)
  g.key('ArrowRight')
  g.key('ArrowUp')
  g.advance(145)
  assert.ok(hero.pitch > 0 && hero.yaw > 0)
})

test('running onto a launch pad sends the player above the raised platforms', () => {
  const g = arena()
  const { hero, pads } = begin(g)
  assert.ok(pads.length >= 2)
  g.key('w')
  until(g, () => hero.z < 4.5)
  g.key('w', false)
  g.key('d')
  until(g, () => hero.jumpPad > 0)
  g.key('d', false)
  assert.ok(hero.vy > 0 && !hero.grounded)
  assert.ok(g.sounds.includes('thrust'))
  g.advance(510)
  assert.ok(hero.y > 3.5)
})

test('simultaneous touch controls can move, track, fire and release each pointer independently', () => {
  const g = arena({ touch: true })
  g.size(360, 640)
  const { hero, input } = begin(g)
  assert.equal(g.controls.pad.hidden, false)
  assert.equal(g.doc.pointerLockElement, null)
  const pointer = (surface, type, id, x, y) => surface.emit('pointer' + type, {
    pointerType: 'touch', pointerId: id, clientX: x, clientY: y, button: 0,
  })
  pointer(g.controls.view, 'down', 1, 56, 16)
  pointer(g.controls.view, 'down', 2, 240, 280)
  pointer(g.controls.view, 'move', 2, 294, 258)
  pointer(g.controls.fire, 'down', 3, 314, 528)
  g.advance(160)
  assert.ok(hero.z < 16 && hero.pitch > 0 && hero.yaw > 0 && hero.ammo[0] === 7)
  pointer(g.env, 'up', 2)
  pointer(g.env, 'cancel', 1)
  assert.equal(input.fire, true)
  assert.equal(g.controls.knob.style.transform, '')
  pointer(g.env, 'up', 3)
  assert.equal(input.fire, false)
  pointer(g.controls.swap, 'down', 4)
  pointer(g.controls.jump, 'down', 5)
  pointer(g.controls.dash, 'down', 6)
  g.tick()
  assert.equal(hero.gun, 1)
  assert.ok(hero.y > 0 && hero.dash > 0)
})


test('pause releases held inputs and the mouse on lost focus, hidden previews and WebGL recovery', () => {
  const g = arena()
  const { hero } = begin(g)
  assert.equal(g.doc.pointerLockElement, g.controls.view)
  g.key('w')
  g.advance(280)
  g.tap('p')
  const current = () => [g.state().elapsed, hero.x, hero.z, hero.hp, g.state().actors[0].life]
  const paused = current()
  assert.equal(g.state().state, 'pause')
  assert.equal(g.doc.pointerLockElement, null)
  assert.equal(g.state().keys.size, 0)
  g.advance(1200)
  assert.deepEqual(current(), paused)
  assert.equal(g.frames.size, 0)
  for (const suspend of [
    () => g.doc.exitPointerLock(),
    () => g.env.emit('blur'),
    () => { g.doc.hidden = true; g.doc.emit('visibilitychange') },
    () => g.visible(false),
  ]) {
    begin(g)
    g.key('f')
    suspend()
    g.advance(710)
    assert.equal(g.state().state, 'pause')
    assert.deepEqual(current(), paused)
    assert.equal(g.frames.size, 0)
    g.doc.hidden = false
    g.doc.emit('visibilitychange')
    g.visible(true)
    g.tick()
  }
  begin(g)
  const loss = g.controls.view.emit('webglcontextlost')
  assert.ok(loss.defaultPrevented)
  assert.equal(g.controls.unavailable.hidden, false)
  g.controls.view.emit('webglcontextrestored')
  g.tick()
  assert.equal(g.controls.unavailable.hidden, true)
  assert.deepEqual(current(), paused)
  assert.equal(g.state().state, 'pause')
  g.click('quit')
  assert.equal(g.state().state, 'intro')
})

test('a denied pointer lock falls back to drag aiming, mouse fire and right-click weapon switching', () => {
  const g = arena()
  const view = g.controls.view
  view.requestPointerLock = () => { throw Error('No pointer lock') }
  const { hero } = begin(g)
  assert.equal(g.state().dragMode, true)
  const mouse = { button: 0, pointerId: 1, pointerType: 'mouse', clientX: 270, clientY: 260 }
  view.emit('pointerdown', mouse)
  view.emit('pointermove', { ...mouse, clientX: 300, clientY: 246 })
  g.tick()
  assert.equal(hero.ammo[0], 7)
  assert.ok(hero.pitch > 0 && hero.yaw > 0)
  g.env.emit('pointerup', mouse)
  assert.equal(g.state().input.fire, false)
  view.emit('pointerdown', { ...mouse, button: 2 })
  assert.equal(hero.gun, 1)
})

test('only the parent can restore scores, set boolean options or request a clean frame without advancing time', () => {
  const g = arena()
  const record = score => ({ type: 'kite-vault-record', score })
  const prefs = { type: 'kite-demo-prefs', flags: { assist: false, overdrive: true, lightJump: true } }
  const photo = { type: 'kite-photo', id: 'still' }
  for (const data of [record(812), prefs, photo]) g.send(data, {})
  for (const value of [-1, 0, 1.1, Infinity, NaN, '1200', 1000000]) g.send(record(value))
  assert.equal(g.state().best, 0)
  g.send(record(999999))
  g.send(record(4553))
  assert.equal(g.state().best, 999999)
  assert.match(g.controls.record.textContent, /999999/)
  g.send({ ...prefs, flags: { assist: 0, overdrive: 'true', lightJump: [] } })
  const flags = () => [g.state().assist, g.state().lightJump, g.state().overdrive]
  assert.deepEqual(flags(), [true, false, false])
  const { hero } = begin(g)
  g.send(prefs)
  assert.deepEqual(flags(), [false, true, true])
  g.tap(' ')
  g.key('w')
  g.advance(460)
  assert.ok(hero.y > 2.45 && hero.vz < -10, 'low gravity and overdrive affect movement')
  g.send({ ...photo, id: 1 })
  g.send({ ...photo, id: 'x'.repeat(51) })
  assert.equal(g.messages.length, 0)
  const before = [g.state().elapsed, hero.y, hero.z, g.frames.size]
  g.send(photo)
  assert.deepEqual([g.state().elapsed, hero.y, hero.z, g.frames.size], before)
  assert.equal(g.messages.length, 1)
  assert.deepEqual({ ...g.messages[0] }, {
    ...photo, blob: { source: 'view', type: 'image/png', width: 960, height: 540 },
  })
})

test('a fired plasma bolt damages its target, and a swap cancels a partial reload', () => {
  const g = arena()
  const { hero, actors } = begin(g)
  const guard = actors.find(a => a.type === 'guard')
  g.tap('2')
  g.advance(170)
  g.key('f')
  g.tick()
  g.key('f', false)
  assert.equal(guard.hp, guard.maxHp, 'projectile flight takes time')
  until(g, () => guard.hp < guard.maxHp)
  assert.equal(hero.ammo[1], 23)
  g.tap('r')
  assert.ok(hero.reload > 0)
  g.tap('1')
  assert.equal(hero.reload, 0)
  g.advance(1200)
  assert.deepEqual([...hero.ammo], [8, 23])
})

test('a short click between frames fires once without sticking', () => {
  const g = arena()
  const { hero } = begin(g)
  const event = { pointerType: 'mouse', button: 0, pointerId: 1 }
  g.controls.view.emit('pointerdown', event)
  g.env.emit('pointerup', event)
  g.advance(620)
  assert.equal(hero.ammo[0], 7)
  assert.equal(g.state().input.buffer, 0)
  assert.equal(g.sounds.filter(x => x === 'blast').length, 1)
})

test('dashing into a live fireball sends it back to the attacker and restores armor', () => {
  const g = arena()
  const { hero } = begin(g)
  const distance = b => b.obj.position.distanceTo(new three.Vector3(hero.x,hero.y+1.25,hero.z))
  let fireball
  until(g, () => (fireball = g.state().rounds.find(b => b.enemy && distance(b) < 3.4)))
  const armor = hero.armor
  g.tap('Shift')
  until(g, () => fireball.returned, 7)
  assert.equal(fireball.enemy, false)
  assert.ok(hero.armor > armor)
  until(g, () => !g.state().rounds.includes(fireball))
  assert.ok(fireball.source.hp <= 0)
  assert.ok(g.state().score > 0)
})


// A deterministic player. Read the visible targets, aim with relative mouse
// movement, then walk straight to the blue gate once the room is safe.
function play(g, lastRoom = 2) {
  let enraged = false, peak = 0
  const rooms = new Set(), waves = new Set(), gates = new Set()
  for (let i = 0; i < 2500; i++) {
    const s = g.state()
    if (s.state !== 'play' || s.stage > lastRoom) break
    const h = s.hero
    rooms.add(s.stage)
    waves.add(s.stage + '/' + s.phase)
    if (s.portalOpen) {
      gates.add(s.stage)
      assert.equal(s.actors.length, 0)
    }
    if (s.bossCall) {
      enraged = true
      peak = Math.max(peak, s.actors.length)
    }
    const eye = s.eye()
    const distance = a => Math.hypot(a.x - h.x, a.z - h.z)
    const target = s.actors.filter(a => !s.blocked(eye, { x: a.x, y: s.center(a), z: a.z }))
      .sort((a, b) => distance(a) - distance(b))[0]
    const yaw = target ? Math.atan2(target.x - h.x, h.z - target.z) : 0
    const pitch = target ? Math.atan2(s.center(target) - eye.y, distance(target)) : 0
    g.doc.emit('mousemove', {
      movementX: Math.round(Math.atan2(Math.sin(yaw - h.yaw), Math.cos(yaw - h.yaw)) / .0025),
      movementY: Math.round((h.pitch - pitch) / .0025),
    })
    const hold = (k, on) => { if (s.keys.has(k) !== on) g.key(k, on) }
    hold('f', !!target)
    hold('w', !target && (s.portalOpen || h.z > 0))
    g.tick(42)
  }
  return { rooms: [...rooms], waves: [...waves], gates: [...gates], enraged, peak }
}

test('keyboard and mouse alone can clear every wave, enrage the Warden, escape and start a clean run', () => {
  const g = arena()
  begin(g)
  const run = play(g)
  const { state, score, elapsed } = g.state()
  assert.equal(state, 'won')
  assert.deepEqual(run.rooms, [0, 1, 2])
  assert.deepEqual(run.waves, ['0/0', '0/1', '1/0', '1/1', '2/0'])
  assert.deepEqual(run.gates, [0, 1, 2])
  assert.ok(run.enraged && run.peak >= 3)
  assert.ok(score > 1000 && elapsed > 0 && g.sounds.includes('clear'))
  assert.equal(g.messages.length, 1)
  assert.deepEqual({ ...g.messages[0] }, { type: 'kite-vault-record', score })
  assert.equal(g.doc.pointerLockElement, null)
  assert.equal(g.frames.size, 0)
  const replay = begin(g)
  assert.equal(replay.stage, 0)
  assert.equal(replay.score, 0)
  assert.equal(replay.best, score)
  assert.equal(replay.elapsed, 0)
  assert.equal(replay.portalOpen, false)
  assert.equal(replay.hero.hp, 100)
})

test('a defeat in Cold Storage restores the checkpoint and never overwrites a better saved result', () => {
  const g = arena()
  g.click('skill')
  assert.ok(g.controls.skill.textContent.includes('Hard'))
  g.click('skill')
  assert.ok(g.controls.skill.textContent.includes('Easy'))
  g.send({ type: 'kite-vault-record', score: 999999 })
  begin(g)
  play(g, 0)
  const checkpoint = g.state()
  assert.equal(checkpoint.stage, 1)
  assert.ok(checkpoint.score > 0)
  until(g, () => g.state().state === 'lost', 2600)
  assert.equal(g.state().hero.hp, 0)
  assert.ok(g.sounds.includes('hurt'))
  assert.equal(g.messages.length, 0)
  assert.match(g.controls.primary.textContent, /retry/i)
  const retry = begin(g)
  assert.equal(retry.stage, 1)
  assert.equal(retry.phase, 0)
  assert.equal(retry.hero.hp, 100)
  assert.equal(retry.score, checkpoint.score)
  assert.ok(Math.abs(retry.elapsed - checkpoint.elapsed) < .05)
  assert.equal(retry.best, 999999)
})
