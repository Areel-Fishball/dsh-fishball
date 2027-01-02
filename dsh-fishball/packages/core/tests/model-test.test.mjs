/**
 * The test message of the guide's model step (src/model/test.js) over a made-up model service, and its request at the agents' adapter.
 * Real providers' failures and the real DSH-NTR are in the design's trial record. Techniques: DT (how the request ends → the result), ST (one
 * test a model; once more; another choice; a changed key while it runs and after it), BVA (the limit), EP (bodies of the route).
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { importBound } from 'fishball-test-helpers/bind'

const SRC = path.join(import.meta.dirname, '..', 'src')
const row = (id, title, fn) => test(`MODT-${id} ${title}`, { timeout: 10_000 }, fn)
const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms))
const A = Object.freeze({ provider: 'p', model: 'a' })
const B = Object.freeze({ provider: 'p', model: 'b' })
const finish = (kind, failure) => ({ type: 'finish', reason: { kind, ...(failure === undefined ? {} : { failure }) } })
const TEXT = { type: 'text-delta', index: 0, text: 'OK' }

/** DSH's model service; `answers` are what each call streams, or a promise of it; a call without one never ends, whatever its signal says. */
function service() {
  const seen = { calls: [], requests: [], answers: [] }
  return Object.assign(seen, {
    listConfigurableProviders: () => [{ settingsNs: 'provider-row' }],
    async prepareCall(config, signal) {
      seen.calls.push({ config, signal })
      const answer = seen.answers.shift()
      if (answer instanceof Error) throw answer
      return { config: { ...config, maxTokens: 9 }, async * stream(request) { seen.requests.push(request); yield * await (answer ?? new Promise(() => {})) } }
    },
  })
}
async function world({ limitMs } = {}) {
  const { createModelTest, registerModelTest } = await importBound(path.join(SRC, 'model', 'test.js'))
  const llm = service()
  const logger = { warn() {} }
  return { llm, logger, registerModelTest, test: createModelTest({ llm: () => llm, logger, limitMs }) }
}
const stateOf = ([{ state, problem }]) => (problem === undefined ? state : `${state} ${problem}`)

row('01', 'one short question in the chosen model\'s own request: no session, no tools, no purpose', async () => {
  const { llm, test: it } = await world()
  llm.answers.push([TEXT, finish('stop')])
  assert.deepEqual(it.look([{ ...A, reasoningEffort: 'high' }]), [{ ...A, state: 'testing' }])
  await tick()
  assert.deepEqual(it.look([A]), [{ ...A, state: 'ok' }])
  const { signal, messages, ...request } = llm.requests[0]
  assert.deepEqual(request, { ...A, reasoningEffort: 'high', maxTokens: 9 })
  assert.deepEqual(messages, [{ role: 'user', content: [{ type: 'text', text: 'Reply with OK.' }] }])
  assert.ok(signal instanceof AbortSignal)
})
for (const [part, answer, expected] of [
  ['cut at the length', [TEXT, finish('max-tokens')], 'ok'], ['only a whole block', [{ type: 'block-end', index: 0, block: { type: 'text', text: 'OK' } }, finish('stop')], 'ok'],
  ['an empty answer', [finish('stop')], 'failed silent'], ['no end', [TEXT], 'failed silent'], ['words, then an error', [TEXT, finish('error', { code: 'AUTH' })], 'failed sign-in'],
  ...[['AUTH', 'sign-in'], ['MISSING_CREDENTIAL', 'sign-in'], ['ACCOUNT_SIGN_IN_REQUIRED', 'sign-in'], ['UNKNOWN_MODEL', 'model'], ['HTTP_404', 'model'], ['QUOTA', 'quota'], ['RATE_LIMIT', 'busy'], ['TRANSPORT', 'unreachable'], ['TIMEOUT', 'silent'], ['SERVER', 'failed'], ['something new', 'failed']]
    .map(([code, problem]) => [code, [finish('error', { code })], 'failed ' + problem]),
  ['404 with another code', [finish('error', { code: 'PI_AI_ERROR', status: 404 })], 'failed model'], ['aborted by the provider', [finish('aborted', { code: 'ABORTED' })], 'failed failed'],
  ['thrown before the request', Object.assign(new Error('x'), { code: 'NO_ADAPTER' }), 'failed failed'],
]) {
  row('02', `${part} → ${expected}`, async () => {
    const { llm, test: it } = await world()
    llm.answers.push(answer)
    it.look([A])
    await tick()
    assert.equal(stateOf(it.look([A])), expected)
    assert.equal(llm.calls.length, 1, 'asked again by reading')
  })
}
row('03', 'asked many times at once, from two pages, with a wish for once more → one test', async () => {
  const { llm, test: it } = await world()
  for (const again of [false, true, true]) it.look([A], { again })
  await tick()
  assert.equal(llm.calls.length, 1)
})
row('04', 'once more tests what failed and leaves what passed', async () => {
  const { llm, test: it } = await world()
  llm.answers.push([finish('error', { code: 'AUTH' })], [TEXT, finish('stop')])
  it.look([A, B])
  await tick()
  llm.answers.push([TEXT, finish('stop')])
  assert.deepEqual(it.look([A, B], { again: true }).map(({ state }) => state), ['testing', 'ok'])
  await tick()
  assert.deepEqual([it.look([A, B]).map(({ state }) => state), llm.calls.length], [['ok', 'ok'], 3])
})
row('05', 'another model is chosen while one is tested → that test is told to stop, and its late answer says nothing', async () => {
  const { llm, test: it } = await world()
  const late = Promise.withResolvers()
  llm.answers.push(late.promise, [TEXT, finish('stop')])
  it.look([A])
  await tick()
  it.look([B])
  assert.equal(llm.calls[0].signal.aborted, true)
  late.resolve([TEXT, finish('stop')])
  await tick()
  assert.equal(stateOf(it.look([A])), 'testing')
  assert.equal(llm.calls.length, 3)
})
row('06', 'no answer within the limit → silent, also from a provider that does not end when it is told to', async () => {
  const { llm, test: it } = await world({ limitMs: 60 })
  it.look([A])
  await tick(30)
  assert.equal(stateOf(it.look([A])), 'testing')
  await tick(60)
  assert.equal(stateOf(it.look([A])), 'failed silent')
  assert.equal(llm.calls[0].signal.aborted, true)
})
row('07', 'the events: a provider, its settings or a key make every result void, a running one too; a sign-in leaves the running one; other settings change nothing', async () => {
  const { llm, logger, registerModelTest } = await world()
  const heard = new Map()
  const routes = []
  const ctx = { get: (name) => (name === 'llm' ? llm : undefined), on: (event, listener) => heard.set(event, listener), connection: { fetch: { register: (route) => { routes.push(route); return async () => {} } } } }
  const withdraw = registerModelTest(ctx, logger)
  const post = async (body) => { const answer = await routes[0].fetch(new Request('http://x/', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) })); return [answer.status, await answer.json()] }
  assert.deepEqual([routes.length, routes[0].path, routes[0].methods], [1, '/api/fishball/model/test', ['POST']])
  const passes = async () => { llm.answers.push([TEXT, finish('stop')]); await post({ models: [A] }); await tick(); assert.equal((await post({ models: [A] }))[1].models[0].state, 'ok') }
  for (const event of [['credentials/reference-updated', 'KEY'], ['llm/adapters-updated'], ['settings/document-updated', 'provider-row', 2], ['credentials/record-updated', 'x']]) {
    await passes()
    const before = llm.calls.length
    heard.get('settings/document-updated')('fishball-core', 3)
    await post({ models: [A] })
    assert.equal(llm.calls.length, before, 'other settings began a test')
    heard.get(event[0])(...event.slice(1))
    await post({ models: [A] })
    assert.equal(llm.calls.length, before + 1, event[0])
    heard.get(event[0])(...event.slice(1))
    await tick()
    assert.equal(llm.calls.at(-1).signal.aborted, event[0] !== 'credentials/record-updated', event[0])
    heard.get('llm/adapters-updated')()
  }
  for (const body of ['x', {}, { models: [] }, { models: [{ provider: 'p' }] }, { models: [A, B, A] }, { models: 'a' }]) assert.deepEqual(await post(body), [400, { ok: false }])
  await post({ models: [B] })
  await tick()
  await withdraw()
  assert.equal(llm.calls.at(-1).signal.aborted, true, 'a test outlives its row')
})

