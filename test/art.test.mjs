import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ArtError, createArt } from '../host/art.mjs'
import { createStudio } from '../host/studio.mjs'

const env = { KITE_ART_KEY: 'fake-test-image-key' }
const input = { prompt: 'A small kite in a meadow' }
// Simulated 1024px IHDR and IEND, no pixels or real image call.
const b64 = Buffer.from('89504e470d0a1a0a0000000d4948445200000400000004000000000049454e44ae426082', 'hex').toString('base64')
const response = () => Response.json({ data: [{ b64_json: b64 }] })
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'kite-art-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
const status = code => err => err instanceof ArtError && err.status === code

test('art requires a key and a bounded daily quota', () => {
  assert.throws(() => createArt({}), /KITE_ART_KEY/)
  for (const limit of ['-1', '0', '11', '3.5', 'oops']) {
    assert.throws(() => createArt({ ...env, KITE_ART_DAILY: limit }), /KITE_ART_DAILY/)
  }
})

test('art generates one fixed, moderated PNG from the current prompt only', async t => {
  let call
  const make = createArt(env, {
    usageDir: temp(t),
    request: async (url, init) => { call = { url, ...init }; return response() },
  })
  const image = await make({ ...input, model: 'different', n: 7, moderation: 'low', url: 'https://example.com' })
  assert.equal(call.url, 'https://api.openai.com/v1/images/generations')
  assert.equal(call.redirect, 'error')
  assert.equal(call.headers.authorization, 'Bearer ' + env.KITE_ART_KEY)
  const data = JSON.parse(call.body)
  assert.equal(data.model, 'gpt-image-2.5-flare')
  assert.equal(data.n, 1)
  assert.equal(data.moderation, 'auto')
  assert.equal(data.size, '1024x1024')
  assert.equal(data.output_format, 'png')
  assert.ok(data.prompt.endsWith(input.prompt))
  assert.equal(data.url, undefined)
  assert.deepEqual(image, { name: 'art.png', dataUrl: 'data:image/png;base64,' + b64 })
})

test('invalid prompts and pre-cancelled calls cost no quota, attempted calls persist across restarts', async t => {
  let count = 0
  const config = { usageDir: temp(t), request: async () => { count++; return response() } }
  const make = createArt(env, config)
  for (const prompt of [null, ' ', 'a'.repeat(1001)]) await assert.rejects(make({ prompt }), status(400))
  await assert.rejects(make({ ...input, signal: AbortSignal.abort() }), { name: 'AbortError' })
  for (let i = 0; i < 3; i++) await make(input)
  await assert.rejects(createArt(env, config)(input), status(429))
  assert.equal(count, 3)
})

test('errors, external links and oversized or invalid art cannot become a preview', async t => {
  const replies = [
    new Response(env.KITE_ART_KEY, { status: 401 }),
    Response.json({ data: [{ url: 'https://untrusted.example/test.png' }] }),
    Response.json({ data: [{ b64_json: 'not-a-png' }] }),
    Response.json({ data: [{ b64_json: 'A'.repeat(3_000_004) }] }),
    Response.json({ data: [{ b64_json: 'A'.repeat(3_200_000) }] }),
  ]
  const make = createArt({ ...env, KITE_ART_DAILY: 5 }, { usageDir: temp(t), request: async () => replies.shift() })
  for (const code of [502, 502, 502, 413, 413, 429]) {
    await assert.rejects(make(input), err => status(code)(err) && !err.message.includes(env.KITE_ART_KEY))
  }
})

test('art rejects concurrent requests and relays cancellation', async t => {
  const abort = new AbortController()
  const make = createArt(env, {
    usageDir: temp(t),
    request: async (_, { signal }) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    }),
  })
  const running = make({ ...input, signal: abort.signal })
  await assert.rejects(make(input), status(429))
  abort.abort()
  await assert.rejects(running, { name: 'AbortError' })
})

test('paired Studio clients can draw only when explicitly enabled and the request never reaches OpenCode', async t => {
  const art = createArt(env, { usageDir: temp(t), request: async () => response() })
  let runs = 0
  const agent = { run: async () => { runs++; return {} } }
  for (const enabled of [false, true]) {
    const { server, issueCode } = createStudio({ dir: temp(t), agent, art: enabled ? art : undefined })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => { server.close(); server.closeAllConnections() })
    const url = 'http://127.0.0.1:' + server.address().port + '/api/'
    let token
    const send = (path, body) => fetch(url + path, {
      method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
      body: JSON.stringify(body),
    })
    token = (await (await send('pair', { code: issueCode() })).json()).token
    const project = await (await send('projects', { title: 'Garden' })).json()
    assert.equal(project.artEnabled, enabled)
    const path = 'projects/' + project.id
    assert.equal((await send(path + '/draw', input)).status, enabled ? 202 : 403)
    if (!enabled) continue
    let view
    for (let n = 0; n < 20; n++) {
      view = await (await send(path)).json()
      if (!view.busy) break
    }
    assert.equal(view.artMode, true)
    assert.equal(view.images[0].dataUrl, 'data:image/png;base64,' + b64)
    assert.equal(view.messages.at(-1).role, 'art')
    assert.ok(!JSON.stringify(view).includes(env.KITE_ART_KEY))
  }
  assert.equal(runs, 0)
})
