/**
 * Relayed work sessions, core's half (DESIGN §45.2, §45.3; the contract is `SEAM_WORK_SESSION`'s comment in
 * fishball-shared/ui-seam and `ownerTold` in core's contracts): the owner's POST route and the page-stream topic `work-session`,
 * over core's real link to a fake connector (./work-session/world.mjs). The target's record is a stand-in of the connector's own
 * paging (./work-session/record.mjs); the task board, the page stream, DSH's route registry and the place the sessions are kept are
 * stand-ins too, and the clock is the case's. The real keeper on a real DSH is work-session-system.test.mjs, the events themselves
 * work-session-events.test.mjs.
 * Techniques: DT (what the target answers × the code; who holds the session × its parent; what the board says × the answer; a closed
 * task × the first request after it; several closed at once × who asks), EP (arguments, texts sent, how a record words them), BVA (pages
 * of a record, readers 2 / 1 / 0, the lease and an idle session's wait ± 1 ms), ST (open, follow, keep, leave, end, open again; the
 * task's work submitted, then accepted; a sent text's pending, stands, lost).
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { SEAM_WORK_SESSION } from 'fishball-shared/ui-seam'
import { importBound } from 'fishball-test-helpers/bind'
import { caseTest } from 'fishball-test-helpers/cases'
import { importDsh } from 'fishball-test-helpers/dsh'
import { leftOpen } from './work-session/dsh-log.mjs'
import { KIND, OUTCOME, ROLE, RecordBook, STATE as SESSION_STATE, STATUS, TITLE, TYPE } from './work-session/record.mjs'
import { STEP } from './work-session/relay.mjs'
import { ACTION, EVENTS, K1, MAIN, REFUSAL, SESSION, STATE, TARGET, TARGET_NAME, TWIN, recordUri, relayWorld, untilState, untilTrue } from './work-session/world.mjs'

const { WORK_SESSION } = await importBound(path.join(import.meta.dirname, '..', 'src', 'work-session', 'constants.js'))
const { validateJsonSchemaValue } = await importDsh('dsh-tools')

const { leaseMs, renewMs, idPrefix } = SEAM_WORK_SESSION
const { settleMs } = WORK_SESSION
const OTHER = 's-2'
const [R1, R2] = ['r-1', 'r-2']
const TASK = 't-fbtest'
const TASK_SESSION = 'session-fbtest-task'
const SECRET = 'fbtest-private-words'
const OWNER_TEXT = 'fbtest owner words'
const [SUBMISSION, SUBMISSION_2] = ['sub-1', 'sub-2']
const TOOL = Object.freeze({ message: K1.TOOL.sessionMessage, stop: K1.TOOL.sessionStop })
const CODE = K1.REFUSAL
const DISCONNECTED = 'disconnected'
/** How long "nothing more happens" is watched, and how long a change may take. */
const QUIET_MS = 150
const WAIT_MS = 3_000
const refused = (code) => ({ ok: false, code })
const OK = Object.freeze({ ok: true })

const seen = async (predicate, what) => { assert.ok(await untilTrue(predicate, WAIT_MS), what()) }
/** The stored conversation comes to be exactly `texts`, and stays so. */
async function reads(w, relayId, texts, what = '') {
  const now = () => w.session(relayId)?.log.texts()
  await seen(() => JSON.stringify(now()) === JSON.stringify(texts), () => `${what} the session holds ${JSON.stringify(now())}, not ${JSON.stringify(texts)}`)
  await sleep(QUIET_MS)
  assert.deepEqual(now(), texts, what)
}
/** A member of the relay's frame comes to be `value`. */
async function shows(w, relayId, name, value, what = '') {
  const now = () => w.frame()[relayId]?.[name]
  await seen(() => JSON.stringify(now()) === JSON.stringify(value), () => `${what} ${name} is ${JSON.stringify(now())}, not ${JSON.stringify(value)}`)
}
const pendingOf = (w, relayId) => w.frame()[relayId].pending
/** Nothing of a relay is there: no session, no key, no stream on the target. */
async function nothing(w, what) {
  await seen(() => w.store.here.size === 0 && w.fake.sessionStreams().length === 0, () => `${what}: still there: ${[...w.store.here.keys()]}, streams ${w.fake.sessionStreams()}`)
  assert.deepEqual(w.frame(), {}, what)
}
/** The task board's port as the relay asks it: `TASK` holds the session, its own session is `TASK_SESSION`. */
function boardOf({ owner = TASK, session = TASK_SESSION, answer = async () => OK } = {}) {
  const board = {
    open: true, told: [],
    workOwner: () => (owner === null ? null : { taskId: owner, stepId: null, bindingId: 'b-1' }),
    taskSessionIdFor: () => session,
    taskStanding: () => ({ taskSessionId: session, generation: 1, open: board.open }),
    ownerTold: (args) => { board.told.push(JSON.parse(JSON.stringify(args))); return answer(args) },
  }
  return board
}
/** The board's statuses: only `closed` ones close a task; work that is submitted waits for the owner's consent, and its task is open. */
const TASK_STATUS = Object.freeze({ open: 'in_progress', submitted: 'awaiting_review', done: 'done', dropped: 'dropped' })
const CLOSED_STATUSES = Object.freeze([TASK_STATUS.done, TASK_STATUS.dropped])
const taskOf = (sessionId) => 't-of-' + sessionId
/** The same board with a task of its own for each of these sessions; `status[taskId]` is how it stands. A closed task holds no session. */
function boardOfTasks(...sessionIds) {
  const status = Object.fromEntries(sessionIds.map((sessionId) => [taskOf(sessionId), TASK_STATUS.open]))
  const sessionOf = (taskId) => 'session-of-' + taskId
  const isOpen = (taskId) => !CLOSED_STATUSES.includes(status[taskId])
  return Object.assign(boardOf(), {
    status, taskSessionIdFor: sessionOf,
    workOwner: ({ sessionId }) => (isOpen(taskOf(sessionId)) ? { taskId: taskOf(sessionId), stepId: null, bindingId: 'b-' + sessionId } : null),
    taskStanding: (taskId) => ({ taskSessionId: sessionOf(taskId), generation: 1, open: isOpen(taskId) }),
  })
}
const sends = (w) => w.fake.told.filter(({ name }) => name === TOOL.message)
const stops = (w) => w.fake.told.filter(({ name }) => name === TOOL.stop)
const send = (w, relayId, more = {}) => w.ask(ACTION.send, { relayId, text: OWNER_TEXT, submissionId: SUBMISSION, ...more })

// ------------------------------------------------------------------------------------------- open

