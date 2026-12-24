/**
 * The session record of this DSH's managed sessions (mcp-schema `RESOURCE.record`, README "Session
 * record"): read from DSH's own log each time and stored nowhere.
 *
 * `read(caller, sessionId, view)` answers one page as `RecordPage`, or a refusal with the read
 * tools' codes; access is `session_read`'s (mcp/tools/sessions.js), checked again after the log was
 * read. `hint` pushes: a conversation event, an agent's status or a change of management tells the
 * session's manager that the record changed, never what changed.
 */
import { RECORD, REFUSAL, RESOURCE } from '../../mcp-schema/index.js'
import { SESSION_ACCESS } from '../mcp/tools/constants.js'
import { createSessionAccess } from '../mcp/tools/sessions.js'
import { diagnosticOf } from '../errors.js'
import { eventsOf, senderOf } from '../session-info.js'
import { byteLength } from '../text.js'
import { LOG_EVENT, RECORD_LOG } from './constants.js'
import { entriesOf, shownEntry } from './entries.js'
import { maskSecrets } from './mask.js'

const { query: QUERY, limits: LIMITS, state: STATE } = RECORD
const HINTED = new Set(Object.values(LOG_EVENT))

const refused = (code) => ({ ok: false, code })
/** A query's whole number, undefined when absent, null when malformed. */
const wholeOf = (value) => (value === null ? undefined : /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null)

/** The entries of `ordered` that fit one page, in the order given; at least one. */
function pageOf(ordered) {
  const page = []
  let bytes = 0
  for (const entry of ordered) {
    if (page.length === LIMITS.pageEntries) break
    const shown = shownEntry(entry, LIMITS.textBytes)
    bytes += byteLength(JSON.stringify(shown))
    if (page.length > 0 && bytes > LIMITS.pageBytes) break
    page.push(shown)
  }
  return page
}

const byPos = (a, b) => a.pos - b.pos

/** What changed since `after`, oldest change first. A page never ends inside one `seq`, or its `next` would skip the rest. */
function changesAfter(entries, after, lastSeq) {
  const changed = entries.filter((entry) => entry.seq > after).sort((a, b) => a.seq - b.seq || byPos(a, b))
  let page = pageOf(changed)
  if (page.length === changed.length) return { entries: page.sort(byPos), next: Math.max(after, lastSeq), more: false }
  const cut = changed[page.length].seq
  const whole = page.filter((entry) => entry.seq < cut)
  // One event alone larger than a page goes out whole: its entries are cut texts, so it is bounded.
  if (whole.length === 0) page = changed.filter((entry) => entry.seq === cut).map((entry) => shownEntry(entry, LIMITS.textBytes))
  else page = whole
  const next = page.at(-1).seq
  return { entries: page.sort(byPos), next, more: changed.at(-1).seq > next }
}

/** The newest page, or the one that ends before `before`. */
function pageBefore(entries, before) {
  const older = before === undefined ? entries : entries.filter((entry) => entry.pos < before)
  const page = pageOf(older.toReversed()).reverse()
  return { entries: page, more: page.length < older.length }
}

/**
 * @param {object} ctx the connector row's context
 * @param {object} ports
 * @param {{managerOf: Function, onChange: Function}} ports.managed K1c ManagedState
 * @param {{rootOf: Function, storedRootOf: Function, describe: Function}} ports.sessions the domain's sessions
 * @param {{resourceUpdated(principalKey: string, uri: string): void}} ports.hints the MCP endpoint's hint sink
 * @param {string} ports.senderId the sender of the managing agent's messages
 * @param {{session: string, status: string}} ports.events DSH's event names
 * @param {{setTimeout: Function, clearTimeout: Function}} [ports.timers]
 * @param {{warn: Function}} ports.logger
 */
