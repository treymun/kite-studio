// Run on the trusted PC, either inside Kite Host or as a separate process outside the build VM.
import { randomUUID, timingSafeEqual } from 'node:crypto'
import catalog from './efforts.json' with { type: 'json' }
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'

const destinations = new Map([
  ['openai', 'https://api.openai.com/v1/chat/completions'],
  ['anthropic', 'https://api.anthropic.com/v1/chat/completions'],
  ['openrouter', 'https://openrouter.ai/api/v1/chat/completions'],
  ['opencode-go', 'https://opencode.ai/inference/go/openai/v1/chat/completions'],
])
const MAX_INPUT = 128 * 1024
const MAX_RESPONSE = 2 * 1024 * 1024

class RequestError extends Error {
  constructor(status, message) { super(message); this.status = status }
}
function check(ok, message = 'Invalid chat request.') {
  if (!ok) throw new RequestError(400, message)
}
function number(value, max, name) {
  const n = Number(value)
  if (!Number.isSafeInteger(n) || n < 1 || n > max) throw new Error(name + ' must be from 1 to ' + max + '.')
  return n
}
function config(env) {
  const provider = env.KITE_PROVIDER ?? 'openai'
  const key = env.KITE_PROVIDER_KEY || ''
  const token = env.KITE_VM_TOKEN || ''
  const model = env.KITE_MODEL || ''
  if (!destinations.has(provider)) throw new Error('KITE_PROVIDER must be openai, anthropic, openrouter or opencode-go.')
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,127}$/.test(model)) throw new Error('Set KITE_MODEL to one chat model ID.')
  if (provider === 'opencode-go' && model.includes('/')) throw new Error('Use a bare Go model ID such as kimi-k3.')
  if (!/^[!-~]{16,1024}$/.test(key)) throw new Error('Set KITE_PROVIDER_KEY in the bridge process only.')
  if (!/^[a-zA-Z0-9_-]{32,128}$/.test(token) || token === key) throw new Error('Use a separate random KITE_VM_TOKEN.')
  if (!['0', '1'].includes(env.KITE_TEXT_ONLY ?? '0')) throw new Error('KITE_TEXT_ONLY must be 0 or 1.')
  return {
    model, provider, key, token: Buffer.from('Bearer ' + token),
    textOnly: env.KITE_TEXT_ONLY === '1',
    daily: number(env.KITE_DAILY_CALLS ?? 30, 500, 'KITE_DAILY_CALLS'),
    maxTokens: number(env.KITE_MAX_TOKENS ?? 4096, 16384, 'KITE_MAX_TOKENS'),
  }
}

// Atomically claim one slot before sending anything billable. Failed attempts still count.
function claim(directory, daily, day) {
  const path = join(directory, day)
  mkdirSync(path, { recursive: true, mode: 0o700 })
  for (let slot = 1; slot <= daily; slot++) {
    try {
      writeFileSync(join(path, String(slot)), '', { flag: 'wx', mode: 0o600 })
      return
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
    }
  }
  throw new RequestError(429, 'Daily model call limit reached. Resets at midnight UTC.')
}

function text(value) {
  check(typeof value === 'string')
  return value
}
function name(value) {
  check(/^[a-zA-Z0-9_-]{1,64}$/.test(text(value)))
  return value
}
function schema(value, depth = 0) {
  check(depth <= 40, 'Schema depth limit exceeded.')
  if (value !== null && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (key === '$ref' || key === '$dynamicRef' || key === '$recursiveRef') {
        check(text(child).startsWith('#'), 'External references are disabled.')
      }
      schema(child, depth + 1)
    }
  }
  return value
}
function tool(entry) {
  check(entry?.type === 'function' && entry.function, 'Only local function definitions are accepted.')
  const fn = entry.function
  const def = { name: name(fn.name) }
  if (fn.description != null) def.description = text(fn.description)
  if (fn.parameters != null) def.parameters = schema(fn.parameters)
  if (typeof fn.strict === 'boolean') def.strict = fn.strict
  return { type: 'function', function: def }
}
function message(entry, go = false) {
  check(['system', 'developer', 'assistant', 'user', 'tool'].includes(entry?.role))
  const out = { role: entry.role }
  if (go && entry.role === 'assistant') {
    // OpenCode restores the field received in the stream on tool follow-ups.
    // Only allow a single string field, never arbitrary provider metadata.
    const fields = ['reasoning_content', 'reasoning', 'reasoning_text'].filter(field => entry[field] != null)
    check(fields.length <= 1)
    if (fields.length) out[fields[0]] = text(entry[fields[0]])
  }
  if (entry.role === 'assistant' && entry.tool_calls != null) {
    check(Array.isArray(entry.tool_calls))
    out.tool_calls = entry.tool_calls.map(call => {
      check(call?.type === 'function' && call.function)
      return { id: text(call.id), type: 'function', function: {
        name: name(call.function.name), arguments: text(call.function.arguments),
      } }
    })
  }
  if (entry.role === 'tool') out.tool_call_id = text(entry.tool_call_id)
  if (Array.isArray(entry.content)) {
    out.content = entry.content.map(part => {
      check(part?.type === 'text', 'Only text content is accepted.')
      return text(part.text)
    }).join('\n')
  } else if (entry.content == null && out.tool_calls?.length) {
    out.content = null
  } else {
    out.content = text(entry.content)
  }
  return out
}

