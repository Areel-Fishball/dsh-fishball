/**
 * The work session reader's core half (fishball-shared `SEAM_WORK_SESSION`): relays one managed
 * session's record from its DSH's connector to the owner's page.
 *
 * - The route reads through the target's own link and passes the connector's page on as it is, with
 *   the target's name, no-store. Nothing of it is kept, logged or given to a session: no tool reads it (the connector
 *   offers it as a resource only), so what the owner opens never enters a model's context. The
 *   connector decides access and has masked every text before it sent it.
 * - A read of the newest page or of changes follows the session for its reader (one open page): the link
 *   listens for the connector's `resources/updated`, and each one moves the session's count in the page
 *   stream's topic. A reader follows one session, so the connector's few streams per Fishball go to what is
 *   on screen: reading another session or leaving ends it at once, and `leaseMs` without a read ends it for
 *   a page that could not say so. Readers of the same session share its stream. The link's own state moves the count too, so a page learns at once that
 *   its target went away or came back.
 */
import { SEAM_PAGE_STREAM, SEAM_WORK_SESSION } from 'fishball-shared/ui-seam'
import { LINK, MCP } from '../../contracts/constants.js'
import { codeOf } from '../events/diagnostics.js'
import { HTTP, jsonResponse, RouteRegistrationHelper } from '../http/routes.js'
import { emitIsolated, subscribe } from '../link/listeners.js'
import { WORK_SESSION, WORK_SESSION_HTTP } from './constants.js'

const { query: QUERY, refusal: REFUSAL } = SEAM_WORK_SESSION
const refused = (code) => ({ ok: false, code })
const statusOf = ({ ok, code }) => (ok === true ? WORK_SESSION_HTTP.ok
  : code === MCP.refusal.invalidArguments ? WORK_SESSION_HTTP.badRequest
    : code === REFUSAL.unknownTarget ? WORK_SESSION_HTTP.notFound : WORK_SESSION_HTTP.conflict)

/** A session's name in the page stream's topic, as `SEAM_WORK_SESSION` words it. */
const keyOf = (endpointEpoch, sessionId) => `${endpointEpoch}/${sessionId}`

/** The record's resource uri; without `search` it is the one its updates name. */
const uriOf = (sessionId, search = '') => MCP.record.uri.replace('{sessionId}', encodeURIComponent(sessionId)).replace('{+view}', MCP.record.view + (search && `?${search}`))

/**
 * @param {object} ctx core's main row context (`connection.fetch`, `logger`)
 * @param {{targets: {linkOf: Function, service: {list: Function}}, page: {register: Function}, timers?: {setTimeout: Function, clearTimeout: Function}}} ports
 * @returns {() => Promise<void>} withdraws the route and the topic and ends every follow
 */
export function registerWorkSessions(ctx, { targets, page, timers = globalThis }) {
  const logger = ctx.logger?.(WORK_SESSION.logger)
  const listeners = new Set()
  /** `keyOf` → `{count, readers, watch, offStatus}`, while it has a reader */
  const followed = new Map()
  /** reader → `{key, timer}`: the one session it follows */
  const readers = new Map()
  // One count for all: a session followed again must not come back to a number its page already saw.
  let moves = 0

  function leave(reader) {
    const seat = readers.get(reader)
    if (seat === undefined) return
    readers.delete(reader)
    timers.clearTimeout(seat.timer)
    const session = followed.get(seat.key)
    session.readers.delete(reader)
    if (session.readers.size > 0) return
    followed.delete(seat.key)
    session.offStatus()
    session.watch.dispose()
  }

  function follow(reader, key, link, sessionId) {
    if (readers.get(reader)?.key !== key) leave(reader)
    let session = followed.get(key)
    if (session === undefined) {
      const moved = () => { session.count = moves += 1; emitIsolated(listeners) }
      session = { count: moves += 1, readers: new Set() }
      followed.set(key, session)
      session.offStatus = link.onStatus(moved)
      session.watch = link.watchResource(uriOf(sessionId), moved)
    } else session.watch.renew()
    session.readers.add(reader)
    timers.clearTimeout(readers.get(reader)?.timer)
    const timer = timers.setTimeout(() => leave(reader), SEAM_WORK_SESSION.leaseMs)
    timer?.unref?.()
    readers.set(reader, { key, timer })
  }

  async function read(params) {
    const [targetId, endpointEpoch, sessionId] = [QUERY.targetId, QUERY.endpointEpoch, QUERY.sessionId].map((name) => params.get(name) ?? '')
    if (targetId === '' || endpointEpoch === '' || sessionId === '') return refused(MCP.refusal.invalidArguments)
    const reader = params.get(QUERY.reader) ?? ''
    const follows = !params.has(QUERY.before) && !params.has(QUERY.entry)
    if (follows && reader === '') return refused(MCP.refusal.invalidArguments)
    const link = targets.linkOf({ targetId, endpointEpoch })
    if (link === undefined) return refused(REFUSAL.unknownTarget)
    const parts = new URLSearchParams(WORK_SESSION.parts.filter((name) => params.has(name)).map((name) => [name, params.get(name)]))
    // Followed before the read, so nothing that changes during it is missed.
    if (follows) follow(reader, keyOf(endpointEpoch, sessionId), link, sessionId)
    try {
      const page = await link.readResource(uriOf(sessionId, parts.toString()))
      return page?.ok === true ? { ...page, target: targets.service.list().targets.find((target) => target.targetId === targetId)?.name ?? '' } : page
    } catch (error) {
      const code = codeOf(error)
      if (WORK_SESSION.unknownResource.includes(code)) return refused(REFUSAL.unsupported)
      logger?.warn(WORK_SESSION.readFailed, code)
      return refused(link.status().state === LINK.state.connected ? REFUSAL.failed : LINK.disconnected)
    }
  }

  const offTopic = page.register(SEAM_PAGE_STREAM.topic.workSession, {
    frame: () => Object.fromEntries([...followed].map(([key, { count }]) => [key, count])),
    onChange: (fn) => subscribe(listeners, fn),
  })
  const withdraw = new RouteRegistrationHelper(ctx.connection.fetch).install([{
    path: SEAM_WORK_SESSION.route, methods: [HTTP.get, HTTP.post],
    fetch: async (request) => {
      const { searchParams } = new URL(request.url)
      if (request.method === HTTP.post) {
        leave(searchParams.get(QUERY.reader))
        return jsonResponse(WORK_SESSION_HTTP.ok, { ok: true })
      }
      const answer = await read(searchParams)
      return jsonResponse(statusOf(answer), answer)
    },
  }])
  return async () => {
    offTopic()
    for (const reader of [...readers.keys()]) leave(reader)
    await withdraw()
  }
}