caseTest('WSC-DT-01', 'arguments', 'a missing, empty, blank or non-text reader, targetId, endpointEpoch or sessionId opens nothing: invalid-arguments, the target hears nothing', async (t) => {
  const w = await relayWorld(t)
  for (const name of ['reader', 'targetId', 'endpointEpoch', 'sessionId']) {
    for (const value of [undefined, '', ' ', 7]) assert.deepEqual(await w.open({ [name]: value }), refused(CODE.invalidArguments), `${name}: ${JSON.stringify(value)}`)
  }
  assert.deepEqual([w.fake.reads, w.store.made, w.frame()], [[], [], {}])
})

caseTest('WSC-DT-01', 'another target, a past epoch', 'a target Fishball does not have, and a past epoch of one it has, open nothing: unknown-target', async (t) => {
  const w = await relayWorld(t)
  for (const more of [{ targetId: 't-0' }, { endpointEpoch: 'e-0' }]) assert.deepEqual(await w.open(more), refused(REFUSAL.unknownTarget))
  assert.deepEqual([w.fake.reads, w.store.made, w.frame()], [[], [], {}])
})

/** [what the target does, its answer, the code] */
const FAILURES = [
  ['refuses: forbidden', { page: refused(CODE.forbidden) }, CODE.forbidden],
  ['refuses: unknown-session', { page: refused(CODE.unknownSession) }, CODE.unknownSession],
  ['has no such resource (-32602)', { rpc: [-32602, 'Resource not found ' + SECRET] }, REFUSAL.unsupported],
  ['has no such resource (-32002)', { rpc: [-32002, 'Resource not found ' + SECRET] }, REFUSAL.unsupported],
  ['fails (-32603)', { rpc: [-32603, SECRET] }, REFUSAL.failed],
  ['fails (HTTP 500)', { status: 500 }, REFUSAL.failed],
  ['answers no JSON', { text: SECRET + '{' }, REFUSAL.failed],
]
caseTest('WSC-DT-02', 'answers', 'what the target refuses keeps its code, an unknown resource is record-unsupported, any other failure record-failed; each leaves nothing behind and the next opening works; no log line has a word of the session', async (t) => {
  let answer
  const w = await relayWorld(t, { read: () => answer })
  for (const [label, next, code] of FAILURES) {
    answer = next
    assert.deepEqual(await w.open(), refused(code), label)
    await nothing(w, label)
  }
  assert.deepEqual(w.store.made, [])
  w.book.hear(SECRET)
  answer = { page: w.book.page() }
  await w.opened()
  assert.ok(!w.logs.some((line) => line.includes(SECRET) || line.includes(SESSION)), 'logged: ' + w.logs.join('\n'))
})
caseTest('WSC-DT-02', 'disconnected', 'a target that is not connected, and one that went while it was read, are disconnected', async (t) => {
  const w = await relayWorld(t, { connected: false, read: async () => { await w.link.stop(); return { status: 500 } } })
  assert.deepEqual(await w.open(), refused(DISCONNECTED))
  assert.equal(w.fake.requests.length, 0, 'nothing was sent')
  await w.connect()
  assert.deepEqual(await w.open(), refused(DISCONNECTED))
  assert.deepEqual([w.store.made, w.frame()], [[], {}])
})
caseTest('WSC-DT-02', 'a page further back', 'a record whose older page cannot be read opens nothing, with that page\'s code', async (t) => {
  const book = new RecordBook({ pageEntries: 2 })
  for (const words of ['a', 'b', 'c']) book.hear(words)
  const w = await relayWorld(t, { read: (uri) => (uri.includes('before=') ? { page: refused(CODE.forbidden) } : { page: book.page() }) })
  assert.deepEqual(await w.open(), refused(CODE.forbidden))
  await nothing(w, 'after the refusal')
  assert.deepEqual(w.store.made, [])
})
caseTest('WSC-DT-02', 'DSH takes no session', 'a session this DSH cannot make opens nothing: record-failed, no word of it in the log; the next opening works', async (t) => {
  const w = await relayWorld(t)
  w.store.refuse = new Error(SECRET)
  assert.deepEqual(await w.open({ title: SECRET }), refused(REFUSAL.failed))
  await nothing(w, 'after the refusal')
  assert.ok(!w.logs.some((line) => line.includes(SECRET)), 'logged: ' + w.logs.join('\n'))
  w.store.refuse = undefined
  await w.opened()
})

caseTest('WSC-EP-01', 'a new one', 'a session opened first is read and made one of this DSH: its id begins with the prefix, its parent is main\'s session, its title and words the record\'s; the topic names it with exactly the contract\'s members', async (t) => {
  const w = await relayWorld(t)
  w.book.start()
  w.book.hear('do it')
  w.book.say('on it')
  const frames = w.frames()
  const answer = await w.open()
  assert.deepEqual(answer, { ok: true, relayId: answer.relayId, taskId: null })
  assert.ok(answer.relayId.startsWith(idPrefix) && answer.relayId.length > idPrefix.length, answer.relayId)
  const [session, ...more] = w.store.made
  assert.deepEqual([session.id, session.parentSession, session.titles.at(-1), more], [answer.relayId, MAIN, TITLE, []])
  assert.deepEqual(session.log.texts(), ['do it', 'on it'])
  assert.deepEqual(w.frame(), { [answer.relayId]: { ...TARGET, sessionId: SESSION, taskId: null, target: TARGET_NAME, agent: null, state: SESSION_STATE.running, code: null, pending: [] } })
  assert.ok(w.frames() > frames, 'the page stream was told')
  assert.deepEqual(w.store.steps, [STEP.sweep, STEP.create], 'what a crash left is deleted before the first one is made')
})
caseTest('WSC-EP-01', 'a session without a title', 'a record without a title leaves the one the page asked with', async (t) => {
  const w = await relayWorld(t, { books: { [SESSION]: new RecordBook({ title: '' }) } })
  await w.opened({ title: 'asked' })
  assert.equal(w.store.made[0].titles.at(-1), 'asked')
})
/** [the board, the task that holds the session, the parent] */
const HOLDERS = [
  ['no board', () => undefined, null, MAIN], ['a board that cannot tell', () => ({}), null, MAIN], ['no task', () => boardOf({ owner: null }), null, MAIN],
  ['a task', () => boardOf(), TASK, TASK_SESSION], ['a task without a session', () => boardOf({ session: null }), TASK, MAIN],
]
for (const [row, port, taskId, parent] of HOLDERS) {
  caseTest('WSC-DT-03', 'held by ' + row, 'a session held by ' + row + ' answers that task and hangs under ' + (parent === MAIN ? 'main\'s session' : 'the task\'s session'), async (t) => {
    const w = await relayWorld(t, { port: port() })
    const answer = await w.open()
    assert.deepEqual([answer.ok, answer.taskId, w.store.made[0].parentSession, w.frame()[answer.relayId].taskId], [true, taskId, parent, taskId])
  })
}
/** [the engine sessions_list names, or how it fails; the name shown] */
const AGENTS = [
  [{ sessions: [{ sessionId: 's-9', engine: 'claude' }, { sessionId: SESSION, engine: 'codex' }] }, 'Codex'],
  [{ sessions: [{ sessionId: SESSION, engine: 'claude' }] }, 'Claude Code'], [{ sessions: [{ sessionId: SESSION, engine: 'antigravity' }] }, 'Antigravity'],
  [{ sessions: [] }, null], [refused(CODE.operationFailed), null], [undefined, null],
]
caseTest('WSC-EP-02', 'who runs it', 'a session of this computer\'s agents names the agent that runs it, null when that is not told; a DSH\'s names none', async (t) => {
  let listed
  const w = await relayWorld(t, { agents: () => listed })
  for (const [answer, name] of AGENTS) {
    listed = answer
    const relayId = await w.opened()
    assert.equal(w.frame()[relayId].agent, name, JSON.stringify(answer))
    await w.leave()
    await nothing(w, 'between two')
  }
})
caseTest('WSC-EP-03', 'its id', 'the same work session has the same id at every opening; another session of the target, and one with its id on another target, have another', async (t) => {
  const w = await relayWorld(t)
  const first = await w.opened()
  await w.leave()
  assert.equal(await w.opened(), first)
  const others = [await w.opened({ sessionId: OTHER, reader: R2 }), await w.opened({ ...TWIN, reader: 'r-3' })]
  assert.equal(new Set([first, ...others]).size, 3)
  assert.equal(w.frame()[others[1]].targetId, TWIN.targetId)
})
caseTest('WSC-ST-01', 'shown by another page', 'a session another page shows, or opens in the same moment, is one session, one stream and one id for both', async (t) => {
  for (const together of [false, true]) {
    const w = await relayWorld(t)
    w.book.hear('a')
    const ids = together ? await Promise.all([R1, R2].map((reader) => w.opened({ reader }))) : [await w.opened({ reader: R1 }), await w.opened({ reader: R2 })]
    assert.equal(new Set(ids).size, 1)
    await w.live()
    await sleep(QUIET_MS)
    assert.deepEqual([w.store.made.length, w.fake.streamsEver(recordUri(SESSION)).length, w.relayed()], [1, 1, [SESSION]])
    assert.deepEqual(w.session(ids[0]).log.texts(), ['a'])
  }
})

