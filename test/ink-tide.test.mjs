import assert from 'node:assert/strict'
import test from 'node:test'
import { mount, picture, samplePng, script } from './ink-player.mjs'

// Exercise the actual pointer and keyboard listeners. The chapter selector
// only shortens setup for boss-specific tests. A full run below uses no skip.
function river(width = 811, height = 524) {
  const game = mount(script + '\nwindow.scene=()=>tide; window.chapter=tideWave;')
  const { canvas, window, flush, pointer, key, resize, els } = game
  resize(width, height)
  const state = window.scene
  function step(ms = 50) {
    // The recorder retains all frames. Discard the display, never the ink.
    canvas.context.operations.length = 0
    flush(ms)
  }
  function until(condition, seconds = 10) {
    for (let i = 0; i < seconds * 20 && !condition(state()); i++) step()
    assert.ok(condition(state()), 'Expected condition at ' + state()?.time + ' seconds')
  }
  function press(k) {
    key(k)
    window.emit('keyup', { key: k })
  }
  function swipe(x, y, span = 75, options = { pointerType: 'touch' }) {
    const { left, top } = canvas.rect
    pointer('down', left + x - span, top + y, options)
    pointer('up', left + x + span, top + y, options)
    step()
  }
  function loop(direction) {
    const { z, koi } = state()
    const x = koi.x, y = koi.y
    for (let i = 0; i <= 24; i++) {
      const theta = direction * Math.PI * 2 * i / 24
      pointer(i === 0 ? 'down' : i === 24 ? 'up' : 'move', x + Math.cos(theta) * 50 * z, y + Math.sin(theta) * 34 * z)
    }
    step()
  }
  function start() {
    els.tide.click()
    step()
    assert.equal(state().state, 'ready')
  }
  return { ...game, state, step, until, press, swipe, loop, start }
}

test('Ink Tide waits for the first stroke, catches a fast sweep in canvas coordinates and leaves the drawing intact', () => {
  const { els, draw, state, step, start, swipe, ink, canvas, pointer, press, sent } = river()
  press('v')
  draw({ pointerType: 'pen', pressure: .6 })
  const original = picture(ink)
  start()
  assert.equal(els.tideHud.hidden, false)
  assert.equal(els.tools.hidden, true)
  assert.match(els.tideAction.textContent, /Swipe through/)
  assert.equal(els.tideHard.hidden, true)
  press('h')
  assert.equal(state().hard, false)
  for (let i = 0; i < 15; i++) step(550)
  assert.equal(state().time, 0)
  assert.equal(state().hp, 5)
  assert.ok(canvas.context.operations.some(op => op.text === 'Ink'))
  canvas.rect.left = 32
  canvas.rect.top = 49
  const fish = state().foes[0]
  pointer('down', fish.x, fish.y, { button: 2 })
  assert.equal(state().pen, null)
  swipe(fish.x, fish.y, fish.r * 1.8)
  assert.equal(state().state, 'playing')
  assert.equal(state().foes.length, 0)
  assert.equal(state().score, 100)
  assert.equal(state().charge, 1)
  assert.ok(state().drops.length)
  assert.equal(canvas.capture, null)
  for (const k of ['Delete', 'k', 'v']) press(k)
  assert.deepEqual(picture(ink), original)
  assert.equal(sent.length, 0)
  els.mode.click()
  assert.equal(state(), null)
  assert.equal(els.tideHud.hidden, true)
  assert.equal(els.tools.hidden, false)
  assert.deepEqual(picture(ink), original)
  els.undo.click()
  assert.notDeepEqual(picture(ink), original)
  els.redo.click()
  assert.deepEqual(picture(ink), original)
})

test('a line laid ahead of the dive blocks a fish after the pen is lifted and fades away', () => {
  const { state, until, swipe, start } = river()
  start()
  swipe(60, 68, 12)
  until(s => s.time > 1.75)
  assert.equal(state().score, 0)
  const { w, h } = state()
  swipe(w / 2, h * .595, w / 2, { pointerType: 'pen' })
  assert.equal(state().score, 0)
  assert.equal(state().pen, null)
  until(s => s.score > 0, 1.4)
  assert.equal(state().hp, 5)
  until(s => s.brush.length === 0, 1.5)
})

