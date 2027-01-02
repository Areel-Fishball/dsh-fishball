// Kept sessions (the owner, 2026-12-30; dsh-fishball/docs/plugins/fishball-taskboard.md §3.1 "Kept sessions" and "Room on a
// target"): the end of a procedure step stops its sessions and releases none; each stays on the task, on no step, until the
// task closes, is counted idle by the board whatever its DSH reports, and is given its step again by the board when that is redone (DESIGN §53);
// an attach on a target with 90 managed sessions or more releases those longest without work. Written from the requirement only.
// The ordinary ends of a step are procedure-flow and step-judge; here: the failures, the reuse, the
// closes, the limit and restarts. Techniques: state transitions, decision tables, equivalence classes, boundary values (89/90/91/100).
// KS-RS-* run the board's real store and service in memory (l09/world.mjs), KS-ST-04 the whole board in one process (steps/world.mjs), the rest the
// booted system world.
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { until } from 'fishball-test-helpers/wait'
import { FAKE_CORE, FIXTURE, JUDGE, JUDGE_FIXTURE, MODEL, OWNER, PROCEDURE, PROJECT, ROUTE, SESSION_STATE, STATUS, TARGET, TOOL, WAIT } from './system/constants.mjs'
import { inputs, listPage, refusedWith, row, sessionOf, setWorker, statusChange, worker } from './system/cases.mjs'
import { judgeLines, keyOf, reply, requestsHeld, sessionReturn, setModel, verdictOf } from './system/judge.mjs'
import { approve, approveBodyOf, assertStopThenRelease, assertStoppedAndKept, bodyOf as ownerBodyOf, drop, keptOf, reopen, reopenBodyOf, sessionOps, workingOf } from './system/owner.mjs'
import {
  assertStatuses, assertStepEntry, finish, handIn, inReview, onStep, ownStepOk, placed, reportOf, reviewStep, skip, staff, staffedBefore, stepAct, stepIdOf, stepOf,
  stepOk, stepsOf, stops, taskWith,
} from './system/procedures.mjs'
import { connected, failed, json, sharedWorld } from './system/world.mjs'
import { afterStop, returned } from '../src/steps.js'
import { L09, createCoreState, openL09 } from './l09/world.mjs'
import { A, P as MANAGER, TARGET as STEP_TARGET, W1, accepted, flow, refused as portRefused, stepWorld } from './steps/world.mjs'

const world = sharedWorld('tb-kept-sessions', { extension: path.join(import.meta.dirname, 'kept-sessions', 'ext.mjs') })
const { code, status, step } = PROCEDURE
const { sessionStop: STOP, sessionRelease: RELEASE, opAnswer: ANSWER } = FAKE_CORE
const { idle, running, waiting, unknown } = SESSION_STATE
/** The requirement's words. */
const NOTICE = 'ended; its sessions were stopped and stay on the task, except:'
const NOT_BOUND = 'WORK_SESSION_NOT_BOUND'
const BY_BOARD = PROCEDURE.code.byBoard
const TASK_STOPPED = 'TASK_STOPPED'
const FIELD = Object.freeze({ stepId: 'stepId' })
/** "Room on a target": from this many managed sessions on a target, an attach there releases; what one list page holds. */
const ROOM = 90
const PAGE = 100
const RELEASED = 'released'
/** Test data. */
const MISSING_STEP = 'ps_00000000-0000-4000-8000-0000000000ff'

// ---------------------------------------------------------------- shared steps
const bindingOf = async (tb, bindingId) => (await tb.storedBindings()).find((b) => b.bindingId === bindingId)
const activeOf = async (tb, sessionId) => (await tb.storedBindings()).filter((b) => b.sessionId === sessionId && b.endedAt === null)
/** Core's port.workSession for `sessionId` of `taskId` on target a; `order` new work (session_message / session_redirect). */
const workSession = (tb, taskId, sessionId, more = {}) => tb.call('boardPort', {
  method: 'workSession', args: { taskId, targetId: TARGET.a.targetId, endpointEpoch: TARGET.a.endpointEpoch, sessionId, ...more },
})
const order = (tb, taskId, sessionId, stepId) => workSession(tb, taskId, sessionId, { order: true, ...(stepId === undefined ? {} : { stepId }) })
/** `act` writes nothing on the board; answers its value. */
async function writesNothing(tb, act) {
  await tb.quiet()
  const before = json(await tb.storedBoard())
  const out = await act()
  assert.equal(json(await tb.storedBoard()), before, 'nothing written: ' + json(out))
  return out
}
const seen = (task, s) => [sessionOf(task, s)?.state, sessionOf(task, s)?.kept]
/** Puts the listed session `s` (or, for unknown, target a) in `state` and waits until the card shows it. */
async function putIn(tb, id, s, state) {
  if (state === unknown) await tb.call('coreTargets', { targets: [failed(TARGET.a)] })
  else await setWorker(tb, s, { running: state === running, pendingInteraction: state === waiting })
  return tb.taskWhen(id, (t) => sessionOf(t, s)?.state === state, 'the card shows the real state ' + state)
}
const reconnect = (tb) => tb.call('coreTargets', { targets: [connected(TARGET.a)] })
/** Test data: Develop, then Test. */
const FIX_SPEC = [['Develop'], ['Test']]

// ---------------------------------------------------------------- 1: the end of a step
/**
 * [label, spec, the end of step A given its staffed session, the step's status after it, whether its session is on it again]. A session that could not be
 * stopped and still runs is not given the redone step until it stands still (§53.1); the judge's redo finds it at rest.
 */