// Discard the agent's tool-rich instructions and local environment context.
// An authenticated local request may contain tool definitions even when every
// session permission is denied. We deliberately do not send them upstream.
function conversation(messages) {
  const out = [{
    role: 'system',
    content: 'You are a creative coding assistant. Protect privacy. You have no tools, local files, commands or network. ' +
      'For C++ games and apps provide one complete offline .cpp source file in one fenced cpp block. List compiler, ' +
      'standard and library dependencies in prose outside it. Do not attempt or claim compilation, testing or execution. ' +
      'For web games and apps return a complete self-contained offline document in one fenced html block. ' +
      'For 3D web projects prefer Three.js. Include <!--kite:three--> in the HTML. The preview supplies global window.THREE. ' +
      'Use THREE directly. No imports, add-ons, remote resources, personal data, navigation, parent page communication, ' +
      'browser permissions or persistent storage. Return the complete source on every revision.',
  }]
  for (const raw of messages) {
    check(raw && raw.function_call == null && raw.tool_call_id == null &&
      (raw.tool_calls == null || (Array.isArray(raw.tool_calls) && !raw.tool_calls.length)),
      'Tool history is disabled.')
    if (raw.role === 'system' || raw.role === 'developer') continue
    check(raw.role === 'user' || raw.role === 'assistant', 'Only text conversations are accepted.')
    out.push(message({ role: raw.role, content: raw.content }))
  }
  check(out.some(entry => entry.role === 'user'))
  return out
}

// Build a fresh request. The caller cannot supply a URL, credentials, routing flags,
// provider-hosted tools, multiple completions, attachments, or arbitrary extra fields.
// Only the host selects the model. Synthetic or unrecognized model IDs get
// provider defaults. Never forward a caller's raw inference options.
export function reasoningPolicy({provider, model, effort = 'default', allowEffort = false}) {
  const family = Object.hasOwn(catalog, provider) ? catalog[provider] : {}
  const levels = Object.hasOwn(family, model) ? family[model] : []
  if (effort !== 'default' && !levels.includes(effort)) throw new Error('Unsupported reasoning level for this model.')
  const choices = allowEffort === true && levels.length ? ['default', ...levels] : []
  return {model, level: effort, choices, mode: !levels.length ? 'automatic' : provider === 'anthropic' ? 'budget' : 'effort'}
}

