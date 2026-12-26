/**
 * One connector-side DSH for the owned-token cases: the real owned-token service over the real token registry, pair
 * store and mailbox, on DSH's own storage of the SDK under test in a throwaway directory.
 *
 * Faked: the settings document and its writer (K1d SettingsWriter: a save resolves after the registry's sync of it),
 * the logger, the listen streams (`presence`), and the revocation of a deleted entry, which here only frees its pair,
 * and only once `revocation.gate` resolves. `seam.fail({domain, table, op})` makes chosen storage writes reject.
 * `reopen(edit)` is a connector restart over the same files and document; `edit({tokens, owners})` writes stored records
 * while it is down.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { SUBJECT as PAIRS } from '../pairs/constants.mjs'
import { storageContext } from '../pairs/subject.mjs'
import { SUBJECT as ROUTING } from '../routing/constants.mjs'
import { FakePresence, fakeClock, recordingLogger } from '../routing/fakes.mjs'
import { moduleOf, storageSeam } from '../routing/review-x-cases.mjs'
import { SUBJECT as TOKENS } from '../tokens/constants.mjs'
import { FIXTURE, SUBJECT, TABLE } from './constants.mjs'

export const ownedModule = (sdk) => moduleOf(sdk, SUBJECT.entry, [SUBJECT.open, SUBJECT.create])
const modules = (sdk) => Promise.all([
  ownedModule(sdk),
  moduleOf(sdk, TOKENS.entry, [TOKENS.factory]),
  moduleOf(sdk, PAIRS.entry, [PAIRS.open]),
  moduleOf(sdk, ROUTING.mailboxEntry, [ROUTING.mailboxOpen, ROUTING.mailboxCreate]),
])

/** The K1d SettingsWriter over `doc`: calls run in order; a save that the sync refuses leaves the previous list. */
function fakeWriter(doc, apply) {
  let chain = Promise.resolve()
  const save = (next) => {
    const run = chain.then(async () => {
      const previous = doc.tokens
      doc.tokens = next(previous)
      const result = await apply(doc.tokens).catch((error) => { doc.tokens = previous; throw error })
      if (result.ok !== true) { doc.tokens = previous; throw new Error(FIXTURE.refusedSave) }
    })
    chain = run.catch(() => {})
    return run
  }
  return {
    addToken: (item) => save((list) => [...list, item]),
    removeToken: (entryKey) => save((list) => list.filter((item) => item.key !== entryKey)),
  }
}

export async function ownedWorld(t, sdk) {
  const [owned, tokens, pairsModule, mailboxModule] = await modules(sdk)
  const root = await mkdtemp(path.join(fs.realpathSync(os.tmpdir()), FIXTURE.tempPrefix))
  const doc = { tokens: [] }
  const logger = recordingLogger()
  const presence = new FakePresence()
  const clock = fakeClock()
  const revocation = { gate: Promise.resolve(), waited: [] }
  let open

  /** Writes records straight into the two stores while the connector is down, as an earlier one left them. */
  async function stage(edit) {
    const { ctx, helpers } = await storageContext(sdk, root)
    const domains = await Promise.all(Object.values(TABLE).map(({ domain, table, version }) => ctx.storageDomain.open(helpers.defineDomain({
      name: domain, version, layout: 'per-record', tables: { [table]: helpers.domainTable({ parse: (value) => value }) },
    }))))
    const [tokenTable, ownerTable] = domains.map((domain, i) => domain.table(Object.values(TABLE)[i].table))
    await edit({ tokens: tokenTable, owners: ownerTable })
    for (const domain of domains) await domain.close()
    await ctx.fiber.dispose()
  }
  async function start() {
    const { ctx, helpers } = await storageContext(sdk, root)
    const seam = storageSeam(ctx)
    const o = { ctx, seam, freed: new Map(), revocations: [] }
    o.store = await owned[SUBJECT.open](ctx, helpers)
    o.pairs = await pairsModule[PAIRS.open](ctx, helpers, {})
    o.box = await mailboxModule[ROUTING.mailboxOpen](ctx, helpers)
    o.mailbox = mailboxModule[ROUTING.mailboxCreate]({ tables: o.box.tables, hints: { resourceUpdated() {} }, now: clock.now })
    o.writer = fakeWriter(doc, (list) => o.registry.apply(list))
    o.registry = await tokens[TOKENS.factory]({ ctx, logger, settings: o.writer })
    o.registry.onRevoked((entryKey, kind) => {
      o.revocations.push({ entryKey, kind })
      if (kind === 'deleted') o.freed.set(entryKey, revocation.gate.then(() => o.pairs.store.remove(entryKey)))
    })
    assert.deepEqual(await o.registry.apply(doc.tokens, tokens[TOKENS.syncReason].start), { ok: true })
    const made = owned[SUBJECT.create]({
      table: o.store.table, tokens: o.registry, pairs: o.pairs.store, presence, writer: o.writer, logger,
      waitForRevocation: async (entryKey) => { revocation.waited.push(entryKey); await o.freed.get(entryKey) },
    })
    return Object.assign(o, made)
  }
  async function stop() {
    if (open === undefined) return
    const o = open
    open = undefined
    await o.close()
    await o.store.close()
    await o.box.close()
    await o.registry.close()
    await o.pairs.close()
    await o.ctx.fiber.dispose()
  }
  t.after(async () => {
    await stop()
    // Guard the one recursive delete: only the directory this helper made under the OS temp dir.
    assert.ok(path.dirname(root) === fs.realpathSync(os.tmpdir()) && path.basename(root).startsWith(FIXTURE.tempPrefix), 'refusing to remove ' + root)
    await rm(root, { recursive: true, force: true })
  })
  open = await start()

  return {
    doc, logger, presence, revocation,
    get service() { return open.service },
    get registry() { return open.registry },
    get pairs() { return open.pairs.store },
    get mailbox() { return open.mailbox },
    get seam() { return open.seam },
    get revocations() { return open.revocations },
    async reopen(edit) {
      await stop()
      if (edit !== undefined) await stage(edit)
      open = await start()
    },
    /** The user's save of the token list. */
    save: async (list) => { doc.tokens = list; return open.registry.apply(list) },
    /** `pair` on `entryKey` as the plugin's agent. */
    async pair(entryKey, id = FIXTURE.agentId) {
      assert.equal((await open.pairs.store.pair(entryKey, id, FIXTURE.agentName, clock.now())).ok, true, 'harness: pair refused')
      return open.pairs.store.pairOf(entryKey)
    },
    /** Everything `open` can change: the document, the entries, the stored records and the pairs. */
    snapshot: () => structuredClone([doc.tokens, open.registry.list(), open.seam.records(TABLE.tokens), open.seam.records(TABLE.owners), open.pairs.store.list()]),
    matchKey: (value) => open.registry.match(value)?.entryKey,
  }
}
