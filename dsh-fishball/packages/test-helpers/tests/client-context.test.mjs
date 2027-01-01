/**
 * fishball-test-helpers ./client-context: what a hand-made client context answers is what the current DSH's Cordis answers.
 * Techniques: ST for an injected callback (service missing → there → gone → back → disposed), the same steps on both contexts;
 * EP for a slot's entry (composer dock, any other, a chain slot that accepts or declines).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { EMPTY_INPUT, clientContext, searchDone, searchMatches, searchService, seatProps, servicesChanged } from '../client-context.mjs'
import { importDsh } from '../dsh.mjs'
import { settle } from '../wait.mjs'

const NAME = Object.freeze({ here: 'here', late: 'late', dotted: 'late.part' })
const RUN = Object.freeze({ up: 'up', down: 'down' })
const SLOT = Object.freeze({ dock: 'conversation.input.dock', other: 'main.title' })
const SESSION = 'session-1'

/** A context of each kind that has `here`, and how a service comes to it and goes. */
const CONTEXTS = Object.freeze({
  async cordis() {
    const { Context } = await importDsh('cordis')
    const ctx = new Context()
    ctx.provide(NAME.here, {})
    return { ctx, come: async (name) => { const gone = ctx.provide(name, {}); await settle(); return async () => { await gone(); await settle() } } }
  },
  async handmade() {
    const ctx = clientContext({ [NAME.here]: {} })
    const change = async (name, service) => { ctx[name] = service; await servicesChanged(ctx); await settle() }
    return { ctx, come: async (name) => { await change(name, {}); return () => change(name, undefined) } }
  },
})

for (const [kind, make] of Object.entries(CONTEXTS)) {
  test(`HLP-CTX-ST-01 ${kind}: get answers a service or undefined; inject calls back a turn later, again when a service returns, and never after dispose`, async () => {
    const { ctx, come } = await make()
    const seen = []
    const waits = (names) => ctx.inject(names, (scope) => {
      assert.ok(names.every((name) => scope.get(name) !== undefined), 'called with every named service')
      scope.effect(() => { seen.push(RUN.up); return () => { seen.push(RUN.down) } })
    })
    assert.deepEqual([typeof ctx.get(NAME.here), ctx.get(NAME.late), ctx.get(NAME.dotted)], ['object', undefined, undefined])
    const fiber = waits([NAME.here])
    assert.deepEqual(seen, [], 'not at once')
    await settle()
    assert.deepEqual(seen.splice(0), [RUN.up])
    await fiber.dispose()
    assert.deepEqual(seen.splice(0), [RUN.down])

    const late = waits([NAME.here, NAME.late])
    await settle()
    assert.deepEqual(seen, [], 'a service is missing')
    const go = await come(NAME.late)
    assert.deepEqual(seen.splice(0), [RUN.up])
    await go()
    assert.deepEqual(seen.splice(0), [RUN.down])
    const goAgain = await come(NAME.late)
    assert.deepEqual(seen.splice(0), [RUN.up])
    await late.dispose()
    assert.deepEqual(seen.splice(0), [RUN.down])
    await goAgain()
    await come(NAME.late)
    assert.deepEqual(seen, [], 'disposed')
  })
}

test('HLP-CTX-EP-01 what a hand-made context has of its own stays', () => {
  const own = { get: () => null, inject: () => null, sessions: { searchStream: () => null } }
  const { get, inject, sessions: { searchStream } } = own
  const ctx = clientContext(own)
  assert.deepEqual([ctx.get === get, ctx.inject === inject, ctx.sessions.searchStream === searchStream], [true, true, true])
})

test('HLP-CTX-EP-02 a dock entry has the session\'s input, another only its owner\'s props; an entry whose select declines, or without a session, is not drawn', () => {
  const owner = { sessionId: SESSION }
  const dock = seatProps({ name: SLOT.dock }, owner)
  assert.deepEqual([dock.sessionId, dock.useInput((input) => input), typeof dock.inputActions.setDraft], [SESSION, EMPTY_INPUT, 'function'])
  assert.deepEqual(seatProps({ name: SLOT.other }, owner), owner)
  assert.deepEqual([{}, null].map((answer) => seatProps({ name: SLOT.other, select: () => answer }, owner)), [owner, null])
  assert.equal(seatProps({ name: SLOT.other, select: () => ({}) }, {}), null)
})

test('HLP-CTX-UC-01 a scripted search records what it was asked, gives its frames in order, and fails where its answer does', async () => {
  const frames = [searchMatches({ sessionId: SESSION }), searchDone({ hasMore: true })]
  const { asked, searchStream } = searchService(({ query }) => { if (query === '') throw new Error('refused'); return frames })
  const { signal } = new AbortController()
  assert.deepEqual(await Array.fromAsync(searchStream({ query: 'x' }, signal)), frames)
  await assert.rejects(Array.fromAsync(searchStream({ query: '' }, signal)), /refused/)
  assert.deepEqual(asked, [{ query: 'x', signal }, { query: '', signal }])
})
