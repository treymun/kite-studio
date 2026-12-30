import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { createStudio } from '../host/studio.mjs'
import { ExampleAgent } from '../host/example.mjs'

const desktop = 'https://studio.kite.example'
const pages = 'https://treymun.github.io'
const privateSite = 'https://studio.private.example'
const projects = '/api/projects'
const minute = 60_000

function directory(t) {
  const dir = mkdtempSync(join(tmpdir(), 'kite-studio-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

async function start(t, run, dir = directory(t), options = {}) {
  let clock = Date.parse('2026-01-01T00:00:00Z')
  const studio = createStudio({
    agent: { run }, dir, publicOrigin: privateSite, now: () => clock, ...options,
  })
  const { server, issueCode } = studio
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  const stop = async () => {
    if (!server.listening) return
    const closed = once(server, 'close')
    server.close()
    server.closeAllConnections()
    await closed
  }
  t.after(stop)

  async function api(path, expected, token, body, extras = {}) {
    const reply = await fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        'content-type': 'application/json', origin: desktop,
        ...(token ? { authorization: 'Bearer ' + token } : {}), ...extras,
      },
      body: JSON.stringify(body),
    })
    const data = await reply.json()
    assert.equal(reply.status, expected, path + ' returned ' + reply.status + ' ' + (data.error || ''))
    return data
  }
  async function pair(code = issueCode()) {
    const { token } = await api('/api/pair', 200, null, { code })
    assert.match(token, /^[A-Za-z0-9_-]{43}$/)
    return token
  }
  async function idle(path, token) {
    for (let tries = 0; tries < 200; tries++) {
      const view = await api(path, 200, token)
      if (!view.busy) return view
      await sleep(10)
    }
    assert.fail('Mock build still active')
  }
  return { ...studio, api, base, pair, stop, idle, advance: ms => { clock += ms } }
}

test('one-time codes expire in ten minutes, lock after six misses, and device access expires after seven days', async t => {
  const { issueCode, pair, api, advance } = await start(t)
  await api(projects, 401)
  const code = issueCode()
  const token = await pair(' ' + code.toLowerCase() + ' ')
  await api('/api/pair', 403, null, { code })
  const expired = issueCode()
  advance(10 * minute)
  await api('/api/pair', 403, null, { code: expired })
  const locked = issueCode()
  for (let i = 0; i < 6; i++) await api('/api/pair', 403, null, { code: 'wrong' })
  await api('/api/pair', 403, null, { code: locked })
  const replaced = issueCode()
  const valid = issueCode()
  await api('/api/pair', 403, null, { code: replaced })
  const second = await pair(valid)
  advance(7 * 24 * 60 * minute - 10 * minute)
  await api(projects, 401, token)
  await api(projects, 200, second)
  await api('/api/disconnect', 200, second, {})
  await api(projects, 401, second)
})

test('saved device access expires across restarts and an unsaved pairing is never counted', async t => {
  const dir = directory(t)
  const blocked = join(dir, 'devices.json.tmp')
  const options = { persist: true }
  const first = await start(t, undefined, dir, options)
  mkdirSync(blocked)
  await first.api('/api/pair', 500, null, { code: first.issueCode() })
  assert.equal(first.paired(), 0)
  rmdirSync(blocked)
  const token = await first.pair()
  assert.equal(first.paired(), 1)
  assert.equal(readFileSync(join(dir, 'devices.json'), 'utf8').includes(token), false)
  await first.stop()
  const second = await start(t, undefined, dir, options)
  assert.equal(second.paired(), 1)
  await second.api(projects, 200, token)
  second.advance(7 * 24 * 60 * minute)
  assert.equal(second.paired(), 0)
  await second.api(projects, 401, token)
})

test('allowlist checks both origin and host, and no project data is present in a preflight', async t => {
  const { pair, api, base } = await start(t)
  const token = await pair()
  for (const origin of [desktop, privateSite, base]) {
    const reply = await fetch(base + projects, { method: 'OPTIONS', headers: { origin } })
    assert.equal(reply.status, 204)
    assert.equal(reply.headers.get('access-control-allow-origin'), origin)
    assert.equal(await reply.text(), '')
  }
  for (const origin of ['null', desktop + '.untrusted.test', 'http://studio.private.example']) {
    await api(projects, 403, token, undefined, { origin })
  }
  const req = request(base + projects, { headers: { host: 'injected.example', authorization: 'Bearer ' + token } })
  req.end()
  const [response] = await once(req, 'response')
  response.resume()
  assert.equal(response.statusCode, 403)
  await api('/host/studio.mjs', 404, token)
})

