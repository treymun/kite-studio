// node test/ink-playtest.mjs [rounds] [--realtime] [--restore] [--fly]
// Follow the visible target and use normal controls, without reading game state.
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { mount, beacon, samplePng, picture } from './ink-player.mjs'

const args = process.argv.slice(2)
const realtime = args.includes('--realtime')
const restore = args.includes('--restore')
const fly = args.includes('--fly')
const rounds = Number(args.find(arg => !['--realtime', '--restore', '--fly'].includes(arg)) ?? 4)
if (!Number.isInteger(rounds) || rounds < 1 || rounds > 500) throw Error('Choose 1 to 500 rounds.')
const sizes = [[811, 524], [320, 270], [390, 746], [1120, 420], [1920, 1080]]
const tools = ['brush', 'vine', 'flower', 'stars', 'eraser']
const devices = ['pen', 'touch', 'mouse']

function verifyPhoto(frame, id) {
  frame.send({ type: 'kite-photo', id })
  const shot = frame.sent.at(-1).data
  assert.equal(shot.id, id)
  assert.equal(shot.blob.type, 'image/png')
  assert.equal(typeof shot.sketch, 'string')
  const reader = mount()
  reader.resize(frame.canvas.rect.width, frame.canvas.rect.height)
  reader.key('Delete')
  reader.send({ type: 'kite-open-sketch', id, sketch: shot.sketch })
  assert.deepEqual({ ...reader.sent.at(-1).data }, { type: 'kite-sketch-result', id, ok: true })
  assert.deepEqual(picture(reader.ink), picture(frame.ink))
  reader.key('z', { ctrlKey: true })
  assert.equal(reader.ink.operations.length, 0)
  reader.key('y', { ctrlKey: true })
  reader.send({ type: 'kite-photo', id })
  assert.equal(reader.sent.at(-1).data.sketch, shot.sketch)
  return shot.sketch.length
}

