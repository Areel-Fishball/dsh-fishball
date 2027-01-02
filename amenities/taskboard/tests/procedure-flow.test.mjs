// TBP3 procedure flow (docs/design/taskboard-procedure/README.md §0 steps as task-like units, §2, §5; Q3, Q5–Q7, Q11), run by the
// board since 1.6.0 (fishball-core's DESIGN §53): each step on its own session, which the board opens where the task's own session
// said and which hands the step in itself; a finished step's session stopped and kept on the task, off the step (the owner, 2026-12-30),
// in the same commit as the next step's opening (a step whose place nobody said stands in_progress with no session), the step review
// loop (kind step), completion and the final review, skip / redo / revise, Drop / Reopen. The run itself in one process: step-*.test.mjs.
// The derived task status, step blocks, the wakes of steps without a session and parallel stages: procedure-steps and procedure-parallel.
import assert from 'node:assert/strict'
import { AUTHORED, CODE, FAKE_CORE, FIXTURE, JUDGE, JUDGE_FIXTURE, OWNER, PROCEDURE, ROUTE, SEND_BACK, SESSION_STATE, STATUS, TARGET, TOOL, WAKE_ENTRY } from './system/constants.mjs'
import { inputs, letGo, refusedWith, row, sessionOf, setWorker, statusChange, worker } from './system/cases.mjs'
import { approve, assertStoppedAndKept, bodyOf as ownerBodyOf, drop, keptOf, reopen, reopenBodyOf, sessionOps, workingOf } from './system/owner.mjs'
import { json, sharedWorld } from './system/world.mjs'
import {
  answerSteps, assertStatuses, bodyOf, createProcedure, finish, handIn, inReview, listed, onStep, ownStep, ownStepOk, procedureTask, reportOf, returns, reviewStep, skip, staff,
  stagesOf, stepAct, stepIdOf, stepOf, stepOk, stepsOf, stops, taskWith, waitingRow, wokenWith,
} from './system/procedures.mjs'

const world = sharedWorld('tb-procedure-flow')
const { code, handed, status, step } = PROCEDURE
/** Test data: a well-formed step ID no task holds. */
const MISSING_STEP = 'ps_00000000-0000-4000-8000-0000000000ff'
/** What a task's own session hands its result in with (DESIGN §46.1). */
const OWN_SUBMIT = 'taskboard_submit_own'
/** What the board said to `sessionId` about a step since bridge call `from`. */
const toldSince = async (tb, from, sessionId) => (await tb.call('coreBridgeCalls', { from })).filter((c) => c.op === FAKE_CORE.sessionMessage && c.args.sessionId === sessionId).map((c) => c.args)

