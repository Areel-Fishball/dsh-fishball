// Regressions of the independent PS1-WORKER audit of eea5733e6 (2026-12-22), named after its findings: the board's half.
// Each row states the required behaviour; world: ./ps1-worker/world.mjs (the real row over a fake core).
// Updated, DESIGN §46: main alone asks the owner (the Project sessions hand a request up to it), a task's own session is reminded of
// nothing, and a manager's done needs the owner's setting. DESIGN §53: the board runs a procedure's steps (./steps/world.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import { TB2A } from './tb2a/world.mjs'
import { P, QUESTION, T1, TARGET, W1, accepted, fixture, json, next, procedureTask, refused, seedSession, withWords, world } from './ps1-worker/world.mjs'
import { A as STEP, S, flow, stepWorld } from './steps/world.mjs'

const A = W1.action
const O = W1.outcome
const WORKER = 'session-fbtest-audit-worker'
const led = (t, options = {}) => world(t, { doc: fixture({ led: [T1.own, T1.own2, T1.sib, T1.def] }), ...options })
const stops = (w) => w.bridgeCalls.filter((c) => c.method === 'session_stop')
const ownerOf = (w) => w.port().workOwner({ targetId: TARGET.targetId, endpointEpoch: TARGET.endpointEpoch, sessionId: WORKER })
/** Whether a promise has settled by now. */
function watched(promise) {
  const state = { settled: false, promise }
  const done = () => { state.settled = true }
  promise.then(done, done)
  return state
}

// ----------------------------------------------------------------------------- P1-01: a stop in progress

/** Own's stop of T1.own in progress: latched, its worker running, core's stopActivity held until release. */
async function heldStop(t) {
  const entered = Promise.withResolvers()
  const gate = Promise.withResolvers()
  const w = await led(t, {
    member: (core) => ({ ...core, taskSessions: { ...core.taskSessions, async stopActivity(id) { const out = await core.taskSessions.stopActivity(id); entered.resolve(); await gate.promise; return out } } }),
  })
  await w.worker(T1.own, WORKER, 'running')
  const stopping = w.act(P.own, A.stop, { taskId: T1.own })
  await entered.promise
  assert.equal(stops(w).length, 0, 'precondition: no worker stopped yet')
  return { w, stopping, release: gate.resolve }
}
const rowOf = (out) => out.sessions.find((x) => x.sessionId === WORKER)
test('AUD-P1-01b a worker whose binding ended during the stop (its DSH no longer listed it) and that another Project holds now is not stopped: no call, its row says transferred', async (t) => {
  const { w, stopping, release } = await heldStop(t)
  await w.letGo(WORKER)
  assert.equal(ownerOf(w), null, 'precondition: the binding ended')
  await w.worker(T1.sib, WORKER, 'running')
  release()
  const row = rowOf(accepted(await stopping))
  assert.deepEqual([row.stopped, row.transferred], [false, true], json(row))
  assert.deepEqual([stops(w).length, w.io.workers.get(WORKER)], [0, 'running'])
})

for (const [id, label, run] of [
  ['AUD-P1-01c', 'resume', (w) => w.act(P.own, A.resume, { taskId: T1.own })],
  ['AUD-P1-01d', 'move to another Project', (w) => w.manage(P.own, W1.update, { id: T1.own, project_id: P.sib })],
]) {
  test(id + ' a ' + label + ' during the stop waits for it, and no stop call lands after it', async (t) => {
    const { w, stopping, release } = await heldStop(t)
    const later = watched(run(w).then((out) => ({ out, stops: stops(w).length })))
    await w.settle(20)
    assert.equal(later.settled, false, 'it waits')
    assert.deepEqual([w.port().taskStanding(T1.own).stopped, w.task(T1.own).project_id], [true, P.own], 'nothing changed meanwhile')
    release()
    accepted(await stopping)
    const { out, stops: before } = await later.promise
    accepted(out, label)
    await w.setWorker(WORKER, 'running')
    await w.settle(12)
    assert.deepEqual([before, stops(w).length, w.io.workers.get(WORKER)], [1, 1, 'running'])
  })
}

// ----------------------------------------------------------------------- P1-02: a start answered after the stop

