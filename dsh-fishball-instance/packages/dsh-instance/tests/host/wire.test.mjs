/**
 * The `mcp-credential` channel (credential.js JSDoc; README "The hosted token"): the host's client
 * asks `recover-hosted` (every value the child holds for its reserved parent, in any of its three
 * places) and `bind-hosted {url, entryKey, value, agentId?}` (written to the one binding record);
 * the child's receiver answers each once. A request with no answer in its bound, on a closed
 * transport or after close() rejects CREDENTIAL_CHANNEL_UNAVAILABLE. The bound is driven by mocked
 * timers (no real wait).
 *
 * Techniques: EP over the store (recover), the frame classes (valid / invalid / malformed), the
 * client's failure classes (timeout / close / closed); BVA of the bound (a reply 1 ms inside it).
 */
import assert from 'node:assert/strict'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { parseJson as parseFrame, textOf } from '@dsh-instance/test-helpers/json'
import { drain, settle, until } from '@dsh-instance/test-helpers/wait'
import { HOLDS, extraCredentialsOf, fakeChildCredentials, memoryWire, plantedExtraCredentials, seedExtraCredentials } from '../support/fakes.mjs'
import { CHANNEL_UNAVAILABLE, EXTRA_CREDENTIALS, FIXTURE, GRANT, IMPORT, K3 } from './constants.mjs'
import { PARENT_URL, credentialPair, load } from './worlds.mjs'

const KEY = FIXTURE.entryPrefix + 1
const A = FIXTURE.planted + 'a'
const B = FIXTURE.planted + 'b'
const C = FIXTURE.planted + 'c'
const bindingOf = (value, over = {}) => ({ url: PARENT_URL, entryKey: KEY, value, ...over })
const held = (plants) => {
  const credentials = fakeChildCredentials()
  for (const [place, value] of plants) credentials.hold(place, value)
  return credentials
}