export function createSessionRecords(ctx, { managed, sessions, hints, senderId, events, timers = globalThis, logger }) {
  const access = createSessionAccess({ managed, sessions })

  async function read(principalKey, sessionId, params) {
    const after = wholeOf(params.get(QUERY.after))
    const before = wholeOf(params.get(QUERY.before))
    const one = params.get(QUERY.entry)
    if (after === null || before === null) return refused(REFUSAL.invalidArguments)
    const checked = await access.check(sessionId, principalKey, SESSION_ACCESS.read)
    if (checked.code !== undefined) return refused(checked.code)
    const [summary, log] = await Promise.all([sessions.describe(sessionId), eventsOf(ctx, sessionId)])
    if (summary === undefined) return refused(REFUSAL.unknownSession)
    const entries = entriesOf(log.events, (source) => senderOf(source, senderId), log.header?.cwd)
    let page
    if (one !== null) page = { entries: entries.filter((entry) => entry.id === one).map((entry) => shownEntry(entry, LIMITS.entryBytes)), more: false }
    else {
      const lastSeq = log.events.at(-1)?.seq ?? 0
      page = after !== undefined ? changesAfter(entries, after, lastSeq) : { ...pageBefore(entries, before), ...(before === undefined ? { next: lastSeq } : {}) }
    }
    const code = access.recheck(sessionId, principalKey, SESSION_ACCESS.read, checked.root)
    if (code !== undefined) return refused(code)
    const state = summary.pendingInteraction ? STATE.waiting : summary.running || summary.runningSubagents > 0 ? STATE.running : STATE.idle
    return { ok: true, title: typeof summary.title === 'string' ? maskSecrets(summary.title) : summary.title, state, ...page }
  }

  /** The managers last seen, so one that just lost a session is told too: its next read is refused. */
  let managers = new Map()
  const waiting = new Map()
  const tell = (principalKey, sessionId) => {
    if (principalKey === undefined) return
    try { hints.resourceUpdated(principalKey, RESOURCE.record.subscription(sessionId)) } catch (error) { logger.warn(RECORD_LOG.hintFailed, diagnosticOf(error)) }
  }
  /** At most one hint per session per interval, at its end, so the last event is always covered. */
  function hint(sessionId) {
    if (waiting.has(sessionId)) return
    const manager = () => managed.managerOf(sessionId) ?? managed.managerOf(sessions.rootOf(sessionId))
    if (manager() === undefined) return
    // Asked again when it fires: the session may have been handed over meanwhile.
    const timer = timers.setTimeout(() => { waiting.delete(sessionId); tell(manager(), sessionId) }, RECORD.hintIntervalMs)
    timer?.unref?.()
    waiting.set(sessionId, timer)
  }
  function managementChanged() {
    const now = new Map(managed.managed().map(({ sessionId, principalKey }) => [sessionId, principalKey]))
    for (const [sessionId, principalKey] of managers) if (now.get(sessionId) !== principalKey) tell(principalKey, sessionId)
    managers = now
  }
  managementChanged()
  const disposers = [
    ctx.on(events.session, (session, event) => { if (HINTED.has(event.type)) hint(session.id) }),
    ctx.on(events.status, ({ agent }) => { if (agent !== undefined) hint(agent.id) }),
    managed.onChange(managementChanged),
  ]
  return Object.freeze({
    /** `resources/read` of the template: `view` is the URI's part after the session id. */
    async resource(principalKey, uri, { sessionId, view }) {
      const { path, params } = viewOf(view)
      const page = path === RESOURCE.record.view ? await read(principalKey, decodeURIComponent(sessionId), params) : refused(REFUSAL.invalidArguments)
      return { contents: [{ uri: uri.href, mimeType: RESOURCE.record.mimeType, text: JSON.stringify(page) }] }
    },
    close() {
      for (const dispose of disposers.splice(0)) dispose?.()
      for (const timer of waiting.values()) timers.clearTimeout(timer)
      waiting.clear()
    },
  })
}

/** `record?after=3` as its path and parameters. */
function viewOf(view) {
  const [path, search = ''] = String(view).split('?', 2)
  return { path, params: new URLSearchParams(search) }
}