row(world, 'TBPF-EP-01', 'attach codes', 'attach to an incomplete procedure task: no stepId is STEP_REQUIRED, a pending step STEP_NOT_OPEN (neither writes); (v4) an open step (in_progress with no session, as is the task) is staffed by the board and lists the binding under the step; a second session on it is STEP_ALREADY_STAFFED', async (tb) => {
  const id = await taskWith(tb, 'attach codes', [['A'], ['B']])
  const t0 = await tb.task(id)
  const [revision, s] = [(await tb.read()).revision, await worker(tb)]
  const attach = (stepId) => tb.tryAttach(id, s, TARGET.a.targetId, stepId)
  refusedWith(await attach(undefined), code.stepRequired)
  refusedWith(await attach(stepIdOf(t0, 'B')), code.stepNotOpen)
  assert.equal((await tb.read()).revision, revision, 'refusals write nothing')
  const { bindingId } = await staff(tb, id, 'A')
  const t1 = await tb.task(id)
  assert.deepEqual([t1.status, stepsOf(t1).A.status, stepsOf(t1).A.sessions], [STATUS.inProgress, status.inProgress, [bindingId]])
  refusedWith(await attach(stepIdOf(t0, 'A')), code.alreadyStaffed)
  assert.deepEqual(stepsOf(await tb.task(id)).A.sessions, [bindingId])
})
row(world, 'TBPF-ST-01', 'step done', '(v4 §4) a new procedure task created in_progress opens stage 1: its first step in_progress with no session, handed over for its place; its session handing it in ends it at once (never awaiting_review), the next stage\'s step in_progress with no session, the task in_progress (derived) with no session at work; its session is stopped, not released, and stays on the task on no step (the same binding, kept on the card); staffing the next step keeps it and the task in_progress; that step\'s only session gone from its DSH leaves both in_progress, unattended and handed over', async (tb) => {
  const id = await taskWith(tb, 'step done', [['A'], ['B']])
  const t0 = await tb.task(id)
  assert.deepEqual([t0.status, t0.blockedReason ?? null, stepsOf(t0).A.status, stepsOf(t0).A.sessions, stepsOf(t0).A.handed], [STATUS.inProgress, null, status.inProgress, [], { why: handed.place }])
  const { s, bindingId } = await staff(tb, id, 'A')
  const from = await tb.call('coreBridgeCount')
  const { task: t1 } = await handIn(tb, id, 'A')
  assertStatuses(t1, { A: status.done, B: status.inProgress })
  assert.deepEqual([t1.status, t1.procedure.stage, t1.procedure.complete, workingOf(t1), keptOf(t1), stepsOf(t1).A.workers, stepsOf(t1).B.sessions], [STATUS.inProgress, 1, false, [], [s], [s], []], json(t1))
  await assertStoppedAndKept(tb, from, s, bindingId)
  const next = await staff(tb, id, 'B')
  const t2 = await tb.task(id)
  assert.deepEqual([t2.status, stepsOf(t2).B.status, stepsOf(t2).B.sessions], [STATUS.inProgress, status.inProgress, [next.bindingId]])
  await letGo(tb, id, next.s)
  const t3 = await tb.taskWhen(id, (t) => stepsOf(t).B.handed !== undefined, 'B is handed over')
  assert.deepEqual([t3.status, stepsOf(t3).B.status, stepsOf(t3).B.sessions, stepsOf(t3).B.handed], [STATUS.inProgress, status.inProgress, [], { why: handed.gone }], 'a step whose session ends stays in_progress, unattended')
})
row(world, 'TBPF-ST-03', 'completion', 'Q3 (updated, §0; §53.2: a step is handed in with its report, no review goes with it): the last step handed in leaves the task in_progress, complete, its session stopped and kept, none at work; its own session is woken with the file-the-review text and no manager is; then the own step done is PROCEDURE_COMPLETE, done by hand refused before a review is filed, whoever finishes tasks, a plain attach and awaiting_review with a review accepted (kind final), and only then done offered', async (tb) => {
  const id = await taskWith(tb, 'complete', [['A']])
  const { s } = await staff(tb, id, 'A')
  const [from, mark] = [await tb.call('coreBridgeCount'), await tb.noticeMark()]
  const { task: t } = await handIn(tb, id, 'A')
  assert.deepEqual([t.status, t.procedure.complete, t.procedure.stage, workingOf(t), keptOf(t), t.review ?? null], [STATUS.inProgress, true, 1, [], [s], null], json(t))
  await assertStoppedAndKept(tb, from, s)
  await tb.quiet()
  await tb.ownerTurn()
  assert.deepEqual(await tb.wakesOf(id, mark), [], 'its manager is not woken')
  const wakes = await wokenWith(tb, id)
  assert.equal(wakes.length, 1, json(wakes.map((n) => n.text)))
  // The wake prompt optimization: the task's one entry has its Why and an option filing the review.
  const [entry = []] = WAKE_ENTRY.ofTask(wakes[0].text, id)
  assert.ok(WAKE_ENTRY.why(entry) && WAKE_ENTRY.optionLines(entry).some((line) => line.includes(OWN_SUBMIT)), 'the file-the-review entry: ' + wakes[0].text)
  refusedWith(await ownStep(tb, id, 'A', step.done), code.stepNotOpen)
  // Updated, DESIGN §46.2: with the owner's setting off done is theirs alone, the procedure complete or not; on, only a submitted result has it.
  await tb.letManagersFinish(false)
  refusedWith(await tb.tool(TOOL.update, { id, status: STATUS.done }), CODE.ownerAccepts)
  await tb.letManagersFinish(true)
  refusedWith(await tb.tool(TOOL.update, { id, status: STATUS.done }), CODE.notAllowed)
  assert.ok(!(await tb.task(id)).allowed.includes(STATUS.done), 'nothing is submitted yet')
  await tb.attach(id, await worker(tb), TARGET.a.targetId)
  await tb.ok(TOOL.update, statusChange(id, STATUS.awaitingReview))
  const filed = await tb.task(id)
  assert.deepEqual([filed.status, filed.review?.kind, filed.allowed.includes(STATUS.done)], [STATUS.awaitingReview, PROCEDURE.reviewKind.final, true])
})
/** §0: while the procedure runs, every manual status but dropped is PROCEDURE_INCOMPLETE (blocks included; v4: watching is no work status). */
const MANUAL = Object.freeze([STATUS.blocked, STATUS.awaitingReview, STATUS.done])
row(world, 'TBPF-DT-02', 'incomplete', '(updated, §0) Q5 on a running procedure task (its step in_progress): taskboard_update to ' + MANUAL.join(' / ') + ' is PROCEDURE_INCOMPLETE with allowed [dropped] and a hint, and writes nothing; → dropped is allowed', async (tb) => {
  const id = await taskWith(tb, 'incomplete', [['A'], ['B']])
  await staff(tb, id, 'A')
  const revision = (await tb.read()).revision
  await inputs(MANUAL.map((to) => [to]), async (to) => {
    const out = await tb.tool(TOOL.update, statusChange(id, to))
    refusedWith(out, code.incomplete)
    assert.deepEqual([out.allowed, typeof out.hint], [[STATUS.dropped], 'string'], json(out))
  })
  assert.equal((await tb.read()).revision, revision, 'refusals write nothing')
  await tb.ok(TOOL.update, { id, status: STATUS.dropped })
})

