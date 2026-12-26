/**
 * C-UI-BACKEND black-box cases: the host half of the owner's Hand over controls (marks, Hand over targets and lights,
 * the owner-only routes and the event stream). Requirements R-UI-05 / Q-G5, R-UI-10, R-ROUTE-05 / K3, and the surface
 * the dev session relayed (subject.mjs, constants.mjs SURFACE).
 *
 * The use cases come first and the tables are derived from them: see USE-CASES.md beside this file. One test per row; a
 * test's name is its id and row. Rows whose outcome the requirements left open are written from the dev session's
 * answers (constants.mjs DECIDED), and each cites the answer it relies on.
 *
 * Levels:
 * - unit: a FakeHandover (K3), a FakeCtx, real Request / Response objects and an SSE reader;
 * - integration with the real K3 hand-over service of C-ROUTE (world.mjs routedBackend).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { until } from 'dsh-connector-test-helpers/wait'
import { caseName } from 'dsh-connector-test-helpers/cases'
import { DECIDED, EXPECT, FIXTURE, K3, SURFACE, WAIT } from './constants.mjs'
import { FakeCtx, requestOf, row as principalRow, sseReader } from './fakes.mjs'
import { provideTo, unitBackend } from './subject.mjs'
import { routedBackend } from './world.mjs'
import { registerCuiBackendCases } from './cui-cases.mjs'

const T = { timeout: WAIT.testMs }
const TR = { timeout: WAIT.routeTestMs }
const { p: P, q: Q, d: D, x: X, u: U } = FIXTURE
const S = FIXTURE.sessions
const ST = SURFACE.status
const CODE = SURFACE.code
const json = (value) => JSON.stringify(value)
const ref = ({ key, name, id }) => ({ key, name, id })
const target = ({ key, name, id, online }) => ({ key, name, id, online })
/** One test per case row. */
const row = (sdk, id, part, title, fn, options = T) => test(caseName(sdk, id, part, title), options, fn)

/** Waits for `predicate` (a harness wait, not an oracle) and fails naming `what`. */
async function eventually(predicate, what) {
  assert.ok(await until(predicate, WAIT.settleMs, WAIT.pollMs), 'timed out: ' + what)
}
const quiet = () => new Promise((resolve) => setTimeout(resolve, WAIT.quietMs))

// ------------------------------------------------------------------------------------------------
// The unit world: the routes over FakeHandover.

/** `{handover, logger, ctx, snapshot(), route(key, body, signal), stream(signal), end()}`: the backend on a FakeCtx. */
export async function unit(t, sdk, options) {
  const u = await unitBackend(t, sdk, options)
  const streams = []
  t.after(async () => { for (const s of streams) await s.cancel() })
  const world = {
    ...u,
    /** The snapshot the state route answers now. */
    snapshot: async () => (await (await world.route('state')).json()).state,
    /** One route call: the Response. */
    route: (key, body, signal) => u.ctx.route(key).fetch(requestOf(key, body, signal)),
    /** Opens the events route: `{response, sse}`. */
    async stream(signal) {
      const response = await world.route('events', undefined, signal)
      const sse = sseReader(response)
      streams.push(sse)
      return { response, sse }
    },
  }
  return world
}

/** A JSON answer: status and the two headers every JSON answer has (relayed surface). */
export async function jsonAnswer(response, status) {
  assert.equal(response.status, status, 'status')
  assert.equal(response.headers.get('content-type'), SURFACE.headers.contentType)
  assert.equal(response.headers.get('cache-control'), SURFACE.headers.cacheControl)
  return response.json()
}
const assertKeys = (value, keys) => assert.deepEqual(Object.keys(value).sort(), [...keys].sort())
/** 400 `invalid-request`, exactly, and the service never called. */
async function assertInvalid(w, key, body) {
  const answer = await jsonAnswer(await w.route(key, body), ST.invalid)
  assert.deepEqual(answer, { ok: false, code: CODE.invalidRequest })
  assert.deepEqual(w.handover.calls, { handOver: [], takeBack: [] }, 'the service was called for an invalid body')
}
/** A handOver body of exactly `bytes` UTF-8 bytes; `multibyte` pads with three-byte characters. */
function handOverBodyOf(bytes, multibyte) {
  const base = { sessionId: S.s1, principalKey: P.key }
  const room = bytes - Buffer.byteLength(json({ ...base, note: '' }))
  const wide = multibyte ? Math.floor(room / EXPECT.euroBytes) : 0
  const note = FIXTURE.euro.repeat(wide) + FIXTURE.padChar.repeat(room - wide * EXPECT.euroBytes)
  const text = json({ ...base, note })
  assert.equal(Buffer.byteLength(text), bytes, 'harness: the body has the wrong size')
  return text
}

