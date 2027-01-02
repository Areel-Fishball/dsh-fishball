/**
 * B07 "Each workflow step attaches the correct work session and advances progress" (split task B07), the task
 * board's system rows, written from the handoff requirements and, since the board runs a procedure's steps itself (1.6.0), from fishball-core's DESIGN §53
 * and the contract's "Own steps" only. Real DSH world + this package's real service/store/procedure/taskPort/taskEntries and
 * core's taskTools guard (restated by ./system/task-tools.mjs in the fake core); only the external core/connector
 * and taskSessions host are fakes recording their calls (./b07/fake-core-b07.mjs, ./b07/ext.mjs). What the task's own session does is done by its real tools.
 *
 * B07-1: a two-stage task A (one step per stage, its own taskSessionId created by add handoff, a note and a task
 *   Session history marker as baseline): once its Session said where the steps run, the board starts one work session for step 1 and binds
 *   only that to it; handed in, step 1 is done, its session stopped and kept bound to A on no step (the owner, 2026-12-30), the stage advanced
 *   and step 2 started in a new session bound to step 2 alone, all without a turn of the task Session, which stays the same one, with
 *   no second task Session, no replaced task, no compaction and a continuous history and activity; step 2 handed in, the final
 *   card/board/stored state.
 * B07-2-START: a start by hand of the task, without a step or with any (the current one unstaffed or occupied, a later or an earlier stage's, another
 *   task's), is refused STEP_BY_BOARD at taskPort.check before any connector start: zero connector bridge calls,
 *   zero new bindings, board unchanged.
 * B07-2-RACE: the board's start staffed step 1 while another start was under way; that one's late port.attach is refused
 *   STEP_ALREADY_STAFFED with no new binding, no board write and no connector stop/release side effect.
 * B07-2-TOOL: the restricted task-role taskboard_step is declared only in a task Session's scope behind core's
 *   guard and taskEntries guard with {taskId, stepId, action, place?, expectedVersion?, note?, newSession?, block?} and no
 *   stages; another task's taskId and a missing taskId are refused by the guard, another task's stepId by STEP_NOT_FOUND,
 *   stages by invalid-input and action revise by invalid-input, all with nothing changed. Main keeps its own
 *   taskboard_step (with stages, revise) and the same result shape.
 * B07-2-REVIEW: the restricted task-role step tool never bypasses the owner's step review: skip of a
 *   review step only asks the owner; while a step is with them, done of it is refused STEP_BY_BOARD and a redo of it or of an earlier step
 *   OWNER_REVIEW_REQUIRED field stepId, with nothing written and no close/stop side effect; redone once they approved it, it comes to them again.
 * B07-2-STEP-BLOCK: task-role step block refuses main's projected userFeedback hook invalid-input block.hook; accepts
 *   a linked {cardId, questionId} hook only when core taskCards.isOpen (asked for the task's own Session) accepts it,
 *   storing hook {kind:userFeedback, requestId:<block id>, card}; a step with a pending owner userFeedback hook
 *   (linked or main's projected one) refuses task-role step block OWNER_QUESTION_PENDING field taskId, nothing changed.
 * B07-2-PARALLEL: with two current-stage steps at work, the one handed in stops
 *   only its worker and keeps its binding, on no step; the sibling worker and binding stay active/running, the task
 *   Session and task stay, the sibling remains current in_progress, no task is added and no compaction is invoked.
 * B07-2-OWN-QUESTION (-DONE): a step that waits for the owner's answer is not redone, rewound or passed by the task Session meanwhile.
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import { after } from 'node:test'
import { bootWorld, newHome, removeHome } from 'fishball-test-helpers/dsh-world'
import { inputs, row } from './system/cases.mjs'
import { FAKE_CORE, FIXTURE, PROCEDURE as PROC, ROUTE, STATUS, SUBJECT, TARGET, TOOL, TOOLS, unique } from './system/constants.mjs'
import { PLACE, answerSteps, bodyOf, handIn, onStep, reviewStep, stepCard, stepsOf, stops } from './system/procedures.mjs'
import { approve, assertStoppedAndKept, keptOf, sessionOps, workingOf } from './system/owner.mjs'
import { Taskboard, json } from './system/world.mjs'
import { WORK_BRIEF } from './work-brief.mjs'

const STEP = Object.freeze(PROC.step)
const P = Object.freeze(PROC.status)
const CODE = Object.freeze(PROC.code)
const STEP_FIELD = 'stepId'
const RESULT_KEYS = Object.freeze(['ok', 'revision', 'sessions', 'task'])
const OWNER_REVIEW = Object.freeze({ code: CODE.ownersReview, field: STEP_FIELD })
const BY_BOARD = Object.freeze({ code: CODE.byBoard, field: STEP_FIELD })
const OWNER_QUESTION_PENDING = Object.freeze({ code: CODE.ownersQuestion, field: 'taskId' })
const OWN_TOOLS = Object.freeze(['taskboard_read_own', 'taskboard_block_own', 'taskboard_submit_own', 'taskboard_watch_own', 'taskboard_append_own', 'taskboard_report_own', 'taskboard_ask_project', 'taskboard_give_up_own', 'taskboard_step'])
/** Test data and harness switches only. */
const DATA = Object.freeze({
  worldEnv: Object.freeze({ [FAKE_CORE.taskRolesEnv]: '1' }),
  historyMarker: 'fbtest-b07-history-' + unique(),
  secondMarker: 'fbtest-b07-history-second-' + unique(),
  note: 'fbtest-b07 task history marker ' + unique(),
  procedure: Object.freeze([['Draft'], ['Final']]),
  otherProcedure: Object.freeze([['Other'], ['Later']]),
})

function b07World(label) {
  let world
  let home
  after(async () => { await world?.then((t) => t.w.stop()).catch(() => {}); removeHome(home, label) })
  return () => (world ??= (async () => {
    home = newHome(label)
    const options = {
      packages: [SUBJECT.dir],
      env: DATA.worldEnv,
      extension: path.join(import.meta.dirname, 'b07', 'ext.mjs'),
      overlay: [
        { insert: [{ id: FAKE_CORE.row, name: path.join(import.meta.dirname, 'b07', 'fake-core-b07.mjs') }] },
        { id: SUBJECT.name, config: { taskSessions: true } },
      ],
    }
    const tb = new Taskboard(await bootWorld(home, options))
    await tb.startManager()
    return tb
  })())
}
const world = b07World('tb-b07-step-workflow')

// ---------------------------------------------------------------------------------------------- shared helpers

