/**
 * The hosted entry across installs and versions (README "The hosted token"; hosted.js and
 * hosted-record.js JSDoc; K3 tokens.d.ts): `hosted.json` outlives the child, so a reinstalled child
 * and an upgraded host open the same entry again and the agent keeps its id, name and sessions. Real
 * record file, real rules, real client and receiver, real locator (world.mjs entryWorld).
 *
 * Techniques: use case HENTRY-UC-01 (the upgrade from 1.4.0; BVA 1/3 listed entries); state
 * transitions HENTRY-ST-01 (reinstall × the entry's state), HENTRY-ST-02 (hosted.json cannot be
 * written); EP HENTRY-EP-01 (where a value may appear), HENTRY-EP-02 (no usable connector);
 * HOST-DT-02 (a deleted entry); RFI-F06 (only a definite answer to the binding counts).
 */
import assert from 'node:assert/strict'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { leakHits } from '@dsh-instance/test-helpers/scratch'
import { HOLDS, extraCredentialsKept, hostCopyName, seedExtraCredentials } from '../support/fakes.mjs'
import { ENTRY, FIXTURE, K3, LOG, RECORD } from './constants.mjs'
import { entryWorld } from './world.mjs'

const E123 = [ENTRY.e1, ENTRY.e2, ENTRY.e3]
const recordOf = (w, entries) => ({ format: RECORD.format, instanceId: w.instanceId, entries })
const boundTo = (entryKey, value, over = {}) => ({ url: FIXTURE.targetUrl, entryKey, value, ...over })
const copies = (keys) => keys.map(hostCopyName).sort()

