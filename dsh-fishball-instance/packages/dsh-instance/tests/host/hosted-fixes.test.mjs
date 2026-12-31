/**
 * R-FIX-INSTANCE rows of the hosted-token rules alone (the findings relayed 2026-11-18, with the
 * fixer's corrections that day; hosted.js JSDoc):
 * - F01: a wire replaced or a row closed while a step runs → the value reaches no client;
 *   Reconnect answers not-ready;
 * - F05: close() returns a Promise that settles after the running step, its record write included;
 *   steps after close do nothing;
 * - F06: only the child's answer to this binding counts; an unanswered binding is
 *   credentials-unwritable at once (no retry), whatever the child held before;
 * the rules a real connector cannot be made to show: a record that cannot be written
 * (HTOK-ST-01), one step at a time (HTOK-ST-02) and the log (HTOK-EP-01);
 * and `linked()`, what the status's `linked` answers from.
 * Real createHostedToken over a fake connector, a scripted client and an in-memory record.
 */
import assert from 'node:assert/strict'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { textOf } from '@dsh-instance/test-helpers/json'
import { leakHits } from '@dsh-instance/test-helpers/scratch'
import { drain, hold } from '@dsh-instance/test-helpers/wait'
import { fakeTokens } from '../support/fakes.mjs'
import { FIXTURE, K3, NOTICE, RECONNECT, ROW, TARGET } from './constants.mjs'
import { ANSWER, memoryRecord, scriptedClient } from './fakes.mjs'
import { PARENT_URL, load, scopeOf } from './worlds.mjs'

const entry = (n) => FIXTURE.entryPrefix + n
const refused = (code) => ({ ok: false, code })

/** The real rules over a fake connector, a replaceable scripted client and an in-memory record. */
async function tokenWorld(t, sdk, { client = scriptedClient(), record = memoryRecord() } = {}) {
  const { createHostedToken } = await load(sdk, 'hosted')
  const tokens = fakeTokens({ fixture: FIXTURE })
  const warnings = []
  let current = client
  let changes = 0
  const hosted = createHostedToken({ tokens: () => tokens, record, credentials: () => current, targetUrl: () => PARENT_URL, changed: () => { changes += 1 }, warn: (...args) => { warnings.push(args) } })
  scopeOf(t).defer(() => hosted.close())
  return { hosted, tokens, record, client, warnings, get changes() { return changes }, setClient(next) { current = next } }
}
/** Makes `owner[name]` wait on a gate before it runs; `reached` resolves when a call arrives, `calls()` counts them. */
function held(owner, name) {
  const run = owner[name].bind(owner)
  const step = hold()
  let calls = 0
  owner[name] = async (...args) => { calls += 1; await step.enter(); return run(...args) }
  return { reached: step.reached, open: step.open, calls: () => calls }
}

