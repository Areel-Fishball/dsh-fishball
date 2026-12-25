/**
 * The link's resource reads and followed resources (session detail, 2026-12): core's real createLink against a fake
 * connector (./work-session/world.mjs). Techniques: ST (connection, stream and watch lifetime), EP (how a stream or a
 * read fails), BVA of the watchers of one resource (2 / 1 / 0).
 */
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { caseTest } from 'fishball-test-helpers/cases'
import { EVENTS, STATE, recordUri, recordWorld, untilState, untilTrue } from './work-session/world.mjs'

const URI = recordUri('s-1')
const OTHER = recordUri('s-2')
/** How long "nothing more happens" is watched. */
const QUIET_MS = 200
/** A counting callback; `is(n)` waits for n calls and then sees that no more come. */
function counter() {
  let calls = 0
  const fn = () => { calls += 1 }
  fn.is = async (n, what) => { await untilTrue(() => calls >= n); await sleep(QUIET_MS); assert.equal(calls, n, what) }
  return fn
}

caseTest('WSL-ST-01', '', 'a watch made off a connection sends nothing; its own stream opens with the connection and calls back once, then once per update of exactly its uri; another uri or an events hint does not call it', async (t) => {
  const w = await recordWorld(t)
  const told = counter()
  w.link.watchResource(URI, told)
  await sleep(QUIET_MS)
  assert.equal(w.fake.requests.length, 0, 'requests before the link started')
  await w.connect()
  await told.is(1, 'calls when the stream opened')
  const [stream, ...more] = w.fake.streamsEver(URI)
  assert.deepEqual([stream.filter.resourceSubscriptions, more.length], [[URI], 0], 'one stream of its own')
  assert.equal(w.fake.openStreams(EVENTS).length, 1, 'the main stream is another one')
  w.fake.pushUpdated(URI)
  await told.is(2, 'calls after an update')
  w.fake.updateOn(URI, OTHER)
  w.fake.updateOn(URI, URI + '?after=1')
  w.fake.hintEvents()
  await told.is(2, 'calls after updates of other resources')
})

caseTest('WSL-ST-02', '', 'the target drops and returns → the watch opens again by itself, calls back once for it and hears the next update', async (t) => {
  const w = await recordWorld(t)
  const told = counter()
  w.link.watchResource(URI, told)
  await w.connect()
  await told.is(1)
  await w.fake.drop()
  await untilTrue(() => w.link.status().state !== STATE.connected)
  await w.fake.restore()
  await untilState(w.link, STATE.connected)
  await told.is(2, 'calls after the reconnect')
  assert.equal(w.fake.openStreams(URI).length, 1)
  w.fake.pushUpdated(URI)
  await told.is(3, 'calls after an update on the new stream')
})

for (const [row, fail] of [
  ['refused (HTTP 500)', { refuse: true }],
  ['ended by the target', { end: true }],
]) {
  caseTest('WSL-EP-01', row, 'an extra stream ' + row + ' → the link stays connected and its mailbox is drained on the next hint; renew() opens the stream again', async (t) => {
    let refuse = fail.refuse === true
    const w = await recordWorld(t, { refuseListen: (uri) => refuse && uri === URI })
    const statuses = []
    await w.connect()
    w.link.onStatus((s) => statuses.push(s.state))
    const told = counter()
    const watch = w.link.watchResource(URI, told)
    if (fail.end) {
      await told.is(1)
      for (const l of w.fake.openStreams(URI)) l.res.end()
    }
    await sleep(QUIET_MS)
    assert.deepEqual([w.link.status().state, statuses], [STATE.connected, []], 'the link after the extra stream failed')
    const before = w.counts.polls
    w.fake.hintEvents()
    assert.ok(await untilTrue(() => w.counts.polls > before), 'no poll after an events hint')
    refuse = false
    watch.renew()
    await told.is(fail.end ? 2 : 1, 'calls once the stream opened again')
    assert.equal(w.fake.openStreams(URI).length, 1)
    watch.renew()
    await told.is(fail.end ? 2 : 1, 'renewing an open stream opens no other')
  })
}

caseTest('WSL-BVA-01', '2 / 1 / 0 watchers', 'two watchers of one resource share one stream; it closes with the last of them, whose callback is not called again; another resource keeps its own', async (t) => {
  const w = await recordWorld(t)
  await w.connect()
  const [a, b, c] = [counter(), counter(), counter()]
  const [first, second] = [w.link.watchResource(URI, a), w.link.watchResource(URI, b)]
  w.link.watchResource(OTHER, c)
  await b.is(1)
  await c.is(1)
  assert.deepEqual([w.fake.streamsEver(URI).length, w.fake.streamsEver(OTHER).length], [1, 1])
  first.dispose()
  w.fake.pushUpdated(URI)
  await b.is(2, 'the watcher that stayed')
  await a.is(1, 'the one that left')
  second.dispose()
  assert.ok(await untilTrue(() => w.fake.streamsEver(URI).every((l) => l.closed)), 'the stream is still open')
  assert.equal(w.fake.openStreams(OTHER).length, 1)
  assert.equal(w.link.status().state, STATE.connected)
})

caseTest('WSL-ST-03', 'readResource', 'off a connection: {ok: false, code: disconnected}, nothing sent; connected: the resource\'s JSON; refused as unauthenticated: rejects, and the link ends token-refused with refused() called once', async (t) => {
  const page = { ok: true, title: 'fbtest', state: 'idle', entries: [], next: 3, more: false }
  const w = await recordWorld(t, { read: () => ({ page }) })
  assert.deepEqual(await w.link.readResource(URI), { ok: false, code: 'disconnected' })
  assert.equal(w.fake.requests.length, 0)
  await w.connect()
  assert.deepEqual(await w.link.readResource(URI + '?after=2'), page)
  assert.deepEqual(w.fake.reads, [URI + '?after=2'])
  w.fake.state.refuseTokens = true
  w.fake.access.clear()
  await assert.rejects(w.link.readResource(URI))
  await untilState(w.link, STATE.refused)
  assert.equal(w.counts.refused, 1)
})
