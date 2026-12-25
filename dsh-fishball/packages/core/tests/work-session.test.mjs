/**
 * Core's half of the work session reader (session detail, 2026-12): GET SEAM_WORK_SESSION.route and the page stream
 * topic `work-session`, registered over core's real link to a fake connector (./work-session/world.mjs). The targets, the
 * page stream and DSH's route registry are stand-ins; the lease's clock is the case's.
 * Techniques: DT (what the target answers × status and code), EP (query parts), BVA (the lease ± 1 ms), ST (follow,
 * renew, move to another session, leave, run out, dispose), BVA of a session's readers (2 / 1 / 0).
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
  const shown = new Map()
  /** Every count the topic showed, per key. */
  const see = (frame) => { for (const [key, count] of Object.entries(frame)) shown.set(key, (shown.get(key) ?? new Set()).add(count)); return frame }
  const stop = registerWorkSessions({
    logger: () => log,
    connection: { fetch: { register(route) { routes.set(route.path, route); return async () => { routes.delete(route.path) } } } },
  }, {
    timers,
    page: { register(topic, provider) { topics.set(topic, provider); const off = provider.onChange(() => { frames += 1; see(provider.frame()) }); return () => { off?.(); topics.delete(topic) } } },
    targets: {
      linkOf: (source) => (source.targetId === TARGET.targetId && source.endpointEpoch === TARGET.endpointEpoch ? w.link : undefined),
      service: { list: () => ({ version: 1, targets: [{ targetId: 't-0', endpointEpoch: 'e-0', name: 'another' }, { ...TARGET, name: NAME }] }) },
    },
  })
  if (connected) await w.connect()
  return {
    ...w, tally: w.counts, timers, logs, routes, topics, stop,
    frames: () => frames,
    counts: () => see(topics.get(SEAM_PAGE_STREAM.topic.workSession).frame()),
    shown: (key) => [...shown.get(key) ?? []],
    async call(method, query) {
      const url = new URL('http://localhost' + SEAM_WORK_SESSION.route)
      for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value)
      const route = routes.get(SEAM_WORK_SESSION.route)
      assert.deepEqual([...route.methods].sort(), ['GET', 'POST'])
      const response = await route.fetch(new Request(url, { method }))
      assert.match(response.headers.get('cache-control') ?? '', /no-store/, 'every answer is no-store')
      return { status: response.status, text: await response.text() }
    },
    async get(query) { const { status, text } = await this.call('GET', query); return { status, body: JSON.parse(text) } },
    /** The page leaves; answers the status (no-store checked in `call`). */
    async leave(query) { return (await this.call('POST', query)).status },
    /** The session streams come to be exactly those of `ids`, and stay so. */
    async streams(ids, what) {
      const want = ids.map((id) => recordUri(id)).sort()
      const same = () => JSON.stringify(w.fake.sessionStreams().sort()) === JSON.stringify(want)
      await untilTrue(same)
      await sleep(QUIET_MS)
      assert.deepEqual(w.fake.sessionStreams().sort(), want, what)
    },
  }
}
const READER = 'r-1'
const READER_2 = 'r-2'
const OTHER = 's-2'
const query = (more = {}) => ({ ...TARGET, sessionId: SESSION, reader: READER, ...more })
const keyOf = (sessionId) => SEAM_WORK_SESSION.keyOf(TARGET.endpointEpoch, sessionId)
const followed = (w) => Object.keys(w.counts()).sort()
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