row(world, 'TBPF-ST-05', 'skip and redo', 'taskboard_step refusals write and stop nothing (a plain task NO_PROCEDURE, an unknown step STEP_NOT_FOUND, a step of a later stage redone STEP_NOT_OPEN, a wrong expectedVersion stale); (updated, §53.4) skip of the staffed step, agreed to by the owner, stops and keeps its session, marks it skipped and advances (v4: the next step in_progress with no session, the task in_progress); redo of the done step before the current one rewinds to it (in_progress, same id), the later steps pending, the current step\'s session stopped and kept, the task in_progress, and the session that did it is on it again', async (tb) => {
  const id = await taskWith(tb, 'skip', [['A'], ['B'], ['C']])
  const { s } = await staff(tb, id, 'A')
  const plain = await tb.addOne(FIXTURE.title('no procedure'))
  const t = await tb.task(id)
  const [revision, from, note] = [(await tb.read()).revision, await tb.call('coreBridgeCount'), 'fbtest not needed']
  refusedWith(await tb.tool(TOOL.step, { taskId: plain, stepId: stepIdOf(t, 'A'), action: step.redo }), code.noProcedure)
  refusedWith(await tb.tool(TOOL.step, { taskId: id, stepId: MISSING_STEP, action: step.skip, note }), code.stepNotFound)
  refusedWith(await stepAct(tb, id, 'C', step.redo), code.stepNotOpen)
  refusedWith(await stepAct(tb, id, 'A', step.skip, { note, expectedVersion: t.version - 1 }), code.stale)
  assert.deepEqual([(await tb.read()).revision, await sessionOps(tb, from)], [revision, []], 'refusals write and stop nothing')
  const skipped = await skip(tb, id, 'A')
  assertStatuses(skipped, { A: status.skipped, B: status.inProgress, C: status.pending })
  assert.deepEqual([skipped.status, stepsOf(skipped).B.sessions], [STATUS.inProgress, []])
  await assertStoppedAndKept(tb, from, s)
  const b = await finish(tb, id, 'B')
  const c = await staff(tb, id, 'C')
  const redoFrom = await tb.call('coreBridgeCount')
  const out = await stepOk(tb, id, 'B', step.redo)
  assertStatuses(out.task, { A: status.skipped, B: status.inProgress, C: status.pending })
  assert.deepEqual([out.task.procedure.stage, stepIdOf(out.task, 'B'), out.task.status], [1, stepIdOf(t, 'B'), STATUS.inProgress])
  await assertStoppedAndKept(tb, redoFrom, c.s)
  const again = await onStep(tb, id, 'B')
  assert.deepEqual([again.s, again.bindingId === b.bindingId], [b.s, false], 'back with the session that did it, under a new binding')
})
// The procedure auto-judge (2026-12-07, J §2): redo's optional note (trimmed, 0–1000 code points; refused on every other
// action), the information-only run count (absent reads 1), a stage's opening dropping old notes, and the rewind fix: a
// redo clears the owner's decision on its target and on every step it resets to pending.
const runAtMostOne = (s) => s.run === undefined || s.run === 1
row(world, 'TBPF-BVA-02', 'redo note', 'J §2: redo of A with note ' + ['1000 code points', 'padded', 'empty (drops the earlier note)', 'a note again', 'omitted (drops it)'].join(' / ') + ': A in_progress (v4), run +1 each time, the note stored trimmed or absent; 1001 code points, a number, null and an object are invalid-input field "note"; a note on block and revise is invalid-input field "note"; no refusal writes anything', async (tb) => {
  const id = await taskWith(tb, 'redo note', [['A'], ['B']])
  await finish(tb, id, 'A')
  await staff(tb, id, 'B')
  const max = JUDGE_FIXTURE.codePointsOf(JUDGE.redoNoteMax)
  const written = async (act) => {
    await tb.quiet()
    const revision = (await tb.read()).revision
    refusedWith(await act(), code.invalidInput, JUDGE.field.note)
    assert.equal((await tb.read()).revision, revision, 'nothing written')
  }
  await inputs([['1001 code points', max + OWNER.emoji], ['a number', 42], ['null', null], ['an object', {}]], (label, note) => written(() => stepAct(tb, id, 'A', step.redo, { note })))
  const note = { note: 'fbtest note' }
  await inputs([
    ['block', () => stepAct(tb, id, 'B', step.block, { block: AUTHORED.block, ...note })],
    ['revise', () => tb.tool(TOOL.step, { taskId: id, action: step.revise, stages: stagesOf([['X']]), ...note })],
  ], (label, act) => written(act))
  let run = stepsOf(await tb.task(id)).A.run ?? 1
  await inputs([
    ['1000 code points', { note: max }, max], ['padded', { note: '  fbtest note  ' }, 'fbtest note'],
    ['empty drops the earlier note', { note: '' }, undefined], ['a note again', { note: 'n' }, 'n'], ['omitted drops it', {}, undefined],
  ], async (label, extra, stored) => {
    const out = await stepOk(tb, id, 'A', step.redo, extra)
    run += 1
    const a = stepsOf(out.task).A
    assert.deepEqual([a.status, a.run, a.note], [status.inProgress, run, stored], json(a))
    await finish(tb, id, 'A')
  })
})
row(world, 'TBPF-ST-15', 'run and notes', 'J §2 (ST): A (autoJudge) and B read run absent or 1, A\'s autoJudge as stored, B\'s ""; redo of in_progress B with a note: B in_progress (v4), run 2, the note, its session stopped, kept and given the step again; redo of A with a note: A in_progress, run 2, its note, B pending (run 2); its session at work again keeps A\'s run; A done reopens B: in_progress, run 3, its old note gone; its new session and a block keep B\'s run', async (tb) => {
  const aj = JUDGE_FIXTURE.autoJudge('run')
  const id = await taskWith(tb, 'run', [[stepOf('A', { autoJudge: aj })], ['B']])
  const t0 = await tb.task(id)
  assert.deepEqual([runAtMostOne(stepsOf(t0).A), runAtMostOne(stepsOf(t0).B), stepsOf(t0).A.autoJudge, stepsOf(t0).B.autoJudge], [true, true, aj, ''], json(t0.procedure))
  /** A handed in and, as no model is set here, passed by the task's own session, which is asked to judge it. */
  const passA = async () => {
    const { s } = await staff(tb, id, 'A')
    await returns(tb, s, reportOf('A'))
    await tb.taskWhen(id, (t) => stepsOf(t).A.handed?.why === handed.judge, 'A is the task session\'s to judge')
    await ownStepOk(tb, id, 'A', step.done)
    return tb.taskWhen(id, (t) => stepsOf(t).A.status === status.done, 'A is done')
  }
  assert.ok(runAtMostOne(stepsOf(await passA()).B), 'B\'s first opening')
  const { s } = await staff(tb, id, 'B')
  const from = await tb.call('coreBridgeCount')
  const [nb, na] = [JUDGE_FIXTURE.note('B'), JUDGE_FIXTURE.note('A')]
  const b = stepsOf((await stepOk(tb, id, 'B', step.redo, { note: nb })).task).B
  assert.deepEqual([b.status, b.run, b.note], [status.inProgress, 2, nb])
  assert.equal((await onStep(tb, id, 'B')).s, s, 'B is its own session\'s again')
  assert.deepEqual([(await sessionOps(tb, from)).map((c) => [c.op, c.args.sessionId]), (await toldSince(tb, from, s)).map((c) => c.stepId)], [[[FAKE_CORE.sessionStop, s]], [b.id]], 'stopped, not released, then told')
  const rewound = (await stepOk(tb, id, 'A', step.redo, { note: na })).task
  assertStatuses(rewound, { A: status.inProgress, B: status.pending })
  assert.deepEqual([stepsOf(rewound).A.run, stepsOf(rewound).A.note, stepsOf(rewound).B.run], [2, na, 2])
  await onStep(tb, id, 'A')
  assert.equal(stepsOf(await tb.task(id)).A.run, 2, 'its session at work again keeps the run')
  const opened = await passA()
  assert.deepEqual([stepsOf(opened).B.status, stepsOf(opened).B.run, stepsOf(opened).B.note], [status.inProgress, 3, undefined], json(stepsOf(opened).B))
  assert.notEqual((await onStep(tb, id, 'B')).s, s, 'a step after the one sent back has a new session')
  await stops(tb, id, 'B')
  await stepOk(tb, id, 'B', step.block, { block: AUTHORED.block })
  assert.equal(stepsOf(await tb.task(id)).B.run, 3, 'a session and a block keep the run')
})
row(world, 'TBPF-ST-16', 'rewind clears decisions', 'J §2 rewind fix: R and B approved (decision approved), Z in_progress (v4: opened); redo of R clears the decision on R and on B (reset to pending); R then needs a fresh step review and Approve: its session at work keeps run 2, Send back keeps run 2, and handed in again (a new record) the stage waits until Approve, which records approved and opens B', async (tb) => {
  const id = await taskWith(tb, 'rewind', [[reviewStep('R')], [reviewStep('B')], ['Z']])
  for (const n of ['R', 'B']) {
    const { recordId } = await inReview(tb, id, n)
    assert.equal((await approve(tb, { taskId: id, expectedVersion: (await tb.task(id)).version, reviewId: recordId })).status, ROUTE.status.ok, 'Approve of ' + n)
  }
  const approved = await tb.task(id)
  assert.deepEqual([stepsOf(approved).R.decision, stepsOf(approved).B.decision, stepsOf(approved).Z.status], [PROCEDURE.decision.approved, PROCEDURE.decision.approved, status.inProgress])
  const out = await stepOk(tb, id, 'R', step.redo)
  assertStatuses(out.task, { R: status.inProgress, B: status.pending, Z: status.pending })
  assert.deepEqual([stepsOf(out.task).R.decision, stepsOf(out.task).B.decision, stepsOf(out.task).R.run], [undefined, undefined, 2], 'decisions cleared: ' + json(out.task.procedure))
  const first = await inReview(tb, id, 'R')
  assert.equal(stepsOf(first.task).R.run, 2, 'its session at work keeps the run')
  assert.equal((await tb.post(SEND_BACK.route, { taskId: id, reviewId: first.recordId, feedback: SEND_BACK.feedback('rewind') })).status, ROUTE.status.ok)
  const sent = await tb.task(id)
  assert.deepEqual([stepsOf(sent).R.status, stepsOf(sent).R.run], [status.inProgress, 2], 'v4: Send back gives in_progress and keeps the run')
  await tb.taskWhen(id, (x) => sessionOf(x, first.s)?.state === SESSION_STATE.running, 'R\'s session works again')
  const { task: again, recordId } = await inReview(tb, id, 'R')
  assertStatuses(again, { R: status.awaitingReview, B: status.pending })
  assert.notEqual(recordId, first.recordId, 'a fresh step review')
  assert.equal((await approve(tb, { taskId: id, expectedVersion: again.version, reviewId: recordId })).status, ROUTE.status.ok)
  const done = await tb.task(id)
  assertStatuses(done, { R: status.done, B: status.inProgress })
  assert.deepEqual([stepsOf(done).R.decision, stepsOf(done).B.decision], [PROCEDURE.decision.approved, undefined])
})
row(world, 'TBPF-ST-07', 'revise', 'revise replaces, once the owner agreed (§53.4: it takes steps away), only the stages after the current one (the current step keeps its id, status and session; new steps are pending ps_ steps); an invalid revise is invalid-input and changes nothing; the library procedure is untouched', async (tb) => {
  const lib = await createProcedure(tb, bodyOf('revise lib', [['A'], ['B'], ['C']]))
  const id = await procedureTask(tb, 'revise', lib.id)
  const { bindingId } = await staff(tb, id, 'A')
  const before = await tb.task(id)
  const revise = (stages) => tb.tool(TOOL.step, { taskId: id, action: step.revise, stages })
  refusedWith(await revise(stagesOf([['P0', 'P1', 'P2', 'P3', 'P4', 'P5']])), code.invalidInput)
  assert.deepEqual((await tb.task(id)).procedure, before.procedure, 'an invalid revise changes nothing')
  assert.equal((await revise(stagesOf([['X'], ['Y', 'W']])))?.ok, true)
  await answerSteps(tb, id, PROCEDURE.card.change.agree)
  const t = await tb.task(id)
  assert.deepEqual([t.procedure.stages.map((s) => s.steps.map((x) => x.name)), stepIdOf(t, 'A'), stepsOf(t).A.status, stepsOf(t).A.sessions], [[['A'], ['X'], ['Y', 'W']], stepIdOf(before, 'A'), status.inProgress, [bindingId]])
  for (const n of ['X', 'Y', 'W']) assert.ok(String(stepIdOf(t, n)).startsWith(PROCEDURE.stepPrefix) && stepsOf(t)[n].status === status.pending, n)
  const entry = (await listed(tb)).find((p) => p.id === lib.id)
  assert.deepEqual([entry?.version, entry?.stages?.map((s) => s.steps.map((x) => x.name))], [1, [['A'], ['B'], ['C']]])
})