// ------------------------------------------------------------------------------------------------

export function registerCUiBackendCases(sdk) {
  useCases(sdk)
  partitions(sdk)
  boundaries(sdk)
  decisions(sdk)
  transitions(sdk)
  routed(sdk)
  registerCuiBackendCases(sdk)
}

function useCases(sdk) {
  const id = 'UIB-UC-01'
  row(sdk, id, 'main', 'targets list the enabled, paired principals; handover → handOver(s, key) with the note omitted; 200 {ok, principal, state}; the session is marked', async (t) => {
    const w = await unit(t, sdk)
    w.handover.set({ principals: [principalRow(P), principalRow(Q, { online: true })] })
    const read = await jsonAnswer(await w.route('state'), ST.ok)
    assert.deepEqual(read, { ok: true, state: await w.snapshot() })
    assert.deepEqual(read.state.targets, [target(principalRow(P)), target(principalRow(Q, { online: true }))])
    const answer = await jsonAnswer(await w.route('handOver', { sessionId: S.s1, principalKey: P.key }), ST.ok)
    assert.equal(w.handover.calls.handOver.length, 1)
    const [args] = w.handover.calls.handOver
    assert.deepEqual(args.slice(0, EXPECT.noteArg), [S.s1, P.key])
    assert.equal(args[EXPECT.noteArg], undefined, 'an omitted note must be passed as omitted')
    assertKeys(answer, ['ok', 'principal', 'state'])
    assert.equal(answer.ok, true)
    assert.deepEqual(answer.principal, ref(P))
    assert.deepEqual(answer.state.marks, [{ sessionId: S.s1, principal: ref(P) }])
    assert.deepEqual(answer.state, await w.snapshot())
  })
  row(sdk, id, 'A1', 'a note is passed to handOver as given', async (t) => {
    const w = await unit(t, sdk)
    w.handover.set({ principals: [principalRow(P)] })
    await jsonAnswer(await w.route('handOver', { sessionId: S.s1, principalKey: P.key, note: FIXTURE.note }), ST.ok)
    assert.deepEqual(w.handover.calls.handOver, [[S.s1, P.key, FIXTURE.note]])
  })
  row(sdk, id, 'E1', 'a K3 refusal → 409 {ok: false, code, state}; nothing changes', async (t) => {
    const w = await unit(t, sdk)
    w.handover.set({ principals: [principalRow(P)] })
    const before = await w.snapshot()
    w.handover.script.handOver = { ok: false, code: K3.handOverCodes[0] }
    const answer = await jsonAnswer(await w.route('handOver', { sessionId: S.unknown, principalKey: P.key }), ST.refused)
    assert.deepEqual(answer, { ok: false, code: K3.handOverCodes[0], state: before })
    assert.deepEqual(await w.snapshot(), before)
  })
  row(sdk, id, 'E2', 'a body that is not JSON → 400 invalid-request; the service is not called', async (t) => {
    await assertInvalid(await unit(t, sdk), 'handOver', FIXTURE.notJson)
  })
  row(sdk, id, 'E3', 'the service throws → 500 {ok: false, code: operation-failed}', async (t) => {
    const w = await unit(t, sdk)
    w.handover.script.handOver = { throws: new Error(FIXTURE.failure) }
    const answer = await jsonAnswer(await w.route('handOver', { sessionId: S.s1, principalKey: P.key }), ST.failed)
    assert.deepEqual(answer, { ok: false, code: CODE.operationFailed })
  })

  const id2 = 'UIB-UC-02'
  row(sdk, id2, 'main', 'takeback → takeBack(s) with the note omitted; 200 {ok, state} exactly; the mark goes', async (t) => {
    const w = await unit(t, sdk)
    w.handover.set({ principals: [principalRow(P)], managed: [{ sessionId: S.s1, principal: P }] })
    assert.deepEqual((await w.snapshot()).marks, [{ sessionId: S.s1, principal: ref(P) }])
    const answer = await jsonAnswer(await w.route('takeBack', { sessionId: S.s1 }), ST.ok)
    assert.equal(w.handover.calls.takeBack.length, 1)
    assert.equal(w.handover.calls.takeBack[0][0], S.s1)
    assert.equal(w.handover.calls.takeBack[0][1], undefined, 'an omitted note must be passed as omitted')
    assert.deepEqual(answer, { ok: true, state: await w.snapshot() })
    assert.deepEqual(answer.state.marks, [])
  })
  row(sdk, id2, 'A1', 'a note is passed to takeBack as given', async (t) => {
    const w = await unit(t, sdk)
    w.handover.set({ managed: [{ sessionId: S.s1, principal: P }] })
    await jsonAnswer(await w.route('takeBack', { sessionId: S.s1, note: FIXTURE.note }), ST.ok)
    assert.deepEqual(w.handover.calls.takeBack, [[S.s1, FIXTURE.note]])
  })
  row(sdk, id2, 'E1', 'a K3 refusal → 409 {ok: false, code, state}; nothing changes', async (t) => {
    const w = await unit(t, sdk)
    const before = await w.snapshot()
    w.handover.script.takeBack = { ok: false, code: K3.takeBackCodes.at(-1) }
    const answer = await jsonAnswer(await w.route('takeBack', { sessionId: S.s2 }), ST.refused)
    assert.deepEqual(answer, { ok: false, code: K3.takeBackCodes.at(-1), state: before })
  })
  row(sdk, id2, 'E2', 'a body that is not the closed shape → 400; the service is not called', async (t) => {
    await assertInvalid(await unit(t, sdk), 'takeBack', { sessionId: S.s1, principalKey: P.key })
  })
  row(sdk, id2, 'E3', 'the service rejects → 500 operation-failed', async (t) => {
    const w = await unit(t, sdk)
    w.handover.script.takeBack = { rejects: new Error(FIXTURE.failure) }
    assert.deepEqual(await jsonAnswer(await w.route('takeBack', { sessionId: S.s1 }), ST.failed), { ok: false, code: CODE.operationFailed })
  })

  const id5 = 'UIB-UC-05'
  row(sdk, id5, 'main', 'events → 200 text/event-stream; the first frame is the snapshot; a change sends the new one', async (t) => {
    const w = await unit(t, sdk)
    const { response, sse } = await w.stream()
    assert.equal(response.status, ST.ok)
    assert.ok(response.headers.get('content-type')?.startsWith(SURFACE.headers.eventStream), 'content-type ' + response.headers.get('content-type'))
    assert.deepEqual(await sse.next(), await w.snapshot())
    w.handover.set({ principals: [principalRow(P, { online: true })], managed: [{ sessionId: S.s1, principal: P }] })
    const frame = await sse.next()
    assert.deepEqual(frame, await w.snapshot())
    assert.deepEqual(frame.marks, [{ sessionId: S.s1, principal: ref(P) }])
    assert.deepEqual(frame.targets, [target(principalRow(P, { online: true }))])
  })
  row(sdk, id5, 'E1', 'aborting the request ends its stream', async (t) => {
    const w = await unit(t, sdk)
    const abort = new AbortController()
    const { sse } = await w.stream(abort.signal)
    await sse.next()
    abort.abort()
    assert.ok(await sse.ended(), 'the stream did not end after its request was aborted')
  })
  row(sdk, id5, 'E2', 'the row unloading ends every open stream', async (t) => {
    const w = await unit(t, sdk)
    const a = await w.stream()
    const b = await w.stream()
    await a.sse.next()
    await b.sse.next()
    w.end()
    assert.ok(await a.sse.ended(), 'stream 1 did not end')
    assert.ok(await b.sse.ended(), 'stream 2 did not end')
  })
}

