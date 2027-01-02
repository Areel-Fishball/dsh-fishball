/**
 * Shared steps of the procedure rows (TBP3 in ./constants.mjs): procedure bodies as test data, the library and step
 * tools, a task's step views by name, a step as the board runs it (fishball-core's DESIGN §53) and the checks the rows reuse.
 *
 * The board opens a step's work session by itself once the task's own session said where the step runs, and ends the step when that session
 * hands it in. So a row says so for each step it wants staffed (`staff`), and the others stand without a session: the board asks for their place.
 */
import assert from 'node:assert/strict'
import { FAKE_CORE, FIXTURE, JUDGE, PARALLEL, PROCEDURE, TARGET, TOOL, WAKE_ENTRY } from './constants.mjs'
import { setWorker, worker } from './cases.mjs'
import { ensureTaskSession } from './owner.mjs'
import { json } from './world.mjs'

const { action } = PROCEDURE

// ---------------------------------------------------------------- test data
/** One step; the empty instruction is its lower bound (Q9); autoJudge only when given (omitted is stored ''). */
export const stepOf = (name, { review = false, instruction = '', autoJudge } = {}) => ({ name, instruction, review, ...(autoJudge === undefined ? {} : { autoJudge }) })
/** A review step (§2.1: it ends in the owner-review loop). */
export const reviewStep = (name) => stepOf(name, { review: true })
/** Stages from a spec: one array per stage, each item a step name or a step. */
export const stagesOf = (spec) => spec.map((steps) => ({ steps: steps.map((s) => (typeof s === 'string' ? stepOf(s) : s)) }))
/** A procedure body {name, stages} with a unique name. */
export const bodyOf = (label, spec) => ({ name: FIXTURE.name(label), stages: stagesOf(spec) })
/** Test data: a well-formed procedure ID no board holds. */
export const MISSING_PROCEDURE = 'pr_00000000-0000-4000-8000-0000000000ff'

// ---------------------------------------------------------------- the library (taskboard_procedure, owner route)
/**
 * TB2a: main's taskboard_procedure modifies only Default-owned procedures; global procedures are owner-managed.
 * This legacy helper keeps the library mechanics rows on the old value shape by using the owner route for all
 * procedure mutations (its JSON body is the same {ok, revision, procedure/deleted} or refusal shape).
 */
export async function procedureTool(tb, args) {
  const r = await procedureRoute(tb, args)
  return r.json ?? { ok: false, code: 'http-' + r.status }
}
export const procedureRoute = (tb, body) => tb.post(PROCEDURE.route, body)
/** Creates a library procedure (global through the owner route, or owned by `projectId` through its Project session); answers the result's procedure. */
export async function createProcedure(tb, body, projectId) {
  if (projectId === undefined) {
    const r = await procedureRoute(tb, { action: action.create, ...body })
    assert.equal(r.status, 200, 'owner global procedure create: ' + r.text)
    return r.json.procedure
  }
  return (await tb.ok(TOOL.procedure, { action: action.create, ...body, project_id: projectId })).procedure
}
/** The list action's procedures (all, or those available to the Project `project`). */
export async function listed(tb, project) {
  if (project !== undefined) return (await tb.ok(TOOL.procedure, { action: action.list, project })).procedures
  // TB2a: main's list is Default-scoped; legacy rows that ask for every procedure read the owner board view.
  return (await tb.board()).procedures
}
export const idsOf = (list) => list.map((p) => p.id)

// ---------------------------------------------------------------- a task's procedure
/**
 * A task following `procedure` (an ID or an inline body) in `project` (omitted: Default), created in_progress (v4: stage
 * 1 opens at once, its steps in_progress with no session) unless `extra.status` says otherwise; answers its id.
 */
