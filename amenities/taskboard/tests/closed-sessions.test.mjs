/**
 * GET /api/fishball-taskboard/closed-sessions (1.6.0, DESIGN §45.4): which closed task had which session, for the page's search
 * of what was said in them (DSH names a session it found, never its task). From the requirement alone: a row `{taskId, sessionId}`
 * for every task of status done or dropped that has a session of its own, whoever closed it; an open task is never in it, a
 * reopened one leaves it; at most the newest 500 closed tasks, which is what the board keeps; the owner's alone, as the board's
 * other reads. A task whose work is submitted waits for the owner's consent: it is open, in no row, and its session stays where it is
 * until then. Several tasks closed at once each end done, archived and in a row. CLS-DT, -ST and -BVA run the real row in memory
 * (ps1-worker/world.mjs), CLS-EP in a booted DSH.
 * Techniques: DT (status × session × Project), ST (closed and reopened by each hand, submitted, sent back and accepted, several closed at
 * once), BVA (499 / 500 / 501 closed), EP (who asks).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { ROUTE } from './system/constants.mjs'
import { row } from './system/cases.mjs'
import { closedTask } from './system/owner.mjs'
import { sharedWorld } from './system/world.mjs'
import { STATUS } from './v4-support.mjs'
import { TB2A, makeDoc, taskRecord, tid } from './tb2a/world.mjs'
import { P, T1, W1, accepted, fixture, json, seedSession, settle, world as memoryWorld } from './ps1-worker/world.mjs'

const CLOSED = Object.freeze([STATUS.done, STATUS.dropped])
/** The board keeps this many closed tasks. */
const KEPT = 500
const REVIEW = Object.freeze({ whatToReview: 'fbtest result', howToVerify: 'fbtest compare' })
const OWNER = Object.freeze({ drop: ROUTE.drop, reopen: ROUTE.reopen, approve: '/api/fishball-taskboard/approve', sendBack: '/api/fishball-taskboard/send-back' })

const byTask = (a, b) => (a.taskId < b.taskId ? -1 : 1)
const rowsOf = (...ids) => ids.map((taskId) => ({ taskId, sessionId: seedSession(taskId) })).sort(byTask)
/** What the route answers: its rows, by task id. */
async function ask(w) {
  const fetch = w.state.routes.get('GET ' + ROUTE.closedSessions)
  assert.ok(fetch, 'the route is registered')
  const response = await fetch(new Request('http://localhost' + ROUTE.closedSessions))
  const body = await response.json()
  assert.deepEqual([response.status, body.ok], [ROUTE.status.ok, true], json(body))
  return body.sessions.toSorted(byTask)
}

test('CLS-DT-01 the rows are exactly the closed tasks with a session of their own: done and dropped, of Default, a Project and its sub-Project, each {taskId, sessionId} alone; no open task, whatever its status, and no closed one without a session', async (t) => {
  const more = (n, projectId, status, sessionId) => taskRecord({ id: tid(n), projectId, status, ...(CLOSED.includes(status) ? { closedAt: 1 } : {}), ...(sessionId ? { taskSessionId: seedSession(tid(n)) } : {}) })
  const w = await memoryWorld(t, { doc: fixture({
    led: [T1.own, T1.sib, T1.done, T1.dropped],
    tasks: [
      more(71, P.default, STATUS.done, true), more(72, P.child, STATUS.dropped, true),
      more(73, P.own, STATUS.done, false), more(74, P.own, STATUS.dropped, false),
      { ...more(75, P.own, STATUS.blocked, true), block: { id: 'block:fbtest-cls', reason: 'fbtest waits', hook: { kind: 'time', at: '2099-01-01T00:00:00Z' }, createdAt: 1 } },
      { ...more(76, P.own, STATUS.awaitingReview, true), review: { id: 'review:fbtest-cls', kind: 'final', createdAt: 1, ...REVIEW } },
    ],
  }) })
  assert.deepEqual(await ask(w), rowsOf(T1.done, T1.dropped, tid(71), tid(72)))
})
test('CLS-DT-02 a board without a closed task answers no row', async (t) => {
  const w = await memoryWorld(t, { doc: makeDoc({ tasks: [taskRecord({ id: T1.def, taskSessionId: seedSession(T1.def) })] }) })
  assert.deepEqual(await ask(w), [])
})