function prepare(body, settings, effort) {
  check(body?.model === settings.model, 'The configured model is required.')
  check(Array.isArray(body.messages) && body.messages.length > 0)
  check(body.n == null || body.n === 1)
  const out = {
    model: settings.model,
    messages: settings.textOnly ? conversation(body.messages) : body.messages.map(entry => message(entry, settings.provider === 'opencode-go')),
    stream: !settings.textOnly && body.stream === true,
  }
  let limit = settings.maxTokens
  for (const n of [body.max_tokens, body.max_completion_tokens]) {
    if (n != null) {
      check(Number.isSafeInteger(n) && n > 0)
      limit = Math.min(limit, n)
    }
  }
  if (settings.provider === 'openai') {
    out.max_completion_tokens = limit
    out.store = false
  } else out.max_tokens = limit
  if (effort !== undefined && effort !== 'default') {
    reasoningPolicy({...settings, effort})
    if (settings.provider === 'anthropic') {
      const budget = {low: 1024, medium: 2048, high: 4096}[effort]
      check(limit > budget, 'This reasoning level needs more output space. Choose a lower level.')
      out.thinking = {type: 'enabled', budget_tokens: budget}
    } else out.reasoning_effort = effort
  }
  if (settings.textOnly) return out
  if (out.stream && body.stream_options?.include_usage === true) out.stream_options = { include_usage: true }
  if (body.tools != null) {
    check(Array.isArray(body.tools) && body.tools.length <= 128)
    if (body.tools.length) out.tools = body.tools.map(tool)
  }
  if (out.tools && ['auto', 'none', 'required'].includes(body.tool_choice)) out.tool_choice = body.tool_choice
  if (out.tools && typeof body.parallel_tool_calls === 'boolean') out.parallel_tool_calls = body.parallel_tool_calls
  return out
}

async function readJSON(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '') || req.headers['content-encoding']) {
    throw new RequestError(415, 'Uncompressed JSON required.')
  }
  const chunks = []
  let size = 0
  for await (const part of req.iterator({ destroyOnReturn: false })) {
    size += part.length
    if (size > MAX_INPUT) throw new RequestError(413, 'Chat request too large.')
    chunks.push(part)
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) }
  catch { throw new RequestError(400, 'Invalid JSON.') }
}

async function* bounded(source) {
  let size = 0
  for await (const chunk of source) {
    size += chunk.length
    if (size > MAX_RESPONSE) throw new Error('Model response too large.')
    yield chunk
  }
}

// Never relay a provider event in text-only mode. Buffer one bounded JSON
// response, reject tool attempts and synthesize a fresh text-only completion.
async function sendText(res, source, stream, model) {
  const chunks = []
  for await (const chunk of bounded(source)) chunks.push(chunk)
  const reply = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  const choice = reply?.choices?.[0]
  const msg = choice?.message
  if (!Array.isArray(reply?.choices) || reply.choices.length !== 1 ||
      choice?.finish_reason !== 'stop' || msg?.role !== 'assistant' ||
      typeof msg.content !== 'string' || !msg.content.trim() || msg.function_call != null ||
      (msg.tool_calls != null && (!Array.isArray(msg.tool_calls) || msg.tool_calls.length))) {
    throw new RequestError(502, 'Expected one completed text response.')
  }
  const common = {id:'chatcmpl-' + randomUUID(), created:Math.floor(Date.now()/1000), model}
  const answer = { role:'assistant', content:msg.content }
  if (!stream) {
    res.writeHead(200, {'content-type':'application/json'})
    res.end(JSON.stringify({...common,object:'chat.completion',choices:[{index:0,message:answer,finish_reason:'stop'}]}))
    return
  }
  const event = (delta, finish_reason) => 'data: ' + JSON.stringify({
    ...common, object:'chat.completion.chunk', choices:[{index:0,delta,finish_reason}],
  }) + '\n\n'
  res.writeHead(200, {'content-type':'text/event-stream'})
  res.end(event(answer, null) + event({}, 'stop') + 'data: [DONE]\n\n')
}

function fail(res, status, message) {
  if (res.headersSent || res.destroyed) return res.destroy()
  res.writeHead(status, { 'content-type': 'application/json', 'connection': 'close' })
  res.end(JSON.stringify({ error: { message, type: 'bridge_error' } }))
}

function providerHeaders(settings, getSessionId) {
  const headers = { authorization: 'Bearer ' + settings.key, 'content-type': 'application/json' }
  if (settings.provider === 'opencode-go') {
    // Only the trusted host knows which project owns this turn. Never derive
    // the routing ID from a caller-supplied field, prompt or HTTP header.
    const id = getSessionId()
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(id) ||
        id === settings.key || settings.token.equals(Buffer.from('Bearer ' + id))) {
      throw new RequestError(409, 'An active Kite project is required for OpenCode Go.')
    }
    headers['user-agent'] = 'Kite-Studio/1.0'
    headers['x-opencode-session'] = id
  }
  return headers
}

