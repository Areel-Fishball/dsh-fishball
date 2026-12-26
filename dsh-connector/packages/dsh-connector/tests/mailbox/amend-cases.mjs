/**
 * C-MAILBOX cases for the K1 amendments after W2 (mcp-schema README "DECIDED #W2-1", index.d.ts
 * `Mailbox.release`). No design case
 * exists for these rows, so they are named K1-AMEND-<n> (the EVT-UC-01 E2 row they unblock is in
 * cases.mjs).
 *
 * - K1-AMEND-1 (State Transition, one test per transition): a pair's mailboxGeneration is set when
 *   its storage is first made; `drop`, `hold`, `release` and the end of a hold (`expireHolds(at)`)
 *   keep it, and a cursor taken before them pages normally; only lost or reset storage starts a new
 *   one, and then an older cursor is `{resync: {reason: stale-cursor, headSequence}}`.
 * - K1-AMEND-9 (Decision Table on the event's state × the answer, Equivalence Partitioning of the
 *   reason, State Transition; DECIDED #W3-1, the fix of W2 finding SF3): `retire` resolves
 *   `{retired: true}` when it replaced a pending event of that pair, `{retired: false}` when nothing
 *   was pending there to replace (acked, already retired, unknown, another pair's): then nothing is
 *   committed, nothing changes and no hint is sent. Misuse still throws. Not covered: retire on a
 *   held mailbox (K1 does not say whether a held event counts as "pending" for retire).
 *
 * - MBX-OLD-EVENT (Equivalence Partitioning: the state of a stored event of a type no draft may have any
 *   more, State Transition across a restart): a mailbox written before 1.5.0 may hold an event another plugin raised,
 *   type `contributed:<namespace>.<event>`, with `dedupeKey` and `activationTag` beside it. It opens, polls and acks
 *   as it was stored; a new draft of that type is refused.
 *
 * Level: the module over real DSH storage (subject.mjs), as cases.mjs. Every value is K1's or
 * fixture data (constants.mjs AMEND).
 */
import assert from 'node:assert/strict'
import { commitMany, commitOk, ids, page, pendingEvent, pollAll, receiptOf, row, snapshot } from './cases.mjs'
import {
  AMEND, EVENT_TYPE, FIXTURE, MAILBOX, MAILBOX_EVENT_SCHEMA, OLD_EVENT, REFUSAL, RESYNC_REASON, RETIRE_FIXTURE, RETIRE_OUTCOME, RETIREMENT_REASON,
} from './constants.mjs'
import { worldFor } from './subject.mjs'
import { validatorFor } from '../contract/k1-mcp-schema/schema-module.mjs'

const ID = Object.freeze({ generation: 'K1-AMEND-1', retireOutcome: 'K1-AMEND-9', oldEvent: 'MBX-OLD-EVENT' })
const { p: P, q: Q } = FIXTURE
const LIMIT = MAILBOX.pageMax

// ------------------------------------------------------------------------------------------------
// K1-AMEND-1: mailboxGeneration

const generationOf = async (mailbox, key) => (await mailbox.summary(key)).mailboxGeneration
/** A poll that must be a page, not a resync (the generation was kept). */
async function assertPages(mailbox, key, cursor) {
  const result = await mailbox.poll(key, cursor, LIMIT)
  assert.equal(result?.resync, undefined, `a kept generation answered resync: ${JSON.stringify(result)}`)
  assert.equal(result?.ok, true, `poll refused: ${JSON.stringify(result)}`)
  assert.ok(Array.isArray(result.events), `no page: ${JSON.stringify(result)}`)
  return result
}

