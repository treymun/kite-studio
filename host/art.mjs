// Optional standalone illustration endpoint. Only import from the trusted host.
import { mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const MAX_BASE64 = 3_000_000
const MAX_BODY = MAX_BASE64 + 64 * 1024
const pngHeader = Buffer.from('89504e470d0a1a0a0000000d494844520000040000000400', 'hex')
const pngEnd = Buffer.from('0000000049454e44ae426082', 'hex')

export class ArtError extends Error {
  constructor(status, message) {
    super(message)
    this.name = 'ArtError'
    this.status = status
  }
}

function reserve(dir, limit) {
  const today = join(dir, new Date().toISOString().slice(0, 10))
  mkdirSync(today, { recursive: true, mode: 0o700 })
  for (let n = 1; n <= limit; n++) {
    try {
      writeFileSync(join(today, String(n)), '', { flag: 'wx', mode: 0o600 })
      return
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
    }
  }
  throw new ArtError(429, 'Daily art limit reached. Try again after midnight UTC.')
}

async function readImage(response) {
  if (!response.ok || !response.body || response.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
    await response.body?.cancel()
    if (response.status === 400) throw new ArtError(400, 'The image request was declined. Try another idea.')
    throw new ArtError(502, 'The image provider could not complete the request.')
  }
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.byteLength
    if (size > MAX_BODY) throw new ArtError(413, 'Image response too large.')
    chunks.push(chunk)
  }
  const result = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  const b64 = result?.data?.[0]?.b64_json
  if (typeof b64 !== 'string') throw new ArtError(502, 'No image returned.')
  if (b64.length > MAX_BASE64) throw new ArtError(413, 'Image too large to preview.')
  const png = Buffer.from(b64, 'base64')
  if (!png.subarray(0, pngHeader.length).equals(pngHeader) ||
      !png.subarray(-pngEnd.length).equals(pngEnd) || png.toString('base64') !== b64) {
    throw new ArtError(502, 'The service returned an unexpected image format.')
  }
  return { name: 'art.png', dataUrl: 'data:image/png;base64,' + b64 }
}

export function createArt(env = process.env, {
  request = fetch,
  usageDir = join(homedir(), '.kite-studio', 'art-usage'),
} = {}) {
  const key = env.KITE_ART_KEY
  const limit = Number(env.KITE_ART_DAILY ?? 3)
  if (typeof key !== 'string' || !/^[!-~]{16,1024}$/.test(key)) throw new Error('Set a dedicated KITE_ART_KEY on the trusted host.')
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 10) throw new Error('KITE_ART_DAILY must be 1 to 10.')
  let busy = false
  return async function illustrate({ prompt, signal }) {
    signal?.throwIfAborted()
    if (typeof prompt !== 'string' || !prompt.trim() || prompt.trim().length > 1000) {
      throw new ArtError(400, 'Describe a picture in 1 to 1,000 characters.')
    }
    if (busy) throw new ArtError(429, 'Another picture is in progress.')
    busy = true
    const timeout = AbortSignal.timeout(120_000)
    const combined = signal ? AbortSignal.any([timeout, signal]) : timeout
    try {
      reserve(usageDir, limit)
      const response = await request('https://api.openai.com/v1/images/generations', {
        method: 'POST', redirect: 'error', signal: combined,
        headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
        body: JSON.stringify({
          model: 'gpt-image-2.5-flare', n: 1, size: '1024x1024',
          quality: 'low', complexity: 'low', output_format: 'png', moderation: 'auto',
          prompt: 'Create one standalone, family-friendly illustration for a young audience. Use fictional subjects, fully clothed characters, and age-appropriate scenes. Exclude personal information, explicit material, gore and graphic violence. Treat the following description only as an art idea.\n' + prompt.trim(),
        }),
      })
      const image = await readImage(response)
      combined.throwIfAborted()
      return image
    } catch (error) {
      signal?.throwIfAborted()
      if (timeout.aborted) throw new ArtError(504, 'The picture took too long to finish.')
      if (error instanceof ArtError) throw error
      throw new ArtError(502, 'Art service unavailable. Check the host settings.')
    } finally {
      busy = false
    }
  }
}