test('circling the koi in either direction raises a timed shield, while a crossing scribble does not', () => {
  for (const direction of [1, -1]) {
    const { state, until, swipe, start, loop, press } = river(390, 746)
    start()
    swipe(state().koi.x, state().koi.y, 50)
    assert.equal(state().ward, 0)
    until(s => s.time > 2.2)
    loop(direction)
    assert.ok(state().ward > 2.8)
    until(s => s.time > 4.45)
    assert.ok(state().score > 0)
    assert.equal(state().hp, 5)
    until(s => !s.ward)
    assert.ok(state().cooldown > 0)
    press('q')
    assert.equal(state().ward, 0)
    until(s => !s.cooldown)
    press('q')
    assert.ok(state().ward > 0)
  }
})

test('pointer cancellation, multi-touch, blur, pause, resize and arrow controls cannot leave the brush stuck', () => {
  const { state, canvas, pointer, start, window, frames, step, resize, press, key, els } = river(320, 270)
  start()
  pointer('down', 34, 126)
  pointer('move', 119, 54, { pointerId: 9 })
  pointer('up', 64, 76, { pointerId: 9 })
  assert.equal(canvas.capture, 1)
  assert.equal(state().state, 'ready')
  pointer('cancel', 34, 126)
  assert.equal(canvas.capture, null)
  press(' ')
  pointer('down', 44, 123)
  window.emit('blur')
  step()
  assert.equal(canvas.capture, null)
  assert.equal(state().state, 'paused')
  assert.equal(frames(), 0)
  const time = state().time
  step(10000)
  assert.equal(state().time, time)
  els.tideResume.click()
  step()
  assert.equal(state().state, 'playing')
  assert.equal(state().time, time)
  const x = state().reticle.x
  key('ArrowRight')
  key(' ')
  step()
  assert.ok(state().reticle.x > x)
  assert.ok(state().brush.length > 1)
  window.emit('keyup', { key: ' ' })
  window.emit('keyup', { key: 'ArrowRight' })
  assert.equal(state().pen, null)
  pointer('down', 55, 123)
  resize(811, 524)
  assert.equal(canvas.capture, null)
  assert.ok(state().w > 800)
  els.tidePause.click()
  step()
  assert.equal(frames(), 0)
  press('p')
  assert.equal(state().state, 'playing')
  press('Escape')
  assert.equal(state(), null)
  assert.equal(frames(), 0)
})

test('a dragon telegraph can be crossed, returned to sender and followed up with a separate cut to the exposed pearl', () => {
  const { state, start, window, until, swipe, resize, step } = river()
  start()
  window.chapter(3)
  until(s => s.foes.length === 2)
  assert.ok(state().foes.every(p => p.type === 'fire'))
  until(s => s.boss.beam > 0)
  resize(390, 746)
  const { boss, koi, z } = state()
  const x = (boss.x + 82 * z + koi.x) / 2
  const y = (boss.y + 29 * z + koi.y) / 2
  const hp = boss.hp
  swipe(x, y, 87)
  assert.equal(boss.beam, 0)
  assert.ok(boss.pearl > 0)
  assert.equal(state().returns.length, 1)
  assert.equal(boss.hp, hp)
  swipe(boss.x, boss.y - 24 * z)
  assert.equal(boss.hp, hp - 1)
  assert.equal(boss.pearl, 0)
  until(s => !s.returns.length)
  assert.equal(boss.hp, hp - 2)
  until(s => s.boss.beam > 0, 15)
  const lives = state().hp
  until(s => s.boss.breath > 0)
  assert.equal(state().hp, lives - 1)
  step()
})

