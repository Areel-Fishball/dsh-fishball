// Procedure steps as task-like units (the owner, m06828–m06870; docs/design/taskboard-procedure §0; TBPS-*): the task's
// status derived from its current steps, step blocks and their resolved hooks, the persistent wake of a step nobody can staff yet (the
// owner's correction of 2026-12-06: no wake limit, never blocked by the host), a quiet procedure task created blocked (v4:
// its procedure unopened), and the owner's decisions per review id (step and final). v4 §4: steps have no todo; an opened
// step whose place nobody said is in_progress with no session (DESIGN §53.1), written "unstaffed" here.
// Step review / Drop / Reopen / PROCEDURE_INCOMPLETE: procedure-flow; the parallel wakes: procedure-parallel.
import assert from 'node:assert/strict'
import { until } from 'fishball-test-helpers/wait'
import { AUTHORED, FAKE_CORE, PROCEDURE, ROUTE, SESSION_STATE, STATUS, TOOL, WAIT } from './system/constants.mjs'
import { inputs, refusedWith, row, setWorker, statusChange } from './system/cases.mjs'
import { approve } from './system/owner.mjs'
import {
  assertStatuses, assertStepEntry, finish, handIn, inReview, reviewStep, skip, staff, staffedBefore, startedTask, stepIdOf, stepOk,
  stepsOf, stops, taskWith, wokenWith,
} from './system/procedures.mjs'
import { stateIs } from './system/waiting.mjs'
import { json, sharedWorld } from './system/world.mjs'

const world = sharedWorld('tb-procedure-steps')
const { status, step } = PROCEDURE
/** Test data: [Prep] → [A ‖ B] → [Z]; the parallel stage is stage index 1. */
const STAGE = 1
const specOf = (a = 'A', b = 'B') => [['Prep'], [a, b], ['Z']]
/** §0 step block: the task's → blocked evidence (a reason and a hook) on one step, whose session has stopped. */
const blockStep = (tb, id, name, block = AUTHORED.block) => stepOk(tb, id, name, step.block, { block })
// Harness: a time hook that resolves a little after it is set.
const SOON_MS = 3_000
/** Test data: a question to the owner that a step waits for, and the panel that shows it. */
const QUESTION = Object.freeze({ kind: 'userFeedback', question: Object.freeze({ question: 'fbtest which one?', options: [{ label: 'fbtest this' }, { label: 'fbtest that' }] }) })
const FEEDBACK = 'fishball-taskboard:feedback'

/** v4: a row's step left as the stage opened it: in_progress with no session. */
const UNSTAFFED = 'unstaffed'
/** The status a row's step reads (an unstaffed step reads in_progress). */
const readsAs = (how) => (how === UNSTAFFED ? status.inProgress : how)
/** How a row brings one current step to a status (review needs a review step; done / skipped advance nothing alone). */
const TO = Object.freeze({
  [UNSTAFFED]: async () => {},
  [status.inProgress]: (tb, id, n) => staff(tb, id, n),
  [status.blocked]: async (tb, id, n) => { await staff(tb, id, n); await stops(tb, id, n); await blockStep(tb, id, n) },
  [status.awaitingReview]: (tb, id, n) => inReview(tb, id, n),
  [status.done]: (tb, id, n) => finish(tb, id, n),
  [status.skipped]: (tb, id, n) => skip(tb, id, n),
})
/** [A's status (or UNSTAFFED), B's, the task's derived status, or null: the stage advanced (Z in_progress, the task in_progress)]. */
const DERIVED = Object.freeze([
  [status.blocked, status.inProgress, STATUS.blocked],
  [status.blocked, UNSTAFFED, STATUS.blocked],
  [status.blocked, status.awaitingReview, STATUS.blocked],
  [status.awaitingReview, UNSTAFFED, STATUS.awaitingReview],
  [status.awaitingReview, status.inProgress, STATUS.awaitingReview],
  [UNSTAFFED, status.inProgress, STATUS.inProgress],
  [UNSTAFFED, status.done, STATUS.inProgress],
  [status.inProgress, status.done, STATUS.inProgress],
  [status.done, status.skipped, null],
])
row(world, 'TBPS-DT-02', 'derived status', '§0, v4 §4: blocked > awaiting_review > in_progress over the current steps (' + DERIVED.map(([a, b, t]) => a + ' + ' + b + ' → ' + (t ?? 'advance')).join('; ') + '): the task reads the highest, its blockedReason the blocked step\'s; all done / skipped opens the next stage in the same commit (its step in_progress with no session, the task in_progress)', async (tb) => {
  await inputs(DERIVED.map(([a, b, t]) => [a + ' + ' + b, a, b, t]), async (label, a, b, expected) => {
    const review = (s) => (s === status.awaitingReview ? reviewStep : (n) => n)
    const id = await startedTask(tb, label, specOf(review(a)('A'), review(b)('B')))
    // The higher-priority status last, so no row passes through an earlier advance.
    for (const [name, s] of [['B', b], ['A', a]]) await TO[s](tb, id, name)
    const t = await tb.task(id)
    if (expected === null) {
      assertStatuses(t, { A: readsAs(a), B: readsAs(b), Z: status.inProgress })
      assert.deepEqual([t.procedure.stage, t.status, stepsOf(t).Z.sessions], [STAGE + 1, STATUS.inProgress, []], 'advanced: ' + json(t))
      return
    }
    assertStatuses(t, { A: readsAs(a), B: readsAs(b), Z: status.pending })
    const blocked = Object.values(stepsOf(t)).find((s) => s.status === status.blocked)
    assert.deepEqual([t.procedure.stage, t.status, t.blockedReason ?? null], [STAGE, expected, blocked?.blockedReason ?? null], json(t))
  })
})

