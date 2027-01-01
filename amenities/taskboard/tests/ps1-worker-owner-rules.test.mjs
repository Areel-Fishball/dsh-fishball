// Three rules the owner decided on 2026-12-22 after the review of 0a3d34e5b, written from the rules alone: S6 only the owner
// lifts their Stop of a task session; S9 a task session's failed first turn is a failed start; S14 (updated, DESIGN §46.3) a task
// without progress is its manager's to ask about, three stillnesses in a row at most, and then the owner's: its own session is
// reminded of nothing. World: ./ps1-worker/world.mjs.
// Techniques: decision table (input x lifts or not; act x counts as a change or not), state transition, BVA (3 stillnesses).
import assert from 'node:assert/strict'
import test from 'node:test'
import { WAKE_ORIGIN, wakeClassOf, wakeSource } from 'fishball-shared/wake-source'
import { TB2A } from './tb2a/world.mjs'
import { P, T1, W1, accepted, ensured, failureOf, fixture, json, next, procedureTask, refused, restarted, stillsInARow, until, withWords, work, world } from './ps1-worker/world.mjs'

const A = W1.action
const S = TB2A.status
const O = W1.outcome
const WORKER = 'session-fbtest-rules-worker'
const ROUTE = Object.freeze({ sendBack: '/api/fishball-taskboard/send-back', reopen: '/api/fishball-taskboard/reopen' })
const REVIEW = Object.freeze({ whatToReview: 'fbtest what', howToVerify: 'fbtest how' })
const led = (t, options = {}) => world(t, { doc: fixture({ led: [T1.own, T1.own2, T1.def] }), ...options })
const on = (t, options = {}) => world(t, { taskSessions: true, ...options })
const waking = (w, id) => w.deliverable(w.io.task, (r) => r.delivery.taskId === id && r.wake)
const wakes = (got) => got.filter((r) => r.wake)

// ---------------------------------------------------------------------------------------- S6: the owner's Stop

/** T1.own stopped by the owner while a message of its manager, accepted before, waits. */
async function stoppedByOwner(t, extra = async () => {}) {
  const w = await led(t)
  const arranged = await extra(w)
  const text = next('accepted before the Stop')
  accepted(await w.act(P.own, A.message, { taskId: T1.own, text }))
  await w.taskTurn(T1.own, O.stopped)
  return { w, text, arranged }
}
async function assertStopped(w, label) {
  assert.equal(w.port().taskStanding(T1.own).stopped, true, label + ': standing')
  assert.deepEqual(waking(w, T1.own).map((r) => r.key), [], label + ': nothing deliverable')
  refused(await w.act(P.own, A.message, { taskId: T1.own, text: 'fbtest refused' }), W1.code.ownerStopped, 'taskId', label)
}

