/** The values of the owner's Hand over controls (index.js): their routes, bodies and refusals. */
import { REFUSAL } from '../../mcp-schema/index.js'

/** The row effect's label. */
export const UI_LABEL = 'dsh-connector: hand-over routes'

/**
 * The owner-only DSH Fetch routes the connector's browser half calls (client.js UI_ROUTE restates these paths
 * page-relative: change both together). DSH's `connection.fetch` is owner-only and applies its Host/Origin fence
 * before a handler runs, so a handler checks only its body.
 * - state: the snapshot now; events: the snapshot as server-sent events, one at once and one per change;
 * - handOver / takeBack: the hand-over operations (R-UI-05, R-UI-10, R-ROUTE-05).
 */
export const UI_ROUTE = Object.freeze({
  state: '/api/dsh-connector/ui/state',
  events: '/api/dsh-connector/ui/events',
  handOver: '/api/dsh-connector/ui/handover',
  takeBack: '/api/dsh-connector/ui/takeback',
})

/**
 * The route bodies: each closed, every other key refused. `maxBytes` bounds one whole body, so a body is never parsed
 * past it. The note itself is bounded by the connector's live `maxMessageBytes` setting, which the user may set above
 * this bound: a note larger than this whole-body bound is then still refused as an invalid request.
 */
export const UI_BODY = Object.freeze({
  maxBytes: 65536,
  handOver: Object.freeze({ required: Object.freeze(['sessionId', 'principalKey']), optional: Object.freeze(['note']) }),
  takeBack: Object.freeze({ required: Object.freeze(['sessionId']), optional: Object.freeze(['note']) }),
})

/** The refusals the routes answer themselves (a refusal of the hand-over service keeps its own code). */
export const UI_CODE = Object.freeze({
  invalid: 'invalid-request',
  /** The hand-over service threw (HTTP 500). */
  failed: REFUSAL.operationFailed,
  /** A note over the connector's `maxMessageBytes` (HTTP 400). */
  noteTooLarge: REFUSAL.limitExceeded,
})

/**
 * Server-sent event framing, and how many frames one stream queues for its reader before newer snapshots replace the
 * one kept aside (routes.js `createStreams`): one, since every frame is the whole current state.
 */
export const SSE = Object.freeze({ prefix: 'data: ', suffix: '\n\n', queuedFrames: 1 })

/** Log lines (the connector's `'%s (%s)'` format: a line and a diagnostic code only). */
export const LOG = Object.freeze({
  format: '%s (%s)',
  handoverFailed: 'ui: the hand-over service failed',
  publishFailed: 'ui: a change could not be published',
})