const ENDS = Object.freeze([
  ['handed in', [['A'], ['Z']], async (tb, id) => { await handIn(tb, id, 'A') }, status.done],
  ['skipped by the owner', [['A'], ['Z']], async (tb, id) => { await skip(tb, id, 'A') }, status.skipped],
  ['redo', [['A'], ['Z']], (tb, id) => stepAct(tb, id, 'A', step.redo), status.inProgress],
  ['the owner\'s Approve', [[reviewStep('A')], ['Z']], async (tb, id) => {
    const { recordId, task } = await inReview(tb, id, 'A')
    return (await approve(tb, { taskId: id, expectedVersion: task.version, reviewId: recordId })).json
  }, status.done],
  ...[['the judge\'s done', JUDGE.verdict.done, status.done], ['the judge\'s redo', JUDGE.verdict.redo, status.inProgress, true]].map(([label, verdict, after, isBack]) => [
    label, [[stepOf('A', { autoJudge: JUDGE_FIXTURE.autoJudge(label) })], ['Z']], async (tb, id, s) => {
      await setModel(tb, MODEL)
      await tb.call('judgeAnswers', { answers: [reply(verdictOf(verdict, JUDGE_FIXTURE.note(label), verdict === JUDGE.verdict.redo ? keyOf('A') : undefined))] })
      await sessionReturn(tb, s)
      await tb.taskWhen(id, (t) => judgeLines(t).length > 0, 'the verdict applied')
    }, after, isBack]),
])
row(world, 'KS-DT-01', 'unstopped', 'each end of a step (' + ENDS.map(([l]) => l).join(' / ') + ') whose session_stop is refused or throws: the step ends all the same, the session stays on the task on no step, kept (outcome unstopped where the end answers), no session_release, and one non-waking notice "…' + NOTICE + '" names it; redone, the step is the session\'s again once that stands still', async (tb) => {
  const table = ENDS.flatMap(([label, ...rest]) => [ANSWER.refuse, ANSWER.throw].map((answer) => [label + ', stop ' + answer, answer, ...rest]))
  await inputs(table, async (label, answer, spec, end, after, isBack = false) => {
    const id = await taskWith(tb, label, spec)
    const { s, bindingId } = await staff(tb, id, 'A')
    await tb.call('coreSessionOps', { sessionId: s, answers: { [STOP]: answer } })
    await tb.quiet()
    const [from, mark] = [await tb.call('coreBridgeCount'), await tb.noticeMark()]
    const out = await end(tb, id, s)
    if (out !== undefined) assert.deepEqual((out.sessions ?? []).map((x) => [x.sessionId, x.bindingId, x.outcome]), [[s, bindingId, OWNER.outcome.unstopped]], json(out))
    await tb.quiet()
    const t = await tb.taskWhen(id, (x) => stepsOf(x).A.status === after && stepsOf(x).A.sessions.length === (isBack ? 1 : 0), 'A ended')
    assert.deepEqual([keptOf(t), workingOf(t)], isBack ? [[], [s]] : [[s], []], json(t))
    if (isBack) assert.deepEqual((await sessionOps(tb, from, s)).map((c) => c.op), [STOP])
    else await assertStoppedAndKept(tb, from, s, bindingId)
    const told = (await tb.noticesOf(id, mark)).filter((n) => n.text.includes(NOTICE))
    assert.deepEqual(told.map((n) => [n.wake, n.text.includes(s)]), [[false, true]], 'one notice naming it: ' + json(await tb.noticesOf(id, mark)))
    if (after !== status.inProgress || isBack) return
    await setWorker(tb, s, { running: false })
    assert.equal((await onStep(tb, id, 'A')).s, s, 'its session\'s again')
  })
})
row(world, 'KS-ST-01', 'overtaken and untold', 'a step handed in whose sessions all stop queues no notice, and a change of the task while that stop is in flight does not keep the step from ending; a redo with an expectedVersion the task passes while the stop is in flight is refused stale: the session stays on its step (not kept), stopped once and never released', async (tb) => {
  const id = await taskWith(tb, 'overtaken', [['A'], ['B']])
  const inFlight = async () => assert.ok(await until(async () => (await tb.call('coreSessionOpsHeld')) > 0, WAIT.untilMs, WAIT.pollMs), 'precondition: the stop is in flight')
  const passes = async () => { try { await inFlight(); await tb.ok(TOOL.update, { id, note: FIXTURE.reportText('changed meanwhile') }) } finally { await tb.call('coreSessionOpsRelease') } }
  const first = await staff(tb, id, 'A')
  await tb.quiet()
  const mark = await tb.noticeMark()
  await tb.call('coreSessionOps', { sessionId: first.s, answers: { [STOP]: ANSWER.hold } })
  const handed = handIn(tb, id, 'A')
  await passes()
  await handed
  await tb.quiet()
  assert.deepEqual((await tb.noticesOf(id, mark)).filter((n) => n.text.includes(first.s) && !n.wake).map((n) => n.text), [], 'a stopped session needs no notice')
  const { s, bindingId } = await staff(tb, id, 'B')
  await tb.call('coreSessionOps', { sessionId: s, answers: { [STOP]: ANSWER.hold } })
  const from = await tb.call('coreBridgeCount')
  const ending = stepAct(tb, id, 'B', step.redo, { expectedVersion: (await tb.task(id)).version })
  await passes()
  refusedWith(await ending, code.stale)
  const [t, binding] = [await tb.task(id), await bindingOf(tb, bindingId)]
  assert.deepEqual([stepsOf(t).B.status, stepsOf(t).B.sessions, sessionOf(t, s)?.kept, keptOf(t)], [status.inProgress, [bindingId], undefined, [first.s]], json(t))
  assert.deepEqual([binding.stepId, binding.keptAt, binding.endedAt], [stepIdOf(t, 'B'), undefined, null], json(binding))
  assert.deepEqual((await sessionOps(tb, from)).map((c) => [c.op, c.args.sessionId]), [[STOP, s]])
})