test('S6a the owner\'s Stop of a task session is on the port\'s taskStanding and outlives everything but the owner: turn ends, its notice being read, a worker\'s report and state, a dependency, another task\'s owner, Fishball\'s own and other input, a wrong ownerContinued and a restart', async (t) => {
  const { w } = await stoppedByOwner(t, (world) => world.worker(T1.own, WORKER, 'idle'))
  await assertStopped(w, 'stopped')
  assert.notEqual(w.port().taskStanding(T1.own2).stopped, true, 'another task is not')
  const origin = WAKE_ORIGIN.board
  const steps = {
    'a completed turn': () => w.taskTurn(T1.own),
    'an interrupted turn': () => w.taskTurn(T1.own, O.interrupted),
    'its non-waking notices read': async () => { for (const r of w.laneOf(T1.own).filter((x) => !x.wake && x.handed === null)) { r.handed = 'admitted'; await w.io.view().settle(r, 'admitted') } await w.settle() },
    'its worker ran and went idle': async () => { await w.setWorker(WORKER, 'running'); await w.setWorker(WORKER, 'idle') },
    'a board fact about it': () => w.manage(P.own, W1.update, { id: T1.own, note: 'fbtest noted' }),
    'its manager\'s turns': () => w.projectTurn(P.own),
    'the owner in another task\'s session': () => w.ownerSays(T1.own2),
    'the owner\'s answers of another task': () => w.ownerSays(T1.own2, { card: true }),
    'Fishball\'s own wake message': () => w.says(T1.own, wakeSource([{ seq: 1, origin, class: wakeClassOf(origin, true), source: 'fishball-taskboard', key: 'fbtest-key', blocks: [0, 1] }])),
    'another plugin\'s message': () => w.says(T1.own, { kind: 'plugin', plugin: 'fbtest' }),
  }
  for (const [label, step] of Object.entries(steps)) { await step(); await assertStopped(w, label) }
  const sessionId = w.sessionOf(T1.own)
  for (const args of [{ taskId: T1.own, sessionId: 'session-fbtest-wrong' }, { taskId: 't_fbtest-unknown', sessionId }, { taskId: T1.own2, sessionId }, { taskId: T1.own }, {}, undefined, null, 'x']) {
    const before = json(w.doc())
    const out = await w.port().ownerContinued(args)
    if (typeof args?.taskId === 'string' && typeof args.sessionId === 'string') assert.deepEqual(out, { ok: true, resumed: false }, json(args))
    else assert.notEqual(out?.resumed, true, json(args))
    assert.equal(json(w.doc()), before, 'nothing changed: ' + json(args))
    await assertStopped(w, json(args) ?? 'undefined')
  }
  const later = await world(t, { doc: w.doc() })
  await assertStopped(later, 'after a restart')
  await later.ownerSays(T1.own)
  assert.notEqual(later.port().taskStanding(T1.own).stopped, true, 'the owner still can')
})

test('S6a a watching or waiting task the owner stopped: its time hook resolving neither lifts the Stop nor reaches it; the news follows once the owner goes on', async (t) => {
  const w = await on(t)
  const block = { reason: 'fbtest soon', hook: { kind: 'time', at: new Date(Date.now() + 500).toISOString() } }
  const { id } = accepted(await w.manage(P.own, TB2A.tool.add, { tasks: [work({ status: S.blocked, block })] })).created[0]
  await w.taskTurn(id, O.stopped)
  await until(() => w.task(id).block?.unlockedAt, 'the hook resolves')
  await w.settle(12)
  assert.deepEqual([w.port().taskStanding(id).stopped, waking(w, id)], [true, []])
  await w.ownerSays(id)
  await w.settle(12)
  assert.ok(wakes([...await w.taskTurn(id), ...await w.taskTurn(id)]).length >= 1, 'told afterwards')
})

const answerOwner = Object.freeze({
  'the owner\'s message in its session': { lift: (w) => w.ownerSays(T1.own) },
  'the owner sending its card answers (ownerContinued)': { lift: (w) => w.ownerSays(T1.own, { card: true }) },
  'the owner\'s answer to its escalated question': {
    arrange: async (w) => { const { id } = await w.ask(T1.own); accepted(await w.escalateToOwner(P.own, T1.own, id)) },
    lift: (w) => w.ownerAnswers(),
  },
  'a Send back': {
    arrange: async (w) => accepted(await w.manage(P.own, W1.update, { id: T1.own, status: S.awaitingReview, review: REVIEW })),
    lift: async (w) => accepted(await w.ownerPost(ROUTE.sendBack, { taskId: T1.own, reviewId: w.task(T1.own).review.id, feedback: 'fbtest once more' })),
  },
})
for (const [label, { arrange, lift }] of Object.entries(answerOwner)) {
  test('S6b ' + label + ' lifts the owner\'s Stop: what was held is delivered once and the manager\'s words are taken again', async (t) => {
    const { w, text } = await stoppedByOwner(t, arrange)
    await assertStopped(w, 'before')
    await lift(w)
    await w.settle()
    assert.notEqual(w.port().taskStanding(T1.own).stopped, true)
    const got = [...await w.taskTurn(T1.own), ...await w.taskTurn(T1.own), ...await w.taskTurn(T1.own)]
    assert.equal(withWords(got, text).length, 1)
    accepted(await w.act(P.own, A.message, { taskId: T1.own, text: next('after') }))
  })
}