row(world, 'TBPS-DT-03', 'step block', '§0 block {stepId, block}: on a pending step (a later stage) STEP_NOT_OPEN (nothing written); from in_progress the step blocked with its block and the task blocked; (updated, §53.1) once its time hook resolves the step and the task are in_progress by themselves and its session is told to go on, nobody is woken; blocked on a question to the owner it stays blocked once they answered, and its task\'s session is woken with that step, its session and the blocked instruction; that session at work again returns the step (and the task) to in_progress', async (tb) => {
  const id = await startedTask(tb, 'step block', [['Prep'], ['A'], ['Z']])
  const revision = (await tb.read()).revision
  refusedWith(await tb.tool(TOOL.step, { taskId: id, stepId: stepIdOf(await tb.task(id), 'Z'), action: step.block, block: AUTHORED.block }), PROCEDURE.code.stepNotOpen)
  assert.equal((await tb.read()).revision, revision, 'the refusal writes nothing')
  const { s } = await staff(tb, id, 'A')
  await stops(tb, id, 'A')
  const [from, mark] = [await tb.call('coreBridgeCount'), await tb.noticeMark()]
  const hook = { kind: AUTHORED.block.hook.kind, at: Date.now() + SOON_MS }
  const out = await blockStep(tb, id, 'A', { reason: AUTHORED.block.reason, hook })
  assertStatuses(out.task, { A: status.blocked })
  assert.deepEqual([out.task.status, stepsOf(out.task).A.block?.reason], [STATUS.blocked, AUTHORED.block.reason], json(out.task))
  assert.deepEqual(await wokenWith(tb, id), [], 'a step that waits wakes nobody')
  await tb.taskWhen(id, (t) => stepsOf(t).A.status === status.inProgress && t.status === STATUS.inProgress && stateIs(s, SESSION_STATE.running)(t), 'the wait is over: A, its session and the task go on')
  const told = (await tb.call('coreBridgeCalls', { from })).filter((c) => [FAKE_CORE.sessionStart, FAKE_CORE.sessionMessage].includes(c.op))
  assert.deepEqual(told.map((c) => [c.op, c.args.sessionId, c.args.stepId]), [[FAKE_CORE.sessionMessage, s, stepIdOf(await tb.task(id), 'A')]])
  await tb.quiet()
  await tb.ownerTurn()
  assert.deepEqual([(await wokenWith(tb, id)).map((n) => n.text), (await tb.wakesOf(id, mark)).map((n) => n.text)], [[], []], 'nobody is woken for it')
  // The owner's answer is read by the task's session first.
  await stops(tb, id, 'A')
  await blockStep(tb, id, 'A', { reason: AUTHORED.block.reason, hook: QUESTION })
  const asked = async () => (await tb.call('coreWaitingQuestions', { source: FEEDBACK })).find((c) => c.question.question === QUESTION.question.question)
  assert.ok(await until(async () => await asked() !== undefined, WAIT.untilMs, WAIT.pollMs), 'precondition: its question card')
  const { cardId, question } = await asked()
  await tb.call('coreWaitingAnswer', { source: FEEDBACK, cardId, questionId: question.id, selected: [QUESTION.question.options[0].label] })
  const t = await tb.taskWhen(id, (x) => Boolean(stepsOf(x).A.block?.unlockedAt), 'the hook resolves')
  assertStatuses(t, { A: status.blocked }, 'still blocked once answered')
  await tb.quiet()
  const woken = await wokenWith(tb, id)
  assert.equal(woken.length, 1, json(woken.map((n) => n.text)))
  assertStepEntry(woken[0], t, 'A', [s], { own: true })
  await setWorker(tb, s, { running: true })
  // The host applies session-driven statuses at its next evaluation (as for tasks): wait for the outcome.
  await tb.taskWhen(id, (x) => stateIs(s, SESSION_STATE.running)(x) && stepsOf(x).A.status === status.inProgress && x.status === STATUS.inProgress, 'a running session lifts the step block (A and the task in_progress)')
})