for (const [label, stop, lift] of [
  ['the manager\'s stop', (w) => w.act(P.own, A.stop, { taskId: T1.own }), (w) => w.act(P.own, A.resume, { taskId: T1.own })],
  ['the owner\'s Stop', (w) => w.taskTurn(T1.own, O.stopped), (w) => w.ownerSays(T1.own)],
]) {
  test('AUD-P1-02 under ' + label + ' the port\'s check and guarded attach are refused TASK_STOPPED with no binding, for that task alone; both pass again once it is lifted', async (t) => {
    const w = await led(t)
    w.io.workers.set(WORKER, 'idle')
    const start = (taskId) => ({ taskId, targetId: TARGET.targetId, endpointEpoch: TARGET.endpointEpoch, sessionId: WORKER })
    accepted(await w.port().check({ taskId: T1.own }), 'precondition')
    await stop(w)
    const before = json(w.doc())
    refused(await w.port().check({ taskId: T1.own }), 'TASK_STOPPED')
    refused(await w.port().attach(start(T1.own)), 'TASK_STOPPED')
    assert.equal(json(w.doc()), before, 'nothing written')
    accepted(await w.port().check({ taskId: T1.own2 }), 'another task')
    await lift(w)
    accepted(await w.port().check({ taskId: T1.own }), 'lifted')
    accepted(await w.port().attach(start(T1.own)), 'lifted')
  })
}

// --------------------------------------------------------------- P1-03: the owner's answer to an escalated request

for (const unit of ['the whole task', 'a step']) for (const running of [true, false]) {
  test('AUD-P1-03 the owner\'s own words answering an escalated request of ' + unit + ' reach the task\'s session in exactly one waking notice of their own, as the owner\'s, ' + (running ? 'although its worker ran and then went idle' : 'with no running worker') + '; its manager and main get no record of them', async (t) => {
    const w = await led(t)
    const step = unit === 'a step' ? await procedureTask(w) : null
    const taskId = step?.id ?? T1.own
    const worker = step?.workers.left ?? WORKER
    if (running && !step) await w.worker(taskId, worker, 'running')
    if (running && step) await w.setWorker(worker, 'running')
    const { id } = await w.ask(taskId, next('decision'), step ? { stepId: step.left } : {})
    accepted(await w.escalateToOwner(P.own, taskId, id))
    const words = next('OWNER WORDS')
    const mark = [w.io.project.length, w.state.mainWakes.length]
    await w.ownerAnswers([QUESTION.options[0].label], words)
    assert.deepEqual([w.request(taskId, id).state, w.request(taskId, id).answer.by], [W1.state.answered, W1.by.owner])
    if (running) { await w.observe(); await w.setWorker(worker, 'idle') }
    const got = []
    for (let i = 0; i < 4; i += 1) got.push(...await w.taskTurn(taskId))
    const mine = withWords(got, words)
    const own = mine.filter((r) => r.text.includes(id))
    assert.equal(own.length, 1, 'exactly one notice of the answered request: ' + json(mine.map((r) => r.text)))
    assert.equal(own[0].wake, true, 'waking')
    // A lifted block nobody has handled since is its manager's to ask about (DESIGN §46.3): the task hears the answer once.
    assert.equal(mine.length, 1, json(mine.map((r) => r.text)))
    assert.match(mine[0].text, /\bowner\b/i)
    assert.doesNotMatch(mine[0].text, /Project's decision|not the owner/i, 'never worded as the Project\'s')
    const told = [...w.io.project.slice(mark[0]).map((r) => w.io.view().present(r, [r])), ...w.state.mainWakes.slice(mark[1])]
    assert.deepEqual(told.filter((x) => json(x).includes(words)), [], 'nobody else')
  })
}

// ----------------------------------------------------------------- P1-08: an abnormal end while something closes

const abnormal = (w, manager, taskId) => w.managerLane(manager, taskId).filter((r) => r.wake && /abnormal/i.test(r.summary)).length

test('AUD-P1-08a the task session ending abnormally while one of its steps is being closed is told to the manager once', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, [['Left', 'Right'], 'Later'])
  const session = w.on(id, 'Left')
  const gate = Promise.withResolvers()
  w.io.stopPlan.set(session, () => gate.promise)
  await w.handsIn(id, 'Left')
  assert.deepEqual([w.dsh.stops, w.step(id, 'Left').status], [[session], S.inProgress], 'precondition: the step close is held')
  await w.taskTurn(id, O.interrupted)
  gate.resolve()
  await w.quiet()
  assert.deepEqual([w.step(id, 'Left').status, abnormal(w, P.own, id)], [S.done, 1])
})

