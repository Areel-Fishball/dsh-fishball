/**
 * R6: connecting an existing DSH. Techniques: EP (what was typed, how an attempt ends), DT (the typed web address → the endpoint),
 * ST (the requests' order; an attempt stopped at each of its points, and what it still asks for once the held answer comes; a second attempt).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { deferred, settle } from 'fishball-test-helpers/wait'
import { TARGET, TIME, TYPED } from './constants.mjs'
import { guideWorld, targetsStandIn } from './world.mjs'
import { assertWords } from './words.mjs'

const { route: ROUTE, endpoint: ENDPOINT, http: HTTP } = TARGET
const show = (value) => JSON.stringify(value)
/** The model with the address and the token typed in. */
function typed(t, { url = TYPED.url, token = TYPED.token, ...answers } = {}) {
  const w = guideWorld(t)
  const agents = targetsStandIn(w, { accepts: TYPED.token, ...answers })
  agents.type({ url, token })
  return { w, agents, field: () => { const { url, token } = agents.get(); return { url, token } }, async ends(joining) { await w.pass(TIME.attemptMs); return joining } }
}
/** The requests that change something, by their names. */
const steps = (w) => w.sent.filter(({ path, body }) => path === undefined || body !== undefined).map(({ path, call }) => path ?? call)
/** The token stands in the credential and in no other request. */
function assertTokenKept(w, token) {
  assert.deepEqual(w.sent.filter((one) => show(one).includes(token)).map(({ call, path }) => call ?? path), ['credentials.set'])
}
const saysWhy = (state) => assertWords((t) => t.dsh.join[state], 'join state ' + state)