/** Entries of a record read in pages of three: under, at and over one and two pages. */
const PAGE = 3
for (const count of [0, 1, PAGE, PAGE + 1, 2 * PAGE, 2 * PAGE + 1]) {
  caseTest('WSC-BVA-01', `${count} entries in pages of ${PAGE}`, `a record of ${count} entries is stored whole, each once and in its order`, async (t) => {
    const book = new RecordBook({ pageEntries: PAGE })
    const words = Array.from({ length: count }, (_, i) => 'words ' + (i + 1))
    for (const text of words) book.hear(text)
    const w = await relayWorld(t, { books: { [SESSION]: book } })
    assert.deepEqual(w.session(await w.opened()).log.texts(), words)
    assert.equal(w.fake.reads.filter((uri) => uri.includes('before=')).length, Math.max(0, Math.ceil(count / PAGE) - 1), 'pages read backwards')
  })
}
caseTest('WSC-EP-04', 'long texts', 'what was said is stored whole though a page cuts it, at the opening and later; a call\'s output stays as the record cut it', async (t) => {
  const long = (word) => (word + ' ').repeat(20).trim()
  const book = new RecordBook({ textChars: 16 })
  book.start()
  book.hear(long('ask'))
  book.put({ type: TYPE.reasoning, text: long('think') })
  book.call({ output: long('out'), status: STATUS.done })
  const w = await relayWorld(t, { books: { [SESSION]: book } })
  const relayId = await w.opened()
  assert.deepEqual(w.session(relayId).log.texts(), [long('ask'), long('think')])
  const [call] = w.session(relayId).log.items().filter(({ result }) => result !== undefined)
  assert.ok(call.result.text.startsWith(long('out').slice(0, 16)) && !call.result.text.includes(long('out')), call.result.text)
  await w.live()
  book.say(long('answer'))
  w.push()
  await reads(w, relayId, [long('ask'), long('think'), long('answer')])
})
caseTest('WSC-ST-02', 'a change while it is read', 'what the session says while its record is read for the first time is not missed', async (t) => {
  let release
  const held = new Promise((resolve) => { release = resolve })
  const w = await relayWorld(t, { read: async (uri) => {
    const answer = w.read(uri)
    if (!uri.includes('?')) await held
    return answer
  } })
  w.book.hear('before')
  const opening = w.open()
  await w.live()
  await seen(() => w.fake.reads.length > 0, () => 'precondition: the read is on its way')
  w.book.say('meanwhile')
  w.push()
  // Heard while the read is still on its way.
  await sleep(QUIET_MS)
  release()
  await reads(w, (await opening).relayId, ['before', 'meanwhile'])
})

// ------------------------------------------------------------------------------------------- while it is shown

