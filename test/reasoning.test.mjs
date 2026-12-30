import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { createProviderBridge, reasoningPolicy } from '../host/provider.mjs'
import { createStudio } from '../host/studio.mjs'

const openai = { provider: 'openai', model: 'gpt-5.4-mini' }
const anthropic = { provider: 'anthropic', model: 'claude-sonnet-4-5' }
const go = { provider: 'opencode-go', model: 'kimi-k3.2-flash' }
const vmToken = 'reasoning-local-fixture-'.repeat(2)
const messages = [{ role: 'user', content: 'Make a game' }]
const rawOptions = {
  reasoning_effort: 'forged', reasoning: { effort: 'max' }, thinking: { type: 'enabled', budget_tokens: 9999 },
  providerOptions: { reasoningEffort: 'high' }, temperature: 4, top_p: 0.5, output_config: { effort: 'max' },
}

function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), 'kite-reasoning-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

async function listen(t, server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    const closed = once(server, 'close')
    server.close()
    server.closeAllConnections()
    await closed
  })
  return 'http://127.0.0.1:' + server.address().port
}

// Feed the actual HTTP bridge, but replace its sole outgoing transport. Neither
// host credentials nor a live provider are required to exercise the full wire format.
async function bridge(t, { provider, model }, { limit = 8192, daily = 30 } = {}) {
  let selected
  const sent = []
  const server = createProviderBridge({
    KITE_VM_TOKEN: vmToken, KITE_PROVIDER_KEY: 'mock-provider-key', KITE_PROVIDER: provider,
    KITE_MODEL: model, KITE_MAX_TOKENS: limit, KITE_DAILY_CALLS: daily,
  }, {
    usageDir: scratch(t),
    getEffort: () => selected,
    getSessionId: () => 'fixture-project',
    request: async (_, { body }) => {
      sent.push(JSON.parse(body))
      return Response.json({ choices: [{ message: { role: 'assistant', content: 'Done' } }] })
    },
  })
  const url = await listen(t, server) + '/v1/chat/completions'
  async function send(level, extra = {}) {
    selected = level
    try {
      const reply = await fetch(url, {
        method: 'POST', headers: { authorization: 'Bearer ' + vmToken, 'content-type': 'application/json' },
        body: JSON.stringify({ model, messages, effort: 'max', ...rawOptions, ...extra }),
      })
      return { status: reply.status, data: await reply.json() }
    } finally { selected = undefined }
  }
  return { sent, send }
}

test('choice menus are model-specific, opt-in and separate from a fixed host level', () => {
  const policy = reasoningPolicy({ ...openai, allowEffort: true, effort: 'low' })
  assert.deepEqual(policy, {
    model: openai.model, level: 'low', mode: 'effort', choices: ['default', 'none', 'low', 'medium', 'high', 'xhigh'],
  })
  assert.deepEqual(reasoningPolicy({ ...go, allowEffort: true }).choices, ['default', 'low', 'high', 'max'])
  assert.deepEqual(reasoningPolicy({ ...anthropic, allowEffort: true }), {
    model: anthropic.model, level: 'default', choices: ['default', 'low', 'medium', 'high'], mode: 'budget',
  })
  for (const allowEffort of [undefined, false, 1, 'true']) {
    assert.deepEqual(reasoningPolicy({ ...go, allowEffort, effort: 'max' }),
      { model: go.model, level: 'max', choices: [], mode: 'effort' })
  }
  for (const effort of [null, false, 1, {}, ['high'], '', ' HIGH ', 'medium', 'xhigh']) {
    assert.throws(() => reasoningPolicy({ ...go, effort }), /unsupported/i)
  }
  for (const config of [{ ...openai, model: 'new-model' }, { ...go, model: 'constructor' },
    { ...openai, provider: 'openrouter' }, { ...go, provider: '__proto__' }]) {
    assert.deepEqual(reasoningPolicy({ ...config, allowEffort: true }),
      { model: config.model, level: 'default', choices: [], mode: 'automatic' })
    assert.throws(() => reasoningPolicy({ ...config, effort: 'high' }), /unsupported/i)
  }
})