// Reproduce the relay's Host header over the fixture's loopback socket.
// fetch() would replace this header with the socket's local destination.
async function browser(studio, path, expected, { token, body, origin = pages, host = new URL(privateSite).host, preflight } = {}) {
  const headers = { origin, host }
  if (token) headers.authorization = 'Bearer ' + token
  if (body) headers['content-type'] = 'application/json'
  if (preflight) {
    headers['access-control-request-method'] = preflight
    headers['access-control-request-headers'] = 'authorization, content-type'
  }
  const req = request(studio.base + path, { headers, method: preflight ? 'OPTIONS' : body ? 'POST' : 'GET' })
  const response = once(req, 'response')
  req.end(body && JSON.stringify(body))
  const [res] = await response
  let text = ''
  res.setEncoding('utf8')
  for await (const part of res) text += part
  assert.equal(res.statusCode, expected, path)
  if (res.headers['access-control-allow-origin']) {
    assert.equal(res.headers['access-control-allow-origin'], pages)
    assert.equal(res.headers.vary, 'Origin')
    assert.equal(res.headers['access-control-allow-credentials'], undefined)
  } else {
    assert.equal(expected, 403)
  }
  if (expected === 204) {
    assert.equal(text, '')
    assert.match(res.headers['access-control-allow-methods'], new RegExp(preflight))
    assert.match(res.headers['access-control-allow-headers'], /Authorization, Content-Type/i)
  }
  return { headers: res.headers, data: text ? JSON.parse(text) : undefined }
}

test('Pages is allowed only at a configured API-only HTTPS relay with its exact public Host', async t => {
  const gateway = await start(t, undefined, directory(t), { apiOnly: true })
  const code = gateway.issueCode()
  for (const origin of ['null', pages + '.example', pages + '/kite-studio/', 'http://treymun.github.io', 'https://other.github.io', pages + ':8443']) {
    const { headers } = await browser(gateway, '/api/pair', 403, { origin, body: { code } })
    assert.equal(headers['access-control-allow-origin'], undefined)
  }
  const badRoutes = [
    [gateway, new URL(gateway.base).host],
    [gateway, 'another.private.example'],
    [await start(t), new URL(privateSite).host],
    [await start(t, undefined, directory(t), { apiOnly: true, publicOrigin: 'http://studio.private.example' }), new URL(privateSite).host],
  ]
  const local = await start(t, undefined, directory(t), { publicOrigin: undefined })
  badRoutes.push([local, new URL(local.base).host])
  for (const [studio, host] of badRoutes) {
    const { headers } = await browser(studio, '/api/pair', 403, { host, preflight: 'POST' })
    assert.equal(headers['access-control-allow-origin'], undefined)
    await browser(studio, '/api/pair', 403, { host, body: { code } })
  }
  await browser(gateway, '/api/pair', 204, { preflight: 'POST' })
  await browser(gateway, projects, 204, { preflight: 'GET' })
  await browser(gateway, projects, 401)
  const { data: { token } } = await browser(gateway, '/api/pair', 200, { body: { code } })
  assert.match(token, /^[A-Za-z0-9_-]{43}$/)
  await gateway.api('/api/pair', 403, null, { code })
  await browser(gateway, '/index.html', 404, { token })
  await browser(gateway, '/connection.json', 404, { token })
})

test('Pages and installed devices share projects but only installed device grants survive restart', async t => {
  const dir = directory(t)
  const access = join(dir, 'devices.json')
  const events = []
  const options = { apiOnly: true, persist: true, onDevices: (n, clear) => events.push([n, clear]) }
  const first = await start(t, undefined, dir, options)
  const { data: { token } } = await browser(first, '/api/pair', 200, { body: { code: first.issueCode() } })
  assert.equal(existsSync(access), false)
  const regular = await first.pair()
  assert.equal(first.paired(), 2)
  assert.deepEqual(events, [[1, true], [2, true]])
  const disk = readFileSync(access, 'utf8')
  assert.equal(JSON.parse(disk).length, 1)
  assert.equal(disk.includes(token), false)
  await first.api(projects, 401, token)
  await browser(first, projects, 401, { token: regular })
  const { data: { id } } = await browser(first, projects, 201, { token, body: { title: 'Sky' } })
  assert.equal((await first.api(projects + '/' + id, 200, regular)).title, 'Sky')
  const { data } = await browser(first, projects, 200, { token })
  assert.equal(data.projects[0].id, id)
  await first.stop()
  const second = await start(t, undefined, dir, options)
  assert.equal(second.paired(), 1)
  await second.api(projects, 200, regular)
  await browser(second, projects, 401, { token })
  const another = await browser(second, '/api/pair', 200, { body: { code: second.issueCode() } })
  await browser(second, '/api/disconnect', 200, { token: another.data.token, body: {} })
  await browser(second, projects, 401, { token: another.data.token })
  assert.deepEqual(events.at(-1), [1, false])
  assert.equal(readFileSync(access, 'utf8'), disk)
  const latest = await browser(second, '/api/pair', 200, { body: { code: second.issueCode() } })
  second.revoke()
  assert.deepEqual(events.at(-1), [0, true])
  assert.equal(second.paired(), 0)
  await browser(second, projects, 401, { token: latest.data.token })
  await second.api(projects, 401, regular)
  assert.deepEqual(JSON.parse(readFileSync(access, 'utf8')), [])
})

