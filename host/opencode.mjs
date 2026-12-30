// OpenCode v2 HTTP client. This module is for the trusted host only. Never
// forward an arbitrary URL, command, path, model, or session from the client.
import { engineGuide } from './engines.mjs'
import { randomUUID } from 'node:crypto'
import { posix, win32 } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
const sessionID = /^ses[a-zA-Z0-9_-]{1,100}$/
const maxHTML = 900_000
const maxCpp = 900_000
// Windows stores projects under the signed-in user's local profile. Preserve
// accented, decomposed and non-Latin names verbatim in paths and permissions.
const windowsFolder = /^\.?[\p{L}\p{N}_-][\p{L}\p{N}\p{M}_. -]*$/u
const linuxFolder = /^\.?[a-zA-Z0-9_-][a-zA-Z0-9_. -]*$/
const projectFormats = [
  'For a C++ project, respond with one complete .cpp source file in a single fenced cpp block, including on revisions. List the required compiler, language standard and libraries outside the block. Source only. Do not compile, run or claim to have tested it.',
  engineGuide,
  'Keep all projects self-contained and usable offline. Draw or generate graphics in the code.',
]
const failed = message => new Error(message)
const working = 'Working in OpenCode'
const runningCommand = 'Running the approved command'

// Only describe active tools from the current assistant message. Tool labels,
// paths, arguments and output are private, even when supplied by OpenCode.
function activity(assistant, approved) {
  let status
  let hasTools = false
  for (const part of assistant?.content ?? []) {
    if (part?.type !== 'tool') continue
    hasTools = true
    if (part.state?.status !== 'running') continue
    let current
    switch (part.name) {
      case 'read': current = 'Reading project files'; break
      case 'glob':
      case 'grep': current = 'Searching project files'; break
      case 'edit': current = 'Editing project files'; break
      case 'write': current = 'Writing project files'; break
      case 'shell':
        // A shell tool also says "running" while awaiting host review.
        if (!approved || assistant.id !== approved.messageID || part.id !== approved.id ||
            part.state.input?.command !== approved.command) return working
        current = runningCommand
        break
      default: return working
    }
    if (status && status !== current) return working
    status = current
  }
  return status ?? (hasTools ? working : 'Writing a response')
}

function rules(directory) {
  // V2 uses last-match precedence. Give the agent just one editable file.
  // OpenCode permissions are defense in depth, NOT an isolation boundary.
  return [
    { action: '*', resource: '*', effect: 'deny' },
    ...['read', 'edit'].flatMap(action =>
      ['index.html', directory.replaceAll('\\', '/') + '/index.html'].map(resource => ({ action, resource, effect: 'allow' })))
  ]
}

function nativeRules(directory) {
  const base = directory.replaceAll('\\', '/')
  return [
    { action: '*', resource: '*', effect: 'deny' },
    { action: 'external_directory', resource: '*', effect: 'deny' },
    { action: 'read', resource: base, effect: 'allow' },
    ...['read','edit'].map(action=>({ action, resource: base+'/*', effect:'allow' })),
    ...['glob','grep'].map(action=>({action, resource:'*', effect:'allow'})),
    { action:'shell', resource:'*', effect:'ask' },
    ...['.git','.opencode','.env*','opencode.json*','AGENTS.md'].flatMap(name=>
      [base+'/'+name,base+'/'+name+'/*',base+'/*/'+name,base+'/*/'+name+'/*'].flatMap(resource=>
        ['read','edit'].map(action=>({action,resource,effect:'deny'}))))
  ]
}