const refusalOf = (out) => ({ ok: out?.ok, code: out?.code, field: out?.field })
const stepOf = (card, name) => {
  const found = stepsOf(card)[name]
  assert.ok(found, 'step ' + name + ' reads back: ' + json(card?.procedure))
  return found
}
const bindingOf = async (tb, bindingId) => (await tb.storedBindings()).find((b) => b.bindingId === bindingId)
const storedTask = async (tb, id) => (await tb.storedBoard())?.tasks.find((task) => task.id === id)
const taskSessionInStore = async (tb, id) => (await storedTask(tb, id))?.taskSessionId ?? null
const sessionIdsOf = (task) => (task.sessions ?? []).map((s) => s.sessionId)
/** One session as the connector lists it on target a. */
const listed = (sessionId, running = true) => ({ sessionId, title: FIXTURE.remoteTitle, running, runningSubagents: 0, pendingInteraction: false })
const setListed = (tb, sessions, running = true) => tb.call('coreSessions', {
  targetId: TARGET.a.targetId,
  sessions: sessions.map((s) => (typeof s === 'string' ? listed(s, running) : s)),
})
/** An add of one card with a procedure, answering its created entry (with the handoff result). */
async function addProcedure(tb, label, spec) {
  const out = await tb.ok(TOOL.add, { tasks: [{ ...WORK_BRIEF, title: FIXTURE.title(label), status: STATUS.inProgress, procedure: bodyOf(label, spec) }] })
  return out.created[0]
}
const historyOf = (tb, sessionId) => tb.call('b07History', { sessionId })
const compactionOf = (tb, sessionId) => tb.call('aux', { sessionId, purpose: 'compaction' })
function assertHistoryKeeps(earlier, later, label) {
  assert.ok(later.count >= earlier.count, label + ': history did not shrink')
  assert.deepEqual(later.types.slice(0, earlier.count), earlier.types, label + ': earlier events stay in order')
  for (const text of earlier.userTexts) assert.ok(later.userTexts.some((x) => x.includes(text)), label + ': earlier user text kept')
}
const activityKey = (entry) => json(entry)
function assertActivityKeeps(earlier, later, label) {
  const pool = later.map(activityKey)
  for (const entry of earlier) {
    const at = pool.indexOf(activityKey(entry))
    assert.ok(at >= 0, label + ': activity entry kept: ' + json(entry))
    pool.splice(at, 1)
  }
}

/**
 * A start by hand, as core takes it: taskPort.check BEFORE the connector starts the session. Answers the check and the bridge
 * count around it, so a refusal proves zero connector calls.
 */
async function startAttempt(tb, { taskId, stepId }) {
  const bridgeBefore = await tb.call('coreBridgeCount')
  const check = await tb.call('b07PortCheck', { args: { taskId, ...(stepId === undefined ? {} : { stepId }) } })
  return { check, bridgeBefore, bridgeAfterCheck: await tb.call('coreBridgeCount') }
}
/** Task `id`'s own Session says where its steps run: all of them, or `name` alone. Answers the tool's value. */
async function places(tb, id, taskSession, name) {
  const out = await ownStep(tb, taskSession, { taskId: id, action: STEP.place, place: PLACE, ...(name === undefined ? {} : { stepId: stepOf(await tb.task(id), name).id }) })
  assert.equal(out.value?.ok, true, 'precondition: the place is taken: ' + json(out))
  return out.value
}
/** What the board asked the connector since bridge call `from` of starts and messages: [op, step id, session id of a message]. */
const askedOf = async (tb, from) => (await tb.call('coreBridgeCalls', { from })).filter((c) => [FAKE_CORE.sessionStart, FAKE_CORE.sessionMessage].includes(c.op)).map((c) => [c.op, c.args.stepId, c.args.sessionId])

/** The task-role tool definition in taskSession's own scope. */
const ownStep = (tb, taskSession, args) => tb.call('tool', { sessionId: taskSession, name: TOOL.step, args })
/** The board state a refusal must not change. */
async function boardSnapshot(tb) {
  return {
    revision: (await tb.read()).revision,
    stored: json(await tb.storedBoard()),
    bindings: json(await tb.storedBindings()),
    bridge: await tb.call('coreBridgeCount'),
    creates: (await tb.call('b07TaskSessions')).length,
  }
}
function assertSnapshotUnchanged(before, after, label) {
  assert.equal(after.revision, before.revision, label + ': no revision')
  assert.equal(after.stored, before.stored, label + ': stored board unchanged')
  assert.equal(after.bindings, before.bindings, label + ': bindings unchanged')
  assert.equal(after.creates, before.creates, label + ': task Session count unchanged')
  assert.equal(after.bridge, before.bridge, label + ': no connector call')
}
/** A task-role taskboard_step call refused {code, field}, changing nothing and stopping/releasing nothing. */
async function refusedTaskStep(tb, label, { sessionId, args, code, field }) {
  const before = await boardSnapshot(tb)
  const out = await ownStep(tb, sessionId, args)
  assert.equal(out.missing, undefined, label + ': taskboard_step is mounted in the task Session')
  assert.equal(out.threw, undefined, label + ': returns a refusal value, never throws: ' + json(out.threw))
  const expected = { ok: false, code, ...(field === undefined ? {} : { field }) }
  const got = { ok: out.value?.ok, code: out.value?.code, ...(field === undefined ? {} : { field: out.value?.field }) }
  assert.deepEqual(got, expected, label + ': ' + json(out.value))
  const after = await boardSnapshot(tb)
  assertSnapshotUnchanged(before, after, label)
  assert.deepEqual(await sessionOps(tb, before.bridge), [], label + ': no stop/release side effect')
  return out.value
}

// ============================================================================================= B07-1

