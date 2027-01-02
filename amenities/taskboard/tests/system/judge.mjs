/**
 * Shared steps of the step-judge rows (C §7; JUDGE in ./constants.mjs): a session's return, the model choice, a scripted step_transition reply, a
 * step to be judged, the judge's activity lines and a step handed over for a judgement.
 */
import assert from 'node:assert/strict'
import { until } from 'fishball-test-helpers/wait'
import { FAKE_CORE, FIXTURE, JUDGE, PROCEDURE, ROUTE, TARGET, WAIT } from './constants.mjs'
import { setWorker } from './cases.mjs'
import { json } from './world.mjs'
import { finish, reportOf, staff, stepsOf, storedStep, taskWith } from './procedures.mjs'

let sequence = 0
/** The ids of a new return event, to offer it again. */
export const eventIds = () => ({ eventId: FIXTURE.eventId(), turnId: FIXTURE.turnId(), sequence: ++sequence })
/**
 * The turn of a managed session ends (CORE turn-finished), test data: as a hand-in unless `text` or `outcome` says otherwise; `more` passes ext.mjs
 * coreTurnFinished's overrides (message, finalMessage, reason) and a second offer's own ids (eventIds). Resolves once the board has taken it.
 */
export async function sessionReturn(tb, sessionId, { outcome = FAKE_CORE.outcome.completed, text = reportOf('its step'), truncated = false, ...more } = {}) {
  await setWorker(tb, sessionId, { running: false })
  return tb.call('coreTurnFinished', { target: TARGET.a, sessionId, outcome, text, truncated, ...eventIds(), ...more })
}
export const setModel = (tb, updaterModel) => tb.post(ROUTE.settings, { updaterModel })

// ---------------------------------------------------------------- scripted replies (system/ext.mjs judgeAnswers)
/** The step_transition arguments {verdict, note, redoStepId?}; redoStepId {target: name} is that target's request key. */
export const verdictOf = (verdict, note, redoStepId) => ({ verdict, note, ...(redoStepId === undefined ? {} : { redoStepId }) })
/** The request key of target `name` (ext.mjs resolves it from the request). */
export const keyOf = (name) => ({ target: name })
/** A fake-llm tool-call step of the judge's tool (`name` overrides it). */
export const transition = (args, name = JUDGE.tool) => ({ tool: name, args })
/** A reply of one step_transition call; `extra` adds script-level members (tail, finish, hold). */
export const reply = (args, extra = {}) => ({ script: [transition(args)], ...extra })
/** Raw chunks of one more block of `blockType` (ext.mjs gives them the next block's index). */
export const blockChunks = (blockType, text) => [
  { type: 'block-start', index: 0, blockType },
  { type: blockType + '-delta', index: 0, text },
  { type: 'block-end', index: 0, block: { type: blockType, text } },
]

/** The judge requests made since `from`, once the world is quiet. */
export async function settledCalls(tb, from) { await tb.quiet(); return tb.call('judgeCalls', { from }) }
/** Scripts `answers`, returns the session once, and answers the requests made for it. */
export async function returnWith(tb, s, answers, options) {
  await tb.call('judgeAnswers', { answers })
  const from = await tb.call('judgeCallCount')
  await sessionReturn(tb, s, options)
  return settledCalls(tb, from)
}
/** The request's one user message parsed as JSON, or undefined. */
export function requestOf(call) { try { return JSON.parse(call.user) } catch { return undefined } }

// ---------------------------------------------------------------- a judged step
/**
 * A procedure task of `spec` (see stagesOf) whose steps `done` are handed in in order, then step `name` with its work session at work; answers
 * {id, s, bindingId, stepId}.
 */
export async function judgedStep(tb, label, spec, { name = 'A', done = [] } = {}) {
  const id = await taskWith(tb, label, spec)
  for (const n of done) await finish(tb, id, n)
  const staffed = await staff(tb, id, name)
  return { id, ...staffed, stepId: stepsOf(await tb.task(id))[name].id }
}
/** `count` judge requests are in flight (scripted with `hold`). */
export const requestsHeld = async (tb, count = 1) => assert.ok(await until(async () => (await tb.call('judgeHeld')) >= count, WAIT.untilMs, WAIT.pollMs), 'precondition: ' + count + ' request(s) in flight')
/** Session `s` hands its step in, and the request for it, answered by `answer`, is held in flight. */
export async function heldReturn(tb, s, answer, options) {
  await tb.call('judgeAnswers', { answers: [{ ...answer, hold: true }] })
  await sessionReturn(tb, s, options)
  await requestsHeld(tb)
}
/** The held requests answer, and the board has gone on. */
export async function answered(tb) { await tb.call('judgeRelease'); await tb.quiet() }
/** The task's step-judge lines, newest first. */
export const judgeLines = (task) => (task?.activity ?? []).filter((a) => String(a.text ?? '').startsWith(JUDGE.linePrefix)).map((a) => a.text)
/** Step `name` of task `id` is its task session's to judge (`handed.why: judge`), within `waitMs`, with no verdict on record; answers the task. */
export async function handedToJudge(tb, id, name, waitMs = WAIT.untilMs) {
  let task
  const isHanded = await until(async () => { task = await tb.task(id); return stepsOf(task)[name].handed?.why === PROCEDURE.handed.judge }, waitMs, WAIT.pollMs)
  assert.ok(isHanded, 'step ' + name + ' is handed over to be judged: ' + json([stepsOf(task)[name], task.activity]))
  assert.deepEqual([stepsOf(task)[name].status, judgeLines(task)], [PROCEDURE.status.inProgress, []], json(task))
  return task
}
/** When step `name` was handed over last. */
export const handedAt = async (tb, id, name) => (await storedStep(tb, id, name)).drive?.handed?.at

// ---------------------------------------------------------------- every commit (ext.mjs coreWatch frames)
const PAGE_TOPIC = Object.freeze({ kind: FAKE_CORE.watch.topic, name: FAKE_CORE.topic })
/** From now on, records task `id` as the page topic's change listener sees it: once inside every board commit. */
export async function watchCommits(tb, id) {
  assert.ok(await tb.call('coreWatch', { ...PAGE_TOPIC, taskId: id }), 'precondition: the page topic offers onChange')
}
/**
 * One commit: every recorded state of the watched task in which `shows(task)` holds (what a verdict did) also carries the step-judge `line`; at least
 * one recorded state shows it.
 */
export async function assertLinedCommits(tb, shows, line) {
  const seen = (await tb.call('coreWatchFrames', PAGE_TOPIC)).filter((t) => t !== null && shows(t))
  assert.ok(seen.length > 0, 'precondition: a commit shows the judged step')
  const bare = seen.filter((t) => !judgeLines(t).includes(line))
  const brief = (t) => [Object.values(stepsOf(t)).map((s) => [s.name, s.status, s.run, s.handed ?? null]), judgeLines(t)]
  assert.equal(bare.length, 0, bare.length + ' of ' + seen.length + ' states a change listener saw show the judged step without its line ' + JSON.stringify(line) + ': ' + json(bare.map(brief)))
}