// OpenCode's resources can be normalized shell tokens. Show the actual pending
// command instead, paired to its exact message in the current turn. Reject
// commands which cannot be faithfully displayed, not a shortened approximation.
function pendingShell(pending,sessionId,messages,dir) {
  if(pending?.sessionID!==sessionId || pending.action!=='shell' ||
    !/^per_[a-zA-Z0-9_-]{1,128}$/.test(pending.id) || pending.source?.type!=='tool' ||
    !pending.source.id || !pending.source.messageID || !Array.isArray(pending.resources) ||
    !pending.resources.length) return
  const owner=messages.find(item=>item.type==='assistant' && item.id===pending.source.messageID)
  const tools=owner?.content.filter(item=>item.type==='tool' && item.id===pending.source.id)
  if(tools?.length!==1 || tools[0].name!=='shell' || tools[0].state?.status!=='running')return
  const input=tools[0].state.input
  if(!input || input.background || input.persistent ||
    (input.workdir!==undefined && input.workdir!=='.' && input.workdir!==dir)) return
  const command=input.command
  if(typeof command!=='string'|| !command.trim() || command.length>1500 ||
    /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(command))return
  return command
}

async function askOnce(approve,command,id,signal) {
  if(!approve)return false
  const combined=AbortSignal.any([signal,AbortSignal.timeout(65_000)])
  combined.throwIfAborted()
  const stopped=Promise.withResolvers()
  const abort=()=>stopped.resolve(false)
  combined.addEventListener('abort',abort,{once:true})
  try{
    return (await Promise.race([approve({command,id},combined),stopped.promise]))===true && !combined.aborted
  }catch{return false}
  finally{combined.removeEventListener('abort',abort)}
}

function validateSession(info, expected, config) {
  if (!sessionID.test(info?.id ?? '') || (expected && info.id !== expected) ||
      info.parentID || info.metadata?.kiteProject !== config.metadata.kiteProject ||
      info.location?.directory !== config.location.directory ||
      info.model?.id !== config.model.id || info.model?.providerID !== config.model.providerID ||
      info.agent !== config.agent || info.permissions?.length !== config.permissions.length ||
      !config.permissions.every((rule, i) =>
        Object.entries(rule).every(([key, value]) => info.permissions[i]?.[key] === value))) {
    throw failed('OpenCode session settings changed or do not match this project. Check the VM.')
  }
  return info.id
}