caseTest('WSC-DT-03', 'reader × part', 'a newest or after read without a reader, or with an empty one, is 400 invalid-arguments, reaches no target and follows nothing; before and entry reads need none; the reader never reaches the target', async (t) => {
  const w = await world(t)
  const { reader: _none, ...bare } = query()
  for (const part of [{}, { after: '1' }]) {
    for (const reader of [{}, { reader: '' }]) assert.deepEqual(await w.get({ ...bare, ...part, ...reader }), { status: 400, body: refusal('invalid-arguments') }, JSON.stringify({ ...part, ...reader }))
  }
  assert.deepEqual([w.fake.reads, w.counts()], [[], {}])
  for (const [part, search] of [[{ before: '7' }, '?before=7'], [{ entry: 'a' }, '?entry=a']]) {
    assert.equal((await w.get({ ...bare, ...part })).status, 200, search)
    assert.equal(w.fake.reads.at(-1), recordUri(SESSION, search))
  }
  assert.deepEqual(w.counts(), {})
  for (const part of [{}, { after: '1' }, { before: '7' }, { entry: 'a' }]) await w.get(query({ ...part, reader: 'fbtest-reader' }))
  assert.ok(!w.fake.reads.some((uri) => uri.includes('reader')), w.fake.reads.join('\n'))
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
  await Promise.all([w.get(query()), w.get(query({ reader: READER_2 }))])
  await w.get(query({ sessionId: 's-2', reader: 'r-3' }))
  const other = SEAM_WORK_SESSION.keyOf(TARGET.endpointEpoch, 's-2')
  await untilTrue(() => w.fake.openStreams(recordUri('s-2')).length === 1 && w.fake.openStreams(recordUri(SESSION)).length === 1)
  await sleep(QUIET_MS)
  assert.equal(w.fake.streamsEver(recordUri(SESSION)).length, 1, 'streams of the session two pages read')
  const start = w.counts()
  assert.deepEqual([Object.keys(start).sort(), Object.values(start).every(Number.isSafeInteger)], [[KEY, other].sort(), true])
  const frames = w.frames()
  let count = start[KEY]
  for (let n = 1; n <= 2; n += 1) {
    w.fake.pushUpdated(recordUri(SESSION))
    count = await moved(w, count)
  }
  assert.equal(w.frames(), frames + 2)
  assert.equal(w.counts()[other], start[other], 'the other session\'s count')
  await w.fake.drop()
  await untilTrue(() => w.link.status().state !== STATE.connected)
  const down = await moved(w, count)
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
  for (const [sessionId, reader] of [[SESSION, READER], ['s-2', READER_2]]) await w.get(query({ sessionId, reader }))
  await untilTrue(() => [SESSION, 's-2'].every((id) => w.fake.openStreams(recordUri(id)).length === 1))
  const provider = w.topics.get(SEAM_PAGE_STREAM.topic.workSession)
  await w.stop()
  assert.ok(await untilTrue(() => [SESSION, 's-2'].every((id) => w.fake.streamsEver(recordUri(id)).every((l) => l.closed))), 'a stream is still open')
  assert.deepEqual([w.routes.size, w.topics.size, provider.frame()], [0, 0, {}])
})

caseTest('WSC-ST-03', 'another session', 'a reader reads another session → the last one\'s key is gone with the answer and its stream closes; a before or entry read of another session changes nothing', async (t) => {
  const w = await world(t)
  await w.get(query())
  await w.streams([SESSION])
  for (const part of [{ before: '7' }, { entry: 'a' }]) await w.get(query({ sessionId: OTHER, ...part }))
  assert.deepEqual(followed(w), [KEY])
  await w.streams([SESSION], 'after a before and an entry read of the other')
  for (const [sessionId, part] of [[OTHER, {}], [SESSION, { after: '1' }]]) {
    await w.get(query({ sessionId, ...part }))
    assert.deepEqual(followed(w), [keyOf(sessionId)])
    await w.streams([sessionId])
  }
})

for (const [row, away] of [['reads another session', (w, reader) => w.get(query({ reader, sessionId: OTHER }))], ['leaves', (w, reader) => w.leave({ reader })]]) {
  caseTest('WSC-BVA-02', '2 / 1 / 0 readers, one ' + row, 'two readers of one session share its stream; one ' + row + ' → the other keeps key, stream and updates; the second does too → key and stream are gone', async (t) => {
    const w = await world(t)
    for (const reader of [READER, READER_2]) await w.get(query({ reader }))
    const mine = () => w.fake.streamsEver(recordUri(SESSION))
    await untilTrue(() => mine().length > 0)
    await sleep(QUIET_MS)
    await away(w, READER)
    const from = w.counts()[KEY]
    w.fake.pushUpdated(recordUri(SESSION))
    await moved(w, from)
    assert.deepEqual([mine().length, mine()[0].closed === true], [1, false], 'the one stream stays')
    await away(w, READER_2)
    assert.ok(!Object.hasOwn(w.counts(), KEY))
    assert.ok(await untilTrue(() => mine().every((l) => l.closed)), 'the stream is still open')
  })
}