function generationCases(sdk) {
  const st = (part, title, fn) => row(sdk, ID.generation, part, title, fn)

  st('1 (first use)', '(no storage) → first commit → a generation is set; every event and the summary carry it', async (t) => {
    const w = await worldFor(t, sdk)
    const events = await commitMany(w.mailbox, P, 2)
    const generation = await generationOf(w.mailbox, P)
    assert.equal(typeof generation, 'string')
    assert.ok(generation.length > 0, 'an empty mailboxGeneration')
    assert.deepEqual((await pollAll(w.mailbox, P)).map((e) => e.mailboxGeneration), events.map(() => generation))
  })

  st('2 (restart)', 'a restart over the same storage is no loss: the generation is kept and a cursor from before pages', async (t) => {
    const w = await worldFor(t, sdk)
    const [, second] = await commitMany(w.mailbox, P, 2)
    const generation = await generationOf(w.mailbox, P)
    const cursor = (await page(w.mailbox, P, undefined, 1)).nextCursor
    await w.reopen()
    assert.equal(await generationOf(w.mailbox, P), generation)
    assert.deepEqual(ids((await assertPages(w.mailbox, P, cursor)).events), [second.eventId])
  })

  st('3 (hold, release)', 'Pending → hold → release: the generation is kept; a cursor taken before the hold pages to the rest, same generation', async (t) => {
    const w = await worldFor(t, sdk)
    const [, second] = await commitMany(w.mailbox, P, 2)
    const generation = await generationOf(w.mailbox, P)
    const cursor = (await page(w.mailbox, P, undefined, 1)).nextCursor
    await w.mailbox.hold(P, w.clock.now())
    await w.mailbox.release(P)
    assert.equal(await generationOf(w.mailbox, P), generation, 'hold / release changed the generation')
    const { events } = await assertPages(w.mailbox, P, cursor)
    assert.deepEqual(ids(events), [second.eventId])
    assert.deepEqual(events.map((e) => e.mailboxGeneration), [generation])
  })

  st('4 (drop)', 'Pending → drop (delete) → the generation is kept; a cursor from before pages (no resync) and reaches a later event', async (t) => {
    const w = await worldFor(t, sdk)
    await commitMany(w.mailbox, P, 2)
    const generation = await generationOf(w.mailbox, P)
    const cursor = (await page(w.mailbox, P, undefined, LIMIT)).nextCursor
    await w.mailbox.drop(P)
    assert.equal(await generationOf(w.mailbox, P), generation, 'drop changed the generation')
    const later = await commitOk(w.mailbox, P, EVENT_TYPE.message)
    assert.equal(await generationOf(w.mailbox, P), generation, 'the first commit after a drop changed the generation')
    const { events } = await assertPages(w.mailbox, P, cursor)
    assert.deepEqual(ids(events), [later.eventId], 'a cursor of the kept generation skipped the later event')
    assert.deepEqual(events.map((e) => e.mailboxGeneration), [generation])
  })

  // A held box is not pollable (K1 Mailbox.hold, R-TOK-05), and stays so after its hold expires: the
  // entry is disabled until re-enabled. The expiry dropped the events; release makes it pollable again.
  st('5 (hold expiry)', `Held → expireHolds(at) past MAILBOX.disabledRetentionMs → still held (forbidden), generation kept → release → a cursor from before pages (empty, no resync); a new commit carries the same generation`, async (t) => {
    const w = await worldFor(t, sdk)
    await commitMany(w.mailbox, P, 2)
    const generation = await generationOf(w.mailbox, P)
    const cursor = (await page(w.mailbox, P, undefined, 1)).nextCursor
    const heldAt = w.clock.now()
    await w.mailbox.hold(P, heldAt)
    assert.equal(typeof w.mailbox.expireHolds, 'function', 'the mailbox has no expireHolds(at) (K1 Mailbox.release: the end of a hold)')
    const at = heldAt + MAILBOX.disabledRetentionMs + AMEND.justAfterMs
    w.clock.advance(at - heldAt)
    await w.mailbox.expireHolds(at)
    assert.deepEqual(await w.mailbox.poll(P, cursor, LIMIT), { ok: false, code: REFUSAL.forbidden }, 'a held box was pollable after its hold expired')
    assert.equal(await generationOf(w.mailbox, P), generation, 'the end of the hold changed the generation')
    await w.mailbox.release(P)
    const after = await assertPages(w.mailbox, P, cursor)
    assert.deepEqual(after.events, [], 'the expired hold did not drop its events')
    const fresh = await commitOk(w.mailbox, P, EVENT_TYPE.message)
    assert.equal(await generationOf(w.mailbox, P), generation, 'the first commit after the expiry changed the generation')
    const { events } = await assertPages(w.mailbox, P, after.nextCursor)
    assert.deepEqual(events.map((e) => [e.eventId, e.mailboxGeneration]), [[fresh.eventId, generation]])
  })

  st('6 (storage lost)', 'storage lost → a new generation; the new events carry it; an older cursor is resync with the current headSequence', async (t) => {
    const w = await worldFor(t, sdk)
    await commitMany(w.mailbox, P, 3)
    const old = await generationOf(w.mailbox, P)
    const stale = (await page(w.mailbox, P, undefined, 1)).nextCursor
    await w.loseStorage()
    const [fresh] = await commitMany(w.mailbox, P, 1)
    const summary = await w.mailbox.summary(P)
    assert.notEqual(summary.mailboxGeneration, old)
    assert.deepEqual((await pollAll(w.mailbox, P)).map((e) => [e.eventId, e.mailboxGeneration]), [[fresh.eventId, summary.mailboxGeneration]])
    assert.deepEqual(await w.mailbox.poll(P, stale, LIMIT), { ok: true, resync: { reason: RESYNC_REASON.staleCursor, headSequence: summary.headSequence } })
  })

  st('6 (storage lost, nothing since)', 'storage lost, nothing committed since: an older cursor is resync with the summary\'s headSequence, never an empty page', async (t) => {
    const w = await worldFor(t, sdk)
    await commitMany(w.mailbox, P, 2)
    const stale = (await page(w.mailbox, P, undefined, 1)).nextCursor
    await w.loseStorage()
    const { headSequence } = await w.mailbox.summary(P)
    assert.deepEqual(await w.mailbox.poll(P, stale, LIMIT), { ok: true, resync: { reason: RESYNC_REASON.staleCursor, headSequence } })
  })

  st('6 (foreign cursor)', 'storage lost: another pair\'s cursor of the old generation is still forbidden, never resync', async (t) => {
    const w = await worldFor(t, sdk)
    await commitOk(w.mailbox, P, EVENT_TYPE.message)
    const qEvent = await commitOk(w.mailbox, Q, EVENT_TYPE.message)
    const qCursor = (await page(w.mailbox, Q, undefined, LIMIT)).nextCursor
    await w.loseStorage()
    await commitOk(w.mailbox, P, EVENT_TYPE.message)
    const result = await w.mailbox.poll(P, qCursor, LIMIT)
    assert.deepEqual(result, { ok: false, code: REFUSAL.forbidden }, JSON.stringify(result))
    assert.ok(!JSON.stringify(result).includes(qEvent.marker) && !JSON.stringify(result).includes(Q), 'the refusal leaks Q')
  })

  st('7 (pair isolation)', 'dropping P keeps Q\'s generation too; Q\'s cursor still pages', async (t) => {
    const w = await worldFor(t, sdk)
    await commitOk(w.mailbox, P, EVENT_TYPE.message)
    const [, q2] = await commitMany(w.mailbox, Q, 2)
    const generation = await generationOf(w.mailbox, Q)
    const cursor = (await page(w.mailbox, Q, undefined, 1)).nextCursor
    await w.mailbox.drop(P)
    assert.equal(await generationOf(w.mailbox, Q), generation)
    assert.deepEqual(ids((await assertPages(w.mailbox, Q, cursor)).events), [q2.eventId])
  })
}

