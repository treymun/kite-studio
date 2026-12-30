import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createProviderBridge } from '../host/provider.mjs'

const env = {
  KITE_VM_TOKEN: 'vm-token-test-only-'.repeat(2),
  KITE_PROVIDER_KEY: 'mock-provider-secret', KITE_MODEL: 'demo-model',
}
const sample = { model: env.KITE_MODEL, messages: [{ role: 'user', content: 'Write a game' }] }
const answer = { choices: [{ message: { role: 'assistant', content: 'sample' } }] }
const go = { KITE_PROVIDER: 'opencode-go', KITE_MODEL: 'kimi-k3' }
const goChat = { ...sample, model: go.KITE_MODEL }
const goEndpoint = 'https://opencode.ai/inference/go/openai/v1/chat/completions'

function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), 'kite-provider-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
async function setup(t, settings = {}, custom = {}) {
  const calls = []
  const server = createProviderBridge({ ...env, ...settings }, {
    usageDir: custom.usageDir || scratch(t),
    request: async (url, init) => {
      calls.push({ url, ...init, payload: JSON.parse(init.body) })
      return Response.json(answer)
    },
    ...custom,
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close(); server.closeAllConnections() })
  const base = 'http://127.0.0.1:' + server.address().port
  const post = (body = sample, headers = {}, path = '/v1/chat/completions') => fetch(base + path, {
    method: 'POST', headers: {
      authorization: 'Bearer ' + env.KITE_VM_TOKEN, 'content-type': 'application/json', ...headers,
    },
    body: JSON.stringify(body),
  })
  return { post, calls }
}

test('bridge fails closed on unsafe configuration', () => {
  for (const override of [
    { KITE_PROVIDER: 'http://attacker' }, { KITE_MODEL: '' }, { KITE_VM_TOKEN: 'short' },
    { KITE_DAILY_CALLS: 'Infinity' }, { KITE_MAX_TOKENS: '-1' }, { KITE_PROVIDER_KEY: env.KITE_VM_TOKEN },
  ]) assert.throws(() => createProviderBridge({ ...env, ...override }))
})

test('OpenAI request uses fixed destination and fresh credentials, clips output and supports function results', async t => {
  const { post, calls } = await setup(t, { KITE_MAX_TOKENS: 256 })
  const response = await post({
    ...sample, messages: [
      { role: 'user', content: [{ type: 'text', text: 'test' }] },
      { role: 'assistant', content: null, tool_calls: [
        { id: 'call_1', type: 'function', function: { name: 'read', arguments: '{}' } },
      ] },
      { role: 'tool', content: 'done', tool_call_id: 'call_1' },
    ],
    max_completion_tokens: 50_000, store: true, url: 'https://example.org', modalities: ['audio'],
    tools: [{ type: 'function', function: { name: 'read', parameters: { type: 'object' } } }],
    web_search_options: {}, plugins: [{ id: 'web' }], service_tier: 'priority',
  }, { 'X-Api-Key': 'do not forward' })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), answer)
  const [call] = calls
  assert.equal(call.url, 'https://api.openai.com/v1/chat/completions')
  assert.equal(call.redirect, 'error')
  assert.deepEqual(call.headers, { authorization: 'Bearer ' + env.KITE_PROVIDER_KEY, 'content-type': 'application/json' })
  assert.deepEqual(Object.keys(call.payload).sort(), ['max_completion_tokens', 'messages', 'model', 'store', 'stream', 'tools'])
  assert.equal(call.payload.max_completion_tokens, 256)
  assert.equal(call.payload.store, false)
  assert.equal(call.payload.messages[0].content, 'test')
  assert.equal(call.payload.messages[2].tool_call_id, 'call_1')
})