test('the host count drops idle browser grants at eight hours without disturbing regular devices or a new code', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const events = []
  const studio = await start(t, undefined, directory(t), {
    apiOnly: true, onDevices: (n, clear) => events.push([n, clear]),
  })
  const regular = await studio.pair()
  const { data: { token } } = await browser(studio, '/api/pair', 200, { body: { code: studio.issueCode() } })
  const untilExpiry = 8 * 60 * minute - 1
  studio.advance(untilExpiry)
  t.mock.timers.tick(untilExpiry)
  assert.equal(studio.paired(), 2)
  await browser(studio, projects, 200, { token })
  const pending = studio.issueCode()
  studio.advance(1)
  t.mock.timers.tick(1)
  assert.deepEqual(events, [[1, true], [2, true], [1, false]])
  assert.equal(studio.paired(), 1)
  await browser(studio, projects, 401, { token })
  await studio.api(projects, 200, regular)
  await browser(studio, '/api/pair', 200, { body: { code: pending } })
})

test('the local studio serves appearance assets and the API-only route keeps them private', async t => {
  const local = await start(t)
  const relay = await start(t, undefined, directory(t), { apiOnly: true })
  const token = await relay.pair()
  const files = [
    ['app.js', 'application/javascript'], ['style.css', 'text/css'],
    ['ideas.js', 'application/javascript'], ['ideas.css', 'text/css'],
    ['vault.html', 'text/html'], ['vault.jpg', 'image/jpeg'],
    ['ridge.html', 'text/html'], ['signal.html', 'text/html'], ['ember.html', 'text/html'], ['wreck.html', 'text/html'], ['farm.html', 'text/html'],
    ['ridge.jpg', 'image/jpeg'], ['signal.jpg', 'image/jpeg'], ['sample.jpg', 'image/jpeg'], ['orbit.jpg', 'image/jpeg'], ['ink.jpg', 'image/jpeg'], ['ember.jpg', 'image/jpeg'], ['wreck.jpg', 'image/jpeg'], ['farm.jpg', 'image/jpeg'],
    ['babylon.min.js', 'application/javascript'], ['rot.min.js', 'application/javascript'], ['phaser.min.js', 'application/javascript'], ['matter.min.js', 'application/javascript'], ['svg.min.js', 'application/javascript'],
    ['babylon-license.txt', 'text/plain'], ['rot-license.txt', 'text/plain'], ['phaser-license.txt', 'text/plain'], ['matter-license.txt', 'text/plain'], ['svg-license.txt', 'text/plain'],
    ['aurora.png', 'image/png'], ['dawn.png', 'image/png'], ['dusk.png', 'image/png'],
  ]
  for (const [name, mime] of files) {
    const response = await fetch(local.base + '/' + name)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-type').split(';')[0], mime)
    assert.ok((await response.arrayBuffer()).byteLength)
    await relay.api('/' + name, 401)
    await relay.api('/' + name, 404, token)
  }
})

test('project titles and prompts are bounded and only generated IDs select a workspace', async t => {
  const { api, pair } = await start(t)
  const token = await pair()
  for (const title of ['', '  ', 12, 'x'.repeat(57)]) await api(projects, 400, token, { title })
  await api(projects, 415, token, { title: 'title' }, { 'content-type': 'text/plain' })
  const project = await api(projects, 201, token, { id: '../../secret', title: '  A game  ', sessionId: 'stolen' })
  assert.match(project.id, /^[a-f0-9-]{36}$/)
  assert.equal(project.title, 'A game')
  assert.equal(project.sessionId, undefined)
  const path = projects + '/' + project.id
  for (const prompt of [null, ' ', 'x'.repeat(5001)]) await api(path + '/send', 400, token, { prompt })
  await api(path + '/send', 413, token, { prompt: 'x'.repeat(33000) })
  assert.deepEqual((await api(path, 200, token)).messages, [])
  for (let i = 1; i < 16; i++) await api(projects, 201, token, { title: 'Game ' + i })
  await api(projects, 409, token, { title: 'Game 17' })
})

