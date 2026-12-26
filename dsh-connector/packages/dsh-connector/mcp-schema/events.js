/**
 * Event payload schemas by type (task K1; R-EVS-02; design §3.4), as frozen data, so C-MAILBOX can validate each
 * commit and a client can read what each `type` carries.
 */
import { isEventType } from './rules.js'
import { frozen } from './schema.js'
import { EVENT_PAYLOAD_SHAPES, mailboxEvent, mailboxSummary } from './shapes.js'

/** `type` → the JSON Schema of its `payload`. */
export const EVENT_PAYLOAD_SCHEMA = frozen(Object.fromEntries(Object.entries(EVENT_PAYLOAD_SHAPES).map(([type, shape]) => [type, shape()])))

/** One mailbox event, as `inbox_poll` returns it. */
export const MAILBOX_EVENT_SCHEMA = frozen(mailboxEvent())

/** `resources/read dsh-agent://events` contents: the summary only, never bodies (design §3.3). */
export const MAILBOX_SUMMARY_SCHEMA = frozen(mailboxSummary())

/** The payload schema of a `type`, or `undefined` for an unknown one. */
export const payloadSchemaOf = (type) => (isEventType(type) ? EVENT_PAYLOAD_SCHEMA[type] : undefined)
