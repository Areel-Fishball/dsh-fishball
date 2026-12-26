/**
 * The hosted token's rules (README "The hosted token"; hosted.js JSDoc; R1, R6 = B, R11, Q-B1/Q-B3,
 * MULTI-2 §3.3): when the instance opens its entry in the connector and hands the value to the child,
 * what the locator reports as the target status, and where the value may appear.
 * Real createHostedToken + createChildLocator + the real credential client and receiver over an
 * in-memory wire; fake connector, child store and lifecycle (worlds.mjs hostedWorld).
 *
 * Techniques: use cases HOST-UC-01/02/04/05; EP HOST-EP-02 (where the value may appear); state
 * transitions HOST-ST-03 (the value's lifecycle); decision tables HOST-DT-01 (does it make an entry?),
 * HOST-DT-targetStatus, HOST-DT-reconnect; MULTI-2 rows (extra targets' credentials).
 */
import assert from 'node:assert/strict'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { parseJson as parseFrame, textOf } from '@dsh-instance/test-helpers/json'
import { leakHits } from '@dsh-instance/test-helpers/scratch'
import { until } from '@dsh-instance/test-helpers/wait'
import { HOLDS, extraCredentialsOf, plantedExtraCredentials, seedExtraCredentials } from '../support/fakes.mjs'
import { FIXTURE, GRANT, IMPORT, K3, NOTICE, RECONNECT, RECORD, ROW, TARGET } from './constants.mjs'
import { PARENT_URL, hostedWorld, recordFile } from './worlds.mjs'
import fs from 'node:fs'

const entry = (n) => FIXTURE.entryPrefix + n
const refused = (code) => ({ ok: false, code })
/** The binding of entry 1 with the first value, as the child stores it. */
const firstBinding = (w) => ({ url: PARENT_URL, entryKey: entry(1), value: w.tokens.values()[0] })