// ---------------------------------------------------------------- 3, 4, 6: the owner's example, from the fix to the end of the task
row(world, 'KS-UC-01', 'fix and retest', 'Develop done, Test fails, Develop redone by the task\'s own session: the board puts the developer session back on that step under a new binding without keptAt or lastReport (staffed, in the workers\' history) and tells it why; handed in again, Test is retested in a new session while the developer\'s and the first tester\'s stay on the card; the owner\'s Accept of the task stops and releases all three; reopened, the task starts with no session', async (tb) => {
  const id = await taskWith(tb, 'fix', FIX_SPEC)
  const dev = await finish(tb, id, 'Develop')
  const tester = await staff(tb, id, 'Test')
  const failure = FIXTURE.reportText('the test failed')
  await stops(tb, id, 'Test', PROCEDURE.line.notDone + ': ' + failure)
  const told = await tb.call('coreBridgeCount')
  const redone = (await ownStepOk(tb, id, 'Develop', step.redo, { note: failure })).task
  assertStatuses(redone, { Develop: status.inProgress, Test: status.pending })
  const back = await onStep(tb, id, 'Develop')
  const develop = stepIdOf(redone, 'Develop')
  assert.deepEqual([back.s, back.bindingId === dev.bindingId], [dev.s, false], 'the developer\'s, under a new binding')
  const messages = (await tb.call('coreBridgeCalls', { from: told })).filter((c) => c.op === FAKE_CORE.sessionMessage)
  assert.deepEqual(messages.map((c) => [c.args.sessionId, c.args.stepId, c.args.message.includes(failure)]), [[dev.s, develop, true]])
  const [binding, ...others] = await activeOf(tb, dev.s)
  assert.deepEqual([others, binding.bindingId, binding.stepId, binding.keptAt, binding.lastReport], [[], back.bindingId, develop, undefined, undefined], json(binding))
  const fixing = await tb.task(id)
  assert.deepEqual([fixing.status, stepsOf(fixing).Develop.status, stepsOf(fixing).Develop.workers.includes(dev.s), workingOf(fixing), keptOf(fixing), sessionOf(fixing, dev.s).lastReport],
    [STATUS.inProgress, status.inProgress, true, [dev.s], [tester.s], undefined], json(fixing))
  await handIn(tb, id, 'Develop')
  const retester = await onStep(tb, id, 'Test')
  assert.ok(![dev.s, tester.s].includes(retester.s), 'a new session')
  const retest = await tb.task(id)
  assert.deepEqual([stepsOf(retest).Test.sessions, workingOf(retest), keptOf(retest).sort()], [[retester.bindingId], [retester.s], [dev.s, tester.s].sort()], json(retest))
  await handIn(tb, id, 'Test')
  await tb.ok(TOOL.update, statusChange(id, STATUS.awaitingReview))
  const from = await tb.call('coreBridgeCount')
  const all = [dev.s, tester.s, retester.s]
  const answer = await approve(tb, await approveBodyOf(tb, id))
  assert.equal(answer.status, ROUTE.status.ok, answer.text)
  assert.deepEqual(answer.json.sessions.map((x) => [x.sessionId, x.outcome]).sort(), all.map((s) => [s, OWNER.outcome.released]).sort())
  for (const s of all) {
    assertStopThenRelease(await sessionOps(tb, from, s), s)
    assert.deepEqual(await activeOf(tb, s), [])
  }
  const done = await tb.task(id)
  assert.deepEqual([done.status, done.sessions], [STATUS.done, []])
  assert.equal((await reopen(tb, await reopenBodyOf(tb, id))).status, ROUTE.status.ok)
  assert.deepEqual((await tb.task(id)).sessions, [], 'a reopened task starts with no session')
})