row(world, 'TBPF-ST-08', 'step review approve', '(updated, §0, §53.3) a review step handed in: the step awaiting_review with its record (kind step), the task awaiting_review, its session still on the step, nothing stopped, a Waiting-for-you review card keyed by the record id that shows the report, no wake, not at an owner stop either; Approve with that reviewId marks the step done (decision approved, its workers), stops and keeps its session, advances (v4: B in_progress with no session, the task in_progress) and the card leaves', async (tb) => {
  const id = await taskWith(tb, 'step approve', [[reviewStep('R')], ['B']])
  const { s, bindingId } = await staff(tb, id, 'R')
  const [from, mark] = [await tb.call('coreBridgeCount'), await tb.noticeMark()]
  const report = FIXTURE.reportText('review')
  const { task: t } = await handIn(tb, id, 'R', PROCEDURE.line.done + '\n' + report)
  const record = stepsOf(t).R.review_record
  assert.deepEqual([t.status, stepsOf(t).R.status, record?.kind, stepsOf(t).R.sessions, await sessionOps(tb, from)], [STATUS.awaitingReview, status.awaitingReview, PROCEDURE.reviewKind.step, [bindingId], []], json(t))
  const r = await waitingRow(tb, id)
  assert.deepEqual([r?.cardId, r?.question?.id, r?.question?.header, String(r?.question?.detail).includes(report)], [record.id, record.id, t.title, true], 'the review card (REVIEW_CARD): ' + json(r))
  // A step awaiting the owner's review wakes nobody, like an awaiting_review task.
  await tb.quiet()
  await tb.ownerTurn()
  assert.deepEqual([await tb.wakesOf(id, mark), await wokenWith(tb, id)], [[], []], 'a step review never wakes')
  const approveFrom = await tb.call('coreBridgeCount')
  assert.equal((await approve(tb, { taskId: id, expectedVersion: (await tb.task(id)).version, reviewId: record.id })).status, ROUTE.status.ok)
  const after = await tb.task(id)
  assertStatuses(after, { R: status.done, B: status.inProgress })
  assert.deepEqual([after.status, stepsOf(after).R.review_record ?? null, stepsOf(after).R.decision, stepsOf(after).R.workers, workingOf(after), keptOf(after), await waitingRow(tb, id)], [STATUS.inProgress, null, PROCEDURE.decision.approved, [s], [], [s], undefined])
  await assertStoppedAndKept(tb, approveFrom, s, bindingId)
})
row(world, 'TBPF-ST-09', 'step review send back', '(v4 §4; updated, §53.3) Send back of a step review: the step and the task in_progress with no record, its session still on the step, not stopped, and given the owner\'s words by the board; no wake, its manager told once; the card gone; a step review whose session runs again is superseded: the step and the task in_progress without a record, and handed in again it is with the owner anew', async (tb) => {
  const id = await taskWith(tb, 'step send back', [[reviewStep('R')], ['B']])
  const { s, recordId } = await inReview(tb, id, 'R')
  await tb.quiet()
  const [mark, from, words] = [await tb.noticeMark(), await tb.call('coreBridgeCount'), SEND_BACK.feedback('step')]
  assert.equal((await tb.post(SEND_BACK.route, { taskId: id, reviewId: recordId, feedback: words })).status, ROUTE.status.ok)
  const t = await tb.taskWhen(id, (x) => sessionOf(x, s)?.state === SESSION_STATE.running, 'its session works again')
  await tb.quiet()
  assertStatuses(t, { R: status.inProgress, B: status.pending })
  assert.deepEqual([t.status, stepsOf(t).R.review_record ?? null, (await onStep(tb, id, 'R')).s, await sessionOps(tb, from), await waitingRow(tb, id)], [STATUS.inProgress, null, s, [], undefined], json(t))
  const told = await toldSince(tb, from, s)
  assert.deepEqual(told.map((c) => [c.stepId, c.message.includes(JSON.stringify(words))]), [[stepIdOf(t, 'R'), true]], json(told))
  const notices = await tb.noticesOf(id, mark)
  assert.deepEqual([notices.map((n) => [n.wake, n.text.includes(words)]), await wokenWith(tb, id)], [[[false, true]], []], json(notices))
  const other = await taskWith(tb, 'step superseded', [[reviewStep('R')], ['B']])
  const first = await inReview(tb, other, 'R')
  await setWorker(tb, first.s, { running: true })
  const superseded = await tb.taskWhen(other, (x) => x.status === STATUS.inProgress, 'the running session moves the task')
  assertStatuses(superseded, { R: status.inProgress })
  assert.deepEqual([stepsOf(superseded).R.review_record ?? null, await waitingRow(tb, other)], [null, undefined])
  const again = await handIn(tb, other, 'R')
  assertStatuses(again.task, { R: status.awaitingReview })
  assert.notEqual(stepsOf(again.task).R.review_record.id, first.recordId)
})