row(world, 'B07-1', 'two steps, run by the board, continuity', 'a two-stage task with its own task Session: that Session says where the steps run, and the board starts step 1 and binds only that work session to it; handed in, step 1 is done, its session stopped and kept on the task, the stage advanced and step 2 at work in a new session bound to it alone, with no turn of the task Session; taskSessionId, task, task-session count, history/activity stay and there is no compaction; final completion and card/board/stored state verified', async (tb) => {
  await setListed(tb, [])
  const created = await addProcedure(tb, 'b07 two-stage', DATA.procedure)
  const A = created.id
  const handoff = created.handoff
  assert.equal(handoff?.ok, true, 'add handoff creates the task Session: ' + json(created))
  const taskSession = handoff.taskSessionId
  assert.ok(typeof taskSession === 'string' && taskSession.length > 0, 'a task Session id: ' + json(handoff))
  assert.equal(await tb.call('b07TaskSessionOf', { taskId: A }), taskSession, 'the board port binds the handoff Session')
  assert.equal(await taskSessionInStore(tb, A), taskSession, 'the stored card carries that taskSessionId')
  const createsBefore = (await tb.call('b07TaskSessions')).length
  assert.equal(createsBefore, 1)

  // Seed the board history marker and the task Session history marker/baseline.
  await tb.ok(TOOL.update, { id: A, note: DATA.note })
  await tb.call('turn', { sessionId: taskSession, text: DATA.historyMarker })
  const baseline = await historyOf(tb, taskSession)
  assert.ok(baseline.userTexts.some((text) => text.includes(DATA.historyMarker)), 'precondition: the marker is in the task Session history')
  assert.equal((await tb.task(A)).note, DATA.note, 'the note marker is stored')
  const baseActivity = (await tb.task(A)).activity ?? []
  const idsBefore = (await tb.read()).tasks.map((t) => t.id)
  /** No new task Session, no replaced/extra task, no compaction; history and activity stay continuous. */
  async function assertContinuous(label, activity = baseActivity) {
    assert.equal((await tb.call('b07TaskSessions')).length, createsBefore, label + ': no new task Session')
    assert.equal(await tb.call('b07TaskSessionOf', { taskId: A }), taskSession, label)
    assert.equal(await taskSessionInStore(tb, A), taskSession, label)
    assert.deepEqual((await tb.read()).tasks.map((t) => t.id), idsBefore, label + ': no replaced or extra task')
    assert.equal((await tb.task(A)).note, DATA.note, label)
    const history = await historyOf(tb, taskSession)
    assertHistoryKeeps(baseline, history, label)
    assert.ok(history.userTexts.some((text) => text.includes(DATA.historyMarker)), label + ': the marker is still in the same Session')
    assert.deepEqual(await compactionOf(tb, taskSession), [], label + ': no compaction')
    const now = (await tb.task(A)).activity ?? []
    assertActivityKeeps(activity, now, label)
    return { history, activity: now }
  }

  // The restricted task-role step tool is mounted in this task Session's scope; no main management tool is.
  const visible = await tb.call('visibleTools', { sessionId: taskSession, names: TOOLS })
  assert.deepEqual(visible, Object.fromEntries(TOOLS.map((n) => [n, n === TOOL.step])), 'task Session scope sees just its own taskboard_step among the main tool names: ' + json(visible))

  // ---- the place, and step 1 by the board
  const card0 = await tb.task(A)
  const step1 = stepOf(card0, 'Draft').id
  const step2 = stepOf(card0, 'Final').id
  assert.deepEqual([card0.procedure.stage, stepOf(card0, 'Draft').status, stepOf(card0, 'Final').status], [0, P.inProgress, P.pending], 'precondition: stage 1 open, stage 2 pending')
  const startMark = await tb.call('coreBridgeCount')
  const placed = await places(tb, A, taskSession)
  assert.deepEqual(Object.keys(placed).sort(), [...RESULT_KEYS].sort(), 'same step result shape as main: ' + json(Object.keys(placed)))
  assert.deepEqual([placed.task.id, placed.sessions], [A, []], 'task is the card view, and no session ended')
  const { s: worker1, bindingId: binding1 } = await onStep(tb, A, 'Draft')
  assert.deepEqual(await askedOf(tb, startMark), [[FAKE_CORE.sessionStart, step1, undefined]], 'one start, for step 1')

  const card1 = await tb.task(A)
  assert.equal(card1.procedure.stage, 0)
  assert.deepEqual(card1.sessions.map((s) => [s.bindingId, s.sessionId, s.stepId, s.state]), [[binding1, worker1, step1, 'running']], 'only that work session bound, to step 1')
  assert.deepEqual([stepOf(card1, 'Draft').status, stepOf(card1, 'Draft').sessions], [P.inProgress, [binding1]])
  assert.deepEqual([stepOf(card1, 'Final').status, stepOf(card1, 'Final').sessions, stepOf(card1, 'Final').workers ?? []], [P.pending, [], []])
  const stored1 = await bindingOf(tb, binding1)
  assert.deepEqual([stored1.taskId, stored1.sessionId, stored1.targetId, stored1.endpointEpoch, stored1.stepId, stored1.endedAt, stored1.endReason], [A, worker1, TARGET.a.targetId, TARGET.a.endpointEpoch, step1, null, null])
  assert.equal(typeof stored1.attachedAt, 'number')
  assert.deepEqual(await tb.storedBindings().then((all) => all.filter((b) => b.taskId === A).map((b) => b.bindingId)), [binding1], 'exactly one binding for A')

  // ---- step 1 handed in, and step 2 by the board
  const mark1 = await tb.call('coreBridgeCount')
  const { task: cardAfter1 } = await handIn(tb, A, 'Draft')
  assert.deepEqual([cardAfter1.status, cardAfter1.procedure.stage, cardAfter1.procedure.complete], [STATUS.inProgress, 1, false])
  await assertStoppedAndKept(tb, mark1, worker1, binding1)
  const kept1 = await bindingOf(tb, binding1)
  assert.ok(kept1.keptAt >= kept1.attachedAt, 'kept after its start')
  const { s: worker2, bindingId: binding2 } = await onStep(tb, A, 'Final')
  assert.ok(worker2 !== worker1 && binding2 !== binding1, 'a new session')
  assert.deepEqual(await askedOf(tb, mark1), [[FAKE_CORE.sessionStart, step2, undefined]], 'one start, for step 2, where the first one ran')
  const card2 = await tb.task(A)
  const board2 = (await tb.board()).tasks.find((t) => t.id === A)
  assert.ok(board2, 'the board route lists A')
  for (const [where, view] of [['read card', card2], ['board', board2]]) {
    assert.equal(view.procedure.stage, 1, where + ': stage index')
    const [d, f] = [stepOf(view, 'Draft'), stepOf(view, 'Final')]
    assert.deepEqual([d.status, d.sessions, d.workers, d.run ?? 1], [P.done, [], [worker1], 1], where + ': step 1 stays done with no active session and keeps its worker')
    assert.deepEqual([f.status, f.sessions, f.workers, f.run ?? 1], [P.inProgress, [binding2], [worker2], 1], where + ': only step 2 holds the new binding')
    assert.deepEqual(view.sessions.map((s) => [s.bindingId, s.sessionId, s.stepId, s.state]), [[binding1, worker1, null, 'idle'], [binding2, worker2, step2, 'running']], where + ': the kept binding on no step and the new one')
  }
  const storedOld = await bindingOf(tb, binding1)
  assert.deepEqual([storedOld.endedAt, storedOld.stepId, storedOld.keptAt], [null, null, kept1.keptAt], 'old binding stays kept: ' + json(storedOld))
  const storedNew = await bindingOf(tb, binding2)
  assert.deepEqual([storedNew.taskId, storedNew.sessionId, storedNew.targetId, storedNew.endpointEpoch, storedNew.stepId, storedNew.endedAt, storedNew.endReason], [A, worker2, TARGET.a.targetId, TARGET.a.endpointEpoch, step2, null, null])
  assert.equal(typeof storedNew.attachedAt, 'number')
  const { history: historyAfter1, activity: activityAfter1 } = await assertContinuous('after step 1')
  assert.equal(historyAfter1.count, baseline.count, 'nothing came to the task Session meanwhile')

  // The same task Session still takes an ordinary turn after step 1 (history continues in it).
  await tb.call('turn', { sessionId: taskSession, text: DATA.secondMarker })
  const historyAfterTurn = await historyOf(tb, taskSession)
  assertHistoryKeeps(historyAfter1, historyAfterTurn, 'after the second task-Session turn')
  assert.ok(historyAfterTurn.userTexts.some((text) => text.includes(DATA.secondMarker)), 'both markers in the same Session history')

  // ---- step 2 (the last one) handed in, and the final state
  const mark2 = await tb.call('coreBridgeCount')
  await handIn(tb, A, 'Final')
  await assertStoppedAndKept(tb, mark2, worker2, binding2)
  assert.deepEqual([await sessionOps(tb, mark2, worker1), await askedOf(tb, mark2)], [[], []], 'the end of step 2 does nothing to the session kept from step 1, and starts none')
  const finalCard = await tb.task(A)
  const finalBoard = (await tb.board()).tasks.find((t) => t.id === A)
  for (const [where, view] of [['final read card', finalCard], ['final board', finalBoard]]) {
    assert.deepEqual([view.status, view.procedure.stage, view.procedure.complete], [STATUS.inProgress, DATA.procedure.length, true], where + ': the completed procedure stands past its last stage, its result not handed in yet')
    assert.deepEqual([workingOf(view), keptOf(view)], [[], [worker1, worker2]], where + ': no worker at work, both kept')
    for (const [name, worker] of [['Draft', worker1], ['Final', worker2]]) {
      const s = stepOf(view, name)
      assert.deepEqual([s.status, s.sessions, s.workers, s.run ?? 1], [P.done, [], [worker], 1], where + ': step ' + name)
    }
  }
  const allBindings = (await tb.storedBindings()).filter((b) => b.taskId === A)
  assert.deepEqual(allBindings.map((b) => [b.bindingId, b.endReason, b.endedAt !== null]).sort(), [[binding1, null, false], [binding2, null, false]].sort(), 'both bindings kept: ' + json(allBindings))
  const { history: finalHistory, activity: finalActivity } = await assertContinuous('final', activityAfter1)
  assert.ok(finalHistory.userTexts.some((text) => text.includes(DATA.secondMarker)), 'history remains continuous across both steps')
  assert.ok(finalActivity.length > activityAfter1.length, 'activity grew with step 2')
})