// ------------------------------------------------------------------------------------------------
// Retirements, as the rows below read them

/** Every retirement in `key`'s pending events naming `eventId`. */
const retirementsOf = async (mailbox, key, eventId) =>
  (await pollAll(mailbox, key)).filter((e) => e.type === EVENT_TYPE.retirement && e.payload?.retiredEventId === eventId)
// ------------------------------------------------------------------------------------------------
// K1-AMEND-9: Mailbox.retire resolves {retired: boolean} (DECIDED #W3-1)

/** `retire` answered "nothing to replace": `{retired: false}`, both mailboxes as before, no hint sent. */
async function assertNothingRetired(w, act) {
  const before = await snapshot(w.mailbox)
  const hints = w.hints.calls.length
  assert.deepEqual(await act(), RETIRE_OUTCOME.nothing)
  assert.deepEqual(await snapshot(w.mailbox), before, 'a retire that replaced nothing changed a mailbox')
  assert.equal(w.hints.calls.length, hints, 'a retire that replaced nothing sent a hint')
}

function retireOutcomeCases(sdk) {
  const rule = (part, title, fn) => row(sdk, ID.retireOutcome, part, title, async (t) => fn(await worldFor(t, sdk)))
  const offer = EVENT_TYPE.permission
  const reason = RETIREMENT_REASON.withdrawn

  // Decision Table: the event's state in the named pair's mailbox × the answer. Rule 1 for every
  // K1 reason (Equivalence Partitioning of `reason`: the answer does not depend on it).
  for (const why of Object.values(RETIREMENT_REASON)) {
    rule(`1 (pending, ${why})`, `a pending event of the pair, reason ${why} → {retired: true}; it is replaced by one retirement {retiredEventId, reason: ${why}}`, async (w) => {
      const e = await pendingEvent(w.mailbox, P, offer)
      assert.deepEqual(await w.mailbox.retire(P, e.eventId, why), RETIRE_OUTCOME.replaced)
      const after = await pollAll(w.mailbox, P)
      assert.ok(!ids(after).includes(e.eventId), 'the retired event is still pending')
      const retirements = await retirementsOf(w.mailbox, P, e.eventId)
      assert.deepEqual(retirements.map((r) => r.payload), [{ retiredEventId: e.eventId, reason: why }])
    })
  }
  rule('2 (acked)', 'an acked event → {retired: false}; nothing committed, nothing changed; its receipt is still known', async (w) => {
    const e = await pendingEvent(w.mailbox, P, offer)
    assert.deepEqual(await w.mailbox.ack(P, [receiptOf(e)]), { ok: true, acked: 1 })
    await assertNothingRetired(w, () => w.mailbox.retire(P, e.eventId, reason))
    assert.deepEqual(await w.mailbox.ack(P, [receiptOf(e)]), { ok: true, acked: 0 })
  })
  rule('3 (already retired)', 'retire twice → the first {retired: true}, the second {retired: false}; one retirement names it', async (w) => {
    const e = await pendingEvent(w.mailbox, P, offer)
    assert.deepEqual(await w.mailbox.retire(P, e.eventId, reason), RETIRE_OUTCOME.replaced)
    await assertNothingRetired(w, () => w.mailbox.retire(P, e.eventId, reason))
    assert.equal((await retirementsOf(w.mailbox, P, e.eventId)).length, 1)
  })
  rule('4 (unknown)', 'an event id no commit returned → {retired: false}; nothing changed', async (w) => {
    await commitOk(w.mailbox, P, offer)
    await assertNothingRetired(w, () => w.mailbox.retire(P, RETIRE_FIXTURE.unknownEventId, reason))
  })
  rule('5 (another pair\'s)', 'Q\'s pending event named under P → {retired: false}; Q\'s event stays pending, no retirement anywhere', async (w) => {
    const q = await pendingEvent(w.mailbox, Q, offer)
    await assertNothingRetired(w, () => w.mailbox.retire(P, q.eventId, reason))
    assert.ok(ids(await pollAll(w.mailbox, Q)).includes(q.eventId), 'Q\'s event left Q\'s mailbox')
    assert.deepEqual(await retirementsOf(w.mailbox, Q, q.eventId), [])
  })
  rule('6 (misuse)', 'a principal key that is no string → retire throws (as before); nothing changed', async (w) => {
    const e = await pendingEvent(w.mailbox, P, offer)
    const before = await snapshot(w.mailbox)
    await assert.rejects(async () => w.mailbox.retire(RETIRE_FIXTURE.badPrincipalKey, e.eventId, reason))
    assert.deepEqual(await snapshot(w.mailbox), before)
  })

  // State Transition: the answer follows the event's state, across a restart too.
  rule('ST 1 (Pending → ack → retire)', 'Pending → ack → Acked → retire → {retired: false} (the ack/retire race seen from the mailbox)', async (w) => {
    const e = await pendingEvent(w.mailbox, P, offer)
    await w.mailbox.ack(P, [receiptOf(e)])
    await assertNothingRetired(w, () => w.mailbox.retire(P, e.eventId, reason))
  })
  rule('ST 2 (Pending → retire → ack)', 'Pending → retire {retired: true} → Retired → ack of its receipt → a no-op success counting 0; a second retire → {retired: false}', async (w) => {
    const e = await pendingEvent(w.mailbox, P, offer)
    assert.deepEqual(await w.mailbox.retire(P, e.eventId, reason), RETIRE_OUTCOME.replaced)
    assert.deepEqual(await w.mailbox.ack(P, [receiptOf(e)]), { ok: true, acked: 0 })
    await assertNothingRetired(w, () => w.mailbox.retire(P, e.eventId, reason))
  })
  rule('ST 3 (restart)', 'a pending event survives a restart: retire after it → {retired: true}; an acked one after a restart → {retired: false}', async (w) => {
    const pendingOne = await pendingEvent(w.mailbox, P, offer)
    const ackedOne = await pendingEvent(w.mailbox, P, offer)
    await w.mailbox.ack(P, [receiptOf(ackedOne)])
    await w.reopen()
    assert.deepEqual(await w.mailbox.retire(P, pendingOne.eventId, reason), RETIRE_OUTCOME.replaced)
    await assertNothingRetired(w, () => w.mailbox.retire(P, ackedOne.eventId, reason))
  })
}

