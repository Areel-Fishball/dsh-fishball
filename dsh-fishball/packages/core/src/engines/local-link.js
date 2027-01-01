/**
 * This machine's coding agents behind the members of a target's link (link/link.js `McpLink`), so a target of theirs needs no path
 * of its own in the façade, the event intake or the relay of a work session. Nothing leaves this process, so there is no address, no token
 * and no pairing: the link is connected from its start until its stop.
 *
 * Events go to core as an inbox page would; core's `inbox_ack` strikes them off the sessions' records (store.js).
 */
import { SEAM_TARGETS } from 'fishball-shared/ui-seam'
import { LINK, MCP } from '../../contracts/constants.js'
import { emitIsolated, subscribe } from '../link/listeners.js'
import { STATUS } from '../link/status.js'
import { LOCAL } from './constants.js'
import { createRecordLink } from './record-link.js'
import { REFUSAL } from './support.js'
import { ENGINE_TOOLS } from './tools.js'

const ENDS_USE = Object.freeze([MCP.tools.inboxAck, MCP.tools.sessionRelease])
const DISCONNECTED = Object.freeze({ ok: false, code: LINK.disconnected })
const DETAIL = Object.freeze({ serverName: LOCAL.name, identity: SEAM_TARGETS.identity.unsupported, connecting: false })

/**
 * @param deps.engine - hosted.js, `deps.store` - store.js, `deps.call` - tools.js
 * @param deps.changed - told when a session was let go or an event struck off: the target may have nothing left to be listed for
 * @returns the link, and `page(events)`, which store.js tells its events through
 */
export function createLocalLink({ engine, store, call, changed, logger }) {
  const listeners = Object.freeze({ status: new Set(), poll: new Set(), tools: new Set(), detail: new Set() })
  const record = createRecordLink(engine, { logger })
  let connected = false

  return Object.freeze({
    status: () => (connected ? STATUS.connected : STATUS.unreachable),
    tools: () => (connected ? ENGINE_TOOLS : []),
    detail: () => DETAIL,
    onStatus: (fn) => subscribe(listeners.status, fn),
    onPoll: (fn) => subscribe(listeners.poll, fn),
    onTools: (fn) => subscribe(listeners.tools, fn),
    onDetail: (fn) => subscribe(listeners.detail, fn),
    start() {
      if (connected) return
      connected = true
      emitIsolated(listeners.detail, DETAIL)
      emitIsolated(listeners.status, STATUS.connected)
      emitIsolated(listeners.tools, ENGINE_TOOLS)
      store.start()
    },
    reconnect() {},
    async stop() {
      if (!connected) return
      connected = false
      emitIsolated(listeners.status, STATUS.unreachable)
      store.pause()
    },
    async callTool(name, args = {}, { signal } = {}) {
      if (!connected) return DISCONNECTED
      signal?.throwIfAborted()
      // Core's own acknowledgement; no model is offered it.
      const answer = name !== MCP.tools.inboxAck ? await call(name, args)
        : await store.ack(args.receipts) ? { ok: true, acked: args.receipts.length } : { ok: false, code: REFUSAL.digestMismatch }
      if (ENDS_USE.includes(name)) changed()
      return answer
    },
    async probeTool(name, args) { return connected ? call(name, args) : DISCONNECTED },
    readResource: async (uri) => (connected ? record.readResource(uri) : DISCONNECTED),
    watchResource: record.watchResource,
    page: (events) => emitIsolated(listeners.poll, { ok: true, events }),
  })
}
