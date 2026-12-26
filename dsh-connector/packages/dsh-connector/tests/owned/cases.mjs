/**
 * `dshConnectorTokens` version 2 (host-services/tokens.d.ts): `open` makes sure a plugin holds a working value for its
 * entry, `state` reads that entry.
 *
 * - OWNED-UC-01 (Use Case): first installation, every later start, a lost value.
 * - OWNED-DT-01 (Decision Table: the entry × what the call presents): the answer, and that a refusal changes nothing.
 * - OWNED-DT-04 (Decision Table: which write fails): `operation-failed`, everything as it was, the next call works.
 * - OWNED-ST-01 (State Transition): the entry's life across restarts, and overlapping calls.
 * - OWNED-EP-01 (Equivalence Partitioning): `state`, misuse, entries made before 1.5.0.
 * Level: the service over the real token registry, pair store and mailbox (world.mjs). On a real DSH: ../wire C-WIRE-R14.
 */
import assert from 'node:assert/strict'
import { caseTest } from 'dsh-connector-test-helpers/cases'
import { EVENT_TYPE, FIXTURE, OLD_ENTRY, REFUSED, SERVICE, STATE, SUBJECT, TABLE, VALUE_ANYWHERE, VALUE_PATTERN } from './constants.mjs'
import { ownedModule, ownedWorld } from './world.mjs'

const ID = Object.freeze({ uc: 'OWNED-UC-01', dt: 'OWNED-DT-01', failure: 'OWNED-DT-04', st: 'OWNED-ST-01', ep: 'OWNED-EP-01' })
const { owner: A, otherOwner: B, label: LABEL } = FIXTURE

/** `open` as plugin A (or `owner`). */
const openAs = (w, request = {}, owner = A) => w.service.open(owner, { label: LABEL, ...request })
/** A first installation: a new entry, opened. */
async function installed(w, owner = A) {
  const opened = await openAs(w, { create: true }, owner)
  assert.equal(opened.ok, true, JSON.stringify(opened))
  return opened
}
const flip = (w, entryKey, enabled) => w.save(w.doc.tokens.map((item) => (item.key === entryKey ? { ...item, enabled } : item)))
const remove = (w, entryKey) => w.save(w.doc.tokens.filter((item) => item.key !== entryKey))
/** `act` answers exactly `expected` and changes nothing. */
async function unchanged(w, act, expected) {
  const before = w.snapshot()
  const answer = await act()
  assert.deepEqual(answer, expected)
  assert.deepEqual(w.snapshot(), before, 'something changed')
  return answer
}
/** No log line holds a token value, whole. */
const assertNoValueLogged = (w) => assert.deepEqual(w.logger.lines.filter((line) => VALUE_ANYWHERE.test(line.text)), [])

