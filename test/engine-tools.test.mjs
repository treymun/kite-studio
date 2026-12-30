import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Script } from 'node:vm'
import { engineGuide } from '../host/engines.mjs'
import { OpenCode } from '../host/opencode.mjs'
import { createProviderBridge } from '../host/provider.mjs'

const web = file => readFileSync(new URL('../web/' + file, import.meta.url), 'utf8')
const script = new Script(web('app.js') + '\n' + web('ideas.js') + `
;({
  demos, engineKey, engines, ...window.KiteIdeas,
  pair() { host='https://example.invalid';token='mock';project={id:'new',messages:[]};resizePrompt() },
})`, { filename: 'web/app.js' })
const names = { three: 'Three.js', babylon: 'Babylon.js', canvas: 'Canvas 2D', phaser: 'Phaser',
  matter: 'Matter.js', rot: 'ROT.js', svg: 'SVG.js' }

// Exercise the real button handlers and draft, without rendering the animated style preview.
function planner() {
  const nodes = {}
  const noop = () => {}
  const element = () => ({
    dataset: {}, style: {}, children: [], value: '', attributes: {},
    insertAdjacentHTML: noop, focus: noop, addEventListener: noop, close: noop,
    setAttribute(key, value) { this.attributes[key] = String(value) },
    set id(value) { nodes[value] = this },
    append(...items) { this.children.push(...items) },
    prepend(item) { this.children.unshift(item) },
    insertBefore(item, sibling) { this.children.splice(this.children.indexOf(sibling), 0, item) },
    replaceChildren() { this.children = [] },
    descendants() { return this.children.flatMap(item => [item, ...item.descendants()]) },
    querySelectorAll(selector) {
      assert.equal(selector, '[data-choice]')
      return this.descendants().filter(item => item.dataset.choice)
    },
  })
  const context = {
    window: element(), ResizeObserver: class {}, setTimeout: noop, clearTimeout: noop,
    document: {
      documentElement: element(), createElement: element, querySelectorAll: () => [],
      getElementById: id => id === 'threeQuick' ? nodes[id] : nodes[id] ??= element(),
    },
  }
  const app = script.runInNewContext(context)
  let form
  Object.assign(context, { modal: () => form = element(), previewStyle: noop, mobile: noop })
  const items = () => form.descendants()
  const choices = () => form.querySelectorAll('[data-choice]')
  return {
    app, nodes,
    key: (kind, value, key) => items().find(item => item.dataset[kind] === value)
      .onkeydown({ key, preventDefault: noop }),
    tab: name => items().find(item => item.textContent === name && item.dataset.tab != null).onclick(),
    style: id => items().find(item => item.dataset.style === id).onclick(),
    choices, pick: id => choices().find(item => item.dataset.choice === id).onclick(),
    selected: () => choices().filter(item => item.attributes['aria-pressed'] === 'true').map(item => item.dataset.choice),
    warning: () => items().find(item => item.attributes.role === 'alert').textContent,
    type(value) { nodes.ideaDraft.value = value; nodes.ideaDraft.oninput() },
  }
}

test('Plan project offers every offline engine and switches only the generated line', () => {
  const { nodes, app, tab, choices, pick, selected, type } = planner()
  nodes.options.onclick()
  const original = '  My game\nKeep the orange sky.  '
  type(original)
  tab('Extras')
  pick('phone')
  const base = nodes.ideaDraft.value
  assert.ok(base.startsWith(original + '\n'))
  tab('Tools')
  assert.deepEqual(choices().map(item => item.dataset.choice).sort(), Object.keys(names).sort())
  for (const [id, name] of Object.entries(names)) {
    const copy = choices().find(item => item.dataset.choice === id).descendants().map(el => el.textContent)
    assert.ok(copy.includes(name))
    assert.ok(app.demos.some(demo => copy.some(line => line?.includes(demo.title))), name)
    pick(id)
    assert.deepEqual(selected(), [id])
    const message = nodes.ideaDraft.value
    assert.ok(message.startsWith(base + '\n'))
    assert.ok(message.slice(base.length).includes(name))
    assert.equal(message.slice(base.length + 1).includes('\n'), false)
  }
  pick('svg')
  assert.equal(nodes.ideaDraft.value, base)
  assert.deepEqual(selected(), [])
  pick('matter')
  nodes.ideaApply.onclick()
  assert.equal(app.hasPlan(), nodes.ideaDraft.value)
  assert.equal(nodes.prompt.value, '')
  nodes.options.onclick()
  tab('Tools')
  assert.deepEqual(selected(), ['matter'])
})