export function registerJoinCases() {
  for (const [part, url, token] of [['no token', TYPED.url, ''], ['a blank token', TYPED.url, ' \t'], ['no address', '', TYPED.token], ['a blank address', '  ', TYPED.token], ['neither', '', '']]) {
    caseTest('GUIDE-JOIN-EP-01', part, part + ' → state empty, nothing is sent', async (t) => {
      const { w, agents, ends } = typed(t, { url, token })
      assert.equal(await ends(agents.join()), false)
      assert.equal(agents.get().state, 'empty')
      assert.deepEqual(w.sent, [])
      saysWhy('empty')
    })
  }

  for (const [url, endpoint] of [
    ['http://127.0.0.1:5173', 'http://127.0.0.1:5173'], ['http://127.0.0.1:5173/', 'http://127.0.0.1:5173'], ['  http://127.0.0.1:5173  ', 'http://127.0.0.1:5173'],
    ['127.0.0.1:5173', 'http://127.0.0.1:5173'], ['localhost:5173', 'http://localhost:5173'], ['fbtest.example', 'http://fbtest.example'], ['fbtest.example/dsh', 'http://fbtest.example/dsh'],
    ['https://fbtest.example', 'https://fbtest.example'], ['HTTPS://fbtest.example', 'https://fbtest.example'],
    ['https://fbtest.example/dsh', 'https://fbtest.example/dsh'], ['https://fbtest.example/a/b//', 'https://fbtest.example/a/b'],
    ['https://fbtest.example/dsh/?token=FBTEST#view=main', 'https://fbtest.example/dsh'], ['https://fbtest.example#FBTEST', 'https://fbtest.example'],
    ['https://fbtest.example/api/agent/mcp', 'https://fbtest.example'], ['https://fbtest.example/dsh/api/agent/mcp/', 'https://fbtest.example/dsh'], ['fbtest.example/api/agent/mcp?a=1', 'http://fbtest.example'],
  ]) {
    caseTest('GUIDE-JOIN-DT-02', show(url), 'the web address ' + show(url) + ' is added as ' + endpoint + ENDPOINT, async (t) => {
      const { w, agents, ends } = typed(t, { url })
      assert.equal(await ends(agents.join()), true)
      assert.deepEqual(w.posts(ROUTE.add), [{ url: endpoint + ENDPOINT }])
    })
  }

  caseTest('GUIDE-JOIN-ST-03', 'connected', 'add, read the list, write the token under the target\'s own name, retry, wait → true; the token is gone from the page, the target stays', async (t) => {
    const { w, agents, field, ends } = typed(t, { token: `  ${TYPED.token}\n` })
    const joining = agents.join()
    assert.equal(agents.get().state, 'waiting')
    saysWhy('waiting')
    assert.equal(await ends(joining), true)
    assert.deepEqual(steps(w), [ROUTE.add, 'credentials.set', ROUTE.retry])
    const [added, read, set] = [ROUTE.add, ROUTE.list, 'credentials.set'].map((name) => w.sent.findIndex(({ path, call }) => (path ?? call) === name))
    assert.ok(added < read && read < set, 'the list is read between the add and the token: ' + show([added, read, set]))
    assert.deepEqual(w.calls('credentials.set'), [[TARGET.tokenRef(1), TYPED.token]])
    assert.deepEqual(w.posts(ROUTE.retry), [{ targetId: TARGET.id(1) }])
    assert.deepEqual([agents.get().state, field().token], ['', ''])
    assert.deepEqual([...w.targets.keys()], [TARGET.id(1)])
    assertTokenKept(w, TYPED.token)
  })

  for (const [part, options, state] of [
    ['a wrong token', { token: TYPED.wrong, failure: TARGET.refused }, 'refused'],
    ['nobody at the address', { accepts: undefined, failure: TARGET.unreachable }, 'unreachable'],
    ['a connector that is too old', { accepts: undefined, failure: TARGET.incompatible }, 'incompatible'],
    ['a DSH that does not prove itself (an older connector)', { accepts: undefined, failure: TARGET.unproven }, 'unproven'],
    ['no answer at all', { link: () => ({ state: TARGET.state.connecting }) }, 'unreachable'],
  ]) {
    caseTest('GUIDE-JOIN-DT-04', part, part + ' → false, state ' + state + ', the added target is removed, what was typed stays', async (t) => {
      const { w, agents, field, ends } = typed(t, options)
      const before = field()
      assert.equal(await ends(agents.join()), false)
      assert.equal(agents.get().state, state)
      saysWhy(state)
      assert.deepEqual(w.posts(ROUTE.remove).map(({ targetId }) => targetId), [TARGET.id(1)])
      assert.equal(w.targets.size, 0)
      assert.deepEqual(field(), before)
      assertTokenKept(w, before.token)
    })
  }

  for (const code of TARGET.refusals) {
    caseTest('GUIDE-JOIN-DT-05', code, `the add is refused with ${code} → state ${code}; no token is written and nothing removed`, async (t) => {
      const { w, agents, field, ends } = typed(t, { add: () => ({ status: HTTP.conflict, json: { ok: false, code } }) })
      const before = field()
      assert.equal(await ends(agents.join()), false)
      assert.equal(agents.get().state, code)
      saysWhy(code)
      assert.deepEqual(steps(w), [ROUTE.add])
      assert.deepEqual(field(), before)
    })
  }
  for (const [part, answer] of [['another refusal', { status: HTTP.conflict, json: { ok: false, code: 'fbtest-unknown' } }], ['no answer', { status: 0 }], ['core unavailable', { status: HTTP.unavailable, json: { code: 'TARGETS_UNAVAILABLE' } }]]) {
    caseTest('GUIDE-JOIN-DT-05', part, `the add meets ${part} → a state with words, and no token is written`, async (t) => {
      const { w, agents, ends } = typed(t, { add: () => answer })
      assert.equal(await ends(agents.join()), false)
      assert.ok(!['', 'waiting'].includes(agents.get().state))
      saysWhy(agents.get().state)
      assert.deepEqual(w.calls('credentials.set'), [])
    })
  }
  for (const [part, prepare] of [
    ['the token cannot be written', (w) => { w.remote.credentials = { set: w.method('credentials.set', 2, () => ({ ok: false, error: { message: 'fbtest refusal' } })) } }],
    ['the list cannot be read', (w) => { w.routes[ROUTE.list] = () => ({ status: HTTP.unavailable }) }],
  ]) {
    caseTest('GUIDE-JOIN-DT-06', part, part + ' after the add → false, a state with words, the added target is removed', async (t) => {
      const { w, agents, field, ends } = typed(t)
      const before = field()
      prepare(w)
      assert.equal(await ends(agents.join()), false)
      assert.ok(!['', 'waiting'].includes(agents.get().state))
      saysWhy(agents.get().state)
      assert.equal(w.targets.size, 0)
      assert.deepEqual(field(), before)
    })
  }

  /** The points an attempt can be stopped at: while a request is held, and while it waits. */
  for (const [part, held] of [['during the add', ROUTE.add], ['during the list', ROUTE.list], ['during the retry', ROUTE.retry], ['while it waits', undefined]]) {
    caseTest('GUIDE-JOIN-ST-07', part, `stopped ${part} → false, the page asks for nothing more, the added target is removed, what was typed stays`, async (t) => {
      const { w, agents, field, ends } = typed(t, { link: ({ waited }) => ({ state: waited < TIME.laterMs ? TARGET.state.connecting : TARGET.state.connected }) })
      const before = field()
      const gate = deferred()
      if (held !== undefined) { const usual = w.routes[held]; w.routes[held] = async (body) => { const answer = usual(body); await gate.promise; return answer } }
      const joining = agents.join()
      await w.pass(TIME.shortMs)
      agents.stop()
      gate.resolve()
      assert.equal(await ends(joining), false)
      assert.equal(agents.get().state, '')
      assert.equal(w.targets.size, 0)
      assert.deepEqual(field(), before)
    })
  }
  /** Stopped while the answer of `held` is out: the requests that may no longer follow it. The target exists already, so it is taken away. */
  const LATE = [['the add', ROUTE.add, []], ['the token', 'credentials.set', ['credentials.set']]]
  /** Holds the answer of `held`, which does its work at once, as a DSH whose answer is slow does. */
  function holdAnswer(w, held) {
    const gate = deferred()
    if (held === ROUTE.add) {
      const usual = w.routes[held]
      w.routes[held] = async (body) => { const answer = usual(body); await gate.promise; return answer }
    } else w.remote.credentials = { set: w.method(held, 2, async (ref, value) => { w.credentials.set(ref, value); await gate.promise; return { ok: true, value: undefined } }) }
    return gate
  }
  for (const [part, held, tokens] of LATE) {
    caseTest('GUIDE-JOIN-ST-10', part, `stopped while ${part} is unanswered, answered later → no ${held === ROUTE.add ? 'token is written, no ' : ''}connection asked for, the target is removed, and the page shows neither a failure nor a connection`, async (t) => {
      const { w, agents, field, ends } = typed(t)
      const before = field()
      const gate = holdAnswer(w, held)
      const joining = agents.join()
      await w.pass(TIME.shortMs)
      assert.equal(steps(w).at(-1), held)
      agents.stop()
      const shown = []
      agents.subscribe(() => shown.push(agents.get().state))
      gate.resolve()
      assert.equal(await ends(joining), false)
      assert.deepEqual(w.calls('credentials.set').map(() => 'credentials.set'), tokens)
      assert.deepEqual(w.posts(ROUTE.retry), [])
      assert.deepEqual(w.posts(ROUTE.remove).map(({ targetId }) => targetId), [TARGET.id(1)])
      assert.equal(w.targets.size, 0)
      assert.deepEqual([agents.get().state, shown.filter((state) => state !== '')], ['', []])
      assert.deepEqual(field(), before)
    })
    caseTest('GUIDE-JOIN-ST-11', part, `stopped while ${part} is unanswered and Connect pressed again before the answer → the second attempt alone writes its token and connects; one target is left`, async (t) => {
      const { w, agents, ends } = typed(t)
      const gate = holdAnswer(w, held)
      const first = agents.join()
      await w.pass(TIME.shortMs)
      agents.stop()
      const second = agents.join()
      await settle()
      gate.resolve()
      assert.equal(await ends(second), true, 'state ' + agents.get().state)
      assert.equal(await first, false)
      assert.deepEqual([...w.targets.keys()], [TARGET.id(2)])
      assert.deepEqual(w.posts(ROUTE.retry), [{ targetId: TARGET.id(2) }])
      assert.deepEqual(w.calls('credentials.set').map(([ref]) => ref), [...tokens.map(() => TARGET.tokenRef(1)), TARGET.tokenRef(2)])
      assert.deepEqual([agents.get().state, agents.get().token], ['', ''])
    })
  }
  caseTest('GUIDE-JOIN-ST-08', 'a wrong token, then the right one', 'the second attempt adds, writes the new token and connects; one target is left', async (t) => {
    const { w, agents, ends } = typed(t, { token: TYPED.wrong, failure: TARGET.refused })
    assert.equal(await ends(agents.join()), false)
    agents.type({ token: TYPED.token })
    assert.equal(agents.get().state, '')
    assert.equal(await ends(agents.join()), true)
    assert.deepEqual([...w.targets.keys()], [TARGET.id(2)])
    assert.deepEqual(w.calls('credentials.set').at(-1), [TARGET.tokenRef(2), TYPED.token])
  })
  caseTest('GUIDE-JOIN-ST-09', 'stopped, then at once again', 'an attempt stopped while it waits and Connect pressed at once → the second attempt connects; it is not refused for the first one\'s own target', async (t) => {
    const { w, agents, ends } = typed(t)
    const first = agents.join()
    await w.pass(TIME.shortMs)
    agents.stop()
    const second = agents.join()
    await settle()
    assert.equal(await ends(second), true, 'state ' + agents.get().state)
    assert.equal(await first, false)
    assert.equal(w.targets.size, 1)
  })
}
