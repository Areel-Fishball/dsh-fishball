/**
 * This machine's coding agents as Fishball runs them: the owner's own Codex, Claude Code and Antigravity, each switched on in Fishball's settings.
 * One place puts the parts together; targets/index.js shows them as one target beside the DSHs.
 */
import { join } from 'node:path'
import { emitIsolated, subscribe } from '../link/listeners.js'
import { antigravity } from './antigravity.js'
import { claude } from './claude.js'
import { codex } from './codex.js'
import { READ_LIMITS, RECORD } from './constants.js'
import { createHostedEngine } from './hosted.js'
import { createLocalLink } from './local-link.js'
import { createPrograms } from './program.js'
import { createRequests } from './requests.js'
import { createSessionStore } from './store.js'
import { createEngineTools } from './tools.js'

export { openEngineSessions } from './store.js'
/** An engine's own name by its id (`ENGINE`), or null. */
export const engineName = (id) => [codex, claude, antigravity].find((engine) => engine.id === id)?.name ?? null

/**
 * @param ctx - core's main row context (DSH's `subprocess` service, read on use)
 * @param deps.table - `openEngineSessions`' table
 * @param deps.settingsOf - `(engineId) => {enabled, program}`, live
 * @param deps.isHosted - `() => boolean`: whether an instance runs this Fishball, with a home of its own
 * @param deps.home - `() => string`: this DSH's home
 * @returns `{link, inUse(), onUse(fn), status(), look(), resume(), close()}`
 */
export function createEngines(ctx, { table, settingsOf, isHosted, readLimits = () => READ_LIMITS, home, logger, now = Date.now, drivers = [codex, claude, antigravity] }) {
  const programs = createPrograms(ctx, { isHosted })
  // The link hands over what the store tells; it exists by the time the store first tells anything (`start`).
  const store = createSessionStore(table, { emit: (events) => link.page(events), now, logger })
  const requests = createRequests({ store, now, logger })
  const engine = createHostedEngine({ engines: drivers, store, requests, programs, folder: join(home(), RECORD.category, ...RECORD.folder), settingsOf, readLimits, now, logger })
  const link = createLocalLink({ engine, store, call: createEngineTools({ engine, store, requests, programs, dshHome: home, logger }), changed: () => { setImmediate(() => emitIsolated(users)) }, logger })
  const users = new Set()
  let closing

  return Object.freeze({
    link,
    /** Whether Fishball has anything here: an engine is on, a session is still managed, or something waits to be told. */
    inUse: () => engine.enabled().length > 0 || store.all().some(({ managed, outbox }) => managed || outbox.length > 0),
    /** Calls `fn()` when `inUse` may have changed by what was done here; a switch is the settings' own event. Returns its disposer. */
    onUse: (fn) => subscribe(users, fn),
    status: engine.status,
    /** What the owner's page shows: every engine, whether it can be used and whether it is on. */
    look: engine.look,
    /** Closes what an earlier run left open. Once, before the link starts. */
    resume: engine.resume,
    close() {
      closing ??= engine.close().finally(() => store.stop())
      return closing
    },
  })
}