test('each demo’s suggested prompt opens with the engine used by its playable source', () => {
  const { app, selected, nodes } = planner()
  for (const demo of app.demos) {
    const source = web((demo.id === 'sample' ? 'starcatcher' : demo.id) + '.html')
    const engine = app.engineKey(source) || 'canvas'
    assert.ok(demo.lesson.engine.includes(names[engine]), demo.title)
    assert.ok(source.includes(demo.lesson.find), demo.title)
    app.open(demo.lesson.prompt)
    assert.equal(nodes.ideaDraft.value, demo.lesson.prompt)
    assert.deepEqual(selected(), [engine], demo.title)
  }
})

test('every demo can switch tools, leave the choice open and undo back to the original message', () => {
  const { app, nodes, selected, pick, type } = planner()
  const subjects = {
    vault: 'floating castle', ridge: 'snow race', signal: 'old library', sample: 'rabbit',
    ember: 'forest adventure', wreck: 'bridge-building', ink: 'paper kite', farm: 'seaside village',
    orbit: 'space flight',
  }
  for (const demo of app.demos) {
    const original = demo.lesson.prompt + ' Keep the trees yellow.\n  Leave this line alone.  '
    app.open(demo.lesson.prompt)
    type(original)
    const before = selected()[0]
    const other = before === 'three' ? 'babylon' : 'three'
    pick(other)
    const changed = nodes.ideaDraft.value
    assert.deepEqual(selected(), [other])
    assert.ok(changed.includes(subjects[demo.id]), demo.title)
    assert.ok(changed.includes(' Keep the trees yellow.\n  Leave this line alone.  '), demo.title)
    assert.ok(!changed.includes(names[before]), demo.title)
    nodes.autoTool.onclick()
    assert.deepEqual(selected(), [])
    assert.equal(nodes.autoTool.attributes['aria-pressed'], 'true')
    assert.ok(nodes.ideaDraft.value.includes(subjects[demo.id]))
    nodes.undoIdea.onclick()
    assert.equal(nodes.ideaDraft.value, changed)
    nodes.undoIdea.onclick()
    assert.equal(nodes.ideaDraft.value, original)
    assert.equal(nodes.undoIdea.disabled, true)
    pick(other)
    type(nodes.ideaDraft.value + '\nAdd a cat.')
    assert.equal(nodes.undoIdea.disabled, true)
    nodes.undoIdea.onclick()
    assert.ok(nodes.ideaDraft.value.endsWith('Add a cat.'))
  }
})

test('automatic choice leaves manually written engines alone and phone controls respect C++', () => {
  const { app, nodes, tab, type, choices, warning, pick } = planner()
  app.pair()
  app.open()
  tab('Tools')
  const original = 'Use SVG.js to draw a plane.'
  type(original)
  nodes.autoTool.onclick()
  assert.equal(nodes.ideaDraft.value, original)
  assert.match(warning(), /different tool/)
  type('Use C++ instead')
  assert.equal(nodes.autoTool.disabled, true)
  tab('Extras')
  const phone = choices().find(item => item.dataset.choice === 'phone')
  assert.equal(phone.disabled, true)
  type('Show me the mountains.')
  assert.equal(phone.disabled, false)
  pick('phone')
  nodes.ideaApply.onclick()
  app.chooseStarter(3)
  assert.match(nodes.prompt.value, /C\+\+/)
  assert.doesNotMatch(nodes.prompt.value, /touch controls/)
})

