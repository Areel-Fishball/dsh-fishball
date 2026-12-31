/**
 * Relayed work sessions as sessions of this DSH (DESIGN §45.2). One is held by core for as long as it
 * exists, so DSH refuses every prompt to it (`session/writer-held`), and it is deleted when nobody
 * shows it, so none is ever there without its keeper but after a crash: `sweep` removes those.
 *
 * DSH's services are read on use: a host without them (a bare Cordis host) has no page that asks.
 */
import { homedir } from 'node:os'
import { SEAM_WORK_SESSION } from 'fishball-shared/ui-seam'
import { storedTitle } from '../events/starts.js'
import { WORK_SESSION } from './constants.js'

const { services: SERVICE, header: HEADER } = WORK_SESSION

/** @param {object} ctx core's main row context */
export function createRelayStore(ctx, { now = Date.now } = {}) {
  const service = (name) => ctx.get(name)

  /** The folder DSH shows for a session: its parent's, which is on this computer, never the other device's path. */
  async function folderOf(parentSession) {
    if (parentSession === undefined) return homedir()
    const live = service(SERVICE.sessions).get(parentSession)?.header
    return (live ?? (await service(SERVICE.persistence)?.stat(parentSession))?.header)?.cwd ?? homedir()
  }

  const cached = () => service(SERVICE.storage)?.get(WORK_SESSION.cache.domain)?.table(WORK_SESSION.cache.table)
  /** Deletes the session `id` and what DSH's cache holds of it; the cache writes in order, so nothing of it lands after this. */
  async function remove(id) {
    await service(SERVICE.workspaces).deleteSession(id)
    await cached()?.delete(id)
  }

  return Object.freeze({
    /**
     * Creates and enters the session `id` with what `write(append)` stores; `append` goes on working after that.
     * @returns {Promise<{rename(title: string): void, close(): Promise<void>}>}
     */
    async create({ id, parentSession, title, write }) {
      const seed = []
      let session
      write((type, data, { at, ...options }) => {
        if (session !== undefined) return session.append(type, data, options)
        const event = { type, data, ...options, seq: seed.length, time: Number.isSafeInteger(at) ? at : now() }
        seed.push(event)
        return event
      })
      const header = { ...HEADER, id, createdAt: seed[0]?.time ?? now(), cwd: await folderOf(parentSession), ...(parentSession === undefined ? {} : { parentSession }) }
      const data = await service(SERVICE.data).create(header, { seed })
      let leave
      const close = async () => {
        leave?.()
        await data.close()
        await remove(id)
      }
      try {
        const sessions = service(SERVICE.sessions)
        const prepared = sessions.prepare(data, WORK_SESSION.prepare)
        // Stored before it is entered: an entered session writes by itself.
        await data.flush()
        leave = sessions.enter(prepared)
        sessions.announce(prepared)
        session = prepared
      } catch (error) {
        await close().catch(() => {})
        throw error
      }
      // DSH takes no title without a visible character; the session keeps the one it has.
      const rename = (next) => { if (storedTitle(next) !== '') service(SERVICE.title)?.rename(session, next) }
      rename(title)
      return Object.freeze({ rename, close })
    },
    /** Deletes every relayed session a crash left, and what DSH's cache holds of one. */
    async sweep() {
      const ours = (id) => id.startsWith(SEAM_WORK_SESSION.idPrefix)
      const stored = await service(SERVICE.persistence)?.list() ?? []
      for (const { header } of stored) if (ours(header.id)) await service(SERVICE.workspaces).deleteSession(header.id)
      const cache = cached()
      await cache?.deleteMany([...cache.keys()].filter(ours))
    },
  })
}
