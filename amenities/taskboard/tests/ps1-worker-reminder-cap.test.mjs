// The cap on a task that makes no progress (owner, 2026-12-22 and 2026-12-24; updated, DESIGN §46.3), written from the rule alone:
// with no change of the task, its manager is told of three stillnesses in a row, each of a turn that ended normally, whatever those
// turns say or read; at the next one the board asks the owner instead. The task itself is reminded of nothing. A turn that ended in an
// error, was cut or was stopped is no stillness. A worker's report is a change, its manager's words alone are none.
// World: ./ps1-worker/world.mjs, whose "turns" take what waits on the lane as core's do; `stillsInARow`: its manager settles every
// stillness with a message.
// Techniques: EP (what the turns do, what the task is), BVA (restart after 1, 2, 3 stillnesses), state transition (cut turns).
import assert from 'node:assert/strict'
import test from 'node:test'
import { TB2A } from './tb2a/world.mjs'
import { armed, base, fires } from './ps1-worker/unstarted.mjs'
import { P, T1, W1, accepted, clone, fixture, json, next, procedureTask, restarted, stillsInARow, until, workerReturns, world } from './ps1-worker/world.mjs'

const MOST = W1.stills
const TURNS = 12
const O = W1.outcome
const S = TB2A.status
const WORKER = 'session-fbtest-reminder-worker'
const ERROR = Object.freeze({ errorCode: 'QUOTA' })
const led = (t, options = {}) => world(t, { doc: fixture({ led: [T1.own] }), ...options })
const recovering = (core) => ({ ...core, boardQueue: { ...core.boardQueue, open: async () => ({ ...await core.boardQueue.open(), taskRecoverable: () => true }) } })
/** The waking records that wait for the task's session. */
const live = (w, id) => w.deliverable(w.io.task, (r) => r.delivery.taskId === id && r.wake)
/** What waits on the task's lane enters a turn that has not ended yet. */
async function takes(w, id) {
  const got = live(w, id)
  for (const record of got) { record.handed = 'admitted'; await w.io.view().settle(record, 'admitted') }
  return got
}
const says = async (w, id = T1.own) => accepted(await w.act(P.own, W1.action.message, { taskId: id, text: next('what holds it up') }), 'precondition: the message')
/** The owner is asked once about the task, whose due unit waits for the answer. */
function ownerAsked(w, id = T1.own) {
  const task = w.task(id)
  const units = [task, ...(task.procedure?.stages[task.procedure.stage - 1]?.steps ?? task.procedure?.stages[0].steps ?? [])]
  assert.deepEqual([w.questions().length, units.filter((unit) => unit.status === S.blocked && unit.block?.hook?.kind === 'userFeedback').length], [1, 1], json([w.questions(), task]))
}
/** Every waking record the task's lane ever got that is neither its manager's words nor among known. */
const reminders = (w, id, known = []) => w.laneOf(id).filter((r) => r.wake && !known.includes(r) && !w.exchanges(id).some((x) => x.text !== undefined && json([r.summary, r.text]).includes(x.text)))

for (const [label, prepare, during, more] of [
  ['say nothing', async () => {}],
  ['end with different words each', async () => {}, undefined, (i) => ({ finalMessage: { text: 'fbtest words ' + i, truncated: false } })],
  ['only read the task', async () => {}, (w) => w.own(T1.own, 'taskboard_read_own', { taskId: T1.own })],
  ['leave an idle worker attached', (w) => w.worker(T1.own, WORKER, 'idle')],
  ['leave a worker attached whose DSH goes away and comes back', (w) => w.worker(T1.own, WORKER, 'idle'), async (w) => { await w.connect(false); await w.connect(true) }],
]) {
  test('LOOP-1 completed turns that ' + label + ': the manager is told of ' + MOST + ' stillnesses, then the owner is asked once; the task is reminded of nothing and nothing waits', async (t) => {
    const w = await led(t)
    await prepare(w)
    const known = w.laneOf(T1.own)
    assert.equal(await stillsInARow(w, P.own, T1.own, TURNS, { during: during && (() => during(w)), more }), MOST)
    for (let i = 0; i < MOST; i += 1) await w.taskTurn(T1.own)
    ownerAsked(w)
    assert.deepEqual([reminders(w, T1.own, known).map((r) => r.key), live(w, T1.own), w.stills(T1.own).length], [[], [], MOST])
  })
}

