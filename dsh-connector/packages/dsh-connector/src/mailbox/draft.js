/**
 * Checks of what a producer commits (K1 `EventDraft`). A draft comes from connector code (C-ROUTE,
 * C-REVOKE), never straight from a client, so an invalid one is a programming error and throws `TypeError` (Fishball 2026-11-14, item 4, the same rule as K3 #17). It is never
 * a `CommitResult`.
 */
import {
  ANSWERABLE_TYPES, DECISION_KIND_OF, isEventType, parseOfferId, payloadSchemaOf,
} from '../../mcp-schema/index.js'
import { validateValue } from '../schema-value/index.js'
import { MISUSE } from './constants.js'

const isNullableString = (value) => value === null || typeof value === 'string'

/**
 * `offer` is present exactly on the answerable types (K1 shapes.js `mailboxEvent`). Its
 * `decisionKind` is the one DECISION_KIND_OF gives for the type. Its `offerId` follows K1's
 * OFFER_ID grammar, and the revision written inside `offerId` equals `revision`.
 */
function offerValid(type, offer) {
  if (!ANSWERABLE_TYPES.includes(type)) return offer === undefined
  if (offer === null || typeof offer !== 'object') return false
  const parsed = parseOfferId(offer.offerId)
  return parsed !== undefined && parsed.revision === offer.revision && offer.decisionKind === DECISION_KIND_OF[type]
}

/** An opaque key or id as a caller passes it. */
export const isNonEmptyString = (value) => typeof value === 'string' && value.length > 0

/**
 * @param {object} draft - a K1 EventDraft.
 * @throws {TypeError} when the type, the session or correlation id, the offer, or the payload (against
 *   K1 `payloadSchemaOf`) is invalid.
 */
export function assertDraft(draft) {
  const valid = draft !== null && typeof draft === 'object' && isEventType(draft.type)
    && isNullableString(draft.sourceSessionId) && isNullableString(draft.correlationId)
    && offerValid(draft.type, draft.offer)
  if (!valid) throw new TypeError(MISUSE.draft)
  const payload = validateValue(payloadSchemaOf(draft.type), draft.payload)
  if (!payload.ok) throw new TypeError(`${MISUSE.draft}: payload at ${payload.path}`)
}
