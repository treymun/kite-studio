import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, rmdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStudio } from '../host/studio.mjs'
import { seedFolder } from '../host/remix.mjs'

const projects = '/api/projects'
const remix = '/api/remix'
const picture = prompt => ({ dataUrl: 'data:image/png;base64,' + Buffer.from(prompt).toString('base64') })

function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), 'kite-history-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

async function start(t, dir, seed) {
  const agent = {
    remix: seed,
    async run({ prompt }) {
      if (prompt === 'Chat only') return { text: 'Hi' }
      return { sessionId: 'private-session', html: '<p>' + prompt + '</p>', cpp: '// ' + prompt }
    },
  }
  let stamp = 900
  const studio = createStudio({ agent, art: async ({ prompt }) => picture(prompt), dir, now: () => ++stamp })
  const server = studio.server
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = 'http://127.0.0.1:' + server.address().port
  async function stop() {
    if (!server.listening) return
    const done = once(server, 'close')
    server.close()
    server.closeAllConnections()
    await done
  }
  t.after(stop)
  let token
  async function api(path, status, data, paired = true) {
    const response = await fetch(address + path, {
      method: data === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', ...(paired && { authorization: 'Bearer ' + token }) },
      body: JSON.stringify(data),
    })
    const body = await response.json()
    assert.equal(response.status, status, path + ' returned ' + response.status + ' ' + (body.error || ''))
    return body
  }
  token = (await api('/api/pair', 200, { code: studio.issueCode() }, false)).token
  async function edit(path, prompt, action = 'send') {
    await api(path + '/' + action, 202, { prompt })
    const view = await api(path, 200)
    assert.equal(view.busy, false)
    return view
  }
  return { api, edit, stop, agent }
}

test('versions persist only prior distinct artifacts, labeled by the prompt that produced them', async t => {
  const dir = scratch(t)
  const first = await start(t, dir)
  const created = await first.api(projects, 201, { title: 'Garden' })
  assert.equal(created.versionCount, 0)
  const path = projects + '/' + created.id
  const versions = path + '/versions'
  await first.api(versions, 401, undefined, false)
  const original = await first.edit(path, 'One')
  assert.equal(original.editLabel, 'One')
  assert.equal((await first.edit(path, 'One')).versionCount, 0)
  assert.equal((await first.edit(path, 'Chat only')).editLabel, 'One')
  const art = await first.edit(path, 'Peach', 'draw')
  assert.equal(art.versionCount, 0)
  await first.api(path + '/rename', 200, { title: 'New title' })
  assert.equal((await first.edit(path, 'Two')).versionCount, 1)
  const current = await first.edit(path, 'Grape', 'draw')
  assert.equal(current.versionCount, 2)
  assert.equal(current.editLabel, 'Grape')
  const { versions: [previousArt, previousSource] } = await first.api(versions, 200)
  assert.deepEqual(previousArt, { id: previousArt.id, modified: art.modified, label: 'Peach', html: false, cpp: false, art: true })
  assert.deepEqual(previousSource, { id: previousSource.id, modified: original.modified, label: 'One', html: true, cpp: true, art: false })
  assert.ok(!readFileSync(join(dir, 'projects.json'), 'utf8').includes(original.html))
  const historyFile = join(dir, 'versions-' + created.id + '.json')
  assert.ok(!readFileSync(historyFile, 'utf8').includes('private-session'))
  await first.stop()
  const { api } = await start(t, dir)
  assert.deepEqual(await api(path, 200), current)
  assert.deepEqual(await api(versions, 200), { versions: [previousArt, previousSource] })
  await api(versions + '/' + previousSource.id, 401, undefined, false)
  await api(versions + '/' + previousSource.id, 405, {})
  assert.deepEqual(await api(versions + '/' + previousSource.id, 200), {
    id: previousSource.id, modified: original.modified, label: 'One', html: original.html, cpp: original.cpp, images: [],
  })
  assert.deepEqual(await api(versions + '/' + previousArt.id, 200), {
    id: previousArt.id, modified: art.modified, label: 'Peach', html: '', cpp: '', images: art.images,
  })
  const other = await api(projects, 201, { title: 'Other' })
  await api(projects + '/' + other.id + '/versions/' + previousSource.id, 404)
  await api(path + '/archive', 200, {})
  await api(versions, 409)
  await api(path + '/restore', 200, {})
  assert.equal((await api(path, 200)).versionCount, 2)
})

