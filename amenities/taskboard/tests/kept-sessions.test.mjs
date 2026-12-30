// Kept sessions (the owner, 2026-12-30; dsh-fishball/docs/plugins/fishball-taskboard.md §3.1 "Kept sessions" and "Room on a
// target"): the end of a procedure step stops its sessions and releases none; each stays on the task, on no step, until the
// task closes, is counted idle by the board whatever its DSH reports, and takes its next step by a message naming it; an
// attach on a target with 90 managed sessions or more releases those longest without work. Written from the requirement only.
// The ordinary done / skip / redo / Approve / judge ends are procedure-flow and step-judge; here: the failures, the reuse, the
// closes, the limit and restarts. Techniques: state transitions, decision tables, equivalence classes, boundary values (89/90/91/100).
// KS-RS-* run the board's real store and service in memory (l09/world.mjs), the rest the booted system world.
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { until } from 'fishball-test-helpers/wait'
import { AUTHORED, FAKE_CORE, FIXTURE, JUDGE, JUDGE_FIXTURE, MODEL, OWNER, PROCEDURE, PROJECT, ROUTE, SESSION_STATE, STATUS, TARGET, TOOL, WAIT } from './system/constants.mjs'
import { inputs, listPage, refusedWith, row, sessionOf, setWorker, statusChange, worker } from './system/cases.mjs'
import { judgeLines, keyOf, reply, sessionReturn, setModel, verdictOf } from './system/judge.mjs'
import { approve, approveBodyOf, assertStopThenRelease, assertStoppedAndKept, bodyOf as ownerBodyOf, drop, ensureTaskSession, keptOf, reopen, reopenBodyOf, sessionOps, workingOf } from './system/owner.mjs'
import { STEP_REVIEW, assertStatuses, assertStepEntry, finish, inReview, reviewStep, staff, stepAct, stepIdOf, stepOf, stepOk, stepsOf, taskWith } from './system/procedures.mjs'
import { connected, failed, json, sharedWorld } from './system/world.mjs'
import { L09, createCoreState, openL09 } from './l09/world.mjs'
import { P as MANAGER, W1, accepted, fixture, refused as portRefused, T1, TARGET as PS1_TARGET, procedureTask as ps1Procedure, world as ps1World } from './ps1-worker/world.mjs'

