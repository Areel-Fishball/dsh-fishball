/**
 * What a saved item may hold beside `{label, enabled, key}`, and a label rename, in the token registry. Level:
 * integration over the real registry and DSH storage (world.mjs).
 * - LABEL-RENAME-DT-01, the label pencil (the owner, 2026-12-10), Decision Table (enabled on / off): the label changes
 *   and nothing else does: enabled and generation kept, no revocation, the value still matches when enabled (a rename
 *   is not a revocation, so the pair stays).
 * - TOK-OLD-ITEM-EP-01, Equivalence Partitioning over the fields an item saved before 1.5.0 can hold for a sidebar
 *   (`sidebar`, `displayName`): unread, so the entry works as one without them and no registry answer names them.
 */
import assert from 'node:assert/strict'
import { caseTest } from 'dsh-connector-test-helpers/cases'
import { FIXTURE } from './constants.mjs'
import { answersOf, worldFor } from './world.mjs'

const ID = Object.freeze({ rename: 'LABEL-RENAME-DT-01', oldItem: 'TOK-OLD-ITEM-EP-01' })
/** Fixture names (not product values). */
const NAME = Object.freeze({ name: 'Scout', label: 'Studio' })
const patched = (list, key, patch) => list.map((i) => (i.key === key ? { ...i, ...patch } : i))

export function registerRenameTokenCases(sdk) {
  const row = (id, part, title, fn) => caseTest(sdk, id, part, title, fn)
  for (const [rule, enabled] of [[1, true], [3, false]]) {
    row(ID.rename, 'rule ' + rule, `${enabled ? 'enabled' : 'disabled'}: a label rename changes the label only: enabled and generation kept, no revocation, ${enabled ? 'the value still matches' : 'the value still matches nothing'}; the other entry unchanged`, async (t) => {
      const world = await worldFor(t, sdk)
      const made = await world.registry.create(FIXTURE.labelA)
      const other = await world.registry.create(FIXTURE.labelB)
      assert.deepEqual(await world.save(patched(world.doc.tokens, made.entryKey, { enabled })), { ok: true })
      const before = world.registry.get(made.entryKey)
      const revoked = world.revocations.length
      assert.deepEqual(await world.save(patched(world.doc.tokens, made.entryKey, { label: NAME.label })), { ok: true })
      const entry = world.registry.get(made.entryKey)
      assert.equal(entry.label, NAME.label)
      assert.deepEqual([entry.enabled, entry.generation], [enabled, before.generation], 'a rename changed enabled or generation')
      assert.deepEqual(world.revocations.slice(revoked), [], 'a rename revoked')
      assert.equal(world.registry.match(made.value)?.entryKey, enabled ? made.entryKey : undefined)
      assert.deepEqual([world.registry.get(other.entryKey).label, world.registry.match(other.value)?.entryKey], [FIXTURE.labelB, other.entryKey], 'the other entry changed')
    })
  }
  for (const [part, fields] of [
    ['displayName', { displayName: NAME.name }],
    ['sidebar off', { sidebar: false }],
    ['both', { sidebar: true, displayName: NAME.name }],
  ]) {
    row(ID.oldItem, part, `an item holding ${JSON.stringify(fields)}, saved, then a restart → accepted; the entry is as one without them, its value matches, no answer names them, no revocation`, async (t) => {
      const world = await worldFor(t, sdk)
      const made = await world.registry.create(FIXTURE.labelA)
      const before = world.registry.get(made.entryKey)
      assert.deepEqual(await world.save(patched(world.doc.tokens, made.entryKey, fields)), { ok: true })
      assert.deepEqual(world.revocations, [])
      const next = await world.restart()
      assert.deepEqual(next.startResult, { ok: true })
      assert.deepEqual(next.registry.get(made.entryKey), before)
      assert.equal(next.registry.match(made.value)?.entryKey, made.entryKey)
      for (const field of Object.keys(fields)) assert.ok(!answersOf(next).includes(field), `an answer names ${field}`)
    })
  }
}