eachSdk((sdk) => {
  // ============================================================ HOST-UC-01: first hosted start
  caseTest(sdk, 'HOST-UC-01', 'main 2–3', 'the child holds no value (connector usable) → one open for this instance that may make an entry; its value is bound once on the wire', async (t) => {
    const w = await hostedWorld(t, sdk)
    await w.hosted.firstStart()
    assert.deepEqual(w.tokens.calls.opened, [{ owner: FIXTURE.instanceId, label: FIXTURE.label, entryKey: undefined, values: [], create: true }])
    assert.deepEqual(w.tokens.calls.created, [FIXTURE.instanceId])
    assert.deepEqual(w.bindings().map(({ id, op, ...binding }) => binding), [firstBinding(w)])
  })
  caseTest(sdk, 'HOST-UC-01', 'main 3', 'the child-side receiver writes exactly the binding record {url, entryKey, value} and nothing else', async (t) => {
    const w = await hostedWorld(t, sdk)
    await w.hosted.firstStart()
    assert.deepEqual(w.credentials.calls.written, [[IMPORT.bindingRecord, { kind: GRANT, payload: firstBinding(w) }]])
    assert.deepEqual(w.credentials.calls.other, [])
  })
  caseTest(sdk, 'HOST-UC-01', 'main 2', 'the child reads only the three places of the reserved parent: the binding, the saved record and DSH_AGENT_TOKEN', async (t) => {
    const w = await hostedWorld(t, sdk)
    await w.hosted.firstStart()
    assert.deepEqual([...w.credentials.calls.read].sort(), [IMPORT.bindingRecord, IMPORT.savedRecord].sort())
    assert.deepEqual(w.credentials.calls.resolve, [IMPORT.credentialRef])
  })
  caseTest(sdk, 'HOST-UC-01', 'main 2', 'the entry key is recorded before the child stores the value (a crash in between reopens this entry)', async (t) => {
    const w = await hostedWorld(t, sdk)
    await w.hosted.firstStart()
    assert.equal(w.record.entryKey(), entry(1))
    assert.deepEqual(w.order, ['record-set', 'child-bind'])
  })
  caseTest(sdk, 'HOST-UC-01', 'main 6', 'after the first start the locator reports target status connected (last entry enabled)', async (t) => {
    const w = await hostedWorld(t, sdk)
    await w.hosted.firstStart()
    assert.deepEqual(w.locator.targetStatus(), TARGET.connected)
  })
  caseTest(sdk, 'HOST-UC-01', 'main 2 record', 'the record file is <mainHome>/fishball/hosted.json, mode 0600, {format: 1, instanceId, entries: [key]}, with no token value', async (t) => {
    const w = await hostedWorld(t, sdk, { record: 'file' })
    await w.hosted.firstStart()
    const file = recordFile(w.mainHome)
    assert.equal(fs.statSync(file).mode & 0o777, RECORD.mode)
    const json = JSON.parse(fs.readFileSync(file, 'utf8'))
    assert.equal(typeof json.instanceId, 'string')
    assert.deepEqual(json, { format: RECORD.format, instanceId: json.instanceId, entries: [entry(1)] })
    assert.deepEqual(w.tokens.calls.created, [json.instanceId])
    assert.deepEqual(leakHits(w.tokens.values(), { places: { record: fs.readFileSync(file, 'utf8') } }), [])
  })

  // ============================================================ HOST-UC-02: restarts and reconnects make nothing
  for (const [part, title, act, written] of [
    ['main restart', 'a child restart (new wire, the binding present)', (w) => w.restart(), 1],
    ['main core-saved', "a restart of a child that holds the value only as an earlier version saved it", async (w) => { w.credentials.coreSaves(); await w.restart() }, 2],
    ['A1', 'a host DSH restart (a new wire again)', (w) => w.restart(), 1],
    ['main link', 'a reconnect of the link (the wire drops and comes back, the binding present)', async (w) => { w.wire.lose(); await w.restart() }, 1],
    ['main retry', 'Retry while the child is ready', (w) => w.locator.retry(), 1],
  ]) {
    caseTest(sdk, 'HOST-UC-02', part, `${title} → no new entry and no new value; ${written === 1 ? 'the child writes nothing again' : 'the same value becomes the binding'}`, async (t) => {
      const w = await hostedWorld(t, sdk)
      await w.hosted.firstStart()
      await act(w)
      assert.equal(w.tokens.calls.created.length, 1)
      assert.equal(w.tokens.values().length, 1)
      assert.equal(w.credentials.calls.written.length, written)
      assert.deepEqual(w.credentials.binding(), firstBinding(w))
    })
  }
  caseTest(sdk, 'HOST-UC-02', 'post', 'after three restarts the record holds exactly the one entry it had', async (t) => {
    const w = await hostedWorld(t, sdk)
    await w.hosted.firstStart()
    for (let i = 0; i < 3; i++) await w.restart()
    assert.equal(w.record.entryKey(), entry(1))
    assert.deepEqual(w.record.written, [entry(1)])
  })

  // ============================================================ HOST-UC-04: the user disables or deletes the entry
  caseTest(sdk, 'HOST-UC-04', 'main disabled', 'disabled → targetStatus token-refused / token-revoked; a restart and a Retry create no replacement', async (t) => {
    const w = await hostedWorld(t, sdk)
    await w.hosted.firstStart()
    w.tokens.setState(entry(1), K3.entry.disabled)
    assert.deepEqual(w.locator.targetStatus(), TARGET.revoked)
    await w.restart()
    await w.locator.retry()
    assert.equal(w.tokens.calls.created.length, 1)
    assert.equal(w.bindings().length, 1, 'a switched-off entry was bound')
  })
  caseTest(sdk, 'HOST-UC-04', 'main disabled reinstall', 'disabled → a reinstall opens the same entry, is refused, binds nothing and makes no replacement', async (t) => {
    const w = await hostedWorld(t, sdk)
    await w.hosted.firstStart()
    w.tokens.setState(entry(1), K3.entry.disabled)
    await w.reinstall()
    assert.deepEqual(w.tokens.calls.opened.at(-1), { owner: FIXTURE.instanceId, label: FIXTURE.label, entryKey: entry(1), values: [], create: true })
    assert.deepEqual([w.tokens.calls.created.length, w.tokens.values().length, w.bindings().length], [1, 1, 1])
    assert.deepEqual(w.locator.targetStatus(), TARGET.revoked)
    assert.deepEqual(await w.locator.reconnect(), refused(RECONNECT.disabled))
    assert.equal(w.credentials.binding(), undefined)
  })
  caseTest(sdk, 'HOST-UC-04', 'main re-enabled', 'disabled then re-enabled → connected again with the same entry (no replacement)', async (t) => {
    const w = await hostedWorld(t, sdk)
    await w.hosted.firstStart()
    w.tokens.setState(entry(1), K3.entry.disabled)
    await w.locator.retry()
    w.tokens.setState(entry(1), K3.entry.enabled)
    assert.deepEqual(w.locator.targetStatus(), TARGET.connected)
    assert.equal(w.record.entryKey(), entry(1))
  })
  caseTest(sdk, 'HOST-UC-04', 'A1 deleted', 'deleted → a start of a child that still holds a value makes nothing and leaves the notice hosted-entry-deleted; Retry makes none either (R6 = B)', async (t) => {
    const w = await hostedWorld(t, sdk)
    await w.hosted.firstStart()
    w.tokens.setState(entry(1), K3.entry.deleted)
    const changes = w.changes
    await w.restart()
    assert.equal(w.tokens.calls.opened.at(-1).create, false)
    assert.equal(w.tokens.calls.created.length, 1)
    assert.equal(w.hosted.notice(), NOTICE)
    assert.ok(w.changes > changes, 'the notice was not announced')
    await w.locator.retry()
    assert.equal(w.tokens.calls.created.length, 1)
    assert.equal(w.hosted.notice(), NOTICE)
    assert.equal(w.bindings().length, 1)
  })
  caseTest(sdk, 'HOST-UC-04', 'A1 deleted reinstall', 'deleted → a reinstall (a child that holds nothing) makes one new entry and binds it; no notice', async (t) => {
    const w = await hostedWorld(t, sdk)
    await w.hosted.firstStart()
    w.tokens.setState(entry(1), K3.entry.deleted)
    await w.reinstall()
    assert.equal(w.tokens.calls.created.length, 2)
    assert.equal(w.record.entryKey(), entry(2))
    assert.equal(w.credentials.binding().entryKey, entry(2))
    assert.equal(w.hosted.notice(), null)
  })
  caseTest(sdk, 'HOST-UC-04', 'A1 reconnect', 'after a delete, Reconnect creates exactly one new entry and binds it once; the notice clears; connected', async (t) => {
    const w = await hostedWorld(t, sdk)
    await w.hosted.firstStart()
    w.tokens.setState(entry(1), K3.entry.deleted)
    await w.locator.retry()
    assert.deepEqual(await w.locator.reconnect(), { ok: true, outcome: RECONNECT.paired })
    assert.equal(w.tokens.calls.created.length, 2)
    assert.equal(w.bindings().length, 2)
    assert.equal(w.hosted.notice(), null)
    assert.deepEqual(w.locator.targetStatus(), TARGET.connected)
  })

  // ============================================================ HOST-UC-05 (MULTI-2): no remote override
  caseTest(sdk, 'HOST-UC-05', 'post (MULTI-2)', 'an extra remoteTarget dependency cannot suppress actual-parent first-start provisioning', async (t) => {
    const w = await hostedWorld(t, sdk, { remote: FIXTURE.remote })
    await w.hosted.firstStart()
    assert.deepEqual(w.tokens.calls.created, [FIXTURE.instanceId])
    assert.deepEqual(w.bindings().map((frame) => frame.url), [PARENT_URL])
  })
  caseTest(sdk, 'HOST-UC-05', 'E1 (MULTI-2)', 'an extra remoteTarget dependency cannot replace the reserved parent target status', async (t) => {
    const w = await hostedWorld(t, sdk, { remote: FIXTURE.remote })
    assert.deepEqual(w.locator.targetStatus(), TARGET.unset)
    await w.hosted.firstStart()
    assert.deepEqual(w.locator.targetStatus(), TARGET.connected)
  })
  caseTest(sdk, 'HOST-UC-05', 'main (MULTI-2)', 'Reconnect always provisions the actual parent; no target-remote refusal exists', async (t) => {
    const w = await hostedWorld(t, sdk, { remote: FIXTURE.remote })
    assert.equal((await w.locator.reconnect()).ok, true)
    assert.deepEqual(w.tokens.calls.created, [FIXTURE.instanceId])
    assert.deepEqual(w.bindings().map((frame) => frame.url), [PARENT_URL])
  })

  // ============================================================ HOST-EP-02 (R1): where the hosted value may appear
  caseTest(sdk, 'HOST-EP-02', '1, 7', 'the value is in the child credential store and in one bind frame on the channel, nowhere else on the wire', async (t) => {
    const w = await hostedWorld(t, sdk, { record: 'file' })
    await w.hosted.firstStart()
    const value = w.tokens.values()[0]
    assert.equal(w.credentials.binding().value, value)
    const carrying = w.frames().filter((f) => f.text.includes(value))
    assert.deepEqual(carrying.map((f) => [f.dir, parseFrame(f.text)?.op]), [['toChild', IMPORT.ops.bind]])
  })
  caseTest(sdk, 'HOST-EP-02', 3, "never in the hosted record, the host's files, the log, the locator's answers, the notice or the child's replies to a binding", async (t) => {
    const w = await hostedWorld(t, sdk, { record: 'file' })
    await w.hosted.firstStart()
    await w.restart()
    w.tokens.setState(entry(1), K3.entry.deleted)
    await w.restart()
    await w.locator.retry()
    w.credentials.failWrite = true
    const refusedAnswer = await w.locator.reconnect()
    await w.restart()
    w.credentials.failWrite = false
    const answer = await w.locator.reconnect()
    const bound = new Set(w.bindings().map((frame) => frame.id))
    const places = {
      status: textOf(w.locator.status()), target: textOf(w.locator.targetStatus()), notice: textOf(w.hosted.notice()),
      agentEntry: textOf(w.locator.agentEntry()), reconnect: textOf([refusedAnswer, answer]), log: textOf(w.warnings),
      replies: w.wires.flatMap((x) => x.frames.toHost).filter((text) => bound.has(parseFrame(text)?.id)).join('\n'),
    }
    assert.ok(w.warnings.length > 0, 'nothing was logged')
    assert.ok(places.replies !== '')
    assert.deepEqual(leakHits(w.tokens.values(), { places, dirs: [w.mainHome] }), [])
  })

  // ============================================================ HOST-ST-03: the hosted value's lifecycle
  caseTest(sdk, 'HOST-ST-03', 1, 'none → first start → bound once; the child store holds it', async (t) => {
    const w = await hostedWorld(t, sdk)
    await w.hosted.firstStart()
    assert.equal(w.credentials.binding().value, w.tokens.values()[0])
    assert.equal(w.bindings().length, 1)
  })
  caseTest(sdk, 'HOST-ST-03', 2, 'bound → a child of an earlier version (the saved record alone) → restart: the same value, nothing created', async (t) => {
    const w = await hostedWorld(t, sdk)
    await w.hosted.firstStart()
    w.credentials.coreSaves()
    await w.restart()
    assert.equal(w.tokens.calls.created.length, 1)
    assert.deepEqual(w.credentials.binding(), firstBinding(w))
  })
  caseTest(sdk, 'HOST-ST-03', 3, 'bound → reinstall (child home gone) → the same entry with a new value and its agent id; nothing created', async (t) => {
    const w = await hostedWorld(t, sdk)
    await w.hosted.firstStart()
    w.tokens.pair(entry(1), FIXTURE.agentId)
    await w.reinstall()
    assert.deepEqual([w.tokens.calls.created.length, w.tokens.calls.renewed], [1, [entry(1)]])
    assert.deepEqual(w.credentials.binding(), { url: PARENT_URL, entryKey: entry(1), value: w.tokens.values()[1], agentId: FIXTURE.agentId })
    assert.equal(w.record.entryKey(), entry(1))
  })
  caseTest(sdk, 'HOST-ST-03', 4, 'saved → the user deletes the entry → Retry: no token, notice hosted-entry-deleted; targetStatus token-refused/token-revoked', async (t) => {
    const w = await hostedWorld(t, sdk)
    await w.hosted.firstStart()
    w.credentials.coreSaves()
    w.tokens.setState(entry(1), K3.entry.deleted)
    assert.deepEqual(w.locator.targetStatus(), TARGET.revoked)
    await w.locator.retry()
    assert.equal(w.tokens.calls.created.length, 1)
    assert.equal(w.hosted.notice(), NOTICE)
  })
  caseTest(sdk, 'HOST-ST-03', 5, 'notice → Reconnect → a new entry bound once and recorded; the notice clears', async (t) => {
    const w = await hostedWorld(t, sdk)
    await w.hosted.firstStart()
    w.tokens.setState(entry(1), K3.entry.deleted)
    await w.locator.retry()
    await w.locator.reconnect()
    assert.equal(w.record.entryKey(), entry(2))
    assert.equal(w.bindings().length, 2)
    assert.equal(w.hosted.notice(), null)
  })
  caseTest(sdk, 'HOST-ST-03', 6, 'a live entry → Reconnect hands the same entry and value over again (rebound); nothing created', async (t) => {
    const w = await hostedWorld(t, sdk)
    await w.hosted.firstStart()
    assert.deepEqual(await w.locator.reconnect(), { ok: true, outcome: RECONNECT.rebound })
    assert.deepEqual([w.tokens.calls.created.length, w.tokens.values().length], [1, 1])
    assert.equal(w.bindings().length, 2)
    assert.equal(w.record.entryKey(), entry(1))
  })
  caseTest(sdk, 'HOST-ST-03', 7, 'disabled → Retry → nothing (no notice, no token)', async (t) => {
    const w = await hostedWorld(t, sdk)
    await w.hosted.firstStart()
    w.tokens.setState(entry(1), K3.entry.disabled)
    await w.locator.retry()
    assert.equal(w.hosted.notice(), null)
    assert.equal(w.tokens.calls.created.length, 1)
  })

  // ============================================================ HOST-DT-01: does the instance make a hosted entry?
  // Conditions: connector usable × the child holds the value (where) × last entry state × trigger → entries made, bindings sent.
  for (const [rule, title, setup, trigger, made, bound] of [
    [1, 'connector, no credential, no entry, first start → create one', {}, 'start', 1, 1],
    ['1b', 'connector, a value but no known entry, first start → create one', { strange: true }, 'start', 1, 1],
    [2, 'connector, credential present (reference), entry enabled, start → that value bound, nothing made', { holds: HOLDS.reference, seed: K3.entry.enabled }, 'start', 0, 1],
    ['2b', 'connector, credential present (saved record only), entry enabled, start → that value bound, nothing made', { holds: HOLDS.saved, seed: K3.entry.enabled }, 'start', 0, 1],
    [3, 'connector, credential present, entry disabled, start → nothing', { holds: HOLDS.reference, seed: K3.entry.disabled }, 'start', 0, 0],
    ['3b', 'connector, no credential, entry disabled, start → nothing', { seed: K3.entry.disabled }, 'start', 0, 0],
    [4, 'connector, stale credential, entry deleted, start (no Retry) → nothing, the notice', { holds: HOLDS.saved, seed: K3.entry.deleted }, 'start', 0, 0],
    ['4b', 'connector, no credential, entry deleted, start → create one, no notice', { seed: K3.entry.deleted }, 'start', 1, 1],
    [5, 'connector, stale credential, entry deleted, Retry → nothing, the notice (R6 = B)', { holds: HOLDS.saved, seed: K3.entry.deleted }, 'retry', 0, 0],
    [8, 'no connector, no credential, start → nothing', { tokens: false }, 'start', 0, 0],
    ['8b', 'a connector with another apiVersion (unusable), no credential, start → nothing', { tokens: K3.olderTokensApiVersion }, 'start', 0, 0],
    [9, 'MULTI-2 extra remote dependency, parent connector, no credential, start → one parent binding', { remote: FIXTURE.remote }, 'start', 1, 1],
    ['9b', 'MULTI-2 extra remote dependency, reserved credential present, Retry → no replacement', { remote: FIXTURE.remote, holds: HOLDS.reference, seed: K3.entry.enabled }, 'retry', 0, 1],
  ]) {
    caseTest(sdk, 'HOST-DT-01', rule, title, async (t) => {
      const w = await hostedWorld(t, sdk, setup)
      if (setup.strange) w.credentials.hold(HOLDS.saved, FIXTURE.strangeValue)
      if (setup.seed) w.seedEntry(setup.seed, setup.holds ? [setup.holds] : [])
      await w.hosted.firstStart()
      if (trigger === 'retry') await w.locator.retry()
      assert.equal(w.tokens?.calls.created.length ?? 0, made)
      assert.equal(w.bindings().length, bound)
      assert.equal(w.hosted.notice(), rule === 4 || rule === 5 ? NOTICE : null)
      if (w.tokens?.apiVersion === K3.olderTokensApiVersion) assert.deepEqual(w.tokens.calls.opened, [])
    })
  }
  caseTest(sdk, 'HOST-DT-01', 'probe', 'a recovery with no answer (the channel bound passes) is not "holds nothing": nothing is opened', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const w = await hostedWorld(t, sdk, { receiver: false })
    const started = w.hosted.firstStart()
    await until(() => w.wire.frames.toChild.length === 1)
    t.mock.timers.tick(FIXTURE.timeoutMs)
    await started
    assert.deepEqual(w.tokens.calls.opened, [])
    assert.deepEqual(w.warnings, [[ROW.bindWarn, RECONNECT.unavailable]])
  })
  caseTest(sdk, 'HOST-DT-01', 'store', 'the child cannot store the value → the entry key stays recorded; the next start reuses the entry', async (t) => {
    const w = await hostedWorld(t, sdk, { credentials: { failWrite: true } })
    await w.hosted.firstStart()
    assert.equal(w.record.entryKey(), entry(1))
    assert.equal(w.credentials.binding(), undefined)
    assert.deepEqual(w.warnings, [[ROW.bindWarn, K3.refusal.unwritable]])
    w.credentials.failWrite = false
    await w.restart()
    assert.equal(w.tokens.calls.created.length, 1)
    assert.equal(w.credentials.binding().entryKey, entry(1))
  })

  // ============================================================ HOST-DT-targetStatus (the host's own state, Q3 = A)
  for (const [rule, title, setup, expected] of [
    [1, 'MULTI-2 an extra remote dependency cannot replace an absent parent entry → target-unset', { remote: FIXTURE.remote }, TARGET.unset],
    ['1b', 'MULTI-2 a one-character extra dependency cannot replace an absent parent entry → target-unset', { remote: 'x' }, TARGET.unset],
    [2, 'no dshConnectorTokens → target-unset', { tokens: false }, TARGET.unset],
    ['2b', 'dshConnectorTokens apiVersion 1 (unusable) → target-unset', { tokens: K3.olderTokensApiVersion, last: K3.entry.enabled }, TARGET.unset],
    [3, 'connector, no recorded entry → target-unset', {}, TARGET.unset],
    [4, 'last entry deleted → token-refused / token-revoked', { last: K3.entry.deleted }, TARGET.revoked],
    [5, 'last entry disabled → token-refused / token-revoked', { last: K3.entry.disabled }, TARGET.revoked],
    [6, 'last entry enabled → connected', { last: K3.entry.enabled }, TARGET.connected],
    [7, 'an older entry deleted, the newest enabled → connected (the LAST entry decides)', { older: K3.entry.deleted, last: K3.entry.enabled }, TARGET.connected],
    ['BVA', "an extra dependency of spaces only ('   ') → target-unset", { remote: FIXTURE.spaces }, TARGET.unset],
  ]) {
    caseTest(sdk, 'HOST-DT-targetStatus', rule, title, async (t) => {
      const w = await hostedWorld(t, sdk, setup)
      if (setup.older) w.seedEntry(setup.older)
      if (setup.last) w.seedEntry(setup.last)
      assert.deepEqual(w.locator.targetStatus(), expected)
      assert.deepEqual(w.hosted.targetStatus(), expected)
    })
  }

  // ============================================================ HOST-DT-reconnect: Reconnect's answers (K3 ReconnectRefusalCode)
  const { reject, throws, refuse } = K3.openFail
  for (const [rule, title, setup, expected, opened, recorded] of [
    [1, 'child not ready → not-ready, nothing created', { lifecycle: { state: K3.state.stopped, code: null } }, refused(K3.refusal.notReady), 0],
    [2, 'no dshConnectorTokens → connector-missing', { tokens: false }, refused(K3.refusal.connectorMissing), 0],
    ['2b', 'dshConnectorTokens apiVersion 1 → connector-missing', { tokens: K3.olderTokensApiVersion }, refused(K3.refusal.connectorMissing), 0],
    [3, 'MULTI-2 an extra remote dependency cannot refuse the parent Reconnect → ok', { remote: FIXTURE.remote }, { ok: true, outcome: RECONNECT.paired }, 1, entry(1)],
    [4, 'open rejects → operation-failed; nothing bound or recorded', { fail: reject }, refused(K3.refusal.failed), 1],
    ['4b', 'open throws → operation-failed; nothing bound or recorded', { fail: throws }, refused(K3.refusal.failed), 1],
    ['4c', 'open answers operation-failed → operation-failed; nothing bound or recorded', { fail: refuse }, refused(K3.refusal.failed), 1],
    [5, 'the child cannot store it → credentials-unwritable; the entry stays recorded', { credentials: { failWrite: true } }, refused(K3.refusal.unwritable), 1, entry(1)],
    [7, 'ready, connector, writable → ok, one new entry, recorded', {}, { ok: true, outcome: RECONNECT.paired }, 1, entry(1)],
    [8, 'the entry is switched off → hosted-entry-disabled; nothing bound', { seed: K3.entry.disabled }, refused(RECONNECT.disabled), 1, entry(1)],
    [9, "the recorded entry is another owner's → hosted-binding-unavailable; nothing bound", { foreign: true }, refused(RECONNECT.unavailable), 1, entry(1)],
  ]) {
    caseTest(sdk, 'HOST-DT-reconnect', rule, title, async (t) => {
      const w = await hostedWorld(t, sdk, setup)
      if (setup.fail) w.tokens.failNext(setup.fail)
      if (setup.seed) w.seedEntry(setup.seed)
      if (setup.foreign) w.record.seed(w.tokens.seed(FIXTURE.otherOwner))
      assert.deepEqual(await w.locator.reconnect(), expected)
      assert.equal(w.tokens?.calls.opened.length ?? 0, opened)
      assert.equal(w.record.entryKey(), recorded)
      if (!expected.ok && expected.code !== K3.refusal.unwritable) assert.equal(w.bindings().length, 0)
    })
  }
  for (const [part, fail] of [['open rejects', reject], ['open throws', throws], ['open refuses', refuse]]) {
    caseTest(sdk, 'HOST-DT-01', part, `at a start ${part === 'open refuses' ? 'open answers operation-failed' : part}: only a warn with the code; the next start makes the entry`, async (t) => {
      const w = await hostedWorld(t, sdk)
      w.tokens.failNext(fail)
      await w.hosted.firstStart()
      assert.deepEqual([w.bindings(), w.record.entryKey()], [[], undefined])
      assert.deepEqual(w.warnings, [[ROW.bindWarn, K3.refusal.failed]])
      await w.restart()
      assert.equal(w.credentials.binding().entryKey, entry(1))
    })
  }
  caseTest(sdk, 'HOST-DT-reconnect', 6, 'no answer to the recovery within its bound → hosted-binding-unavailable; nothing opened or recorded', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const w = await hostedWorld(t, sdk, { receiver: false })
    const answer = w.locator.reconnect()
    await until(() => w.wire.frames.toChild.length === 1)
    t.mock.timers.tick(FIXTURE.timeoutMs)
    assert.deepEqual(await answer, refused(RECONNECT.unavailable))
    assert.deepEqual([w.tokens.calls.opened, w.record.entryKey()], [[], undefined])
  })
  caseTest(sdk, 'HOST-DT-reconnect', '6b', 'no answer to the binding within its bound → credentials-unwritable; the entry stays recorded', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const w = await hostedWorld(t, sdk)
    w.credentials.modifyRecord = () => new Promise(() => {})
    const answer = w.locator.reconnect()
    await until(() => w.bindings().length === 1)
    t.mock.timers.tick(FIXTURE.timeoutMs)
    assert.deepEqual(await answer, refused(K3.refusal.unwritable))
    assert.equal(w.record.entryKey(), entry(1))
  })
  // The agent seen or not within the settle time × the same entry or a new one.
  for (const [rule, title, seeded, expected] of [
    [10, 'a new entry whose agent does not appear in time → stored, pairing-not-confirmed', false, { ok: true, outcome: RECONNECT.stored, code: RECONNECT.unconfirmed }],
    [11, 'the same entry whose agent does not appear in time → rebind-not-confirmed', true, refused(RECONNECT.rebindUnconfirmed)],
  ]) {
    caseTest(sdk, 'HOST-DT-reconnect', rule, title, async (t) => {
      t.mock.timers.enable({ apis: ['Date'], now: FIXTURE.t0 })
      const w = await hostedWorld(t, sdk, { online: false })
      if (seeded) w.seedEntry(K3.entry.enabled, [HOLDS.binding])
      const answer = w.locator.reconnect()
      await until(() => w.credentials.binding()?.url === PARENT_URL && w.tokens.calls.states.length > 0)
      t.mock.timers.tick(FIXTURE.settleMs)
      assert.deepEqual(await answer, expected)
      assert.equal(w.credentials.binding().entryKey, entry(1))
    })
  }
  for (const [rule, title, seeded, outcome] of [
    ['10b', 'a new entry whose agent appears while Reconnect waits → paired', false, RECONNECT.paired],
    ['11b', 'the same entry whose agent appears while Reconnect waits → rebound', true, RECONNECT.rebound],
  ]) {
    caseTest(sdk, 'HOST-DT-reconnect', rule, title, async (t) => {
      t.mock.timers.enable({ apis: ['Date'], now: FIXTURE.t0 })
      const w = await hostedWorld(t, sdk, { online: false })
      if (seeded) w.seedEntry(K3.entry.enabled, [HOLDS.binding])
      let settled = false
      const answer = w.locator.reconnect().finally(() => { settled = true })
      await until(() => w.credentials.binding()?.url === PARENT_URL && w.tokens.calls.states.length > 0)
      assert.equal(settled, false)
      w.tokens.online = true
      assert.deepEqual(await answer, { ok: true, outcome })
    })
  }

  // ============================================================ MULTI-2: additional targets' credentials
  for (const [reserved, holds] of [['absent'], ['reference', HOLDS.reference], ['record', HOLDS.saved]]) {
    caseTest(sdk, 'MULTI-2', `host DT H2/H3/H4 ${reserved}`, `reserved parent credential ${reserved}: extra targets' credentials are neither reported to the host nor changed by the parent binding`, async (t) => {
      const w = await hostedWorld(t, sdk)
      if (holds) w.seedEntry(K3.entry.enabled, [holds])
      seedExtraCredentials(w.credentials)
      await w.hosted.firstStart()
      assert.equal(w.tokens.calls.created.length, holds ? 0 : 1)
      assert.deepEqual(w.tokens.calls.opened[0].values, holds ? [w.tokens.valueOf(entry(1))] : [])
      assert.equal(w.bindings().length, 1)
      assert.deepEqual(extraCredentialsOf(w.credentials), plantedExtraCredentials())
      assert.ok(w.credentials.calls.read.every((key) => [IMPORT.bindingRecord, IMPORT.savedRecord].includes(key)))
      assert.deepEqual(w.credentials.calls.resolve, [IMPORT.credentialRef])
      assert.deepEqual(w.credentials.calls.written.map(([key]) => key), [IMPORT.bindingRecord])
    })
  }
  caseTest(sdk, 'MULTI-2', 'host ST import/core-save/restart/reconnect', "extra credentials survive the first binding, an earlier version's copy, a restart and an explicit Reconnect", async (t) => {
    const w = await hostedWorld(t, sdk)
    seedExtraCredentials(w.credentials)
    await w.hosted.firstStart()
    w.credentials.coreSaves()
    await w.restart()
    assert.equal((await w.locator.reconnect()).ok, true)
    assert.equal(w.tokens.calls.created.length, 1)
    assert.equal(w.record.entryKey(), entry(1))
    assert.deepEqual(extraCredentialsOf(w.credentials), plantedExtraCredentials())
  })
})
