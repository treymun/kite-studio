import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmdirSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable, PassThrough } from 'node:stream'
import { randomUUID } from 'node:crypto'
import { runInNewContext } from 'node:vm'
import { createStudio } from '../host/studio.mjs'
import { seedFolder } from '../host/remix.mjs'
import { OpenCode } from '../host/opencode.mjs'
import { engineGuide } from '../host/engines.mjs'

// Invoke the actual request listener without opening a socket or contacting a provider.
function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), 'kite-release-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
function fixture(t, options = {}) {
  const dir = options.dir ?? scratch(t)
  const events = []
  const studio = createStudio({
    dir, agent: {}, persist: true,
    onDevices: (paired, clear) => events.push({ paired, clear }),
    ...options,
  })
  const { server } = studio
  server.address = () => ({ port: 7473 })
  const [handle] = server.listeners('request')
  const close = () => server.emit('close')
  t.after(close)

  async function request(url, expected, token, body) {
    const req = body instanceof PassThrough ? body :
      Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
    req.headers = { host: '127.0.0.1:7473', 'content-type': 'application/json' }
    if (token) req.headers.authorization = 'Bearer ' + token
    req.url = url
    req.method = body === undefined ? 'GET' : 'POST'
    let status, response, mime
    await handle(req, {
      setHeader() {},
      writeHead(code, headers) { status = code; mime = headers['Content-Type'] },
      end(data) { response = data },
    })
    assert.equal(status, expected, url)
    return mime.startsWith('application/json') ? JSON.parse(response) : response
  }
  const pair = async (code = studio.issueCode()) => (await request('/api/pair', 200, null, { code })).token
  return { ...studio, dir, events, close, request, pair }
}

test('a spent code disappears, slow attempts do not consume a replacement, and attempt six can still succeed', async t => {
  const { issueCode, request, pair, events } = fixture(t)
  const old = issueCode()
  const upload = new PassThrough()
  const pending = request('/api/pair', 403, null, upload)
  const current = issueCode()
  upload.end(JSON.stringify({ code: old }))
  await pending
  const miss = () => request('/api/pair', 403, null, { code: 'mistyped' })
  for (let n = 0; n < 5; n++) await miss()
  assert.deepEqual(events, [])
  const token = await pair(current)
  const exhausted = issueCode()
  for (let n = 0; n < 6; n++) await miss()
  await request('/api/pair', 403, null, { code: exhausted })
  assert.deepEqual(events, [{ paired: 1, clear: true }, { paired: 1, clear: true }])
  await request('/api/projects', 200, token)
})

test('a storage failure on the last allowed attempt still permits retry after repair', async t => {
  const { dir, issueCode, request, pair, events } = fixture(t)
  const code = issueCode()
  for (let n = 0; n < 5; n++) await request('/api/pair', 403, null, { code: 'typo' })
  const blocked = join(dir, 'devices.json.tmp')
  mkdirSync(blocked)
  await request('/api/pair', 500, null, { code })
  assert.deepEqual(events, [])
  rmdirSync(blocked)
  await request('/api/projects', 200, await pair(code))
  await request('/api/pair', 403, null, { code })
})

test('the host count follows idle device expiry across restarts without clearing a newer pairing code', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.UTC(2026, 0, 1) })
  const week = 7 * 86_400_000
  const first = fixture(t)
  const older = await first.pair()
  t.mock.timers.tick(1000)
  const newer = await first.pair()
  first.close()
  const second = fixture(t, { dir: first.dir })
  assert.equal(second.paired(), 2)
  t.mock.timers.tick(week - 1001)
  const current = second.issueCode()
  assert.deepEqual(second.events, [])
  t.mock.timers.tick(1)
  assert.deepEqual(second.events, [{ paired: 1, clear: false }])
  await second.request('/api/projects', 401, older)
  await second.request('/api/projects', 200, newer)
  t.mock.timers.tick(1000)
  assert.deepEqual(second.events.at(-1), { paired: 0, clear: false })
  assert.equal(first.events.length, 2)
  await second.pair(current)
  second.revoke()
  const count = second.events.length
  t.mock.timers.tick(week)
  assert.equal(second.events.length, count)
})

test('a disconnected status observer cannot orphan a persisted pairing or leave the code reusable', async t => {
  t.mock.method(console, 'warn', () => {})
  const first = fixture(t, { onDevices: () => { throw Error('disconnected') } })
  const code = first.issueCode()
  const token = await first.pair(code)
  await first.request('/api/pair', 403, null, { code })
  first.close()
  const second = fixture(t, { dir: first.dir })
  assert.equal(second.paired(), 1)
  await second.request('/api/projects', 200, token)
})