test('only host-selected inference fields cross the bridge, including none, default and omitted levels', async t => {
  for (const [config, levels] of [
    [openai, ['none', 'xhigh']], [{ ...openai, model: 'gpt-5-mini' }, ['minimal']],
    [go, ['low', 'max']], [{ ...openai, provider: 'openrouter' }, []], [{ ...go, model: 'new-model' }, []],
  ]) {
    const { send, sent } = await bridge(t, config)
    const caps = config.provider === 'openai' ? { max_completion_tokens: 8192, store: false } : { max_tokens: 8192 }
    const base = { model: config.model, messages, stream: false, ...caps }
    for (const level of levels) {
      assert.equal((await send(level)).status, 200)
      assert.deepEqual(sent.at(-1), { ...base, reasoning_effort: level })
    }
    for (const level of ['default', undefined]) {
      assert.equal((await send(level)).status, 200)
      assert.deepEqual(sent.at(-1), base)
    }
    assert.ok((await send('invalid')).status >= 400)
    assert.equal(sent.length, levels.length + 2, 'an invalid host choice cannot initiate a request')
  }
})

test('a malformed host selection cannot silently use the provider default or claim the last call', async t => {
  const { send, sent } = await bridge(t, go, { daily: 1 })
  for (const level of [false, null, 0, '', {}, ['high'], 'medium']) {
    const { status } = await send(level)
    assert.ok(status >= 400, 'unexpected success for ' + JSON.stringify(level))
  }
  assert.equal(sent.length, 0)
  assert.equal((await send('high')).status, 200)
  assert.equal(sent[0].reasoning_effort, 'high')
  assert.equal((await send('default')).status, 429)
})

test('Anthropic budgets require output headroom under both client limits and the host cap before quota is claimed', async t => {
  const { send, sent } = await bridge(t, anthropic, { daily: 4 })
  const base = { model: anthropic.model, messages, stream: false }
  for (const [level, budget] of [['low', 1024], ['medium', 2048], ['high', 4096]]) {
    for (const caps of [{ max_tokens: budget }, { max_tokens: 9000, max_completion_tokens: budget - 1 }]) {
      assert.equal((await send(level, caps)).status, 400)
    }
    assert.equal((await send(level, { max_tokens: budget + 1 })).status, 200)
    assert.deepEqual(sent.at(-1), {
      ...base, max_tokens: budget + 1, thinking: { type: 'enabled', budget_tokens: budget },
    })
  }
  assert.equal((await send('default')).status, 200)
  assert.deepEqual(sent.at(-1), { ...base, max_tokens: 8192 })
  assert.equal((await send('low')).status, 429)
  assert.equal(sent.length, 4)
  const capped = await bridge(t, anthropic, { limit: 4096, daily: 1 })
  assert.equal((await capped.send('high', { max_tokens: 16_384 })).status, 400)
  assert.equal((await capped.send('low')).status, 200)
  assert.equal(capped.sent.length, 1)
})

// Simulate the live host's agent boundary. Record the original task separately
// so an omitted, explicit default, or user-selected level cannot be conflated.
async function studio(t, config) {
  const dir = scratch(t)
  const reasoning = config && reasoningPolicy(config)
  const coding = [], pictures = [], statuses = []
  const fixture = config && await bridge(t, config)
  const { server, issueCode } = createStudio({
    dir,
    agent: {
      reasoning,
      async run(task) {
        coding.push(task)
        if (fixture) statuses.push((await fixture.send(task.effort ?? reasoning.level)).status)
        return { text: 'Ready', html: '<p>Garden</p>' }
      },
    },
    async art(task) {
      pictures.push(task)
      return { dataUrl: 'data:image/png;base64,iVBORw0KGgo=' }
    },
  })
  const base = await listen(t, server)
  let token
  async function api(path, expected = 200, body) {
    const response = await fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://studio.kite.example',
        ...(token && { authorization: 'Bearer ' + token }) },
      body: JSON.stringify(body),
    })
    const result = await response.json()
    assert.equal(response.status, expected, path + ' ' + (result.error || response.status))
    return result
  }
  token = (await api('/api/pair', 200, { code: issueCode() })).token
  const project = await api('/api/projects', 201, { title: 'Garden' })
  const path = '/api/projects/' + project.id
  async function idle() {
    for (let i = 0; i < 200; i++) {
      const p = await api(path)
      if (!p.busy) return p
      await sleep(10)
    }
    assert.fail('The simulated agent did not finish')
  }
  return { api, path, idle, project, coding, pictures, statuses, sent: fixture?.sent,
    saved: () => readFileSync(join(dir, 'projects.json'), 'utf8') }
}