function partitions(sdk) {
  // UIB-EP-01: the targets filter (R-UI-10); one principal row per partition.
  const ep1 = [
    ['1', 'enabled, paired, online → listed, online', P, { online: true }, true],
    ['2', 'enabled, paired, offline → listed, offline', P, {}, true],
    ['3', 'disabled → not listed', X, { enabled: false, online: true }, false],
    ['4', 'not paired → not listed', U, { paired: false }, false],
    ['5', 'disabled and not paired → not listed', U, { paired: false, enabled: false }, false],
    ['6', 'nameless → listed with name null', Q, {}, true],
    ['7', 'any principal (no designated role since C-WIRE-2, q5) → listed like any', D, { online: true }, true],
  ]
  for (const [part, title, p, over, listed] of ep1) {
    row(sdk, 'UIB-EP-01', part, title, async (t) => {
      const w = await unit(t, sdk)
      const r = principalRow(p, over)
      w.handover.set({ principals: [r] })
      assert.deepEqual((await w.snapshot()).targets, listed ? [target(r)] : [])
    })
  }
  row(sdk, 'UIB-EP-01', '8', 'order = principals() order, the filtered rows skipped', async (t) => {
    const w = await unit(t, sdk)
    const rows = [principalRow(Q), principalRow(X, { enabled: false }), principalRow(D, { online: true }), principalRow(U, { paired: false }), principalRow(P)]
    w.handover.set({ principals: rows })
    assert.deepEqual((await w.snapshot()).targets, [rows[0], rows[2], rows[4]].map(target))
  })

  // UIB-EP-02: the handOver body.
  const valid = { sessionId: S.s1, principalKey: P.key }
  const ep2Invalid = [
    ['3', 'not JSON', FIXTURE.notJson],
    ['4', 'JSON but not an object (an array)', json([S.s1, P.key])],
    ['5', 'sessionId missing', { principalKey: P.key }],
    ['6', 'principalKey missing', { sessionId: S.s1 }],
    ['7', 'sessionId not a string', { ...valid, sessionId: FIXTURE.wrongType }],
    ['8', 'principalKey not a string', { ...valid, principalKey: FIXTURE.wrongType }],
    ['9', 'note not a string', { ...valid, note: FIXTURE.wrongType }],
    ['10', 'an extra key', { ...valid, [FIXTURE.extraKey]: FIXTURE.marker }],
    ['11', 'an empty body', ''],
    ['11b', 'JSON null', json(null)],
  ]
  row(sdk, 'UIB-EP-02', '1', 'valid without note → 200, the service called once', async (t) => {
    const w = await unit(t, sdk)
    w.handover.set({ principals: [principalRow(P)] })
    await jsonAnswer(await w.route('handOver', valid), ST.ok)
    assert.equal(w.handover.calls.handOver.length, 1)
  })
  row(sdk, 'UIB-EP-02', '2', 'valid with note → 200, the note passed', async (t) => {
    const w = await unit(t, sdk)
    w.handover.set({ principals: [principalRow(P)] })
    await jsonAnswer(await w.route('handOver', { ...valid, note: FIXTURE.note }), ST.ok)
    assert.equal(w.handover.calls.handOver[0][EXPECT.noteArg], FIXTURE.note)
  })
  for (const [part, title, body] of ep2Invalid) {
    row(sdk, 'UIB-EP-02', part, `${title} → 400 invalid-request; the service is not called`, async (t) => assertInvalid(await unit(t, sdk), 'handOver', body))
  }
  for (const [part, field] of [['12', 'sessionId'], ['12b', 'principalKey']]) {
    row(sdk, 'UIB-EP-02', part, `an empty-string ${field} is a valid body: passed unchanged; the service's refusal → 409 (${DECIDED.emptyIds})`, async (t) => {
      const w = await unit(t, sdk)
      const body = { ...valid, [field]: '' }
      const code = K3.handOverCodes[0]
      w.handover.script.handOver = { ok: false, code }
      const answer = await jsonAnswer(await w.route('handOver', body), ST.refused)
      assert.deepEqual(w.handover.calls.handOver.map((a) => a.slice(0, EXPECT.noteArg)), [[body.sessionId, body.principalKey]])
      assert.equal(answer.code, code)
    })
  }
  row(sdk, 'UIB-EP-03', '9', `an empty-string sessionId is passed to takeBack unchanged (${DECIDED.emptyIds})`, async (t) => {
    const w = await unit(t, sdk)
    w.handover.script.takeBack = { ok: false, code: K3.takeBackCodes[0] }
    await jsonAnswer(await w.route('takeBack', { sessionId: '' }), ST.refused)
    assert.equal(w.handover.calls.takeBack[0][0], '')
  })

  // UIB-EP-03: the takeBack body.
  const ep3Invalid = [
    ['3', 'not JSON', FIXTURE.notJson],
    ['4', 'JSON but not an object (a string)', json(S.s1)],
    ['5', 'sessionId missing', {}],
    ['6', 'sessionId not a string', { sessionId: FIXTURE.wrongType }],
    ['7', 'note not a string', { sessionId: S.s1, note: FIXTURE.wrongType }],
    ['8', 'an extra key (principalKey)', { sessionId: S.s1, principalKey: P.key }],
    ['8b', 'an extra key (other)', { sessionId: S.s1, [FIXTURE.extraKey]: FIXTURE.marker }],
  ]
  row(sdk, 'UIB-EP-03', '1', 'valid → 200, takeBack called once', async (t) => {
    const w = await unit(t, sdk)
    w.handover.set({ managed: [{ sessionId: S.s1, principal: P }] })
    await jsonAnswer(await w.route('takeBack', { sessionId: S.s1 }), ST.ok)
    assert.equal(w.handover.calls.takeBack.length, 1)
  })
  row(sdk, 'UIB-EP-03', '2', 'valid with note → 200, the note passed', async (t) => {
    const w = await unit(t, sdk)
    w.handover.set({ managed: [{ sessionId: S.s1, principal: P }] })
    await jsonAnswer(await w.route('takeBack', { sessionId: S.s1, note: FIXTURE.note }), ST.ok)
    assert.deepEqual(w.handover.calls.takeBack, [[S.s1, FIXTURE.note]])
  })
  for (const [part, title, body] of ep3Invalid) {
    row(sdk, 'UIB-EP-03', part, `${title} → 400 invalid-request; the service is not called`, async (t) => assertInvalid(await unit(t, sdk), 'takeBack', body))
  }

  // UIB-EP-06: the surface.
  row(sdk, 'UIB-EP-06', '1', 'UI_ROUTE is frozen with exactly the four paths', async (t) => {
    const { mod } = await unitBackend(t, sdk)
    assert.ok(Object.isFrozen(mod.UI_ROUTE), 'UI_ROUTE is not frozen')
    assert.deepEqual({ ...mod.UI_ROUTE }, Object.fromEntries(Object.entries(SURFACE.routes).map(([k, [, p]]) => [k, p])))
  })
  row(sdk, 'UIB-EP-06', '2', 'provideUi: the four routes (methods, buffered), each inside an effect, and no service', async (t) => {
    const { ctx } = await unitBackend(t, sdk)
    assert.deepEqual(ctx.provided, [], 'a service was provided')
    assert.equal(ctx.routes.length, Object.keys(SURFACE.routes).length)
    for (const [key, [method, routePath]] of Object.entries(SURFACE.routes)) {
      const r = ctx.route(key)
      assert.deepEqual([...r.methods], [method], routePath + ' methods')
      assert.equal(r.requestBody, SURFACE.requestBody)
      assert.equal(typeof r.fetch, 'function')
      assert.ok(ctx.routes.find((x) => x.route === r).inEffect, routePath + ' registered outside an effect')
    }
  })
  row(sdk, 'UIB-EP-06', '4', 'no card, notice or record surface: the snapshot holds marks and targets only', async (t) => {
    const w = await unit(t, sdk)
    assertKeys(await w.snapshot(), SURFACE.snapshotKeys)
  })
  row(sdk, 'UIB-EP-06', '5', 'the snapshot shape: marks and targets with their keys', async (t) => {
    const w = await unit(t, sdk)
    w.handover.set({ principals: [principalRow(P, { online: true })], managed: [{ sessionId: S.s1, principal: P }] })
    const s = await w.snapshot()
    assertKeys(s, SURFACE.snapshotKeys)
    assertKeys(s.marks[0], ['principal', 'sessionId'])
    assertKeys(s.marks[0].principal, SURFACE.refKeys)
    assertKeys(s.targets[0], SURFACE.targetKeys)
  })
  row(sdk, 'UIB-EP-06', '6', 'marks = managed() in its order, names as managed() gives them', async (t) => {
    const w = await unit(t, sdk)
    const managed = [{ sessionId: S.s2, principal: Q }, { sessionId: S.s1, principal: P }, { sessionId: S.s3, principal: { ...P, name: FIXTURE.renamed } }]
    w.handover.set({ managed })
    assert.deepEqual((await w.snapshot()).marks, managed.map((m) => ({ sessionId: m.sessionId, principal: ref(m.principal) })))
  })
}

