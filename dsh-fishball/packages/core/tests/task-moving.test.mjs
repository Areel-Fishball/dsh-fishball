/**
 * TASK-MOVING: core's half of complete stillness (DESIGN §46.3). The board's queue capability answers `taskMoving(taskId)`: whether that
 * task's own Session runs a turn, or something that will wake it is on its way. Written from §46.3 alone:
 * - "nothing that will wake it is on its way": a wake that waits for its window, one that is being handed over, one handed over and not
 *   read yet, one whose start failed and is tried again, and an interrupted request that is taken up again all count as on their way;
 * - a record that wakes nobody (context, `wake: false`) is not one of them, and neither is anything of another Session;
 * - "while something is unknown ... the judgement waits": a state that cannot be read is never answered as standing still.
 *
 * Three levels, each with what only it can show:
 * - the lane, in process: core's real storage, queue, driver and recipients over ./project/p2-wake-world.mjs (a fake clock, stand-in
 *   Agents), for the states that pass in an instant on a real DSH;
 * - the capability, in process (createBoardQueue over ./manager/traced-receiver.mjs): who may ask, and a port that cannot be read;
 * - a booted core with the board's port stood in (./s05/world.mjs): the task's id is taken to its own Session.
 *
 * Techniques: ST (a wake's way: queued, being delivered, handed over, in a turn, done; a failed start, a restart), EP (nothing, context
 * only, unknown task, unknown state), DT (task x whose turn or wake it is).
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import { test } from 'node:test'
import { WAKE_ORIGIN } from 'fishball-shared/wake-source'
import { coreModule } from './manager/inproc.mjs'
import { callerHost } from './manager/traced-receiver.mjs'
import { CLOCK, DSH, SESSION, WAKE_DRIVER, boardPort, createWakeDriver, openWorld, taskTarget } from './project/p2-wake-world.mjs'
import { durableQueue } from './recon-queue.mjs'
import { S, TEST_OPTIONS, boardEvent, createTask, ensureMain, json, liveSessions, marker, setup, waitFor } from './s05/fixture.mjs'

const { createBoardQueue } = await coreModule(path.resolve(import.meta.dirname, '../src/wake-queue/board.js'))

const BOARD = 'fishball-taskboard'
const INVALID = 'wake-invalid'
const TASK = Object.freeze({ a: 't_moving_a', b: 't_moving_b' })
const B_SESSION = 'session-fishball-task-B'
const A = taskTarget(SESSION.taskA)
const B = taskTarget(B_SESSION)

/** One wake for task A, recorded as the board's are: for the task, on the Session it is bound to. */
const wakeA = (w, key, extra = {}) => w.recipients.enqueueForTask(TASK.a, { origin: WAKE_ORIGIN.plugin, source: 'fbtest-moving', key, wake: true, summary: 'fbtest-moving ' + key, payloadRef: { key }, ...extra })
/** What the lanes of A and B answer now: [A moves, B moves]. */
const moving = (w) => [w.driver.laneMoving(A), w.driver.laneMoving(B)]
/** One world whose board binds tasks A and B to their Sessions. */
const lanes = (t, options = {}) => openWorld(t, {
  port: boardPort({ tasks: { [TASK.a]: { taskSessionId: SESSION.taskA }, [TASK.b]: { taskSessionId: B_SESSION } } }), ...options,
})
const START_FAILED = 'fbtest: this Session could not be opened'

// ------------------------------------------------------------------ the lane
test('TASK-MOVING-EP-01 nothing runs and nothing is on its way: neither a bound idle Session nor one that is not open moves', async (t) => {
  const w = await lanes(t)
  assert.deepEqual(moving(w), [false, false], 'no Session is open')
  w.task(SESSION.taskA)
  await w.clock.flush()
  assert.deepEqual(moving(w), [false, false], 'A is open and idle')
})