test('renaming, archiving and restoring preserve the same project, images, code and private session across restarts', async t => {
  const dir = directory(t)
  const calls = []
  const run = async ({ id, sessionId }) => {
    calls.push({ id, sessionId })
    return { sessionId: 'original-session', text: 'Finished', html: '<canvas></canvas>', cpp: 'int main() {}',
      images: [{ name: 'Picture', dataUrl: 'data:image/png;base64,iVBORw0KGgo=' }] }
  }
  const first = await start(t, run, dir)
  const token = await first.pair()
  const { id } = await first.api(projects, 201, token, { title: 'Sketch' })
  const path = projects + '/' + id
  await first.api(path + '/send', 202, token, { prompt: 'Start' })
  const built = await first.idle(path, token)
  first.advance(minute)
  const renamed = await first.api(path + '/rename', 200, token, { title: '  Garden 🌷  ' })
  assert.deepEqual(renamed, { id, title: 'Garden 🌷', busy: false, modified: built.modified + minute, revision: built.revision + 1 })
  assert.deepEqual(await first.api(path, 200, token), { ...built, ...renamed })
  first.advance(minute)
  const archived = await first.api(path + '/archive', 200, token, {})
  assert.deepEqual(archived, { ...renamed, modified: renamed.modified + minute, revision: renamed.revision + 1 })
  assert.deepEqual((await first.api(projects, 200, token)).projects, [])
  assert.deepEqual((await first.api(projects + '/archived', 200, token)).projects, [archived])
  await first.stop()

  const second = await start(t, run, dir)
  second.advance(3 * minute)
  const fresh = await second.pair()
  assert.deepEqual((await second.api(projects + '/archived', 200, fresh)).projects, [archived])
  await second.api(path, 409, fresh)
  await second.api(path + '/status', 409, fresh)
  for (const action of ['archive', 'draw', 'send', 'stop']) {
    await second.api(path + '/' + action, 409, fresh, action === 'archive' ? {} : { prompt: 'Wait' })
  }
  const update = await second.api(path + '/rename', 200, fresh, { title: 'Bloom' })
  const restored = await second.api(path + '/restore', 200, fresh, {})
  assert.deepEqual(restored, { ...update, revision: update.revision + 1 })
  assert.deepEqual(await second.api(path, 200, fresh), { ...built, ...restored })
  assert.deepEqual((await second.api(projects + '/archived', 200, fresh)).projects, [])
  assert.deepEqual((await second.api(projects, 200, fresh)).projects, [restored])
  await second.api(path + '/restore', 409, fresh, {})
  await second.api(path + '/send', 202, fresh, { prompt: 'Continue' })
  await second.idle(path, fresh)
  assert.deepEqual(calls, [{ id, sessionId: undefined }, { id, sessionId: 'original-session' }])
})

test('project management checks pairing, titles, JSON, action fields, IDs and busy state', async t => {
  const pending = Promise.withResolvers()
  const { api, pair, idle } = await start(t, () => pending.promise)
  const token = await pair()
  const project = await api(projects, 201, token, { title: 'Untouched' })
  const path = projects + '/' + project.id
  await api(projects + '/archived', 401)
  await api(projects + '/not-a-uuid/archive', 404, token, {})
  await api(path + '/rename', 415, token, { title: 'Name' }, { 'content-type': 'text/plain' })
  for (const title of [null, ' ', 'two\nlines', 'x'.repeat(57), '\u200b', 'A\u202eB']) {
    await api(path + '/rename', 400, token, { title })
    await api(projects, 400, token, { title })
  }
  for (const action of ['archive', 'restore', 'rename']) {
    await api(path + '/' + action, 401, null, {})
    await api(path + '/' + action, 405, token)
    await api(path + '/' + action, 400, token, { title: 'Changed', id: 'other' })
  }
  assert.deepEqual(await api(path, 200, token), project)
  await api(path + '/send', 202, token, { prompt: 'Start' })
  for (const action of ['archive', 'restore', 'rename']) {
    await api(path + '/' + action, 409, token, action === 'rename' ? { title: 'New name' } : {})
  }
  pending.resolve({ text: 'Done' })
  assert.equal((await idle(path, token)).title, project.title)
})

