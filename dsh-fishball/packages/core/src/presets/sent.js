/**
 * What a work session got of the presets (DESIGN §51.4): its task, the kind of work it was started with and the text it got last, one file for
 * each session, so that it can be given its presets once more after its DSH compacted it. Compactions are read from the connector's record of the session.
 */
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { MCP } from '../../contracts/constants.js'

const SENT = Object.freeze({
  directory: Object.freeze(['fishball', 'presets-sent']), suffix: '.json', fileMode: 0o600, directoryMode: 0o700,
  /** A work session that got no message for so long is over; its file is taken away at the next start of Fishball. */
  keptMs: 90 * 24 * 60 * 60 * 1000,
  /** One check reads at most so many pages of the record. */
  pages: 200,
  compacted: 'compacted',
})
const LOG = Object.freeze({ kept: 'what a work session got of its presets could not be kept: %s', read: 'whether a work session was compacted could not be read: %s' })
const codeOf = (error) => String(error?.code ?? error?.name ?? typeof error)

/**
 * @param linkOf - a target's link (`readResource`), by `{targetId, endpointEpoch}`; undefined for one that is gone
 */
export function createSentPresets({ home, linkOf, logger, now = Date.now }) {
  const directory = path.join(home, ...SENT.directory)
  const fileOf = ({ endpointEpoch, sessionId }) => path.join(directory, createHash('sha256').update(JSON.stringify([endpointEpoch, sessionId])).digest('hex') + SENT.suffix)
  async function write(worker, kept) {
    const file = fileOf(worker)
    await mkdir(directory, { recursive: true, mode: SENT.directoryMode })
    const temp = `${file}.${randomUUID()}`
    await writeFile(temp, JSON.stringify(kept), { mode: SENT.fileMode })
    await rename(temp, file)
  }
  const read = async (worker) => { try { return JSON.parse(await readFile(fileOf(worker), 'utf8')) } catch { return undefined } }

  /** Whether the record of `worker` has a compaction after `after`, and up to where it was read. */
  async function compactedSince(worker, after) {
    const link = linkOf(worker)
    let compacted = false
    for (let page = 0; page < SENT.pages; page += 1) {
      const uri = MCP.record.uri.replace('{sessionId}', encodeURIComponent(worker.sessionId)).replace('{+view}', `${MCP.record.view}?after=${after}`)
      const found = await link.readResource(uri)
      if (found?.ok !== true) throw Object.assign(new Error('record'), { code: found?.code })
      compacted ||= found.entries.some(({ code }) => code === SENT.compacted)
      if (!Number.isSafeInteger(found.next) || found.next <= after) break
      after = found.next
      if (found.more !== true) break
    }
    return { compacted, after }
  }

  return Object.freeze({
    /** `kept` (`{taskId, kind, text}`) went with the start of `worker` (`{targetId, endpointEpoch, sessionId}`). Never rejects: the session runs already. */
    async started(worker, kept) {
      await write(worker, { ...kept, after: 0 }).catch((error) => logger.warn(LOG.kept, codeOf(error)))
    },
    /**
     * Whether the next message to `worker` has to carry its presets once more: `{kept, sent}`, `kept` being what `started` was given, or undefined
     * when nothing was compacted or it cannot be told. `sent(text)` after the message was taken; without it the next message carries them again.
     */
    async due(worker) {
      const nothing = { kept: undefined, sent: async () => {} }
      const kept = await read(worker)
      if (typeof kept?.text !== 'string') return nothing
      try {
        const { compacted, after } = await compactedSince(worker, kept.after ?? 0)
        if (!compacted && after === kept.after) return nothing
        const sent = (text) => write(worker, { ...kept, text, after }).catch((error) => logger.warn(LOG.kept, codeOf(error)))
        if (compacted) return { kept, sent }
        await sent(kept.text)
      } catch (error) { logger.warn(LOG.read, codeOf(error)) }
      return nothing
    },
    /** Takes away what is too old. */
    async prune() {
      for (const name of await readdir(directory).catch(() => [])) {
        const file = path.join(directory, name)
        if (now() - (await stat(file).catch(() => undefined))?.mtimeMs > SENT.keptMs) await rm(file, { force: true }).catch(() => {})
      }
    },
  })
}
