/**
 * Relayed work sessions, core's half (fishball-shared `SEAM_WORK_SESSION`, DESIGN §45): while a page of the owner
 * shows a session this Fishball manages, that session's record is kept up as a session of this DSH.
 *
 * - It is read through the target's own link. No model is offered it: the connector gives the record as a
 *   resource only, and nothing here gives a relayed session to an agent. The connector decides access and has masked
 *   every text before it sent it.
 * - One relay per work session, for every page that shows it. A page shows one at a time, so the connector's few
 *   streams per Fishball go to what is on screen. The last page's leaving, or its lease's end, deletes the relay.
 * - What the owner writes goes to the work session as typed, then to the task board, which tells the task's
 *   session with the round (`port.ownerTold`).
 */
import { createHash } from 'node:crypto'
import { SEAM_PAGE_STREAM, SEAM_WORK_SESSION } from 'fishball-shared/ui-seam'
import { LINK, MCP } from '../../contracts/constants.js'
import { engineName } from '../engines/index.js'
import { maskSecrets } from '../engines/mask.js'
import { serialChain } from '../engines/support.js'
import { codeOf } from '../events/diagnostics.js'
import { HTTP, jsonResponse, RouteRegistrationHelper } from '../http/routes.js'
import { emitIsolated, subscribe } from '../link/listeners.js'
import { RELAY_RECORD, WORK_SESSION, WORK_SESSION_HTTP } from './constants.js'
import { createRelayLog } from './events.js'
import { createRelayStore } from './relay-store.js'

const { action: ACTION, refusal: REFUSAL, state: STATE } = SEAM_WORK_SESSION
const { query: QUERY, tools: TOOL, log: LOG } = WORK_SESSION
const refused = (code) => ({ ok: false, code })
const statusOf = ({ ok, code }) => (ok === true ? WORK_SESSION_HTTP.ok
  : code === MCP.refusal.invalidArguments ? WORK_SESSION_HTTP.badRequest
    : code === REFUSAL.unknownTarget ? WORK_SESSION_HTTP.notFound : WORK_SESSION_HTTP.conflict)
const nonblank = (value) => typeof value === 'string' && value.trim() !== ''

/** The record's resource uri; without `search` it is the one its updates name. */
const uriOf = (sessionId, search = '') => MCP.record.uri.replace('{sessionId}', encodeURIComponent(sessionId)).replace('{+view}', MCP.record.view + (search && `?${search}`))
/** The relay's id: the same for the same work session, so the page's own things of it (a draft) come back. */
const relayIdOf = ({ endpointEpoch, sessionId }) => {
  const { algorithm, encoding, chars } = WORK_SESSION.digest
  return SEAM_WORK_SESSION.idPrefix + createHash(algorithm).update(JSON.stringify([endpointEpoch, sessionId])).digest(encoding).slice(0, chars)
}
/** What of a sent text is looked for in the record, which masks and cuts what it shows. */
const markOf = (text) => maskSecrets(text).slice(0, WORK_SESSION.markChars).trim()
/** Whether the target has answered that it took the sent text `item`. */
const isTaken = ({ at }) => at !== undefined

/**
 * @param {object} ctx core's main row context (`connection.fetch`, `logger`, DSH's session services)
 * @param {object} ports
 * @param {{linkOf: Function, callTool: Function, service: {list: Function}}} ports.targets
 * @param {{register: Function}} ports.page the page stream's topics
 * @param {() => (object | undefined)} ports.port the task board's port, when it holds one
 * @param {() => (string | undefined)} ports.mainSessionId the parent of a work session no task holds
 * @returns {() => Promise<void>} withdraws the route and the topic and deletes every relay
 */