// ---------------------------------------------------------------- 2: the board counts it idle
const STATES = Object.freeze([running, waiting, unknown])
row(world, 'KS-DT-02', 'counted idle', 'a kept session that its DSH shows ' + STATES.join(' / ') + ', of a task without a session of its own: the card shows that state and kept; an in_progress task and its open step, whose place nobody said, stay as they are, its manager is still woken for that step at the next stop (not held), and the kept session going idle again wakes nothing by itself', async (tb) => {
  await inputs(STATES.map((s) => [s]), async (state) => {
    const id = await taskWith(tb, 'counted ' + state, FIX_SPEC)
    const { s } = await staffedBefore(tb, id, 'Develop')
    await handIn(tb, id, 'Develop')
    try {
      const t = await putIn(tb, id, s, state)
      assert.deepEqual(seen(t, s), [state, true])
      await tb.quiet()
      const mark = await tb.noticeMark()
      await tb.ownerTurn()
      const after = await tb.task(id)
      assert.deepEqual([after.status, after.blockedReason ?? null, stepsOf(after).Test.status], [STATUS.inProgress, null, status.inProgress], json(after))
      const wakes = await tb.wakesOf(id, mark)
      assert.equal(wakes.length, 1, 'the unstaffed step is followed up: ' + json(wakes.map((n) => n.text)))
      assertStepEntry(wakes[0], after, 'Test')
    } finally { await reconnect(tb) }
    await tb.quiet()
    const later = await tb.noticeMark()
    await putIn(tb, id, s, idle)
    await tb.quiet()
    assert.deepEqual((await tb.wakesOf(id, later)).map((n) => n.text), [], 'its going idle wakes nothing')
    await tb.ok(TOOL.update, { id, status: STATUS.dropped })
  })
})
row(world, 'KS-DT-03', 'reviews', 'with a kept session ' + STATES.join(' / ') + ': a complete task takes a submit for review and stays awaiting_review with its review, the owner\'s Accept closes it; a step review is filed, stays awaiting_review and takes the owner\'s Approve', async (tb) => {
  await inputs(STATES.map((s) => [s]), async (state) => {
    // The step review: another step's kept session is in `state` before the review is filed.
    const id = await taskWith(tb, 'step review ' + state, [['A'], [reviewStep('R')], ['Z']])
    const { s } = await finish(tb, id, 'A')
    const r = await staff(tb, id, 'R')
    // Target a is the reviewed session's too, so the kept one alone can be unknown only once the review is filed.
    if (state !== unknown) await putIn(tb, id, s, state)
    await handIn(tb, id, 'R')
    await tb.quiet()
    const t = await tb.task(id)
    assert.deepEqual([t.status, stepsOf(t).R.status, sessionOf(t, s)?.kept], [STATUS.awaitingReview, status.awaitingReview, true], json(t))
    assert.equal((await approve(tb, { taskId: id, expectedVersion: t.version, reviewId: stepsOf(t).R.review_record.id })).status, ROUTE.status.ok)
    assert.deepEqual(keptOf(await tb.task(id)), [s, r.s])
    // The whole task: submitted while the kept session is in `state`, and accepted.
    const whole = await taskWith(tb, 'task review ' + state, [['A']])
    const kept = await finish(tb, whole, 'A')
    try {
      await putIn(tb, whole, kept.s, state)
      await tb.ok(TOOL.update, statusChange(whole, STATUS.awaitingReview))
      await tb.quiet()
      const filed = await tb.task(whole)
      assert.deepEqual([filed.status, Boolean(filed.review), seen(filed, kept.s)], [STATUS.awaitingReview, true, [state, true]], json(filed))
      const answer = await approve(tb, await approveBodyOf(tb, whole))
      assert.equal(answer.status, ROUTE.status.ok, answer.text)
      assert.deepEqual(answer.json.sessions.map((x) => [x.sessionId, x.outcome]), [[kept.s, state === unknown ? OWNER.outcome.failed : OWNER.outcome.released]])
      const done = await tb.task(whole)
      assert.deepEqual([done.status, done.sessions], [STATUS.done, []])
    } finally { await reconnect(tb) }
  })
})
row(world, 'KS-ST-02', 'review standing', 'a task already awaiting_review whose kept session starts running, then waits for the owner, goes offline and comes back idle keeps its status, version and review at each change, with no wake', async (tb) => {
  const id = await taskWith(tb, 'standing review', [['A']])
  const { s } = await finish(tb, id, 'A')
  await tb.ok(TOOL.update, statusChange(id, STATUS.awaitingReview))
  const before = await tb.task(id)
  assert.equal(before.status, STATUS.awaitingReview, 'precondition')
  await tb.quiet()
  const mark = await tb.noticeMark()
  try {
    await inputs([[running], [waiting], [unknown], [idle]], async (state) => {
      if (state === idle) await reconnect(tb)
      const t = await putIn(tb, id, s, state)
      await tb.quiet()
      const settled = await tb.task(id)
      assert.deepEqual([seen(t, s), settled.status, settled.version, settled.review?.id], [[state, true], STATUS.awaitingReview, before.version, before.review.id], json(settled))
    })
  } finally { await reconnect(tb) }
  assert.deepEqual((await tb.wakesOf(id, mark)).map((n) => n.text), [])
})

