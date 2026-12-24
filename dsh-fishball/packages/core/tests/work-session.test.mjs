/**
 * Core's half of the work session reader (session detail, 2026-12): GET SEAM_WORK_SESSION.route and the page stream
 * topic `work-session`, registered over core's real link to a fake connector (./work-session/world.mjs). The targets, the
 * page stream and DSH's route registry are stand-ins; the lease's clock is the case's.
 * Techniques: DT (what the target answers × status and code), EP (query parts), BVA (the lease ± 1 ms), ST (follow,
 * renew, run out, dispose).
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { importBound } from 'fishball-test-helpers/bind'
import { caseTest } from 'fishball-test-helpers/cases'
import { SEAM_PAGE_STREAM, SEAM_WORK_SESSION } from 'fishball-shared/ui-seam'
import { EVENTS, STATE, recordUri, recordWorld, untilState, untilTrue } from './work-session/world.mjs'

const { registerWorkSessions } = await importBound(path.join(import.meta.dirname, '..', 'src', 'work-session', 'index.js'))

const TARGET = Object.freeze({ targetId: 't-1', endpointEpoch: 'e-1' })
const SESSION = 's-1'
const NAME = 'Office-DSH (2)'
const KEY = SEAM_WORK_SESSION.keyOf(TARGET.endpointEpoch, SESSION)
const SECRET = 'fbtest-private-words'
const PAGE = Object.freeze({ ok: true, title: SECRET, state: 'running', entries: [{ id: 'a', pos: 1, seq: 1, at: 1, turn: 1, type: 'message', role: 'user', text: SECRET }], next: 1, more: false })
const QUIET_MS = 200

/** The case's clock: timers run when `pass(ms)` reaches them. */
function clock() {
  let now = 0
  const due = new Map()
  let id = 0
  return {
    setTimeout: (fn, ms) => { due.set(++id, { fn, at: now + ms }); return id },
    clearTimeout: (handle) => { due.delete(handle) },
    pass(ms) { now += ms; for (const [handle, { fn, at }] of [...due]) if (at <= now) { due.delete(handle); fn() } },
  }
}

async function world(t, { connected = true, ...options } = {}) {
  const w = await recordWorld(t, { read: () => ({ page: PAGE }), ...options })
  const routes = new Map()
  const topics = new Map()
  const logs = []
  const timers = clock()
  const log = new Proxy({}, { get: () => (...args) => { logs.push(args.map((a) => a?.stack ?? (typeof a === 'string' ? a : JSON.stringify(a))).join(' ')) } })
  let frames = 0
  const stop = registerWorkSessions({
    logger: () => log,
    connection: { fetch: { register(route) { routes.set(route.path, route); return async () => { routes.delete(route.path) } } } },
  }, {
    timers,
    page: { register(topic, provider) { topics.set(topic, provider); const off = provider.onChange(() => { frames += 1 }); return () => { off?.(); topics.delete(topic) } } },
    targets: {
      linkOf: (source) => (source.targetId === TARGET.targetId && source.endpointEpoch === TARGET.endpointEpoch ? w.link : undefined),
      service: { list: () => ({ version: 1, targets: [{ targetId: 't-0', endpointEpoch: 'e-0', name: 'another' }, { ...TARGET, name: NAME }] }) },
    },
  })
  if (connected) await w.connect()
  return {
    ...w, timers, logs, routes, topics, stop,
    frames: () => frames,
    counts: () => topics.get(SEAM_PAGE_STREAM.topic.workSession).frame(),
    async get(query) {
      const url = new URL('http://localhost' + SEAM_WORK_SESSION.route)
      for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value)
      const route = routes.get(SEAM_WORK_SESSION.route)
      assert.deepEqual(route.methods, ['GET'])
      const response = await route.fetch(new Request(url))
      assert.match(response.headers.get('cache-control') ?? '', /no-store/, 'every answer is no-store')
      return { status: response.status, body: await response.json() }
    },
  }
}
const query = (more = {}) => ({ ...TARGET, sessionId: SESSION, ...more })
const refusal = (code) => ({ ok: false, code })
/** Waits for the key's count to pass `from`, sees it stay there, and answers it. */
async function moved(w, from, key = KEY) {
  assert.ok(await untilTrue(() => w.counts()[key] > from), 'the count never passed ' + from + ': ' + JSON.stringify(w.counts()))
  await sleep(QUIET_MS)
  return w.counts()[key]
}