test('the latest six distinct versions survive, excluding a return to the active code', async t => {
  const { api, edit } = await start(t, scratch(t))
  const path = projects + '/' + (await api(projects, 201, { title: 'Garden' })).id
  await edit(path, 'A')
  await edit(path, 'B')
  const oldest = (await api(path + '/versions', 200)).versions[0].id
  for (const c of 'CDEFGH') await edit(path, c)
  assert.deepEqual((await api(path + '/versions', 200)).versions.map(v => v.label), [...'GFEDCB'])
  await api(path + '/versions/' + oldest, 404)
  assert.equal((await edit(path, 'C')).versionCount, 6)
  assert.deepEqual((await api(path + '/versions', 200)).versions.map(v => v.label), [...'HGFEDB'])
})

test('an unreadable sidecar does not replace or hide the current project', async t => {
  t.mock.method(console, 'warn', () => {})
  const dir = scratch(t)
  const first = await start(t, dir)
  const { id } = await first.api(projects, 201, { title: 'Saved' })
  const path = projects + '/' + id
  await first.edit(path, 'One')
  const file = join(dir, 'versions-' + id + '.json')
  writeFileSync(file, 'unreadable fixture')
  const latest = await first.edit(path, 'Two')
  assert.equal(latest.html, '<p>Two</p>')
  assert.match(latest.messages.at(-1).text, /previous version/)
  assert.equal(readFileSync(file, 'utf8'), 'unreadable fixture')
  await first.stop()
  const second = await start(t, dir)
  assert.deepEqual(await second.api(path, 200), latest)
  const response = await second.api(path + '/versions', 500)
  assert.ok(!response.error.includes(dir))
})

test('remixes require a configured host, a paired device and a valid, independent source-only copy', async t => {
  const dir = scratch(t)
  const disabled = await start(t, dir)
  const sample = { title: 'Garden', html: '<p>Original</p>' }
  assert.equal((await disabled.api(projects, 200)).canRemix, undefined)
  await disabled.api(remix, 404, sample)
  await disabled.stop()
  const copies = []
  const { api, edit } = await start(t, dir, (id, source) => {
    copies.push({ id, source })
    return () => { copies.pop() }
  })
  assert.equal((await api(projects, 200)).canRemix, true)
  await api(remix, 401, sample, false)
  for (const extra of [
    { title: '  ' }, { title: 'New\nline' }, { title: 'x'.repeat(57) }, { sessionId: 'other' }, { id: 'caller' },
    { html: '' }, { html: 'x'.repeat(900001) }, { cpp: 12 }, { cpp: 'main\0' }, { images: [] },
  ]) await api(remix, 400, { ...sample, ...extra })
  assert.equal(copies.length, 0)
  const large = { ...sample, html: '<p>' + 'x'.repeat(40000) + '</p>', cpp: 'int main() {}' }
  await api(projects, 413, large)
  await api(remix, 413, { ...sample, html: 'x'.repeat(4 * 1024 * 1024) })
  const blocked = join(dir, 'projects.json.tmp')
  mkdirSync(blocked)
  await api(remix, 500, sample)
  assert.equal(copies.length, 0)
  assert.deepEqual((await api(projects, 200)).projects, [])
  rmdirSync(blocked)
  const original = await api(remix, 201, large)
  assert.equal(original.revision, 1)
  assert.equal(original.versionCount, 0)
  assert.equal(original.rollback, undefined)
  assert.deepEqual(copies, [{ id: original.id, source: { html: large.html, cpp: large.cpp } }])
  const path = projects + '/' + original.id
  const latest = await edit(path, 'New')
  const { versions: [summary] } = await api(path + '/versions', 200)
  const { html, cpp } = await api(path + '/versions/' + summary.id, 200)
  const copy = await api(remix, 201, { title: '  Copy  ', html, cpp })
  assert.notEqual(copy.id, original.id)
  assert.equal(copy.title, 'Copy')
  assert.equal(copy.versionCount, 0)
  assert.equal(copy.html, original.html)
  assert.equal(copy.cpp, original.cpp)
  assert.deepEqual(await api(path, 200), latest)
  for (let i = 2; i < 16; i++) await api(projects, 201, { title: 'Next' })
  await api(remix, 409, sample)
  assert.equal(copies.length, 2)
})