// ---------------------------------------------------------------- 3: the task port
row(world, 'KS-DT-04', 'port, other calls', 'on a kept session while the procedure runs: a read or stop (order absent or false) with no, any or an unknown stepId, and an order without stepId (absent, null), answer {ok, its bindingId} and write nothing; an order that would give it a step, staffed by another session, open or pending, is ' + BY_BOARD + ' (§53.3), an unknown step is refused too, nothing changed; a session still on a step refuses a read or stop that names another step or none (' + NOT_BOUND + ' on stepId), and an order that does', async (tb) => {
  const id = await taskWith(tb, 'port', [['A'], ['B', 'C'], ['Z']])
  const a = await finish(tb, id, 'A')
  const b = await staff(tb, id, 'B')
  const t = await tb.task(id)
  const [stepB, stepC, stepZ] = ['B', 'C', 'Z'].map((n) => stepIdOf(t, n))
  const steps = [['no', {}], ['a null', { stepId: null }], ['an open', { stepId: stepC }], ['a done', { stepId: stepIdOf(t, 'A') }], ['an unknown', { stepId: MISSING_STEP }]]
  const allowed = [...steps.flatMap(([l, x]) => [[l + ' stepId, no order', x], [l + ' stepId, order false', { ...x, order: false }]]), ['an order without stepId', { order: true }], ['an order with stepId null', { order: true, stepId: null }]]
  await inputs(allowed, async (label, more) => {
    const out = await writesNothing(tb, () => workSession(tb, id, a.s, more))
    assert.deepEqual([out.ok, out.bindingId], [true, a.bindingId], json(out))
  })
  await inputs([['staffed by another session', stepB], ['open', stepC], ['pending', stepZ]], async (label, stepId) => refusedWith(await writesNothing(tb, () => order(tb, id, a.s, stepId)), BY_BOARD))
  assert.equal((await writesNothing(tb, () => order(tb, id, a.s, MISSING_STEP))).ok, false, 'an unknown step')
  await inputs([['another step', { stepId: stepC }], ['no step', {}]], async (label, more) => {
    refusedWith(await writesNothing(tb, () => workSession(tb, id, b.s, { ...more, order: false })), NOT_BOUND, FIELD.stepId)
    assert.equal((await writesNothing(tb, () => workSession(tb, id, b.s, { ...more, order: true }))).ok, false, 'an order')
  })
})
row(world, 'KS-ST-03', 'attach and rework', 'the attach of a kept session with an open step claims it (a new binding, no keptAt, staffed); two attaches racing for one open step staff it once (the other STEP_ALREADY_STAFFED); once every step is over, an order without stepId clears keptAt: the session works on the task again and counts, so its running takes the task out of awaiting_review', async (tb) => {
  const id = await taskWith(tb, 'attach kept', [['A'], ['B', 'C']])
  const a = await finish(tb, id, 'A')
  const other = await worker(tb)
  const open = await tb.task(id)
  const attached = await tb.attach(id, a.s, TARGET.a.targetId, stepIdOf(open, 'B'))
  assert.notEqual(attached.bindingId, a.bindingId, json(attached))
  assert.deepEqual((await activeOf(tb, a.s)).map((b) => [b.bindingId, b.stepId, b.keptAt]), [[attached.bindingId, stepIdOf(open, 'B'), undefined]])
  await handIn(tb, id, 'B')
  const raced = await Promise.all([a.s, other].map((s) => tb.tryAttach(id, s, TARGET.a.targetId, stepIdOf(open, 'C'))))
  assert.deepEqual(raced.map((out) => out.ok).sort(), [false, true], json(raced))
  const lost = raced.find((out) => !out.ok)
  const won = raced.find((out) => out.ok)
  assert.equal(lost.code, code.alreadyStaffed, json(raced))
  const staffedOnce = await tb.task(id)
  assert.deepEqual(stepsOf(staffedOnce).C.sessions, [won.bindingId], json(staffedOnce))
  await handIn(tb, id, 'C')
  const complete = await tb.task(id)
  assert.deepEqual([complete.procedure.complete, keptOf(complete).includes(a.s)], [true, true], 'precondition: every step is over')
  const [{ bindingId }] = await activeOf(tb, a.s)
  const back = await order(tb, id, a.s)
  assert.deepEqual([back.ok, back.stepId ?? null], [true, null], json(back))
  const [binding] = await activeOf(tb, a.s)
  assert.deepEqual([binding.bindingId, back.bindingId, binding.keptAt, workingOf(await tb.task(id))], [bindingId, bindingId, undefined, [a.s]], json(binding))
  await tb.ok(TOOL.update, statusChange(id, STATUS.awaitingReview))
  await setWorker(tb, a.s, { running: true })
  await tb.taskWhen(id, (t) => t.status === STATUS.inProgress, 'its running supersedes the review')
})
test('KS-ST-04 a stopped task: an order to a kept session is refused ' + TASK_STOPPED + ', and one that names a step is refused too, and changes nothing; a read and a stop still answer; a step redone meanwhile is given to it once the task is resumed', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, [['Left', 'Right'], ['Later']])
  const [left, session] = [w.step(id, 'Left').id, w.on(id, 'Left')]
  await w.handsIn(id, 'Left')
  const call = (more) => w.port().workSession({ taskId: id, targetId: STEP_TARGET.targetId, endpointEpoch: w.io.epoch, sessionId: session, ...more })
  accepted(await w.act(MANAGER.own, W1.action.stop, { taskId: id }))
  const before = json(w.doc())
  portRefused(await call({ order: true }), TASK_STOPPED)
  assert.equal((await call({ order: true, stepId: left })).ok, false)
  accepted(await call({}))
  accepted(await call({ order: false, stepId: left }))
  assert.equal(json(w.doc()), before, 'nothing changed')
  const sent = w.dsh.messages.length
  accepted(await w.managerStep(id, A.redo, { stepId: left }))
  await w.quiet()
  assert.deepEqual([w.on(id, 'Left'), w.dsh.messages.length], [undefined, sent], 'nothing is sent while it is stopped')
  accepted(await w.act(MANAGER.own, W1.action.resume, { taskId: id }))
  await w.quiet()
  assert.equal(w.on(id, 'Left'), session)
})

