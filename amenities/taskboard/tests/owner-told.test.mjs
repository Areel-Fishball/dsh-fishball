/**
 * ownerTold({targetId, endpointEpoch, sessionId, text?}) on the board's port (1.6.0; DESIGN §45.3, core's contracts/index.d.ts): the
 * owner wrote to a work session on its own page, or (no `text`) stopped its turn there. From the requirement alone: one activity
 * line on the card of the task that holds the session now, and one held notice (`wake: false`) for that task's own Session, read
 * with the next wake that comes anyway and never causing one; no version, status or acceptance change; a kept session that is
 * written to counts as working again when no procedure runs; refused when no task holds the session.
 * The real row over a fake core (ps1-worker/world.mjs), whose lanes hand each record at the lane owner's next turn, as core does.
 * Techniques: DT (what the owner did × the task's status; kept × procedure × what he did), ST (told, woken, handed; the session
 * moves on), EP (who holds the session), malformed arguments.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { STATUS } from './v4-support.mjs'
import { P, T1, TARGET, W1, accepted, clone, fixture, json, next, world } from './ps1-worker/world.mjs'

const BOARD = '/api/fishball-taskboard/board'
const LED = Object.freeze([T1.own, T1.own2, T1.sib, T1.def])
const WORKER = 'session-fbtest-told-worker'
const FAR = '2099-01-01T00:00:00Z'
const REVIEW = Object.freeze({ whatToReview: 'fbtest result', howToVerify: 'fbtest compare' })
const [IDLE, RUNNING] = ['idle', 'running']
/** What the owner did there. */
const DID = Object.freeze([['wrote', () => next('owner words')], ['stopped it', () => undefined]])

const led = (t, options = {}) => world(t, { doc: fixture({ led: LED }), ...options })
const at = (sessionId, more = {}) => ({ targetId: TARGET.targetId, endpointEpoch: TARGET.endpointEpoch, sessionId, ...more })
async function told(w, sessionId, text, more) {
  const out = await w.port().ownerTold(at(sessionId, { ...(text === undefined ? {} : { text }), ...more }))
  await w.settle()
  return out
}
/** Task `id` as the owner's page draws it. */
async function cardOf(w, id) {
  const response = await w.state.routes.get('GET ' + BOARD)(new Request('http://localhost' + BOARD))
  return (await response.json()).tasks.find((task) => task.id === id)
}
const lineTexts = async (w, id) => (await cardOf(w, id)).activity.map((item) => item.text)
/** The card without its activity and the clock of its last change. */
const facts = async (w, id) => { const { activity: _activity, updatedAt: _updatedAt, wake: _wake, ...rest } = await cardOf(w, id); return rest }
const records = (w) => [...w.io.task, ...w.io.project]
/** What `act` put on any lane, of any session. */
async function newRecords(w, act) { const before = new Set(records(w)); const out = await act(); return { out, added: records(w).filter((record) => !before.has(record)) } }
const kept = async (w, id) => (await cardOf(w, id)).sessions.filter((session) => session.kept === true).map((session) => session.sessionId)
/** A refusal value that wrote nothing: no board change, no record on a lane. */
async function writesNothing(w, act) {
  const before = w.frozen()
  const out = await act()
  await w.settle()
  assert.equal(w.frozen(), before, 'nothing written: ' + json(out))
  return out
}

// ================================================================ the line, the notice and what stays (DT)
/** [status, how the task gets it with its worker attached]. */
const STATUSES = Object.freeze([
  [STATUS.inProgress, IDLE, () => ({ ok: true })],
  [STATUS.inProgress, RUNNING, (w) => w.setWorker(WORKER, RUNNING)],
  [STATUS.blocked, IDLE, async (w) => accepted(await w.manage(P.own, W1.update, { id: T1.own, status: STATUS.blocked, block: { reason: 'fbtest waits', hook: { kind: 'time', at: FAR } } }))],
  [STATUS.awaitingReview, IDLE, async (w) => accepted(await w.manage(P.own, W1.update, { id: T1.own, status: STATUS.awaitingReview, review: REVIEW }))],
])
for (const [did, words] of DID) {
  for (const [status, state, arrange] of STATUSES) {
    test('OWT-DT-01 the owner ' + did + ' on the page of a session (' + state + ') of a task ' + status + ': one activity line on its card, one notice that wakes nobody on its own Session\'s lane and on no other; its version, status, review and sessions stay', async (t) => {
      const w = await led(t)
      await w.worker(T1.own, WORKER)
      await arrange(w)
      await w.settle()
      assert.deepEqual([w.task(T1.own).status, Boolean(w.task(T1.own).review)], [status, status === STATUS.awaitingReview], 'precondition')
      const [before, lines, others, text] = [await facts(w, T1.own), await lineTexts(w, T1.own), await lineTexts(w, T1.own2), words()]
      const { out, added } = await newRecords(w, () => told(w, WORKER, text))
      assert.deepEqual(out, { ok: true })
      const [line, ...older] = await lineTexts(w, T1.own)
      assert.deepEqual(older, lines, 'one new line')
      assert.ok(line.includes(WORKER) && (text === undefined || line.includes(text)), line)
      assert.deepEqual(await lineTexts(w, T1.own2), others, 'no line on another card')
      assert.deepEqual(await facts(w, T1.own), before, 'nothing else changed on the card')
      assert.deepEqual(added.map((record) => [record.target.kind, record.delivery.taskId, record.target.sessionId, record.wake]), [['task', T1.own, w.sessionOf(T1.own), false]], json(added))
    })
  }
}
test('OWT-DT-02 a message and a stop read differently, on the card and in the notice, and each names its session', async (t) => {
  const w = await led(t)
  await w.worker(T1.own, WORKER)
  const text = next('owner words')
  accepted(await told(w, WORKER, text))
  accepted(await told(w, WORKER))
  const [stop, message] = await lineTexts(w, T1.own)
  assert.notEqual(stop, message)
  const [wrote, stopped] = (await w.taskTurn(T1.own)).filter((record) => !record.wake)
  for (const notice of [wrote, stopped]) assert.ok(notice.text.includes(WORKER), notice.text)
  assert.deepEqual([wrote.text.includes(text), stopped.text.includes(text), /\bwrote\b/i.test(wrote.text), /\bstopped\b/i.test(stopped.text)], [true, false, true, true], json([wrote.text, stopped.text]))
})