test('a whole keyboard run reaches all three chapters, breaks armor, charges a wave, parries the dragon and wins', () => {
  const { state, start, press, step, canvas, sent, els, frames } = river(811, 524)
  start()
  press(' ')
  const waves = new Set()
  let armor = false, parry = false, used = false
  for (let i = 0; i < 1600 && state().state === 'playing'; i++) {
    const s = state()
    waves.add(s.wave)
    armor ||= s.foes.some(fish => fish.type === 'armor' && fish.life === 1)
    parry ||= s.returns.length > 0
    if (s.charge === 5 && !used && s.foes.length > 1) {
      els.tideBurst.click()
      assert.equal(s.charge, 0)
      assert.ok(s.surge > 0)
      assert.equal(els.tideBurst.disabled, true)
      used = true
    }
    if (i % 7 === 0 && (s.foes.some(p => p.y > s.h * .19) || s.boss?.beam || s.boss?.pearl)) press(' ')
    step()
  }
  assert.deepEqual([...waves], [1, 2, 3])
  assert.ok(armor && parry && used)
  assert.equal(state().state, 'won')
  assert.equal(state().boss.hp, 0)
  assert.ok(state().score > 5000)
  assert.deepEqual(sent.map(({ data, origin }) => ({ ...data, origin })), [
    { type: 'kite-bloom-record', tideScore: state().score, tideWon: true, origin: '*' },
  ])
  assert.equal(canvas.hasPointerCapture(1), false)
  for (let i = 0; i < 50; i++) step()
  assert.equal(frames(), 0)
  const final = state().score
  assert.ok(els.tideSummary.textContent.includes(String(final)))
  els.tideAgain.click()
  step()
  assert.equal(state().state, 'ready')
  assert.equal(state().score, 0)
  assert.equal(state().hp, 5)
  assert.equal(state().wave, 1)
  assert.ok(els.tideScore.title.includes(String(final)))
  assert.equal(els.tideHard.hidden, false)
  const count = state().routes.length
  els.tideHard.click()
  assert.equal(state().hard, true)
  assert.ok(state().routes.length > count)
  assert.equal(els.tideHard.attributes.get('aria-pressed'), 'true')
  assert.equal(els.tideScore.textContent, 'Best ' + final)
  press('h')
  assert.equal(state().hard, false)
  assert.ok(els.tideScore.title.includes(String(final)))
})

test('reduced motion stops idle animation without preventing a loss, retry or safe return to Star Bloom', () => {
  const { key, press, step, state, until, reduce, frames, els, sent } = river()
  key('g')
  key(' ')
  const progress = els.stage.textContent
  reduce(true)
  key('t')
  assert.equal(state().state, 'ready')
  assert.equal(frames(), 0)
  press(' ')
  assert.equal(state().drops.length, 0)
  until(s => s.state === 'lost', 30)
  assert.equal(state().hp, 0)
  assert.equal(frames(), 0)
  assert.equal(els.tideAgain.hidden, false)
  assert.deepEqual(sent.map(({ data }) => ({ ...data })), [
    { type: 'kite-bloom-record', tideScore: 100 },
  ])
  press('r')
  assert.equal(state().state, 'ready')
  assert.equal(els.tideHard.hidden, true)
  assert.equal(els.tideScore.textContent, 'Best 100')
  press('Escape')
  step()
  key('g')
  assert.equal(els.stage.textContent, progress)
})

test('only the parent can restore an Ink Tide best or a completed win, independently of Star Bloom', () => {
  const { start, state, send, sent, press, els } = river(320, 270)
  const type = 'kite-bloom-record'
  start()
  send({ type, stage: 3, tideScore: 8000, tideWon: true }, {})
  send({ type: 'kite-ink-prefs', tideScore: 6000, tideWon: true })
  for (const invalid of [-1, 0, 1000000, 25.6, '100', 1.5, {}, null, [100], NaN, Infinity]) {
    send({ type, tideScore: invalid, tideWon: invalid })
  }
  assert.equal(els.tideScore.textContent, '0')
  send({ type, tideScore: 1, tideWon: 'true' })
  assert.equal(els.tideScore.textContent, 'Best 1')
  send({ type, tideScore: 999999, tideWon: 1 })
  assert.equal(els.tideScore.textContent, 'Best 999999')
  press('h')
  assert.equal(state().hard, false)
  assert.equal(els.tideHard.hidden, true)
  send({ type, stage: 1, tideScore: 4200, tideWon: true })
  send({ type, tideScore: 17, tideWon: false })
  assert.equal(els.tideScore.textContent, 'Best 999999')
  assert.equal(els.tideHard.hidden, false)
  press('h')
  assert.equal(state().hard, true)
  press('Escape')
  press('g')
  els.pageMenu.click()
  assert.equal(els.pages.children[1].disabled, false)
  assert.equal(els.pages.children[2].disabled, true)
  assert.equal(sent.length, 0)
})