test('LOOP-2 two open steps: they stand still as one task, ' + MOST + ' times at most; then the owner is asked about one of them, once', async (t) => {
  const w = await led(t)
  const { id } = await procedureTask(w)
  await says(w, id)
  accepted(await w.manage(P.own, W1.update, { id, note: 'fbtest from here on' }), 'precondition: the count starts')
  const known = w.laneOf(id)
  assert.equal(await stillsInARow(w, P.own, id, TURNS), MOST)
  ownerAsked(w, id)
  assert.deepEqual(reminders(w, id, known).map((r) => r.key), [])
})

test('LOOP-3 a blocked task whose hook resolved reads that once; left blocked, it stands still ' + MOST + ' times, then the owner is asked', async (t) => {
  const w = await led(t)
  await w.taskTurn(T1.own)
  accepted(await w.manage(P.own, W1.update, { id: T1.own, status: S.blocked, block: { reason: 'fbtest wait', hook: { kind: 'time', at: new Date(Date.now() + 400).toISOString() } } }))
  const known = w.laneOf(T1.own)
  await until(() => w.task(T1.own).block?.unlockedAt, 'the hook resolves')
  await w.settle(12)
  assert.equal(await stillsInARow(w, P.own, T1.own, TURNS), MOST)
  ownerAsked(w)
  assert.equal(reminders(w, T1.own, known).length, 1, 'the resolved hook itself')
})

test('LOOP-4 a watching task that fired reads the fire once and is reminded of nothing; its manager is told that it left it unhandled', async (t) => {
  const { doc, id, armId } = armed(base(), P.own, { ledBy: 'session-fishball-task-fbtest-old' })
  const w = await world(t, { doc })
  const known = w.laneOf(id)
  await fires(w, id)
  await w.settle(12)
  assert.equal(await stillsInARow(w, P.own, id, MOST), MOST)
  assert.deepEqual(reminders(w, id, known).map((r) => r.key.endsWith(armId)), [true])
})

for (const recover of [false, true]) for (const before of [1, 2, 3, 'asked']) {
  test('LOOP-5 a restart (core ' + (recover ? 'recovers' : 'does not recover') + ' the session) after ' + (before === 'asked' ? 'the owner was asked' : before + ' stillness(es)') + ', and three more restarts: ' + MOST + ' stillnesses and one question in all', async (t) => {
    let w = await led(t)
    let count = await stillsInARow(w, P.own, T1.own, before === 'asked' ? TURNS : before)
    assert.equal(count, before === 'asked' ? MOST : before, 'precondition')
    for (let i = 0; i < 4; i += 1) {
      w = await restarted(t, w, recover ? { member: recovering } : {})
      await w.settle(20)
      count += await stillsInARow(w, P.own, T1.own, MOST + 2)
    }
    assert.equal(count, MOST)
    ownerAsked(w)
  })
}

for (const [label, outcome, more] of [['is cut', O.interrupted, {}], ['fails', O.interrupted, ERROR], ['ends with its host', O.teardown, {}]]) {
  test('LOOP-6 a turn that ' + label + ' after it read its manager\'s words is no stillness, however many; ' + (MOST - 1) + ' more completed ones end it, and the owner is asked once', async (t) => {
    const w = await led(t)
    assert.equal(await stillsInARow(w, P.own, T1.own, 1), 1, 'the first counts')
    for (let i = 0; i < TURNS / 2; i += 1) {
      assert.equal((await takes(w, T1.own)).length, 1, 'precondition: its manager\'s words are read')
      await w.taskTurn(T1.own, outcome, undefined, more)
      await w.settle(12)
      assert.equal(w.stills(T1.own).length, 1, 'one counts so far')
      await says(w)
    }
    assert.equal(await stillsInARow(w, P.own, T1.own), MOST - 1)
    ownerAsked(w)
    assert.equal(await stillsInARow(w, P.own, T1.own), 0, 'not again')
    ownerAsked(w)
  })
}