test('rejects wrong peers and paths, unwanted tools, large bodies, off-model and multimedia requests without spending calls', async t => {
  const { post, calls } = await setup(t)
  assert.equal((await post(sample, { authorization: 'Bearer invalid' })).status, 401)
  assert.equal((await post(sample, { origin: 'https://studio.kite.example' })).status, 401)
  assert.equal((await post(sample, {}, '/v1/chat/completions?to=elsewhere')).status, 404)
  assert.equal((await post(sample, { 'Content-Type': 'text/plain' })).status, 415)
  assert.equal((await post({ ...sample, unused: 'x'.repeat(132_000) })).status, 413)
  for (const extra of [
    { n: 2 }, { model: 'other-model' }, { tools: [{ type: 'web_search' }] },
    { tools: [{ type: 'function', function: { name: 'x', parameters: { $ref: 'https://example.org' } } }] },
    { messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: 'https://example.org' } }] }] },
  ]) assert.equal((await post({ ...sample, ...extra })).status, 400)
  assert.equal(calls.length, 0)
})

test('Anthropic compatibility mode streams function calls and forwards only the requested token cap', async t => {
  const sse = 'data: {"choices":[{"delta":{"tool_calls":[{"index":0}]}}]}\n\ndata: [DONE]\n\n'
  let sent
  const { post } = await setup(t, { KITE_PROVIDER: 'anthropic' }, {
    request: async (url, init) => {
      sent = { url, payload: JSON.parse(init.body) }
      return new Response(sse, { headers: { 'content-type': 'text/event-stream; charset=utf-8', 'X-Upstream-Key': 'mock' } })
    },
  })
  const response = await post({ ...sample, stream: true, max_tokens: 900, stream_options: { include_usage: true } })
  assert.equal(await response.text(), sse)
  assert.equal(response.headers.get('X-Upstream-Key'), null)
  assert.equal(sent.url, 'https://api.anthropic.com/v1/chat/completions')
  assert.equal(sent.payload.max_tokens, 900)
  assert.equal(sent.payload.stream_options.include_usage, true)
})

test('Go uses its own endpoint and agent name, and gets the project session from the host only', async t => {
  let active = '941dc4f1-826d-4fbd-a98c-20423a37fd72'
  const first = active
  const { post, calls } = await setup(t, go, { getSessionId: () => active })
  const body = {
    ...goChat, session_id: 'caller', provider: 'other', max_completion_tokens: 16000,
    models: ['other'], plugins: ['test'], use_balance: true, metadata: { session: 'caller' },
  }
  for (const id of [first, first, 'project_B']) {
    active = id
    const response = await post(body, { 'user-agent': 'caller', 'x-opencode-session': 'caller', 'x-api-key': 'caller' })
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), answer)
    const call = calls.at(-1)
    assert.equal(call.url, goEndpoint)
    assert.equal(call.redirect, 'error')
    assert.deepEqual(call.headers, {
      authorization: 'Bearer ' + env.KITE_PROVIDER_KEY,
      'content-type': 'application/json',
      'user-agent': 'Kite-Studio/1.0',
      'x-opencode-session': id,
    })
    assert.deepEqual(call.payload, { ...goChat, max_tokens: 4096, stream: false })
  }
  assert.equal(calls.length, 3)
})

test('Go fails before quota or network without a valid project or matching unprefixed model', async t => {
  assert.throws(() => createProviderBridge({ ...env, ...go }), /project session/)
  assert.throws(() => createProviderBridge({ ...env, ...go, KITE_MODEL: 'opencode-go/kimi-k3' },
    { getSessionId: () => 'project_A' }), /bare Go model/)
  let id, reads = 0
  const { post, calls } = await setup(t, { ...go, KITE_DAILY_CALLS: 1 }, {
    getSessionId() { reads++; return id },
  })
  assert.equal((await post(sample)).status, 400)
  assert.equal((await post(goChat, { authorization: 'Bearer invalid' })).status, 401)
  assert.equal(reads, 0)
  for (id of [undefined, null, false, {}, '', 'project with spaces', 'line\nbreak', '🎮', 'x'.repeat(129),
    env.KITE_PROVIDER_KEY, env.KITE_VM_TOKEN]) {
    const response = await post(goChat, { 'x-opencode-session': 'caller' })
    assert.equal(response.status, 409)
    assert.equal((await response.json()).error.message, 'An active Kite project is required for OpenCode Go.')
  }
  assert.equal(calls.length, 0)
  id = 'project_A'
  assert.equal((await post(goChat)).status, 200)
  assert.equal(calls.length, 1)
})

