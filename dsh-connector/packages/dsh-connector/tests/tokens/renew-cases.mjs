/**
 * `renew(entryKey)` in the token registry: a new value for an entry its owner still wants on (its one caller is
 * src/owned; the failed write and the entry's agent are ../owned). Level: integration over the real registry and DSH
 * storage (world.mjs).
 * - TOK-RENEW-ST-01 (State Transition): usable → renewed: the new value matches, the old one matches nothing, the entry
 *   (key, label, generation, marks) is unchanged and nothing is revoked, across a restart too; only the digest is kept.
 * - TOK-RENEW-DT-01 (Decision Table: why an entry is not usable): it rejects and nothing changes.
 */
import assert from 'node:assert/strict'
import { caseTest } from 'dsh-connector-test-helpers/cases'
import { FIXTURE, VALUE_PATTERN } from './constants.mjs'
import { leaksOf, worldFor } from './world.mjs'

const ID = Object.freeze({ st: 'TOK-RENEW-ST-01', dt: 'TOK-RENEW-DT-01' })
const matchKey = (world, value) => world.registry.match(value)?.entryKey

async function twoEntries(t, sdk) {
  const world = await worldFor(t, sdk)
  const made = await world.registry.create(FIXTURE.labelA, { hosted: true })
  const other = await world.registry.create(FIXTURE.labelB)
  return { world, made, other }
}
/** `renew` rejects; the entries and records are as before and `value` still answers `expected`. */
async function assertRefused(world, entryKey, value, expected) {
  const before = [world.registry.list(), world.records()]
  await assert.rejects(world.registry.renew(entryKey), TypeError)
  assert.deepEqual([world.registry.list(), world.records()], before)
  assert.equal(matchKey(world, value), expected)
}

export function registerRenewTokenCases(sdk) {
  const row = (id, part, title, fn) => caseTest(sdk, id, part, title, fn)
  row(ID.st, 'usable → renewed', 'a fresh generated value, returned once: it matches the same entry, the old value matches nothing; key, label, generation and hosted kept; no revocation; the other entry unchanged', async (t) => {
    const { world, made, other } = await twoEntries(t, sdk)
    const before = world.registry.list()
    const value = await world.registry.renew(made.entryKey)
    assert.match(value, VALUE_PATTERN)
    assert.notEqual(value, made.value)
    assert.deepEqual([matchKey(world, value), matchKey(world, made.value), matchKey(world, other.value)], [made.entryKey, undefined, other.entryKey])
    assert.deepEqual(world.registry.list(), before)
    assert.deepEqual(world.revocations, [])
    for (const secret of [value, made.value]) assert.deepEqual(leaksOf(world, secret), [])
  })
  row(ID.st, 'renewed → restart', 'after a connector restart the new value matches and the old one does not', async (t) => {
    const { world, made } = await twoEntries(t, sdk)
    const value = await world.registry.renew(made.entryKey)
    const next = await world.restart()
    assert.deepEqual(next.startResult, { ok: true })
    assert.deepEqual([matchKey(next, value), matchKey(next, made.value)], [made.entryKey, undefined])
  })
  row(ID.st, 'phone entry', 'an exposed (phone) entry stays one', async (t) => {
    const { world, other } = await twoEntries(t, sdk)
    await world.registry.expose(other.entryKey, other.value, () => false)
    const value = await world.registry.renew(other.entryKey)
    assert.equal(world.registry.match(value)?.phone, true)
    assert.equal((await world.restart()).registry.match(value)?.phone, true)
  })
  row(ID.st, 'renewed twice at once', 'two overlapping calls → two values, only the later one matches', async (t) => {
    const { world, made } = await twoEntries(t, sdk)
    const [first, second] = await Promise.all([world.registry.renew(made.entryKey), world.registry.renew(made.entryKey)])
    assert.deepEqual([matchKey(world, first), matchKey(world, second)], [undefined, made.entryKey])
  })
  row(ID.dt, '1 (switched off)', 'rejects; switched on again the old value still matches', async (t) => {
    const { world, made } = await twoEntries(t, sdk)
    const flip = (enabled) => world.save(world.doc.tokens.map((i) => (i.key === made.entryKey ? { ...i, enabled } : i)))
    await flip(false)
    await assertRefused(world, made.entryKey, made.value, undefined)
    await flip(true)
    assert.equal(matchKey(world, made.value), made.entryKey)
  })
  row(ID.dt, '2 (deleted)', 'rejects; the entry does not come back', async (t) => {
    const { world, made } = await twoEntries(t, sdk)
    await world.save(world.doc.tokens.filter((i) => i.key !== made.entryKey))
    await assertRefused(world, made.entryKey, made.value, undefined)
  })
  row(ID.dt, '3 (unknown key)', 'rejects', async (t) => {
    const { world, made } = await twoEntries(t, sdk)
    await assertRefused(world, FIXTURE.handKey, made.value, made.entryKey)
  })
  row(ID.dt, '4 (added by hand)', 'an item with no record (found at start) → rejects; it gets no value', async (t) => {
    const { world, made } = await twoEntries(t, sdk)
    world.doc.tokens = [...world.doc.tokens, { label: FIXTURE.handLabel, enabled: true, key: FIXTURE.handKey }]
    const next = await world.restart()
    await assertRefused(next, FIXTURE.handKey, made.value, made.entryKey)
  })
}