// ---------------------------------------------------------------- 5: a late verdict
/** [label, what happens while the judge of A's hand-in is held, the steps after it, the one with a session then, whether that is A's own]. */
const MOVES = Object.freeze([
  ['A was redone', (tb, id) => stepOk(tb, id, 'A', step.redo), { A: status.inProgress, B: status.pending }, 'A', true],
  ['the owner skipped A', (tb, id) => skip(tb, id, 'A'), { A: status.skipped, B: status.inProgress }, 'B', false],
])
row(world, 'KS-DT-05', 'late verdict', 'a step-judge verdict (done, redo) of a session\'s earlier run that answers after ' + MOVES.map(([l]) => l).join(' / ') + ' changes no step and stops nothing; the board goes on with what stands', async (tb) => {
  await setModel(tb, MODEL)
  const table = MOVES.flatMap(([label, ...rest]) => [JUDGE.verdict.done, JUDGE.verdict.redo].map((verdict) => [label + ', ' + verdict, verdict, ...rest]))
  await inputs(table, async (label, verdict, act, after, working, isOwn) => {
    const spec = [[stepOf('A', { autoJudge: JUDGE_FIXTURE.autoJudge(label) })], [stepOf('B', { autoJudge: JUDGE_FIXTURE.autoJudge(label) })], ['Z']]
    const id = await taskWith(tb, label, spec)
    const { s } = await staff(tb, id, 'A')
    await placed(tb, id, 'B')
    await tb.call('judgeAnswers', { answers: [reply(verdictOf(verdict, JUDGE_FIXTURE.note(label), verdict === JUDGE.verdict.redo ? keyOf('A') : undefined), { hold: true })] })
    await sessionReturn(tb, s)
    await requestsHeld(tb)
    let before
    let from
    try { await act(tb, id); before = await tb.task(id); from = await tb.call('coreBridgeCount') } finally { await tb.call('judgeRelease') }
    assert.equal((await onStep(tb, id, working)).s === s, isOwn, working + '\'s session')
    await tb.quiet()
    const t = await tb.task(id)
    assertStatuses(t, after)
    const standing = (task) => ['A', 'B'].map((n) => [stepsOf(task)[n].handed, stepsOf(task)[n].run])
    assert.deepEqual([standing(t), judgeLines(t), await sessionOps(tb, from)], [standing(before), [], []], json(t.procedure))
  })
})

// ---------------------------------------------------------------- 6: the task closes
/** [label, the close, its status]: every other way a procedure task ends (the owner's Accept: KS-UC-01, KS-DT-03). */
const CLOSES = Object.freeze([
  ['Fishball\'s drop', (tb, id) => tb.ok(TOOL.update, { id, status: STATUS.dropped })],
  ['the owner\'s Drop', async (tb, id) => { const r = await drop(tb, await ownerBodyOf(tb, id)); assert.equal(r.status, ROUTE.status.ok, r.text) }],
  ['a Project\'s deletion', async (tb, id) => {
    const { action } = PROJECT
    const projectId = (await tb.task(id)).project_id
    const { preview } = await tb.ok(TOOL.project, { action: action.delete, id: projectId })
    await tb.ok(TOOL.project, { action: action.delete, id: projectId, confirm_token: preview.confirm_token })
  }],
])
row(world, 'KS-DT-06', 'close', CLOSES.map(([l]) => l).join(' / ') + ' of a task with a kept and a working session stops then releases each once and leaves none on the card; with the kept one offline the close goes on (outcome failed where answered, its binding ended)', async (tb) => {
  await inputs(CLOSES.flatMap(([label, close]) => [[label, close, false], [label + ', offline', close, true]]), async (label, close, offline) => {
    const project = await tb.createProject(FIXTURE.name(label))
    const id = await tb.addOne(FIXTURE.title(label), { procedure: { name: FIXTURE.name(label), stages: [{ steps: [stepOf('A')] }, { steps: [stepOf('B')] }] } }, project.id)
    const [kept, atWork] = [await finish(tb, id, 'A'), await staff(tb, id, 'B')]
    assert.deepEqual(keptOf(await tb.task(id)), [kept.s], 'precondition')
    const from = await tb.call('coreBridgeCount')
    if (offline) await tb.call('coreTargets', { targets: [failed(TARGET.a)] })
    try { await close(tb, id) } finally { if (offline) await reconnect(tb) }
    const t = await tb.task(id)
    assert.deepEqual([t.status, t.sessions], [STATUS.dropped, []], json(t))
    for (const s of [kept, atWork]) {
      assert.ok((await tb.endedBinding(s.bindingId)).endedAt)
      const ops = await sessionOps(tb, from, s.s)
      if (offline) assert.ok(ops.filter((c) => c.op === STOP).length <= 1 && ops.every((c) => c.op === STOP), 'no release of an unreachable session: ' + json(ops))
      else assertStopThenRelease(ops, s.s)
    }
  })
})

// ---------------------------------------------------------------- 7: room on a target
/**
 * The spare sessions of the room rows, longest without work first: K1 (kept), P (a plain task's, reported), K2 (kept, then
 * given its step again and kept later than P's report); and those never released: `busy` (kept, running), `asks` (kept, waiting),
 * `onStep` (stopped on a step), `fresh` (a plain task's, attached and nothing done yet).
 */