test('archiving frees an active slot while total capacity includes archived projects', async t => {
  const dir = directory(t)
  const records = Array.from({ length: 63 }, (_, n) => ({
    id: '00000000-0000-4000-8000-' + String(n).padStart(12, '0'), title: 'Project ' + n,
    modified: n, messages: [], html: '', images: [], busy: false, status: '',
    ...(n >= 16 && { archived: true }),
  }))
  writeFileSync(join(dir, 'projects.json'), JSON.stringify(records))
  const { api, pair } = await start(t, undefined, dir)
  const token = await pair()
  const active = projects + '/' + records[0].id
  const archived = projects + '/' + records[16].id
  assert.equal((await api(projects, 200, token)).projects.length, 16)
  await api(archived + '/restore', 409, token, {})
  await api(projects, 409, token, { title: 'No active slots' })
  await api(active + '/archive', 200, token, {})
  const next = await api(projects, 201, token, { title: 'Last slot' })
  await api(projects + '/' + next.id + '/archive', 200, token, {})
  await api(projects, 409, token, { title: 'Too many saved' })
  await api(archived + '/restore', 200, token, {})
  assert.equal((await api(projects, 200, token)).projects.length, 16)
  assert.equal((await api(projects + '/archived', 200, token)).projects.length, 48)
})

test('a failed metadata write leaves both libraries unchanged', async t => {
  const dir = directory(t)
  const { api, pair } = await start(t, undefined, dir)
  const token = await pair()
  const original = await api(projects, 201, token, { title: 'Garden' })
  const path = projects + '/' + original.id
  const blocked = join(dir, 'projects.json.tmp')
  mkdirSync(blocked)
  await api(path + '/archive', 500, token, {})
  await api(path + '/rename', 500, token, { title: 'Try' })
  assert.deepEqual(await api(path, 200, token), original)
  assert.deepEqual((await api(projects + '/archived', 200, token)).projects, [])
  rmdirSync(blocked)
  const archived = await api(path + '/archive', 200, token, {})
  mkdirSync(blocked)
  await api(path + '/restore', 500, token, {})
  assert.deepEqual((await api(projects + '/archived', 200, token)).projects, [archived])
  assert.deepEqual((await api(projects, 200, token)).projects, [])
})

test('archiving on one device prevents a prompt still uploading from another device from starting a job', async t => {
  let calls = 0
  const { server, base, api, pair } = await start(t, async () => { calls++; return { text: 'Unexpected' } })
  const artist = await pair()
  const editor = await pair()
  const path = projects + '/' + (await api(projects, 201, artist, { title: 'Sketch' })).id
  const received = once(server, 'request')
  const pending = request(base + path + '/send', {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + artist },
  })
  const reply = once(pending, 'response')
  pending.write('{"prompt":"Make ')
  await received
  await api(path + '/archive', 200, editor, {})
  pending.end('a game"}')
  const [response] = await reply
  response.resume()
  assert.equal(response.statusCode, 409)
  assert.equal(calls, 0)
  await api(path + '/restore', 200, editor, {})
  assert.deepEqual((await api(path, 200, artist)).messages, [])
})

test('a follow-up after restart uses the same hidden OpenCode session and preserves the last good preview', async t => {
  const dir = directory(t)
  const calls = []
  const run = async ({ id, sessionId, prompt, onUpdate }) => {
    calls.push({ id, sessionId, prompt })
    onUpdate({ sessionId: 'private-session', status: 'Drawing' })
    return {
      text: 'Ready', sessionId: 'private-session',
      html: calls.length === 1 ? '<canvas></canvas>' : undefined,
      images: [
        { dataUrl: 'https://untrusted.example/test.png' },
        { name: 'Badge', dataUrl: 'data:image/png;base64,iVBORw0KGgo=' },
      ],
    }
  }
  const first = await start(t, run, dir)
  const token = await first.pair()
  const { id } = await first.api(projects, 201, token, { title: 'Race' })
  const path = projects + '/' + id
  const accepted = await first.api(path + '/send', 202, token, { prompt: ' Draw a car ', sessionId: 'invalid' })
  assert.equal(accepted.busy, true)
  const built = await first.idle(path, token)
  assert.equal(built.html, '<canvas></canvas>')
  assert.equal(built.images.length, 1)
  assert.equal(built.images[0].name, 'Badge')
  assert.equal(built.sessionId, undefined)
  assert.ok(!readFileSync(join(dir, 'projects.json'), 'utf8').includes(token))
  await first.stop()
  const second = await start(t, run, dir)
  await second.api(projects, 401, token)
  const fresh = await second.pair()
  const list = (await second.api(projects, 200, fresh)).projects
  assert.deepEqual(list.map(p => p.title), ['Race'])
  assert.equal(list[0].messages, undefined)
  await second.api(path + '/send', 202, fresh, { prompt: 'Add headlights' })
  const result = await second.idle(path, fresh)
  assert.deepEqual(calls, [
    { id, sessionId: undefined, prompt: 'Draw a car' },
    { id, sessionId: 'private-session', prompt: 'Add headlights' },
  ])
  assert.deepEqual(result.messages.map(m => m.role), ['user', 'assistant', 'user', 'assistant'])
  assert.equal(result.html, built.html)
  assert.equal(result.status, '')
})