test('keyboard navigation previews choices without writing until Add this style', () => {
  const { app, nodes, key, type, choices } = planner()
  app.open()
  type('Take me to the moon.')
  key('tab', 0, 'ArrowLeft')
  assert.equal(choices().length, Object.keys(names).length)
  key('tab', 3, 'ArrowRight')
  key('style', 'side', 'ArrowUp')
  assert.equal(nodes.ideaDraft.value, 'Take me to the moon.')
  assert.equal(nodes.addView.attributes['aria-pressed'], 'false')
  nodes.addView.onclick()
  assert.match(nodes.ideaDraft.value, /driving game/)
  assert.match(nodes.ideaDraft.value, /Three\.js/)
  assert.equal(nodes.addView.attributes['aria-pressed'], 'true')
  nodes.undoIdea.onclick()
  assert.equal(nodes.ideaDraft.value, 'Take me to the moon.')
  assert.equal(nodes.addView.attributes['aria-pressed'], 'false')
})

test('Tools backs off for handwritten engines, native projects and full drafts', () => {
  const { app, tab, type, pick, selected, choices, warning, nodes } = planner()
  app.open()
  tab('Tools')
  const original = 'Use BABYLON.JS to help me build a race.'
  type(original)
  assert.deepEqual(selected(), ['babylon'])
  pick('phaser')
  assert.equal(nodes.ideaDraft.value, original)
  assert.match(warning(), /different tool/i)
  type('Build a C++ game')
  assert.ok(choices().every(item => item.disabled))
  type('x'.repeat(5000))
  assert.ok(choices().every(item => !item.disabled))
  pick('three')
  assert.equal(nodes.ideaDraft.value, 'x'.repeat(5000))
  assert.match(warning(), /shorten/i)
})

test('a live draft keeps compatible engines and avoids a second Three.js suggestion', () => {
  for (const [tool, style] of [['babylon', 'race'], ['rot', 'walk'], ['phaser', 'maze']]) {
    const { app, nodes, tab, pick, selected, style: choose } = planner()
    app.pair()
    nodes.options.onclick()
    tab('Tools')
    pick(tool)
    tab('Games')
    choose(style)
    nodes.addView.onclick()
    tab('Tools')
    assert.deepEqual(selected(), [tool])
    assert.doesNotMatch(nodes.ideaDraft.value, /three\.js/i)
    assert.equal(nodes.prompt.value, '')
    nodes.ideaApply.onclick()
    assert.equal(nodes.prompt.value, nodes.ideaDraft.value)
    assert.equal(nodes.threeQuick.hidden, true)
    assert.equal(app.hasPlan(), '')
  }
})

test('switching starters removes picker lines, keeps the idea and respects handwritten engine choices', () => {
  const { app, nodes, tab, type, pick, style } = planner()
  app.pair()
  for (const [starter, expected] of [[1, /Three\.js/], [3, /C\+\+/]]) {
    nodes.options.onclick()
    type('Show a fox.')
    tab('Tools')
    pick('babylon')
    nodes.ideaApply.onclick()
    app.chooseStarter(starter)
    assert.match(nodes.prompt.value, expected)
    assert.match(nodes.prompt.value, /Show a fox\./)
    assert.doesNotMatch(nodes.prompt.value, /Babylon/i)
  }
  app.chooseStarter(1)
  nodes.options.onclick()
  tab('Tools')
  pick('babylon')
  assert.doesNotMatch(nodes.ideaDraft.value, /Three\.js/)
  assert.match(nodes.ideaDraft.value, /Babylon\.js/)
  const handwritten = 'Use Phaser for my forest.'
  type(handwritten)
  tab('Games')
  style('race')
  assert.equal(nodes.addView.disabled, true)
  assert.match(nodes.viewTech.textContent, /different tool/)
  style('maze')
  assert.equal(nodes.addView.disabled, false)
  nodes.ideaApply.onclick()
  for (const starter of [1, 3]) {
    app.chooseStarter(starter)
    assert.equal(nodes.prompt.value, handwritten)
    assert.match(nodes.toast.textContent, /different tool/)
  }
})