caseTest('WSC-DT-01', 'arguments', 'a missing or empty targetId, endpointEpoch or sessionId is 400 invalid-arguments, another target or a past epoch 404 unknown-target; none reaches the target', async (t) => {
  const w = await world(t)
  for (const name of ['targetId', 'endpointEpoch', 'sessionId']) {
    const { [name]: _gone, ...rest } = query()
    for (const q of [rest, query({ [name]: '' })]) assert.deepEqual(await w.get(q), { status: 400, body: refusal('invalid-arguments') }, name)
  }
  for (const more of [{ targetId: 't-0' }, { endpointEpoch: 'e-0' }]) assert.deepEqual(await w.get(query(more)), { status: 404, body: refusal('unknown-target') })
  assert.deepEqual([w.fake.reads, w.counts()], [[], {}])
})

/** [what the target does, its answer, the code] */
const FAILURES = [
  ['refuses: forbidden', { page: refusal('forbidden') }, 'forbidden'],
  ['refuses: unknown-session', { page: refusal('unknown-session') }, 'unknown-session'],
  ['has no such resource (-32602)', { rpc: [-32602, 'Resource not found ' + SECRET] }, 'record-unsupported'],
  ['has no such resource (-32002)', { rpc: [-32002, 'Resource not found ' + SECRET] }, 'record-unsupported'],
  ['fails (-32603)', { rpc: [-32603, SECRET] }, 'record-failed'],
  ['fails (HTTP 500)', { status: 500 }, 'record-failed'],
  ['answers no JSON', { text: SECRET + '{' }, 'record-failed'],
]
caseTest('WSC-DT-02', 'answers', 'a good answer is 200 with the page as it is plus the target\'s shown name; a refusal keeps its code (409); an unknown resource is record-unsupported, any other failure record-failed; no log line has a word of the session', async (t) => {
  let answer = { page: PAGE }
  const w = await world(t, { read: () => answer })
  assert.deepEqual(await w.get(query()), { status: 200, body: { ...PAGE, target: NAME } })
  for (const [label, next, code] of FAILURES) {
    answer = next
    assert.deepEqual(await w.get(query()), { status: 409, body: refusal(code) }, label)
  }
  assert.ok(!w.logs.some((line) => line.includes(SECRET) || line.includes(SESSION)), 'logged: ' + w.logs.join('\n'))
})

caseTest('WSC-DT-02', 'disconnected', 'a target that is not connected → disconnected (409), nothing sent; a link gone by the time its read failed → disconnected too', async (t) => {
  const w = await world(t, { connected: false, read: async () => { await w.link.stop(); return { status: 500 } } })
  assert.deepEqual(await w.get(query()), { status: 409, body: refusal('disconnected') })
  assert.equal(w.fake.requests.length, 0)
  await w.connect()
  assert.deepEqual(await w.get(query()), { status: 409, body: refusal('disconnected') })
})

caseTest('WSC-EP-01', 'parts', 'before, after and entry are passed on, nothing else is; newest and after follow the session, before and entry do not', async (t) => {
  const w = await world(t)
  const rows = [[{ before: '7' }, '?before=7', false], [{ entry: 'a/b&c' }, '?entry=a%2Fb%26c', false], [{ view: 'x', limit: '9' }, '', true], [{ after: '0' }, '?after=0', true]]
  for (const [i, [part, search, follows]] of rows.entries()) {
    const sessionId = 's-' + (i + 10)
    await w.get(query({ sessionId, ...part }))
    assert.equal(w.fake.reads.at(-1), recordUri(sessionId, search))
    const key = SEAM_WORK_SESSION.keyOf(TARGET.endpointEpoch, sessionId)
    assert.equal(Object.hasOwn(w.counts(), key), follows, JSON.stringify(part) + ' follows')
    if (follows) assert.ok(await untilTrue(() => w.fake.openStreams(recordUri(sessionId)).length === 1), 'no stream')
    else { await sleep(QUIET_MS); assert.equal(w.fake.streamsEver(recordUri(sessionId)).length, 0) }
  }
})