// ================================================================ held until a wake comes anyway (ST)
test('OWT-ST-01 with the session running nothing wakes the task\'s Session or its manager, however often the board looks; the wake that comes for another reason hands both messages and the stop, in their order, once', async (t) => {
  const w = await led(t)
  await w.worker(T1.own, WORKER, RUNNING)
  await w.taskTurn(T1.own)
  const waking = () => w.deliverable(records(w), (record) => record.wake && json(record).includes(T1.own))
  assert.deepEqual(waking(), [], 'precondition: nothing wakes')
  const words = [next('first'), next('second')]
  for (const text of [...words, undefined]) accepted(await told(w, WORKER, text))
  await w.observe()
  await w.projectTurn(P.own)
  await w.projectTurn(P.default)
  assert.deepEqual(waking(), [], 'still nothing wakes')
  const other = next('manager words')
  accepted(await w.act(P.own, W1.action.message, { taskId: T1.own, text: other }))
  assert.deepEqual(waking().map((record) => record.delivery.taskId), [T1.own], 'the manager\'s message does')
  const got = (await w.taskTurn(T1.own)).filter((record) => record.text.includes(WORKER) || words.some((text) => record.text.includes(text)))
  assert.deepEqual(got.map((record) => words.findIndex((text) => record.text.includes(text))), [0, 1, -1], json(got.map((record) => record.text)))
  assert.deepEqual((await w.taskTurn(T1.own)).filter((record) => record.text.includes(WORKER)), [], 'once')
})
test('OWT-ST-02 the same words sent twice are two lines and two notices', async (t) => {
  const w = await led(t)
  await w.worker(T1.own, WORKER)
  const text = next('again')
  accepted(await told(w, WORKER, text))
  accepted(await told(w, WORKER, text))
  assert.equal((await lineTexts(w, T1.own)).filter((line) => line.includes(text)).length, 2)
  assert.equal((await w.taskTurn(T1.own)).filter((record) => record.text.includes(text)).length, 2)
})

// ================================================================ who holds the session now (EP, ST)
test('OWT-ST-03 a session that moved to another task: that one is told, the first no more; each task of its own Project, main\'s included', async (t) => {
  const w = await led(t)
  const first = await w.worker(T1.own, WORKER)
  accepted(await w.manage(P.own, 'taskboard_detach', { taskId: T1.own, bindingId: first }), 'precondition: detached')
  await w.worker(T1.own2, WORKER)
  const [mine, theirs] = ['session-fbtest-told-sib', 'session-fbtest-told-def']
  await w.worker(T1.sib, mine)
  await w.worker(T1.def, theirs)
  const before = await lineTexts(w, T1.own)
  for (const [sessionId, taskId] of [[WORKER, T1.own2], [mine, T1.sib], [theirs, T1.def]]) {
    const text = next('to ' + taskId)
    const { added } = await newRecords(w, async () => accepted(await told(w, sessionId, text)))
    assert.deepEqual(added.map((record) => [record.target.kind, record.delivery.taskId, record.wake]), [['task', taskId, false]])
    assert.ok((await lineTexts(w, taskId))[0].includes(text))
  }
  assert.deepEqual(await lineTexts(w, T1.own), before)
})
/** [who asks about what, the arguments' changes, what happens first]. */
const NOT_HELD = Object.freeze([
  ['a session no task ever had', { sessionId: 'session-fbtest-told-nobody' }],
  ['the same id on another target', { targetId: 'tgt-fbtest-told-other' }],
  ['the same id under another endpoint epoch', { endpointEpoch: 'epoch-fbtest-told-other' }],
  ['a session its task gave up', {}, async (w, bindingId) => accepted(await w.manage(P.own, 'taskboard_detach', { taskId: T1.own, bindingId }))],
  ['a session of a task dropped since', {}, async (w) => accepted(await w.manage(P.own, W1.update, { id: T1.own, status: STATUS.dropped }))],
])
for (const [label, change, first] of NOT_HELD) {
  test('OWT-EP-01 ' + label + ': a message and a stop are refused with a code, and nothing is written', async (t) => {
    const w = await led(t)
    const bindingId = await w.worker(T1.own, WORKER)
    await first?.(w, bindingId)
    await w.settle()
    for (const [did, words] of DID) {
      const out = await writesNothing(w, () => told(w, WORKER, words(), change))
      assert.deepEqual([out.ok, typeof out.code], [false, 'string'], did + ': ' + json(out))
    }
  })
}
test('OWT-EP-02 malformed arguments are refused as a value, never by a rejection, and nothing is written', async (t) => {
  const w = await led(t)
  await w.worker(T1.own, WORKER)
  const without = (name) => { const args = at(WORKER, { text: 'fbtest words' }); delete args[name]; return args }
  for (const args of [undefined, null, 'fbtest', [], {}, without('targetId'), without('endpointEpoch'), without('sessionId'), at(7, { text: 'fbtest words' }), at(WORKER, { text: 7 }), at(WORKER, { text: null })]) {
    const out = await writesNothing(w, () => w.port().ownerTold(args))
    assert.deepEqual([out?.ok, typeof out?.code], [false, 'string'], json(args) + ': ' + json(out))
  }
})