test('stopping a running build drops its late results and allows another build', async t => {
  let calls = 0
  const run = async ({ signal, onUpdate }) => {
    if (++calls > 1) return { text: 'Second version' }
    onUpdate({ status: 'Compiling' })
    await once(signal, 'abort')
    onUpdate({ status: 'Late progress' })
    return { text: 'Late result', html: '<p>late</p>' }
  }
  const { pair, api, idle } = await start(t, run)
  const token = await pair()
  const path = projects + '/' + (await api(projects, 201, token, { title: 'Sketch' })).id
  await api(path + '/send', 202, token, { prompt: 'First' })
  await api(path + '/send', 409, token, { prompt: 'Conflict' })
  assert.equal((await api(path + '/status', 200, token)).status, 'Compiling')
  await api(path + '/stop', 200, token, {})
  const stopped = await idle(path, token)
  assert.equal(stopped.messages.at(-1).role, 'error')
  assert.equal(stopped.html, '')
  assert.equal(stopped.status, '')
  await api(path + '/send', 202, token, { prompt: 'Second' })
  const end = await idle(path, token)
  assert.equal(end.messages.at(-1).text, 'Second version')
  assert.equal(calls, 2)
})

test('revocation aborts the build and invalidates every paired device and any pending code', async t => {
  let signal
  const { pair, api, issueCode, revoke, idle } = await start(t, async job => {
    signal = job.signal
    await once(signal, 'abort')
    throw new Error('aborted')
  })
  const one = await pair()
  const two = await pair()
  const code = issueCode()
  const path = projects + '/' + (await api(projects, 201, one, { title: 'Music box' })).id
  await api(path + '/send', 202, two, { prompt: 'Build it' })
  revoke()
  assert.ok(signal.aborted)
  await api(path, 401, one)
  await api(projects, 401, two)
  await api('/api/pair', 403, null, { code })
  const reopened = await idle(path, await pair())
  assert.equal(reopened.messages.at(-1).role, 'error')
})

test('stopping only the active project shows progress until cleanup and ignores old callbacks', async t => {
  let oldProgress, signal
  const cleanup = Promise.withResolvers()
  const dir = directory(t)
  const { pair, api, idle } = await start(t, async job => {
    if (!oldProgress) {
      oldProgress = job.onUpdate
      return { html: '<p>Original</p>', sessionId: 'first' }
    }
    signal = job.signal
    job.onUpdate({ status: 'Compiling' })
    await cleanup.promise
    return { html: '<p>Late</p>' }
  }, dir)
  const token = await pair()
  const make = async title => projects + '/' + (await api(projects, 201, token, { title })).id
  const path = await make('Main')
  const other = await make('Other')
  await api(path + '/send', 202, token, { prompt: 'Start' })
  await idle(path, token)
  await api(path + '/send', 202, token, { prompt: 'Edit' })
  oldProgress({ status: 'Late progress', sessionId: 'stale' })
  await api(other + '/stop', 200, token, {})
  assert.equal(signal.aborted, false)
  assert.equal((await api(path + '/status', 200, token)).status, 'Compiling')
  await api(path + '/stop', 200, token, {})
  assert.equal(signal.aborted, true)
  const stopping = await api(path + '/status', 200, token)
  assert.equal(stopping.busy, true)
  assert.equal(stopping.status, 'Stopping…')
  await api(other + '/send', 409, token, { prompt: 'Wait for cleanup' })
  cleanup.resolve()
  assert.equal((await idle(path, token)).html, '<p>Original</p>')
  assert.equal(JSON.parse(readFileSync(join(dir, 'projects.json')))[0].sessionId, 'first')
})