function boundaries(sdk) {
  const id2 = 'UIB-BVA-02'
  const limit = SURFACE.maxBodyBytes
  row(sdk, id2, '1', `a handOver body of exactly ${limit} ASCII bytes → accepted (the service called)`, async (t) => {
    const w = await unit(t, sdk)
    w.handover.set({ principals: [principalRow(P)] })
    await jsonAnswer(await w.route('handOver', handOverBodyOf(limit, false)), ST.ok)
    assert.equal(w.handover.calls.handOver.length, 1)
  })
  row(sdk, id2, '2', `${limit + 1} ASCII bytes → 400 invalid-request`, async (t) => {
    await assertInvalid(await unit(t, sdk), 'handOver', handOverBodyOf(limit + EXPECT.oneByte, false))
  })
  row(sdk, id2, '3', `exactly ${limit} UTF-8 bytes of mostly three-byte characters → accepted`, async (t) => {
    const w = await unit(t, sdk)
    w.handover.set({ principals: [principalRow(P)] })
    await jsonAnswer(await w.route('handOver', handOverBodyOf(limit, true)), ST.ok)
    assert.equal(w.handover.calls.handOver.length, 1)
  })
  row(sdk, id2, '4', `${limit + 1} UTF-8 bytes in far fewer than ${limit} UTF-16 units → 400 (bytes are counted, not characters)`, async (t) => {
    const body = handOverBodyOf(limit + EXPECT.oneByte, true)
    assert.ok(body.length < limit, 'harness: the body is not short in UTF-16 units')
    await assertInvalid(await unit(t, sdk), 'handOver', body)
  })
  row(sdk, id2, '5', `a takeBack body of ${limit + 1} bytes → 400`, async (t) => {
    const room = limit + EXPECT.oneByte - Buffer.byteLength(json({ sessionId: S.s1, note: '' }))
    await assertInvalid(await unit(t, sdk), 'takeBack', json({ sessionId: S.s1, note: FIXTURE.padChar.repeat(room) }))
  })
  const id3 = 'UIB-BVA-03'
  for (const [part, n] of [['0', EXPECT.noTargets], ['1', EXPECT.oneTarget], ['2', EXPECT.twoTargets]]) {
    row(sdk, id3, part, `${n} enabled, paired principal(s) (beside a disabled and an unpaired one) → ${n} target(s)`, async (t) => {
      const w = await unit(t, sdk)
      const eligible = [principalRow(P), principalRow(Q, { online: true })].slice(0, n)
      w.handover.set({ principals: [principalRow(X, { enabled: false }), ...eligible, principalRow(U, { paired: false })] })
      assert.deepEqual((await w.snapshot()).targets, eligible.map(target))
    })
  }

  // UIB-BVA-05: the note, bounded by the connector's live maxMessageBytes in UTF-8 bytes, over both routes.
  const max = FIXTURE.noteBytes
  const wide = FIXTURE.euro.repeat(Math.floor(max / EXPECT.euroBytes)) + FIXTURE.padChar.repeat(max % EXPECT.euroBytes)
  const notes = [
    ['1', `${max} ASCII bytes → accepted`, FIXTURE.padChar.repeat(max), true],
    ['2', `${max + 1} ASCII bytes → 400 limit-exceeded`, FIXTURE.padChar.repeat(max + EXPECT.oneByte), false],
    ['3', `${max} bytes of mostly three-byte characters → accepted`, wide, true],
    ['4', `${max + 1} bytes in fewer than ${max} characters → 400 limit-exceeded (bytes, not characters)`, wide + FIXTURE.padChar, false],
  ]
  for (const key of ['handOver', 'takeBack']) {
    for (const [part, title, note, accepted] of notes) {
      row(sdk, 'UIB-BVA-05', `${part} ${key}`, `a ${key} note of ${title}`, async (t) => {
        const w = await unit(t, sdk, { maxNoteBytes: () => max })
        w.handover.set({ principals: [principalRow(P)], managed: key === 'takeBack' ? [{ sessionId: S.s1, principal: P }] : [] })
        const response = await w.route(key, { sessionId: S.s1, ...(key === 'handOver' ? { principalKey: P.key } : {}), note })
        if (!accepted) assert.deepEqual(await jsonAnswer(response, ST.invalid), { ok: false, code: CODE.limitExceeded })
        else await jsonAnswer(response, ST.ok)
        assert.equal(w.handover.calls[key].length, accepted ? 1 : 0, 'calls of the service')
      })
    }
  }
  row(sdk, 'UIB-BVA-05', '5', 'the bound is read at each request: raised, the refused note is accepted', async (t) => {
    let bound = max
    const w = await unit(t, sdk, { maxNoteBytes: () => bound })
    w.handover.set({ principals: [principalRow(P)] })
    const body = { sessionId: S.s1, principalKey: P.key, note: FIXTURE.padChar.repeat(max + EXPECT.oneByte) }
    await jsonAnswer(await w.route('handOver', body), ST.invalid)
    bound = max + EXPECT.oneByte
    await jsonAnswer(await w.route('handOver', body), ST.ok)
  })
}