test('Go preserves streamed tool events and the assistant continuation field only on Go turns', async t => {
  const tool = { type: 'function', id: 'call_1', function: { name: 'read', arguments: '{}' } }
  const delta = { role: 'assistant', reasoning_content: 'fixture', tool_calls: [{ ...tool, index: 0 }] }
  const stream = 'data: ' + JSON.stringify({ choices: [{ delta }] }) + '\n\ndata: [DONE]\n\n'
  const sent = []
  const { post } = await setup(t, go, {
    getSessionId: () => 'project_1',
    request: async (url, init) => {
      sent.push({ url, headers: init.headers, payload: JSON.parse(init.body) })
      return new Response(stream, { headers: { 'content-type': 'text/event-stream', 'x-opencode-session': 'private' } })
    },
  })
  const first = await post({ ...goChat, stream: true, stream_options: { include_usage: true } })
  assert.equal(await first.text(), stream)
  assert.equal(first.headers.get('x-opencode-session'), null)
  assert.deepEqual(sent[0].payload.stream_options, { include_usage: true })
  const turn = { role: 'assistant', tool_calls: [tool], content: null }
  const history = extra => [
    { ...goChat.messages[0], reasoning_content: 'ignore' },
    { ...turn, ...extra, metadata: { private: true } },
    { role: 'tool', content: 'ok', tool_call_id: tool.id, reasoning: 'ignore' },
  ]
  for (const field of ['reasoning_content', 'reasoning', 'reasoning_text']) {
    const extra = { [field]: 'fixture' }
    const reply = await post({ ...goChat, stream: true, messages: history(extra) })
    assert.equal(await reply.text(), stream)
    assert.equal(sent.at(-1).headers['x-opencode-session'], 'project_1')
    assert.deepEqual(sent.at(-1).payload.messages, [
      goChat.messages[0], { ...turn, ...extra }, { role: 'tool', content: 'ok', tool_call_id: tool.id },
    ])
  }
  for (const bad of [{ reasoning_content: {} }, { reasoning: 'a', reasoning_text: 'b' }]) {
    assert.equal((await post({ ...goChat, messages: history(bad) })).status, 400)
  }
  assert.equal(sent.length, 4)
  const other = await setup(t, {}, { getSessionId: () => assert.fail('Go-only getter') })
  const response = await other.post({ ...sample, messages: history({ reasoning_content: 'fixture' }) })
  assert.equal(response.status, 200)
  assert.deepEqual(other.calls[0].payload.messages[1], turn)
  assert.equal(other.calls[0].headers['x-opencode-session'], undefined)
})

test('Go never retries a rejected request on a balance endpoint and hides upstream details', async t => {
  const targets = []
  let status
  const { post } = await setup(t, go, {
    getSessionId: () => 'project_A',
    request: async url => {
      targets.push(url)
      return new Response(env.KITE_PROVIDER_KEY, { status, headers: { 'x-private': 'secret' } })
    },
  })
  for (status of [401, 403, 429, 500]) {
    const result = await post(goChat)
    assert.equal(result.status, status === 429 ? 429 : 502)
    assert.equal(result.headers.get('x-private'), null)
    assert.deepEqual(await result.json(), {
      error: { message: 'Provider request failed (HTTP ' + status + ').', type: 'bridge_error' },
    })
  }
  assert.deepEqual(targets, Array(4).fill(goEndpoint))
})

test('Go text-only mode strips tool and reasoning metadata in both directions', async t => {
  let sent
  const { post } = await setup(t, { ...go, KITE_TEXT_ONLY: '1' }, {
    getSessionId: () => 'project_A',
    request: async (_url, init) => {
      sent = JSON.parse(init.body)
      return Response.json({ choices: [{ finish_reason: 'stop', message: {
        role: 'assistant', content: 'Sample answer', reasoning_content: 'fixture',
      } }] })
    },
  })
  const response = await post({
    ...goChat, stream: true, tools: [{ type: 'function', function: { name: 'demo_tool' } }],
    messages: [...goChat.messages, { role: 'assistant', content: 'Hi', reasoning_content: 'fixture' },
      { role: 'user', content: 'Next step' }],
  })
  assert.equal(response.status, 200)
  const stream = await response.text()
  assert.match(stream, /Sample answer/)
  assert.doesNotMatch(stream, /reasoning_content|fixture/)
  assert.equal(sent.stream, false)
  assert.equal(sent.tools, undefined)
  assert.deepEqual(sent.messages.at(-2), { role: 'assistant', content: 'Hi' })
})