eachSdk((sdk) => {
  // ===================================================================== HENTRY-UC-01: the upgrade from 1.4.0
  for (const [listed, place] of [[1, HOLDS.binding], [3, HOLDS.binding], [3, HOLDS.saved], [3, HOLDS.reference]]) {
    caseTest(sdk, 'HENTRY-UC-01', `${listed} listed, ${place}`, `a 1.4.0 hosted.json listing ${listed} (with runtime and succession), the child's value in the ${place} → the newest entry reused with that value; every listed entry's old copy deleted once`, async (t) => {
      const w = await entryWorld(t, sdk, { older: listed })
      const newest = E123[listed - 1]
      const value = w.tokens.valueOf(newest)
      w.credentials.hold(place, value)
      await w.start()
      assert.deepEqual([w.lastOpen().owner, w.lastOpen().entryKey, w.lastOpen().values], [FIXTURE.instanceId, newest, [value]])
      assert.deepEqual([w.created(), w.tokens.calls.renewed], [0, []])
      assert.deepEqual(w.credentials.binding(), boundTo(newest, value))
      assert.equal(w.hostCredentials.records.size, 0)
      await w.start()
      await w.restartHost()
      assert.deepEqual([...w.hostCredentials.deleted].sort(), copies(E123.slice(0, listed)))
      assert.equal(w.locator.agentEntry(), newest)
      assert.deepEqual(w.warnings, [])
    })
  }
  caseTest(sdk, 'HENTRY-UC-01', 'reinstalled', 'a 1.4.0 hosted.json and a child that holds nothing → the newest entry with a new value and its agent id', async (t) => {
    const w = await entryWorld(t, sdk, { older: 3 })
    w.tokens.pair(ENTRY.e3, FIXTURE.agentId)
    await w.start()
    assert.deepEqual([w.created(), w.tokens.calls.renewed], [0, [ENTRY.e3]])
    assert.deepEqual(w.credentials.binding(), boundTo(ENTRY.e3, w.tokens.valueOf(ENTRY.e3), { agentId: FIXTURE.agentId }))
    assert.equal(w.hostCredentials.records.size, 0)
  })
  caseTest(sdk, 'HENTRY-UC-01', 'newest deleted', 'a 1.4.0 hosted.json whose newest entry the owner deleted → a start makes nothing (the notice), an older entry is never taken instead; Reconnect makes one, and the file lists it alone', async (t) => {
    const w = await entryWorld(t, sdk, { older: 3 })
    w.credentials.hold(HOLDS.saved, w.tokens.valueOf(ENTRY.e3))
    w.tokens.setState(ENTRY.e3, K3.entry.deleted)
    await w.start()
    assert.deepEqual([w.created(), w.bindings(), w.hosted.notice()], [0, [], K3.deletedNotice])
    assert.deepEqual(await w.reconnect(), K3.paired)
    assert.equal(w.credentials.binding().entryKey, ENTRY.e4)
    assert.deepEqual(w.onDisk(), recordOf(w, [ENTRY.e4]))
    assert.equal(w.hostCredentials.records.size, 0)
    assert.equal(w.hosted.notice(), null)
  })
  for (const [part, title, fail, code] of [
    ['delete fails', 'cannot be deleted', (w) => w, 'DSHI_TEST_READ_ONLY'],
    ['read fails', 'cannot be read', (w) => {
      const read = w.hostCredentials.readRecord
      w.hostCredentials.readRecord = async (name) => { if (w.hostCredentials.refused.has(name)) throw new Error('fbtest unreadable'); return read(name) }
    }, 'operation-failed'],
  ]) {
    caseTest(sdk, 'HENTRY-UC-01', part, `the oldest entry's copy ${title} → a warn with the code; the other copies are deleted and the child is bound; the next start deletes it`, async (t) => {
      const w = await entryWorld(t, sdk, { older: 3, failing: [ENTRY.e1] })
      fail(w)
      w.credentials.hold(HOLDS.saved, w.tokens.valueOf(ENTRY.e3))
      await w.start()
      assert.equal(w.credentials.binding().entryKey, ENTRY.e3)
      assert.deepEqual([...w.hostCredentials.records.keys()], copies([ENTRY.e1]))
      assert.deepEqual(w.warnings, [[LOG.oldCopy, code]])
      w.hostCredentials.refused.clear()
      await w.restartHost()
      assert.equal(w.hostCredentials.records.size, 0)
    })
  }

  // ===================================================================== HENTRY-ST-01: a reinstall
  caseTest(sdk, 'HENTRY-ST-01', 'enabled', 'reinstall (a fresh child, the same hosted.json) → open with the entry key, no values and create; the same entry with a new value and its agent id; again at a second reinstall', async (t) => {
    const w = await entryWorld(t, sdk)
    await w.start()
    w.tokens.pair(ENTRY.e1, FIXTURE.agentId)
    for (const n of [2, 3]) {
      await w.reinstall()
      const { label, ...request } = w.lastOpen()
      assert.deepEqual(request, { owner: w.instanceId, entryKey: ENTRY.e1, values: [], create: true })
      assert.deepEqual(w.credentials.binding(), boundTo(ENTRY.e1, FIXTURE.planted + n, { agentId: FIXTURE.agentId }))
    }
    assert.equal(w.created(), 1)
    assert.deepEqual(w.onDisk(), recordOf(w, [ENTRY.e1]))
    assert.equal(w.locator.agentEntry(), ENTRY.e1)
  })
  caseTest(sdk, 'HENTRY-ST-01', 'disabled', 'reinstall while the entry is off → refused, nothing bound, token-refused; Reconnect hosted-entry-disabled; switched on again, the next start binds the same entry', async (t) => {
    const w = await entryWorld(t, sdk)
    await w.start()
    w.tokens.setState(ENTRY.e1, K3.entry.disabled)
    await w.reinstall()
    assert.equal(w.credentials.binding(), undefined)
    assert.equal(w.locator.targetStatus().state, 'token-refused')
    assert.deepEqual(await w.reconnect(), K3.disabled)
    assert.deepEqual([w.created(), w.bindings().length], [1, 1])
    w.tokens.setState(ENTRY.e1, K3.entry.enabled)
    await w.start()
    assert.equal(w.credentials.binding().entryKey, ENTRY.e1)
    assert.equal(w.created(), 1)
  })
  caseTest(sdk, 'HENTRY-ST-01', 'deleted', 'reinstall after the owner deleted the entry → one new entry, bound and recorded alone; no notice', async (t) => {
    const w = await entryWorld(t, sdk)
    await w.start()
    w.tokens.setState(ENTRY.e1, K3.entry.deleted)
    await w.reinstall()
    assert.equal(w.created(), 2)
    assert.equal(w.credentials.binding().entryKey, ENTRY.e2)
    assert.deepEqual(w.onDisk(), recordOf(w, [ENTRY.e2]))
    assert.equal(w.hosted.notice(), null)
  })
  caseTest(sdk, 'MULTI-2', 'host ST reinstall with extra credentials', 'reinstall opens the actual parent entry again while extra target credentials remain isolated', async (t) => {
    const w = await entryWorld(t, sdk)
    await w.start()
    // A reinstall whose new child already holds additional targets' credentials, but no parent one.
    w.credentials.wipe()
    seedExtraCredentials(w.credentials)
    await w.restartHost()
    assert.deepEqual([w.lastOpen().values, w.lastOpen().create], [[], true])
    assert.equal(w.created(), 1)
    assert.equal(w.credentials.binding().entryKey, ENTRY.e1)
    assert.ok(extraCredentialsKept(w.credentials))
  })
  caseTest(sdk, 'HOST-DT-02', 4, 'user delete + Retry: neither the start nor Retry creates a token (R-HOST-10)', async (t) => {
    const w = await entryWorld(t, sdk)
    await w.start()
    w.tokens.setState(ENTRY.e1, K3.entry.deleted)
    await w.restartHost()
    await w.retry()
    assert.equal(w.created(), 1, 'Retry or the restart created a token')
    assert.equal(w.hosted.notice(), K3.deletedNotice)
    assert.deepEqual(w.onDisk(), recordOf(w, [ENTRY.e1]))
  })
  caseTest(sdk, 'HOST-DT-02', '4 (Reconnect)', 'user delete + Retry + Reconnect: a new entry, recorded in place of the deleted one', async (t) => {
    const w = await entryWorld(t, sdk)
    await w.start()
    w.tokens.setState(ENTRY.e1, K3.entry.deleted)
    await w.retry()
    assert.deepEqual(await w.reconnect(), K3.paired)
    assert.deepEqual(w.onDisk(), recordOf(w, [ENTRY.e2]))
    assert.equal(w.created(), 2)
  })

  // ===================================================================== HENTRY-ST-02: hosted.json cannot be written
  caseTest(sdk, 'HENTRY-ST-02', 1, 'write fails at the first start → the child is bound, agentEntry gives the key, hosted.json lists none; the next start writes it', async (t) => {
    const w = await entryWorld(t, sdk)
    w.breakWrites()
    await w.start()
    assert.equal(w.credentials.binding().entryKey, ENTRY.e1)
    assert.equal(w.locator.agentEntry(), ENTRY.e1)
    assert.deepEqual(w.onDisk(), recordOf(w, []))
    assert.deepEqual(w.warnings, [[LOG.recordWrite, FIXTURE.writeFailure]])
    w.mendWrites()
    await w.start()
    assert.deepEqual(w.onDisk(), recordOf(w, [ENTRY.e1]))
    assert.equal(w.created(), 1)
  })
  caseTest(sdk, 'HENTRY-ST-02', 2, "the host restarts before the key was ever written → the child's value finds the same entry; recorded; nothing new", async (t) => {
    const w = await entryWorld(t, sdk)
    w.breakWrites()
    await w.start()
    w.mendWrites()
    await w.restartHost()
    assert.deepEqual([w.lastOpen().entryKey, w.lastOpen().values], [undefined, w.tokens.values()])
    assert.equal(w.created(), 1)
    assert.deepEqual(w.onDisk(), recordOf(w, [ENTRY.e1]))
  })

  // ===================================================================== HENTRY-EP-01: the token value
  caseTest(sdk, 'HENTRY-EP-01', 1, 'through an upgrade, a refused delete, a failed write, a reinstall, a deletion and a Reconnect: no value in hosted.json, the log, the notice or the answers', async (t) => {
    const w = await entryWorld(t, sdk, { older: 3, failing: [ENTRY.e1] })
    const answers = []
    await w.start()
    await w.reinstall()
    w.tokens.setState(ENTRY.e3, K3.entry.deleted)
    w.breakWrites()
    await w.start()
    answers.push(await w.reconnect())
    w.credentials.failWrite = true
    w.tokens.setState(ENTRY.e4, K3.entry.deleted)
    answers.push(await w.reconnect())
    assert.ok(w.tokens.values().length > 4)
    const places = { record: w.fileText(), warnings: JSON.stringify(w.warnings), notice: JSON.stringify(w.hosted.notice()), answers: JSON.stringify(answers), agentEntry: w.locator.agentEntry() }
    assert.deepEqual(leakHits(w.tokens.values(), { places }), [])
  })

  // ===================================================================== HENTRY-EP-02: no usable connector
  for (const [part, connector] of [['none', false], ['apiVersion 1', { apiVersion: K3.olderApiVersion }]]) {
    caseTest(sdk, 'HENTRY-EP-02', part, `${part === 'none' ? 'no connector' : 'a connector of apiVersion 1'}: start, restart and Reconnect do not throw; connector-missing; nothing bound or recorded`, async (t) => {
      const w = await entryWorld(t, sdk, { tokens: connector })
      await w.start()
      await w.start()
      assert.deepEqual(await w.reconnect(), K3.connectorMissing)
      assert.deepEqual(w.onDisk(), recordOf(w, []))
      assert.deepEqual([w.bindings(), w.tokens?.calls.opened ?? []], [[], []])
    })
  }

  // ===================================================================== RFI-F06: only a definite answer to the binding counts
  for (const [part, title, play] of [
    ['unanswered', 'the wire closes while the store write hangs (no answer)', (w) => {
      w.credentials.modifyRecord = async () => { w.wires.at(-1).lose(); await new Promise(() => {}) }
    }],
    ['refused', 'the child answers its own refusal', (w) => { w.credentials.failWrite = true }],
  ]) {
    caseTest(sdk, 'RFI-F06', part, `F06 E1 deleted, the replacement's binding: ${title} → ${K3.unwritable.code}; the child keeps its old binding; E2 stays recorded for the next start`, async (t) => {
      const w = await entryWorld(t, sdk)
      await w.start()
      w.tokens.setState(ENTRY.e1, K3.entry.deleted)
      const modify = w.credentials.modifyRecord
      play(w)
      assert.deepEqual(await w.reconnect(), K3.unwritable)
      assert.equal(w.credentials.binding().entryKey, ENTRY.e1)
      assert.deepEqual(w.onDisk(), recordOf(w, [ENTRY.e2]))
      Object.assign(w.credentials, { modifyRecord: modify, failWrite: false })
      await w.restartHost()
      assert.equal(w.credentials.binding().entryKey, ENTRY.e2)
      assert.equal(w.created(), 2)
    })
  }
})
