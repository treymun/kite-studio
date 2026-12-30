import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStudio } from '../host/studio.mjs'

const list = '/api/projects'
const now = () => 1700000000000 // Distinct changes can share the same timestamp.

function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), 'kite-devices-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

async function openStudio(t, dir = scratch(t)) {
  const jobs = []
  function run(job) {
    const task = Promise.withResolvers()
    jobs.push({ ...job, finish: task.resolve })
    job.onUpdate?.({ status: 'Working', sessionId: 'hidden-provider-session' })
    return task.promise
  }
  const { server, issueCode } = createStudio({ dir, now, agent: { run }, art: run })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port
  async function close() {
    if (!server.listening) return
    const done = once(server, 'close')
    server.close()
    server.closeAllConnections()
    await done
  }
  t.after(close)
  const headers = token => ({ authorization: 'Bearer ' + token, 'content-type': 'application/json' })
  async function pair() {
    const response = await fetch(url + '/api/pair', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: issueCode() }),
    })
    assert.equal(response.status, 200)
    const { token } = await response.json()
    async function api(path, status, data, method = data === undefined ? 'GET' : 'POST') {
      const reply = await fetch(url + path, { headers: data === undefined ? { authorization: 'Bearer ' + token } : headers(token),
        method, body: JSON.stringify(data) })
      const body = await reply.json()
      assert.equal(reply.status, status, path + ' returned ' + reply.status + ' ' + (body.error || ''))
      return body
    }
    // Start a real HTTP request and hold the last byte. The other device can
    // mutate the same project after the host has received these headers.
    api.begin = async (path, body) => {
      const received = once(server, 'request')
      const upload = request(url + path, { method: 'POST', headers: headers(token) })
      const reply = once(upload, 'response')
      upload.write(JSON.stringify(body).slice(0, -1))
      await received
      return async expected => {
        upload.end('}')
        const [response] = await reply
        response.resume()
        assert.equal(response.statusCode, expected)
      }
    }
    return api
  }
  return { jobs, close, pair, file: join(dir, 'projects.json') }
}

test('a late Stop cannot cancel a newer build, even if the original upload starts during the first build', async t => {
  const { jobs, pair, file } = await openStudio(t)
  const a = await pair(), b = await pair()
  const { id, title, revision } = await a(list, 201, { title: 'Sky' })
  const path = list + '/' + id
  assert.equal(revision, 1)
  const first = await a(path + '/send', 202, { prompt: 'First', expectedRevision: revision })
  assert.match(first.buildId, /^[0-9a-f-]{36}$/)
  assert.notEqual(first.buildId, id)
  assert.equal(first.revision, 2)
  const summary = { id, title, modified: now(), revision: 2, busy: true, buildId: first.buildId }
  assert.deepEqual((await b(list, 200)).projects, [summary])
  assert.deepEqual(await b(path + '/status', 200), { ...summary, status: 'Working' })
  assert.equal((await b(path, 200)).buildId, first.buildId)
  assert.equal(readFileSync(file, 'utf8').includes(first.buildId), false)

  const late = await a.begin(path + '/stop', { buildId: first.buildId })
  const oldClient = await a.begin(path + '/stop', {})
  jobs[0].finish({ html: '<p>One</p>' })
  const done = await b(path + '/status', 200)
  assert.equal(done.revision, 3)
  assert.equal(done.buildId, undefined)
  await a(path + '/stop', 409, { buildId: first.buildId })
  const next = await b(path + '/send', 202, { prompt: 'Second', expectedRevision: done.revision })
  assert.notEqual(next.buildId, first.buildId)
  assert.equal(next.revision, 4)
  await late(409)
  await oldClient(200)
  await a(path + '/stop', 409, { buildId: first.buildId })
  assert.equal(jobs[1].signal.aborted, false)
  assert.equal((await a(path + '/status', 200)).buildId, next.buildId)
  assert.deepEqual(await a(path + '/stop', 200, { buildId: next.buildId }), { ok: true })
  assert.equal(jobs[1].signal.aborted, true)
  jobs[1].finish({ html: '<p>Discarded</p>' })
  const stopped = await b(path, 200)
  assert.equal(stopped.revision, 5)
  assert.equal(stopped.busy, false)
  assert.equal(stopped.buildId, undefined)
  assert.equal(stopped.html, '<p>One</p>')
})