test('S6b a Reopen of a stopped task that was closed lifts the Stop', async (t) => {
  const { w } = await stoppedByOwner(t)
  accepted(await w.manage(P.own, W1.update, { id: T1.own, status: S.dropped }))
  accepted(await w.ownerPost(ROUTE.reopen, { taskId: T1.own, expectedVersion: w.task(T1.own).version, instruction: 'fbtest go on' }))
  assert.notEqual(w.port().taskStanding(T1.own).stopped, true)
  accepted(await w.act(P.own, A.message, { taskId: T1.own, text: next('after the reopen') }))
})

test('S6b ownerContinued of a task nobody stopped is accepted, resumes nothing and changes nothing; it lifts a manager\'s stop too', async (t) => {
  const w = await led(t)
  const args = { taskId: T1.own, sessionId: w.sessionOf(T1.own) }
  const before = json(w.doc())
  assert.deepEqual(await w.port().ownerContinued(args), { ok: true, resumed: false })
  assert.equal(json(w.doc()), before)
  accepted(await w.act(P.own, A.stop, { taskId: T1.own }))
  assert.deepEqual(await w.port().ownerContinued(args), { ok: true, resumed: true })
  assert.notEqual(w.port().taskStanding(T1.own).stopped, true)
})

// ----------------------------------------------------------------------------------- S9: the failed first turn

/** A task whose session took its brief in or not, and whose first turn then failed. */
async function failedFirstTurn(t, manager, admitted) {
  const w = await on(t)
  if (admitted) w.planTaskEnsure(() => ({ admitted: true }))
  const { id } = accepted(await w.manage(manager, TB2A.tool.add, { tasks: [work()] })).created[0]
  assert.equal(w.doc().handoffs[0].items[0].state, admitted ? 'admitted' : 'queued', 'precondition')
  await w.taskTurn(id, O.interrupted)
  await w.settle(12)
  return { w, id }
}
/** The manager's waking notices of a failure of task id: distinct occurrences over several boots. */
const failures = (worlds, manager, id) => new Set(worlds.flatMap((w) => w.managerLane(manager, id)).filter((r) => r.wake && /fail|abnormal/i.test(r.summary)).map((r) => r.key)).size
/** The new tries the task session was given: ensures of it plus waking records on its lane. */
const tries = (w, id) => ensured(w).filter((x) => x === id).length + w.laneOf(id).filter((r) => r.wake).length
async function recoverOften(w) {
  for (let i = 0; i < 2; i += 1) { await w.leave(); await w.comeBack(); await w.setWorker('session-fbtest-other-' + i, 'running') }
  await w.settle(12)
}

for (const [who, manager] of [['its Project', P.own], ['main', P.default]]) for (const admitted of [false, true]) {
  test('S9a a task session\'s first turn that fails (brief ' + (admitted ? '' : 'not ') + 'taken in) is told to ' + who + ' once and shown as leadFailure; re-attaches, target changes, restarts and the manager\'s turns neither run nor tell it again', async (t) => {
    const { w, id } = await failedFirstTurn(t, manager, admitted)
    assert.equal(failures([w], manager, id), 1)
    assert.ok(await failureOf(w, id, manager), 'shown')
    const before = tries(w, id)
    await recoverOften(w)
    for (let i = 0; i < 3; i += 1) await w.projectTurn(manager)
    assert.equal(tries(w, id), before, 'the live board runs nothing')
    const later = await on(t, { doc: w.doc() })
    await recoverOften(later)
    for (let i = 0; i < 3; i += 1) await later.projectTurn(manager)
    assert.equal(tries(later, id), 0, 'nor a restart: ' + json([ensured(later), later.laneOf(id).map((r) => r.summary)]))
    assert.equal(failures([w, later], manager, id), 1, 'told once')
    assert.ok(await failureOf(later, id, manager), 'still shown')
  })
}