// ============================================================================================= B07-2: start check

row(world, 'B07-2-START', 'refused starts before the connector', 'a start by hand of a task whose procedure is under way, with omitted stepId, the current step that stands without a session, a later-stage step, another task B\'s step, a previous-stage step after advancing and an already occupied current step, is refused ' + CODE.byBoard + ' on stepId with a hint at taskPort.check before any connector start: zero connector bridge calls, zero new bindings, stored board and revision unchanged; once its procedure is through, a start without a step passes', async (tb) => {
  await setListed(tb, [])
  const { id: A, handoff } = await addProcedure(tb, 'b07 start A', DATA.procedure)
  const B = (await addProcedure(tb, 'b07 start B', DATA.otherProcedure)).id
  const stepA1 = stepOf(await tb.task(A), 'Draft').id
  const stepA2 = stepOf(await tb.task(A), 'Final').id
  const stepB1 = stepOf(await tb.task(B), 'Other').id
  assert.notEqual(stepA1, stepB1)

  async function refusedStarts(table) {
    await tb.quiet()
    await inputs(table, async (label, stepId) => {
      const before = await boardSnapshot(tb)
      const attempt = await startAttempt(tb, { taskId: A, stepId })
      assert.deepEqual([refusalOf(attempt.check), typeof attempt.check.hint], [{ ok: false, ...BY_BOARD }, 'string'], label + ': ' + json(attempt.check))
      assert.equal(attempt.bridgeBefore, attempt.bridgeAfterCheck, label + ': the refused check made no connector call')
      assertSnapshotUnchanged(before, await boardSnapshot(tb), label)
    })
  }

  await refusedStarts([['omitted stepId', undefined], ['the current step, without a session', stepA1], ['later-stage step', stepA2], ['another task\'s step', stepB1]])
  await places(tb, A, handoff.taskSessionId)
  await onStep(tb, A, 'Draft')
  await refusedStarts([['the current step at work', stepA1]])
  await handIn(tb, A, 'Draft')
  const { s: worker2 } = await onStep(tb, A, 'Final')
  await refusedStarts([['omitted stepId after advancing', undefined], ['previous-stage step after advancing', stepA1], ['already-occupied current step', stepA2]])
  assert.equal((await onStep(tb, A, 'Final')).s, worker2, 'the occupied worker stays bound to step 2')
  await handIn(tb, A, 'Final')
  await tb.quiet()
  assert.deepEqual((await startAttempt(tb, { taskId: A })).check, { ok: true }, 'the procedure is through')
})

// ============================================================================================= B07-2: commit race

row(world, 'B07-2-RACE', 'commit-time revalidation', 'the board staffs step 1 while another start of it was under way: the late port.attach of that one\'s worker is refused STEP_ALREADY_STAFFED (field stepId) with zero new binding, no board/revision change and no stop/release connector side effect; the winner binding remains the only one', async (tb) => {
  await setListed(tb, [])
  const { id: A, handoff } = await addProcedure(tb, 'b07 race', DATA.procedure)
  const step1 = stepOf(await tb.task(A), 'Draft').id
  const late = FIXTURE.remoteSession()
  await setListed(tb, [late])
  await places(tb, A, handoff.taskSessionId, 'Draft')
  const { s: winner, bindingId: winnerBinding } = await onStep(tb, A, 'Draft')
  await tb.quiet()

  const before = await boardSnapshot(tb)
  const lateOut = await tb.call('b07PortAttach', { args: { taskId: A, stepId: step1, targetId: TARGET.a.targetId, endpointEpoch: TARGET.a.endpointEpoch, sessionId: late } })
  assert.deepEqual(refusalOf(lateOut), { ok: false, code: CODE.alreadyStaffed, field: STEP_FIELD }, 'late attach refused after the step was occupied: ' + json(lateOut))
  const after = await boardSnapshot(tb)
  // The attach reads the connector's list; it asks nothing else of it.
  assertSnapshotUnchanged({ ...before, bridge: after.bridge }, after, 'the late attach')
  assert.deepEqual([await sessionOps(tb, before.bridge), await askedOf(tb, before.bridge)], [[], []], 'no connector side effect')
  const card = await tb.task(A)
  assert.deepEqual(card.sessions.map((s) => [s.bindingId, s.sessionId, s.stepId]), [[winnerBinding, winner, step1]], 'the winner remains the only binding')
  assert.deepEqual(stepOf(card, 'Draft').sessions, [winnerBinding])
  assert.equal((await tb.storedBindings()).filter((b) => b.sessionId === late).length, 0, 'the late worker never binds')
  await setListed(tb, [])
})