caseTest('WSC-DT-04', 'POST', 'an unknown, an empty and a missing reader are 200 and end nothing, a known one is 200 and ends its own follow alone, at once, also when sent twice; every answer is no-store; nothing is sent to the target', async (t) => {
  const w = await world(t)
  await w.get(query())
  await w.get(query({ reader: READER_2, sessionId: OTHER }))
  await w.streams([SESSION, OTHER])
  const [requests, counts] = [w.fake.reads.length, w.counts()]
  for (const q of [{ reader: 'r-unknown' }, { reader: '' }, {}]) {
    assert.equal(await w.leave(q), 200, JSON.stringify(q))
    assert.deepEqual(w.counts(), counts, JSON.stringify(q))
  }
  await w.streams([SESSION, OTHER])
  for (let n = 1; n <= 2; n += 1) {
    assert.equal(await w.leave({ reader: READER }), 200)
    assert.deepEqual(followed(w), [keyOf(OTHER)], 'after leaving ' + n)
  }
  await w.streams([OTHER])
  assert.equal(w.fake.reads.length, requests)
})

caseTest('WSC-BVA-03', 'each reader\'s own lease', 'two readers a millisecond before the lease apart: the first runs out alone, the session stays followed for the second until its own lease; a read renews its own reader only', async (t) => {
  const w = await world(t)
  const { leaseMs } = SEAM_WORK_SESSION
  await w.get(query())
  w.timers.pass(leaseMs - 1)
  await w.get(query({ reader: READER_2 }))
  w.timers.pass(1)
  w.timers.pass(leaseMs - 2)
  assert.deepEqual(followed(w), [KEY], 'the second reader at leaseMs − 1')
  w.timers.pass(1)
  assert.deepEqual(followed(w), [])
  await w.get(query())
  await w.get(query({ reader: READER_2, sessionId: OTHER }))
  w.timers.pass(leaseMs - 1)
  await w.get(query({ reader: READER_2, sessionId: OTHER, after: '1' }))
  w.timers.pass(1)
  assert.deepEqual(followed(w), [keyOf(OTHER)], 'only the renewed reader\'s')
})

caseTest('WSC-BVA-03', 'a past follow\'s lease', 'the lease of a session the reader moved on from, or left, does not end the one it follows now', async (t) => {
  const w = await world(t)
  const { leaseMs } = SEAM_WORK_SESSION
  await w.get(query())
  w.timers.pass(leaseMs - 1)
  await w.get(query({ sessionId: OTHER }))
  w.timers.pass(1)
  assert.deepEqual(followed(w), [keyOf(OTHER)], 'moved on')
  w.timers.pass(leaseMs - 2)
  await w.leave({ reader: READER })
  await w.get(query())
  w.timers.pass(1)
  assert.deepEqual(followed(w), [KEY], 'left and came back')
})

for (const [row, away, rest] of [['another session read', (w) => w.get(query({ sessionId: OTHER })), [OTHER]], ['the page left', (w) => w.leave({ reader: READER }), []]]) {
  for (const [name, part] of [['newest', {}], ['after', { after: '1' }]]) {
    caseTest('WSC-ST-04', name + ' on its way, ' + row, 'a session\'s ' + name + ' read is still on its way when ' + row + ': its late answer does not follow it again', async (t) => {
      let release
      const held = new Promise((resolve) => { release = resolve })
      const w = await world(t, { read: async (uri) => { if (uri.startsWith(recordUri(SESSION))) await held; return { page: PAGE } } })
      const late = w.get(query(part))
      assert.ok(await untilTrue(() => w.fake.reads.length === 1), 'precondition: the read is on its way')
      await away(w)
      release()
      assert.equal((await late).status, 200)
      assert.deepEqual(followed(w), rest.map(keyOf))
      await w.streams(rest)
    })
  }
}

for (const [row, away] of [
  ['another session', (w) => w.get(query({ sessionId: OTHER }))], ['a POST', (w) => w.leave({ reader: READER })], ['the lease run out', (w) => w.timers.pass(SEAM_WORK_SESSION.leaseMs)],
]) {
  caseTest('WSC-ST-05', 'followed again after ' + row, 'a session followed again after ' + row + ' (twice) shows no count the topic showed for it before, neither before its stream is open nor after', async (t) => {
    let refuse = false
    const w = await world(t, { refuseListen: (uri) => refuse && uri === recordUri(SESSION) })
    await w.get(query())
    await w.streams([SESSION])
    w.fake.pushUpdated(recordUri(SESSION))
    await moved(w, w.counts()[KEY])
    for (let n = 1; n <= 2; n += 1) {
      await away(w)
      assert.ok(!Object.hasOwn(w.counts(), KEY), 'precondition: ended')
      const old = w.shown(KEY)
      refuse = true // the stream does not open yet, so what the topic shows until then is seen
      await w.get(query({ after: '1' }))
      const now = w.counts()[KEY]
      refuse = false
      await w.get(query({ after: '1' }))
      await w.streams([SESSION])
      const open = w.counts()[KEY]
      assert.deepEqual([now, open].filter((count) => !Number.isSafeInteger(count) || old.includes(count)), [], 'time ' + n + ': before the stream ' + now + ', stream open ' + open + ', shown before ' + old)
    }
  })
}