const world = sharedWorld('tb-kept-sessions', { extension: path.join(import.meta.dirname, 'kept-sessions', 'ext.mjs') })
const { code, status, step } = PROCEDURE
const { sessionStop: STOP, sessionRelease: RELEASE, opAnswer: ANSWER } = FAKE_CORE
const { idle, running, waiting, unknown } = SESSION_STATE
/** The requirement's words. */
const NOTICE = 'ended; its sessions were stopped and stay on the task, except:'
const NOT_BOUND = 'WORK_SESSION_NOT_BOUND'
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
/** [label, spec, the end of step A given its staffed session, the step's status after it]. */
const ENDS = Object.freeze([
  ['done', [['A'], ['Z']], (tb, id) => stepAct(tb, id, 'A', step.done), status.done],
  ['skip', [['A'], ['Z']], (tb, id) => stepAct(tb, id, 'A', step.skip), status.skipped],
  ['redo', [['A'], ['Z']], (tb, id) => stepAct(tb, id, 'A', step.redo), status.inProgress],
  ['the owner\'s Approve', [[reviewStep('A')], ['Z']], async (tb, id) => {
    await stepOk(tb, id, 'A', step.done, STEP_REVIEW)
    const t = await tb.task(id)
    return (await approve(tb, { taskId: id, expectedVersion: t.version, reviewId: stepsOf(t).A.review_record.id })).json
  }, status.done],
  ...[['the judge\'s done', JUDGE.verdict.done, status.done], ['the judge\'s redo', JUDGE.verdict.redo, status.inProgress]].map(([label, verdict, after]) => [
    label, [[stepOf('A', { autoJudge: JUDGE_FIXTURE.autoJudge(label) })], ['Z']], async (tb, id, s) => {
      await setModel(tb, MODEL)
      await tb.call('judgeAnswers', { answers: [reply(verdictOf(verdict, JUDGE_FIXTURE.note(label), verdict === JUDGE.verdict.redo ? keyOf('A') : undefined))] })
      await sessionReturn(tb, s)
      await tb.taskWhen(id, (t) => judgeLines(t).length > 0, 'the verdict applied')
      return undefined
    }, after]),
])
row(world, 'KS-DT-01', 'unstopped', 'each end of a step (' + ENDS.map(([l]) => l).join(' / ') + ') whose session_stop is refused or throws: the step ends all the same, the session stays on the task on no step, kept (outcome unstopped where the end answers), no session_release, and one non-waking notice "…' + NOTICE + '" names it', async (tb) => {
  const table = ENDS.flatMap(([label, ...rest]) => [ANSWER.refuse, ANSWER.throw].map((answer) => [label + ', stop ' + answer, answer, ...rest]))
  await inputs(table, async (label, answer, spec, end, after) => {
    const id = await taskWith(tb, label, spec)
    const { s, bindingId } = await staff(tb, id, 'A')
    await tb.call('coreSessionOps', { sessionId: s, answers: { [STOP]: answer } })
    await tb.quiet()
    const [from, mark] = [await tb.call('coreBridgeCount'), await tb.noticeMark()]
    const out = await end(tb, id, s)
    if (out !== undefined) assert.deepEqual((out.sessions ?? []).map((x) => [x.sessionId, x.bindingId, x.outcome]), [[s, bindingId, OWNER.outcome.unstopped]], json(out))
    await tb.quiet()
    const t = await tb.task(id)
    assert.deepEqual([stepsOf(t).A.status, stepsOf(t).A.sessions, keptOf(t), workingOf(t)], [after, [], [s], []], json(t))
    await assertStoppedAndKept(tb, from, s, bindingId)
    const told = (await tb.noticesOf(id, mark)).filter((n) => n.text.includes(NOTICE))
    assert.deepEqual(told.map((n) => [n.wake, n.text.includes(s)]), [[false, true]], 'one notice naming it: ' + json(await tb.noticesOf(id, mark)))
  })
})
row(world, 'KS-ST-01', 'overtaken and untold', 'a step done whose sessions all stop queues no notice; a step done with an expectedVersion the task passes while the stop is in flight is refused stale: the session stays on its step (not kept), stopped once and never released', async (tb) => {
  const id = await taskWith(tb, 'overtaken', [['A'], ['B']])
  await tb.quiet()
  const mark = await tb.noticeMark()
  const first = await finish(tb, id, 'A')
  await tb.quiet()
  assert.deepEqual((await tb.noticesOf(id, mark)).filter((n) => n.text.includes(first.s) && !n.wake).map((n) => n.text), [], 'a stopped session needs no notice')
  const { s, bindingId } = await staff(tb, id, 'B')
  await tb.call('coreSessionOps', { sessionId: s, answers: { [STOP]: ANSWER.hold } })
  const from = await tb.call('coreBridgeCount')
  const ending = stepAct(tb, id, 'B', step.done, { expectedVersion: (await tb.task(id)).version })
  assert.ok(await until(async () => (await tb.call('coreSessionOpsHeld')) > 0, WAIT.untilMs, WAIT.pollMs), 'precondition: the stop is in flight')
  try { await tb.ok(TOOL.update, { id, note: 'fbtest changed meanwhile' }) } finally { await tb.call('coreSessionOpsRelease') }
  refusedWith(await ending, code.stale)
  await tb.quiet()
  const [t, binding] = [await tb.task(id), await bindingOf(tb, bindingId)]
  assert.deepEqual([stepsOf(t).B.status, stepsOf(t).B.sessions, sessionOf(t, s)?.kept, keptOf(t)], [status.inProgress, [bindingId], undefined, [first.s]], json(t))
  assert.deepEqual([binding.stepId, binding.keptAt, binding.endedAt], [stepIdOf(t, 'B'), undefined, null], json(binding))
  assert.deepEqual((await sessionOps(tb, from)).map((c) => [c.op, c.args.sessionId]), [[STOP, s]])
})