// ============================================================================================= B07-2: task-role misuse

row(world, 'B07-2-TOOL', 'restricted task-role taskboard_step', 'the task Session declares taskboard_step {taskId, stepId, action, place?, expectedVersion?, note?, newSession?, block?} and no stages, only in a task scope; another task\'s taskId and a missing taskId are refused by core\'s guard, another task\'s stepId STEP_NOT_FOUND, stages invalid-input and action revise invalid-input, every refusal changing nothing; main keeps its own taskboard_step with stages/revise and the same result shape', async (tb) => {
  await setListed(tb, [])
  const createdA = await addProcedure(tb, 'b07 tool A', DATA.procedure)
  const createdB = await addProcedure(tb, 'b07 tool B', DATA.otherProcedure)
  const A = createdA.id
  const B = createdB.id
  const sessionA = createdA.handoff.taskSessionId
  const sessionB = createdB.handoff.taskSessionId
  assert.ok(sessionA && sessionB)
  const cardA = await tb.task(A)
  const cardB = await tb.task(B)
  const stepA = stepOf(cardA, 'Draft').id
  const stepB = stepOf(cardB, 'Other').id

  // Declaration and scope inventory: only the task Session's own step tool shares main's name.
  const params = await tb.call('toolParameters', { sessionId: sessionA, name: TOOL.step })
  assert.ok(params?.properties, 'task-role taskboard_step parameters: ' + json(params))
  assert.equal(params.properties.taskId?.type, 'string', 'taskId is declared by the guard: ' + json(params))
  assert.ok(params.required?.includes('taskId'), 'taskId is required: ' + json(params.required))
  for (const field of ['stepId', 'action', 'place', 'expectedVersion', 'note', 'newSession', 'block']) assert.ok(Object.hasOwn(params.properties, field), 'declares ' + field + ': ' + json(params.properties))
  assert.ok(!Object.hasOwn(params.properties, 'stages'), 'task-role step tool must not accept stages: ' + json(Object.keys(params.properties)))
  const taskVisible = await tb.call('visibleTools', { sessionId: sessionA, names: [...new Set([...TOOLS, ...OWN_TOOLS])] })
  const taskExpected = Object.fromEntries([...new Set([...TOOLS, ...OWN_TOOLS])].map((n) => [n, OWN_TOOLS.includes(n)]))
  assert.deepEqual(taskVisible, taskExpected, 'task Session scope: the own tools only (own append, own report and taskboard_step included), no management tool: ' + json(taskVisible))
  const mainVisible = await tb.call('visibleTools', { sessionId: tb.manager, names: [...new Set([...TOOLS, ...OWN_TOOLS])] })
  assert.deepEqual(mainVisible, Object.fromEntries([...new Set([...TOOLS, ...OWN_TOOLS])].map((n) => [n, TOOLS.includes(n)])), 'main scope: the eleven main tools (its own append and taskboard_step included), no own-only tool: ' + json(mainVisible))
  assert.deepEqual([...new Set((await tb.call('coreTaskRoles')).taskTools)].sort(), [...OWN_TOOLS].sort(), 'every task tool registration names an own tool: ' + json(await tb.call('coreTaskRoles')))
  const mainParams = await tb.call('toolParameters', { sessionId: tb.manager, name: TOOL.step })
  assert.ok(Object.hasOwn(mainParams?.properties ?? {}, 'stages'), 'main taskboard_step still declares stages: ' + json(Object.keys(mainParams?.properties ?? {})))

  // Direct misuse through the registered task-role tool in task A's Session.
  await tb.quiet()
  const before = {
    revision: (await tb.read()).revision,
    stored: json(await tb.storedBoard()),
    bridge: await tb.call('coreBridgeCount'),
    creates: (await tb.call('b07TaskSessions')).length,
    notices: await tb.noticeMark(),
  }
  const misuse = [
    ['missing taskId', sessionA, { stepId: stepA, action: STEP.done }, { threw: 'task-id-required' }],
    ['another task\'s taskId', sessionA, { taskId: B, stepId: stepA, action: STEP.done }, { threw: 'task-not-owned' }],
    ['own taskId, another task\'s stepId', sessionA, { taskId: A, stepId: stepB, action: STEP.done }, { value: { ok: false, code: CODE.stepNotFound, field: STEP_FIELD } }],
    ['stages on done', sessionA, { taskId: A, stepId: stepA, action: STEP.done, stages: bodyOf('b07 hijack', [['X']]).stages }, { value: { ok: false, code: PROC.code.invalidInput, field: 'stages' } }],
    ['revise with stages', sessionA, { taskId: A, action: STEP.revise, stages: bodyOf('b07 hijack', [['X']]).stages }, { value: { ok: false, code: PROC.code.invalidInput, field: 'stages' } }],
    ['action revise without stages', sessionA, { taskId: A, action: STEP.revise }, { value: { ok: false, code: PROC.code.invalidInput } }],
  ]
  await inputs(misuse, async (label, sessionId, args, expected) => {
    const out = await tb.call('tool', { sessionId, name: TOOL.step, args })
    assert.equal(out.missing, undefined, label + ': taskboard_step is mounted in the task Session')
    if (expected.threw !== undefined) {
      assert.equal(out.threw?.code, expected.threw, label + ': ' + json(out))
    } else {
      assert.equal(out.threw, undefined, label + ': returns a refusal value, never throws: ' + json(out.threw))
      assert.deepEqual({ ok: out.value?.ok, code: out.value?.code, ...(expected.value.field === undefined ? {} : { field: out.value?.field }) }, expected.value, label + ': ' + json(out.value))
    }
    assert.equal((await tb.read()).revision, before.revision, label + ': no revision')
    assert.equal(json(await tb.storedBoard()), before.stored, label + ': stored board unchanged')
    assert.equal(await tb.call('coreBridgeCount'), before.bridge, label + ': no connector call')
    assert.equal((await tb.call('b07TaskSessions')).length, before.creates, label + ': no task Session change')
  })
  assert.deepEqual((await tb.call('coreNotices', { from: before.notices })).filter((n) => !n.startedTurn), [], 'no new notice')
  assert.equal(stepOf(await tb.task(A), 'Draft').status, P.inProgress)
  assert.equal(stepOf(await tb.task(B), 'Other').status, P.inProgress)

  // Main keeps its full taskboard_step: revise still adds to a task's later stages, and a redo returns the same shape.
  const revised = await tb.tool(TOOL.step, { taskId: B, action: STEP.revise, stages: bodyOf('b07 revised', [['Later'], ['X']]).stages })
  assert.equal(revised?.ok, true, 'main taskboard_step still revises: ' + json(revised))
  assert.deepEqual((await tb.task(B)).procedure.stages.map((s) => s.steps.map((x) => x.name)), [['Other'], ['Later'], ['X']])

  const C = await addProcedure(tb, 'b07 main shape', [['Only'], ['Next']])
  await places(tb, C.id, C.handoff.taskSessionId, 'Only')
  const { s: workerC } = await onStep(tb, C.id, 'Only')
  const { task: cardC } = await handIn(tb, C.id, 'Only')
  assert.equal(cardC.procedure.stage, 1, 'precondition: the next stage is current')
  const mainRedo = await tb.tool(TOOL.step, { taskId: C.id, stepId: stepOf(cardC, 'Only').id, action: STEP.redo })
  assert.equal(mainRedo?.ok, true, 'main taskboard_step redo works: ' + json(mainRedo))
  assert.deepEqual(Object.keys(mainRedo).sort(), [...RESULT_KEYS].sort(), 'main step result shape unchanged')
  assert.deepEqual([mainRedo.task.procedure.stage, stepOf(mainRedo.task, 'Only').status, stepOf(mainRedo.task, 'Next').status], [0, P.inProgress, P.pending])
  assert.equal((await onStep(tb, C.id, 'Only')).s, workerC, 'the session that did it has it again')
})
// ============================================================================================= B07-2: owner step review