async function crowd(tb, label) {
  // Earlier rows' sessions leave the target's list, so only a row's own page makes it crowded.
  tb.listed?.set(TARGET.a.targetId, [])
  const ids = {}
  const keptTask = async (name) => { ids[name] = await taskWith(tb, label + ' ' + name, FIX_SPEC); return finish(tb, ids[name], 'Develop') }
  const plain = async (name) => {
    ids[name] = await tb.addOne(FIXTURE.title(label + ' ' + name))
    const s = await worker(tb)
    return { s, bindingId: (await tb.attach(ids[name], s, TARGET.a.targetId)).bindingId }
  }
  const [k2, k1, busy, asks, fresh, p] = [await keptTask('K2'), await keptTask('K1'), await keptTask('busy'), await keptTask('asks'), await plain('fresh'), await plain('P')]
  await sessionReturn(tb, p.s)
  await tb.taskWhen(ids.P, (t) => sessionOf(t, p.s)?.lastReport !== undefined, 'precondition: P reported')
  await stepOk(tb, ids.K2, 'Develop', step.redo)
  const used = await handIn(tb, ids.K2, 'Develop')
  assert.equal(used.s, k2.s, 'precondition: the same session again')
  await staff(tb, ids.K1, 'Test')
  const still = await stops(tb, ids.K1, 'Test')
  await putIn(tb, ids.busy, busy.s, running)
  await putIn(tb, ids.asks, asks.s, waiting)
  return { ids, spare: [{ ...k1, on: ids.K1 }, { ...p, on: ids.P }, { s: k2.s, bindingId: used.bindingId, on: ids.K2 }], never: [busy, asks, still, fresh] }
}
/** Attaches one more session once target a lists exactly `count` sessions (itself and `keep` among them); answers the released ids. */
async function attachAt(tb, count, keep, act) {
  const newcomer = await worker(tb)
  const id = await tb.addOne(FIXTURE.title('newcomer ' + count))
  const page = await listPage(tb, count, [...keep, newcomer])
  try {
    await tb.quiet()
    const from = await tb.call('coreBridgeCount')
    await tb.attach(id, newcomer, TARGET.a.targetId)
    return await act({ newcomer, released: async () => { await tb.quiet(); return (await sessionOps(tb, from)).map((c) => [c.op, c.args.sessionId]) } })
  } finally { await page.restore() }
}
for (const [count, expected] of [[ROOM - 1, 0], [ROOM, 1], [ROOM + 1, 2], [PAGE - 1, 3]]) {
  row(world, 'KS-BVA-01', count + ' managed sessions', 'an attach on a target whose list holds ' + count + ' sessions releases ' + (expected === 3 ? 'all three spare ones and no more' : expected) + ', longest without work first (a kept session, a plain task\'s that reported, one kept again later), each binding ended released; never one on a step, running, waiting, just attached or without any work yet, nor the newcomer', async (tb) => {
    const { spare, never } = await crowd(tb, 'room ' + count)
    const out = spare.slice(0, expected)
    await attachAt(tb, count, [...spare, ...never].map((x) => x.s), async ({ newcomer, released }) => {
      assert.deepEqual(await released(), out.map((x) => [RELEASE, x.s]))
      for (const x of out) {
        assert.equal((await tb.endedBinding(x.bindingId)).endReason, RELEASED)
        assert.equal(sessionOf(await tb.task(x.on), x.s), undefined, 'off its card')
      }
      for (const x of [...spare.slice(expected), ...never]) assert.equal((await bindingOf(tb, x.bindingId)).endedAt, null, 'still on its task: ' + x.s)
      assert.equal((await activeOf(tb, newcomer)).length, 1)
    })
  })
}
row(world, 'KS-ST-05', 'room, order and unseen', 'the binding ends (released) before session_release is sent; on a full page of ' + PAGE + ' a kept session the page leaves out (its state unknown) is not released, the listed spare ones are', async (tb) => {
  const { spare: [first, second, third], never } = await crowd(tb, 'room order')
  await tb.call('coreSessionOps', { sessionId: first.s, answers: { [RELEASE]: ANSWER.hold } })
  await attachAt(tb, ROOM, [first, second, third, ...never].map((x) => x.s), async () => {
    assert.ok(await until(async () => (await tb.call('coreSessionOpsHeld')) > 0, WAIT.untilMs, WAIT.pollMs), 'the release is sent')
    const binding = await bindingOf(tb, first.bindingId)
    assert.deepEqual([binding.endedAt === null, binding.endReason], [false, RELEASED], 'ended before its release: ' + json(binding))
    await tb.call('coreSessionOpsRelease')
  })
  // Held: once a release leaves the page with a free place, the list is complete and an absent session is known to be gone.
  await tb.call('coreSessionOps', { sessionId: third.s, answers: { [RELEASE]: ANSWER.hold } })
  await attachAt(tb, PAGE, [third, ...never].map((x) => x.s), async ({ released }) => {
    assert.equal(sessionOf(await tb.task(second.on), second.s)?.state, unknown, 'precondition: unseen')
    assert.deepEqual(await released(), [[RELEASE, third.s]])
    assert.equal((await bindingOf(tb, second.bindingId)).endedAt, null, 'the unseen one stays')
    await tb.call('coreSessionOpsRelease')
  })
})

// ---------------------------------------------------------------- 1, 6: a restart halfway
/** How many times the board finds the target still connecting. */
const LATE_POLLS = 3
const clone = (value) => JSON.parse(JSON.stringify(value))
const opsOf = (w) => w.core.calls.bridge.filter((c) => FAKE_CORE.sessionOps.includes(c.op)).map((c) => [c.op, c.args.sessionId])
const countOf = (ops, op, s) => ops.filter(([o, id]) => o === op && id === s).length
/**
 * Runs `close` on a task whose first step's session is kept and second step's works, recording the board at every commit with
 * the session ops sent by then: each is a place where a crash can leave the board. Answers {id, kept, atWork, points}.
 */