test('guarded send and draw reject stale updates before starting a provider call', async t => {
  const { jobs, pair } = await openStudio(t)
  const a = await pair(), b = await pair()
  const { id, revision } = await a(list, 201, { title: 'Story' })
  const path = list + '/' + id
  const delayed = await a.begin(path + '/send', { prompt: 'Stale', expectedRevision: revision })
  const prompt = 'Picture'
  const draw = await b(path + '/draw', 202, { prompt, expectedRevision: revision })
  assert.equal((await a(path + '/status', 200)).buildId, draw.buildId)
  jobs[0].finish({ dataUrl: 'data:image/png;base64,iVBORw0KGgo=' })
  const drawn = await b(path, 200)
  assert.equal(drawn.artMode, true)
  assert.equal(drawn.revision, 3)
  await delayed(409)
  await a(path + '/draw', 409, { prompt, expectedRevision: revision })
  for (const expectedRevision of ['3', null, -1, 1.5, 1e20]) {
    await a(path + '/send', 400, { prompt, expectedRevision })
  }
  assert.equal(jobs.length, 1)
  assert.deepEqual(await a(path, 200), drawn)
  const renamed = await b(path + '/rename', 200, { title: 'New title' })
  await a(path + '/send', 409, { prompt, expectedRevision: drawn.revision })
  const next = await a(path + '/send', 202, { prompt, expectedRevision: renamed.revision })
  assert.equal(next.revision, 5)
  jobs[1].finish({ text: 'Done' })
  assert.equal((await b(path, 200)).revision, 6)
})

test('invalid targets never fall through to legacy Stop, an unpaired upload fails, and older clients still stop jobs', async t => {
  const { jobs, pair } = await openStudio(t)
  const a = await pair(), b = await pair()
  const path = list + '/' + (await a(list, 201, { title: 'First' })).id
  const other = list + '/' + (await b(list, 201, { title: 'Second' })).id
  const draw = await a(path + '/draw', 202, { prompt: 'Painting' })
  await b(other + '/stop', 409, { buildId: draw.buildId })
  for (const body of [{ buildId: '' }, { buildId: null }, { buildId: 1 }, { buildID: draw.buildId }, { id: draw.buildId }]) {
    await b(path + '/stop', 400, body)
  }
  const disconnected = await b.begin(path + '/stop', { buildId: draw.buildId })
  await b('/api/disconnect', 200, {})
  await disconnected(401)
  assert.equal(jobs[0].signal.aborted, false)
  await a(path + '/stop', 200, undefined, 'POST')
  assert.equal(jobs[0].signal.aborted, true)
  jobs[0].finish({})
  const next = await a(path + '/send', 202, { prompt: 'Legacy prompt' })
  assert.equal(next.revision, 4)
  await a(path + '/stop', 200, {})
  assert.equal(jobs[1].signal.aborted, true)
  jobs[1].finish({})
  assert.equal((await a(path, 200)).revision, 5)
})

test('old stores load at revision zero, interrupted jobs advance once, and metadata changes persist across restarts', async t => {
  const dir = scratch(t)
  const old = { id: '11111111-1111-4111-8111-111111111111', title: 'Legacy', modified: now(),
    busy: false, status: '', messages: [], images: [], html: '<p>Saved</p>' }
  const interrupted = { ...old, id: '22222222-2222-4222-8222-222222222222', revision: 12, busy: true, status: 'Building' }
  writeFileSync(join(dir, 'projects.json'), JSON.stringify([old, interrupted]))
  const first = await openStudio(t, dir)
  const one = await first.pair()
  const path = list + '/' + old.id
  const resumed = list + '/' + interrupted.id
  assert.equal((await one(path, 200)).revision, 0)
  assert.equal((await one(resumed + '/status', 200)).revision, 13)
  await one(path + '/send', 202, { prompt: 'Edit', expectedRevision: 0 })
  first.jobs[0].finish({ text: 'Done' })
  assert.equal((await one(path + '/archive', 200, {})).revision, 3)
  await first.close()
  const second = await openStudio(t, dir)
  const two = await second.pair()
  assert.equal((await two(resumed, 200)).revision, 13)
  assert.equal((await two(list + '/archived', 200)).projects[0].revision, 3)
  assert.equal((await two(path + '/restore', 200, {})).revision, 4)
  await two(path + '/send', 409, { prompt: 'Old edit', expectedRevision: 2 })
  assert.equal(second.jobs.length, 0)
  assert.equal((await two(path, 200)).html, old.html)
})