row(world, 'TBPF-ST-14', 'drop and reopen', '(updated, §0) the owner\'s Drop of a task with a step in review: dropped, the snapshot kept (steps, stage) with the current unfinished step back to in_progress (v4) and no record, the done step kept; Reopen: in_progress with the same step statuses, the open step without a session and its task session\'s to decide (its session went with the Drop); redone it has a new one (still in_progress)', async (tb) => {
  const id = await taskWith(tb, 'drop reopen', [['A'], [reviewStep('R')], ['B']])
  await finish(tb, id, 'A')
  const r = await inReview(tb, id, 'R')
  const before = await tb.task(id)
  assert.equal((await drop(tb, await ownerBodyOf(tb, id))).status, ROUTE.status.ok)
  const dropped = await tb.task(id)
  assertStatuses(dropped, { A: status.done, R: status.inProgress, B: status.pending }, 'after Drop')
  assert.deepEqual([dropped.status, dropped.procedure.stage, stepIdOf(dropped, 'R'), stepsOf(dropped).R.review_record ?? null], [STATUS.dropped, 1, stepIdOf(before, 'R'), null])
  assert.equal((await reopen(tb, await reopenBodyOf(tb, id))).status, ROUTE.status.ok)
  const reopened = await tb.task(id)
  assert.equal(reopened.status, STATUS.inProgress)
  assertStatuses(reopened, { A: status.done, R: status.inProgress, B: status.pending }, 'after Reopen')
  const open = await tb.taskWhen(id, (t) => stepsOf(t).R.handed !== undefined, 'R is handed over')
  assert.deepEqual([stepsOf(open).R.handed, stepsOf(open).R.sessions, open.sessions], [{ why: handed.gone }, [], []])
  await ownStepOk(tb, id, 'R', step.redo)
  const next = await onStep(tb, id, 'R')
  assert.notEqual(next.s, r.s, 'a new session')
  const working = await tb.task(id)
  assertStatuses(working, { R: status.inProgress })
  assert.deepEqual([stepsOf(working).R.sessions, working.status], [[next.bindingId], STATUS.inProgress])
})