async function readLimited(response, maxBytes) {
  if (!response.body) return ''
  const chunks = []
  let bytes = 0
  for await (const chunk of response.body) {
    bytes += chunk.length
    if (bytes > maxBytes) throw failed('OpenCode returned too much data. Try a smaller project.')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

function collect(sessionId, reply, file, nativeCpp) {
  const images = []
  let html = ''
  let cpp = ''
  // Require standalone fences so literal backticks inside a string do not
  // truncate a program. Native source is returned as inert text only.
  let text = reply.replace(/^[ \t]*```[ \t]*(html?|cpp|c\+\+)[ \t]*\r?\n([\s\S]*?)^[ \t]*```[ \t]*\r?$/gim, (_, language, code) => {
    if (/^c/i.test(language)) {
      if (cpp) throw failed('Ask for one complete .cpp file in one code block.')
      cpp = code.trim()
      if (!cpp || cpp.length > maxCpp) throw failed('Ask for a nonempty C++ file of at most 900,000 characters.')
    } else html = code.trim()
    return ''
  })
  // A model may return an inline illustration. Never fetch arbitrary URLs,
  // expose local paths, or transfer an SVG as an image attachment.
  text = text.replace(/!\[[^\]\n]*\]\((data:image\/(png|jpeg|webp);base64,[a-z0-9+/]+=*)\)/gi,
    (_, dataUrl, extension) => {
      if (dataUrl.length <= 1_100_000 && images.length < 2) {
        images.push({ name: 'image-' + (images.length + 1) + '.' + extension.toLowerCase(), dataUrl })
      }
      return ''
    }).trim()
  if (!cpp && !html && nativeCpp?.trim()) {
    cpp=nativeCpp.trim()
    html=file?.trim()
  }
  if(cpp.length>maxCpp)throw failed('C++ source exceeds 900,000 characters.')
  if (!cpp) html ||= file?.trim()
  if (html?.length > maxHTML) throw failed('The page is too large to preview. Ask for a smaller version.')
  if (!text && !html && !cpp && !images.length) throw failed('OpenCode did not return an answer or a preview.')
  const status = cpp ? (nativeCpp ? 'C++ source ready for review. Check build status on the host.' : 'C++ source ready for review. It has not been compiled or run.') : html ? 'Your preview is ready.' : 'Your image is ready.'
  return { sessionId, text: text.slice(0, 32_000) || status,
    ...(html && { html }), ...(cpp && { cpp }), ...(images.length && { images }) }
}

export class OpenCode {
  #url
  #authorization
  #root
  #paths
  #model
  #timeoutMs
  #textOnly
  #native
  #approve
  #busy = new Set()

  constructor({ url, password, root = '/srv/kite/projects', model, provider = 'kite', timeoutMs = 300_000, textOnly = false, native = false, approve }) {
    const endpoint = new URL(url)
    const local = ['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname)
    if ((endpoint.protocol !== 'https:' && !(local && endpoint.protocol === 'http:')) ||
        endpoint.username || endpoint.password || endpoint.search || endpoint.hash || endpoint.pathname !== '/') {
      throw failed('Use an HTTPS OpenCode origin or an HTTP loopback tunnel.')
    }
    if (!password || !provider || !model) throw failed('OpenCode password, model and provider are required.')
    if (typeof textOnly !== 'boolean') throw failed('textOnly must be true or false.')
    this.#textOnly = textOnly
    if(typeof native!=='boolean' || (native && textOnly))throw failed('Select a single OpenCode mode.')
    if(approve!==undefined && typeof approve!=='function')throw failed('Invalid approval handler.')
    this.#native=native
    this.#approve=approve
    this.#paths = /^[a-zA-Z]:[\\/]/.test(root) ? win32 : posix
    const parts = root.replaceAll('\\', '/').replace(/\/$/, '').split('/')
    const folder = this.#paths === win32 ? windowsFolder : linuxFolder
    if ((this.#paths === posix && !root.startsWith('/')) || !parts.slice(1).every(part => folder.test(part)) || !parts[1]) {
      throw failed('Use an absolute Linux or Windows projects path without special characters.')
    }
    this.#url = endpoint.origin + '/api/'
    this.#authorization = 'Basic ' + Buffer.from('opencode:' + password).toString('base64')
    this.#root = this.#paths.normalize(root).replace(/[\\/]$/, '')
    this.#model = { id: model, providerID: provider }
    this.#timeoutMs = timeoutMs
  }

  async #request(path, signal, { body, file = false } = {}) {
    const headers = { authorization: this.#authorization }
    if (body !== undefined) headers['content-type'] = Buffer.isBuffer(body) ? 'application/octet-stream' : 'application/json'
    const response = await fetch(this.#url + path, {
      method: body === undefined ? 'GET' : 'POST', redirect: 'error', headers, signal,
      body: Buffer.isBuffer(body) ? body : JSON.stringify(body)
    }).catch(() => {
      signal.throwIfAborted()
      throw failed('Could not reach OpenCode. Check the private connection to the VM.')
    })
    if (!response.ok) {
      await response.body?.cancel()
      if (file && response.status === 404) return null
      if (response.status === 401) throw failed('OpenCode rejected the server password.')
      if (response.status === 404) throw failed('OpenCode session or endpoint not found. Check the VM and OpenCode version.')
      throw failed('OpenCode request failed (HTTP ' + response.status + '). Check the VM.')
    }
    if(response.status===204 && path.endsWith('/reply'))return
    const raw = await readLimited(response, file ? maxHTML * 4 : 8_000_000)
    if (file) return raw
    try { return JSON.parse(raw) } catch { throw failed('Expected a response from the OpenCode v2 API.') }
  }

  async check() {
    const info = await this.#request('info', AbortSignal.timeout(8_000))
    if (!/^2\./.test(info?.version ?? '')) throw failed('This connection requires OpenCode v2.')
    return true
  }

  async run({ id, sessionId, prompt, signal, hasArtwork = false, onUpdate = () => {} }) {
    if (!uuid.test(id) || (sessionId && !sessionID.test(sessionId))) throw failed('Invalid OpenCode project or session.')
    if (this.#busy.has(id)) throw failed('This project is already running.')
    const timeout = AbortSignal.timeout(this.#timeoutMs)
    const control = new AbortController()
    const stop = AbortSignal.any([signal, timeout, control.signal].filter(Boolean))
    const request = (path, options) => this.#request(path, stop, options)
    // The text-only service stores a separate session per UUID. Its fixed cwd
    // is empty. Never create a project file, request an attachment or load HTML
    // from disk in this mode. The model bridge separately enforces text I/O.
    const directory = this.#textOnly ? this.#root : this.#paths.join(this.#root, id)
    const config = {
      title: 'Kite ' + id, agent: 'build', model: this.#model,
      metadata: { kiteProject: id }, location: { directory },
      permissions: this.#textOnly ? [{action:'*',resource:'*',effect:'deny'}] : this.#native ? nativeRules(directory) : rules(directory)
    }
    let active = false
    this.#busy.add(id)
    try {
      stop.throwIfAborted()
      if (!sessionId) {
        // OpenCode v2 creates missing parents for a write. Do not issue a
        // shell command and never use a title or prompt in a filesystem path.
        if (!this.#textOnly) {
          const query = new URLSearchParams({ 'location[directory]': this.#root, path: id + '/.kite-project' })
          const marker = await request('experimental/fs/write?' + query, { body: Buffer.from(id) })
          if (marker.data?.path !== this.#paths.join(directory, '.kite-project')) throw failed('Unexpected OpenCode project directory.')
        }
        const created = await request('session', { body: config })
        sessionId = validateSession(created.data, null, config)
      } else {
        const current = await request('session/' + sessionId)
        validateSession(current.data, sessionId, config)
      }
      await onUpdate({ sessionId, status: working })
      const path = 'session/' + sessionId
      const turn = 'msg_' + randomUUID().replaceAll('-', '')
      const picture = hasArtwork === true ? [
        'The project has an image in its Art tab. To use this picture in HTML, set an image src to window.KITE_ART, a local data URL supplied by the preview. Use this exact identifier. Never read a separate image file, invent base64 or fetch a URL.',
      ] : []
      const text = this.#native ? [
        'Work only in this project. Inspect existing project files before editing them. Use dedicated file tools.',
        'For web games and apps, create or update index.html. Inline all CSS, JavaScript and graphics. No network or storage.',
        ...projectFormats.slice(1),
        'For a C++ game, write a complete main.cpp using C++17 and Win32 with no extra downloads or assets.',
        'Build from the current project directory with clang++.exe -std=c++17 -O2 -static main.cpp -o game.exe.',
        'Add -mwindows for a GUI, -municode for wWinMain, and appropriate MinGW libraries such as -lgdi32 -luser32 where required.',
        'Each shell call needs the host owner to approve it. Use one short single-line foreground command at a time in the current directory.',
        'Avoid scripts, package installation, background tasks and accessing secrets. Never run the game executable or upload it.',
        'Report compiler results accurately. If approval is unavailable, leave the source for manual review and do not retry the command.',
        'If writing source fails, return one complete fenced cpp or html code block. Keep explanations concise.',
        ...picture, '', 'User request:', prompt
      ].join('\n') : this.#textOnly ? [
        'Work entirely in your reply. No tools, commands, files or external resources are available.',
        ...projectFormats,
        'For a web game or app, return one complete document in a fenced html block, including when revising it.',
        'Keep the project compact, self-contained and touch-friendly. Use inline CSS, JavaScript and drawings.',
        'Never request or include personal information, remote resources, storage, navigation or browser permissions.',
        'Keep explanations brief. For ordinary questions, reply in plain language.',
        ...picture, '', 'User request:', prompt
      ].join('\n') : [
        ...projectFormats,
        'For web games and apps, create or update a complete, touch-friendly index.html in this project.',
        'Read the existing file before editing. Use inline CSS, JavaScript and graphics only.',
        'No remote resources, navigation, storage, personal information, or browser permissions.',
        'Use file tools only. When the file cannot be written, return a single complete fenced html block.',
        'For other questions, reply normally. Explain the result briefly in friendly plain language.',
        ...picture, '', 'User request:', prompt
      ].join('\n')
      active = true
      const queued = await request(path + '/prompt', { body: { id: turn, text, metadata: { kiteTurn: turn } } })
      if (queued.data?.id !== turn || queued.data?.sessionID !== sessionId) throw failed('OpenCode did not queue the requested turn.')

      // V2 records an idle message with the outcome at each turn boundary.
      // Check the exact inbound message ID, never an earlier completed turn.
      let status = working
      let approved
      let reply = ''
      const handled=new Set()
      for (;;) {
        const [page, permissions, forms] = await Promise.all([
          request(path + '/message?order=desc&limit=40'),
          request(path + '/permission'), request(path + '/form')
        ])
        if (!Array.isArray(forms.data) || !Array.isArray(permissions.data) || forms.data.length ||
          permissions.data.length > (this.#native ? 1 : 0)) {
          throw failed('OpenCode needs a decision on the host. No permission was granted.')
        }
        const messages = page.data
        const anchor = messages.findIndex(m => m.type === 'user' && (m.id === turn || m.metadata?.kiteTurn === turn))
        if(permissions.data.length && anchor<0)throw failed('Unrecognized permission request.')
        if (anchor >= 0) {
          const recent = messages.slice(0, anchor)
          if (recent.some(m => m.type === 'user')) throw failed('Another user changed this session on the VM.')
          if (this.#textOnly && recent.some(m => m.type === 'assistant' && m.content.some(part => part.type === 'tool'))) {
            throw failed('Unexpected tool request in a text-only session.')
          }
          const idle = recent.find(m => m.type === 'idle')
          const assistant = recent.find(m => m.type === 'assistant')
          if(permissions.data.length){
            const permission=permissions.data[0]
            const command=pendingShell(permission,sessionId,recent,directory)
            if(!command || idle || handled.has(permission.id))throw failed('Unrecognized or repeated permission request.')
            handled.add(permission.id)
            await onUpdate({sessionId,status:'Waiting for the host to review a command'})
            const accepted=await askOnce(this.#approve,command,id,stop)
            stop.throwIfAborted()
            await request(path+'/permission/'+permission.id+'/reply',{body:{decision:accepted?'once':'reject'}})
            if(!accepted)throw failed('The host declined the shell command.')
            approved = { messageID: permission.source.messageID, id: permission.source.id, command }
            await onUpdate({sessionId,status:status=runningCommand})
            continue
          }
          if (idle) {
            active = false
            if (idle.outcome !== 'succeeded' || assistant?.error ||
                ['error','length','content-filter'].includes(assistant?.finish)) {
              throw failed('OpenCode did not finish this request. Check the model and usage limits on the host.')
            }
            reply = assistant?.content.filter(part => part.type === 'text').map(part => part.text).join('\n') ?? ''
            break
          }
          const next = activity(assistant, approved)
          if (next !== status) await onUpdate({ sessionId, status: status = next })
        }
        await delay(1_000, undefined, { signal: stop })
      }
      if (this.#textOnly) return collect(sessionId, reply)
      await onUpdate({ sessionId, status: this.#native ? 'Checking for a preview and source code' : 'Checking for a preview' })
      const query = new URLSearchParams({ 'location[directory]': directory })
      const file = await request('fs/read/index.html?' + query, { file: true })
      const cpp=this.#native ? await request('fs/read/main.cpp?' + query, {file:true}) : null
      return collect(sessionId, reply, file, cpp)
    } catch (error) {
      control.abort()
      if (active) {
        await this.#request('session/' + sessionId + '/interrupt?resume=false',
          AbortSignal.timeout(4_000), { body: {} }).catch(() => {})
      }
      if (signal?.aborted) throw new DOMException('Stopped by the user.', 'AbortError')
      if (timeout.aborted) throw failed('OpenCode took too long. Check the VM before trying again.')
      throw error
    } finally {
      this.#busy.delete(id)
    }
  }
}