eachSdk((sdk) => {
  caseTest(sdk, 'HOST-UC-02', 'owned rebind', 'a verified live owned entry binds to the current parent without creating or renewing anything', async (t) => {
    const w = await tokenWorld(t, sdk, { client: scriptedClient([], { values: [FIXTURE.planted + 1] }) })
    w.record.seed(w.tokens.seed(FIXTURE.instanceId))
    const result = await w.hosted.reconnect()
    assert.deepEqual([w.tokens.calls.created, w.tokens.calls.renewed], [[], []], 'Reconnect replaced the live entry or its value')
    assert.deepEqual([w.record.entryKey(), w.record.written], [entry(1), []])
    assert.deepEqual(w.client.calls.bindings, [{ url: PARENT_URL, entryKey: entry(1), value: FIXTURE.planted + 1 }])
    assert.deepEqual(result, { ok: true, outcome: RECONNECT.rebound })
  })

  // linked() (hosted.js JSDoc): the child's agent is online now; undefined when nothing can say.
  const says = (state, online) => ({ state: () => ({ state, online }) })
  for (const [part, connector, expected] of [
    ['online', says(K3.entry.enabled, true), true],
    ['offline', says(K3.entry.enabled, false), false],
    ['switched off', says(K3.entry.disabled, false), false],
    ['deleted', says(K3.entry.deleted, false), false],
    ['throws', { state: () => { throw new Error('fbtest') } }, undefined],
    ['another apiVersion', { apiVersion: K3.tokensApiVersion + 1 }, undefined],
  ]) {
    caseTest(sdk, 'HOST-DT-linked', part, `the child's entry, connector: ${part} → linked() ${expected}`, async (t) => {
      const w = await tokenWorld(t, sdk)
      w.record.seed(w.tokens.seed(FIXTURE.instanceId))
      Object.assign(w.tokens, connector)
      assert.equal(w.hosted.linked(), expected)
    })
  }
  caseTest(sdk, 'HOST-DT-linked', 'no entry', 'no entry recorded yet → linked() undefined, the connector is not asked', async (t) => {
    const w = await tokenWorld(t, sdk)
    w.tokens.state = () => assert.fail('asked without an entry')
    assert.equal(w.hosted.linked(), undefined)
  })

  // F01: the step in flight × what happens then × who asked.
  const ENDS = [
    ['wire replaced', 'the credential client is replaced', (w, next) => w.setClient(next)],
    ['row closed', 'the row closes', (w) => { void w.hosted.close() }],
  ]
  const PHASES = [
    ['', 'open is in flight', (w) => held(w.tokens, 'open'), [entry(1)]],
    [' in recover', 'the recovery is unanswered', (w) => held(w.client, 'recoverHosted'), []],
    [' in record write', 'the record write is pending', (w) => held(w.record, 'setEntry'), [entry(1)]],
  ]
  for (const [end, endTitle, act] of ENDS) for (const [phase, phaseTitle, holdStep, recorded] of PHASES) for (const step of ['reconnect', 'firstStart']) {
    caseTest(sdk, 'RFI-F01', `${end}${phase}, ${step}`, `${step}: ${endTitle} while ${phaseTitle} → the value reaches no client; ${recorded.length ? 'the entry stays recorded' : 'nothing opened'}${step === 'reconnect' ? '; not-ready' : ''}`, async (t) => {
      const first = scriptedClient()
      const second = scriptedClient()
      const w = await tokenWorld(t, sdk, { client: first })
      const running = holdStep(w)
      const result = w.hosted[step]()
      await running.reached
      act(w, second)
      running.open()
      const outcome = await result
      if (step === 'reconnect') assert.deepEqual(outcome, refused(K3.refusal.notReady))
      assert.deepEqual([first.calls.bindings, second.calls.bindings], [[], []])
      assert.deepEqual(w.record.written, recorded)
      assert.equal(w.tokens.calls.opened.length, recorded.length)
    })
  }

  caseTest(sdk, 'RFI-F05', 'promise', 'close() returns a Promise; with nothing running it settles', async (t) => {
    const w = await tokenWorld(t, sdk)
    const closed = w.hosted.close()
    assert.equal(typeof closed?.then, 'function')
    await closed
  })
  caseTest(sdk, 'RFI-F05', 'drain', 'close() during a Reconnect whose record write is pending settles only after that write finished', async (t) => {
    const w = await tokenWorld(t, sdk)
    const write = held(w.record, 'setEntry')
    const reconnect = w.hosted.reconnect()
    await write.reached
    let settled = false
    const closed = w.hosted.close().then(() => { settled = true })
    await drain()
    assert.equal(settled, false, 'close() settled while the record write was pending')
    write.open()
    await closed
    assert.deepEqual(w.record.written, [entry(1)])
    await reconnect
  })
  caseTest(sdk, 'RFI-F05', 'after close', 'steps after close do nothing: Reconnect → not-ready, firstStart opens nothing, nothing bound, recorded or logged', async (t) => {
    const w = await tokenWorld(t, sdk)
    await w.hosted.close()
    assert.deepEqual(await w.hosted.reconnect(), refused(K3.refusal.notReady))
    await w.hosted.firstStart()
    assert.deepEqual([w.client.calls.recovers, w.tokens.calls.opened, w.client.calls.bindings, w.record.written, w.warnings], [0, [], [], [], []])
  })
  caseTest(sdk, 'RFI-F05', 'queued', 'close() with a step queued behind the running one: the queued step opens and binds nothing', async (t) => {
    const w = await tokenWorld(t, sdk)
    const recover = held(w.client, 'recoverHosted')
    const steps = [w.hosted.firstStart(), w.hosted.reconnect()]
    await recover.reached
    const closed = w.hosted.close()
    recover.open()
    await closed
    await Promise.all(steps)
    assert.deepEqual([recover.calls(), w.tokens.calls.opened, w.client.calls.bindings], [1, [], []])
  })

  // F06 decision table: a value the child held before × its answer to the binding.
  for (const [part, present, answer, expected] of [
    ['present, unanswered', true, ANSWER.none, refused(K3.refusal.unwritable)],
    ['absent, unanswered', false, ANSWER.none, refused(K3.refusal.unwritable)],
    ['present, ok', true, ANSWER.ok, { ok: true, outcome: RECONNECT.paired }],
    ['absent, ok', false, ANSWER.ok, { ok: true, outcome: RECONNECT.paired }],
    ['present, refused', true, ANSWER.refused, { ...ANSWER.refused }],
  ]) {
    caseTest(sdk, 'RFI-F06', part, `Reconnect: old credential ${present ? 'present' : 'absent'}, binding ${answer === ANSWER.none ? 'unanswered' : JSON.stringify(answer)} → ${JSON.stringify(expected)}; one binding, no retry; the entry recorded`, async (t) => {
      const client = scriptedClient([answer, ANSWER.ok], { values: present ? [FIXTURE.strangeValue] : [] })
      const w = await tokenWorld(t, sdk, { client })
      assert.deepEqual(await w.hosted.reconnect(), expected)
      assert.equal(client.calls.bindings.length, 1)
      assert.deepEqual(w.record.written, [entry(1)])
    })
  }
  caseTest(sdk, 'RFI-F06', 'notice kept', 'an unanswered Reconnect binding keeps the hosted-entry-deleted notice; the next successful one clears it with the same new entry', async (t) => {
    const w = await tokenWorld(t, sdk, { client: scriptedClient([ANSWER.ok, ANSWER.none, ANSWER.ok]) })
    assert.equal((await w.hosted.reconnect()).ok, true)
    w.tokens.setState(entry(1), K3.entry.deleted)
    w.hosted.retryNotice()
    assert.equal(w.hosted.notice(), NOTICE)
    assert.deepEqual(await w.hosted.reconnect(), refused(K3.refusal.unwritable))
    assert.equal(w.hosted.notice(), NOTICE)
    assert.deepEqual(w.record.written, [entry(1), entry(2)])
    assert.equal((await w.hosted.reconnect()).ok, true)
    assert.equal(w.hosted.notice(), null)
    assert.equal(w.tokens.calls.created.length, 2)
  })
  for (const [part, answer] of [['unanswered', ANSWER.none], ['ok', ANSWER.ok], ['refused', ANSWER.refused]]) {
    caseTest(sdk, 'RFI-F06', 'first start ' + part, `the first-start binding ${part}: one binding (no retry), the entry recorded${answer === ANSWER.ok ? '' : ', a warn with the code'}`, async (t) => {
      const client = scriptedClient([answer, ANSWER.ok])
      const w = await tokenWorld(t, sdk, { client })
      await w.hosted.firstStart()
      assert.equal(client.calls.bindings.length, 1)
      assert.deepEqual(w.record.written, [entry(1)])
      assert.deepEqual(w.warnings, answer === ANSWER.ok ? [] : [[ROW.bindWarn, K3.refusal.unwritable]])
    })
  }

  // ============================================================ HTOK-ST-01: the record cannot be written
  caseTest(sdk, 'HTOK-ST-01', '1', 'a failed record write → the child is bound all the same; agentEntry and the status use the entry; a warn with the code', async (t) => {
    const w = await tokenWorld(t, sdk)
    w.record.failing = true
    await w.hosted.firstStart()
    assert.deepEqual(w.client.calls.bindings.map((b) => b.entryKey), [entry(1)])
    assert.equal(w.record.entryKey(), undefined)
    assert.equal(w.hosted.agentEntry(), entry(1))
    assert.deepEqual(w.hosted.targetStatus(), TARGET.connected)
    assert.deepEqual(w.warnings, [[ROW.recordWriteWarn, FIXTURE.writeFailure]])
  })
  for (const [part, step] of [['2 (next start)', 'firstStart'], ['2 (Reconnect)', 'reconnect']]) {
    caseTest(sdk, 'HTOK-ST-01', part, `${step} once writes work → the same entry is opened and recorded; nothing new is made`, async (t) => {
      const w = await tokenWorld(t, sdk)
      w.record.failing = true
      await w.hosted.firstStart()
      w.record.failing = false
      await w.hosted[step]()
      assert.equal(w.tokens.calls.opened.at(-1).entryKey, entry(1))
      assert.deepEqual([w.record.entryKey(), w.record.written], [entry(1), [entry(1)]])
      assert.equal(w.tokens.calls.created.length, 1)
    })
  }
  caseTest(sdk, 'HTOK-ST-01', '3', 'an entry whose binding failed is announced: agentEntry and the target status changed', async (t) => {
    const w = await tokenWorld(t, sdk, { client: scriptedClient([ANSWER.refused]) })
    await w.hosted.firstStart()
    assert.equal(w.hosted.agentEntry(), entry(1))
    assert.equal(w.changes, 1)
  })

  // ============================================================ HTOK-ST-02: one step at a time
  for (const [part, first, second] of [['start then Reconnect', 'firstStart', 'reconnect'], ['Reconnect then start', 'reconnect', 'firstStart']]) {
    caseTest(sdk, 'HTOK-ST-02', part, `${first} running, ${second} asked: the second begins only after the first bound; one entry in all`, async (t) => {
      const w = await tokenWorld(t, sdk)
      const bind = held(w.client, 'bindHosted')
      const steps = [w.hosted[first](), w.hosted[second]()]
      await bind.reached
      await drain()
      assert.deepEqual([w.client.calls.recovers, w.tokens.calls.opened.length], [1, 1])
      bind.open()
      await Promise.all(steps)
      assert.equal(w.client.calls.recovers, 2)
      assert.deepEqual(w.tokens.calls.opened.map((call) => call.values), [[], w.tokens.values()])
      assert.equal(w.tokens.calls.created.length, 1)
    })
  }
  caseTest(sdk, 'HTOK-ST-02', 'after a failure', 'a step that failed does not hold up the next one', async (t) => {
    const w = await tokenWorld(t, sdk)
    w.tokens.failNext(K3.openFail.reject)
    const [failed, next] = await Promise.all([w.hosted.reconnect(), w.hosted.reconnect()])
    assert.deepEqual([failed, next], [refused(K3.refusal.failed), { ok: true, outcome: RECONNECT.paired }])
  })

  // ============================================================ HTOK-EP-01: the log
  caseTest(sdk, 'HTOK-EP-01', 'no value', 'every line the rules log (record, binding, open, disabled) carries a code only, never a value', async (t) => {
    const w = await tokenWorld(t, sdk, { client: scriptedClient([ANSWER.none, ANSWER.refused]) })
    w.record.failing = true
    await w.hosted.firstStart()
    await w.hosted.firstStart()
    w.tokens.failNext(K3.openFail.throws)
    await w.hosted.firstStart()
    w.tokens.setState(entry(1), K3.entry.disabled)
    await w.hosted.firstStart()
    assert.deepEqual([...new Set(w.warnings.flat())].sort(), [ROW.bindWarn, ROW.recordWriteWarn, FIXTURE.writeFailure, K3.refusal.unwritable, K3.refusal.failed, RECONNECT.disabled].sort())
    assert.deepEqual(leakHits(w.tokens.values(), { places: { log: textOf(w.warnings) } }), [])
  })
})