caseTest('WSC-ST-03', 'what changed is appended', 'each change told is appended once: after an update, after several with nothing new, and what was said while the target was away after it returned', async (t) => {
  const w = await relayWorld(t)
  w.book.start()
  w.book.hear('a')
  const relayId = await w.opened()
  await w.live()
  w.book.say('b')
  w.push()
  await reads(w, relayId, ['a', 'b'], 'after an update')
  for (let n = 1; n <= 3; n += 1) w.push()
  await reads(w, relayId, ['a', 'b'], 'after updates with nothing new')
  await w.fake.drop()
  await untilTrue(() => w.link.status().state !== STATE.connected)
  w.book.say('c')
  await w.fake.restore()
  await untilState(w.link, STATE.connected)
  await reads(w, relayId, ['a', 'b', 'c'], 'after the reconnect')
  await w.live()
  w.book.end()
  w.push()
  await shows(w, relayId, 'state', SESSION_STATE.idle)
  assert.deepEqual([w.session(relayId).log.texts(), leftOpen(w.session(relayId).log.events), w.store.made.length], [['a', 'b', 'c'], [], 1])
})
caseTest('WSC-ST-03', 'a call and its result', 'a call that ran when the session was opened gets its result in the same session, once', async (t) => {
  const w = await relayWorld(t)
  w.book.start()
  const { id } = w.book.call()
  const relayId = await w.opened()
  await w.live()
  w.book.put({ id, output: 'files', exitCode: 0, status: STATUS.done })
  for (let n = 1; n <= 2; n += 1) w.push()
  const call = () => w.session(relayId).log.items()
  await seen(() => call()[0].result !== undefined, () => 'no result')
  await sleep(QUIET_MS)
  assert.deepEqual(call().map(({ result }) => result.text), ['files'])
})
caseTest('WSC-BVA-02', 'changes over several pages', 'changes that fill more than one page are all appended, once and in their order', async (t) => {
  const book = new RecordBook({ pageEntries: PAGE })
  const w = await relayWorld(t, { books: { [SESSION]: book } })
  const relayId = await w.opened()
  await w.live()
  const words = []
  for (const count of [PAGE, PAGE + 1, 2 * PAGE + 1]) {
    for (let n = 1; n <= count; n += 1) { words.push(`${count}.${n}`); book.say(words.at(-1)) }
    w.push()
    await reads(w, relayId, words, count + ' changes:')
  }
})
caseTest('WSC-ST-04', 'the target cannot be read now', 'a record that cannot be read any more leaves the session as it is and says why; read again, it goes on and says nothing', async (t) => {
  let answer
  const w = await relayWorld(t, { read: (uri) => answer ?? w.read(uri) })
  w.book.hear('a')
  const relayId = await w.opened()
  await w.live()
  for (const [label, failure, code] of FAILURES) {
    answer = failure
    w.push()
    await shows(w, relayId, 'code', code, label + ':')
  }
  assert.deepEqual(w.session(relayId).log.texts(), ['a'])
  answer = undefined
  w.book.say('b')
  w.push()
  await shows(w, relayId, 'code', null)
  await reads(w, relayId, ['a', 'b'])
  await w.fake.drop()
  await shows(w, relayId, 'code', DISCONNECTED, 'gone:')
  assert.ok(w.session(relayId) !== undefined, 'the session stays while the target is away')
  await w.fake.restore()
  await untilState(w.link, STATE.connected)
  await shows(w, relayId, 'code', null, 'back:')
  assert.ok(!w.logs.some((line) => line.includes(SECRET)), 'logged: ' + w.logs.join('\n'))
})
caseTest('WSC-ST-05', 'state and title', 'the topic says running, waiting and idle as the session is, and a new title reaches the stored session', async (t) => {
  const w = await relayWorld(t)
  w.book.start()
  const relayId = await w.opened()
  await w.live()
  for (const state of [SESSION_STATE.waiting, SESSION_STATE.running, SESSION_STATE.idle]) {
    const frames = w.frames()
    w.book.state = state
    w.push()
    await shows(w, relayId, 'state', state)
    assert.ok(w.frames() > frames, 'the page stream was told')
  }
  w.book.title = 'renamed'
  w.push()
  await seen(() => w.session(relayId).titles.at(-1) === 'renamed', () => 'titles: ' + w.session(relayId).titles)
})

// ------------------------------------------------------------------------------------------- who shows it, and how it ends

const AWAY = [['leaves', (w, reader) => w.leave(reader)], ['opens another session', (w, reader) => w.opened({ reader, sessionId: OTHER })]]
for (const [row, away] of AWAY) {
  caseTest('WSC-BVA-03', '2 / 1 / 0 pages, one ' + row, 'two pages show one session; one ' + row + ' → it goes on for the other; the second does too → the session is deleted and its stream ended', async (t) => {
    const w = await relayWorld(t)
    const relayId = await w.opened({ reader: R1 })
    await w.opened({ reader: R2 })
    await w.live()
    await away(w, R1)
    w.book.say('still')
    w.push()
    await reads(w, relayId, ['still'], 'for the page that stayed')
    await away(w, R2)
    await seen(() => w.session(relayId) === undefined, () => 'the session is still there')
    assert.ok(!Object.hasOwn(w.frame(), relayId))
    await seen(() => w.fake.streamsEver(recordUri(SESSION)).every(({ closed }) => closed), () => 'its stream is still open')
    assert.equal(w.fake.openStreams(EVENTS).length, 1, 'the link\'s own stream stays')
  })
}
caseTest('WSC-BVA-04', 'the lease', 'a session is there at leaseMs − 1 and deleted at leaseMs; keep at leaseMs − 1 gives a whole lease more', async (t) => {
  const w = await relayWorld(t)
  const relayId = await w.opened()
  w.timers.pass(leaseMs - 1)
  assert.deepEqual(await w.keep(), OK)
  w.timers.pass(leaseMs - 1)
  assert.deepEqual(w.relayed(), [SESSION], 'after the renewal')
  w.timers.pass(1)
  await nothing(w, 'at the lease\'s end')
  assert.deepEqual([await w.keep(), await send(w, relayId)], [refused(REFUSAL.closed), refused(REFUSAL.closed)])
})
caseTest('WSC-BVA-04', 'each page\'s own lease', 'of two pages the one that keeps nothing runs out alone; opening another session, or leaving and coming back, the past lease ends nothing', async (t) => {
  const w = await relayWorld(t)
  const relayId = await w.opened({ reader: R1 })
  w.timers.pass(leaseMs - 1)
  await w.opened({ reader: R2 })
  w.timers.pass(1)
  assert.deepEqual([await w.keep(R1), w.relayed()], [refused(REFUSAL.closed), [SESSION]], 'the first page\'s lease ended')
  w.timers.pass(leaseMs - 2)
  await w.opened({ reader: R2, sessionId: OTHER })
  w.timers.pass(1)
  assert.deepEqual(w.relayed(), [OTHER], 'moved on')
  w.timers.pass(leaseMs - 2)
  await w.leave(R2)
  assert.equal(await w.opened({ reader: R2 }), relayId)
  w.timers.pass(1)
  assert.deepEqual(w.relayed(), [SESSION], 'left and came back')
})
caseTest('WSC-DT-04', 'keep and leave of no reader', 'keep of an unknown, empty or missing reader is relay-closed; leave of one, or twice, is ok and ends nothing else', async (t) => {
  const w = await relayWorld(t)
  await w.opened({ reader: R1 })
  await w.opened({ reader: R2, sessionId: OTHER })
  for (const reader of ['r-unknown', '', undefined]) {
    assert.deepEqual([await w.keep(reader ?? null), await w.leave(reader ?? null)], [refused(REFUSAL.closed), OK], JSON.stringify(reader))
    assert.deepEqual(w.relayed(), [SESSION, OTHER])
  }
  for (let n = 1; n <= 2; n += 1) {
    assert.deepEqual(await w.leave(R1), OK)
    assert.deepEqual(w.relayed(), [OTHER])
  }
})
caseTest('WSC-ST-06', 'opened again', 'opened again while the last one is still being deleted, a session is read anew and made only after that; nothing the topic held of it before comes back', async (t) => {
  const w = await relayWorld(t)
  w.book.hear('a')
  const relayId = await w.opened()
  await send(w, relayId)
  let release
  w.store.hold = new Promise((resolve) => { release = resolve })
  await w.leave()
  w.book.say('b')
  const again = w.open()
  await sleep(QUIET_MS)
  release()
  assert.equal((await again).relayId, relayId)
  assert.deepEqual(w.store.steps, [STEP.sweep, STEP.create, STEP.delete, STEP.create])
  assert.deepEqual([w.session(relayId).log.texts(), pendingOf(w, relayId)], [['a', 'b'], []])
})
caseTest('WSC-ST-07', 'the page left while it was opening', 'a page that left before its opening was answered keeps no session past the lease', async (t) => {
  let release
  const held = new Promise((resolve) => { release = resolve })
  const w = await relayWorld(t, { read: async (uri) => { await held; return w.read(uri) } })
  const opening = w.open()
  await seen(() => w.fake.reads.length > 0, () => 'precondition: the read is on its way')
  await w.leave()
  release()
  await opening
  w.timers.pass(leaseMs)
  await nothing(w, 'after the lease')
})
caseTest('WSC-ST-08', 'a stream that did not open', 'a session whose stream the target refused is followed from the page\'s next keep on, and what was said meanwhile is there', async (t) => {
  let refuse = true
  const w = await relayWorld(t, { refuseListen: (uri) => refuse && uri === recordUri(SESSION) })
  const relayId = await w.opened()
  await sleep(QUIET_MS)
  assert.equal(w.fake.sessionStreams().length, 0, 'precondition: no stream')
  w.book.hear('meanwhile')
  refuse = false
  w.timers.pass(renewMs)
  await w.keep()
  await w.live()
  await reads(w, relayId, ['meanwhile'])
})