export function registerOwnedCases(sdk) {
  const row = (id, part, title, fn) => caseTest(sdk, id, part, title, async (t) => {
    const w = await ownedWorld(t, sdk)
    await fn(w)
    assertNoValueLogged(w)
  })

  // ---------------------------------------------------------------- OWNED-UC-01
  row(ID.uc, 'first installation', 'open with create and no entry → a new enabled entry with the label, at the end of the list, marked as a plugin\'s; a fresh generated value that matches it; no agent id yet; no store holds the value', async (w) => {
    const hand = await w.registry.create(FIXTURE.handLabel)
    const opened = await openAs(w, { create: true, values: [FIXTURE.stranger] })
    assert.deepEqual(Object.keys(opened).sort(), ['entryKey', 'ok', 'value'])
    assert.match(opened.value, VALUE_PATTERN)
    assert.deepEqual(w.doc.tokens.map((item) => [item.label, item.enabled, item.key]), [[FIXTURE.handLabel, true, hand.entryKey], [LABEL, true, opened.entryKey]])
    assert.deepEqual([hand.entryKey, opened.entryKey].map((key) => w.registry.get(key).hosted), [false, true])
    assert.equal(w.matchKey(opened.value), opened.entryKey)
    assert.ok(!JSON.stringify(w.snapshot()).includes(opened.value), 'a store holds the value')
  })
  row(ID.uc, 'later start', 'a value that matches, alone or among others → that value, unchanged; nothing changes; the agent id once paired', async (w) => {
    const { entryKey, value } = await installed(w)
    await unchanged(w, () => openAs(w, { entryKey, values: [value] }), { ok: true, entryKey, value })
    await w.pair(entryKey)
    for (const create of [false, true]) await unchanged(w, () => openAs(w, { entryKey, values: [FIXTURE.stranger, value], create }), { ok: true, entryKey, value, agentId: FIXTURE.agentId })
  })
  row(ID.uc, 'lost value', 'no value matches → a new value for the same entry: agent id, name, principal and queued event kept, nothing revoked, the list unchanged; the old value matches nothing', async (w) => {
    const first = await installed(w)
    const pair = await w.pair(first.entryKey)
    const { eventId } = await w.mailbox.commit(pair.principalKey, { type: EVENT_TYPE.message, sourceSessionId: null, correlationId: null, payload: { text: FIXTURE.text, images: [] } })
    const list = w.registry.list()
    for (const [part, request] of [['none', {}], ['a stranger', { values: [FIXTURE.stranger] }], ['the value just replaced', { values: [first.value], create: true }]]) {
      const before = w.registry.list()
      const opened = await openAs(w, { entryKey: first.entryKey, ...request })
      assert.deepEqual([opened.ok, opened.entryKey, opened.agentId], [true, first.entryKey, FIXTURE.agentId], part)
      assert.match(opened.value, VALUE_PATTERN)
      assert.deepEqual([w.matchKey(opened.value), w.matchKey(first.value)], [first.entryKey, undefined], part)
      assert.deepEqual(w.registry.list(), before, part)
    }
    assert.deepEqual(w.registry.list(), list)
    assert.deepEqual(w.pairs.pairOf(first.entryKey), pair)
    assert.deepEqual((await w.mailbox.poll(pair.principalKey)).events.map((e) => e.eventId), [eventId])
    assert.deepEqual(w.revocations, [])
  })

  // ---------------------------------------------------------------- OWNED-DT-01
  for (const [part, valuesOf] of [['no value', () => []], ['its own value', (value) => [value]], ['a stranger\'s value', () => [FIXTURE.stranger]]]) {
    for (const create of [false, true]) {
      row(ID.dt, `switched off, ${part}, create ${create}`, 'entry-disabled; nothing changes; switched on again the old value works', async (w) => {
        const { entryKey, value } = await installed(w)
        await flip(w, entryKey, false)
        await unchanged(w, () => openAs(w, { entryKey, values: valuesOf(value), create }), REFUSED.disabled)
        await flip(w, entryKey, true)
        assert.equal(w.matchKey(value), entryKey)
      })
    }
  }
  row(ID.dt, 'never made, no create', 'no entry key, or one no entry has, with or without a value → entry-deleted; nothing changes', async (w) => {
    for (const request of [{}, { entryKey: FIXTURE.unknownKey }, { values: [FIXTURE.stranger] }]) await unchanged(w, () => openAs(w, request), REFUSED.deleted)
  })
  row(ID.dt, 'deleted, no create', 'entry-deleted, with its old value too; nothing changes', async (w) => {
    const { entryKey, value } = await installed(w)
    await remove(w, entryKey)
    await unchanged(w, () => openAs(w, { entryKey, values: [value] }), REFUSED.deleted)
  })
  row(ID.dt, 'deleted, create', 'a new entry with its own key and value, once the old one\'s revocation has freed the agent id, which the plugin\'s client then pairs with again; the old value stays dead', async (w) => {
    const old = await installed(w)
    await w.pair(old.entryKey)
    let finish
    w.revocation.gate = new Promise((resolve) => { finish = resolve })
    await remove(w, old.entryKey)
    let settled = false
    const opening = openAs(w, { entryKey: old.entryKey, values: [old.value], create: true }).finally(() => { settled = true })
    await new Promise((resolve) => { setTimeout(resolve, 50) })
    assert.deepEqual([settled, w.doc.tokens], [false, []], 'the new entry did not wait for the revocation')
    finish()
    const opened = await opening
    assert.deepEqual(w.revocation.waited, [old.entryKey])
    assert.equal(opened.ok, true)
    assert.equal('agentId' in opened, false)
    assert.ok(opened.entryKey !== old.entryKey && opened.value !== old.value)
    assert.deepEqual([w.matchKey(opened.value), w.matchKey(old.value)], [opened.entryKey, undefined])
    assert.equal((await w.pair(opened.entryKey)).id, FIXTURE.agentId)
  })
  row(ID.dt, 'another plugin\'s entry', 'not-owned, whatever it presents and with create; nothing changes, and its owner keeps its value', async (w) => {
    const { entryKey, value } = await installed(w)
    for (const request of [{}, { values: [value] }, { create: true }]) await unchanged(w, () => openAs(w, { entryKey, ...request }, B), REFUSED.notOwned)
    await unchanged(w, () => openAs(w, { entryKey, values: [value] }), { ok: true, entryKey, value })
  })
  row(ID.dt, 'a hand-made entry', 'made on the Tokens tab, on or off → not-owned; nothing changes', async (w) => {
    const { entryKey, value } = await w.registry.create(FIXTURE.handLabel)
    for (const enabled of [true, false]) {
      await flip(w, entryKey, enabled)
      await unchanged(w, () => openAs(w, { entryKey, values: [value], create: true }), REFUSED.notOwned)
    }
  })
  row(ID.dt, 'another entry\'s value', 'the plugin\'s own entry with a value of another entry → no match: its own entry renewed; the other entry untouched', async (w) => {
    const { entryKey } = await installed(w)
    const other = await installed(w, B)
    const opened = await openAs(w, { entryKey, values: [other.value] })
    assert.deepEqual([opened.entryKey, opened.value === other.value], [entryKey, false])
    assert.equal(w.matchKey(other.value), other.entryKey)
  })

  // ---------------------------------------------------------------- OWNED-DT-04
  row(ID.failure, 'renewal, token record', 'the new digest cannot be stored → operation-failed; nothing changes, the old value works, after a restart too; the next call renews', async (w) => {
    const { entryKey, value } = await installed(w)
    const fault = w.seam.fail({ ...TABLE.tokens, op: 'put' })
    await unchanged(w, () => openAs(w, { entryKey }), REFUSED.failed)
    assert.ok(fault.count() > 0, 'harness: no write was refused')
    fault.stop()
    assert.equal(w.matchKey(value), entryKey)
    await w.reopen()
    assert.equal(w.matchKey(value), entryKey)
    assert.equal((await openAs(w, { entryKey })).ok, true)
    assert.equal(w.matchKey(value), undefined)
  })
  for (const [part, table] of [['token record', TABLE.tokens], ['owner record', TABLE.owners]]) {
    row(ID.failure, `new entry, ${part}`, 'it cannot be stored → operation-failed; no entry, no item, no record is left, after a restart too; the next call makes one', async (w) => {
      const hand = await w.registry.create(FIXTURE.handLabel)
      const fault = w.seam.fail({ ...table, op: 'put' })
      await unchanged(w, () => openAs(w, { create: true }), REFUSED.failed)
      assert.equal(fault.count(), 1, 'harness: no write was refused')
      fault.stop()
      await w.reopen()
      assert.deepEqual(w.registry.list().map((entry) => entry.entryKey), [hand.entryKey])
      const opened = await installed(w)
      assert.equal(w.matchKey(opened.value), opened.entryKey)
    })
  }

  // ---------------------------------------------------------------- OWNED-ST-01
  row(ID.st, 'restart', 'made → restart → its value still matches and it is still its owner\'s → renewed → restart → only the new value matches', async (w) => {
    const first = await installed(w)
    await w.reopen()
    await unchanged(w, () => openAs(w, { entryKey: first.entryKey, values: [first.value] }), first)
    assert.deepEqual(await openAs(w, { entryKey: first.entryKey }, B), REFUSED.notOwned)
    const renewed = await openAs(w, { entryKey: first.entryKey })
    await w.reopen()
    assert.deepEqual([w.matchKey(renewed.value), w.matchKey(first.value)], [first.entryKey, undefined])
  })
  row(ID.st, 'two at once, holding nothing', 'two overlapping calls for one entry run one after the other: the later answer\'s value is the one that works', async (w) => {
    const { entryKey } = await installed(w)
    const answers = await Promise.all([openAs(w, { entryKey }), openAs(w, { entryKey })])
    assert.deepEqual(answers.map((a) => [a.ok, a.entryKey]), [[true, entryKey], [true, entryKey]])
    assert.deepEqual(answers.map((a) => w.matchKey(a.value)), [undefined, entryKey])
    assert.equal(w.registry.list().length, 1)
  })
  row(ID.st, 'two at once, one holds the value', 'the call that holds it answers it unchanged and the other then renews; in the other order both renew: the last answer always works', async (w) => {
    const { entryKey, value } = await installed(w)
    const [held, renewed] = await Promise.all([openAs(w, { entryKey, values: [value] }), openAs(w, { entryKey })])
    assert.equal(held.value, value)
    assert.equal(w.matchKey(renewed.value), entryKey)
    const [first, last] = await Promise.all([openAs(w, { entryKey }), openAs(w, { entryKey, values: [renewed.value] })])
    assert.ok(first.value !== renewed.value && last.value !== renewed.value)
    assert.equal(w.matchKey(last.value), entryKey)
  })
  row(ID.st, 'two owners at once', 'two plugins installed in one tick → an entry each, each its own', async (w) => {
    const [a, b] = await Promise.all([openAs(w, { create: true }), openAs(w, { create: true, label: FIXTURE.otherLabel }, B)])
    assert.deepEqual(w.registry.list().map((entry) => [entry.entryKey, entry.label]), [[a.entryKey, LABEL], [b.entryKey, FIXTURE.otherLabel]])
    assert.deepEqual([w.matchKey(a.value), w.matchKey(b.value)], [a.entryKey, b.entryKey])
    assert.deepEqual([w.service.state(A, b.entryKey), w.service.state(B, a.entryKey)], [STATE.deleted, STATE.deleted])
  })

  // ---------------------------------------------------------------- OWNED-EP-01
  row(ID.ep, 'state', 'unpaired → enabled, offline; listening → online; gone → offline; switched off → disabled; deleted → deleted; it changes nothing', async (w) => {
    const { entryKey } = await installed(w)
    const reads = (expected) => unchanged(w, async () => w.service.state(A, entryKey), expected)
    await reads(STATE.enabled)
    const { principalKey } = await w.pair(entryKey)
    await reads(STATE.enabled)
    w.presence.connect(principalKey)
    await reads(STATE.online)
    w.presence.disconnect(principalKey)
    await reads(STATE.enabled)
    await flip(w, entryKey, false)
    await reads(STATE.disabled)
    await remove(w, entryKey)
    await reads(STATE.deleted)
  })
  row(ID.ep, 'state of a foreign key', 'another plugin\'s online entry, a hand-made one, an unknown key and none → deleted, offline', async (w) => {
    const other = await installed(w, B)
    w.presence.connect((await w.pair(other.entryKey)).principalKey)
    const hand = await w.registry.create(FIXTURE.handLabel)
    for (const key of [other.entryKey, hand.entryKey, FIXTURE.unknownKey, undefined]) assert.deepEqual(w.service.state(A, key), STATE.deleted)
  })
  row(ID.ep, 'misuse', 'an owner id or a label that is not a non-empty string → rejects TypeError; nothing changes', async (w) => {
    const before = w.snapshot()
    for (const bad of FIXTURE.notText) {
      await assert.rejects(w.service.open(bad, { label: LABEL, create: true }), TypeError)
      await assert.rejects(w.service.open(A, { label: bad, create: true }), TypeError)
    }
    await assert.rejects(w.service.open(A), TypeError)
    assert.deepEqual(w.snapshot(), before)
  })
  row(ID.ep, 'surface', `the service is frozen and has exactly ${SERVICE.members.join(', ')}, provided as ${SERVICE.name} version ${SERVICE.apiVersion}`, async (w) => {
    const { [SUBJECT.service]: named } = await ownedModule(sdk)
    assert.deepEqual({ ...named }, { name: SERVICE.name, apiVersion: SERVICE.apiVersion })
    assert.deepEqual(Object.keys(w.service).sort(), [...SERVICE.members])
    assert.equal(w.service.apiVersion, SERVICE.apiVersion)
    assert.ok(Object.isFrozen(w.service))
  })

  /** A restart over the stores as a connector before 1.5.0 left them, with OLD_ENTRY in them. */
  async function upgraded(w, ownerRecord = OLD_ENTRY.owner) {
    w.doc.tokens = [OLD_ENTRY.item]
    await w.reopen(async ({ tokens, owners }) => {
      await tokens.put(OLD_ENTRY.key, OLD_ENTRY.token)
      await owners.put(OLD_ENTRY.key, ownerRecord)
    })
  }
  for (const [part, record] of [['plain record', OLD_ENTRY.owner], ['record with a successor mark', { ...OLD_ENTRY.owner, succeededBy: OLD_ENTRY.succeededBy }]]) {
    row(ID.ep, `entry made before 1.5.0, ${part}`, 'its instance id is its owner id: its value is kept, another owner is refused, and a lost value renews the same entry', async (w) => {
      await upgraded(w, record)
      const entryKey = OLD_ENTRY.key
      assert.deepEqual(w.service.state(A, entryKey), STATE.enabled)
      await unchanged(w, () => openAs(w, { entryKey, values: [OLD_ENTRY.value] }), { ok: true, entryKey, value: OLD_ENTRY.value })
      await unchanged(w, () => openAs(w, { entryKey, values: [OLD_ENTRY.value], create: true }, B), REFUSED.notOwned)
      const { generation, label } = w.registry.get(entryKey)
      const renewed = await openAs(w, { entryKey })
      assert.deepEqual([w.matchKey(renewed.value), w.matchKey(OLD_ENTRY.value)], [entryKey, undefined])
      assert.deepEqual([w.registry.get(entryKey).generation, w.registry.get(entryKey).label], [generation, label])
      await w.reopen()
      assert.equal(w.matchKey(renewed.value), entryKey)
    })
  }
}
