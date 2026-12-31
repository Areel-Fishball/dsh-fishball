/**
 * What happened in one outside engine's session, as the entries the session detail view reads
 * (release note agent-engines.md names the form). One file per session, one JSON line per version of an entry: the newest
 * line of an `id` wins, `pos` says where it stands and never changes.
 *
 * - `seq` is the change cursor. It follows the clock (at least one more than the last), so it goes on rising after a restart
 *   although growing versions of a text are never written, only its last one: a reader's old cursor stays good.
 * - Secrets are masked before anything is kept. A text keeps RECORD.storedBytes; a page shows RECORD.shownBytes of it.
 */
import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { RECORD } from './constants.js'
import { maskSecrets } from './mask.js'
import { byteLength, cutToBytes, serialChain } from './support.js'

/** Every text in `value`, changed by `change`; the rest as it is. */
function eachText(value, change) {
  if (typeof value === 'string') return change(value)
  if (Array.isArray(value)) return value.map((item) => eachText(item, change))
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, eachText(item, change)]))
}

/** `entry` with each text cut to `maxBytes`; `truncated` says that one was. */
function cutEntry(entry, maxBytes) {
  let truncated = entry.truncated === true
  const cut = eachText(entry, (text) => {
    if (byteLength(text) <= maxBytes) return text
    truncated = true
    return cutToBytes(text, maxBytes, RECORD.ellipsis)
  })
  return truncated ? { ...cut, truncated } : cut
}

/** `entries` from the front (or, `fromEnd`, the back) that fit one page; entries of one `seq` never part. */
function pageOf(entries, limit, { fromEnd = false } = {}) {
  const count = Math.min(limit ?? RECORD.pageEntries, RECORD.pageEntries)
  const ordered = fromEnd ? [...entries].reverse() : entries
  const page = []
  let used = 0
  for (const entry of ordered) {
    const shown = cutEntry(entry, RECORD.shownBytes)
    used += byteLength(JSON.stringify(shown))
    if (page.length > 0 && (page.length >= count || used > RECORD.pageBytes) && entry.seq !== page.at(-1).seq) break
    page.push(shown)
  }
  return { entries: fromEnd ? page.reverse() : page, more: page.length < entries.length }
}

/**
 * @param folder - the records' folder
 * @param sessionId - names the file: made here, so it is safe in a path
 * @param deps.now - epoch ms
 * @param deps.onFailed - told of a write that failed; the entry stays readable while the session is open
 */
export async function openRecord(folder, sessionId, { now, onFailed }) {
  const file = join(folder, sessionId + RECORD.extension)
  const chain = serialChain()
  const listeners = new Set()
  /** id → the newest version. */
  const entries = new Map()
  let stored = ''
  try { stored = await readFile(file, RECORD.encoding) } catch (error) { if (error?.code !== RECORD.missingCode) throw error }
  for (const line of stored.split('\n')) {
    // A line cut by a crash is no entry.
    try { const entry = JSON.parse(line); entries.set(entry.id, entry) } catch { /* passed over */ }
  }
  /** What closes a line cut by a crash, so the next entry gets its own. */
  let start = stored === '' || stored.endsWith('\n') ? '' : '\n'
  let lastSeq = 0
  let lastPos = 0
  for (const { seq, pos } of entries.values()) { lastSeq = Math.max(lastSeq, seq); lastPos = Math.max(lastPos, pos) }

  const inOrder = () => [...entries.values()].sort((a, b) => a.pos - b.pos)

  return Object.freeze({
    /**
     * Adds an entry, or replaces the one with its `id`: fields not given keep their last value.
     * @param options.growing - a version that another will soon replace: shown, never written
     * @returns the entry as kept
     */
    put({ id, ...fields }, { growing = false } = {}) {
      const before = entries.get(id)
      const at = now()
      lastSeq = Math.max(lastSeq + 1, at)
      const given = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)
        // An id may look like a secret; it is what the reader joins entries by.
        .map(([name, value]) => [name, RECORD.ids.includes(name) ? value : eachText(value, maskSecrets)]))
      const entry = Object.freeze({
        pos: before?.pos ?? ++lastPos, at: before?.at ?? at, ...before,
        ...cutEntry(given, RECORD.storedBytes), id, seq: lastSeq,
      })
      entries.set(id, entry)
      if (!growing) {
        chain(async () => {
          await mkdir(dirname(file), { recursive: true, mode: RECORD.folderMode })
          await appendFile(file, start + JSON.stringify(entry) + '\n', { mode: RECORD.fileMode })
          start = ''
        }).catch(onFailed)
      }
      for (const listener of [...listeners]) listener()
      return entry
    },
    get: (id) => entries.get(id),
    all: inOrder,
    /**
     * One page: changes since `after` (a `seq`), or what stands before `before` (a `pos`), or the newest; or one whole entry
     * by `id`. @returns `{entries, next, more}`; `next` is the cursor for `after`
     */
    page({ after, before, limit, id } = {}) {
      if (id !== undefined) return { entries: entries.has(id) ? [entries.get(id)] : [], next: lastSeq, more: false }
      if (after !== undefined) {
        const changed = pageOf([...entries.values()].filter((entry) => entry.seq > after).sort((a, b) => a.seq - b.seq), limit)
        return { ...changed, next: changed.entries.at(-1)?.seq ?? after }
      }
      const standing = inOrder()
      return { ...pageOf(before === undefined ? standing : standing.filter((entry) => entry.pos < before), limit, { fromEnd: true }), next: lastSeq }
    },
    onChange(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    /** Resolves once everything put so far is written, or its failure told. */
    written: () => chain(async () => {}),
  })
}
