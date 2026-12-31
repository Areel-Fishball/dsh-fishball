/**
 * A managed target (contracts/targets.d.ts `FishballTargets.open`): its DSH runs on this computer and belongs to a plugin, so while it is off
 * any program may take its address. Requirement (the review of the desktop app's local DSH, 2026-12-26): core sends nothing there, no token
 * above all, until the plugin says that its own DSH is up; that holds after a crash, a new start of core and a change of the address.
 *
 * Level: system, a booted DSH with core (wire/world.mjs). The stranger is an HTTP server on the target's own port that keeps every request.
 * Techniques: ST (shut → open → connected → DSH gone → shut; restart; new address), EP (managed / ordinary target, own / old epoch).
 */
import assert from 'node:assert/strict'
import http from 'node:http'
import { setTimeout as sleep } from 'node:timers/promises'
import { caseTest } from 'fishball-test-helpers/cases'
import { credentialNamesOf, SEAM_TARGETS } from './support/targets-oracle.mjs'
import { fakeTarget, multiWorld, wireHome } from './wire/world.mjs'

const ID = 'MANAGED-TARGET'
const STATE = SEAM_TARGETS.state
/** Longer than core's first three tries again (1, 2 and 4 s). */
const WATCH_MS = 8000
const open = multiWorld()

/**
 * Waits until core has sent `fake` what it sends after a connection. A question for the proof, or the request that was proved with it, may
 * otherwise still be on its way when another program gets the port: the known moment between the two (src/link/proof.js), not what is tested here.
 */
async function quiet(fake) {
  for (let count = -1; count !== fake.requests.length;) { count = fake.requests.length; await sleep(1000) }
}

/** Takes the place of `fake` on its port and keeps what it is sent. */
async function stranger(t, fake) {
  await quiet(fake)
  await fake.drop()
  const seen = []
  const server = http.createServer((request, response) => { seen.push(`${request.method} ${request.url}`); response.writeHead(404).end() })
  await new Promise((done) => server.listen(fake.port, '127.0.0.1', done))
  let gone
  const leave = () => gone ??= new Promise((done) => { server.closeAllConnections(); server.close(done) })
  t.after(leave)
  return { seen, leave }
}
/** A target of `fake`, with its token in core's credentials. */
async function added(w, fake, options) {
  const { targetId } = await w.act('add', fake.url(), options)
  const view = await w.view(targetId)
  await w.h.call('credSet', { ref: credentialNamesOf(view).tokenRef, value: fake.addEntry().secret })
  return view
}
const connected = (w, targetId) => w.until(targetId, (view) => view.state === STATE.connected, 'connected')

caseTest(ID, 'ST', 'shut from the start, open for one connection, and shut again when its DSH is gone, although a stranger then has its address', async (t) => {
  const w = await open()
  const fake = await fakeTarget()
  const { targetId, endpointEpoch } = await added(w, fake, { managed: true })
  await sleep(WATCH_MS / 2)
  await w.act('retry', targetId)
  await sleep(WATCH_MS / 2)
  assert.deepEqual(fake.requests, [], 'nothing before it is opened, asked again or not')

  assert.deepEqual(await w.act('open', targetId, endpointEpoch), { ok: true })
  await connected(w, targetId)

  const other = await stranger(t, fake)
  await w.until(targetId, (view) => view.state === STATE.notSet, 'shut')
  await w.act('retry', targetId)
  await sleep(WATCH_MS)
  assert.deepEqual(other.seen, [], 'nothing for the stranger')

  await other.leave()
  await fake.restore()
  await w.act('open', targetId, endpointEpoch)
  await connected(w, targetId)
  await w.act('close', targetId)
  await w.until(targetId, (view) => view.state === STATE.notSet, 'shut on request')
  const from = Date.now() + 500
  await sleep(WATCH_MS / 2)
  assert.deepEqual(fake.requestsAfter(from), [], 'nothing after it was shut')
})

caseTest(ID, 'ST', 'a try that fails is the only one', async (t) => {
  const w = await open()
  const fake = await fakeTarget()
  const { targetId, endpointEpoch } = await added(w, fake, { managed: true })
  await fake.drop()
  for (const _turn of [1, 2]) {
    await w.act('open', targetId, endpointEpoch)
    await sleep(500)
  }
  await fake.restore()
  const other = await stranger(t, fake)
  await sleep(WATCH_MS)
  assert.deepEqual(other.seen, [])
})

caseTest(ID, 'ST', 'shut after a new start of core, until it is opened again', async (t) => {
  const home = wireHome()
  const fake = await fakeTarget()
  const first = await open({ home })
  const { targetId, endpointEpoch } = await added(first, fake, { managed: true })
  await first.act('open', targetId, endpointEpoch)
  await connected(first, targetId)
  await first.stop()
  const other = await stranger(t, fake)
  const second = await open({ home, expect: 1 })
  await sleep(WATCH_MS)
  assert.deepEqual(other.seen, [])
  await other.leave()
  await fake.restore()
  await second.act('open', targetId, endpointEpoch)
  await connected(second, targetId)
})

caseTest(ID, 'EP', 'opens only for the epoch that its plugin knows, and a new address of the user makes it an ordinary target', async () => {
  const w = await open()
  const [fake, moved, own] = [await fakeTarget(), await fakeTarget(), await fakeTarget()]
  const { targetId, endpointEpoch } = await added(w, fake, { managed: true })
  await w.act('setUrl', targetId, moved.url(), { confirmed: true, managed: true })
  const next = await w.view(targetId)
  assert.equal((await w.act('open', targetId, endpointEpoch)).ok, false, 'the epoch before the move')
  await sleep(1500)
  assert.deepEqual([fake.requests, moved.requests], [[], []], 'the new address is shut too')
  await w.act('setUrl', targetId, own.url(), { confirmed: true })
  assert.equal((await w.act('open', targetId, next.endpointEpoch)).ok, false)
  const mine = await w.view(targetId)
  assert.equal((await w.act('open', targetId, mine.endpointEpoch)).ok, false, 'it is not managed any more')
  await w.h.call('credSet', { ref: credentialNamesOf(mine).tokenRef, value: own.addEntry().secret })
  await connected(w, targetId)
})

caseTest(ID, 'EP', 'control: an ordinary target is tried again by itself, also when a stranger answers', async (t) => {
  const w = await open()
  const fake = await fakeTarget()
  const { targetId } = await added(w, fake)
  await connected(w, targetId)
  const other = await stranger(t, fake)
  await sleep(WATCH_MS)
  assert.notEqual(other.seen.length, 0)
})