/** The agents' adapter over a made-up DSH-NTR, whose one-shot answers are `ends` in turn. */
async function agents(ends, { refusal } = {}) {
  const { createAdapter } = await importBound(path.join(SRC, 'own-agents', 'adapter.js'))
  const seen = { asked: [], renewed: [] }
  const adapter = createAdapter({
    ntr: { add: async ({ id }) => { seen.renewed.push(id) }, refusal: async () => refusal }, sessions: { turn() { throw new Error('a conversation was begun') } }, language: () => 'en', llm: {},
    oneShot: { async * stream(request) { seen.asked.push(request); yield * ends.shift() } },
  })
  const ask = async (more) => { const out = []; for await (const chunk of adapter.stream({ provider: 'fishball-agents', model: 'cc@big', messages: [{ role: 'user', content: [{ type: 'text', text: 'Reply with OK.' }] }], ...more })) out.push(chunk); return out.at(-1).reason }
  return { seen, ask }
}
const SIGNED_OUT = finish('error', { message: 'Authentication required: run /login' })
row('08', 'an agent is asked in a session of its own, on the chosen model, and no conversation begins', async () => {
  const { seen, ask } = await agents([[{ type: 'text-delta', text: 'OK' }, finish('stop')]])
  assert.deepEqual([await ask(), seen.asked[0].agentId, seen.asked[0].model, seen.renewed], [{ kind: 'stop' }, 'cc', 'big', []])
})
row('09', 'an agent that says it is not signed in starts anew and is asked once more: signed in meanwhile → it answers; still not → AUTH, and no third time', async () => {
  const signedIn = await agents([[SIGNED_OUT], [{ type: 'text-delta', text: 'OK' }, finish('stop')]])
  assert.deepEqual([await signedIn.ask(), signedIn.seen.renewed], [{ kind: 'stop' }, ['cc']])
  const not = await agents([[SIGNED_OUT], [SIGNED_OUT]])
  assert.deepEqual([(await not.ask()).failure.code, not.seen.asked.length], ['AUTH', 2])
})
row('10', 'an agent that answers and takes no tools fails the test, for its conversation would be refused; a request with another purpose is still not taken', async () => {
  const { ask } = await agents([[{ type: 'text-delta', text: 'OK' }, finish('stop')]], { refusal: 'no MCP servers over HTTP' })
  assert.equal((await ask()).failure.code, 'MODEL_UNSUPPORTED')
  assert.equal((await ask({ purpose: 'session-title' })).failure.code, 'unsupported_purpose')
})