export const procedureTask = (tb, label, procedure, project, extra = {}) => tb.addOne(FIXTURE.title(label), { procedure, ...extra }, project)
/** The task's step views by name (a row's step names are unique). */
export const stepsOf = (task) => Object.fromEntries((task?.procedure?.stages ?? []).flatMap((s) => s.steps).map((s) => [s.name, s]))
export const stepIdOf = (task, name) => stepsOf(task)[name]?.id
/** §0: a procedure view without what the board is at with its steps now (host-derived: their wake, which moves at any stop, and why one is handed over). */
export const withoutWakes = (procedure) => procedure && { ...procedure, stages: procedure.stages.map((s) => ({ ...s, steps: s.steps.map(({ wake: _wake, handed: _handed, ...step }) => step) })) }
/** §0: asserts the named steps' statuses (the others are not checked). */
export function assertStatuses(task, expected, why = 'step statuses') {
  const views = stepsOf(task)
  assert.deepEqual(Object.fromEntries(Object.keys(expected).map((n) => [n, views[n]?.status])), expected, why + ': ' + json(task?.procedure))
}
/** A task (in_progress unless `extra.status`) with an inline procedure of `spec` (see stagesOf); answers its id. */
export const taskWith = (tb, label, spec, extra) => procedureTask(tb, label, bodyOf(label, spec), undefined, extra)

// ---------------------------------------------------------------- steps and their sessions
/** Test data: where the steps run. */
export const PLACE = Object.freeze({ target: TARGET.a.targetId, folder: '/fbtest/repo' })
/** taskboard_step `act` of task `id`'s own session, which it gets here when it has none, on step `name` (undefined: none); answers the tool's value. */
export async function ownStep(tb, id, name, act, extra = {}) {
  await ensureTaskSession(tb, id)
  const out = await tb.call('taskTool', { taskId: id, name: TOOL.step, args: { action: act, ...(name === undefined ? {} : { stepId: stepIdOf(await tb.task(id), name) }), ...extra } })
  assert.ok(!out.missing, 'precondition: this world\'s core has the task role (worldOptions, FAKE_CORE.taskRolesEnv)')
  assert.ok(!out.threw, 'the own tool answers: ' + json(out))
  return out.value
}
export async function ownStepOk(tb, id, name, act, extra) {
  const out = await ownStep(tb, id, name, act, extra)
  assert.equal(out?.ok, true, 'the own taskboard_step ' + act + ' ' + name + ' succeeds: ' + json(out))
  return out
}
/** Step `name` of the stored board, with what the view leaves out. */
export const storedStep = async (tb, id, name) => (await tb.storedTask(id)).procedure.stages.flatMap((s) => s.steps).find((s) => s.name === name)
/** Waits until a session of task `id` is on step `name`; answers {s, bindingId}. */
export async function onStep(tb, id, name) {
  const task = await tb.taskWhen(id, (t) => stepsOf(t)[name]?.sessions.length === 1, 'a session is on step ' + name)
  const { sessionId, bindingId } = task.sessions.find((x) => x.bindingId === stepsOf(task)[name].sessions[0])
  return { s: sessionId, bindingId }
}
/** The task's own session has said where step `name` runs, so that the board opens it, now or when its stage comes. */
export async function placed(tb, id, name) {
  if ((await storedStep(tb, id, name)).place === undefined) await ownStepOk(tb, id, name, PROCEDURE.step.place, { place: PLACE })
}
/**
 * §53.1: step `name` with its work session at work: the one the board gave it or, for a step whose place nobody said yet, the one it opens once the
 * task's own session says where that step runs; answers {s, bindingId}.
 */