for (const recover of [false, true]) for (const reported of [false, true]) {
  test('LOOP-7 every restart (core ' + (recover ? 'recovers' : 'does not recover') + ' the session; the board ' + (reported ? 'heard' : 'did not hear') + ' the turn end with its host first) cuts the turn that had just read its manager\'s words: those are no stillnesses; ' + (MOST - 1) + ' more end it, and the owner is asked once', async (t) => {
    let w = await led(t)
    assert.equal(await stillsInARow(w, P.own, T1.own, 1), 1, 'the first counts')
    for (let i = 0; i < 4; i += 1) {
      assert.ok((await takes(w, T1.own)).length > 0, 'precondition: its manager\'s words are read')
      if (reported) await w.taskTurn(T1.own, O.teardown)
      w = await restarted(t, w, recover ? { member: recovering } : {})
      await w.settle(20)
      assert.equal(w.stills(T1.own).length, 1, 'one counts so far')
      await says(w)
    }
    assert.equal(await stillsInARow(w, P.own, T1.own), MOST - 1)
    ownerAsked(w)
  })
}

test('LOOP-8 a worker that ran again and reported is a change, whatever it says: ' + MOST + ' more stillnesses before the owner is asked', async (t) => {
  const w = await led(t)
  await w.worker(T1.own, WORKER, 'idle')
  for (let i = 0; i < 2; i += 1) {
    assert.equal(await stillsInARow(w, P.own, T1.own, MOST), MOST, 'round ' + i)
    assert.deepEqual(w.questions(), [], 'round ' + i)
    await w.setWorker(WORKER, 'running')
    await workerReturns(w, WORKER, { outcome: 'completed', finalMessage: { text: 'fbtest the same words', truncated: false } })
    await w.setWorker(WORKER, 'idle')
  }
  assert.equal(await stillsInARow(w, P.own, T1.own), MOST)
  ownerAsked(w)
})

for (const [who, stops, lifts, counts] of [
  // A turn its manager stopped is reported by core as an interrupted one of a task whose stop the board knows. Its stop and resume
  // change nothing about the task; the owner's words are new input.
  ['its manager', async (w) => { accepted(await w.act(P.own, W1.action.stop, { taskId: T1.own })); await w.taskTurn(T1.own, O.interrupted) }, async (w) => accepted(await w.act(P.own, W1.action.resume, { taskId: T1.own }), 'resume'), true],
  ['the owner', (w) => w.taskTurn(T1.own, O.stopped), (w) => w.ownerSays(T1.own), false],
]) for (const before of [0, 1, 2]) {
  test('LOOP-9 a turn that ' + who + ' stopped after ' + before + ' stillness(es) is none and nobody is told; after the stop is lifted ' + (counts ? MOST - before : MOST) + ' more are told before the owner is asked', async (t) => {
    const w = await led(t)
    assert.equal(await stillsInARow(w, P.own, T1.own, before), before, 'precondition')
    assert.equal((await takes(w, T1.own)).length, 1, 'precondition: what waits is read')
    await stops(w)
    await w.settle(12)
    assert.equal(w.stills(T1.own).length, before, 'not counted')
    assert.deepEqual(w.stillsRead(await w.projectTurn(P.own), T1.own), [])
    await lifts(w)
    assert.equal(await stillsInARow(w, P.own, T1.own), counts ? MOST - before : MOST)
    ownerAsked(w)
  })
}

// ------------------------------------------------- where a turn goes on, or makes progress (final review, round 3)

test('CAP-P1 a restart cuts the turn that read its manager\'s words after the second stillness and core runs that turn on: completed, it is the third, and the next one the owner\'s', async (t) => {
  let w = await led(t)
  assert.equal(await stillsInARow(w, P.own, T1.own, MOST - 1), MOST - 1, 'precondition')
  assert.equal((await takes(w, T1.own)).length, 1, 'precondition: its manager\'s words are read')
  w = await restarted(t, w)
  await w.settle(20)
  assert.equal(w.stills(T1.own).length, MOST - 1, 'the cut turn is none')
  assert.equal(await stillsInARow(w, P.own, T1.own, 1), 1, 'the turn that went on is')
  assert.equal(await stillsInARow(w, P.own, T1.own), 0)
  ownerAsked(w)
})

test('CAP-P2 the session makes progress (its own report) in the very turn that read its manager\'s words: the count starts again with that turn\'s stillness', async (t) => {
  const w = await led(t)
  assert.equal(await stillsInARow(w, P.own, T1.own, MOST), MOST, 'precondition: at the limit')
  assert.equal(await stillsInARow(w, P.own, T1.own, 1, { during: () => w.own(T1.own, 'taskboard_report_own', { taskId: T1.own, text: 'fbtest progress' }) }), 1, 'the turn that reports')
  assert.equal(await stillsInARow(w, P.own, T1.own), MOST - 1)
  ownerAsked(w)
})

