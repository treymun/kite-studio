import { randomUUID } from 'node:crypto'
import { lstatSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const maxBytes = 12 * 1024 * 1024
const maxVersions = 6
const invalid = () => new Error('Could not open the saved versions for this project.')

export function validImage(dataUrl, limit) {
  if (typeof dataUrl !== 'string' || dataUrl.length > limit ||
      !/^data:image\/(png|webp|jpeg);base64,[a-zA-Z0-9+/]+={0,2}$/.test(dataUrl)) return false
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1)
  return base64.length % 4 !== 1 && (!base64.includes('=') || base64.length % 4 === 0)
}

function brief(text) {
  const label = text.replace(/[\s\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').trim()
  return Array.from(label).slice(0, 96).join('') || 'Previous version'
}

const picture = p => p.images?.[0]?.dataUrl
const usesArt = p => typeof p.html === 'string' && p.html.includes('KITE_ART')
const sameSource = (a, b) => a.html === b.html && (a.cpp || '') === (b.cpp || '')

// Keep the time and label of the prompt that produced each artifact, independent
// of later chat, project renames or edits to the other kind of artifact.
export function previousVersion(before, next, priorModified) {
  const sourceChanged = !sameSource(before, next)
  const artChanged = picture(before) !== picture(next)
  if (!sourceChanged && !artChanged) return
  const edit = { label: brief(before.messages.at(-1)?.text || before.title), modified: next.modified }
  next.editLabel = edit.label
  // A new picture also changes a page that renders it. Keep the label and
  // both halves of that preview together without embedding art in its HTML.
  if (sourceChanged || (artChanged && usesArt(next))) next.sourceEdit = edit
  if (artChanged) next.artEdit = edit
  const linked = usesArt(before) && !!picture(before)
  const code = linked || (sourceChanged && (before.html || before.cpp))
  const art = linked || (artChanged && picture(before))
  if (!code && !art) return
  const stamp = code ? before.sourceEdit : before.artEdit
  return {
    id: randomUUID(), modified: stamp?.modified ?? priorModified, label: stamp?.label ?? brief(before.title),
    html: code ? before.html : '', cpp: code ? before.cpp || '' : '',
    images: art ? [before.images[0]] : [],
  }
}

// Project history is a read-only subset. Neither host session metadata nor
// other arbitrary fields in the store can become part of a version response.
function version(entry) {
  const { id, modified, label, html, cpp, images } = entry
  if (typeof id !== 'string' || !uuid.test(id) || !Number.isFinite(modified) || typeof label !== 'string' || label.length > 192 ||
      typeof html !== 'string' || html.length > 900000 || typeof cpp !== 'string' || cpp.length > 900000 ||
      !Array.isArray(images) || images.length > 1 || (!html && !cpp && !images.length)) throw invalid()
  const result = { id, modified, label, html, cpp, images: [] }
  if (images.length) {
    const { name, dataUrl } = images[0]
    if (typeof name !== 'string' || name.length > 80 || !validImage(dataUrl, 4300000)) throw invalid()
    result.images.push({ name, dataUrl })
  }
  return result
}

function summary({ id, modified, label, html, cpp, images }) {
  return { id, modified, label, html: !!html, cpp: !!cpp, art: !!images.length }
}

export function createVersions(dir) {
  // Cache only summaries. Reading the compact library should never pull every
  // project's code and image history into memory.
  const index = new Map()
  function file(id) {
    if (typeof id !== 'string' || !uuid.test(id)) throw invalid()
    return join(dir, 'versions-' + id + '.json')
  }
  function read(id) {
    const path = file(id)
    const info = lstatSync(path, { throwIfNoEntry: false })
    if (!info) return []
    if (!info.isFile() || info.size > maxBytes) throw invalid()
    const data = JSON.parse(readFileSync(path, 'utf8'))
    if (!Array.isArray(data) || data.length > maxVersions) throw invalid()
    return data.map(version)
  }
  function list(id) {
    if (!index.has(id)) index.set(id, read(id).map(summary))
    return index.get(id)
  }
  function count(id) {
    // A damaged or unavailable version file must not hide the active project.
    try { return list(id).length } catch { return 0 }
  }
  function get(id, versionId) {
    return read(id).find(v => v.id === versionId)
  }
  function remember(current, snapshot) {
    const saved = version(snapshot)
    const keep = read(current.id).filter(v => {
      if (sameSource(saved, v) && picture(saved) === picture(v)) return false
      const sameCode = (!v.html && !v.cpp) || sameSource(current, v)
      const sameArt = !picture(v) || picture(current) === picture(v)
      return !(sameCode && sameArt)
    })
    // Measure encoded bytes (including JSON escaping), dropping only the oldest
    // versions until both the count and per-project byte limits are respected.
    const records = []
    const encoded = []
    let bytes = 2
    for (const item of [saved, ...keep]) {
      if (records.length === maxVersions) break
      const raw = JSON.stringify(item)
      bytes += Buffer.byteLength(raw) + (records.length ? 1 : 0)
      if (bytes > maxBytes) break
      records.push(summary(item))
      encoded.push(raw)
    }
    if (!records.length) throw invalid()
    const target = file(current.id)
    const temp = target + '.' + randomUUID() + '.tmp'
    try {
      writeFileSync(temp, '[' + encoded.join(',') + ']', { mode: 0o600, flag: 'wx' })
      renameSync(temp, target)
    } catch (error) {
      if (error.code !== 'EEXIST') {
        try { unlinkSync(temp) } catch {}
      }
      throw error
    }
    index.set(current.id, records)
  }
  return { get, list, count, remember }
}