test('a late job cannot overwrite work accepted after the host closes and reopens', async t => {
  const dir = directory(t)
  const pending = Promise.withResolvers()
  const first = await start(t, () => pending.promise, dir)
  const one = await first.pair()
  const path = projects + '/' + (await first.api(projects, 201, one, { title: 'Original' })).id
  await first.api(path + '/send', 202, one, { prompt: 'Start' })
  await first.stop()
  const second = await start(t, async () => ({ html: '<p>New</p>' }), dir)
  const two = await second.pair()
  assert.equal((await second.api(path, 200, two)).busy, false)
  await second.api(path + '/send', 202, two, { prompt: 'New build' })
  await second.idle(path, two)
  await second.api(projects, 201, two, { title: 'New project' })
  const file = join(dir, 'projects.json')
  const saved = readFileSync(file, 'utf8')
  pending.resolve({ html: '<p>Old</p>' })
  await sleep(0)
  assert.equal(readFileSync(file, 'utf8'), saved)
})

test('an interrupted build is marked idle on disk and keeps at most 50 messages', async t => {
  const dir = directory(t)
  const file = join(dir, 'projects.json')
  const id = '12345678-1234-1234-1234-123456789012'
  writeFileSync(file, JSON.stringify([{
    id, busy: true, status: 'Compiling', title: 'Recovered', modified: 0,
    images: [], html: '<p>Saved</p>', sessionId: 'first',
    messages: Array.from({ length: 50 }, (_, i) => ({ role: 'user', text: String(i) })),
  }]))
  let session
  const { api, pair, idle } = await start(t, async job => { session = job.sessionId; return { text: 'Done' } }, dir)
  const [saved] = JSON.parse(readFileSync(file))
  assert.equal(saved.busy, false)
  assert.equal(saved.status, '')
  assert.equal(saved.messages.length, 50)
  assert.match(saved.messages.at(-1).text, /restarted/)
  const token = await pair()
  const path = projects + '/' + id
  const accepted = await api(path + '/send', 202, token, { prompt: 'Continue' })
  assert.equal(accepted.messages.length, 50)
  const result = await idle(path, token)
  assert.equal(result.html, '<p>Saved</p>')
  assert.equal(session, 'first')
  assert.equal(result.messages.length, 50)
})

test('a failed save never creates a project, consumes a prompt, changes mode or starts a job', async t => {
  const dir = directory(t)
  let calls = 0
  const fake = async () => { calls++ }
  const { pair, api, advance } = await start(t, fake, dir, { art: fake })
  const token = await pair()
  const original = await api(projects, 201, token, { title: 'Saved' })
  const path = projects + '/' + original.id
  advance(minute)
  const blocked = join(dir, 'projects.json.tmp')
  mkdirSync(blocked)
  await api(projects, 500, token, { title: 'Unsaved' })
  await api(path + '/draw', 500, token, { prompt: 'Create a picture' })
  await api(path + '/send', 500, token, { prompt: 'Build' })
  assert.deepEqual((await api(projects, 200, token)).projects.map(p => p.title), ['Saved'])
  assert.deepEqual(await api(path, 200, token), original)
  assert.equal(calls, 0)
  rmdirSync(blocked)
  await api(projects, 201, token, { title: 'Works again' })
})

test('a failed final save warns the client and retains the result for a later successful save', async t => {
  const warning = t.mock.method(console, 'warn', () => {})
  const dir = directory(t)
  const blocked = join(dir, 'projects.json.tmp')
  const pending = Promise.withResolvers()
  const { pair, api, idle } = await start(t, () => pending.promise, dir)
  const token = await pair()
  const path = projects + '/' + (await api(projects, 201, token, { title: 'Drawing' })).id
  await api(path + '/send', 202, token, { prompt: 'Build' })
  mkdirSync(blocked)
  pending.resolve({ html: '<p>New</p>' })
  const result = await idle(path, token)
  assert.equal(result.html, '<p>New</p>')
  assert.equal(result.messages.at(-1).role, 'error')
  assert.match(result.messages.at(-1).text, /Save a copy/)
  assert.equal(warning.mock.callCount(), 1)
  rmdirSync(blocked)
  await api(projects, 201, token, { title: 'Next' })
  const [saved] = JSON.parse(readFileSync(join(dir, 'projects.json')))
  assert.equal(saved.html, '<p>New</p>')
  assert.equal(saved.busy, false)
})

test('host decisions, timeouts and art limits produce actionable messages without internal details', async t => {
  t.mock.method(console, 'warn', () => {})
  const art = async () => { throw Object.assign(new Error('Host details'), { status: 429 }) }
  const run = async ({ prompt }) => {
    if (prompt === 'Review') throw new Error('The host declined the shell command.')
    throw new Error('OpenCode took too long. Host details')
  }
  const { pair, api, idle } = await start(t, run, directory(t), { art })
  const token = await pair()
  const path = projects + '/' + (await api(projects, 201, token, { title: 'Decisions' })).id
  for (const [action, prompt, pattern] of [['send', 'Review', /approve/], ['send', 'Build', /timed out/], ['draw', 'Draw', /midnight UTC/]]) {
    await api(path + '/' + action, 202, token, { prompt })
    const result = await idle(path, token)
    assert.match(result.messages.at(-1).text, pattern)
    assert.doesNotMatch(JSON.stringify(result), /Host details/)
  }
})