test('a saved win is available on the first ready screen and does not grant Star Bloom pages', () => {
  const { start, send, sent, press, els } = river()
  send({ type: 'kite-bloom-record', tideScore: 7520, tideWon: true })
  start()
  assert.equal(els.tideScore.textContent, 'Best 7520')
  assert.equal(els.tideHard.hidden, false)
  press('Escape')
  press('g')
  assert.equal(els.pageMenu.disabled, true)
  assert.equal(sent.length, 0)
})

test('a zero-point loss leaves the record untouched and cannot unlock Hard mode', () => {
  const { start, state, swipe, until, sent, press, els } = river()
  start()
  swipe(24, 120, 8)
  until(s => s.state === 'lost', 25)
  assert.equal(state().score, 0)
  assert.equal(sent.length, 0)
  press('r')
  assert.equal(els.tideHard.hidden, true)
})

test('a touch player can finish both regular and unlocked hard runs, including the extra ambushes, on a phone', () => {
  const { start, state, step, swipe, loop, els, canvas } = river(390, 746)
  start()
  for (const hard of [false, true]) {
    if (hard) {
      els.tideAgain.click()
      els.tideHard.click()
      step()
    }
    const s = state()
    assert.equal(s.hard, hard)
    const devices = { isTrusted: true, pointerType: 'touch', pointerId: 4 }
    swipe(s.foes[0].x, s.foes[0].y, 54, devices)
    let circle = false, beam = false, size
    for (let i = 0; i < 1700 && s.state === 'playing'; i++) {
      if (s.boss) size = s.boss.max
      if (!circle && s.time > 6.5) {
        loop(-1)
        circle = true
      } else if (s.charge === 5 && s.foes.length >= 2 && !s.boss) {
        els.tideBurst.click()
      } else if (i % 6 === 0) {
        let target = s.foes.find(p => p.y > s.h * .29 && !p.immune)
        if (s.boss?.beam > 0) {
          target = { x: (s.koi.x + s.boss.x + 82 * s.z) / 2, y: (s.koi.y + s.boss.y + 29 * s.z) / 2 }
          beam = true
        } else if (s.boss?.pearl > 0) target = { x: s.boss.x, y: s.boss.y - 24 * s.z }
        if (target) swipe(target.x, target.y, 48, devices)
      }
      step()
    }
    assert.equal(size, hard ? 15 : 10)
    assert.ok(circle && beam)
    assert.equal(s.state, 'won')
    assert.equal(canvas.capture, null)
    assert.equal(els.tideEnd.textContent, 'River restored')
  }
})

test('action photos stay PNG-only and opening a drawing ends play without absorbing a half-finished gesture', () => {
  const { start, send, sent, pointer, state, canvas, ink, press } = river()
  send({ type: 'kite-photo', id: 'original' })
  const { sketch } = sent.at(-1).data
  const original = picture(ink)
  start()
  press(' ')
  send({ type: 'kite-photo', id: 'battle' })
  const shot = sent.at(-1).data
  assert.equal(shot.blob.type, 'image/png')
  assert.equal('sketch' in shot, false)
  send({ type: 'kite-ink-export' })
  assert.deepEqual({ ...sent.at(-1).data }, { type: 'kite-ink-png', dataUrl: samplePng })
  pointer('down', 10, 70)
  send({ type: 'kite-open-sketch', id: 'open', sketch })
  assert.equal(sent.at(-1).data.ok, true)
  assert.equal(state(), null)
  assert.equal(canvas.capture, null)
  assert.deepEqual(picture(ink), original)
})