test('failed upstream calls consume a slot, error text is hidden, and usage survives a second server', async t => {
  const usageDir = scratch(t)
  const settings = { KITE_PROVIDER: 'openrouter', KITE_DAILY_CALLS: 1 }
  const first = await setup(t, settings, {
    usageDir, request: async () => new Response(env.KITE_PROVIDER_KEY, { status: 401 }),
  })
  const response = await first.post()
  assert.equal(response.status, 502)
  assert.equal((await response.text()).includes(env.KITE_PROVIDER_KEY), false)
  const second = await setup(t, settings, { usageDir })
  assert.equal((await second.post()).status, 429)
  assert.equal(second.calls.length, 0)
})

test('no concurrent spending, upstream aborts on timeout', async t => {
  const started = Promise.withResolvers()
  const { post } = await setup(t, {}, {
    timeoutMs: 350, request: async (_url, { signal }) => {
      started.resolve()
      await once(signal, 'abort')
      throw signal.reason
    },
  })
  const running = post()
  await started.promise
  assert.equal((await post()).status, 429)
  assert.equal((await running).status, 504)
})

test('host receives only a count and model access state, even across retries and the UTC boundary', async t => {
  const updates = [], replies = [401, 403, 429, 503, 200, 200]
  let day = '2026-12-29'
  const { post } = await setup(t, { ...go, KITE_DAILY_CALLS: 5 }, {
    getSessionId: () => 'test-project', utcDay: () => day,
    onStatus: update => updates.push(update),
    request: async () => Response.json(answer, { status: replies.shift() })
  })
  const expected = []
  const expect = (attempts, modelState) => expected.push({ attempts, allowance: 5, modelState })
  expect(0, 'idle')
  await post(sample)
  assert.deepEqual(updates, expected)
  let n = 0
  for (const state of ['rejected','rejected','throttled','failed','accepted']) {
    await (await post(goChat)).text()
    expect(++n, 'contacting')
    expect(n, state)
  }
  assert.equal((await post(goChat)).status, 429)
  expect(5, 'exhausted')
  day = '2026-12-30'
  assert.deepEqual(await (await post(goChat)).json(), answer)
  expect(1, 'contacting')
  expect(1, 'accepted')
  assert.deepEqual(updates, expected)
})

test('host counts existing slots after a limit change, ignores debris and tolerates disconnected UI', async t => {
  const usageDir = scratch(t), updates = []
  const day = '2026-12-30', path = join(usageDir, day)
  mkdirSync(path)
  for (const file of ['1', '2', '3', '0', '7.log', '501', 'notes']) writeFileSync(join(path, file), '')
  mkdirSync(join(path, '4'))
  const { post, calls } = await setup(t, { KITE_DAILY_CALLS: 2 }, {
    usageDir, utcDay: () => day, onStatus: update => { updates.push(update); throw new Error('closed') }
  })
  assert.deepEqual(updates, [{ attempts: 3, allowance: 2, modelState: 'exhausted' }])
  assert.equal((await post()).status, 429)
  assert.equal(calls.length, 0)
  const fresh = await setup(t, {}, { onStatus: () => { throw new Error('closed') } })
  assert.deepEqual(await (await fresh.post()).json(), answer)
})

test('unavailable quota storage has its own state and prevents outbound requests', async t => {
  const usageDir = join(scratch(t), 'wrong-type'), updates = []
  writeFileSync(usageDir, '')
  const { post, calls } = await setup(t, {}, { usageDir, onStatus: update => updates.push(update) })
  assert.equal((await post()).status, 502)
  assert.equal(calls.length, 0)
  assert.equal(updates.at(-1).modelState, 'unavailable')
})