/** Each request as the first one after the session's task closed; `leave` ends it like any page's leaving. */
const AFTER_CLOSE = [
  [ACTION.keep, { reader: R1 }], [ACTION.open, { reader: R2, ...TARGET, sessionId: SESSION, title: '' }],
  [ACTION.send, { text: OWNER_TEXT, submissionId: SUBMISSION }], [ACTION.stop, {}], [ACTION.forget, { submissionId: SUBMISSION }],
]
for (const [action, body] of AFTER_CLOSE) {
  caseTest('WSC-DT-05', 'the task closed, then ' + action, action + ' as the first request after the session\'s task was done or dropped: relay-closed, the target hears nothing, and the session is deleted with it', async (t) => {
    const board = boardOf()
    const w = await relayWorld(t, { port: board })
    const relayId = await w.opened()
    board.open = false
    assert.deepEqual(await w.ask(action, { relayId, ...body }), refused(REFUSAL.closed))
    assert.deepEqual([w.fake.told, board.told], [[], []])
    await nothing(w, 'after the task closed')
    assert.deepEqual(await w.keep(), refused(REFUSAL.closed))
  })
}
caseTest('WSC-ST-16', 'the task\'s work is submitted', 'a task whose work waits for the owner\'s consent is not closed: its session is kept, longer than a lease, opened by another page, written to and followed, and opened anew after it was left; only the consent ends it', async (t) => {
  const board = boardOfTasks(SESSION)
  const w = await relayWorld(t, { port: board })
  w.book.start()
  w.book.hear('a')
  const relayId = await w.opened({ reader: R1 })
  await w.live()
  board.status[taskOf(SESSION)] = TASK_STATUS.submitted
  w.book.end()
  w.push()
  await shows(w, relayId, 'state', SESSION_STATE.idle)
  for (let n = 1; n <= 2; n += 1) {
    w.timers.pass(leaseMs - 1)
    assert.deepEqual(await w.keep(R1), OK, 'kept')
  }
  assert.equal(await w.opened({ reader: R2 }), relayId)
  assert.deepEqual([await send(w, relayId), sends(w).length, board.told.length], [OK, 1, 1])
  w.book.hear(OWNER_TEXT)
  w.push()
  await shows(w, relayId, 'pending', [])
  await reads(w, relayId, ['a', OWNER_TEXT])
  assert.deepEqual([w.frame()[relayId].taskId, w.store.made.length], [taskOf(SESSION), 1], 'the same session all the time')
  for (const reader of [R1, R2]) await w.leave(reader)
  await nothing(w, 'left')
  assert.equal(await w.opened({ reader: R1 }), relayId, 'opened anew')
  board.status[taskOf(SESSION)] = TASK_STATUS.done
  assert.deepEqual(await w.keep(R1), refused(REFUSAL.closed))
  await nothing(w, 'accepted')
})

const [ACCEPTED, STAYS] = [['s-1', 's-2', 's-3'], 's-4']
const pageOf = (sessionId) => 'r-' + sessionId
/** What the pages ask once the three tasks are closed: [row, `(w, pages)` → the answers] */
const ASKS = [
  ['each page keeps, one after another', async (w, pages) => { const answers = []; for (const page of pages) answers.push(await w.keep(page)); return answers }],
  ['all pages keep at the same moment', (w, pages) => Promise.all(pages.map((page) => w.keep(page)))],
  ['other pages open them at the same moment', (w) => Promise.all(ACCEPTED.map((sessionId) => w.open({ reader: 'r-new-' + sessionId, sessionId })))],
  ['nobody asks until the lease ends', async (w) => { w.timers.pass(leaseMs - 1); assert.deepEqual(await w.keep(pageOf(STAYS)), OK); w.timers.pass(1); return [] }],
]
for (const [row, asks] of ASKS) {
  caseTest('WSC-DT-11', row, 'three tasks are closed at once, one of them shown by two pages (' + row + '): each relayed session is refused and deleted, once, its stream ends; the session of a task that stays open stays', async (t) => {
    const board = boardOfTasks(...ACCEPTED, STAYS)
    const w = await relayWorld(t, { port: board })
    for (const sessionId of [...ACCEPTED, STAYS]) {
      await w.opened({ reader: pageOf(sessionId), sessionId })
      await w.live(sessionId)
    }
    await w.opened({ reader: R1, sessionId: ACCEPTED[0] })
    for (const sessionId of ACCEPTED) board.status[taskOf(sessionId)] = TASK_STATUS.done
    const answers = await asks(w, [R1, ...ACCEPTED.map(pageOf)])
    assert.ok(answers.every((answer) => !answer.ok && answer.code === REFUSAL.closed), JSON.stringify(answers))
    await seen(() => w.store.here.size === 1 && w.fake.sessionStreams().length === 1, () => `still there: ${[...w.store.here.keys()]}, streams ${w.fake.sessionStreams()}`)
    assert.deepEqual([w.relayed(), w.fake.sessionStreams()], [[STAYS], [recordUri(STAYS)]])
    assert.equal(w.store.steps.filter((step) => step === STEP.delete).length, ACCEPTED.length)
    for (const page of [R1, ...ACCEPTED.map(pageOf)]) assert.deepEqual(await w.keep(page), refused(REFUSAL.closed), page)
    assert.deepEqual(await w.keep(pageOf(STAYS)), OK)
  })
}
caseTest('WSC-ST-09', 'the task is reopened', 'closing a task ends its session for every page; reopening the task brings none back, a page\'s opening does, read anew', async (t) => {
  const board = boardOf()
  const w = await relayWorld(t, { port: board })
  const relayId = await w.opened({ reader: R1 })
  await w.opened({ reader: R2 })
  board.open = false
  await w.keep(R1)
  await nothing(w, 'closed')
  board.open = true
  assert.deepEqual([await w.keep(R1), await w.keep(R2), await send(w, relayId)], [refused(REFUSAL.closed), refused(REFUSAL.closed), refused(REFUSAL.closed)])
  await nothing(w, 'reopened')
  w.book.hear('anew')
  await w.opened({ reader: R1 })
  assert.deepEqual(w.session(relayId).log.texts(), ['anew'])
})
caseTest('WSC-ST-10', 'Fishball\'s row ends', 'every relayed session is deleted before the row is gone, its streams end, the route and the topic are withdrawn', async (t) => {
  const w = await relayWorld(t)
  await w.opened({ reader: R1 })
  await w.opened({ reader: R2, sessionId: OTHER })
  await w.live()
  await w.live(OTHER)
  await w.stop()
  assert.deepEqual([w.store.here.size, w.routes.size, w.topics.size], [0, 0, 0])
  await seen(() => w.fake.sessionStreams().length === 0, () => 'streams: ' + w.fake.sessionStreams())
})