export async function staff(tb, id, name) {
  await placed(tb, id, name)
  return onStep(tb, id, name)
}
/** A step that was staffed as a release before 1.6.0 did it (§53.5: a session at work at the update goes on): its manager's own start, attached. */
export async function staffedBefore(tb, id, name) {
  const s = await worker(tb, { running: true })
  const { bindingId } = await tb.attach(id, s, TARGET.a.targetId, stepIdOf(await tb.task(id), name))
  return { s, bindingId }
}
/** §53.2: what the work session of step `name` hands it in with. */
export const reportOf = (name) => PROCEDURE.line.done + '\nfbtest did ' + name
let returned = 0
/** The turn of work session `s` ends with `text` as its last reply, and core offers the board that event; `outcome` as DSH says it. */
export async function returns(tb, s, text, { outcome = FAKE_CORE.outcome.completed } = {}) {
  await setWorker(tb, s, { running: false })
  return tb.call('coreTurnFinished', { target: TARGET.a, sessionId: s, outcome, text, eventId: FIXTURE.eventId(), turnId: FIXTURE.turnId(), sequence: ++returned })
}
/** The session on step `name` hands it in, and the board has gone on with it: the step is over, or with the owner (§53.2, §53.3). */
export async function handIn(tb, id, name, text = reportOf(name)) {
  const staffed = await onStep(tb, id, name)
  await returns(tb, staffed.s, text)
  const { done, awaitingReview } = PROCEDURE.status
  const task = await tb.taskWhen(id, (t) => [done, awaitingReview].includes(stepsOf(t)[name].status), 'step ' + name + ' is handed in')
  return { ...staffed, task }
}
/** §53.2: the session on step `name` stops with anything else than the line; the step is the task session's to decide. Answers {s, bindingId, task}. */
export async function stops(tb, id, name, text = FIXTURE.reportText('stopped'), options) {
  const staffed = await onStep(tb, id, name)
  await returns(tb, staffed.s, text, options)
  return { ...staffed, task: await tb.taskWhen(id, (t) => stepsOf(t)[name].handed !== undefined, 'step ' + name + ' is handed over') }
}
/** A manager's taskboard_step `act` on step `name` of task `id` (`extra` adds members); answers the tool's value. */
export async function stepAct(tb, id, name, act, extra = {}) {
  return tb.tool(TOOL.step, { taskId: id, stepId: stepIdOf(await tb.task(id), name), action: act, ...extra })
}
export async function stepOk(tb, id, name, act, extra) {
  const out = await stepAct(tb, id, name, act, extra)
  assert.equal(out?.ok, true, 'taskboard_step ' + act + ' ' + name + ' succeeds: ' + json(out))
  return out
}
/** Step `name` opened, worked on and handed in. */
export async function finish(tb, id, name) {
  await staff(tb, id, name)
  return handIn(tb, id, name)
}
/** Review step `name` handed in, so that it is with the owner; answers {s, bindingId, task, recordId}. */
export async function inReview(tb, id, name) {
  const handed = await finish(tb, id, name)
  const recordId = stepsOf(handed.task)[name].review_record?.id
  assert.ok(recordId, 'precondition: the step carries its review record: ' + json(handed.task.procedure))
  return { ...handed, recordId }
}

// ---------------------------------------------------------------- the owner's cards about steps (§53.4)
/** The open card about task `id`'s steps (its header is the task's title; test titles are unique), or undefined. */
export async function stepCard(tb, id) {
  const { title } = await tb.task(id)
  return (await tb.call('coreWaitingQuestions', { source: PROCEDURE.card.source })).find((c) => c.question.header === title)
}
/** The owner answers that card with its option `label`, and the words `custom` beside it. */
export async function answerSteps(tb, id, label, custom) {
  const card = await stepCard(tb, id)
  assert.ok(card?.question.options.some((option) => option.label === label), 'precondition: the card offers ' + label + ': ' + json(card))
  await tb.call('coreWaitingAnswer', { source: PROCEDURE.card.source, cardId: card.cardId, questionId: card.question.id, selected: [label], ...(custom === undefined ? {} : { custom }) })
}
/** Step `name` skipped, as only the owner does it: its manager asks, they agree. */
export async function skip(tb, id, name) {
  await stepOk(tb, id, name, PROCEDURE.step.skip, { note: FIXTURE.reportText('not needed') })
  await answerSteps(tb, id, PROCEDURE.card.skip.agree)
  return tb.taskWhen(id, (t) => stepsOf(t)[name].status === PROCEDURE.status.skipped, 'step ' + name + ' is skipped')
}

/**
 * §0: a started procedure task: the first stage's one step (its first name) opened and handed in, so the task has been
 * attached and the second stage's steps are in_progress with no session (v4). `spec` as stagesOf; answers its id.
 */
export async function startedTask(tb, label, spec) {
  const id = await taskWith(tb, label, spec)
  await finish(tb, id, spec[0][0])
  return id
}