row(world, 'B07-2-REVIEW', 'owner step review cannot be bypassed', 'the task-role skip of a review step, at work or without a session, only asks the owner: the step and its running worker stand as they did and nothing is stopped; while a review step is with the owner, done of it is refused ' + CODE.byBoard + ' and redo of it or of an earlier non-review step OWNER_REVIEW_REQUIRED, each on field stepId with nothing written and no close/stop side effect; redone once the owner approved it, its approval is gone and it comes to them again', async (tb) => {
  await setListed(tb, [])

  // (a) Skip of a review-flagged current step while it is in_progress, at work or without a session.
  await inputs([['at work', true], ['without a session', false]], async (label, isAtWork) => {
    const { id, handoff } = await addProcedure(tb, 'b07 skip review ' + label, [[reviewStep('R')]])
    if (isAtWork) { await places(tb, id, handoff.taskSessionId); await onStep(tb, id, 'R') }
    await tb.quiet()
    const [before, from] = [stepOf(await tb.task(id), 'R'), await tb.call('coreBridgeCount')]
    const out = await ownStep(tb, handoff.taskSessionId, { taskId: id, stepId: before.id, action: STEP.skip, note: 'fbtest b07 not needed' })
    assert.equal(out.value?.ok, true, json(out))
    await tb.quiet()
    const after = stepOf(await tb.task(id), 'R')
    assert.deepEqual([after.status, after.sessions, await sessionOps(tb, from)], [before.status, before.sessions, []], 'the step and its worker stand as they did')
    assert.ok(await stepCard(tb, id), 'the owner is asked')
    await answerSteps(tb, id, PROC.card.skip.keep)
  })

  // (b) Two stages: an earlier non-review step A, then a review step R that is with the owner.
  const { id: A, handoff } = await addProcedure(tb, 'b07 review flow', [['A'], [reviewStep('R')]])
  const taskSession = handoff.taskSessionId
  await places(tb, A, taskSession)
  await handIn(tb, A, 'A')
  const { task: awaiting, s: workerR, bindingId: bindingR } = await handIn(tb, A, 'R')
  const [stepA, stepR] = ['A', 'R'].map((name) => stepOf(awaiting, name).id)
  const recordId = stepOf(awaiting, 'R').review_record?.id
  assert.deepEqual([stepOf(awaiting, 'R').status, Boolean(recordId), stepOf(awaiting, 'R').sessions], [P.awaitingReview, true, [bindingR]], 'precondition: the review step awaits the owner with its session attached: ' + json(awaiting.procedure))
  await tb.quiet()
  await inputs([
    ['done of a step awaiting owner review', stepR, STEP.done, BY_BOARD], ['redo of a step awaiting owner review', stepR, STEP.redo, OWNER_REVIEW],
    ['redo of an earlier non-review step while a current-stage step awaits owner review', stepA, STEP.redo, OWNER_REVIEW],
  ], (label, stepId, action, refusal) => refusedTaskStep(tb, label, { sessionId: taskSession, args: { taskId: A, stepId, action }, ...refusal }))
  const stillAwaiting = await tb.task(A)
  assert.deepEqual([stepOf(stillAwaiting, 'R').status, stepOf(stillAwaiting, 'R').review_record?.id, stepOf(stillAwaiting, 'R').sessions, stepOf(stillAwaiting, 'A').status], [P.awaitingReview, recordId, [bindingR], P.done], 'nothing changed while the review awaited the owner')

  // (c) The owner approves the step review; redone after that it needs a new one.
  const approved = await approve(tb, { taskId: A, expectedVersion: stillAwaiting.version, reviewId: recordId })
  assert.equal(approved.status, ROUTE.status.ok, 'precondition: the owner approves the step review: ' + approved.text)
  const afterApprove = await tb.task(A)
  assert.deepEqual([stepOf(afterApprove, 'R').status, stepOf(afterApprove, 'R').decision], [P.done, PROC.decision.approved], 'precondition: the approved step is done: ' + json(afterApprove.procedure))
  const redone = await ownStep(tb, taskSession, { taskId: A, stepId: stepR, action: STEP.redo })
  assert.equal(redone.value?.ok, true, json(redone))
  assert.equal(stepOf(redone.value.task, 'R').decision, undefined, 'its approval is gone')
  assert.equal((await onStep(tb, A, 'R')).s, workerR)
  const { task: again } = await handIn(tb, A, 'R')
  assert.equal(stepOf(again, 'R').status, P.awaitingReview, 'with the owner again')
  assert.notEqual(stepOf(again, 'R').review_record.id, recordId, 'a new review')
})