// ------------------------------------------------- turns longer than the queue's quiet window (measured, 2026-12-24)

/**
 * One turn that outlasts the quiet window: what waits was handed over while it ran, so the board hears of the turn's end first and of
 * the reading only then; the next turn, which reads it, is already running. Answers how many were handed over.
 */
async function longTurn(w, id, outcome = O.completed, more = {}) {
  const taken = live(w, id)
  const at = Date.now()
  w.longTurns = (w.longTurns ?? 0) + 1
  w.io.inTurn.delete(id)
  const fact = { taskId: id, sessionId: w.sessionOf(id), turn: w.longTurns, seq: ++w.io.seq, startedAtMs: at, endedAtMs: at, outcome, admitted: [], ...more }
  for (const fn of [...w.io.taskEnds]) fn(clone(fact))
  await w.settle(8)
  if (taken.length > 0) w.io.inTurn.add(id)
  for (const record of taken) { record.handed = 'admitted'; await w.io.view().settle(record, 'admitted') }
  await w.settle(8)
  return taken.length
}
/** Long turns of the task until the owner is asked, its manager answering each stillness it reads; answers how many it read. */
async function longTurns(w, id, count) {
  let told = 0
  for (let i = 0; i < count && w.questions().length === 0; i += 1) {
    await longTurn(w, id)
    assert.ok(w.stills(id).filter((x) => x.state === W1.state.open).length <= 1, 'one is open at most, after turn ' + (i + 1))
    const got = w.stillsRead(await w.projectTurn(P.own), id).length
    if (got > 0) await says(w, id)
    told += got
  }
  return told
}

for (const [label, make] of [['a task', async () => T1.own], ['a task with two open steps', async (w) => (await procedureTask(w)).id]]) {
  test('LOOP-10 every turn of ' + label + ' ends before the board hears that the waiting words were read: it is no stillness while they are on their way, ' + MOST + ' are told, never two at once, then the owner is asked once', async (t) => {
    const w = await led(t)
    const id = await make(w)
    accepted(await w.manage(P.own, W1.update, { id, note: 'fbtest from here on' }), 'precondition: the count starts')
    assert.equal(await longTurns(w, id, TURNS), MOST)
    assert.deepEqual(live(w, id), [])
    ownerAsked(w, id)
  })
}

for (const [label, outcome, more] of [['are cut', O.interrupted, {}], ['fail', O.interrupted, ERROR], ['end with their host', O.teardown, {}]]) {
  test('LOOP-12 long turns of which every second ' + label + ': only those that ended normally are stillnesses; after ' + MOST + ' of them the owner is asked once', async (t) => {
    const w = await led(t)
    let [told, others] = [0, 0]
    for (let i = 0; i < TURNS && w.questions().length === 0; i += 1) {
      // The words that wait are handed over; the turn that reads them then ends.
      const wrong = i % 2 === 1
      const known = w.stills(T1.own).length
      await longTurn(w, T1.own)
      await longTurn(w, T1.own, wrong ? outcome : O.completed, wrong ? more : {})
      if (wrong) { others += 1; assert.equal(w.stills(T1.own).length, known, 'a turn that went wrong is none') }
      const got = w.stillsRead(await w.projectTurn(P.own), T1.own).length
      if (wrong || got > 0) await says(w)
      told += got
    }
    assert.equal(told, MOST)
    assert.ok(others > 1, 'precondition: some went wrong')
    ownerAsked(w)
  })
}

for (const [label, change] of Object.entries({
  'the task\'s own report': (w) => w.own(T1.own, 'taskboard_report_own', { taskId: T1.own, text: 'fbtest report' }),
  'the owner\'s words': (w) => w.ownerSays(T1.own),
})) {
  test('LOOP-13 long turns: ' + label + ' after two stillnesses start the count again', async (t) => {
    const w = await led(t)
    let told = 0
    while (told < MOST - 1) told += await longTurns(w, T1.own, 1)
    await change(w)
    assert.equal(await longTurns(w, T1.own, TURNS), MOST, 'told after it')
    ownerAsked(w)
  })
}