/** The connector's listen streams for one Fishball, its event stream included. */
const STREAM_CAP = 8
for (const [row, rests] of [['each at rest', true], ['one right after the other', false]]) {
  caseTest('WSC-UC-01', '10 sessions, ' + row, 'one page opens 10 sessions, ' + row + ': one session stream and one key at rest, the last one\'s, the target\'s cap of ' + STREAM_CAP + ' streams never reached, updates still told; the link\'s own stream is the same one and still polls; leaving closes the last', async (t) => {
    const w = await world(t, { maxStreams: STREAM_CAP })
    const ids = Array.from({ length: 10 }, (_, i) => 's-' + (i + 1))
    for (const sessionId of ids) {
      assert.equal((await w.get(query({ sessionId }))).status, 200)
      assert.deepEqual(followed(w), [keyOf(sessionId)])
      if (rests) await w.streams([sessionId], 'at ' + sessionId)
    }
    const last = ids.at(-1)
    await w.streams([last])
    assert.equal(w.fake.refusedByCap, 0, 'streams refused by the cap')
    const from = w.counts()[keyOf(last)]
    w.fake.pushUpdated(recordUri(last))
    await moved(w, from, keyOf(last))
    assert.deepEqual([w.fake.streamsEver(EVENTS).length, w.fake.openStreams(EVENTS).length, w.link.status().state], [1, 1, STATE.connected])
    const before = w.tally.polls
    w.fake.hintEvents()
    assert.ok(await untilTrue(() => w.tally.polls > before), 'no poll after an events hint')
    await w.leave({ reader: READER })
    assert.deepEqual(followed(w), [])
    await w.streams([])
  })
}

caseTest('WSC-UC-01', '20 sessions, streams slow to open', 'one page opens 20 sessions one right after the other while the target has acknowledged none of their streams: each one left is ended at once and frees its place, so the cap of ' + STREAM_CAP + ' refuses none; the last session is live once its own stream is acknowledged, with no further read; the link\'s own stream is the same one, nothing is rejected unhandled', async (t) => {
  const rejections = []
  const onRejection = (reason) => { rejections.push(String(reason?.stack ?? reason)) }
  process.on('unhandledRejection', onRejection)
  t.after(() => process.off('unhandledRejection', onRejection))
  const w = await world(t, { maxStreams: STREAM_CAP, holdListen: (uri) => uri.startsWith('dsh-agent://session/') })
  const states = []
  w.link.onStatus(({ state }) => { states.push(state) })
  const ids = Array.from({ length: 20 }, (_, i) => 's-' + (i + 1))
  for (const sessionId of ids) assert.equal((await w.get(query({ sessionId }))).status, 200)
  const last = ids.at(-1)
  const [uri, key] = [recordUri(last), keyOf(last)]
  await untilTrue(() => w.fake.opening().length === 1 && w.fake.opening()[0] === uri)
  await sleep(QUIET_MS)
  assert.deepEqual([w.fake.refusedByCap, w.fake.opening()], [0, [uri]], 'listens refused by the cap, and those still being opened')
  assert.ok(w.fake.held.length > STREAM_CAP, 'precondition: more listens reached the target than it has places: ' + w.fake.held.length)
  const reads = w.fake.reads.length
  const opened = w.counts()[key]
  w.fake.acknowledge(uri)
  const live = await moved(w, opened, key)
  w.fake.pushUpdated(uri)
  await moved(w, live, key)
  assert.deepEqual([w.fake.sessionStreams(), w.fake.reads.length, w.fake.held.filter((h) => h.uris.includes(uri)).length], [[uri], reads, 1], 'one stream, no further read, one listen')
  const before = w.tally.polls
  w.fake.hintEvents()
  assert.ok(await untilTrue(() => w.tally.polls > before), 'no poll after an events hint')
  assert.deepEqual([w.fake.streamsEver(EVENTS).length, w.fake.openStreams(EVENTS).length, w.link.status().state, states], [1, 1, STATE.connected, []])
  assert.deepEqual(rejections, [])
})