test('Studio applies choices to one send, distinguishes provider default from host default, and guards revisions', async t => {
  const config = { ...go, allowEffort: true, effort: 'high' }
  const { api, path, idle, project, coding, sent, saved, statuses } = await studio(t, config)
  const policy = reasoningPolicy(config)
  assert.deepEqual((await api('/api/projects')).reasoning, policy)
  assert.ok(!Object.hasOwn(await api('/api/projects/archived'), 'reasoning'))
  let current = project
  for (const options of [{ effort: 'max' }, {}, { effort: 'default' }, {}, { effort: 'low' }]) {
    const body = { prompt: 'Add a moon', expectedRevision: current.revision, compact: true, ...rawOptions, ...options }
    const accepted = await api(path + '/send', 202, body)
    assert.equal(accepted.compact, true)
    assert.equal(accepted.revision, current.revision + 1)
    assert.deepEqual(accepted.message, { role: 'user', text: 'Add a moon' })
    assert.ok(!Object.hasOwn(accepted, 'effort'))
    current = await idle()
    assert.equal(current.revision, accepted.revision + 1)
    assert.equal(current.html, '<p>Garden</p>')
    const before = saved()
    await api(path + '/send', 409, body)
    assert.equal(saved(), before)
  }
  assert.deepEqual(statuses, [200, 200, 200, 200, 200])
  assert.deepEqual(coding.map(task => task.effort), ['max', undefined, 'default', undefined, 'low'])
  assert.deepEqual(sent.map(body => body.reasoning_effort), ['max', 'high', undefined, 'high', 'low'])
  for (const task of coding) {
    for (const key of Object.keys(rawOptions)) assert.ok(!Object.hasOwn(task, key))
  }
  assert.deepEqual((await api('/api/projects')).reasoning, policy)
  assert.doesNotMatch(saved(), /"effort"|"reasoning"|"thinking"|"reasoning_effort"/)
})

test('fixed levels, unknown models and hosts without a policy reject every client override before saving', async t => {
  for (const config of [{ ...openai, effort: 'low' }, { ...go, model: 'unknown', allowEffort: true }, undefined]) {
    const { api, path, saved, idle, coding, sent } = await studio(t, config)
    const library = await api('/api/projects')
    if (config) assert.deepEqual(library.reasoning.choices, [])
    else assert.ok(!Object.hasOwn(library, 'reasoning'))
    const before = saved()
    for (const effort of ['low', 'high', 'default']) await api(path + '/send', 400, { prompt: 'Build', effort })
    assert.equal(saved(), before)
    assert.equal(coding.length, 0)
    await api(path + '/send', 202, { prompt: 'Build', ...rawOptions })
    assert.equal((await idle()).html, '<p>Garden</p>')
    assert.equal(coding.length, 1)
    assert.ok(!Object.hasOwn(coding[0], 'effort'))
    if (config) assert.deepEqual(sent.map(body => body.reasoning_effort), [config.effort])
  }
})

test('invalid choices cannot start a build, change a revision or redirect a picture to the coding provider', async t => {
  const { api, path, saved, idle, project, coding, pictures, sent } = await studio(t, { ...anthropic, allowEffort: true })
  const body = { prompt: 'A painted sky', expectedRevision: project.revision }
  const before = saved()
  for (const effort of [null, false, 1, '', {}, ['high'], 'High', ' low', 'max', 'xhigh', 'constructor']) {
    await api(path + '/send', 400, { ...body, effort })
  }
  for (const effort of ['high', 'default', null]) await api(path + '/draw', 400, { ...body, effort })
  await api(path + '/send', 400, { ...body, effort: 'high', expectedRevision: '1' })
  assert.equal(saved(), before)
  assert.deepEqual([coding.length, pictures.length, sent.length], [0, 0, 0])
  await api(path + '/draw', 202, { ...body, ...rawOptions })
  const art = await idle()
  assert.equal(art.artMode, true)
  assert.equal(art.images.length, 1)
  assert.deepEqual(Object.keys(pictures[0]).sort(), ['prompt', 'signal'])
  assert.equal(sent.length, 0)
  await api(path + '/send', 409, { ...body, effort: 'high' })
  assert.deepEqual(await idle(), art)
  await api(path + '/send', 202, { prompt: 'Use the sky', expectedRevision: art.revision, effort: 'medium' })
  assert.deepEqual((await idle()).images, art.images)
  assert.equal(coding[0].hasArtwork, true)
  assert.deepEqual(sent[0].thinking, { type: 'enabled', budget_tokens: 2048 })
})