export function registerWorkSessions(ctx, { targets, page, port, mainSessionId, timers = globalThis, now = Date.now, store = createRelayStore(ctx) }) {
  const logger = ctx.logger?.(WORK_SESSION.logger)
  const warn = (line) => (error) => logger?.warn(line, codeOf(error))
  const listeners = new Set()
  const changed = () => emitIsolated(listeners)
  /** relay id → the relay, from its opening to its end */
  const relays = new Map()
  /** relay id → its creations and deletions, one after another */
  const chains = new Map()
  /** reader → `{relay, timer}` */
  const readers = new Map()
  /**
   * relay id → `{taskId, seen, items}`: what the owner sent that session and its record does not hold yet. `seen` is how far the record
   * was read, an item is `{submissionId, text, at, lost}`, with `at` once the target has taken it. An outbox with items outlives its
   * relay, so he finds them when he comes back.
   */
  const outboxes = new Map()
  const inOrder = (id, step) => {
    if (!chains.has(id)) chains.set(id, serialChain())
    return chains.get(id)(step)
  }
  // Before the first one is opened, so none it finds is in use.
  const swept = store.sweep().catch(warn(LOG.deleteFailed))

  const taskOf = (source) => port()?.workOwner?.(source)?.taskId ?? null
  const isClosed = (taskId) => taskId !== null && port()?.taskStanding?.(taskId)?.open === false
  /** `relay`, unless there is none or its task has closed, which ends it. */
  function live(relay) {
    if (relay === undefined || !isClosed(relay.taskId)) return relay
    end(relay)
    return undefined
  }

  // ---------------------------------------------------------------- reading

  /** One page of the record, or its refusal. Never rejects. */
  async function read(relay, part = {}) {
    const { source, link } = relay
    try {
      const answer = await link.readResource(uriOf(source.sessionId, new URLSearchParams(part).toString()))
      return answer?.ok === true ? answer : refused(answer?.code ?? REFUSAL.failed)
    } catch (error) {
      const code = codeOf(error)
      if (WORK_SESSION.unknownResource.includes(code)) return refused(REFUSAL.unsupported)
      warn(LOG.readFailed)(error)
      return refused(link.status().state === LINK.state.connected ? REFUSAL.failed : LINK.disconnected)
    }
  }
  /** `entries` in the record's order, what was said in them uncut: a page cuts a long text, a call's output stays cut. */
  async function whole(relay, entries) {
    const said = [RELAY_RECORD.type.message, RELAY_RECORD.type.reasoning]
    const full = await Promise.all(entries.map(async (entry) => {
      if (entry.truncated !== true || !said.includes(entry.type)) return entry
      const answer = await read(relay, { [QUERY.entry]: entry.id })
      return answer.entries?.[0] ?? entry
    }))
    return full.sort((a, b) => a.pos - b.pos)
  }
  /** Everything there is now: the newest page, then those before it. */
  async function readAll(relay) {
    const newest = await read(relay)
    if (!newest.ok) return newest
    const byId = new Map(newest.entries.map((entry) => [entry.id, entry]))
    for (let older = newest; older.more; ) {
      older = await read(relay, { [QUERY.before]: String(older.entries[0].pos) })
      if (!older.ok) return older
      for (const entry of older.entries) if (!byId.has(entry.id)) byId.set(entry.id, entry)
    }
    return { ...newest, entries: await whole(relay, [...byId.values()]) }
  }
  /** What changed after `next`, all pages of it. */
  async function readChanges(relay) {
    const byId = new Map()
    let answer
    let next = relay.next
    do {
      answer = await read(relay, { [QUERY.after]: String(next) })
      if (!answer.ok) return answer
      for (const entry of answer.entries) byId.set(entry.id, entry)
      next = answer.next
    } while (answer.more)
    return { ...answer, entries: await whole(relay, [...byId.values()]) }
  }

  /** What `answer` says of the session itself; its texts are the log's. */
  function adopt(relay, { state, next, entries }) {
    relay.next = next
    relay.state = state
    relay.code = null
    const { outbox } = relay
    for (const { type, role, pos, text } of entries) {
      if (pos <= outbox.seen || type !== RELAY_RECORD.type.message || role !== RELAY_RECORD.role.principal) continue
      const same = outbox.items.filter((item) => markOf(item.text) === markOf(text))
      // A lost text that he sent again stands twice: what arrived is the new one.
      const arrived = same.find((item) => !item.lost) ?? same[0]
      outbox.items = outbox.items.filter((item) => item !== arrived)
    }
    outbox.seen = Math.max(outbox.seen, entries.at(-1)?.pos ?? outbox.seen)
    markLost(relay)
  }
  /** A text the session has not taken though it runs nothing any more will not come. One just sent has a moment to start its turn. */
  function markLost(relay) {
    timers.clearTimeout(relay.settling)
    if (relay.state !== STATE.idle) return
    const queued = relay.outbox.items.filter((item) => isTaken(item) && !item.lost)
    for (const item of queued) if (item.at + WORK_SESSION.settleMs <= now()) item.lost = true
    const wait = Math.min(...queued.filter((item) => !item.lost).map((item) => item.at + WORK_SESSION.settleMs - now()))
    if (!Number.isFinite(wait)) return
    relay.settling = timers.setTimeout(() => refresh(relay), wait)
    relay.settling?.unref?.()
  }

  /** Brings the relay up to its session. One read at a time: a change told meanwhile asks for one more after it. */
  function refresh(relay) {
    relay.again = true
    if (relay.reading) return
    relay.reading = true
    void follow(relay).catch((error) => {
      warn(LOG.relayFailed)(error)
      relay.code = REFUSAL.failed
      changed()
    }).finally(() => {
      relay.reading = false
      // Told in the moment the last read ended.
      if (relay.again && relays.get(relay.id) === relay) refresh(relay)
    })
  }
  async function follow(relay) {
    while (relay.again) {
      relay.again = false
      const answer = await readChanges(relay)
      if (relays.get(relay.id) !== relay) return
      if (answer.ok) {
        relay.log.write(answer.entries, { idle: answer.state === STATE.idle })
        if (answer.title !== relay.title && nonblank(answer.title)) {
          relay.title = answer.title
          relay.stored.rename(answer.title)
        }
        adopt(relay, answer)
      } else relay.code = answer.code
      changed()
    }
  }

  // ---------------------------------------------------------------- a relay's life

  /** The name of this computer's agent that runs the session; null for a DSH's. */
  async function agentOf({ source, link }) {
    if (targets.service.list().targets.find(({ targetId }) => targetId === source.targetId)?.kind !== WORK_SESSION.localKind) return null
    const listed = await link.callTool(MCP.tools.sessionsList, {}).catch(() => undefined)
    return engineName(listed?.sessions?.find?.(({ sessionId }) => sessionId === source.sessionId)?.engine)
  }

  async function start(id, source, link, title) {
    const taskId = taskOf(source)
    for (const [of, outbox] of outboxes) if (isClosed(outbox.taskId)) outboxes.delete(of)
    if (isClosed(taskId)) return refused(REFUSAL.closed)
    const outbox = outboxes.get(id) ?? { taskId, seen: -Infinity, items: [] }
    const relay = { id, source, link, taskId, title, outbox, sent: new Map(), readers: new Set(), again: false, reading: true }
    // Followed before the read, so nothing that changes during it is missed.
    const moved = () => { if (relays.get(id) === relay) refresh(relay); else relay.again = true }
    relay.watch = link.watchResource(uriOf(source.sessionId), moved)
    relay.offStatus = link.onStatus(moved)
    const drop = () => { relay.offStatus(); relay.watch.dispose() }
    try {
      const [first, agent] = await Promise.all([readAll(relay), agentOf(relay)])
      if (!first.ok) { drop(); return first }
      if (nonblank(first.title)) relay.title = first.title
      relay.agent = agent
      relay.stored = await store.create({
        id, title: relay.title, parentSession: (taskId === null ? undefined : port()?.taskSessionIdFor?.(taskId)) ?? mainSessionId(),
        write(append) {
          relay.log = createRelayLog(append)
          relay.log.write(first.entries, { idle: first.state === STATE.idle })
        },
      })
      adopt(relay, first)
    } catch (error) {
      drop()
      warn(LOG.relayFailed)(error)
      return refused(REFUSAL.failed)
    }
    relays.set(id, relay)
    outboxes.set(id, outbox)
    relay.reading = false
    if (relay.again) refresh(relay)
    changed()
    return { ok: true, relay }
  }
  function end(relay) {
    if (relays.get(relay.id) !== relay) return
    relays.delete(relay.id)
    timers.clearTimeout(relay.settling)
    relay.offStatus()
    relay.watch.dispose()
    if (relay.outbox.items.length === 0) outboxes.delete(relay.id)
    for (const reader of relay.readers) forgetReader(reader)
    changed()
    void inOrder(relay.id, () => relay.stored.close()).catch(warn(LOG.deleteFailed))
  }

  // ---------------------------------------------------------------- the pages that show one

  function forgetReader(reader) {
    timers.clearTimeout(readers.get(reader)?.timer)
    readers.delete(reader)
  }
  function leave(reader) {
    const relay = readers.get(reader)?.relay
    forgetReader(reader)
    if (relay === undefined) return
    relay.readers.delete(reader)
    if (relay.readers.size === 0) end(relay)
  }
  function hold(reader, relay) {
    if (readers.get(reader)?.relay !== relay) leave(reader)
    timers.clearTimeout(readers.get(reader)?.timer)
    const timer = timers.setTimeout(() => leave(reader), SEAM_WORK_SESSION.leaseMs)
    timer?.unref?.()
    readers.set(reader, { relay, timer })
    relay.readers.add(reader)
  }

  // ---------------------------------------------------------------- what a page asks

  const actions = {
    async [ACTION.open]({ reader, title, ...source }) {
      if (![reader, source.targetId, source.endpointEpoch, source.sessionId].every(nonblank)) return refused(MCP.refusal.invalidArguments)
      const link = targets.linkOf(source)
      if (link === undefined) return refused(REFUSAL.unknownTarget)
      await swept
      const id = relayIdOf(source)
      const opened = await inOrder(id, async () => {
        const known = relays.get(id)
        if (known !== undefined && live(known) === undefined) return refused(REFUSAL.closed)
        const answer = known === undefined ? await start(id, source, link, nonblank(title) ? title : '') : { ok: true, relay: known }
        // In the step that made it, so no end of another reader falls between.
        if (answer.ok) hold(reader, answer.relay)
        return answer
      })
      return opened.ok ? { ok: true, relayId: id, taskId: opened.relay.taskId } : opened
    },
    async [ACTION.keep]({ reader }) {
      const relay = live(readers.get(reader)?.relay)
      if (relay === undefined) return refused(REFUSAL.closed)
      relay.watch.renew()
      hold(reader, relay)
      return { ok: true }
    },
    async [ACTION.leave]({ reader }) {
      leave(reader)
      return { ok: true }
    },
    async [ACTION.send]({ relayId, text, submissionId }) {
      const relay = live(relays.get(relayId))
      if (relay === undefined) return refused(REFUSAL.closed)
      if (!nonblank(text) || !nonblank(submissionId)) return refused(MCP.refusal.invalidArguments)
      // A page whose answer was lost asks again with the same id.
      if (!relay.sent.has(submissionId)) relay.sent.set(submissionId, send(relay, submissionId, text))
      const answer = await relay.sent.get(submissionId)
      if (!answer.ok && answer.code !== REFUSAL.unsure) relay.sent.delete(submissionId)
      return answer
    },
    async [ACTION.stop]({ relayId }) {
      const relay = live(relays.get(relayId))
      if (relay === undefined) return refused(REFUSAL.closed)
      const answer = await call(relay, TOOL.stop, { reason: WORK_SESSION.stopReason })
      if (!answer.ok) return answer
      await tellBoard(relay)
      refresh(relay)
      return { ok: true }
    },
    async [ACTION.forget]({ relayId, submissionId }) {
      const relay = live(relays.get(relayId))
      if (relay === undefined) return refused(REFUSAL.closed)
      relay.outbox.items = relay.outbox.items.filter((item) => item.submissionId !== submissionId)
      changed()
      return { ok: true }
    },
  }

  async function call({ source }, name, args) {
    try {
      const answer = await targets.callTool(source, name, { sessionId: source.sessionId, ...args })
      return answer?.ok === false || answer === undefined ? refused(answer?.code ?? REFUSAL.failed) : { ok: true }
    } catch { return refused(REFUSAL.unsure) }
  }
  /** The board's part comes after the session's: it must not tell of words that were refused. */
  async function tellBoard({ source }, text) {
    if (taskOf(source) === null) return
    const answer = await (async () => port()?.ownerTold?.({ ...source, text }))().catch((error) => refused(codeOf(error)))
    if (answer?.ok !== true) logger?.warn(LOG.recordFailed, answer?.code ?? REFUSAL.failed)
  }
  async function send(relay, submissionId, text) {
    const { outbox } = relay
    const item = { submissionId, text, lost: false }
    // Before it goes out: the session may read it, and its record show it, before the answer is here.
    outbox.items.push(item)
    const answer = await call(relay, TOOL.message, { message: text, attachments: [] })
    if (!answer.ok) {
      // Gone already though it was not taken: what the record showed was an equal text sent before.
      const gone = outbox.items.includes(item) ? item : outbox.items.find((other) => markOf(other.text) === markOf(text))
      outbox.items = outbox.items.filter((other) => other !== gone)
      changed()
      return answer
    }
    item.at = now()
    changed()
    await tellBoard(relay, text)
    // He may have left the page meanwhile, and come back.
    const shown = relays.get(relay.id)
    if (shown !== undefined) refresh(shown)
    return { ok: true }
  }

  // ---------------------------------------------------------------- wiring

  const nameOf = (targetId) => targets.service.list().targets.find((target) => target.targetId === targetId)?.name ?? ''
  const offTopic = page.register(SEAM_PAGE_STREAM.topic.workSession, {
    frame: () => Object.fromEntries([...relays].map(([id, { source, taskId, agent, state, code, outbox }]) => [id, {
      ...source, taskId, target: nameOf(source.targetId), agent, state, code, pending: outbox.items.filter(isTaken).map(({ submissionId, text, lost }) => ({ submissionId, text, lost })),
    }])),
    onChange: (fn) => subscribe(listeners, fn),
  })
  const withdraw = new RouteRegistrationHelper(ctx.connection.fetch).install([{
    path: SEAM_WORK_SESSION.route, methods: [HTTP.post],
    fetch: async (request) => {
      const { action, ...rest } = await request.json().catch(() => null) ?? {}
      const answer = Object.hasOwn(actions, action) ? await actions[action](rest) : refused(MCP.refusal.invalidArguments)
      return jsonResponse(statusOf(answer), answer)
    },
  }])
  return async () => {
    offTopic()
    for (const relay of [...relays.values()]) end(relay)
    await withdraw()
    await Promise.all([...chains.values()].map((chain) => chain(async () => {})))
  }
}
