/**
 * The presets in memory (DESIGN §50): every one there is, read from the store at start, kept as it is written, and read again when a
 * session or the page lists them, so a file the owner edited by hand is seen then. A prompt's text is made synchronously, so it reads here
 * and never the disk. A change reads the files first, so that it never writes over what the owner changed by hand.
 */
import { composeDocument, parseDocument } from './document.js'
import { assertName, placeOf, PresetError, STORE_ERROR } from './store.js'

const TEXT = Object.freeze({ skipped: 'preset %s was not read: %s', invalid: 'no front matter of that name', unread: 'the presets could not be read: %s' })
const codeOf = (error) => String(error?.code ?? error?.name ?? typeof error)
const keyOf = ({ projectId, reader, name }) => `${projectId}/${reader}/${name}`

/** @param changed - called after what is stored may have changed: a write, a removal or a reading */
export function createLibrary({ store, logger, now = Date.now, changed = () => {} }) {
  /** `keyOf` → the preset. */
  let presets = new Map()
  let complete = false
  let unreadable = Object.freeze([])
  let serial = Promise.resolve()
  /** One reading or writing at a time, so what is in memory is always what the last of them left. */
  function queued(work) {
    const result = serial.then(work)
    serial = result.catch(() => {})
    return result
  }

  async function read() {
    try {
      const found = new Map()
      const left = []
      for (const { document, error, ...at } of await store.all()) {
        const parsed = error === undefined ? await parseDocument(at.name, document) : undefined
        if (parsed === undefined) {
          logger.warn(TEXT.skipped, placeOf(at), error === undefined ? TEXT.invalid : codeOf(error))
          left.push(Object.freeze({ ...at, file: placeOf(at) }))
        } else found.set(keyOf(at), Object.freeze({ ...at, ...parsed }))
      }
      presets = found
      unreadable = Object.freeze(left)
      complete = true
      changed()
    } catch (error) {
      complete = false
      logger.warn(TEXT.unread, codeOf(error))
    }
  }

  return Object.freeze({
    load: () => queued(read),
    /** Whether the last reading succeeded; what was known before it is kept. */
    complete: () => complete,
    /** The files of the last reading that hold no readable preset, `{projectId, reader, name, file}` each. */
    unreadable: () => unreadable,
    /** Every preset, one that was removed but is still in use among them (`removed`). */
    all: () => [...presets.values()],
    /** One Project's presets for `reader`, by title. */
    of: (projectId, reader) => [...presets.values()].filter((preset) => preset.projectId === projectId && preset.reader === reader && preset.removed !== true)
      .sort((a, b) => a.title.localeCompare(b.title) || a.name.localeCompare(b.name)),
    get: (at) => presets.get(keyOf(at)),
    /**
     * `change(old, edited)` gives the whole preset that is to stand at `at`, from the one that stands there, undefined for none; it may throw.
     * `edited`: its text is another than the one known until now, by the owner's hand.
     */
    save: (at, change, signal) => queued(async () => {
      assertName(at.name)
      const known = presets.get(keyOf(at))
      await read()
      if (!complete) throw new PresetError(STORE_ERROR.writeFailed)
      if (unreadable.some((found) => keyOf(found) === keyOf(at))) throw new PresetError(STORE_ERROR.unreadable)
      const old = presets.get(keyOf(at))
      const next = Object.freeze({ ...change(old, known !== undefined && known.body !== old?.body), ...at, updatedAt: new Date(now()).toISOString() })
      await store.write(at, composeDocument(next), signal)
      presets.set(keyOf(at), next)
      changed()
      return next
    }),
    /** `kept`: its file stays, marked as removed. */
    remove: (at, { kept = false, signal } = {}) => queued(async () => {
      const old = presets.get(keyOf(at))
      if (old === undefined) throw new PresetError(STORE_ERROR.notFound)
      if (kept) {
        const next = Object.freeze({ ...old, removed: true })
        await store.write(at, composeDocument(next), signal)
        presets.set(keyOf(at), next)
      } else {
        await store.remove(at, signal)
        presets.delete(keyOf(at))
      }
      changed()
    }),
    removeProject: (projectId) => queued(async () => {
      await store.removeProject(projectId)
      for (const [key, preset] of presets) if (preset.projectId === projectId) presets.delete(key)
      changed()
    }),
  })
}