// ------------------------------------------------------------------------------------------- the owner writes

for (const [name, action, body] of [[TOOL.message, ACTION.send, { text: OWNER_TEXT, submissionId: SUBMISSION }], [TOOL.stop, ACTION.stop, {}]]) {
  caseTest('WSC-DT-06', name, action + ' calls the target\'s ' + name + ' for that session with arguments the connector takes (its published input schema)', async (t) => {
    const w = await relayWorld(t)
    assert.deepEqual(await w.ask(action, { relayId: await w.opened(), ...body }), OK)
    const calls = w.fake.told.filter((call) => call.name === name)
    assert.deepEqual([calls.length, calls[0].args.sessionId], [1, SESSION])
    const { inputSchema } = K1.TOOLS.find((tool) => tool.name === name)
    assert.deepEqual(validateJsonSchemaValue(inputSchema, calls[0].args, '$'), [], 'the connector refuses these as invalid-arguments: ' + JSON.stringify(calls[0].args))
  })
}

/** [what was typed, how the record words it] */
const LONG = 'fbtest long '.repeat(3_000)
const TYPED = [
  ['one line', OWNER_TEXT, OWNER_TEXT], ['lines, spaces around, other scripts', '  第一行\n\n\tsecond – “line” 🐟 \n', '  第一行\n\n\tsecond – “line” 🐟 \n'],
  ['a key the record hides', 'use password=fbtestcanary1 now', 'use password=[redacted] now'], ['longer than a page shows', LONG, LONG],
]
for (const [row, typed, recorded] of TYPED) {
  caseTest('WSC-EP-05', row, 'a text sent (' + row + ') reaches the session as typed, waits in the topic, and leaves it once the record holds it', async (t) => {
    const w = await relayWorld(t)
    w.book.start()
    const relayId = await w.opened()
    await w.live()
    assert.deepEqual(await send(w, relayId, { text: typed }), OK)
    assert.equal(sends(w)[0].args.message, typed)
    assert.deepEqual(pendingOf(w, relayId), [{ submissionId: SUBMISSION, text: typed, lost: false }])
    w.book.hear(recorded)
    w.push()
    await shows(w, relayId, 'pending', [])
    assert.deepEqual(w.session(relayId).log.texts(), [recorded])
  })
}
caseTest('WSC-EP-06', 'what is not the text', 'the same words said earlier, by the agent, or as added context are not the text that was sent; of two equal texts one is there when the record holds one', async (t) => {
  const w = await relayWorld(t)
  w.book.start()
  w.book.hear(OWNER_TEXT)
  const relayId = await w.opened()
  await w.live()
  for (const submissionId of ['a', 'b']) await send(w, relayId, { submissionId })
  const waiting = () => pendingOf(w, relayId).map(({ submissionId }) => submissionId)
  w.book.say(OWNER_TEXT)
  w.book.put({ type: TYPE.message, role: ROLE.context, text: OWNER_TEXT })
  w.push()
  await seen(() => w.session(relayId).log.texts().length === 3, () => 'precondition: both were read')
  await sleep(QUIET_MS)
  assert.deepEqual(waiting(), ['a', 'b'])
  for (const left of [1, 0]) {
    w.book.hear(OWNER_TEXT)
    w.push()
    await seen(() => waiting().length === left, () => 'waiting: ' + waiting())
    await sleep(QUIET_MS)
    assert.equal(waiting().length, left)
  }
})
caseTest('WSC-ST-11', 'the same submission twice', 'one submissionId is sent once: asked twice at once, again later, and again after the text stood in the session, each answered ok; the board is told once', async (t) => {
  const board = boardOf()
  const w = await relayWorld(t, { port: board })
  w.book.start()
  const relayId = await w.opened()
  await w.live()
  assert.deepEqual(await Promise.all([send(w, relayId), send(w, relayId)]), [OK, OK])
  assert.deepEqual(await send(w, relayId), OK)
  assert.deepEqual([sends(w).length, pendingOf(w, relayId).length], [1, 1])
  w.book.hear(OWNER_TEXT)
  w.push()
  await shows(w, relayId, 'pending', [])
  assert.deepEqual(await send(w, relayId), OK)
  assert.deepEqual([sends(w).length, pendingOf(w, relayId), board.told.length], [1, [], 1])
  await send(w, relayId, { submissionId: SUBMISSION_2 })
  assert.equal(sends(w).length, 2, 'another submission of the same words')
})
caseTest('WSC-DT-07', 'refused', 'a text the target refuses answers its code and leaves nothing waiting, the board is told nothing; the same submission is sent when it is asked again', async (t) => {
  let answer
  const board = boardOf()
  const w = await relayWorld(t, { port: board, tool: () => answer })
  const relayId = await w.opened()
  for (const code of [CODE.queueFull, CODE.notManaged, CODE.forbidden, CODE.unknownSession]) {
    answer = { refuse: code }
    assert.deepEqual(await send(w, relayId), refused(code))
    assert.deepEqual([pendingOf(w, relayId), board.told], [[], []], code)
  }
  answer = {}
  const before = sends(w).length
  assert.deepEqual(await send(w, relayId), OK)
  assert.deepEqual([sends(w).length, board.told.length, pendingOf(w, relayId).length], [before + 1, 1, 1])
})
caseTest('WSC-DT-07', 'arguments', 'a blank, missing or non-text text or submissionId is invalid-arguments, a session that is not relayed relay-closed; the target hears nothing', async (t) => {
  const w = await relayWorld(t)
  const relayId = await w.opened()
  for (const name of ['text', 'submissionId']) for (const value of [undefined, '', ' \n', 7]) assert.deepEqual(await send(w, relayId, { [name]: value }), refused(CODE.invalidArguments), `${name}: ${JSON.stringify(value)}`)
  for (const unknown of [idPrefix + 'unknown', SESSION, '', undefined, '__proto__']) {
    for (const action of [ACTION.send, ACTION.stop, ACTION.forget]) assert.deepEqual(await w.ask(action, { relayId: unknown, text: OWNER_TEXT, submissionId: SUBMISSION }), refused(REFUSAL.closed), `${action} ${unknown}`)
  }
  assert.deepEqual([w.fake.told, pendingOf(w, relayId)], [[], []])
})
caseTest('WSC-DT-07', 'no answer', 'a text whose answer never came is send-unsure, and is not sent a second time for the same submission; off a connection it is disconnected and can be asked again', async (t) => {
  let answer = { drop: true }
  const w = await relayWorld(t, { tool: () => answer })
  const relayId = await w.opened()
  assert.deepEqual(await send(w, relayId), refused(REFUSAL.unsure))
  const reached = sends(w).length
  answer = {}
  assert.deepEqual([await send(w, relayId), sends(w).length], [refused(REFUSAL.unsure), reached])
  await w.fake.drop()
  await untilTrue(() => w.link.status().state !== STATE.connected)
  assert.deepEqual(await send(w, relayId, { submissionId: SUBMISSION_2 }), refused(DISCONNECTED))
  await w.fake.restore()
  await untilState(w.link, STATE.connected)
  assert.deepEqual(await send(w, relayId, { submissionId: SUBMISSION_2 }), OK)
})
caseTest('WSC-ST-12', 'the target cannot be read', 'a text sent while the record cannot be read waits, however long, and is not called lost; read again, it is found', async (t) => {
  let failing = false
  const w = await relayWorld(t, { read: (uri) => (failing ? { status: 500 } : w.read(uri)) })
  w.book.state = SESSION_STATE.idle
  const relayId = await w.opened()
  await w.live()
  failing = true
  assert.deepEqual(await send(w, relayId), OK)
  await shows(w, relayId, 'code', REFUSAL.failed)
  w.timers.pass(10 * settleMs)
  w.push()
  await sleep(QUIET_MS)
  assert.deepEqual(pendingOf(w, relayId), [{ submissionId: SUBMISSION, text: OWNER_TEXT, lost: false }])
  w.book.hear(OWNER_TEXT)
  failing = false
  w.push()
  await shows(w, relayId, 'pending', [])
})
caseTest('WSC-BVA-05', 'an idle session', 'a text an idle session did not take waits as long as it may take to start on it (± 1 ms), then is lost; when it stands there after all it leaves the topic', async (t) => {
  const w = await relayWorld(t)
  w.book.state = SESSION_STATE.idle
  const relayId = await w.opened()
  await w.live()
  await send(w, relayId)
  await sleep(QUIET_MS)
  w.timers.pass(settleMs - 1)
  await sleep(QUIET_MS)
  assert.equal(pendingOf(w, relayId)[0].lost, false, 'a millisecond before')
  w.timers.pass(1)
  await shows(w, relayId, 'pending', [{ submissionId: SUBMISSION, text: OWNER_TEXT, lost: true }])
  w.book.hear(OWNER_TEXT)
  w.push()
  await shows(w, relayId, 'pending', [])
})
caseTest('WSC-ST-13', 'running, waiting, idle', 'a text is not lost while the session runs or waits, however long; it is once the session goes idle without it', async (t) => {
  const w = await relayWorld(t)
  w.book.start()
  const relayId = await w.opened()
  await w.live()
  await send(w, relayId)
  for (const state of [SESSION_STATE.running, SESSION_STATE.waiting]) {
    w.book.state = state
    w.push()
    await shows(w, relayId, 'state', state)
    w.timers.pass(10 * settleMs)
    await w.keep()
    await sleep(QUIET_MS)
    assert.equal(pendingOf(w, relayId)[0].lost, false, state)
  }
  w.book.end(OUTCOME.completed)
  w.push()
  await shows(w, relayId, 'state', SESSION_STATE.idle)
  await seen(() => pendingOf(w, relayId)[0].lost, () => 'not lost: ' + JSON.stringify(pendingOf(w, relayId)))
})
caseTest('WSC-ST-15', 'the page left meanwhile', 'a text whose page left before its answer came is answered and told to the board all the same, and brings the session back for nobody', async (t) => {
  let release
  const held = new Promise((resolve) => { release = resolve })
  const board = boardOf()
  const w = await relayWorld(t, { port: board, tool: () => held })
  const relayId = await w.opened()
  const sending = send(w, relayId)
  await seen(() => sends(w).length === 1, () => 'precondition: on its way')
  await w.leave()
  release()
  assert.deepEqual([await sending, board.told.length], [OK, 1])
  await sleep(QUIET_MS)
  await nothing(w, 'after the answer')
})
caseTest('WSC-ST-14', 'forget', 'forget drops that text alone, lost or not; an unknown one changes nothing; the target hears nothing of it', async (t) => {
  const w = await relayWorld(t)
  w.book.state = SESSION_STATE.idle
  const relayId = await w.opened()
  for (const submissionId of ['a', 'b', 'c']) await send(w, relayId, { submissionId })
  const forget = (submissionId) => w.ask(ACTION.forget, { relayId, submissionId })
  const waiting = () => pendingOf(w, relayId).map(({ submissionId }) => submissionId)
  const told = w.fake.told.length
  assert.deepEqual([await forget('b'), waiting()], [OK, ['a', 'c']])
  assert.deepEqual([await forget('unknown'), waiting()], [OK, ['a', 'c']])
  await sleep(QUIET_MS)
  w.timers.pass(settleMs)
  await seen(() => pendingOf(w, relayId).every(({ lost }) => lost), () => 'precondition: both lost')
  assert.deepEqual([await forget('a'), waiting()], [OK, ['c']])
  assert.equal(w.fake.told.length, told)
})
caseTest('WSC-DT-08', 'stop', 'stop ends that session\'s turn on the target, once per request; what the target refuses keeps its code and the board is told nothing; without an answer it is no success', async (t) => {
  let answer = {}
  const board = boardOf()
  const w = await relayWorld(t, { port: board, tool: () => answer })
  w.book.start()
  const relayId = await w.opened()
  assert.deepEqual([await w.ask(ACTION.stop, { relayId }), stops(w).length, board.told.length], [OK, 1, 1])
  for (const code of [CODE.notManaged, CODE.unknownSession]) {
    answer = { refuse: code }
    assert.deepEqual(await w.ask(ACTION.stop, { relayId }), refused(code))
  }
  answer = { drop: true }
  assert.equal((await w.ask(ACTION.stop, { relayId })).ok, false)
  assert.deepEqual([board.told.length, pendingOf(w, relayId)], [1, []])
})