test('TASK-MOVING-ST-01 a turn of the task\'s own Session: it moves from the turn\'s start to its end, whoever started it, and whoever is told of that end finds it at rest; the other task does not', async (t) => {
  const w = await lanes(t)
  const { live } = w.task(SESSION.taskA)
  await w.clock.flush()
  const told = []
  w.driver.onTurnEnd(() => told.push(w.driver.laneMoving(A)), A)
  await live.claim([{ id: 'owner-1', role: 'user', content: [{ type: 'text', text: 'the owner writes' }], source: DSH.ownerSource }])
  assert.deepEqual(moving(w), [true, false], 'the turn runs')
  await live.endTurn()
  await w.clock.flush()
  assert.deepEqual(told, [false], 'asked as the end is told')
  assert.deepEqual(moving(w), [false, false], 'the turn is over')
})

test('TASK-MOVING-ST-02 a wake on its way: it moves while the wake waits for its window, once it is handed over and not read, in the turn that reads it, and no longer after that turn', async (t) => {
  const w = await lanes(t)
  const { live } = w.task(SESSION.taskA)
  await w.clock.flush()
  await wakeA(w, 'news')
  await w.clock.flush()
  assert.equal(live.followups.length, 0, 'harness: not handed over yet')
  assert.deepEqual(moving(w), [true, false], 'the wake waits for its window')
  await w.clock.advance(CLOCK.windowMs)
  assert.equal(live.followups.length, 1, 'harness: handed over')
  assert.equal(w.queue.forTarget(A).pending().length, 0, 'harness: nothing waits in the queue any more')
  assert.deepEqual(moving(w), [true, false], 'handed over, no turn of it has started')
  const decision = await live.claim([live.followups[0]])
  await live.admit(decision)
  assert.deepEqual(moving(w), [true, false], 'the turn that reads it')
  await live.endTurn()
  await w.clock.flush()
  assert.deepEqual(moving(w), [false, false], 'read and done')
})

test('TASK-MOVING-ST-03 a wake that came while a turn ran: the end of that turn leaves it moving, for the wake is still to come', async (t) => {
  const w = await lanes(t)
  const { live } = w.task(SESSION.taskA)
  await w.clock.flush()
  await live.claim([{ id: 'owner-2', role: 'user', content: [{ type: 'text', text: 'the owner writes' }], source: DSH.ownerSource }])
  await wakeA(w, 'during-the-turn')
  await live.endTurn()
  await w.clock.flush()
  assert.deepEqual(moving(w), [true, false])
})

test('TASK-MOVING-ST-04 a Session that is being opened for a wake moves', async (t) => {
  let opened
  const opening = new Promise((resolve) => { opened = resolve })
  const w = await lanes(t, { activate: (target, world) => opening.then(() => { world.task(target.sessionId); return world }) })
  await wakeA(w, 'opens-it')
  await w.clock.advance(CLOCK.windowMs)
  assert.deepEqual(w.activations.map(({ sessionId }) => sessionId), [SESSION.taskA], 'harness: its opening is under way')
  assert.deepEqual(moving(w), [true, false])
  opened()
  await w.clock.flush()
  assert.deepEqual(moving(w), [true, false], 'opened, and the wake is handed to it')
})

test('TASK-MOVING-ST-05 a start that failed is tried again: it moves until that wake is read, also between two tries', async (t) => {
  const w = await lanes(t, { activate: async () => { throw new Error(START_FAILED) } })
  await wakeA(w, 'tried-again')
  await w.clock.advance(CLOCK.windowMs)
  assert.equal(w.activations.length, 1, 'harness: the first try failed')
  assert.deepEqual(moving(w), [true, false], 'between the first try and the next')
  await w.clock.advance(WAKE_DRIVER.retryMs)
  assert.equal(w.activations.length, 2, 'harness: tried again')
  assert.deepEqual(moving(w), [true, false], 'after the second try')
})