// ============================================================================================= B07-2: own step block

row(world, 'B07-2-STEP-BLOCK', 'task-role step block rules', 'task-role taskboard_step block refuses main\'s projected userFeedback hook invalid-input on block.hook and writes nothing; a linked {cardId, questionId} hook accepted by core taskCards.isOpen (asked for the task\'s own Session) is stored on the step as {kind:userFeedback, requestId:<block id>, card:{cardId,questionId}}; a step with a pending owner userFeedback hook (linked, or main\'s projected hook on a step) refuses task-role step block OWNER_QUESTION_PENDING on taskId and nothing changes', async (tb) => {
  await setListed(tb, [])
  const created = await addProcedure(tb, 'b07 step block', [['Step']])
  const A = created.id
  const taskSession = created.handoff.taskSessionId
  const stepA = stepOf(await tb.task(A), 'Step').id

  // Main-style projected userFeedback hook is refused invalid-input on block.hook and changes nothing.
  const projected = {
    reason: 'fbtest b07 projected owner question',
    hook: { kind: 'userFeedback', question: { question: 'fbtest b07 may I go on?', options: [{ label: 'yes' }] } },
  }
  await tb.quiet()
  await refusedTaskStep(tb, 'projected userFeedback hook on task-role step block', {
    sessionId: taskSession,
    args: { taskId: A, stepId: stepA, action: STEP.block, block: projected },
    code: CODE.invalidInput,
    field: 'block.hook',
  })
  assert.equal(stepOf(await tb.task(A), 'Step').status, P.inProgress, 'the step stays in_progress')

  // Linked own card question: only when core taskCards.isOpen accepts it for the task's own Session.
  const cardId = 'fbtest-b07-card-' + unique()
  const questionId = 'fbtest-b07-question-' + unique()
  await tb.call('b07FileCard', { sessionId: taskSession, taskId: A, cardId, questionId, open: true })
  const isOpenBefore = (await tb.call('b07IsOpenCalls')).length
  const linked = await ownStep(tb, taskSession, {
    taskId: A, stepId: stepA, action: STEP.block,
    block: { reason: 'fbtest b07 wait for the owner', hook: { kind: 'userFeedback', cardId, questionId } },
  })
  assert.equal(linked.threw, undefined, 'linked step block returns: ' + json(linked.threw))
  assert.equal(linked.value?.ok, true, 'linked step block accepted: ' + json(linked.value))
  assert.deepEqual(Object.keys(linked.value).sort(), [...RESULT_KEYS].sort(), 'same step result shape')
  assert.equal(linked.value.task.id, A)
  const linkedStored = (await storedTask(tb, A)).procedure.stages.flatMap((s) => s.steps).find((s) => s.id === stepA)
  assert.equal(linkedStored.status, P.blocked, 'the step is blocked: ' + json(linkedStored))
  const block = linkedStored.block
  assert.ok(block && String(block.id).startsWith('block:'), 'the step carries its block id: ' + json(block))
  assert.equal(block.reason, 'fbtest b07 wait for the owner')
  assert.deepEqual(block.hook, { kind: 'userFeedback', requestId: block.id, card: { cardId, questionId } }, 'linked hook stored normalized with requestId and card')
  assert.equal(block.unlockedAt ?? null, null, 'the owner question is pending')
  const asked = (await tb.call('b07IsOpenCalls')).slice(isOpenBefore)
  assert.ok(asked.some((call) => call.sessionId === taskSession && call.taskId === A && call.cardId === cardId && call.questionId === questionId), 'taskCards.isOpen asked for the task\'s own Session, task, card and question: ' + json(asked))

  // A pending linked owner userFeedback hook refuses a later task-role step block.
  await tb.quiet()
  await refusedTaskStep(tb, 'task-role step block when the step has a pending linked userFeedback hook', {
    sessionId: taskSession,
    args: { taskId: A, stepId: stepA, action: STEP.block, block: { reason: 'fbtest b07 a later wait', hook: { kind: 'time', at: '2099-01-01T00:00:00Z' } } },
    ...OWNER_QUESTION_PENDING,
  })

  // A step seeded with a pending main-style projected owner userFeedback hook also refuses a task-role step block.
  const other = await addProcedure(tb, 'b07 step block seeded', [['Step']])
  const B = other.id
  const sessionB = other.handoff.taskSessionId
  const stepB = stepOf(await tb.task(B), 'Step').id
  const seeded = await tb.call('b07SeedStepBlock', {
    taskId: B, stepId: stepB, reason: 'fbtest b07 seeded projected question',
    question: { question: 'fbtest b07 seeded question?', options: [{ label: 'yes' }] },
  })
  assert.equal(seeded?.ok, true, 'precondition: the step is seeded with a pending projected owner userFeedback hook')
  assert.equal(stepOf(await tb.task(B), 'Step').status, P.blocked, 'precondition: the seeded step is blocked on the owner question')
  await tb.quiet()
  await refusedTaskStep(tb, 'task-role step block when the step has a pending projected userFeedback hook', {
    sessionId: sessionB,
    args: { taskId: B, stepId: stepB, action: STEP.block, block: { reason: 'fbtest b07 another wait', hook: { kind: 'time', at: '2099-01-01T00:00:00Z' } } },
    ...OWNER_QUESTION_PENDING,
  })
  assert.equal(stepOf(await tb.task(B), 'Step').status, P.blocked, 'the seeded pending step stays blocked')
  await setListed(tb, [])
})

// ============================================================================================= B07-2: parallel isolation