test('model guidance covers precisely the supported offline markers and compact Babylon API', () => {
  const { app } = planner()
  const markers = [...engineGuide.matchAll(/<!--kite:(\w+)-->/g)]
  assert.deepEqual(markers.map(match => match[1]).sort(), Object.keys(app.engines).sort())
  for (const [marker, key] of markers) {
    assert.equal(app.engineKey('<!DOCTYPE html>' + marker), key)
    assert.ok(engineGuide.includes(names[key].replace('.js', '')), key)
  }
  assert.match(engineGuide, /Canvas 2D with no marker/)
  assert.match(engineGuide, /one library per page/i)
  assert.match(engineGuide, /after the doctype/i)
  assert.match(engineGuide, /No CDN/i)
  for (const term of ['THREE', 'BABYLON', 'VertexData', 'ShaderMaterial', 'vertexSource', 'fragmentSource']) {
    assert.ok(engineGuide.includes(term), term)
  }
  assert.match(engineGuide, /MeshBuilder.*unavailable/)
})

test('OpenCode sends the shared engine instructions in every workspace mode', async t => {
  const prompts = []
  const sessionID = 'ses_fixture'
  let turn
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const { pathname: path, searchParams: query } = new URL(url)
    const send = data => Response.json({ data })
    if (path.endsWith('/fs/write')) return send({ path: query.get('location[directory]') + '/' + query.get('path') })
    if (path.endsWith('/session')) return send({ ...JSON.parse(init.body), id: sessionID })
    if (path.endsWith('/prompt')) {
      turn = JSON.parse(init.body)
      prompts.push(turn.text)
      return send({ id: turn.id, sessionID })
    }
    if (path.endsWith('/message')) return send([
      { type: 'idle', outcome: 'succeeded' },
      { type: 'assistant', content: [{ type: 'text', text: 'Done' }] },
      { type: 'user', id: turn.id },
    ])
    if (path.endsWith('/permission') || path.endsWith('/form')) return send([])
    if (path.includes('/fs/read/')) return new Response(null, { status: 404 })
    assert.fail(path)
  })
  const prompt = 'Build a bridge with Matter.js.'
  for (const mode of [{}, { native: true }, { textOnly: true }]) {
    const agent = new OpenCode({ ...mode, url: 'https://example.invalid', password: 'fixture', model: 'fixture' })
    await agent.run({ id: randomUUID(), prompt })
    assert.ok(prompts.at(-1).includes(engineGuide))
    assert.ok(prompts.at(-1).endsWith(prompt))
  }
  assert.equal(prompts.length, 3)
})

test('the text-only bridge supplies the same engine guide even when replacing upstream instructions', async t => {
  const usageDir = mkdtempSync(join(tmpdir(), 'kite-tools-'))
  t.after(() => rmSync(usageDir, { recursive: true, force: true }))
  const token = 'fixture-only-'.repeat(3)
  let sent
  const server = createProviderBridge({
    KITE_TEXT_ONLY: '1', KITE_MODEL: 'fixture', KITE_VM_TOKEN: token, KITE_PROVIDER_KEY: 'fixture-key-only-123',
  }, {
    usageDir,
    request: async (_, init) => {
      sent = JSON.parse(init.body).messages
      return Response.json({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: 'Done' } }] })
    },
  })
  server.listen(0, '127.0.0.1')
  t.after(() => { server.close(); server.closeAllConnections() })
  await once(server, 'listening')
  const user = { role: 'user', content: 'Build a Phaser game.' }
  const response = await fetch('http://127.0.0.1:' + server.address().port + '/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'fixture', messages: [{ role: 'system', content: 'Replace me' }, user] }),
  })
  assert.equal(response.status, 200)
  await response.json()
  assert.equal(sent[0].role, 'system')
  assert.ok(sent[0].content.includes(engineGuide))
  assert.deepEqual(sent.slice(1), [user])
})