// ------------------------------------------------------------------------------------------- what the board and the page are told

/** [how the board takes it, its answer] */
const BOARD_ANSWERS = [
  ['takes it', async () => OK], ['refuses it', async () => refused('WORK_SESSION_NOT_BOUND')], ['rejects', async () => { throw new Error(SECRET + OWNER_TEXT) }],
  ['answers nothing', async () => undefined],
]
for (const [row, answer] of BOARD_ANSWERS) {
  caseTest('WSC-DT-09', 'the board ' + row, 'the board is told once of a text and once of a stop, after the session has it, with the session and the words alone; that it ' + row + ' changes neither answer', async (t) => {
    const order = []
    const board = boardOf({ answer: (args) => { order.push('board'); return answer(args) } })
    const w = await relayWorld(t, { port: board, tool: () => { order.push('target'); return {} } })
    const relayId = await w.opened()
    assert.deepEqual(await send(w, relayId), OK)
    assert.deepEqual(board.told, [{ ...TARGET, sessionId: SESSION, text: OWNER_TEXT }])
    assert.equal(pendingOf(w, relayId).length, 1)
    assert.deepEqual(await w.ask(ACTION.stop, { relayId }), OK)
    assert.deepEqual(board.told.slice(1), [{ ...TARGET, sessionId: SESSION }], 'a stop has no text')
    assert.deepEqual(order, ['target', 'board', 'target', 'board'])
    assert.ok(!w.logs.some((line) => line.includes(OWNER_TEXT)), 'logged: ' + w.logs.join('\n'))
  })
}
caseTest('WSC-DT-09', 'a board without ownerTold', 'without a board, with one that cannot be told, and with no task that holds the session, a text and a stop go to the session all the same', async (t) => {
  const { ownerTold: _none, ...older } = boardOf()
  for (const port of [undefined, older, boardOf({ owner: null })]) {
    const w = await relayWorld(t, { port })
    const relayId = await w.opened()
    assert.deepEqual([await send(w, relayId), await w.ask(ACTION.stop, { relayId })], [OK, OK])
    assert.deepEqual([sends(w).length, stops(w).length], [1, 1])
  }
})
caseTest('WSC-EP-07', 'words in the topic', 'the topic holds no word of the session, its title included, but the owner\'s own texts that wait; nothing of either is logged', async (t) => {
  const w = await relayWorld(t, { books: { [SESSION]: new RecordBook({ title: SECRET }) } })
  w.book.start()
  w.book.hear(SECRET)
  w.book.put({ type: TYPE.reasoning, text: SECRET })
  w.book.put({ type: TYPE.tool, name: 'bash', kind: KIND.command, title: SECRET, input: SECRET, output: SECRET, status: STATUS.done })
  w.book.put({ type: TYPE.approval, requestId: 'r', summary: SECRET, reason: SECRET, status: STATUS.running })
  const relayId = await w.opened({ title: SECRET })
  await w.live()
  await send(w, relayId)
  w.book.say(SECRET)
  w.push()
  await seen(() => w.session(relayId).log.texts().filter((text) => text === SECRET).length === 3, () => 'precondition: all read')
  const frame = JSON.stringify(w.frame())
  assert.ok(frame.includes(OWNER_TEXT) && !frame.includes(SECRET), frame)
  assert.deepEqual(Object.keys(w.frame()[relayId]).sort(), ['agent', 'code', 'endpointEpoch', 'pending', 'sessionId', 'state', 'target', 'targetId', 'taskId'])
  assert.ok(!w.logs.some((line) => line.includes(SECRET) || line.includes(OWNER_TEXT)), 'logged: ' + w.logs.join('\n'))
})