function decisions(sdk) {
  // UIB-DT-03: the hand-over routes.
  const routes = [
    ['handOver', { sessionId: S.s1, principalKey: P.key }, K3.handOverCodes],
    ['takeBack', { sessionId: S.s1 }, K3.takeBackCodes],
  ]
  for (const [key, body, codes] of routes) {
    row(sdk, 'UIB-DT-03', `rule 1 ${key}`, `${key}: valid body, service ok → 200 with exactly the relayed keys`, async (t) => {
      const w = await unit(t, sdk)
      w.handover.set({ principals: [principalRow(P)], managed: key === 'takeBack' ? [{ sessionId: S.s1, principal: P }] : [] })
      const answer = await jsonAnswer(await w.route(key, body), ST.ok)
      assertKeys(answer, key === 'handOver' ? ['ok', 'principal', 'state'] : ['ok', 'state'])
      assert.equal(answer.ok, true)
      assert.deepEqual(answer.state, await w.snapshot())
    })
    for (const code of codes) {
      row(sdk, 'UIB-DT-03', `rule 2 ${key} ${code}`, `${key}: service refuses ${code} → 409 {ok: false, code, state}; the snapshot unchanged`, async (t) => {
        const w = await unit(t, sdk)
        w.handover.set({ principals: [principalRow(P)] })
        const before = await w.snapshot()
        w.handover.script[key] = { ok: false, code }
        assert.deepEqual(await jsonAnswer(await w.route(key, body), ST.refused), { ok: false, code, state: before })
        assert.deepEqual(await w.snapshot(), before)
      })
    }
    row(sdk, 'UIB-DT-03', `rule 3 ${key}`, `${key}: invalid body → 400 exactly; not called`, async (t) => assertInvalid(await unit(t, sdk), key, { ...body, [FIXTURE.extraKey]: true }))
    for (const [rule, how, script] of [['4', 'throws', { throws: new Error(FIXTURE.failure) }], ['5', 'rejects', { rejects: new Error(FIXTURE.failure) }]]) {
      row(sdk, 'UIB-DT-03', `rule ${rule} ${key}`, `${key}: the service ${how} → 500 {ok: false, code: operation-failed} exactly`, async (t) => {
        const w = await unit(t, sdk)
        w.handover.script[key] = script
        const answer = await jsonAnswer(await w.route(key, body), ST.failed)
        assert.deepEqual(answer, { ok: false, code: CODE.operationFailed })
        assert.ok(!json(answer).includes(FIXTURE.failure), 'the error leaked')
      })
    }
  }
}