// ================================================================ a kept session (DT: a procedure runs or not × what the owner did)
/** A one-stage task with sessions on steps A and B; `ended`: the steps that ended, whose sessions are kept. */
async function flowTask(w, ended) {
  const { created: [{ id }] } = accepted(await w.manage(P.own, 'taskboard_add', { tasks: [{ title: next('flow'), goal: 'fbtest goal', criteria: 'fbtest criteria', background: 'fbtest background', status: STATUS.inProgress, procedure: { name: 'fbtest flow', stages: [{ steps: [{ name: 'A' }, { name: 'B' }] }] } }] }))
  accepted(await w.act(P.own, W1.action.start, { taskId: id }), 'precondition: started')
  const [a, b] = w.task(id).procedure.stages[0].steps.map((step) => step.id)
  const sessions = { a: 'session-fbtest-told-a-' + id, b: 'session-fbtest-told-b-' + id }
  await w.worker(id, sessions.a, IDLE, { stepId: a })
  await w.worker(id, sessions.b, IDLE, { stepId: b })
  for (const stepId of [a, b].slice(0, ended)) accepted(await w.own(id, W1.step, { taskId: id, stepId, action: 'done' }), 'precondition: the step ends')
  await w.taskTurn(id)
  return { id, sessions, stepB: b }
}
const [STEP_ENDED, ALL_ENDED] = [1, 2]
for (const [did, words] of DID) {
  const writes = words() !== undefined
  test('OWT-DT-03 a kept session, no procedure running, the owner ' + did + ': it ' + (writes ? 'counts as working again, so while it runs the task is not followed up' : 'stays kept') + '; the other one stays kept, and both stay on the task', async (t) => {
    const w = await led(t)
    const { id, sessions } = await flowTask(w, ALL_ENDED)
    assert.deepEqual((await kept(w, id)).sort(), [sessions.a, sessions.b], 'precondition: both kept')
    accepted(await told(w, sessions.a, words()))
    assert.deepEqual((await kept(w, id)).sort(), writes ? [sessions.b] : [sessions.a, sessions.b])
    assert.deepEqual((await cardOf(w, id)).sessions.map((session) => session.sessionId).sort(), [sessions.a, sessions.b])
    await w.setWorker(sessions.a, RUNNING)
    await w.taskTurn(id)
    const followed = w.deliverable(w.io.task, (record) => record.wake && record.delivery.taskId === id)
    assert.equal(followed.length > 0, !writes, 'followed up while it runs: ' + json(followed))
  })
  test('OWT-DT-04 a kept session while the procedure still runs, the owner ' + did + ': it stays kept, on no step; the running step and its session are untouched; the line and the notice are there all the same', async (t) => {
    const w = await led(t)
    const { id, sessions, stepB } = await flowTask(w, STEP_ENDED)
    assert.deepEqual(await kept(w, id), [sessions.a], 'precondition')
    const [before, lines, text] = [clone(await facts(w, id)), await lineTexts(w, id), words()]
    const { added } = await newRecords(w, async () => accepted(await told(w, sessions.a, text)))
    assert.deepEqual(await facts(w, id), before)
    assert.equal((await cardOf(w, id)).sessions.find((session) => session.sessionId === sessions.b).stepId, stepB)
    assert.deepEqual((await lineTexts(w, id)).slice(1), lines)
    assert.deepEqual(added.map((record) => [record.delivery.taskId, record.wake]), [[id, false]])
  })
}
test('OWT-DT-05 a session at work on a step, written to: it stays on its step, not kept, with the task\'s version and steps as they were', async (t) => {
  const w = await led(t)
  const { id, sessions } = await flowTask(w, STEP_ENDED)
  const before = await facts(w, id)
  accepted(await told(w, sessions.b, next('owner words')))
  assert.deepEqual(await facts(w, id), before)
})