eachSdk((sdk) => {
  const { binding, saved, reference } = HOLDS
  for (const [title, plants, expected] of [
    ['nothing stored', [], []],
    ['the binding only', [[binding, A]], [A]],
    ['only fishball-core/hosted-agent', [[saved, A]], [A]],
    ['DSH_AGENT_TOKEN only', [[reference, A]], [A]],
    ['three different values', [[binding, A], [saved, B], [reference, C]], [A, B, C]],
    ['one value in all three places', [[binding, A], [saved, A], [reference, A]], [A]],
    ['two equal, one other', [[binding, A], [saved, B], [reference, A]], [A, B]],
    ['an empty saved value', [[binding, A], [saved, '']], [A]],
  ]) {
    caseTest(sdk, 'WIRE', 'recover', `recoverHosted() with ${title} → ${expected.length} distinct value(s)`, async (t) => {
      const p = await credentialPair(t, sdk, { credentials: held(plants) })
      const { values } = await p.client.recoverHosted()
      assert.deepEqual([...values].sort(), expected)
      assert.deepEqual(p.credentials.calls.written, [])
    })
  }
  caseTest(sdk, 'WIRE', 'recover', 'a child store that cannot be read → CREDENTIAL_CHANNEL_UNAVAILABLE, never "holds nothing"', async (t) => {
    const credentials = held([[saved, A]])
    credentials.readRecord = async () => { throw new Error('fbtest unreadable store') }
    const p = await credentialPair(t, sdk, { credentials })
    assert.equal((await settle(() => p.client.recoverHosted())).error?.code, CHANNEL_UNAVAILABLE)
  })
  caseTest(sdk, 'WIRE', 'frames', 'frames are JSON {id, op: recover-hosted} / {id, op: bind-hosted, url, entryKey, value}; replies {id, ok: true, values?}; the recovery frame carries no value', async (t) => {
    const p = await credentialPair(t, sdk)
    await p.client.recoverHosted()
    await p.client.bindHosted(bindingOf(A))
    const sent = p.wire.frames.toChild.map(parseFrame)
    assert.deepEqual(sent.map(({ id, ...frame }) => frame), [{ op: IMPORT.ops.recover }, { op: IMPORT.ops.bind, ...bindingOf(A) }])
    const replies = p.wire.frames.toHost.map(parseFrame)
    assert.deepEqual(replies, [{ id: sent[0].id, ok: true, values: [] }, { id: sent[1].id, ok: true }])
  })
  for (const [title, over] of [['no agent id', {}], ['an agent id', { agentId: FIXTURE.agentId }]]) {
    caseTest(sdk, 'WIRE', 'bind', `bindHosted with ${title} → {ok: true}; the child's binding record holds exactly what was sent, nothing else is written`, async (t) => {
      const p = await credentialPair(t, sdk)
      assert.deepEqual(await p.client.bindHosted(bindingOf(A, over)), { ok: true })
      assert.deepEqual(p.credentials.calls.written, [[IMPORT.bindingRecord, { kind: GRANT, payload: bindingOf(A, over) }]])
      assert.deepEqual([p.credentials.refs.size, p.credentials.calls.other], [0, []])
    })
  }
  for (const [title, over, writes] of [
    ['the same binding again', {}, 1],
    ['a new value', { value: B }, 2],
    ['a new entry', { entryKey: FIXTURE.entryPrefix + 2 }, 2],
    ['another agent id', { agentId: FIXTURE.agentId + '-other' }, 2],
    ['no agent id any more', { agentId: undefined }, 2],
  ]) {
    caseTest(sdk, 'WIRE', 'bind again', `after a binding, ${title} → ${writes === 1 ? 'nothing is rewritten' : 'the record is replaced'}`, async (t) => {
      const p = await credentialPair(t, sdk)
      const first = bindingOf(A, { agentId: FIXTURE.agentId })
      await p.client.bindHosted(first)
      assert.deepEqual(await p.client.bindHosted({ ...first, ...over }), { ok: true })
      assert.equal(p.credentials.calls.written.length, writes)
      // As JSON: an absent agent id is an absent field.
      assert.deepEqual(p.credentials.binding(), JSON.parse(JSON.stringify({ ...first, ...over })))
    })
  }
  caseTest(sdk, 'WIRE', 'bind', 'a store that cannot write → {ok: false, code: credentials-unwritable}', async (t) => {
    const p = await credentialPair(t, sdk, { credentials: fakeChildCredentials({ failWrite: true }) })
    assert.deepEqual(await p.client.bindHosted(bindingOf(A)), { ok: false, code: K3.refusal.unwritable })
  })
  for (const [title, frame] of [
    ['a binding for another URL', bindingOf(A, { url: FIXTURE.remote })],
    ['a binding with no URL', bindingOf(A, { url: undefined })],
    ['a binding with an empty value', bindingOf('')],
    ['a binding with a non-string value', bindingOf(42)],
    ['a binding with no value', bindingOf(undefined)],
    ['a binding with an empty entry key', bindingOf(A, { entryKey: '' })],
    ['a binding with no entry key', bindingOf(A, { entryKey: undefined })],
    ['a binding with an empty agent id', bindingOf(A, { agentId: '' })],
    ['a binding with a non-string agent id', bindingOf(A, { agentId: 7 })],
    ['a binding with a null agent id', bindingOf(A, { agentId: null })],
    ['an unknown op', { op: 'unset' }],
  ]) {
    caseTest(sdk, 'WIRE', 'invalid', `the receiver answers ${title} with {ok: false, code: invalid-request} and writes nothing`, async (t) => {
      const p = await credentialPair(t, sdk)
      p.wire.host.send(JSON.stringify({ id: 'fb-1', op: IMPORT.ops.bind, ...frame }))
      await until(() => p.wire.frames.toHost.length === 1)
      assert.deepEqual(p.wire.frames.toHost.map(parseFrame), [{ id: 'fb-1', ok: false, code: K3.refusal.invalid }])
      assert.deepEqual([p.credentials.calls.written, p.credentials.calls.other], [[], []])
    })
  }
  caseTest(sdk, 'WIRE', 'invalid', 'a child launched without a parent URL refuses every binding', async (t) => {
    const { createCredentialClient, createCredentialReceiver } = await load(sdk, 'credential')
    const wire = memoryWire()
    const credentials = fakeChildCredentials()
    createCredentialReceiver({ credentials, targetUrl: () => undefined }).attach(wire.child)
    const client = createCredentialClient(wire.host, { timeoutMs: FIXTURE.timeoutMs })
    assert.deepEqual(await client.bindHosted(bindingOf(A)), { ok: false, code: K3.refusal.invalid })
    assert.deepEqual(credentials.calls.written, [])
    client.close()
  })
  caseTest(sdk, 'WIRE', 'invalid', 'malformed JSON is ignored: no reply, no write', async (t) => {
    const p = await credentialPair(t, sdk)
    p.wire.host.send('{not json')
    // A valid recovery after it is answered, so the receiver had its turn at the malformed frame.
    assert.deepEqual(await p.client.recoverHosted(), { values: [] })
    assert.equal(p.wire.frames.toHost.length, 1)
    assert.deepEqual(p.credentials.calls.written, [])
  })
  for (const [title, act] of [['recoverHosted()', (c) => c.recoverHosted()], ['bindHosted()', (c) => c.bindHosted(bindingOf(A))]]) {
    caseTest(sdk, 'WIRE', 'timeout', `${title} with no reply within timeoutMs rejects CREDENTIAL_CHANNEL_UNAVAILABLE`, async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] })
      const p = await credentialPair(t, sdk, { receiver: false })
      const out = settle(() => act(p.client))
      await until(() => p.wire.frames.toChild.length === 1)
      t.mock.timers.tick(FIXTURE.timeoutMs)
      assert.equal((await out).error?.code, CHANNEL_UNAVAILABLE)
    })
    caseTest(sdk, 'WIRE', 'close', `${title} pending when the transport closes rejects CREDENTIAL_CHANNEL_UNAVAILABLE`, async (t) => {
      const p = await credentialPair(t, sdk, { receiver: false })
      const pending = settle(() => act(p.client))
      await until(() => p.wire.frames.toChild.length === 1)
      p.wire.lose()
      assert.equal((await pending).error?.code, CHANNEL_UNAVAILABLE)
    })
    caseTest(sdk, 'WIRE', 'closed', `${title} after close() rejects CREDENTIAL_CHANNEL_UNAVAILABLE`, async (t) => {
      const p = await credentialPair(t, sdk)
      p.client.close()
      assert.equal((await settle(() => act(p.client))).error?.code, CHANNEL_UNAVAILABLE)
    })
  }
  caseTest(sdk, 'WIRE', 'timeout', "a binding has its own bound: with bindTimeoutMs set it still waits when timeoutMs has passed", async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { createCredentialClient } = await load(sdk, 'credential')
    const client = createCredentialClient(memoryWire().host, { timeoutMs: FIXTURE.timeoutMs, bindTimeoutMs: 2 * FIXTURE.timeoutMs })
    let done = false
    const out = settle(() => client.bindHosted(bindingOf(A))).finally(() => { done = true })
    t.mock.timers.tick(FIXTURE.timeoutMs)
    await drain()
    assert.equal(done, false)
    t.mock.timers.tick(FIXTURE.timeoutMs)
    assert.equal((await out).error?.code, CHANNEL_UNAVAILABLE)
  })
  caseTest(sdk, 'WIRE', 'timeout', 'BVA: a reply 1 ms inside timeoutMs resolves (the wait is not shorter than asked)', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const p = await credentialPair(t, sdk, { receiver: false })
    p.wire.child.onMessage((text) => { const f = parseFrame(text); setTimeout(() => p.wire.child.send(JSON.stringify({ id: f.id, ok: true, values: [A] })), FIXTURE.timeoutMs - 1) })
    const out = settle(() => p.client.recoverHosted())
    await until(() => p.wire.frames.toChild.length === 1)
    await drain()
    t.mock.timers.tick(FIXTURE.timeoutMs - 1)
    await drain()
    t.mock.timers.tick(1)
    assert.deepEqual(await out, { value: { values: [A] } })
  })
  for (const [title, reply] of [['no values', {}], ['values that are not strings', { values: [1] }], ['an empty value', { values: [''] }], ['ok: false', { ok: false, values: [] }]]) {
    caseTest(sdk, 'WIRE', 'bad reply', `a recovery answered with ${title} rejects CREDENTIAL_CHANNEL_UNAVAILABLE`, async (t) => {
      const p = await credentialPair(t, sdk, { receiver: false })
      p.wire.child.onMessage((text) => p.wire.child.send(JSON.stringify({ ok: true, ...reply, id: parseFrame(text).id })))
      assert.equal((await settle(() => p.client.recoverHosted())).error?.code, CHANNEL_UNAVAILABLE)
    })
  }
  caseTest(sdk, 'HOST-EP-02', 5, 'the value is never in an answer, an error or a reply the credential client or receiver produces for a binding', async (t) => {
    const p = await credentialPair(t, sdk, { credentials: fakeChildCredentials({ failWrite: true }) })
    const value = FIXTURE.planted + 'log'
    const out = await settle(() => p.client.bindHosted(bindingOf(value)))
    assert.equal(textOf([out.value, out.error?.message, out.error?.stack]).includes(value), false)
    assert.equal(p.wire.frames.toHost.join('').includes(value), false)
  })
  caseTest(sdk, 'MULTI-2', 'host wire EP reserved-only recover', "the receiver reports nothing with only extra targets' credentials and writes only the reserved parent's binding", async (t) => {
    const credentials = fakeChildCredentials()
    seedExtraCredentials(credentials)
    const p = await credentialPair(t, sdk, { credentials })
    assert.deepEqual(await p.client.recoverHosted(), { values: [] })
    assert.deepEqual(await p.client.bindHosted(bindingOf(FIXTURE.planted)), { ok: true })
    assert.deepEqual(await p.client.recoverHosted(), { values: [FIXTURE.planted] })
    assert.deepEqual(credentials.calls.written.map(([key]) => key), [IMPORT.bindingRecord])
    assert.deepEqual(extraCredentialsOf(credentials), plantedExtraCredentials())
    const wireText = [...p.wire.frames.toChild, ...p.wire.frames.toHost].join('\n')
    assert.ok(EXTRA_CREDENTIALS.every((entry) => !wireText.includes(entry.value)))
  })
})