async function crashPoints(t, label, close) {
  const w = await openL09(t, { state: createCoreState() })
  const id = await w.add(L09.title(label), { procedure: { name: L09.title(label), stages: [{ steps: [{ name: 'A' }] }, { steps: [{ name: 'B' }] }, { steps: [{ name: 'Z' }] }] } })
  await w.bindTask(id, L09.taskSession(label))
  const stepId = (name) => stepIdOf(w.view(id), name)
  /** Step `name`'s session hands it in, as its return is committed (updater.js); the board ends the step once it goes on (`w.service.settle`). */
  const handsIn = (name) => w.store.change((doc) => ({ doc: afterStop(doc, { taskId: id, stepId: stepId(name) }, (item) => returned(item, { outcome: FAKE_CORE.outcome.completed, text: reportOf(name) }, w.now())) }))
  const goesOn = async () => { w.service.settle(); await w.settle() }
  const [kept, atWork] = [L09.worker(label + '-kept'), L09.worker(label + '-work')]
  await w.attach(id, kept, { stepId: stepId('A') })
  await handsIn('A')
  await goesOn()
  await w.attach(id, atWork, { stepId: stepId('B') })
  assert.deepEqual([keptOf(w.view(id)), workingOf(w.view(id))], [[kept], [atWork]], 'precondition')
  const skip = opsOf(w).length
  const points = [{ doc: clone(w.doc()), ops: [] }]
  const off = w.store.onChange((doc) => points.push({ doc: clone(doc), ops: opsOf(w).slice(skip) }))
  const out = await close(w, id, { handsIn, goesOn })
  assert.equal(out?.ok ?? true, true, json(out))
  await w.settle()
  off?.()
  points.push({ doc: clone(w.doc()), ops: opsOf(w).slice(skip) })
  w.dispose()
  return { id, kept, atWork, points }
}
/** Restarts at `point` twice, recovering each time; answers the last world and every op of the crashed and restarted boards. */
async function restarted(t, point) {
  let { doc, ops } = point
  let w
  for (let boot = 0; boot < 2; boot += 1) {
    w = await openL09(t, { doc, state: createCoreState() })
    await w.recoverClose()
    w.service.settle()
    await w.settle()
    await w.tick()
    ops = [...ops, ...opsOf(w)]
    doc = clone(w.doc())
    if (boot === 0) w.dispose()
  }
  return { w, ops }
}
test('KS-RS-01 a restart at any commit from a step\'s hand-in to its end (the second step, one session kept before): nothing is released, the step is done with its session kept, or as before with its session on it where the hand-in was not written yet; the earlier kept session is never touched and no close stays unfinished', async (t) => {
  const f = await crashPoints(t, 'step', async (w, id, { handsIn, goesOn }) => { await handsIn('B'); await goesOn() })
  assert.ok(f.points.some(({ doc }) => doc.closing), 'precondition: a crash inside the close is among the points')
  for (const [i, point] of f.points.entries()) {
    const { w, ops } = await restarted(t, point)
    const where = 'commit ' + i + ': ' + json(ops)
    const view = w.view(f.id)
    const isHandedIn = i > 0
    assert.equal(stepsOf(view).B.status, isHandedIn ? status.done : status.inProgress, where)
    assert.deepEqual([countOf(ops, RELEASE, f.kept), countOf(ops, RELEASE, f.atWork), countOf(ops, STOP, f.kept)], [0, 0, 0], where)
    assert.deepEqual([keptOf(view), workingOf(view)], isHandedIn ? [[f.kept, f.atWork], []] : [[f.kept], [f.atWork]], where)
    assert.equal(w.doc().closing ?? null, null, where)
    w.dispose()
  }
  assert.deepEqual(stepsOf(openView(f.points.at(-1), f.id)).B.status, status.done, 'the last point is the finished close')
})
/** The stored procedure task of a crash point, in the view's shape the step readers take. */
const openView = ({ doc }, id) => doc.tasks.find((task) => task.id === id)
test('KS-RS-02 a restart at any commit of a whole-task close (the owner\'s Drop) with a kept and a working session: recovery finishes it once: dropped, no session left, each session released exactly once over the crashed and the restarted boards, a further restart does nothing', async (t) => {
  const f = await crashPoints(t, 'whole', (w, id) => w.drop(id))
  const inside = f.points.filter(({ doc }) => doc.closing)
  assert.ok(inside.length >= 2, 'precondition: several crashes inside the close')
  for (const [i, point] of inside.entries()) {
    const { w, ops } = await restarted(t, point)
    const where = 'commit ' + i + ' ' + json(point.doc.closing) + ': ' + json(ops)
    assert.deepEqual([w.task(f.id).status, w.view(f.id).sessions, w.doc().closing ?? null], [STATUS.dropped, [], null], where)
    for (const s of [f.kept, f.atWork]) assert.equal(countOf(ops, RELEASE, s), 1, s + ' released once, ' + where)
    w.dispose()
  }
})
test('KS-RS-03 a restart whose target connects only a while after the board starts: the recovery of a whole-task close waits for it, so no session is left unreleased', async (t) => {
  const f = await crashPoints(t, 'late', (w, id) => w.drop(id))
  const point = f.points.find(({ doc }) => doc.closing)
  let polls = 0
  const w = await openL09(t, { doc: point.doc, state: createCoreState(), options: { bridge: { connected: () => (polls += 1) > LATE_POLLS } } })
  await w.recoverClose()
  await w.tick()
  const ops = opsOf(w)
  assert.deepEqual([w.task(f.id).status, w.view(f.id).sessions, w.doc().closing ?? null], [STATUS.dropped, [], null], json(ops))
  for (const s of [f.kept, f.atWork]) assert.deepEqual([countOf(ops, STOP, s), countOf(ops, RELEASE, s)], [1, 1], json(ops))
  w.dispose()
})