test('linked pages retain the matching picture on both code edits and art edits across restarts', async t => {
  const dir = scratch(t)
  const { api, edit, stop } = await start(t, dir)
  const created = await api(projects, 201, { title: 'Pond' })
  const path = projects + '/' + created.id
  await edit(path, 'Moon', 'draw')
  const original = await edit(path, 'KITE_ART one')
  const revised = await edit(path, 'KITE_ART two')
  const light = await edit(path, 'Sun', 'draw')
  const night = await edit(path, 'Stars', 'draw')
  const detached = await edit(path, 'Plain')
  assert.equal(detached.versionCount, 4)
  await stop()
  const second = await start(t, dir)
  const { versions } = await second.api(path + '/versions', 200)
  const expected = [night, light, revised, original]
  for (const [i, old] of expected.entries()) {
    const summary = versions[i]
    assert.deepEqual(summary, {
      id: summary.id, modified: old.modified, label: old.editLabel, html: true, cpp: true, art: true,
    })
    const saved = await second.api(path + '/versions/' + summary.id, 200)
    assert.equal(saved.html, old.html)
    assert.equal(saved.cpp, old.cpp)
    assert.deepEqual(saved.images, old.images)
    assert.ok(!saved.html.includes('data:image/'))
  }
  await second.edit(path, 'Rain', 'draw')
  const [standalone] = (await second.api(path + '/versions', 200)).versions
  assert.deepEqual(standalone, {
    id: standalone.id, modified: night.modified, label: 'Stars', html: false, cpp: false, art: true,
  })
})

test('current and historical picture remixes persist only the chosen asset in Studio and seed source files alone', async t => {
  const dir = scratch(t)
  const root = join(dir, 'workspace')
  mkdirSync(root)
  const { api, edit, stop } = await start(t, dir, seedFolder(root))
  const { id } = await api(projects, 201, { title: 'Water' })
  const path = projects + '/' + id
  const old = await edit(path, 'KITE_ART original')
  const art = await edit(path, 'Blue', 'draw')
  assert.equal(art.versionCount, 0)
  const latest = await edit(path, 'Green', 'draw')
  const [version] = (await api(path + '/versions', 200)).versions
  const source = { title: 'Remixed', html: old.html, cpp: old.cpp }
  const artFrom = { project: id, revision: latest.revision }
  const current = await api(remix, 201, { ...source, artFrom })
  const earlier = await api(remix, 201, { ...source, artFrom: { ...artFrom, version: version.id } })
  const unlinked = await api(remix, 201, source)
  assert.deepEqual(unlinked.images, [])
  assert.deepEqual(current.images, latest.images)
  assert.deepEqual(earlier.images, art.images)
  assert.notEqual(current.id, earlier.id)
  for (const copy of [current, earlier]) {
    assert.equal(copy.artMode, false)
    assert.equal(copy.versionCount, 0)
    assert.equal(copy.revision, 1)
    assert.equal(copy.artFrom, undefined)
    assert.deepEqual(readdirSync(join(root, copy.id)).sort(), ['index.html', 'main.cpp'])
    assert.equal(readFileSync(join(root, copy.id, 'index.html'), 'utf8'), old.html)
    assert.equal(readFileSync(join(root, copy.id, 'main.cpp'), 'utf8'), old.cpp)
  }
  const blocked = join(dir, 'projects.json.tmp')
  mkdirSync(blocked)
  await api(remix, 500, { ...source, artFrom })
  assert.equal(readdirSync(root).length, 3)
  rmdirSync(blocked)
  await edit(path, 'Violet', 'draw')
  await api(path + '/archive', 200, {})
  await stop()
  const second = await start(t, dir)
  for (const copy of [current, earlier]) assert.deepEqual(await second.api(projects + '/' + copy.id, 200), copy)
})