// ------------------------------------------------------------------------------------------- the route and the streams

caseTest('WSC-DT-10', 'the route', 'the route takes POST alone; an unknown or missing action, and a body that is no object, are invalid-arguments and change nothing; an answer is HTTP 200 exactly when it is ok', async (t) => {
  const w = await relayWorld(t)
  assert.deepEqual([...w.routes.get(SEAM_WORK_SESSION.route).methods], ['POST'])
  const open = { reader: R1, ...TARGET, sessionId: SESSION, title: '' }
  for (const body of [open, ...['', 'read', 'constructor', '__proto__', 7, null].map((action) => ({ ...open, action })), 'null', '[]', '"open"', '7', '{', '']) {
    const { status, body: answer } = await w.request(body)
    assert.deepEqual([answer, status >= 400 && status < 500], [refused(CODE.invalidArguments), true], JSON.stringify(body))
  }
  assert.deepEqual([w.fake.reads, w.store.made], [[], []])
  assert.equal((await w.request({ action: ACTION.open, ...open })).status, 200)
  assert.notEqual((await w.request({ action: ACTION.keep, reader: R2 })).status, 200)
})

/** The connector's listen streams for one Fishball, its event stream included. */
const STREAM_CAP = 8
for (const [row, count, slow] of [['10 sessions, each at rest', 10, false], ['20 sessions, streams slow to open', 20, true]]) {
  caseTest('WSC-UC-01', row, 'one page opens ' + row + ': the last one alone is relayed and followed, the target\'s cap of ' + STREAM_CAP + ' streams never refuses one; the link\'s own stream is the same one and still polls; nothing is rejected unhandled', async (t) => {
    const rejections = []
    const onRejection = (reason) => { rejections.push(String(reason?.stack ?? reason)) }
    process.on('unhandledRejection', onRejection)
    t.after(() => process.off('unhandledRejection', onRejection))
    const ids = Array.from({ length: count }, (_, i) => 's-' + (i + 1))
    const w = await relayWorld(t, { maxStreams: STREAM_CAP, holdListen: (uri) => slow && ids.some((id) => uri === recordUri(id)) })
    let relayId
    for (const sessionId of ids) {
      relayId = await w.opened({ sessionId })
      assert.deepEqual(w.relayed(), [sessionId])
      if (!slow) await w.live(sessionId)
    }
    const last = ids.at(-1)
    if (slow) {
      await seen(() => w.fake.opening().length === 1 && w.fake.opening()[0] === recordUri(last), () => 'still being opened: ' + w.fake.opening())
      assert.ok(w.fake.held.length > STREAM_CAP, 'precondition: more listens than places: ' + w.fake.held.length)
      w.fake.acknowledge(recordUri(last))
      await w.live(last)
    }
    await seen(() => w.fake.sessionStreams().length === 1 && w.store.here.size === 1, () => 'streams: ' + w.fake.sessionStreams())
    assert.deepEqual([w.fake.sessionStreams(), w.fake.refusedByCap], [[recordUri(last)], 0])
    w.bookOf(last).hear('heard')
    w.push(last)
    await reads(w, relayId, ['heard'])
    const before = w.counts.polls
    w.fake.hintEvents()
    await seen(() => w.counts.polls > before, () => 'no poll after an events hint')
    assert.deepEqual([w.fake.streamsEver(EVENTS).length, w.fake.openStreams(EVENTS).length, w.link.status().state], [1, 1, STATE.connected])
    await w.leave()
    await nothing(w, 'after leaving')
    assert.deepEqual(rejections, [])
  })
}