for (const admitted of [false, true]) for (const [label, retry] of [
  ['start', (w, taskId) => w.act(P.own, A.start, { taskId })], ['message', (w, taskId) => w.act(P.own, A.message, { taskId, text: 'fbtest try again' })],
]) {
  test('S9b the manager\'s ' + label + ' tries a failed first turn again (brief ' + (admitted ? '' : 'not ') + 'taken in): failing again is a new failure told once; a completed turn clears it', async (t) => {
    const { w, id } = await failedFirstTurn(t, P.own, admitted)
    for (let failed = 1; failed <= 2; failed += 1) {
      const before = tries(w, id)
      const out = accepted(await retry(w, id), label + ' ' + failed)
      if (label === 'start') assert.equal(out.session.started, true, json(out.session))
      await w.settle(12)
      assert.ok(tries(w, id) > before, 'a new try')
      if (failed === 2) break
      await w.taskTurn(id, O.interrupted)
      await w.settle(12)
      assert.equal(failures([w], P.own, id), 2, 'the new failure is told once')
      assert.ok(await failureOf(w, id))
    }
    await w.taskTurn(id)
    assert.equal(await failureOf(w, id), undefined, 'cleared')
    assert.equal(failures([w], P.own, id), 2)
  })
}

// ------------------------------------------------------------------------------- S14: a task without progress

const LIMIT = W1.stills
const wakesOf = (w, id) => w.laneOf(id).filter((r) => r.wake).length
/** The owner is asked about the task once, and it (or its step) waits for that answer. */
function ownersTurn(w, unit, label) {
  assert.deepEqual([w.questions().length, unit.status, unit.block?.hook?.kind], [1, S.blocked, 'userFeedback'], label + ': ' + json([w.questions(), unit]))
}

for (const [who, manager, id] of [['its Project', P.own, T1.own], ['main', P.default, T1.def]]) {
  test('S14a a task that stands still ' + LIMIT + ' times in a row with nothing changed: ' + who + ' alone is told each time and the task is reminded of nothing; at the next one the board blocks it on one question to the owner, and no more is asked over more turns and a restart', async (t) => {
    const w = await led(t)
    const before = wakesOf(w, id)
    assert.equal(await stillsInARow(w, manager, id, LIMIT), LIMIT, 'told each time')
    assert.deepEqual([w.task(id).status, w.task(id).block ?? null, w.questions()], [S.inProgress, null, []], 'its manager deals with it')
    assert.equal(await stillsInARow(w, manager, id), 0, 'the next one is not')
    ownersTurn(w, w.task(id), 'the owner')
    assert.equal(wakesOf(w, id) - before, LIMIT, 'the task got its manager\'s words alone')
    for (const other of [P.root, P.own, P.default, P.sib].filter((x) => x !== manager)) assert.deepEqual(w.stillsRead(await w.projectTurn(other), id), [], other)
    const later = await restarted(t, w)
    assert.equal(await stillsInARow(later, manager, id), 0, 'nor after a restart')
    ownersTurn(later, later.task(id), 'after a restart')
    assert.equal(wakesOf(later, id), 0)
  })
}

test('S14b two stillnesses and then progress never ask the owner: the count starts at 0 again', async (t) => {
  const w = await led(t)
  for (let i = 0; i < 3; i += 1) {
    assert.equal(await stillsInARow(w, P.own, T1.own, LIMIT - 1), LIMIT - 1)
    accepted(await w.manage(P.own, W1.update, { id: T1.own, note: 'fbtest progress ' + i }))
  }
  assert.deepEqual([w.questions(), w.task(T1.own).status], [[], S.inProgress])
})