test('a copied game keeps the creation label, timestamp and engine source through renames, archive and restart', async t => {
  const dir = scratch(t)
  const root = join(dir, 'project-files')
  mkdirSync(root)
  const initial = Date.UTC(2026, 0, 1)
  let clock = initial
  const title = 'Harbor'
  const html = '<!doctype html><!--kite:matter--><canvas></canvas>'
  const cpp = 'int main() {}'
  const options = {
    dir, now: () => clock,
    agent: { remix: seedFolder(root), run: async () => ({ html: html + '<footer>Edited</footer>' }) },
  }
  const first = fixture(t, options)
  const token = await first.pair()
  assert.ok(first.server.requestTimeout >= 60_000)
  const copy = await first.request('/api/remix', 201, token, { title, html, cpp })
  assert.equal(copy.modified, initial)
  assert.equal(readFileSync(join(root, copy.id, 'index.html'), 'utf8'), html)
  const path = '/api/projects/' + copy.id
  clock += 500
  await first.request(path + '/rename', 200, token, { title: 'Pier' })
  await first.request(path + '/archive', 200, token, {})
  first.close()
  clock += 1000
  const second = fixture(t, options)
  await second.request(path + '/restore', 200, token, {})
  await second.request(path + '/send', 202, token, { prompt: 'Add a footer' })
  const edited = await second.request(path, 200, token)
  assert.equal(edited.title, 'Pier')
  assert.equal(edited.versionCount, 1)
  const { versions: [version] } = await second.request(path + '/versions', 200, token)
  assert.equal(version.label, title)
  assert.equal(version.modified, initial)
  const old = await second.request(path + '/versions/' + version.id, 200, token)
  assert.equal(old.html, html)
  assert.equal(old.cpp, cpp)
})

test('a picture copied into a game keeps its own history after the page stops using it', async t => {
  let now = Date.UTC(2026, 0, 1)
  const host = fixture(t, {
    now: () => now,
    agent: { remix() {}, run: async () => ({ html: '<p>Plain background</p>' }) },
    art: async ({ prompt }) => ({ dataUrl: 'data:image/png;base64,' + Buffer.from(prompt).toString('base64') }),
  })
  const token = await host.pair()
  const api = (url, status, body) => host.request(url, status, token, body)
  const { id } = await api('/api/projects', 201, { title: 'My pictures' })
  const source = '/api/projects/' + id
  await api(source + '/draw', 202, { prompt: 'Moon' })
  const { revision, images } = await api(source, 200)
  const copy = await api('/api/remix', 201, {
    title: 'Moonrise', html: '<script>new Image().src = window.KITE_ART</script>', artFrom: { project: id, revision },
  })
  const path = '/api/projects/' + copy.id
  now += 1000
  await api(path + '/rename', 200, { title: 'Daylight' })
  await api(path + '/send', 202, { prompt: 'Use a plain background' })
  now += 2000
  await api(path + '/draw', 202, { prompt: 'Sun' })
  const { versions: [picture] } = await api(path + '/versions', 200)
  assert.equal(picture.label, copy.title)
  assert.equal(picture.modified, copy.modified)
  assert.equal(picture.html, false)
  assert.deepEqual((await api(path + '/versions/' + picture.id, 200)).images, images)
})

test('all offline libraries and notices are available verbatim on the local host', async t => {
  const local = fixture(t)
  for (const engine of ['three', 'babylon', 'matter', 'phaser', 'rot', 'svg']) {
    for (const suffix of ['.min.js', '-license.txt']) {
      const path = '/' + engine + suffix
      const content = await local.request(path, 200)
      assert.ok(content.length > 0)
      assert.ok(content.equals(readFileSync(new URL('../web' + path, import.meta.url))), path)
    }
  }
})

test('the model sees the installed Three.js revision and controls available in user previews', async t => {
  const local = fixture(t)
  const context = {}
  const bundle = await local.request('/three.min.js', 200)
  runInNewContext(bundle.toString(), context)
  assert.ok(engineGuide.includes('r' + context.THREE.REVISION))
  assert.equal(typeof context.THREE.WebGLRenderer, 'function')
  assert.equal(context.THREE.OrbitControls, undefined)
  assert.equal(context.THREE.PointerLockControls, undefined)
  assert.match(engineGuide, /OrbitControls.*PointerLockControls.*unavailable/)
  assert.match(engineGuide, /drag to look/)
})

test('Windows profile names survive OpenCode project creation, permission rules and source reads verbatim', async t => {
  const root = 'C:\\Users\\Zoë Ama\u0301lia 陈\\AppData\\Local\\Kite Studio\\LocalHost\\Projects'
  const id = randomUUID()
  const directory = root + '\\' + id
  const html = '<!doctype html><!--kite:rot--><canvas></canvas>'
  const sessionID = 'ses_release'
  let turn
  const reads = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const { pathname, searchParams } = new URL(url)
    const send = data => Response.json({ data })
    if (pathname.endsWith('/fs/write')) {
      assert.equal(searchParams.get('location[directory]'), root)
      return send({ path: directory + '\\.kite-project' })
    }
    if (pathname.endsWith('/session')) {
      const config = JSON.parse(init.body)
      assert.equal(config.location.directory, directory)
      assert.ok(config.permissions.some(rule => rule.action === 'read' && rule.resource === directory.replaceAll('\\', '/')))
      return send({ ...config, id: sessionID })
    }
    if (pathname.endsWith('/prompt')) {
      turn = JSON.parse(init.body)
      return send({ id: turn.id, sessionID })
    }
    if (pathname.endsWith('/message')) return send([
      { type: 'idle', outcome: 'succeeded' },
      { type: 'assistant', content: [{ type: 'text', text: 'Done' }] },
      { type: 'user', id: turn.id },
    ])
    if (pathname.endsWith('/permission') || pathname.endsWith('/form')) return send([])
    if (pathname.startsWith('/api/fs/read/')) {
      reads.push(searchParams.get('location[directory]'))
      return pathname.endsWith('/index.html') ? new Response(html) : new Response(null, { status: 404 })
    }
    assert.fail(pathname)
  })
  const agent = new OpenCode({ root, native: true, model: 'fixture', url: 'https://example.invalid', password: 'fixture' })
  assert.equal((await agent.run({ id, prompt: 'Make a maze' })).html, html)
  assert.deepEqual(reads, [directory, directory])
})