/** Test data: consecutive settled stops an unstaffed step keeps waking its manager at (more than any bound). */
const STOPS = 4
row(world, 'TBPS-ST-06', 'unstaffed step persists', '§0 (the owner\'s correction, 2026-12-06: no wake limit), v4 §4: the unstaffed step B (in_progress, no session) of a started task without a session of its own wakes its manager at each of ' + STOPS + ' consecutive settled stops (each as soon as Fishball is idle after its turn: the wake idle trigger, 2026-12-10; a new key each, its own entry) and is never blocked by the host (B and the task stay in_progress); once its own session said where B runs the board staffs it (B and the task in_progress). A procedure task created blocked on a pending hook beside it keeps its procedure unopened and is never named', async (tb) => {
  const id = await taskWith(tb, 'unstaffed persists', [['Prep'], ['B']])
  await staffedBefore(tb, id, 'Prep')
  await handIn(tb, id, 'Prep')
  await tb.taskWhen(id, (t) => stepsOf(t).B.handed?.why === PROCEDURE.handed.place, 'B has no place')
  const passive = await taskWith(tb, 'held', [['A', 'B']], { status: STATUS.blocked, block: AUTHORED.block })
  const t = await tb.task(id)
  await tb.quiet()
  const mark = await tb.noticeMark()
  for (let n = 1; n <= STOPS; n += 1) await tb.ownerTurn()
  const wakes = await tb.wakesOf(id, mark)
  assert.equal(wakes.length, STOPS, 'one wake per stop: ' + json(wakes.map((n) => n.text)))
  assert.equal(new Set(wakes.map((n) => n.dedupeKey)).size, STOPS, 'a new key each')
  for (const n of wakes) assertStepEntry(n, t, 'B')
  assert.deepEqual(await tb.wakesOf(passive, mark), [], 'a blocked procedure task on a pending hook is quiet')
  assertStatuses(await tb.task(passive), { A: status.pending, B: status.pending }, 'its procedure stays unopened')
  const still = await tb.task(id)
  assert.deepEqual([stepsOf(still).B.status, stepsOf(still).B.blockedReason ?? null, still.status, still.blockedReason ?? null], [status.inProgress, null, STATUS.inProgress, null], 'never blocked by the host: ' + json(still))
  const { bindingId } = await staff(tb, id, 'B')
  const started = await tb.task(id)
  assert.deepEqual([stepsOf(started).B.status, stepsOf(started).B.sessions, started.status], [status.inProgress, [bindingId], STATUS.inProgress], json(started))
})

/** Approve of `name`'s review (`version`: the expectedVersion, default current); answers the route's answer. */
async function approveStep(tb, id, reviewId, version) {
  return approve(tb, { taskId: id, expectedVersion: version ?? (await tb.task(id)).version, reviewId })
}
/** A refused decision: not 200, ok false, and the board's revision unchanged. */
async function refusedDecision(tb, r, revision, label) {
  assert.ok(r.status !== ROUTE.status.ok && r.json?.ok === false, label + ' is refused: ' + r.status + ' ' + r.text)
  assert.equal((await tb.read()).revision, revision, label + ' changes nothing')
}
row(world, 'TBPS-ST-07', 'decisions by review id', '§0 with two sibling review steps in review (kind step, the task awaiting_review): Approve of A\'s reviewId ends A only (B keeps its review, the stage holds, the task not done); repeating it and a stale Approve of B are refused and change nothing; Approve of B advances (Z in_progress, v4); Z handed in, the result submitted files the final one (kind final) and only its Approve makes the task done', async (tb) => {
  const id = await startedTask(tb, 'decisions', specOf(reviewStep('A'), reviewStep('B')))
  const a = await inReview(tb, id, 'A')
  await inReview(tb, id, 'B')
  const t = await tb.task(id)
  const recordB = stepsOf(t).B.review_record
  assert.deepEqual([t.status, stepsOf(t).A.review_record?.kind, recordB?.kind], [STATUS.awaitingReview, PROCEDURE.reviewKind.step, PROCEDURE.reviewKind.step], json(t))
  assert.equal((await approveStep(tb, id, a.recordId)).status, ROUTE.status.ok, 'Approve of A')
  const after = await tb.task(id)
  assertStatuses(after, { A: status.done, B: status.awaitingReview, Z: status.pending })
  assert.deepEqual([after.procedure.stage, stepsOf(after).B.review_record?.id, after.status], [STAGE, recordB.id, STATUS.awaitingReview], 'B and the stage untouched: ' + json(after))
  const revision = (await tb.read()).revision
  await refusedDecision(tb, await approveStep(tb, id, a.recordId), revision, 'a repeated Approve of A')
  await refusedDecision(tb, await approveStep(tb, id, recordB.id, t.version), revision, 'a stale Approve of B')
  assert.equal((await approveStep(tb, id, recordB.id)).status, ROUTE.status.ok, 'Approve of B')
  const next = await tb.task(id)
  assertStatuses(next, { A: status.done, B: status.done, Z: status.inProgress })
  assert.equal(next.procedure.stage, STAGE + 1)
  await finish(tb, id, 'Z')
  await tb.ok(TOOL.update, statusChange(id, STATUS.awaitingReview))
  const final = await tb.task(id)
  assert.deepEqual([final.status, final.review?.kind, final.procedure.complete], [STATUS.awaitingReview, PROCEDURE.reviewKind.final, true], json(final))
  assert.equal((await approveStep(tb, id, final.review.id)).status, ROUTE.status.ok, 'Accept of the final review')
  assert.equal((await tb.task(id)).status, STATUS.done)
})