test('AUD-P1-08b the same end while the whole task is being closed tells nobody', async (t) => {
  const w = await led(t)
  await w.worker(T1.own, WORKER, 'idle')
  accepted(await w.fileReview(P.own, T1.own), 'precondition: a submitted result')
  const gate = Promise.withResolvers()
  w.io.stopPlan.set(WORKER, () => gate.promise)
  const closing = watched(w.manage(P.own, W1.update, { id: T1.own, status: TB2A.status.done }))
  await w.settle()
  assert.equal(closing.settled, false, 'precondition: the close is held')
  await w.taskTurn(T1.own, O.interrupted)
  gate.resolve()
  accepted(await closing.promise)
  await w.settle()
  assert.deepEqual([w.task(T1.own).status, abnormal(w, P.own, T1.own)], [TB2A.status.done, 0])
})

// ------------------------------------------------------------- P2-01: an escalated request in a busy exchange

for (const count of [39, 40, 41]) {
  test('AUD-P2-01 (BVA ' + count + ' later messages) an escalated request stays on the card while the owner has not answered, and is then settled by the owner with their words', async (t) => {
    const w = await led(t)
    const { id } = await w.ask(T1.own)
    accepted(await w.escalateToOwner(P.own, T1.own, id))
    for (let i = 0; i < count; i += 1) accepted(await w.act(P.own, A.message, { taskId: T1.own, text: 'fbtest burst ' + i }))
    assert.equal(w.request(T1.own, id)?.state, W1.state.escalated)
    const words = next('late owner words')
    await w.ownerAnswers([QUESTION.options[1].label], words)
    const request = w.request(T1.own, id)
    assert.deepEqual([request?.state, request?.answer?.by, json(request?.answer).includes(words)], [W1.state.answered, W1.by.owner, true], json(request))
  })
}

// ------------------------------------------------------------------- P2-05: the step's own argument in the texts

test('AUD-P2-05 every option of a step\'s wake to the task session that messages its work session names stepId: a step that was handed over and one whose question the owner answered', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, [['Left', 'Right'], 'Later'])
  const messaging = async (label) => {
    const lines = (await w.wokenWith(id)).flatMap((text) => text.split('\n')).filter((line) => /^\s*[A-Z]\. /.test(line) && line.includes('session_message'))
    assert.ok(lines.length > 0, 'precondition: a messaging option, ' + label)
    return lines
  }
  await w.handsIn(id, 'Left', 'Not done: fbtest the server is away')
  for (const line of await messaging('handed over')) assert.match(line, /\bstepId\b/, line)
  // A wait for a time ends without the task session (DESIGN §53.1); what the owner answered is its to read first.
  const block = { reason: 'fbtest the owner decides', hook: { kind: 'userFeedback', question: QUESTION } }
  accepted(await w.managerStep(id, STEP.block, { stepId: w.step(id, 'Left').id, block }), 'block')
  await w.ownerAnswers()
  for (const line of await messaging('answered')) assert.match(line, /\bstepId\b/, line)
})

// ------------------------------------------------------------------------- risk: a task that moved away and back

for (const read of [0, 1]) {
  test('AUD-RISK-ABA an open request of a task moved A to B and back is read by A at most three times after the return, ' + read + ' read before it; a late dismissal of A\'s old telling does not settle the new one', async (t) => {
    const w = await led(t)
    const { id, question } = await w.ask(T1.own)
    for (let i = 0; i < read; i += 1) assert.equal(withWords(await w.projectTurn(P.own), question).length, 1, 'precondition: read')
    const old = w.managerLane(P.own, T1.own).filter((r) => r.handed === null && json(r).includes(id))
    assert.equal(old.length, 1, 'precondition: an unread telling')
    accepted(await w.manage(P.own, W1.update, { id: T1.own, project_id: P.sib }))
    accepted(await w.manage(P.sib, W1.update, { id: T1.own, project_id: P.own }))
    for (const record of old) { record.handed = 'dismissed'; await w.io.view().settle(record, 'dismissed') }
    await w.settle()
    const got = []
    for (let i = 0; i < 6; i += 1) got.push(withWords(await w.projectTurn(P.own), question).length)
    const total = got.reduce((sum, n) => sum + n, 0)
    assert.ok(got[0] === 1 && total <= W1.limit.tells, 'told at once, at most three times: ' + json(got))
    assert.deepEqual(withWords(await w.projectTurn(P.sib), question), [], 'B no longer')
  })
}