test('picture remixes reject uploads, stale or ambiguous references, and inaccessible sources before seeding', async t => {
  const dir = scratch(t)
  const seeds = []
  const { api, edit, agent } = await start(t, dir, (...args) => { seeds.push(args) })
  const { id } = await api(projects, 201, { title: 'Lake' })
  const path = projects + '/' + id
  const source = { title: 'Reflection', html: '<script>show(window.KITE_ART)</script>' }
  const body = artFrom => ({ ...source, artFrom })
  await api(remix, 409, body({ project: id, revision: 1 }))
  await edit(path, 'One')
  await edit(path, 'Two')
  const art = await edit(path, 'Fish', 'draw')
  const ref = { project: id, revision: art.revision }
  const [version] = (await api(path + '/versions', 200)).versions
  await api(remix, 409, body({ ...ref, version: version.id })) // no picture in this snapshot
  await api(remix, 401, body(ref), false)
  for (const value of [null, {}, [], id, { project: id }, { revision: ref.revision },
    { ...ref, project: '../source' }, { ...ref, project: [id] }, { ...ref, revision: '7' },
    { ...ref, revision: -1 }, { ...ref, revision: 1.5 }, { ...ref, version: null },
    { ...ref, version: ['bad'] }, { ...ref, version: 'bad' }, { ...ref, ...picture('Upload') }]) {
    await api(remix, 400, body(value))
  }
  for (const change of [{ html: '<p>kite_art</p>' }, { html: 7 }, { html: '', cpp: 'KITE_ART' },
    { images: art.images }, { dataUrl: art.images[0].dataUrl }, { html: source.html + art.images[0].dataUrl }]) {
    await api(remix, 400, { ...body(ref), ...change })
  }
  await api(remix, 404, body({ ...ref, project: version.id }))
  await api(remix, 409, body({ ...ref, revision: art.revision - 1 }))
  const other = await api(projects, 201, { title: 'Boat' })
  await api(remix, 404, body({ project: other.id, revision: other.revision, version: version.id }))
  const wait = Promise.withResolvers()
  agent.run = () => wait.promise
  const busy = await api(path + '/send', 202, { prompt: 'Wait' })
  await api(remix, 409, body({ ...ref, revision: busy.revision }))
  wait.resolve({ text: 'Done' })
  const archived = await api(path + '/archive', 200, {})
  await api(remix, 409, body({ ...ref, revision: archived.revision }))
  assert.equal(seeds.length, 0)
})

test('an invalid saved image cannot be copied or replaced with a client-provided URL', async t => {
  const dir = scratch(t)
  const first = await start(t, dir)
  const { id } = await first.api(projects, 201, { title: 'Canvas' })
  await first.stop()
  const file = join(dir, 'projects.json')
  const records = JSON.parse(readFileSync(file, 'utf8'))
  records[0].images = [{ name: 'Art.png', dataUrl: 'data:text/plain;base64,YQ==' }]
  writeFileSync(file, JSON.stringify(records))
  const { api } = await start(t, dir, () => { assert.fail('must not seed a folder') })
  await api(remix, 409, {
    title: 'Copy', html: '<script>show(window.KITE_ART)</script>', artFrom: { project: id, revision: 1 },
  })
  assert.equal((await api(projects, 200)).projects.length, 1)
})