// ---------------------------------------------------------------- 3, 4, 6: the owner's example, from the fix to the end of the task
row(world, 'KS-UC-01', 'fix and retest', 'Develop done, Test fails, Develop redone: a message to the developer session with Develop\'s stepId puts it back on that step under a new binding without keptAt or lastReport (staffed, in the workers\' history); Develop done again; Test is retested in a new session while the developer\'s and the first tester\'s stay on the card; the owner\'s Accept of the task stops and releases all three; reopened, the task starts with no session', async (tb) => {
  const id = await taskWith(tb, 'fix', FIX_SPEC)
  await ensureTaskSession(tb, id)
  const dev = await staff(tb, id, 'Develop')
  await sessionReturn(tb, dev.s)
  await tb.taskWhen(id, (t) => sessionOf(t, dev.s)?.lastReport !== undefined, 'precondition: the developer reported')
  await stepOk(tb, id, 'Develop', step.done)
  const tester = await staff(tb, id, 'Test')
  await stepOk(tb, id, 'Develop', step.redo, { note: 'fbtest the test failed' })
  const redone = await tb.task(id)
  assertStatuses(redone, { Develop: status.inProgress, Test: status.pending })
  assert.deepEqual([stepsOf(redone).Develop.sessions, keptOf(redone)], [[], [dev.s, tester.s]])
  const develop = stepIdOf(redone, 'Develop')
  const out = await order(tb, id, dev.s, develop)
  assert.deepEqual([out.ok, out.stepId, typeof out.bindingId, out.bindingId === dev.bindingId], [true, develop, 'string', false], json(out))
  const [binding, ...others] = await activeOf(tb, dev.s)
  assert.deepEqual([others, binding.bindingId, binding.stepId, binding.keptAt, binding.lastReport], [[], out.bindingId, develop, undefined, undefined], json(binding))
  const fixing = await tb.task(id)
  assert.deepEqual([fixing.status, stepsOf(fixing).Develop.status, stepsOf(fixing).Develop.sessions, stepsOf(fixing).Develop.workers.includes(dev.s), workingOf(fixing), keptOf(fixing), sessionOf(fixing, dev.s).lastReport],
    [STATUS.inProgress, status.inProgress, [out.bindingId], true, [dev.s], [tester.s], undefined], json(fixing))
  await stepOk(tb, id, 'Develop', step.done)
  const retester = await staff(tb, id, 'Test')
  const retest = await tb.task(id)
  assert.deepEqual([stepsOf(retest).Test.sessions, workingOf(retest), keptOf(retest).sort()], [[retester.bindingId], [retester.s], [dev.s, tester.s].sort()], json(retest))
  await stepOk(tb, id, 'Test', step.done, { review: AUTHORED.review })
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
row(world, 'KS-DT-02', 'counted idle', 'a kept session that its DSH shows ' + STATES.join(' / ') + ': the card shows that state and kept; an in_progress task and its open step stay as they are, the open step is still followed up at the next stop (not held), and the kept session going idle again wakes nothing by itself', async (tb) => {
  await inputs(STATES.map((s) => [s]), async (state) => {
    const id = await taskWith(tb, 'counted ' + state, FIX_SPEC)
    const { s } = await finish(tb, id, 'Develop')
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
    await stepOk(tb, id, 'R', step.done, STEP_REVIEW)
    await tb.quiet()
    const t = await tb.task(id)
    assert.deepEqual([t.status, stepsOf(t).R.status, sessionOf(t, s)?.kept], [STATUS.awaitingReview, status.awaitingReview, true], json(t))
    assert.equal((await approve(tb, { taskId: id, expectedVersion: t.version, reviewId: stepsOf(t).R.review_record.id })).status, ROUTE.status.ok)
    assert.deepEqual(keptOf(await tb.task(id)), [s, r.s])
    // The whole task: submitted while the kept session is in `state`, and accepted.
    const whole = await taskWith(tb, 'task review ' + state, [['A']])
    await ensureTaskSession(tb, whole)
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
  const { s } = await finish(tb, id, 'A', { review: AUTHORED.review })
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
row(world, 'KS-DT-04', 'port, other calls', 'on a kept session while the procedure runs: a read or stop (order absent or false) with no, any or an unknown stepId, and an order without stepId (absent, null), answer {ok, its bindingId} and write nothing; an order naming a step staffed by another session is STEP_ALREADY_STAFFED, a pending step STEP_NOT_OPEN, an unknown one STEP_NOT_FOUND, nothing changed; a session still on a step refuses another step and none (' + NOT_BOUND + ' on stepId)', async (tb) => {
  const id = await taskWith(tb, 'port', [['A'], ['B', 'C'], ['Z']])
  const a = await finish(tb, id, 'A')
  const b = await staff(tb, id, 'B', { running: true })
  const t = await tb.task(id)
  const [stepB, stepC, stepZ] = ['B', 'C', 'Z'].map((n) => stepIdOf(t, n))
  const steps = [['no', {}], ['a null', { stepId: null }], ['an open', { stepId: stepC }], ['a done', { stepId: stepIdOf(t, 'A') }], ['an unknown', { stepId: MISSING_STEP }]]
  const allowed = [...steps.flatMap(([l, x]) => [[l + ' stepId, no order', x], [l + ' stepId, order false', { ...x, order: false }]]), ['an order without stepId', { order: true }], ['an order with stepId null', { order: true, stepId: null }]]
  await inputs(allowed, async (label, more) => {
    const out = await writesNothing(tb, () => workSession(tb, id, a.s, more))
    assert.deepEqual([out.ok, out.bindingId], [true, a.bindingId], json(out))
  })
  await inputs([
    ['staffed by another session', stepB, code.alreadyStaffed], ['pending', stepZ, code.stepNotOpen], ['unknown', MISSING_STEP, code.stepNotFound],
  ], async (label, stepId, expected) => refusedWith(await writesNothing(tb, () => order(tb, id, a.s, stepId)), expected))
  await inputs([true, false].flatMap((isOrder) => [['another step, order ' + isOrder, { order: isOrder, stepId: stepC }], ['no step, order ' + isOrder, { order: isOrder }]]), async (label, more) => {
    refusedWith(await writesNothing(tb, () => workSession(tb, id, b.s, more)), NOT_BOUND, FIELD.stepId)
  })
})
row(world, 'KS-ST-03', 'attach and rework', 'taskboard_attach of a kept session with an open step claims it as the message does (a new binding, no keptAt, staffed); two orders racing for one open step staff it once (the other STEP_ALREADY_STAFFED); once every step is done, an order without stepId clears keptAt: the session works on the task again and counts, so its running takes the task out of awaiting_review', async (tb) => {
  const id = await taskWith(tb, 'attach kept', [['A'], ['B', 'C']])
  const a = await finish(tb, id, 'A')
  const stepB = stepIdOf(await tb.task(id), 'B')
  const attached = await tb.ok(TOOL.attach, { taskId: id, sessionId: a.s, target: TARGET.a.targetId, stepId: stepB })
  assert.deepEqual([attached.stepId, attached.bindingId === a.bindingId], [stepB, false], json(attached))
  assert.deepEqual((await activeOf(tb, a.s)).map((b) => [b.bindingId, b.stepId, b.keptAt]), [[attached.bindingId, stepB, undefined]])
  await stepOk(tb, id, 'B', step.done)
  await stepOk(tb, id, 'A', step.redo)
  const again = await finish(tb, id, 'A')
  const open = await tb.task(id)
  assert.deepEqual(keptOf(open), [a.s, again.s])
  const raced = await Promise.all([a.s, again.s].map((s) => order(tb, id, s, stepIdOf(open, 'B'))))
  assert.deepEqual([raced[0].ok, raced[1].ok, raced[1].code], [true, false, code.alreadyStaffed], json(raced))
  const staffedOnce = await tb.task(id)
  assert.deepEqual([stepsOf(staffedOnce).B.sessions, keptOf(staffedOnce), workingOf(staffedOnce)], [[raced[0].bindingId], [again.s], [a.s]])
  await stepOk(tb, id, 'B', step.done)
  await stepOk(tb, id, 'C', step.skip, {})
  const complete = await tb.task(id)
  assert.equal(complete.procedure.complete, true, 'precondition: every step is over')
  const [{ bindingId }] = await activeOf(tb, a.s)
  const back = await order(tb, id, a.s)
  assert.deepEqual([back.ok, back.stepId ?? null], [true, null], json(back))
  const [binding] = await activeOf(tb, a.s)
  assert.deepEqual([binding.bindingId, back.bindingId, binding.keptAt, workingOf(await tb.task(id)), keptOf(await tb.task(id))], [bindingId, bindingId, undefined, [a.s], [again.s]], json(binding))
  await tb.ok(TOOL.update, statusChange(id, STATUS.awaitingReview))
  await setWorker(tb, a.s, { running: true })
  await tb.taskWhen(id, (t) => t.status === STATUS.inProgress, 'its running supersedes the review')
})
test('KS-ST-04 a stopped task: an order to a kept session is refused TASK_STOPPED with and without a step and changes nothing; a read and a stop still answer; after resume the order takes the step', async (t) => {
  const w = await ps1World(t, { doc: fixture({ led: [T1.own] }) })
  const { id, left, workers } = await ps1Procedure(w)
  accepted(await w.manage(MANAGER.own, TOOL.step, { taskId: id, stepId: left, action: step.done }))
  accepted(await w.manage(MANAGER.own, TOOL.step, { taskId: id, stepId: left, action: step.redo }))
  const args = { taskId: id, targetId: PS1_TARGET.targetId, endpointEpoch: PS1_TARGET.endpointEpoch, sessionId: workers.left }
  const call = (more) => w.port().workSession({ ...args, ...more })
  accepted(await w.act(MANAGER.own, W1.action.stop, { taskId: id }))
  const before = json(w.doc())
  for (const stepId of [left, undefined]) portRefused(await call({ order: true, stepId }), TASK_STOPPED)
  accepted(await call({}))
  accepted(await call({ order: false, stepId: left }))
  assert.equal(json(w.doc()), before, 'nothing changed')
  accepted(await w.act(MANAGER.own, W1.action.resume, { taskId: id }))
  assert.equal(accepted(await call({ order: true, stepId: left })).stepId, left)
})

// ---------------------------------------------------------------- 5: a late verdict
/** [label, spec, what happens while the judge of A's return is held, the steps after it]. */
const MOVES = Object.freeze([
  ['A redone', async (tb, id) => { await stepOk(tb, id, 'A', step.redo) }, { A: status.inProgress, B: status.pending }],
  ['A redone and given back to the same session', async (tb, id, s) => {
    await stepOk(tb, id, 'A', step.redo)
    assert.equal((await order(tb, id, s, stepIdOf(await tb.task(id), 'A'))).ok, true, 'precondition: back on A')
  }, { A: status.inProgress, B: status.pending }],
  ['A done and the session moved to B', async (tb, id, s) => {
    await stepOk(tb, id, 'A', step.done)
    assert.equal((await order(tb, id, s, stepIdOf(await tb.task(id), 'B'))).ok, true, 'precondition: on B')
  }, { A: status.done, B: status.inProgress }],
])
row(world, 'KS-DT-05', 'late verdict', 'a step-judge verdict (done, redo) of a session\'s earlier step that answers after ' + MOVES.map(([l]) => l).join(' / ') + ' changes no step, leaves no handoff and stops nothing', async (tb) => {
  await setModel(tb, MODEL)
  const table = MOVES.flatMap(([label, ...rest]) => [JUDGE.verdict.done, JUDGE.verdict.redo].map((verdict) => [label + ', ' + verdict, verdict, ...rest]))
  await inputs(table, async (label, verdict, act, after) => {
    const spec = [[stepOf('A', { autoJudge: JUDGE_FIXTURE.autoJudge(label) })], [stepOf('B', { autoJudge: JUDGE_FIXTURE.autoJudge(label) })], ['Z']]
    const id = await taskWith(tb, label, spec)
    const { s } = await staff(tb, id, 'A')
    await tb.call('judgeAnswers', { answers: [reply(verdictOf(verdict, JUDGE_FIXTURE.note(label), verdict === JUDGE.verdict.redo ? keyOf('A') : undefined), { hold: true })] })
    const returned = sessionReturn(tb, s)
    assert.ok(await until(async () => (await tb.call('judgeHeld')) > 0, WAIT.untilMs, WAIT.pollMs), 'precondition: the request is in flight')
    let before
    let from
    try { await act(tb, id, s); before = await tb.task(id); from = await tb.call('coreBridgeCount') } finally { await tb.call('judgeRelease'); await returned }
    await tb.quiet()
    const t = await tb.task(id)
    assertStatuses(t, after)
    for (const n of ['A', 'B']) assert.deepEqual([stepsOf(t)[n].handoff ?? null, stepsOf(t)[n].sessions, stepsOf(t)[n].run], [null, stepsOf(before)[n].sessions, stepsOf(before)[n].run], n + ': ' + json(stepsOf(t)[n]))
    assert.deepEqual([judgeLines(t), await sessionOps(tb, from)], [[], []])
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
    const [kept, atWork] = [await finish(tb, id, 'A'), await staff(tb, id, 'B', { running: true })]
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
 * used again and kept later than P's report); and those never released: `busy` (kept, running), `asks` (kept, waiting),
 * `onStep` (idle on a step), `fresh` (a plain task's, attached and nothing done yet).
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
  const used = await order(tb, ids.K2, k2.s, stepIdOf(await tb.task(ids.K2), 'Test'))
  assert.equal(used.ok, true, json(used))
  await stepOk(tb, ids.K2, 'Test', step.done)
  const onStep = await staff(tb, ids.K1, 'Test')
  await putIn(tb, ids.busy, busy.s, running)
  await putIn(tb, ids.asks, asks.s, waiting)
  return { ids, spare: [{ ...k1, on: ids.K1 }, { ...p, on: ids.P }, { s: k2.s, bindingId: used.bindingId, on: ids.K2 }], never: [busy, asks, onStep, fresh] }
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
  const [kept, atWork] = [L09.worker(label + '-kept'), L09.worker(label + '-work')]
  await w.attach(id, kept, { stepId: stepId('A') })
  assert.equal((await w.step({ taskId: id, stepId: stepId('A'), action: step.done }))?.ok, true, 'precondition: A done')
  await w.attach(id, atWork, { stepId: stepId('B') })
  assert.deepEqual([keptOf(w.view(id)), workingOf(w.view(id))], [[kept], [atWork]], 'precondition')
  const skip = opsOf(w).length
  const points = [{ doc: clone(w.doc()), ops: [] }]
  const off = w.store.onChange((doc) => points.push({ doc: clone(doc), ops: opsOf(w).slice(skip) }))
  const out = await close(w, id, stepId)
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
    await w.tick()
    ops = [...ops, ...opsOf(w)]
    doc = clone(w.doc())
    if (boot === 0) w.dispose()
  }
  return { w, ops }
}
test('KS-RS-01 a restart at any commit of a step\'s close (done of the second step, one session kept before): nothing is released, the step is done with its session kept, or still open with its session on it; the earlier kept session is never touched and no close stays unfinished', async (t) => {
  const f = await crashPoints(t, 'step', (w, id, stepId) => w.step({ taskId: id, stepId: stepId('B'), action: step.done }))
  assert.ok(f.points.some(({ doc }) => doc.closing), 'precondition: a crash inside the close is among the points')
  for (const [i, point] of f.points.entries()) {
    const { w, ops } = await restarted(t, point)
    const where = 'commit ' + i + ': ' + json(ops)
    const view = w.view(f.id)
    const ended = stepsOf(view).B.status === status.done
    assert.deepEqual([countOf(ops, RELEASE, f.kept), countOf(ops, RELEASE, f.atWork), countOf(ops, STOP, f.kept)], [0, 0, 0], where)
    assert.deepEqual([keptOf(view), workingOf(view)], ended ? [[f.kept, f.atWork], []] : [[f.kept], [f.atWork]], where)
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