// ---------------------------------------------------------------- a wake notice's entries (§0 wakes per unit)
/** The notice's entries: each the lines from one head up to the next head (WAKE_ENTRY.entries). */
export const entriesOf = (text) => WAKE_ENTRY.entries(text)
export const entriesOfStep = (notice, stepId) => entriesOf(notice.text).filter((lines) => lines.some((l) => l.trim().startsWith(PARALLEL.stepPrefix(stepId))))
export const entriesOfTask = (notice, id) => WAKE_ENTRY.ofTask(notice.text, id)
export function assertHeading(notice, n) {
  const records = notice.items ?? [notice]
  assert.equal(records.length, n, 'one heading per task')
  for (const record of records) assert.ok(record.text.startsWith(PARALLEL.heading), 'one task per heading: ' + record.text)
}
/** What wakes the own session of task `id` now: its lane's waking records that still hold, as that session would read them. */
export const wokenWith = async (tb, id) => (await tb.call('coreTaskLane', { taskId: id })).filter(({ wake, current }) => wake && current)
/**
 * Step `name` of `task` (as read before the stop: the head's task status and the step's own status) has exactly one
 * entry: the head, its own sessions `sessionIds` (on target a, with the last report `task` shows), its step line (with
 * the judge suffixes of its run, autoJudge and redo note as `task` shows them), a "Why:" line and lettered options naming
 * the tools for why it is handed over, or that its wait is over (PARALLEL.optionTools; `own`: it is its task's own session
 * that reads it, else the manager of a task without one), none of them a start of a work session (§53.3);
 * no other step or session line (no sibling).
 * The wake prompt optimization (2026-12-08) replaced the fixed instruction with Why and options and added the head's age
 * and wake count and the last report's age, so the head, session and step lines are matched by their fixed parts.
 */
export function assertStepEntry(notice, task, name, sessionIds = [], { own = false } = {}) {
  const { id: stepId, status, run, autoJudge, note, handed } = stepsOf(task)[name]
  const found = entriesOfStep(notice, stepId)
  assert.equal(found.length, 1, 'one entry for step ' + name + ': ' + notice.text)
  const [lines] = found
  assert.ok(lines[0].startsWith(WAKE_ENTRY.head(task.id, task.title, task.status)), 'the head of step ' + name + ': ' + lines[0])
  const sessions = WAKE_ENTRY.sessionLines(lines).map((l) => l.trim())
  assert.equal(sessions.length, sessionIds.length, 'one session line per own session of ' + name + ': ' + notice.text)
  sessionIds.forEach((s, i) => {
    const report = (task.sessions ?? []).find((x) => x.sessionId === s)?.lastReport?.text
    assert.ok(sessions[i].startsWith(PARALLEL.sessionStart(s, TARGET.a.targetId)) && (report === undefined || sessions[i].includes(JSON.stringify(report))), 'the session line of ' + s + ': ' + sessions[i])
  })
  const steps = lines.map((l) => l.trim()).filter((l) => l.startsWith(PARALLEL.bullet + 'step '))
  assert.deepEqual(steps.length, 1, 'one step line, no sibling, in the entry of ' + name + ': ' + notice.text)
  assert.ok(steps[0].startsWith(PARALLEL.stepHead(stepId, name, status)) && steps[0].endsWith(PARALLEL.stepSessions(sessionIds) + JUDGE.suffix({ run, autoJudge, note })), 'the step line of ' + name + ': ' + steps[0])
  assert.ok(WAKE_ENTRY.why(lines), 'a "Why:" line in the entry of ' + name + ': ' + notice.text)
  const options = WAKE_ENTRY.optionLines(lines).join('\n')
  const why = status === PROCEDURE.status.blocked ? status : handed?.why
  assert.ok(why !== undefined, 'precondition: step ' + name + ' is handed over, or its wait is over: ' + json(stepsOf(task)[name]))
  for (const tool of own ? PARALLEL.ownOptionTools[why] : PARALLEL.optionTools) assert.ok(options.includes(tool), 'the options of a step handed over for ' + why + ' name ' + tool + ': ' + notice.text)
  assert.ok(!options.includes(PARALLEL.workStart), 'nobody is offered to start a work session for a step: ' + notice.text)
}
export const assertNotNamed = (notice, task, name) => assert.deepEqual(entriesOfStep(notice, stepIdOf(task, name)), [], 'step ' + name + ' is not named: ' + notice.text)

// ---------------------------------------------------------------- the waiting panel, wakes
/** Q8, updated 2026-12-11: the task's review card in the Waiting-for-you panel (REVIEW_CARD), or undefined. */
export { reviewCard as waitingRow } from './waiting.mjs'