async function play(round) {
  const frame = mount()
  const { canvas, ink, els, resize, flush, pointer, key, send, sent } = frame
  const [width, height] = sizes[round % sizes.length]
  const start = performance.now()
  let elapsed = 0, inputs = 0, stars = 0
  async function pause(ms) {
    elapsed += ms
    const remaining = start + elapsed - performance.now()
    if (realtime && remaining > 0) await delay(remaining)
  }
  function point(action, x, y, pointerType, pressure = .5) {
    assert.ok(Number.isFinite(x) && Number.isFinite(y))
    pointer(action, x, y, { pointerType, pressure })
    flush()
    // Discard the display recorder's per-frame guides. Ink is a separate layer.
    canvas.context.operations.length = 0
    inputs++
  }
  resize(width, height)
  key('Delete')
  key('k')
  for (const [i, tool] of tools.entries()) {
    const mode = (round + i) % 3
    const device = devices[mode]
    els[tool].click()
    els.fold.click()
    els.counts.children[mode].click()
    els.spin.value = String(((round + i) * 19) % 91 - 45)
    els.spin.emit('input')
    if (i % 2) els.prism.click()
    await pause(200)
    const x = parseFloat(els.spokes.style.left), y = parseFloat(els.spokes.style.top)
    const before = ink.operations.length
    const samples = [128, 84, 52][mode]
    for (let j = 0; j <= samples; j++) {
      const t = j / samples, a = 2 * Math.PI * t + .3 * i
      const r = Math.min(width, height) * (.1 + .14 * t + .04 * Math.sin(5 * a))
      point(j === 0 ? 'down' : j === samples ? 'up' : 'move',
        x + r * Math.cos(a), y + r * Math.sin(a), device, .55 + .4 * Math.sin(2 * a))
      if (j < samples) await pause(2100 / samples)
    }
    const after = ink.operations.length
    assert.ok(after > before)
    assert.equal(canvas.capture, null)
    key('z', { ctrlKey: true })
    assert.equal(ink.operations.length, before)
    await pause(150)
    key('y', { ctrlKey: true })
    assert.equal(ink.operations.length, after)
    await pause(150)
  }
  const marks = ink.operations.length
  assert.ok(ink.operations.some(op => op.mode === 'destination-out'))
  assert.ok(ink.operations.every(op => !op.end || op.end.every(Number.isFinite)))
  const sketchBytes = restore ? verifyPhoto(frame, 'prism') : 0
  key('g')
  const speeds = []
  for (const [stage, count] of [8, 9, 12].entries()) {
    const mode = (stage + round) % 3
    const device = devices[mode], steps = [15, 7, 1][mode], ms = [570, 485, 395][mode]
    speeds.push(ms)
    els.tints.children[(round + stage) % 4].click()
    send({ type: 'kite-ink-prefs', flags: { paper: mode === 1, neon: mode === 0 } })
    await pause(500)
    let prev
    for (let i = 0; i < count; i++) {
      const [x, y] = beacon(els)
      assert.ok(x > 0 && x < canvas.rect.width && y > 0 && y < canvas.rect.height)
      const target = [x + 2 * Math.sin(stars), y + 2 * Math.cos(stars)]
      if (!prev || device === 'mouse') {
        point('down', ...target, device)
        await pause(ms)
      } else {
        for (let j = 1; j <= steps; j++) {
          const t = j / steps
          point('move', prev[0] + (target[0] - prev[0]) * t,
            prev[1] + (target[1] - prev[1]) * t + 3 * Math.sin(t * Math.PI), device)
          await pause(ms / steps)
        }
      }
      if (device === 'mouse' || i + 1 === count) point('up', ...target, device)
      prev = target
      stars++
      if (stage === 1 && i === 3) {
        if (canvas.capture != null) point('up', ...target, device)
        key('Escape')
        assert.equal(ink.operations.length, marks)
        resize(...sizes[(round + 1) % sizes.length])
        key('g')
        prev = null
      }
    }
    assert.equal(els.advance.hidden, false)
    assert.equal(canvas.capture, null)
    await pause(500)
    els.advance.click()
  }
  assert.deepEqual(sent.filter(m => m.data.type === 'kite-bloom-record').map(m => m.data.stage), [1, 2, 3])
  assert.equal(els.tools.hidden, false)
  const garden = ink.operations.length
  els.undo.click()
  assert.equal(ink.operations.length, marks)
  els.redo.click()
  assert.equal(ink.operations.length, garden)
  send({ type: 'kite-ink-export' })
  assert.equal(sent.at(-1).data.dataUrl, samplePng)
  assert.equal(canvas.exported.canvas.context, ink)
  const gardenBytes = restore ? verifyPhoto(frame, 'garden') : 0
  let wingBytes
  if (fly) {
    const source = picture(ink)
    els.fly.click()
    assert.equal(els.flightDock.hidden, false)
    for (let i = 0; i < 5; i++) {
      key(String(1 + ((i * 3 + round) % 5)))
      for (let j = 0; j < 5; j++) { flush(40); await pause(40) }
    }
    for (let i = 0; i < 95 && els.keepWings.hidden; i++) { flush(40); await pause(40) }
    assert.equal(els.keepWings.hidden, false)
    assert.deepEqual(picture(ink), source)
    els.keepWings.click()
    assert.equal(ink.operations.filter(op => op.kind === 'image').length, 4)
    assert.equal(els.tools.hidden, false)
    wingBytes = restore ? verifyPhoto(frame, 'butterfly') : 0
    els.undo.click()
    assert.deepEqual(picture(ink), source)
    els.redo.click()
    assert.equal(ink.operations.filter(op => op.kind === 'image').length, 4)
  }
  return { round, time: new Date().toISOString(), width, height, realtime, speeds, stars, stages: 3,
    ...(fly ? { flowers: 5 } : {}),
    ...(restore ? { restored: fly ? 3 : 2, sketchBytes, gardenBytes, wingBytes } : {}),
    strokes: tools.length, marks, inputs, simulatedMs: Math.round(elapsed), wallMs: Math.round(performance.now() - start) }
}

for (let round = 0; round < rounds; round++) console.log(JSON.stringify(await play(round)))
