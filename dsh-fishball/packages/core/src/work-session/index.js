/**
 * The work session reader's core half (fishball-shared `SEAM_WORK_SESSION`): relays one managed
 * session's record from its DSH's connector to the owner's page.
 *
 * - The route reads through the target's own link and passes the connector's page on as it is, with
 *   the target's name, no-store. Nothing of it is kept, logged or given to a session: no tool reads it (the connector
 *   offers it as a resource only), so what the owner opens never enters a model's context. The
 *   connector decides access and has masked every text before it sent it.
 * - A read of the newest page or of changes follows the session for `leaseMs`: the link listens for
 *   the connector's `resources/updated`, and each one moves the session's count in the page stream's
 *   topic. A page still open renews by reading; a closed one lets the lease run out, so an unwatched
 *   Fishball holds no stream. The link's own state moves the count too, so a page learns at once that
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

/** The record's resource uri; without `search` it is the one its updates name. */
const uriOf = (sessionId, search = '') => MCP.record.uri.replace('{sessionId}', encodeURIComponent(sessionId)).replace('{+view}', MCP.record.view + (search && `?${search}`))

/**
 * @param {object} ctx core's main row context (`connection.fetch`, `logger`)
 * @param {{targets: {linkOf: Function, service: {list: Function}}, page: {register: Function}, timers?: {setTimeout: Function, clearTimeout: Function}}} ports
 * @returns {() => Promise<void>} withdraws the route and the topic and ends every lease
 */
export function registerWorkSessions(ctx, { targets, page, timers = globalThis }) {
  const logger = ctx.logger?.(WORK_SESSION.logger)
  const listeners = new Set()
  /** `SEAM_WORK_SESSION.keyOf` → `{count, link, watch, offStatus, timer}` */
  const leases = new Map()

  function end(key) {
    const lease = leases.get(key)
    leases.delete(key)
    timers.clearTimeout(lease.timer)
    lease.offStatus()
    lease.watch.dispose()
  }

  function follow(key, link, sessionId) {
    let lease = leases.get(key)
    if (lease === undefined) {
      const moved = () => { lease.count += 1; emitIsolated(listeners) }
      lease = { count: 0 }
      leases.set(key, lease)
      lease.offStatus = link.onStatus(moved)
      lease.watch = link.watchResource(uriOf(sessionId), moved)
    } else {
      timers.clearTimeout(lease.timer)
      lease.watch.renew()
    }
    lease.timer = timers.setTimeout(() => end(key), SEAM_WORK_SESSION.leaseMs)
    lease.timer?.unref?.()
  }

  async function read(params) {
    const [targetId, endpointEpoch, sessionId] = [QUERY.targetId, QUERY.endpointEpoch, QUERY.sessionId].map((name) => params.get(name) ?? '')
    if (targetId === '' || endpointEpoch === '' || sessionId === '') return refused(MCP.refusal.invalidArguments)
    const link = targets.linkOf({ targetId, endpointEpoch })
    if (link === undefined) return refused(REFUSAL.unknownTarget)
    const parts = new URLSearchParams(WORK_SESSION.parts.filter((name) => params.has(name)).map((name) => [name, params.get(name)]))
    // Followed before the read, so nothing that changes during it is missed.
    if (!parts.has(QUERY.before) && !parts.has(QUERY.entry)) follow(SEAM_WORK_SESSION.keyOf(endpointEpoch, sessionId), link, sessionId)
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
    frame: () => Object.fromEntries([...leases].map(([key, { count }]) => [key, count])),
    onChange: (fn) => subscribe(listeners, fn),
  })
  const withdraw = new RouteRegistrationHelper(ctx.connection.fetch).install([{
    path: SEAM_WORK_SESSION.route, methods: [HTTP.get],
    fetch: async (request) => {
      const answer = await read(new URL(request.url).searchParams)
      return jsonResponse(statusOf(answer), answer)
    },
  }])
  return async () => {
    offTopic()
    for (const key of [...leases.keys()]) end(key)
    await withdraw()
  }
}