test('TASK-MOVING-ST-06 a request cut off by a crash is taken up again after the restart: it moves until then, also while its Session cannot be opened', async (t) => {
  let fails = false
  const w = await lanes(t, { activate: async (target, world) => { if (fails) throw new Error(START_FAILED); return world.recipients.activate(target) } })
  const { live } = w.task(SESSION.taskA)
  await w.clock.flush()
  await wakeA(w, 'cut-off')
  await w.clock.advance(CLOCK.windowMs)
  await live.crashAfterAdmission([live.followups[0]])
  fails = true
  await w.restart()
  assert.notEqual(w.queue.forTarget(A).awaitingRequest(), undefined, 'harness: the request waits to be taken up')
  assert.equal(w.queue.forTarget(A).pending().length, 0, 'harness: nothing else waits')
  assert.equal(w.activations.length, 1, 'harness: its Session could not be opened')
  const between = moving(w)
  await w.clock.advance(WAKE_DRIVER.retryMs)
  assert.equal(w.activations.length, 2, 'harness: nothing else came, and it is opened again for that request')
  assert.deepEqual(between, [true, false], 'what will wake it is on its way')
})

test('TASK-MOVING-EP-02 a record that wakes nobody is nothing on its way; one that wakes, beside it, is', async (t) => {
  const w = await lanes(t)
  w.task(SESSION.taskA)
  await wakeA(w, 'context-only', { wake: false })
  await w.clock.advance(CLOCK.windowMs)
  assert.equal(w.queue.forTarget(A).pending().length, 1, 'harness: it waits for a turn that something else starts')
  assert.deepEqual(moving(w), [false, false])
  await wakeA(w, 'wakes')
  assert.deepEqual(moving(w), [true, false])
})

test('TASK-MOVING-EP-03 a lane that cannot be read, and a closed driver, never answer that the Session stands still', async (t) => {
  const { queue, now } = durableQueue()
  const broken = { ...queue, forTarget: (target) => ({ ...queue.forTarget(target), dueAt() { throw new Error('fbtest: the queue cannot be read') } }) }
  for (const [what, source, close] of [['the queue cannot be read', broken, false], ['the driver is closed', queue, true]]) {
    const driver = createWakeDriver({ queue: source, now, isDirectInput: () => false })
    t.after(driver.close)
    if (close) driver.close()
    assert.equal(driver.laneMoving(A), true, what)
  }
})

// ------------------------------------------------------------------ the capability
/** The board's queue capability with `taskMoving` as its port; answers what the board opened and its row. */
async function capability(t, taskMoving) {
  const host = await callerHost(t)
  const queue = { pending: () => [], unapplied: () => [], replayOutcomes: async () => {} }
  const driver = { registerSource: () => {}, recheck: () => {} }
  host.publish({ boardQueue: createBoardQueue({ ctx: host.ctx, driver, queue, migration: {}, imported: Promise.resolve(), journal: () => false, warn: () => {}, taskMoving }) })
  const row = await host.load(BOARD)
  return { row, ports: await row.instance.boardQueue.open() }
}

test('TASK-MOVING-DT-01 the capability asks about exactly the task named and answers a boolean', async (t) => {
  const asked = []
  const { ports } = await capability(t, (taskId) => { asked.push(taskId); return taskId === TASK.a })
  assert.deepEqual([ports.taskMoving(TASK.a), ports.taskMoving(TASK.b)], [true, false])
  assert.deepEqual(asked, [TASK.a, TASK.b])
})
test('TASK-MOVING-DT-02 a board that was unloaded may not ask any more', async (t) => {
  const { row, ports } = await capability(t, () => true)
  await row.unload()
  assert.throws(() => ports.taskMoving(TASK.a), { code: INVALID })
})
// §46.3: "While something is unknown or on its way the judgement waits." An error says nothing about the Session, so it is no "stands still".
test('TASK-MOVING-EP-04 a state that cannot be read is not answered as standing still', async (t) => {
  const { ports } = await capability(t, () => { throw new Error('fbtest: the state cannot be read') })
  assert.notEqual(ports.taskMoving(TASK.a), false)
})

