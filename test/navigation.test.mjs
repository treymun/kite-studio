import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Script } from 'node:vm'

const source = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8')
const script = new Script(source + '\n;({show, load, drawPicture, get current(){ return project }})', { filename: 'web/app.js' })
const idle = { id: 'A', title: 'Garden', revision: 1, busy: false, messages: [], images: [], artEnabled: true }
const busy = { ...idle, revision: 2, busy: true, buildId: 'first' }
const finished = { ...idle, revision: 3 }

// Run the real navigation and draw handlers. Only the host, clock, and
// presentation layer are substitutes, so requests can finish in any order.
function client(api) {
  const nodes = {}, timers = new Map()
  let seq = 0, submitPicture
  const noop = () => {}
  const element = () => ({
    style: {}, dataset: {}, value: '', append: noop, close: noop, focus: noop, setAttribute: noop,
    addEventListener(type, handler) { this[type] = handler },
  })
  const context = {
    window: element(), ResizeObserver: class {}, endInspection: noop,
    document: {
      documentElement: element(), createElement: element, querySelectorAll: () => [],
      getElementById: id => nodes[id] ??= element(),
    },
    setTimeout(fn) { timers.set(++seq, fn); return seq },
    clearTimeout(id) { timers.delete(id) },
  }
  const app = script.runInNewContext(context)
  Object.assign(context, {
    api, paint: noop, preview: noop, updateStatus: noop, modal: element,
    field: () => ({ value: 'Draw a lily', focus: noop }),
    submit(_form, _label, callback) { submitPicture = callback },
  })
  return {
    app, prompt: nodes.prompt,
    draw() { app.drawPicture(); return submitPicture() },
    send() { return nodes.chat.onsubmit({ preventDefault: noop }) },
    tick() {
      assert.ok(timers.size, 'a poll must be scheduled')
      const [id, run] = timers.entries().next().value
      timers.delete(id)
      return run()
    },
  }
}

test('a late completion poll for A cannot supersede navigation to B', async () => {
  const status = Promise.withResolvers(), next = Promise.withResolvers()
  const { app, tick } = client(path => {
    if (path === 'projects/A/status') return status.promise
    if (path === 'projects/B') return next.promise
    if (path === 'projects/A') return finished
    assert.fail(path)
  })
  app.show({ ...busy })
  const oldPoll = tick()
  const opening = app.load('B')
  status.resolve(finished)
  await oldPoll
  next.resolve({ ...idle, id: 'B' })
  await opening
  assert.equal(app.current.id, 'B')
})

test('drawing a picture preserves an unrelated chat draft through completion and reload', async () => {
  const { app, tick, prompt, draw } = client((path, body) => {
    if (path === 'projects/A/draw') {
      assert.equal(body.prompt, 'Draw a lily')
      assert.equal(body.expectedRevision, 1)
      return { ...busy }
    }
    if (path === 'projects/A/status' || path === 'projects/A') return { ...finished }
    assert.fail(path)
  })
  app.show({ ...idle })
  prompt.value = 'Keep the first line.\nThen add a pond.'
  prompt.input()
  await draw()
  assert.ok(app.current.busy)
  await tick()
  assert.equal(app.current.revision, 3)
  assert.equal(prompt.value, 'Keep the first line.\nThen add a pond.')
  prompt.value = 'Add a dragonfly too.'
  prompt.input()
  await app.load('A')
  assert.equal(prompt.value, 'Add a dragonfly too.')
})

test('a failed switch resumes polling the original busy project', async () => {
  const status = Promise.withResolvers()
  let polls = 0
  const { app, tick } = client(async path => {
    if (path === 'projects/A/status') return ++polls === 1 ? status.promise : finished
    if (path === 'projects/B') throw Error('Unavailable')
    if (path === 'projects/A') return finished
    assert.fail(path)
  })
  app.show({ ...busy })
  const oldPoll = tick()
  await assert.rejects(app.load('B'), /Unavailable/)
  status.resolve(busy)
  await oldPoll
  assert.equal(app.current.id, 'A')
  await tick()
  assert.equal(polls, 2)
  assert.equal(app.current.busy, false)
  assert.equal(app.current.revision, 3)
})

test('an accepted chat message clears only the submitted text, preserving edits made while sending', async () => {
  for (const draft of ['', 'Save this for the next build.']) {
    const accepted = Promise.withResolvers()
    const { app, tick, prompt, send } = client(path => {
      if (path === 'projects/A/send') return accepted.promise
      if (path === 'projects/A/status' || path === 'projects/A') return { ...finished }
      assert.fail(path)
    })
    app.show({ ...idle })
    prompt.value = '  Add a bridge.  '
    prompt.input()
    const sending = send()
    if (draft) { prompt.value = draft; prompt.input() }
    accepted.resolve({ ...busy })
    await sending
    await tick()
    assert.equal(prompt.value, draft)
  }
})