const expected = (w, id) => ({ taskId: id, expectedVersion: w.task(id).version })
const submit = async (w, id, manager = P.own) => accepted(await w.manage(manager, W1.update, { id, status: STATUS.awaitingReview, review: REVIEW }), 'precondition: submitted')
const accept = (w, id) => w.ownerPost(OWNER.approve, { ...expected(w, id), reviewId: w.task(id).review.id })
/** [who closes it and how, the close, the status it ends in]. */
const CLOSES = Object.freeze([
  ['its manager drops it', (w, id) => w.manage(P.own, W1.update, { id, status: STATUS.dropped }), STATUS.dropped],
  ['its manager sets it done', (w, id) => w.manage(P.own, W1.update, { id, status: STATUS.done }), STATUS.done],
  ['the owner drops it', (w, id) => w.ownerPost(OWNER.drop, expected(w, id)), STATUS.dropped],
  ['the owner accepts it', async (w, id) => { await submit(w, id); return accept(w, id) }, STATUS.done],
])
for (const [label, close, status] of CLOSES) {
  test('CLS-ST-01 ' + label + ': its row appears then, leaves when the owner reopens it, and is back once it is closed again', async (t) => {
    const w = await memoryWorld(t, { doc: fixture({ led: [T1.own, T1.own2] }) })
    assert.deepEqual(await ask(w), [], 'open')
    accepted(await close(w, T1.own), label)
    assert.equal(w.task(T1.own).status, status)
    assert.deepEqual(await ask(w), rowsOf(T1.own), 'closed')
    accepted(await w.ownerPost(OWNER.reopen, { ...expected(w, T1.own), instruction: 'fbtest go on' }), 'reopened')
    assert.deepEqual(await ask(w), [], 'reopened')
    accepted(await close(w, T1.own), label + ' again')
    assert.deepEqual(await ask(w), rowsOf(T1.own), 'closed again')
  })
}

/** The tasks whose sessions the page's frame names, which is what its panel and its tree list. */
const listed = (w) => w.state.page.spec.frame('http://localhost/').taskSessions.map(({ taskId }) => taskId).sort()
/**
 * The board over a core that archives task sessions: `archived` holds those it did, `{taskId, sessionId}`. An archive takes a moment, so that
 * closes asked for together overlap; `refuse(taskId)` true has it fail.
 */
async function archiving(t, { doc, refuse = () => false }) {
  const archived = []
  const w = await memoryWorld(t, { doc, member: (instance) => ({
    ...instance,
    taskSessions: {
      ...instance.taskSessions,
      async archive({ taskId, sessionId }) {
        await settle(1)
        if (refuse(taskId)) return { ok: false, code: 'archive-failed', taskId, sessionId }
        archived.push({ taskId, sessionId })
        return { ok: true, taskId, sessionId, archived: true }
      },
      async archiveTask(taskId) {
        const sessionId = w.sessionOf(taskId)
        const { ok } = await this.archive({ taskId, sessionId })
        return { ok: true, taskId, sessionId, generation: 1, cleared: { pending: 0, continuation: false }, archive: { attempted: true, archived: ok } }
      },
    },
  }) })
  return Object.assign(w, { archived: () => archived.toSorted(byTask) })
}

test('CLS-ST-02 submitted for the owner\'s consent, sent back, submitted again: no row, its session is not archived and the page still lists it; accepted, it has its row, its session is archived and the page lists it no more', async (t) => {
  const w = await archiving(t, { doc: fixture({ led: [T1.own] }) })
  const stillOpen = async (status, label) => assert.deepEqual([w.task(T1.own).status, await ask(w), w.archived(), listed(w)], [status, [], [], [T1.own]], label)
  await submit(w, T1.own)
  await stillOpen(STATUS.awaitingReview, 'submitted')
  const { version: expectedVersion, review: { id: reviewId } } = w.task(T1.own)
  accepted(await w.ownerPost(OWNER.sendBack, { taskId: T1.own, expectedVersion, reviewId, feedback: 'fbtest once more' }), 'sent back')
  await stillOpen(STATUS.inProgress, 'sent back')
  await submit(w, T1.own)
  await stillOpen(STATUS.awaitingReview, 'submitted again')
  accepted(await accept(w, T1.own), 'accepted')
  assert.deepEqual([w.task(T1.own).status, await ask(w), w.archived(), listed(w)], [STATUS.done, rowsOf(T1.own), rowsOf(T1.own), []])
})