function transitions(sdk) {
  // UIB-ST-03: the backend lifecycle.
  const id = 'UIB-ST-03'
  row(sdk, id, '#1', 'provided --ctx disposal--> every route disposed', async (t) => {
    const { ctx } = await unitBackend(t, sdk)
    ctx.dispose()
    assert.deepEqual([...ctx.disposed].sort(), Object.values(SURFACE.routes).map(([, p]) => 'route:' + p).sort())
  })
  row(sdk, id, '#6', 'ended: streams end, no hand-over listener is left', async (t) => {
    const w = await unit(t, sdk)
    const { sse } = await w.stream()
    await sse.next()
    w.end()
    assert.ok(await sse.ended(), 'the stream did not end')
    assert.equal(w.handover.listeners.size, EXPECT.noListeners, 'an onChange listener is left')
  })
  row(sdk, id, '#7', 'ended --end--> no throw, each route disposed once', async (t) => {
    const w = await unit(t, sdk)
    w.end()
    w.end()
    assert.equal(w.ctx.disposed.length, Object.keys(SURFACE.routes).length)
  })
  for (const at of [0, Object.keys(SURFACE.routes).length - 1]) {
    row(sdk, id, `#9 (route ${at + 1})`, 'a route path another row holds: the same error is thrown, the routes before it are disposed and no hand-over listener is left', async (t) => {
      const ctx = new FakeCtx({ throwAt: at })
      const { handover, provide } = await provideTo(sdk, ctx)
      assert.throws(provide, (error) => error?.message === FIXTURE.failure)
      assert.equal(ctx.disposed.length, at, 'routes left registered')
      assert.equal(handover.listeners.size, EXPECT.noListeners, 'an onChange listener is left')
    })
  }

  // UIB-ST-04: the stream, one frame per change.
  const id4 = 'UIB-ST-04'
  const changes = [
    ['#2a', 'a hand-over onChange', (w) => w.handover.patch(P.key, { online: true })],
    ['#2n', 'a hand over through the route', (w) => w.route('handOver', { sessionId: S.s1, principalKey: P.key })],
    ['#2o', 'a take back through the route', (w) => w.route('takeBack', { sessionId: S.s2 })],
  ]
  row(sdk, id4, '#1', 'open → the first frame at once is the snapshot, then nothing without a change', async (t) => {
    const w = await unit(t, sdk)
    const { sse } = await w.stream()
    assert.deepEqual(await sse.next(), await w.snapshot())
    await sse.quiet()
  })
  for (const [n, title, act] of changes) {
    row(sdk, id4, n, `${title} → exactly one frame, the new snapshot`, async (t) => {
      const w = await unit(t, sdk)
      w.handover.set({ principals: [principalRow(P)], managed: [{ sessionId: S.s2, principal: P }] })
      const { sse } = await w.stream()
      await sse.next()
      await act(w)
      await sse.settle()
      const frames = sse.rest()
      assert.equal(frames.length, EXPECT.oneFrame, 'frames: ' + json(frames))
      assert.deepEqual(frames[0], await w.snapshot())
    })
  }
  row(sdk, id4, '#2m', `a hand-over onChange with nothing changed → still exactly one frame (${DECIDED.noOpFrame})`, async (t) => {
    const w = await unit(t, sdk)
    const { sse } = await w.stream()
    const first = await sse.next()
    w.handover.fire()
    await sse.settle()
    assert.deepEqual(sse.rest(), [first])
  })
  row(sdk, id4, '#5', 'two streams each get every change', async (t) => {
    const w = await unit(t, sdk)
    const a = await w.stream()
    const b = await w.stream()
    await a.sse.next()
    await b.sse.next()
    w.handover.set({ principals: [principalRow(P)] })
    assert.deepEqual(await a.sse.next(), await w.snapshot())
    assert.deepEqual(await b.sse.next(), await w.snapshot())
  })
  row(sdk, id4, '#3', 'an aborted stream gets no more frames; the others go on', async (t) => {
    const w = await unit(t, sdk)
    const abort = new AbortController()
    const a = await w.stream(abort.signal)
    const b = await w.stream()
    await a.sse.next()
    await b.sse.next()
    abort.abort()
    assert.ok(await a.sse.ended(), 'the aborted stream did not end')
    w.handover.set({ principals: [principalRow(P)] })
    assert.deepEqual(await b.sse.next(), await w.snapshot())
  })
}