test('a canceled build and invalid results leave the latest picture and sources available', async t => {
  const art = async () => ({ dataUrl: 'data:image/png;base64,iVBORw0KGgo=' })
  const run = async ({ prompt, signal }) => {
    if (prompt === 'Build') return { html: '<p>Page</p>', cpp: 'int main() {}' }
    if (prompt === 'Wait') { await once(signal, 'abort'); return {} }
    if (prompt === 'Invalid') return { html: '<p>Unexpected</p>', cpp: 'x'.repeat(900001) }
    return { text: 'Done', images: [{ dataUrl: 'data:image/png;base64,AA=AA' }] }
  }
  const { pair, api, idle } = await start(t, run, directory(t), { art })
  const token = await pair()
  const path = projects + '/' + (await api(projects, 201, token, { title: 'Multimedia' })).id
  await api(path + '/send', 202, token, { prompt: 'Build' })
  const original = await idle(path, token)
  await api(path + '/draw', 202, token, { prompt: 'Picture' })
  const picture = await idle(path, token)
  assert.equal(picture.artMode, true)
  for (const prompt of ['Wait', 'Invalid', 'Bad image']) {
    await api(path + '/send', 202, token, { prompt })
    if (prompt === 'Wait') await api(path + '/stop', 200, token, {})
    const result = await idle(path, token)
    assert.equal(result.html, original.html)
    assert.equal(result.cpp, original.cpp)
    assert.deepEqual(result.images, picture.images)
    if (prompt !== 'Bad image') {
      assert.equal(result.artMode, true)
      assert.equal(result.messages.at(-1).role, 'error')
    }
  }
})

test('a paired offline demo keeps edits across restarts and supports the three sky choices', async t => {
  const dir = directory(t)
  const demo = () => start(t, undefined, dir, { agent: new ExampleAgent() })
  const one = await demo()
  const auth = await one.api('/api/pair', 200, null, { code: one.issueCode() })
  assert.equal(auth.test, true)
  const path = projects + '/' + (await one.api(projects, 201, auth.token, { title: 'Fox' })).id
  await one.api(path + '/send', 202, auth.token, { prompt: 'Start with an aurora sky and a scarf' })
  const first = await one.idle(path, auth.token)
  assert.match(first.html, /sunset=false, extraStars=false, scarf=true, aurora=true/)
  await one.stop()
  const two = await demo()
  const token = await two.pair()
  await two.api(path + '/send', 202, token, { prompt: 'Sunset and more stars' })
  assert.match((await two.idle(path, token)).html, /sunset=true, extraStars=true, scarf=true, aurora=false/)
  await two.api(path + '/send', 202, token, { prompt: 'Twilight sky' })
  assert.match((await two.idle(path, token)).html, /sunset=false, extraStars=true, scarf=true, aurora=false/)
})

test('optional compact receipt skips large previews only when the sender has the matching revision', async t => {
  const html = 'x'.repeat(850000)
  const { api, pair, idle } = await start(t, async () => ({ html, text: 'Complete' }))
  const token = await pair()
  const { id } = await api(projects, 201, token, { title: 'Planetarium' })
  const path = projects + '/' + id
  await api(path + '/send', 202, token, { prompt: 'Build' })
  const saved = await idle(path, token)
  assert.equal(saved.html, html)
  const body = { prompt: '  Add a moon  ', compact: true, expectedRevision: saved.revision }
  const result = await api(path + '/send', 202, token, body)
  assert.equal(result.compact, true)
  assert.equal(result.busy, true)
  assert.ok(result.buildId)
  assert.equal(result.id, id)
  assert.equal(result.revision, saved.revision + 1)
  assert.deepEqual(result.message, { role: 'user', text: 'Add a moon' })
  assert.ok(JSON.stringify(result).length < 500)
  const after = await idle(path, token)
  assert.equal(after.html, saved.html)
  assert.deepEqual(after.messages.at(-2), result.message)
  await api(path + '/send', 409, token, body)
  const legacy = await api(path + '/send', 202, token, { prompt: 'Next', compact: true })
  assert.equal(legacy.html, html)
  assert.ok(!legacy.compact)
  await idle(path, token)
})
