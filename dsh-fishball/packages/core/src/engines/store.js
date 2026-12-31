/**
 * The local engines' sessions, one durable record each, and the reports and offers that wait for core to take them.
 *
 * There is no mailbox between an engine and core, so this record stands in for one, by four rules:
 * - what an event reports is written in the same write as the change it reports (`tell`), so there is no moment at which a turn
 *   has ended and its report exists nowhere;
 * - every event waits in the record until core has kept it in its own ledger and acknowledged it (`ack`); a later turn adds its
 *   event beside it;
 * - each event keeps one fixed id for good, so an event told twice (after a restart, or because the acknowledgement was lost)
 *   is one event to the ledger;
 * - a request's offer is only worth something while its program waits, so its event itself is not kept, but its id is, before core
 *   hears of it: a start of core that finds such an id tells that the offer is withdrawn, which ends its card.
 */
import { createHash } from 'node:crypto'
import { MCP } from '../../contracts/constants.js'
import { LOG, MISUSE, STORE } from './constants.js'
import { diagnosticOf } from './support.js'

const isText = (value) => typeof value === 'string' && value !== ''
const isWhole = (value) => Number.isSafeInteger(value) && value >= 0
const isEvent = (value) => isText(value?.eventId) && isText(value.type) && isText(value.payloadDigest)

const sessionSchema = Object.freeze({
  parse(value) {
    const known = isText(value?.sessionId) && isText(value.engine) && isText(value.cwd) && typeof value.title === 'string' && isWhole(value.turn)
      && [value.running, value.leftover, value.managed].every((flag) => typeof flag === 'boolean')
      && Array.isArray(value.outbox) && value.outbox.every(isEvent) && Array.isArray(value.offers) && value.offers.every(isText)
    if (!known) throw new TypeError(MISUSE.record)
    return value
  },
})

/**
 * Opens the table.
 * @param ctx - a Cordis context with `ctx.storage.domain`
 * @param storageDomain - `{defineDomain, domainTable}` from `@deepseek-ai/dsh-storage-domain`
 */
export async function openEngineSessions(ctx, { defineDomain, domainTable }) {
  const domain = await ctx.storage.domain.open(defineDomain({ name: STORE.domain, version: STORE.version, tables: { [STORE.table]: domainTable(sessionSchema) } }))
  return { table: domain.table(STORE.table), close: () => domain.close() }
}

/** An event as a connector's inbox holds it (contracts `MCP.eventTypes`), under the fixed id its sender chose. */
export function eventOf({ eventId, type, sessionId, payload, offer }, now) {
  const at = now()
  return Object.freeze({
    eventId, mailboxGeneration: STORE.generation, sequence: at, type, at, sourceSessionId: sessionId, correlationId: null, payload,
    payloadDigest: createHash(STORE.digest).update(JSON.stringify(payload)).digest('hex'), ...(offer === undefined ? {} : { offer }),
  })
}
const withdrawalOf = (sessionId, offerEventId, now) => eventOf({
  eventId: offerEventId + STORE.withdrawn, type: MCP.eventTypes.retirement, sessionId, payload: { retiredEventId: offerEventId, reason: STORE.withdrawnReason },
}, now)

/**
 * @param table - the KvTable of `openEngineSessions` (`get`, `entries`, `put`, `update`, `delete`)
 * @param deps.emit - `(events) => void`: hands events to core; whatever it does not acknowledge is handed over again
 * @param deps.timers - `{setTimeout, clearTimeout}`
 */
export function createSessionStore(table, { emit, now = Date.now, logger, timers = globalThis }) {
  /** The offers core has not acknowledged: eventId → event. */
  const offered = new Map()
  /** Writes that failed: tried again before anything waiting is told again. */
  const unsaved = []
  let timer
  let started = false
  let closed = false

  const waiting = () => [...[...table.entries()].flatMap(([, { outbox }]) => outbox), ...offered.values()]

  /** Tells what waits once more after a while, for as long as something does. */
  function again() {
    if (timer !== undefined || closed || !started) return
    timer = timers.setTimeout(async () => {
      timer = undefined
      for (const { sessionId, change, events } of unsaved.splice(0)) await tell(sessionId, change, events)
      if (closed) return
      hand(waiting())
    }, STORE.againMs)
    timer?.unref?.()
  }
  function hand(events) {
    if (closed || !started || (events.length === 0 && unsaved.length === 0)) return
    if (events.length > 0) emit(events)
    again()
  }

  /** `change` and `events` in one write, then the events told. Never rejects: a write that fails is tried again. @returns whether it is written */
  async function tell(sessionId, change, events) {
    if (closed) return false
    try {
      await table.update(sessionId, (row) => ({ ...row, ...(typeof change === 'function' ? change(row) : change), outbox: [...row.outbox, ...events] }))
    } catch (error) {
      logger.warn(LOG.format, LOG.storeFailed, diagnosticOf(error))
      if (closed) return false
      if (table.get(sessionId) !== undefined) unsaved.push({ sessionId, change, events })
      again()
      return false
    }
    hand(events)
    return true
  }

  return Object.freeze({
    get: (sessionId) => table.get(sessionId),
    all: () => [...table.entries()].map(([, row]) => row),
    create: (row) => table.put(row.sessionId, { ...row, outbox: [], offers: [] }),
    remove: (sessionId) => table.delete(sessionId),
    /** Rejects when it could not be written. */
    update: (sessionId, change) => table.update(sessionId, (row) => ({ ...row, ...change })),
    tell,
    /** Offers a request to core: its id is kept first. Rejects when that failed; core then hears nothing. */
    async offer(sessionId, event) {
      await table.update(sessionId, (row) => ({ ...row, offers: [...row.offers, event.eventId] }))
      offered.set(event.eventId, event)
      hand([event])
    },
    /** The request of `eventId` is over; unless it was answered, core hears that the offer is withdrawn. */
    async over(sessionId, eventId, { answered }) {
      offered.delete(eventId)
      await tell(sessionId, (row) => ({ offers: row.offers.filter((id) => id !== eventId) }), answered ? [] : [withdrawalOf(sessionId, eventId, now)])
    },
    /** Core has kept these events in its ledger: they are struck off. @returns whether every receipt was for what is held here */
    async ack(receipts) {
      let known = true
      for (const { eventId, payloadDigest } of receipts) {
        if (offered.get(eventId)?.payloadDigest === payloadDigest) { offered.delete(eventId); continue }
        const row = [...table.entries()].map(([, value]) => value).find(({ outbox }) => outbox.some((event) => event.eventId === eventId))
        // Struck off already, or an offer that is over: nothing waits under that id.
        if (row === undefined) continue
        if (row.outbox.find((event) => event.eventId === eventId).payloadDigest !== payloadDigest) { known = false; continue }
        await table.update(row.sessionId, (current) => ({ ...current, outbox: current.outbox.filter((event) => event.eventId !== eventId) }))
      }
      return known
    },
    /** The offers an earlier run of core left open can no longer be answered: they are withdrawn. */
    async withdrawLeft() {
      for (const { sessionId, offers } of [...table.entries()].map(([, row]) => row)) {
        if (offers.length > 0) await tell(sessionId, { offers: [] }, offers.map((eventId) => withdrawalOf(sessionId, eventId, now)))
      }
    },
    /** Core listens from now on: everything that waits is told. */
    start() {
      started = true
      hand(waiting())
    },
    /** Core does not listen now; what waits stays where it is. */
    pause() {
      started = false
      timers.clearTimeout(timer)
      timer = undefined
    },
    stop() {
      closed = true
      timers.clearTimeout(timer)
    },
  })
}