caseTest('WSC-ST-01', 'counts', 'each update of the session and each change of the link raises its count and tells the page stream; the frame is {key: number}; two readers share one stream, another session has its own count and stream', async (t) => {
  const w = await world(t)
  await Promise.all([w.get(query()), w.get(query())])
  await w.get(query({ sessionId: 's-2' }))
  const other = SEAM_WORK_SESSION.keyOf(TARGET.endpointEpoch, 's-2')
  await untilTrue(() => w.fake.openStreams(recordUri('s-2')).length === 1 && w.fake.openStreams(recordUri(SESSION)).length === 1)
  await sleep(QUIET_MS)
  assert.equal(w.fake.streamsEver(recordUri(SESSION)).length, 1, 'streams of the session two pages read')
  const start = w.counts()
  assert.deepEqual([Object.keys(start).sort(), Object.values(start).every(Number.isSafeInteger)], [[KEY, other].sort(), true])
  const frames = w.frames()
  for (let n = 1; n <= 2; n += 1) {
    w.fake.pushUpdated(recordUri(SESSION))
    assert.equal(await moved(w, start[KEY] + n - 1), start[KEY] + n, 'update ' + n)
  }
  assert.equal(w.frames(), frames + 2)
  assert.equal(w.counts()[other], start[other], 'the other session\'s count')
  await w.fake.drop()
  await untilTrue(() => w.link.status().state !== STATE.connected)
  const down = await moved(w, start[KEY] + 2)
  await w.fake.restore()
  await untilState(w.link, STATE.connected)
  await moved(w, down)
  assert.equal(w.fake.openStreams(recordUri(SESSION)).length, 1, 'followed again after the reconnect')
})

caseTest('WSC-BVA-01', 'lease', 'followed at leaseMs − 1, ended at leaseMs: the key is gone and its stream closed, the link\'s own stays; a read at leaseMs − 1 renews for a whole lease, a before or entry read does not', async (t) => {
  const w = await world(t)
  const { leaseMs } = SEAM_WORK_SESSION
  const followed = () => Object.hasOwn(w.counts(), KEY)
  await w.get(query())
  await untilTrue(() => w.fake.openStreams(recordUri(SESSION)).length === 1)
  w.timers.pass(leaseMs - 1)
  assert.ok(followed())
  await w.get(query({ after: '1' }))
  w.timers.pass(leaseMs - 1)
  assert.ok(followed(), 'after the renewal')
  await w.get(query({ before: '1' }))
  await w.get(query({ entry: 'a' }))
  const frames = w.frames()
  w.timers.pass(1)
  assert.deepEqual(w.counts(), {})
  assert.ok(await untilTrue(() => w.fake.streamsEver(recordUri(SESSION)).every((l) => l.closed)), 'the stream is still open')
  assert.equal(w.fake.openStreams(EVENTS).length, 1)
  await w.fake.drop()
  await untilTrue(() => w.link.status().state !== STATE.connected)
  assert.ok(w.frames() - frames <= 1, 'an ended lease still tells the page of the link')
})

caseTest('WSC-ST-02', 'dispose', 'the row disposed → every followed stream closes, the route and the topic are withdrawn', async (t) => {
  const w = await world(t)
  for (const sessionId of [SESSION, 's-2']) await w.get(query({ sessionId }))
  await untilTrue(() => [SESSION, 's-2'].every((id) => w.fake.openStreams(recordUri(id)).length === 1))
  const provider = w.topics.get(SEAM_PAGE_STREAM.topic.workSession)
  await w.stop()
  assert.ok(await untilTrue(() => [SESSION, 's-2'].every((id) => w.fake.streamsEver(recordUri(id)).every((l) => l.closed))), 'a stream is still open')
  assert.deepEqual([w.routes.size, w.topics.size, provider.frame()], [0, 0, {}])
})