function routed(sdk) {
  const id = 'UIB-UC-07'
  const R = FIXTURE.routeIds
  const N = FIXTURE.routeNames
  const targetOf = async (snapshot, key) => (await snapshot()).targets.find((x) => x.key === key)
  row(sdk, id, '1', 'real hand-over service: a principal connects → green; disconnects → red (no reload)', async (t) => {
    const { w, snapshot } = await routedBackend(t, sdk)
    const p = w.principal(R.p, { name: N.p })
    await eventually(async () => (await targetOf(snapshot, p))?.online === false, 'P listed offline')
    w.presence.connect(p)
    await eventually(async () => (await targetOf(snapshot, p))?.online === true, 'P online')
    w.presence.disconnect(p)
    await eventually(async () => (await targetOf(snapshot, p))?.online === false, 'P offline again')
  }, TR)
  row(sdk, id, '2', 'a rename shows in targets and in marks', async (t) => {
    const { w, snapshot, ctx } = await routedBackend(t, sdk)
    const p = w.principal(R.p, { name: N.p })
    w.session(S.s1)
    const answer = await jsonAnswer(await ctx.route('handOver').fetch(requestOf('handOver', { sessionId: S.s1, principalKey: p })), ST.ok)
    assert.deepEqual(answer.state.marks.map((m) => [m.sessionId, m.principal.key]), [[S.s1, p]])
    await w.pairs.setName(p, N.renamed)
    await eventually(async () => (await targetOf(snapshot, p))?.name === N.renamed && (await snapshot()).marks[0]?.principal.name === N.renamed, 'the new name in targets and marks')
  }, TR)
  row(sdk, id, '3', 'a disabled entry leaves the targets', async (t) => {
    const { w, snapshot } = await routedBackend(t, sdk)
    const p = w.principal(R.p, { name: N.p })
    await eventually(async () => (await targetOf(snapshot, p)), 'P listed')
    w.tokens.disable(R.p)
    await eventually(async () => (await targetOf(snapshot, p)) === undefined, 'P leaves the targets')
  }, TR)
  row(sdk, id, '4', 'an entry that pairs joins the targets; an unpaired one is not listed', async (t) => {
    const { w, snapshot } = await routedBackend(t, sdk)
    w.principal(R.later, { paired: false })
    await quiet()
    assert.deepEqual((await snapshot()).targets, [])
    const key = w.pairs.bind(R.later, N.later)
    await eventually(async () => (await targetOf(snapshot, key))?.name === N.later, 'the paired principal listed')
  }, TR)
  row(sdk, id, '5', 'hand over then take back through the routes: the mark comes and goes; a second hand over is 409 conflict', async (t) => {
    const { w, snapshot, ctx } = await routedBackend(t, sdk)
    const p = w.principal(R.p, { name: N.p })
    const q = w.principal(R.q)
    w.session(S.s1)
    const send = (key, body) => ctx.route(key).fetch(requestOf(key, body))
    await jsonAnswer(await send('handOver', { sessionId: S.s1, principalKey: p }), ST.ok)
    const conflict = await jsonAnswer(await send('handOver', { sessionId: S.s1, principalKey: q }), ST.refused)
    assert.equal(conflict.ok, false)
    assert.ok(K3.handOverCodes.includes(conflict.code), 'not a K3 code: ' + conflict.code)
    assert.deepEqual(conflict.state.marks.map((m) => m.principal.key), [p])
    const back = await jsonAnswer(await send('takeBack', { sessionId: S.s1 }), ST.ok)
    assert.deepEqual(back.state.marks, [])
    assert.deepEqual((await snapshot()).marks, [])
    const again = await jsonAnswer(await send('takeBack', { sessionId: S.s1 }), ST.refused)
    assert.ok(K3.takeBackCodes.includes(again.code), 'not a K3 code: ' + again.code)
  }, TR)
}