// ------------------------------------------------------------------ a booted core
const movingOf = async (w, taskId) => {
  const out = await w.call('s05TaskMoving', { taskId })
  assert.equal(out?.ok, true, 'harness: boardQueue.open().taskMoving answered: ' + json(out))
  return out.value
}

test('TASK-MOVING-SYS-01 on a booted core: a task moves with its own Session alone, for its turn and for a wake on its way, not for main\'s or another task\'s; one the board does not know moves not', TEST_OPTIONS, async (t) => {
  const w = await setup(t, { quietWindowSeconds: 3 })
  const mainId = await ensureMain(w)
  assert.deepEqual(await w.call('s05BoardReady'), { ok: true })
  const a = await createTask(w, 'moving-a')
  const b = await createTask(w, 'moving-b')
  const both = async () => [await movingOf(w, a.taskId), await movingOf(w, b.taskId)]
  await waitFor(async () => (await both()).every((value) => value === false), 'both tasks came to rest after their briefs')

  await w.call('startTurn', { sessionId: mainId, holdAt: 1, text: marker('main-turn') })
  await waitFor(async () => (await w.call('held', { sessionId: mainId })) === true, 'main\'s turn is held at the model')
  assert.deepEqual(await both(), [false, false], 'main\'s turn moves no task')
  await w.call('s05ReleaseRequest', { sessionId: mainId })

  await w.call('startTurn', { sessionId: a.sessionId, holdAt: 1, text: marker('a-turn') })
  await waitFor(async () => (await w.call('held', { sessionId: a.sessionId })) === true, 'A\'s turn is held at the model')
  assert.deepEqual(await both(), [true, false], 'A\'s own Session runs')
  await w.call('s05ReleaseRequest', { sessionId: a.sessionId })
  await waitFor(async () => (await movingOf(w, a.taskId)) === false, 'A came to rest after its turn')

  assert.deepEqual(await w.call('s05EnqueueForTask', { taskId: b.taskId, events: boardEvent(marker('b-news')) }), { ok: true })
  assert.deepEqual(await both(), [false, true], 'a wake for B is on its way')
  await waitFor(async () => (await movingOf(w, b.taskId)) === false, 'B read it and came to rest')

  for (const taskId of ['t_s05_unknown_' + Date.now(), '', null]) assert.equal(await movingOf(w, taskId), false, 'nothing runs for or wakes ' + json(taskId))
})

test('TASK-MOVING-SYS-02 on a restarted core: a wake left for a Session that is not open moves its task, and only its', TEST_OPTIONS, async (t) => {
  const w = await setup(t, { quietWindowSeconds: 60 })
  assert.deepEqual(await w.call('s05BoardReady'), { ok: true })
  const a = await createTask(w, 'moving-cold')
  const b = await createTask(w, 'moving-quiet')
  const key = marker('left-over')
  assert.deepEqual(await w.call('s05EnqueueForTask', { taskId: a.taskId, events: boardEvent(key) }), { ok: true })
  await waitFor(async () => (await w.call('s05QueueState'))?.pending?.some((record) => record.key === key), 'the wake is stored')
  await w.hardRestart()
  assert.deepEqual(await w.call('s05BoardReady'), { ok: true })
  assert.deepEqual(await w.call('s05RestorePort', {
    sessions: { [a.taskId]: a.sessionId, [b.taskId]: b.sessionId }, open: { [a.taskId]: true, [b.taskId]: true }, generation: { [a.taskId]: 1, [b.taskId]: 1 },
  }), { ok: true })
  assert.ok(!(await liveSessions(w)).includes(a.sessionId), 'harness: A is not open')
  assert.deepEqual([await movingOf(w, a.taskId), await movingOf(w, b.taskId)], [true, false])
})