// ------------------------------------------------------------------------------------------------
// MBX-OLD-EVENT: an event another plugin raised before 1.5.0

/** Rewrites the stored record of `eventId` as an old connector stored a plugin's event; returns the event as stored. */
async function storeOldEvent(w, eventId) {
  let stored
  const rewrite = async ({ events }) => {
    await events.update(eventId, (record) => {
      stored = { ...record.event, ...OLD_EVENT.event }
      return { ...record, ...OLD_EVENT.beside, event: stored }
    })
  }
  await w.reopen(rewrite)
  // The storage checks records only when it opens: this restart is the upgrade.
  await w.reopen()
  return stored
}

function oldEventCases(sdk) {
  const rule = (part, title, fn) => row(sdk, ID.oldEvent, part, title, async (t) => fn(await worldFor(t, sdk)))

  rule('EP (pending)', 'a stored contributed:<namespace>.<event> event, between two messages → polled in its place exactly as stored, counted, its dedupe key and tag never shown', async (w) => {
    const [before, old, after] = await commitMany(w.mailbox, P, 3)
    const stored = await storeOldEvent(w, old.eventId)
    const events = await pollAll(w.mailbox, P)
    assert.deepEqual(ids(events), ids([before, old, after]))
    assert.deepEqual(events[1], stored)
    assert.ok((await validatorFor(sdk))(MAILBOX_EVENT_SCHEMA)(events[1]), 'the polled event does not match the event schema')
    assert.equal((await w.mailbox.summary(P)).pending, 3)
    for (const text of Object.values(OLD_EVENT.beside)) assert.ok(!JSON.stringify(events).includes(text), `${text} reached a page`)
  })
  rule('ST (ack, restart)', 'the old event → ack with its stored digest → acked, gone after a restart too; a repeat counts 0', async (w) => {
    const [old, after] = await commitMany(w.mailbox, P, 2)
    const receipt = receiptOf(await storeOldEvent(w, old.eventId))
    assert.deepEqual(await w.mailbox.ack(P, [receipt]), { ok: true, acked: 1 })
    await w.reopen()
    assert.deepEqual(ids(await pollAll(w.mailbox, P)), [after.eventId])
    assert.deepEqual(await w.mailbox.ack(P, [receipt]), { ok: true, acked: 0 })
  })
  rule('ST (hold, release)', 'the old event → hold → release → pending with the same identity', async (w) => {
    const [old] = await commitMany(w.mailbox, P, 1)
    const stored = await storeOldEvent(w, old.eventId)
    await w.mailbox.hold(P, w.clock.now())
    await w.mailbox.release(P)
    assert.deepEqual(await pollAll(w.mailbox, P), [stored])
  })
  rule('EP (new draft)', 'a new draft of that type → commit throws TypeError; nothing committed', async (w) => {
    const before = await snapshot(w.mailbox)
    const { type, sourceSessionId, correlationId, payload } = OLD_EVENT.event
    await assert.rejects(async () => w.mailbox.commit(P, { type, sourceSessionId, correlationId, payload }), TypeError)
    assert.deepEqual(await snapshot(w.mailbox), before)
  })
}

/** The K1-amendment cases on one SDK. */
export function registerMailboxAmendCases(sdk) {
  generationCases(sdk)
  retireOutcomeCases(sdk)
  oldEventCases(sdk)
}