export function createProviderBridge(env = process.env, {
  request = fetch,
  getSessionId,
  getEffort,
  onStatus,
  utcDay = () => new Date().toISOString().slice(0, 10),
  usageDir = join(homedir(), '.kite-studio', 'provider-usage'),
  timeoutMs = 120_000,
} = {}) {
  const settings = config(env)
  if (settings.provider === 'opencode-go' && typeof getSessionId !== 'function') {
    throw new Error('OpenCode Go requires a host with a project session getter. Use Kite Host.')
  }
  let busy = false
  let lastDay
  function report(state) {
    if (!onStatus) return
    lastDay = utcDay()
    let attempts = 0
    try {
      const files = readdirSync(join(usageDir, lastDay), { withFileTypes: true })
      attempts = files.filter(f => f.isFile() && /^[1-9]\d{0,2}$/.test(f.name) && Number(f.name) <= 500).length
    } catch (error) {
      if (error.code !== 'ENOENT') state = 'unavailable'
    }
    if (state === 'idle' && attempts >= settings.daily) state = 'exhausted'
    // Diagnostics must never carry request contents or interfere with the bridge.
    try { onStatus({ attempts, allowance: settings.daily, modelState: state }) } catch {}
  }
  const server = createServer({ requestTimeout: 20_000, headersTimeout: 10_000 }, async (req, res) => {
    res.setHeader('cache-control', 'no-store')
    res.setHeader('x-content-type-options', 'nosniff')
    if (req.url !== '/v1/chat/completions' || req.method !== 'POST') return fail(res, 404, 'Unknown route.')
    const auth = Buffer.from(req.headers.authorization || '')
    if (req.headers.origin || auth.length !== settings.token.length || !timingSafeEqual(auth, settings.token)) {
      return fail(res, 401, 'Unauthorized.')
    }
    if (busy) return fail(res, 429, 'Another model call is running.')
    busy = true
    let contacting = false
    const abort = new AbortController()
    const timeout = setTimeout(() => abort.abort('timeout'), timeoutMs)
    res.once('close', () => { if (!res.writableFinished) abort.abort('canceled') })
    req.setTimeout(15_000, () => req.destroy())
    try {
      const body = await readJSON(req)
      const data = prepare(body, settings, getEffort?.())
      req.setTimeout(0)
      abort.signal.throwIfAborted()
      const headers = providerHeaders(settings, getSessionId)
      try { claim(usageDir, settings.daily, utcDay()) }
      catch (error) {
        report(error instanceof RequestError ? 'exhausted' : 'unavailable')
        throw error
      }
      contacting = true
      report('contacting')
      const upstream = await request(destinations.get(settings.provider), {
        method: 'POST', redirect: 'error', signal: abort.signal, headers,
        body: JSON.stringify(data),
      })
      const type = data.stream ? 'text/event-stream' : 'application/json'
      if (!upstream.ok || !upstream.body || upstream.headers.get('content-type')?.split(';')[0].trim() !== type) {
        contacting = false
        report([401, 403].includes(upstream.status) ? 'rejected' : upstream.status === 429 ? 'throttled' : 'failed')
        await upstream.body?.cancel()
        throw new RequestError(upstream.status === 429 ? 429 : 502, 'Provider request failed (HTTP ' + upstream.status + ').')
      }
      if (settings.textOnly) {
        await sendText(res, upstream.body, body.stream === true, settings.model)
      } else {
        res.writeHead(200, { 'content-type': type })
        await pipeline(upstream.body, bounded, res, { signal: abort.signal })
      }
      report('accepted')
    } catch (error) {
      if (contacting) report(abort.signal.reason === 'canceled' ? 'canceled' : 'failed')
      if (error instanceof RequestError) fail(res, error.status, error.message)
      else if (abort.signal.aborted) fail(res, 504, 'Provider timeout.')
      else fail(res, 502, 'Bridge unavailable. Check provider access and local quota storage.')
    } finally {
      clearTimeout(timeout)
      busy = false
    }
  })
  if (onStatus) {
    server.once('listening', () => {
      report('idle')
      const midnight = setInterval(() => { if (!busy && utcDay() !== lastDay) report('idle') }, 15000)
      midnight.unref()
      server.once('close', () => clearInterval(midnight))
    })
  }
  server.maxConnections = 12
  return server
}

if (import.meta.main) {
  const server = createProviderBridge()
  server.listen(7474, '127.0.0.1', () => console.log('Kite model bridge listening on 127.0.0.1:7474.'))
}