row(world, 'B07-2-PARALLEL', 'the end of a step isolates the sibling', 'with same-stage steps s1 and s2 both at work in running work sessions, s1 handed in stops only s1\'s worker (no release) and keeps its binding on no step; s2\'s binding stays active and its running worker is never stopped or released; taskSessionId is unchanged, the task stays in_progress with s2 still in_progress and its binding current, no new task or task Session and no compaction', async (tb) => {
  await setListed(tb, [])
  const created = await addProcedure(tb, 'b07 parallel isolation', [['s1', 's2']])
  const A = created.id
  const taskSession = created.handoff.taskSessionId
  await places(tb, A, taskSession)
  const [{ s: worker1, bindingId: binding1 }, { s: worker2, bindingId: binding2 }] = [await onStep(tb, A, 's1'), await onStep(tb, A, 's2')]
  const before = await tb.task(A)
  const s2 = stepOf(before, 's2').id
  assert.deepEqual([before.status, before.procedure.stage], [STATUS.inProgress, 0])
  assert.deepEqual(sessionIdsOf(before).sort(), [worker1, worker2].sort(), 'precondition: both work sessions active')
  assert.deepEqual([stepOf(before, 's1').sessions, stepOf(before, 's2').sessions], [[binding1], [binding2]])
  const idsBefore = (await tb.read()).tasks.map((t) => t.id)
  const createsBefore = (await tb.call('b07TaskSessions')).length
  await tb.quiet()
  const mark = await tb.call('coreBridgeCount')
  const markNotices = await tb.noticeMark()
  await handIn(tb, A, 's1')

  // Connector isolation: worker1 only is stopped, never released; worker2 is untouched.
  const ops = await sessionOps(tb, mark)
  await assertStoppedAndKept(tb, mark, worker1, binding1)
  assert.deepEqual(ops.map((c) => c.args?.sessionId), [worker1], 'no stop/release of any other session')
  const active2 = await bindingOf(tb, binding2)
  assert.deepEqual([active2.sessionId, active2.stepId, active2.taskId, active2.endedAt, active2.endReason], [worker2, s2, A, null, null], 's2 binding unchanged and active')
  assert.deepEqual(await askedOf(tb, mark), [], 'nothing is started or sent')

  // Re-read card and board.
  const card = await tb.task(A)
  const board = (await tb.board()).tasks.find((t) => t.id === A)
  for (const [where, view] of [['card', card], ['board', board]]) {
    assert.deepEqual([view.status, view.procedure.stage], [STATUS.inProgress, 0], where + ': task and stage stay')
    assert.deepEqual([stepOf(view, 's1').status, stepOf(view, 's1').sessions], [P.done, []], where + ': s1 done')
    assert.deepEqual([stepOf(view, 's2').status, stepOf(view, 's2').sessions], [P.inProgress, [binding2]], where + ': s2 current with its binding')
    assert.deepEqual(view.sessions.map((s) => [s.bindingId, s.sessionId, s.stepId, s.state]), [[binding1, worker1, null, 'idle'], [binding2, worker2, s2, 'running']], where + ': s1\'s kept, s2\'s current/running')
  }
  assert.equal(await taskSessionInStore(tb, A), taskSession, 'taskSessionId unchanged')
  assert.equal(await tb.call('b07TaskSessionOf', { taskId: A }), taskSession)
  assert.equal((await tb.call('b07TaskSessions')).length, createsBefore, 'no new task Session')
  assert.deepEqual((await tb.read()).tasks.map((t) => t.id), idsBefore, 'no new or replaced task')
  assert.deepEqual(await compactionOf(tb, taskSession), [], 'no compaction invoked')
  assert.deepEqual((await tb.notices(markNotices)).filter((n) => n.wake === true || String(n.text ?? '').includes(A)), [], 'no parent-task wake/notice on a step close')
})

// ============================================================================================= B07-2: pending owner question guard

/** Step `name` waits for the owner: on a question card of the task's own Session, which that Session links, or on a projected one, seeded. */
const WAITS = Object.freeze({
  async linked(tb, id, taskSession, name) {
    const [cardId, questionId] = ['fbtest-b07-guard-card-' + unique(), 'fbtest-b07-guard-question-' + unique()]
    await tb.call('b07FileCard', { sessionId: taskSession, taskId: id, cardId, questionId, open: true })
    const out = await ownStep(tb, taskSession, {
      taskId: id, stepId: stepOf(await tb.task(id), name).id, action: STEP.block,
      block: { reason: 'fbtest b07 guard waits on own card', hook: { kind: 'userFeedback', cardId, questionId } },
    })
    assert.equal(out.value?.ok, true, 'precondition: the step is blocked on its linked owner question: ' + json(out))
  },
  async seeded(tb, id, _taskSession, name) {
    const out = await tb.call('b07SeedStepBlock', {
      taskId: id, stepId: stepOf(await tb.task(id), name).id, reason: 'fbtest b07 guard seeded owner question',
      question: { question: 'fbtest b07 guard seeded?', options: [{ label: 'yes' }] },
    })
    assert.equal(out?.ok, true, 'precondition: projected owner question seeded on the step')
  },
})
/**
 * For each way to wait, a task whose earlier step A is done and whose current step stopped and waits for the owner: the task Session's `actions`
 * ([label, step, action, refusal]) are refused, and nothing is rewound or stopped.
 */
async function refusedWhileAsked(tb, actions) {
  await setListed(tb, [])
  await inputs(Object.entries(WAITS), async (label, waits) => {
    const { id, handoff } = await addProcedure(tb, 'b07 guard ' + label, [['A'], ['Step']])
    const taskSession = handoff.taskSessionId
    await places(tb, id, taskSession)
    await handIn(tb, id, 'A')
    // A step is blocked only while none of its sessions runs.
    const { bindingId } = await stops(tb, id, 'Step')
    await waits(tb, id, taskSession, 'Step')
    const view = await tb.task(id)
    const standing = async (card) => [stepOf(card, 'A').status, stepOf(card, 'Step').status, stepOf(card, 'Step').sessions, (await bindingOf(tb, bindingId)).endedAt]
    assert.deepEqual(await standing(view), [P.done, P.blocked, [bindingId], null], 'precondition: earlier done, current pending owner question with its worker')
    await tb.quiet()
    await inputs(actions, (what, name, action, refusal) => refusedTaskStep(tb, label + ', ' + what, { sessionId: taskSession, args: { taskId: id, stepId: stepOf(view, name).id, action }, ...refusal }))
    assert.deepEqual(await standing(await tb.task(id)), [P.done, P.blocked, [bindingId], null], 'nothing rewound or stopped')
  })
}
row(world, 'B07-2-OWN-QUESTION', 'pending owner question blocks task-role step changes', 'a current step waiting on its own pending owner userFeedback question (linked hook, or a seeded projected hook), its stopped work session still on it, refuses the task-role redo ' + CODE.ownersQuestion + ' field taskId, writing nothing and stopping/releasing nothing; redo of an earlier non-review step while the current-stage step has such a pending owner question is likewise refused ' + CODE.ownersQuestion, (tb) => refusedWhileAsked(tb, [
  ['redo', 'Step', STEP.redo, OWNER_QUESTION_PENDING], ['redo of the earlier step', 'A', STEP.redo, OWNER_QUESTION_PENDING],
]))
row(world, 'B07-2-OWN-QUESTION-DONE', 'pending owner question, done', 'a step that stopped without the line and then waits for the owner\'s answer is blocked, no longer handed over (contract §9: an open step is one of these), so the task-role done of it is refused ' + CODE.byBoard + ': the task Session cannot pass the step over the owner\'s pending question', (tb) => refusedWhileAsked(tb, [['done', 'Step', STEP.done, BY_BOARD]]))
