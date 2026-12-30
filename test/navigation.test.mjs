import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Script } from 'node:vm'

const source = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8')
const ideas = readFileSync(new URL('../web/ideas.js', import.meta.url), 'utf8')
const script = new Script(source + '\n' + ideas + `
;({
  show, load, loadProjects, drawPicture, sample,
  connect(test) {
    host='https://host.example';token='test-only';isTest=test
    return loadProjects()
  },
  get current(){ return project }
})`, { filename: 'web/app.js' })
const idle = { id: 'A', title: 'Garden', revision: 1, busy: false, messages: [], images: [], artEnabled: true }
const busy = { ...idle, revision: 2, busy: true, buildId: 'first' }
const finished = { ...idle, revision: 3 }

// Run the real navigation and draw handlers. Only the host, clock, and
// presentation layer are substitutes, so requests can finish in any order.
function client(api) {
  const nodes = {}, timers = new Map()
  let seq = 0, submitPicture, form
  const noop = () => {}
  const element = () => ({
    style: {}, dataset: {}, value: '', children: [], attributes: {}, close: noop, focus: noop, insertAdjacentHTML: noop,
    append(...items) { this.children.push(...items) },
    prepend(item) { this.children.unshift(item); if (item.id) nodes[item.id] = item },
    setAttribute(key, value) { this.attributes[key] = String(value) },
    querySelector(selector) {
      assert.equal(selector, '[aria-pressed=true]')
      return this.children.find(child => child.attributes['aria-pressed'] === 'true')
    },
    addEventListener(type, handler) { this[type] = handler },
  })
  const context = {
    window: element(), ResizeObserver: class {}, endInspection: noop, remixAvailable: false,
    document: {
      documentElement: element(), createElement: element, querySelectorAll: () => [],
      getElementById: id => id === 'threeQuick' ? nodes[id] : nodes[id] ??= element(),
    },
    setTimeout(fn) { timers.set(++seq, fn); return seq },
    clearTimeout(id) { timers.delete(id) },
  }
  const app = script.runInNewContext(context)
  Object.assign(context, {
    api, paint: context.resizePrompt, preview: noop, updateStatus: noop,
    modal() { return form = element() },
    field: () => ({ value: 'Draw a lily', focus: noop }),
    submit(_form, _label, callback) { submitPicture = callback },
  })
  return {
    app, nodes, prompt: nodes.prompt,
    type(text) { nodes.prompt.value = text; nodes.prompt.input() },
    levels() {
      assert.equal(nodes.thinking.hidden, false)
      assert.notEqual(nodes.thinking.disabled, true)
      nodes.thinking.onclick()
      const menu = form.children.find(item => item.className === 'effortList')
      return Object.fromEntries(menu.children.map(button => [button.dataset.effort, button]))
    },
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

// Supply only a project list, saved revisions and the compact acceptance a
// real host returns. All thinking controls, draft handling and POST bodies
// come from the production scripts, including policy loading on connection.
const policy = { model: 'sample-model', level: 'high', mode: 'effort', choices: ['default', 'low', 'high', 'max'] }
async function paired({ reasoning = policy, testHost = false, beforeAccept } = {}) {
  const library = { projects: [], reasoning }
  const revisions = { A: 1, B: 1 }
  const sent = []
  const studio = client(async (path, body) => {
    if (path === 'projects') return library
    const [, id, action] = path.split('/')
    assert.ok(Object.hasOwn(revisions, id), path)
    if (!body) {
      assert.ok(!action || action === 'status', path)
      return { ...idle, id, revision: revisions[id] }
    }
    const request = { path, body: { ...body } }
    sent.push(request)
    await beforeAccept?.(request)
    const revision = revisions[id] + 1
    revisions[id] += 2
    return { compact: true, revision, busy: true, buildId: 'fixture', message: { role: 'user', text: body.prompt } }
  })
  await studio.app.connect(testHost)
  await studio.app.load('A')
  return { ...studio, sent, library }
}

test('the thinking dialog offers only recognized host choices and applies one exact override per accepted message', async () => {
  const { nodes, levels, type, send, tick, sent, app } = await paired({
    reasoning: { ...policy, choices: [...policy.choices, 'bogus', 'constructor', '__proto__', null, ['medium']] },
  })
  const menu = levels()
  assert.deepEqual(Object.keys(menu), policy.choices)
  assert.equal(menu.high.attributes['aria-pressed'], 'true')
  assert.equal(nodes.thinking.dataset.override, 'no')
  assert.equal(nodes.model.hidden, true)
  assert.match(nodes.thinking.title, /sample-model/)
  menu.max.onclick()
  assert.equal(levels().max.attributes['aria-pressed'], 'true')
  assert.equal(nodes.thinking.dataset.override, 'yes')
  type('  Give my fox a hat.  ')
  await send()
  assert.deepEqual(sent, [{
    path: 'projects/A/send',
    body: { prompt: 'Give my fox a hat.', expectedRevision: 1, compact: true, effort: 'max' },
  }])
  assert.equal(app.current.busy, true)
  assert.equal(nodes.thinking.hidden, true)
  await tick()
  assert.equal(nodes.thinking.dataset.override, 'no')
  assert.equal(levels().high.attributes['aria-pressed'], 'true')
  type('Now make it blue.')
  await send()
  assert.deepEqual(sent[1].body, { prompt: 'Now make it blue.', expectedRevision: 3, compact: true })
})

test('provider default, off and the host level have distinct request shapes', async () => {
  const { levels, type, send, tick, sent, nodes } = await paired({
    reasoning: { ...policy, choices: ['default', 'none', 'low', 'medium', 'high', 'xhigh'] },
  })
  for (const [i, level] of ['default', 'none', 'xhigh', 'high'].entries()) {
    levels().low.onclick()
    levels()[level].onclick()
    assert.equal(nodes.thinking.dataset.override, level === 'high' ? 'no' : 'yes')
    type('Add a kite.')
    await send()
    const body = { prompt: 'Add a kite.', expectedRevision: 1 + 2 * i, compact: true }
    if (level !== 'high') body.effort = level
    assert.deepEqual(sent[i].body, body)
    await tick()
  }
})

test('a model with a thinking budget sends a level only when it differs from the host default', async () => {
  const { levels, type, send, sent, tick } = await paired({
    reasoning: { ...policy, mode: 'budget', level: 'default', choices: ['default', 'low', 'medium', 'high'] },
  })
  levels().medium.onclick()
  type('Make a garden.')
  await send()
  assert.deepEqual(sent[0].body, { prompt: 'Make a garden.', expectedRevision: 1, compact: true, effort: 'medium' })
  await tick()
  assert.equal(levels().default.attributes['aria-pressed'], 'true')
  levels().low.onclick()
  levels().default.onclick()
  type('Plant roses.')
  await send()
  assert.deepEqual(sent[1].body, { prompt: 'Plant roses.', expectedRevision: 3, compact: true })
})

test('the thinking level stays locked while Send awaits a reply and unlocks for retry without changing the selection', async () => {
  const pending = Promise.withResolvers()
  const { nodes, levels, type, send, prompt } = await paired({ beforeAccept: () => pending.promise })
  levels().max.onclick()
  type('Build a tower.')
  const sending = send()
  assert.equal(nodes.thinking.disabled, true)
  type('Add a kite.')
  pending.reject(Object.assign(Error('Request declined'), { status: 400 }))
  await sending
  assert.equal(nodes.thinking.disabled, false)
  assert.equal(levels().max.attributes['aria-pressed'], 'true')
  assert.equal(prompt.value, 'Add a kite.')
})

test('a reload keeps the pending level, switching projects forgets it and late acceptance preserves the new draft', async () => {
  const pending = Promise.withResolvers()
  const { app, nodes, levels, type, prompt, send, sent } = await paired({
    beforeAccept: request => request.path === 'projects/A/send' ? pending.promise : undefined,
  })
  type('Make a tree.')
  levels().max.onclick()
  await app.load('A')
  assert.equal(levels().max.attributes['aria-pressed'], 'true')
  const sending = send()
  await app.load('B')
  assert.equal(nodes.thinking.dataset.override, 'no')
  assert.equal(prompt.value, '')
  type('Make a lake.')
  pending.resolve()
  await sending
  assert.equal(app.current.id, 'B')
  assert.equal(prompt.value, 'Make a lake.')
  assert.equal(levels().high.attributes['aria-pressed'], 'true')
  levels().low.onclick()
  await send()
  assert.deepEqual(sent.map(({ path, body }) => [path, body.effort]),
    [['projects/A/send', 'max'], ['projects/B/send', 'low']])
  await app.load('A')
  assert.equal(levels().high.attributes['aria-pressed'], 'true')
  assert.equal(prompt.value, '')
})

test('fixed and automatic models are read-only and older hosts fall back without leaking a previous selection', async () => {
  for (const [mode, level] of [['effort', 'high'], ['automatic', 'default']]) {
    const { nodes, levels, type, send, sent } = await paired({ reasoning: { ...policy, mode, level, choices: [] } })
    const menu = levels()
    assert.deepEqual(Object.keys(menu), [level])
    assert.equal(menu[level].disabled, true)
    assert.equal(nodes.thinking.dataset.override, 'no')
    type('Add a bridge.')
    await send()
    assert.deepEqual(sent[0].body, { prompt: 'Add a bridge.', expectedRevision: 1, compact: true })
  }
  for (const fallback of [
    undefined, null, {}, { ...policy, level: 'bogus' }, { ...policy, choices: 'high' },
    { ...policy, level: ['high'] }, { ...policy, level: { toString: 'high' } },
    { ...policy, model: [] }, { ...policy, choices: {} },
  ]) {
    const { app, library, nodes, levels, type, send, sent } = await paired()
    levels().max.onclick()
    if (fallback === undefined) delete library.reasoning
    else library.reasoning = fallback
    await app.loadProjects()
    assert.equal(nodes.thinking.hidden, true)
    assert.equal(nodes.model.hidden, false)
    type('Add a boat.')
    await send()
    assert.deepEqual(sent[0].body, { prompt: 'Add a boat.', expectedRevision: 1, compact: true })
  }
})

test('local demos and paired sample hosts never expose or transmit a thinking override', async () => {
  const { app, levels, type, send, sent, nodes } = await paired()
  levels().max.onclick()
  app.sample.html = '<p>Local sample</p>'
  app.show(app.sample)
  assert.equal(nodes.thinking.hidden, true)
  assert.equal(nodes.model.hidden, false)
  type('help')
  await send()
  assert.equal(sent.length, 0)
  assert.equal(app.current.messages.at(-1).role, 'assistant')
  await app.load('A')
  assert.equal(levels().high.attributes['aria-pressed'], 'true')
  const demo = await paired({ testHost: true })
  assert.equal(demo.nodes.thinking.hidden, true)
  demo.type('Add stars')
  await demo.send()
  assert.deepEqual(demo.sent[0].body, { prompt: 'Add stars', expectedRevision: 1, compact: true })
})

test('making a picture neither sends nor spends a pending coding level or its draft', async () => {
  const { levels, type, prompt, draw, send, sent, tick } = await paired()
  type('Make the lily float.')
  levels().low.onclick()
  await draw()
  assert.deepEqual(sent[0], {
    path: 'projects/A/draw', body: { prompt: 'Draw a lily', expectedRevision: 1, compact: true },
  })
  await tick()
  assert.equal(prompt.value, 'Make the lily float.')
  assert.equal(levels().low.attributes['aria-pressed'], 'true')
  await send()
  assert.deepEqual(sent[1], {
    path: 'projects/A/send', body: { prompt: 'Make the lily float.', expectedRevision: 3, compact: true, effort: 'low' },
  })
})

test('a rejected send keeps the exact draft and next level for an explicit retry, including revision conflicts', async () => {
  for (const status of [400, 409, 429]) {
    let reject = true
    const { levels, nodes, type, prompt, send, sent } = await paired({
      beforeAccept() {
        if (reject) throw Object.assign(Error('Try again later'), { status })
      },
    })
    const text = '  Add clouds.\nKeep the moon.  '
    type(text)
    levels().max.onclick()
    await send()
    assert.equal(nodes.toast.textContent, 'Try again later')
    assert.equal(nodes.send.disabled, false)
    assert.equal(prompt.value, text)
    assert.equal(levels().max.attributes['aria-pressed'], 'true')
    assert.equal(sent.length, 1)
    reject = false
    await send()
    assert.deepEqual(sent[1], sent[0])
    assert.deepEqual(sent[1].body, { prompt: text.trim(), expectedRevision: 1, compact: true, effort: 'max' })
  }
})