/** What changes the task, so that the count starts again, and what leaves it as it was: words of its manager, like a refused pause. */
const PROGRESS = Object.freeze({
  'a change of the task': (w) => w.manage(P.own, W1.update, { id: T1.own, note: next('note') }),
  'a new worker': async (w) => { await w.worker(T1.own, WORKER) ; return { ok: true } },
  'the task\'s own report': (w) => w.own(T1.own, 'taskboard_report_own', { taskId: T1.own, text: next('report') }),
  'the owner\'s message in its session': async (w) => { await w.ownerSays(T1.own); return { ok: true } },
})
const WORDS = Object.freeze({
  'the manager\'s message': (w) => w.act(P.own, A.message, { taskId: T1.own, text: next('message') }),
  'the task\'s request, answered by its manager': async (w) => { const { id } = await w.ask(T1.own); return w.act(P.own, A.answer, { taskId: T1.own, requestId: id, text: next('answer') }) },
})
for (const [label, act, left] of [...Object.entries(PROGRESS).map((x) => [...x, LIMIT]), ...Object.entries(WORDS).map((x) => [...x, 0])]) {
  test('S14c after ' + LIMIT + ' stillnesses ' + label + (left ? ' starts the count at 0: ' + left + ' more are told, then the owner is asked' : ' is no progress: the next one is the owner\'s'), async (t) => {
    const w = await led(t)
    assert.equal(await stillsInARow(w, P.own, T1.own, LIMIT), LIMIT, 'precondition: at the limit')
    accepted(await act(w))
    await w.settle()
    assert.equal(await stillsInARow(w, P.own, T1.own), left)
    ownersTurn(w, w.task(T1.own), 'then')
  })
}

test('S14d turns that do not complete are not counted: one that is interrupted, or cut by a restart, after it read its manager\'s words is no stillness', async (t) => {
  let w = await led(t)
  assert.equal(await stillsInARow(w, P.own, T1.own, LIMIT - 1), LIMIT - 1)
  const known = w.stills(T1.own).length
  /** Takes the waiting words into a turn that ends with outcome. */
  const cut = async (world, end) => {
    const taken = waking(world, T1.own)
    assert.equal(taken.length, 1, 'precondition: its manager\'s words wait')
    for (const r of taken) { r.handed = 'admitted'; await world.io.view().settle(r, 'admitted') }
    await end()
  }
  await cut(w, () => w.taskTurn(T1.own, O.interrupted))
  await w.settle(12)
  assert.equal(w.stills(T1.own).length, known, 'interrupted')
  accepted(await w.act(P.own, A.message, { taskId: T1.own, text: next('again') }))
  await cut(w, async () => { w = await restarted(t, w) })
  await w.settle(12)
  assert.equal(w.stills(T1.own).length, known, 'restarted')
  assert.equal(await stillsInARow(w, P.own, T1.own), 1, 'the third that counts')
  ownersTurn(w, w.task(T1.own), 'then')
})

test('S14e the steps of a task stand still as one: the one that waits is left alone, the one with work due is what the owner is asked about after ' + LIMIT + ' stillnesses of the task', async (t) => {
  const w = await led(t)
  const { id, left, right } = await procedureTask(w)
  const stepOf = (stepId) => w.task(id).procedure.stages[0].steps.find((step) => step.id === stepId)
  accepted(await w.manage(P.own, W1.step, { taskId: id, stepId: right, action: 'block', block: { reason: 'fbtest waits', hook: { kind: 'time', at: '2099-01-01T00:00:00Z' } } }))
  await w.settle()
  const { block } = stepOf(right)
  assert.equal(await stillsInARow(w, P.own, id), LIMIT)
  ownersTurn(w, stepOf(left), 'the step with work due')
  assert.deepEqual([stepOf(right).block, w.task(id).block ?? null], [block, null])
})

test('S14f waiting is no stillness: a running worker and an open request bring no reminder and no request to the manager over many turns', async (t) => {
  const w = await led(t)
  await w.worker(T1.own, WORKER, 'running')
  await w.taskTurn(T1.own)
  const quiet = async (label) => {
    const before = wakesOf(w, T1.own)
    for (let i = 0; i < LIMIT + 3; i += 1) await w.taskTurn(T1.own)
    assert.deepEqual([wakesOf(w, T1.own) - before, w.stills(T1.own)], [0, []], label)
  }
  await quiet('a running worker')
  await w.taskTurn(T1.own, O.completed, async () => { await w.setWorker(WORKER, 'idle'); await w.ask(T1.own) })
  await quiet('an open request')
})
