/**
 * Where the presets lie (DESIGN §51.1): `<DSH home>/fishball/presets/<projectId>/<reader>/<name>/PRESET.md`.
 *
 * Every operation takes a Project id, a reader and a name, never a path: each passes its own grammar before a path is built, so
 * absolute paths, traversal and separators never reach the filesystem. Reading goes through the confined reader
 * (skills/confined-reader.js), which refuses links and multiply linked files before a byte is read. Writing runs in this trusted host
 * process, outside the agent's sandbox, so ordinary write, edit and shell tools stay read-only; its one caller (library.js) queues the writes, and each publishes a
 * complete document by a rename in the same folder, never through a link.
 *
 * Residual limits (SK-SEAM §5.2): another process of the same user can swap an ancestor between the walk and the write, which is a
 * bypass of this service. Power-loss durability is not promised (the file is synced, the folder is not).
 */
import { constants } from 'node:fs'
import { mkdir, open, realpath, rename, rm, rmdir, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { isSkillName } from '@deepseek-ai/dsh-skill'
import { createConfinedSkillReader, ENTRY, ERRNO, UNSAFE_ROOT_CODE } from '../skills/confined-reader.js'
import { READER } from './constants.js'

const STORE = Object.freeze({
  root: Object.freeze(['fishball', 'presets']),
  file: 'PRESET.md',
  directoryMode: 0o700,
  fileMode: 0o600,
  /** The temporary sibling lies inside the preset's own folder, where nothing is looked for. */
  temp: () => `.PRESET.md.${randomUUID()}.tmp`,
  /** A board's Project id, as a folder name. */
  projectId: /^[A-Za-z0-9_-]{1,128}$/,
  homeRequired: 'presets: an absolute DSH home is required',
})
const READERS = Object.freeze(Object.values(READER))

/** Each means that nothing was written. */
export const STORE_ERROR = Object.freeze({
  invalidName: 'invalid-name', notFound: 'not-found', unreadable: 'unreadable', unsafeEntry: 'unsafe-entry', writeFailed: 'write-failed', cancelled: 'cancelled',
})

/** A preset's file as the owner finds it, from the DSH home. */
export const placeOf = ({ projectId, reader, name }) => [...STORE.root, projectId, reader, name, STORE.file].join('/')

export class PresetError extends Error {
  constructor(code, { field, cause } = {}) {
    super(field === undefined ? code : `${code}: ${field}`, { cause })
    this.name = 'PresetError'
    this.code = code
    this.field = field
  }
}

/** The name gate: runs before any path is built from the name. */
export function assertName(name) {
  if (typeof name !== 'string' || !isSkillName(name)) throw new PresetError(STORE_ERROR.invalidName, { field: 'name' })
  return name
}
const isProjectId = (id) => typeof id === 'string' && STORE.projectId.test(id)

/**
 * @param {{home: string}} options - the DSH home (profileContext.home).
 */
export function createPresetStore({ home }) {
  if (typeof home !== 'string' || !path.isAbsolute(home)) throw new TypeError(STORE.homeRequired)
  // Only the home is canonicalized: a link at the root itself fails the walk.
  const { root, fileSystem, walk } = createConfinedSkillReader(async () => path.join(await realpath(home), ...STORE.root))

  async function directoryOf({ projectId, reader, name }) {
    if (!isProjectId(projectId) || !READERS.includes(reader)) throw new PresetError(STORE_ERROR.invalidName, { field: 'project' })
    return path.join(await root(), projectId, reader, assertName(name))
  }

  /** The walked kind of `entry`, which must be absent or `expected`; a link or any other kind there is never touched. */
  async function stateOf(entry, expected) {
    const { kind } = await walk(entry)
    if (kind !== ENTRY.absent && kind !== expected) throw new PresetError(STORE_ERROR.unsafeEntry)
    return kind
  }

  /** Make `directory` and what is missing above it, one checked level at a time from the home down. */
  async function makeDirectory(directory) {
    const base = await root()
    await mkdir(base, { recursive: true, mode: STORE.directoryMode })
    let current = base
    for (const segment of path.relative(base, directory).split(path.sep)) {
      current = path.join(current, segment)
      if (await stateOf(current, ENTRY.directory) === ENTRY.directory) continue
      try { await mkdir(current, { mode: STORE.directoryMode }) } catch (error) { if (error?.code !== ERRNO.exists) throw error }
    }
  }

  async function publish(file, document, signal) {
    const temp = path.join(path.dirname(file), STORE.temp())
    try {
      const handle = await open(temp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, STORE.fileMode)
      try { await handle.writeFile(document); await handle.sync() } finally { await handle.close() }
      signal?.throwIfAborted()
      await rename(temp, file)
    } catch (error) {
      await unlink(temp).catch(() => {})
      throw error
    }
  }

  /** One attempt, whose every failure is a PresetError. `work` throws only before what it commits. */
  async function mutate(signal, work) {
    try {
      signal?.throwIfAborted()
      return await work()
    } catch (error) {
      if (error instanceof PresetError) throw error
      throw new PresetError(error?.code === UNSAFE_ROOT_CODE ? STORE_ERROR.unsafeEntry : signal?.aborted ? STORE_ERROR.cancelled : STORE_ERROR.writeFailed, { cause: error })
    }
  }

  /** The folders under `directory`, by name; none where it is absent or no real folder. */
  async function foldersIn(...segments) {
    const target = await fileSystem.resolve(path.join(await root(), ...segments))
    if ((await walk(target.displayPath)).kind !== ENTRY.directory) return []
    return (await fileSystem.listDir(target)).filter(({ type }) => type === ENTRY.directory).map(({ name }) => name).sort()
  }

  return Object.freeze({
    /**
     * Every document there is, as `{projectId, reader, name, document}`; one that cannot be read has `error` instead.
     * What is not a Project's folder, a reader or a preset's name is not looked into.
     */
    async all() {
      const found = []
      for (const projectId of (await foldersIn()).filter(isProjectId)) {
        for (const reader of READERS) {
          for (const name of (await foldersIn(projectId, reader)).filter(isSkillName)) {
            const at = { projectId, reader, name }
            const file = path.join(await root(), projectId, reader, name, STORE.file)
            if ((await walk(file)).kind === ENTRY.absent) continue
            try { found.push({ ...at, document: await fileSystem.readText(await fileSystem.resolve(file)) }) } catch (error) { found.push({ ...at, error }) }
          }
        }
      }
      return found
    },

    /** Publish `document` at `at`, over an earlier one of the same place. */
    write(at, document, signal) {
      return mutate(signal, async () => {
        const directory = await directoryOf(at)
        await makeDirectory(directory)
        const file = path.join(directory, STORE.file)
        await stateOf(file, ENTRY.file)
        await publish(file, document, signal)
      })
    },

    /** Unlinking the document is the commit; its folder goes too when that leaves it empty. */
    remove(at, signal) {
      return mutate(signal, async () => {
        const directory = await directoryOf(at)
        const file = path.join(directory, STORE.file)
        if (await stateOf(file, ENTRY.file) === ENTRY.absent) throw new PresetError(STORE_ERROR.notFound)
        await unlink(file)
        await rmdir(directory).catch(() => {})
      })
    },

    /** Everything of one Project, which is being deleted. An absent folder is done already. */
    removeProject(projectId) {
      return mutate(undefined, async () => {
        if (!isProjectId(projectId)) return
        const directory = path.join(await root(), projectId)
        if (await stateOf(directory, ENTRY.directory) === ENTRY.directory) await rm(directory, { recursive: true, force: true })
      })
    },
  })
}
