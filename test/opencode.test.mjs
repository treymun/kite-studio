import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { OpenCode } from '../host/opencode.mjs'

const project = randomUUID()
const options = { model: 'mock-model', password: 'simulated-only', timeoutMs: 5000 }

async function fixture(t, overrides = {}) {
  const state = { messages: [], paths: [], interrupted: false, ...overrides }
  const server = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const raw = Buffer.concat(chunks).toString()
    const body = req.headers['content-type'] === 'application/json' ? JSON.parse(raw) : raw
    const { pathname: path, searchParams: query } = new URL(req.url, 'http://localhost')
    const send = (data, status = 200) => { res.writeHead(status); res.end(JSON.stringify({ data })) }
    assert.equal(req.headers.authorization, 'Basic ' + Buffer.from('opencode:' + options.password).toString('base64'))
    state.paths.push(path)
    switch (path) {
      case '/api/info':
        if (state.redirect) { res.writeHead(302, { location: '/unexpected' }); return res.end() }
        return res.end(JSON.stringify({ version: '2.7.0' }))
      case '/api/experimental/fs/write':
        assert.equal(query.get('path'), project + '/.kite-project')
        assert.equal(raw, project)
        return send({ path: query.get('location[directory]') + '/' + query.get('path') })
      case '/api/session':
        assert.equal(body.location.directory, '/srv/kite/projects/' + project)
        assert.deepEqual(body.model, { id: options.model, providerID: 'kite' })
        assert.equal(body.permissions[0].effect, 'deny')
        assert.ok(body.permissions.slice(1).every(rule => ['read', 'edit'].includes(rule.action)))
        state.session = { ...body, id: 'ses_123' }
        return send(state.session)
      case '/api/session/ses_123':
        return send(state.session)
      case '/api/session/ses_123/prompt':
        state.lastPrompt = body.text
        assert.ok(body.text.includes('index.html') && body.text.includes('my idea'))
        assert.equal(req.method, 'POST')
        state.messages.unshift({ type: 'user', id: body.id })
        if (!state.wait) state.messages.unshift(
          { type: 'idle', outcome: state.outcome ?? 'succeeded' },
          { type: 'assistant', content: [
            { type: 'reasoning', text: 'internal' }, { type: 'text', text: state.text ?? 'Done' }
          ] })
        return send({ id: body.id, sessionID: 'ses_123' })
      case '/api/session/ses_123/message':
        assert.equal(query.get('order'), 'desc')
        return send(state.messages)
      case '/api/session/ses_123/permission':
        return send(state.request ? [{ id: 'ask' }] : [])
      case '/api/session/ses_123/form':
        return send([])
      case '/api/session/ses_123/interrupt':
        assert.equal(query.get('resume'), 'false')
        state.interrupted = true
        return send({ interrupted: true })
      case '/api/fs/read/index.html':
        assert.equal(query.get('location[directory]'), '/srv/kite/projects/' + project)
        if (state.noFile) return send({}, 404)
        return res.end('<main>game</main>')
      default:
        return send({ message: 'private error' }, 404)
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close(); server.closeAllConnections() })
  const agent = new OpenCode({ ...options, url: 'http://127.0.0.1:' + server.address().port })
  return { agent, state, run: args => agent.run({ id: project, prompt: 'my idea', ...args }) }
}

test('v2 creates one project, reads preview, and resumes only that session', async t => {
  const { agent, state, run } = await fixture(t)
  assert.equal(await agent.check(), true)
  const updates = []
  const first = await run({ onUpdate: update => updates.push(update) })
  assert.ok(!state.lastPrompt.includes('KITE_ART'))
  assert.deepEqual(first, { sessionId: 'ses_123', text: 'Done', html: '<main>game</main>' })
  assert.equal(updates[0].sessionId, first.sessionId)
  state.text = 'Edited'
  assert.equal((await run({ sessionId: first.sessionId, hasArtwork: true })).text, 'Edited')
  assert.ok(state.lastPrompt.includes('window.KITE_ART') && !state.lastPrompt.includes('base64,'))
  assert.equal(state.paths.filter(p => p === '/api/session').length, 1)
  await assert.rejects(run({ sessionId: first.sessionId, id: randomUUID() }), /match this project/)
  state.session.permissions.push({ action: 'shell', resource: '*', effect: 'allow' })
  await assert.rejects(run({ sessionId: first.sessionId }), /settings changed/)
  await assert.rejects(run({ sessionId: 'ses_missing' }), /not found/)
})

test('fenced HTML and data images work when a project file is absent', async t => {
  const { run } = await fixture(t, { text: 'Here\n```html\n<h1>demo</h1>\n```\n![Art](data:image/png;base64,AAAA)', noFile: true })
  const answer = await run()
  assert.equal(answer.html, '<h1>demo</h1>')
  assert.equal(answer.images[0].dataUrl, 'data:image/png;base64,AAAA')
  assert.equal(answer.text, 'Here')
})

test('pending approval interrupts without granting access', async t => {
  const { state, run } = await fixture(t, { wait: true, request: true })
  await assert.rejects(run(), /No permission was granted/)
  assert.ok(state.interrupted)
  assert.ok(!state.paths.some(p => p.endsWith('/reply')))
})

test('cancel interrupts a follow-up and never returns a stale result', async t => {
  const { state, run } = await fixture(t)
  const { sessionId } = await run()
  const controller = new AbortController()
  state.wait = true
  await assert.rejects(run({ sessionId, signal: controller.signal, onUpdate: update => {
    if (update.status === 'Writing a response') controller.abort()
  } }), { name: 'AbortError' })
  assert.ok(state.interrupted)
})

test('fails closed on bad outcomes, path inputs, unsafe URLs and redirects', async t => {
  const { state, agent, run } = await fixture(t, { outcome: 'failed', redirect: true })
  await assert.rejects(run(), /did not finish/)
  await assert.rejects(run({ id: '../' }), /Invalid/)
  await assert.rejects(run({ sessionId: 'ses_1/../../cmd' }), /Invalid/)
  await assert.rejects(agent.check(), /Could not reach/)
  assert.ok(!state.paths.includes('/unexpected'))
  assert.throws(() => new OpenCode({ ...options, url: 'http://vm.local' }), /HTTPS/)
  assert.throws(() => new OpenCode({ ...options, url: 'https://vm.local', root: '/tmp/../x' }), /absolute Linux/)
})