/** Three tasks of one Project, each with its session and a work session, all submitted; T1.sib stays open beside them. */
const MATTER = Object.freeze([T1.own, T1.own2, tid(81)])
async function matter(t, options = {}) {
  const w = await archiving(t, { doc: fixture({ led: [...MATTER, T1.sib], tasks: [taskRecord({ id: MATTER[2], projectId: P.own, taskSessionId: seedSession(MATTER[2]) })] }), ...options })
  for (const id of MATTER) { await w.worker(id, 'session-fbtest-work-' + id); await submit(w, id) }
  assert.deepEqual([await ask(w), listed(w)], [[], [...MATTER, T1.sib].sort()], 'precondition: all submitted, none closed')
  return w
}
/** How the three are closed: [row, `(w)` → the answers in their order, the status each ends in]. */
const TOGETHER = Object.freeze([
  ['the owner accepts them one after another', async (w) => { const answers = []; for (const id of MATTER) answers.push(await accept(w, id)); return answers }, MATTER.map(() => STATUS.done)],
  ['the owner accepts them in the same moment', (w) => Promise.all(MATTER.map((id) => accept(w, id))), MATTER.map(() => STATUS.done)],
  ['the owner accepts one, drops one and its manager drops one in the same moment', (w) => Promise.all([accept(w, MATTER[0]), w.ownerPost(OWNER.drop, expected(w, MATTER[1])), w.manage(P.own, W1.update, { id: MATTER[2], status: STATUS.dropped })]), [STATUS.done, STATUS.dropped, STATUS.dropped]],
])
for (const [label, close, ends] of TOGETHER) {
  test('CLS-ST-03 three tasks of one matter, ' + label + ': every one is closed, its work session let go, its session archived once and in a row; the page lists none of them, and a task that is not among them stays', async (t) => {
    const w = await matter(t)
    for (const [at, answer] of (await close(w)).entries()) accepted(answer, MATTER[at])
    await settle()
    assert.deepEqual(MATTER.map((id) => w.task(id).status), ends)
    assert.deepEqual([await ask(w), w.archived(), listed(w)], [rowsOf(...MATTER), rowsOf(...MATTER), [T1.sib]])
    assert.deepEqual([w.doc().closing ?? null, w.doc().closings ?? []], [null, []], 'no close is left half done')
    const stopped = w.io.order.filter(([op]) => op === 'session_stop').map(([, sessionId]) => sessionId)
    assert.deepEqual(stopped.toSorted(), MATTER.map((id) => 'session-fbtest-work-' + id).sort(), 'each work session once')
  })
}
test('CLS-ST-04 three accepted in the same moment, one of them from a page that is out of date: that one is refused and stays submitted, its session as it was; the other two are done, archived and in a row', async (t) => {
  const w = await matter(t)
  const [stale, ...others] = MATTER
  const { version, review } = w.task(stale)
  const [refusedOne, ...answers] = await Promise.all([w.ownerPost(OWNER.approve, { taskId: stale, expectedVersion: version - 1, reviewId: review.id }), ...others.map((id) => accept(w, id))])
  assert.equal(refusedOne.ok, false, json(refusedOne))
  for (const answer of answers) accepted(answer)
  assert.deepEqual([w.task(stale).status, ...others.map((id) => w.task(id).status)], [STATUS.awaitingReview, STATUS.done, STATUS.done])
  assert.deepEqual([await ask(w), w.archived(), listed(w)], [rowsOf(...others), rowsOf(...others), [stale, T1.sib].sort()])
})
test('CLS-ST-05 three accepted in the same moment, the session of one cannot be archived now: all three are done and in a row all the same, and the other two are archived', async (t) => {
  const [failing, ...others] = MATTER
  const w = await matter(t, { refuse: (taskId) => taskId === failing })
  const [failed, ...answers] = await Promise.all(MATTER.map((id) => accept(w, id)))
  assert.equal(failed.ok, false, 'its archive is still owed: ' + json(failed))
  for (const answer of answers) accepted(answer)
  assert.deepEqual(MATTER.map((id) => w.task(id).status), MATTER.map(() => STATUS.done))
  assert.deepEqual([await ask(w), w.archived(), listed(w)], [rowsOf(...MATTER), rowsOf(...others), [T1.sib]])
})

for (const before of [KEPT - 2, KEPT - 1, KEPT]) {
  const oldest = before + 1 > KEPT ? 1 : 0
  test('CLS-BVA-01 ' + (before + 1) + ' closed tasks: ' + (oldest ? 'the newest ' + KEPT + ' have a row, the oldest none' : 'each has its row'), async (t) => {
    const closed = Array.from({ length: before }, (_, i) => taskRecord({ id: tid(1000 + i), status: CLOSED[i % CLOSED.length], closedAt: 10 + i, updatedAt: 10 + i, taskSessionId: seedSession(tid(1000 + i)) }))
    const w = await memoryWorld(t, { doc: makeDoc({ tasks: [...closed, taskRecord({ id: T1.def, taskSessionId: seedSession(T1.def) })] }) })
    accepted(await w.manage(P.default, TB2A.tool.update, { id: T1.def, status: STATUS.dropped }), 'the last one closes')
    assert.deepEqual(await ask(w), rowsOf(...closed.slice(oldest).map(({ id }) => id), T1.def))
  })
}

const booted = sharedWorld('tb-closed-sessions')
row(booted, 'CLS-EP-01', 'who asks', 'the owner\'s page reads the rows; without the owner\'s sign-in the route answers what the board\'s other reads answer then, and no row; it takes no POST', async (tb) => {
  const id = await closedTask(tb, 'closed session', STATUS.dropped)
  const mine = await tb.get(ROUTE.closedSessions)
  assert.equal(mine.status, ROUTE.status.ok, mine.text)
  const [found, ...others] = mine.json.sessions.filter((item) => item.taskId === id)
  assert.deepEqual([Object.keys(found).sort(), others], [['sessionId', 'taskId'], []])
  assert.equal((await tb.get(ROUTE.taskSession + '?taskId=' + encodeURIComponent(id))).json.sessionId, found.sessionId, 'the session the report of that task opens')
  const signedOut = async (route) => { const answer = await tb.w.request(route, { cookie: false }); return [answer.status, answer.text] }
  const [status, text] = await signedOut(ROUTE.closedSessions)
  assert.deepEqual([status, text], await signedOut(ROUTE.board), 'as the board')
  assert.ok(!ROUTE.success(status) && !text.includes(found.sessionId), status + ' ' + text)
  assert.ok(!ROUTE.success((await tb.post(ROUTE.closedSessions, {})).status), 'no POST')
})
