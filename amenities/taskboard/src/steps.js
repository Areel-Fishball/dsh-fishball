/**
 * What the board does with a procedure's steps (fishball-core's DESIGN §53): it opens their work sessions, reads the one line each is handed in
 * with, and moves on. Pure over the document; step-driver.js carries out what is due here, and everything it needs for that stands on the step
 * (`step.drive`), so a restart goes on where it was:
 * - `todo` `{kind, text?, sent?, until?, fresh?, by?}`: what is done next (TODO; `sent`: the title a session was started with, until that is known to have
 *   come through); a step without one is opened, or its session is at work;
 * - `tries`: how often in a row a call for it failed;
 * - `handed` `{why, text?, at, stepId?}`: its task session decides (HANDED);
 * and on the step itself `report` (what it was handed in with), `place`, `starts` and `backs` (how often it was started and judged back).
 */
import { COUNTED_STOPS, HAND_IN, HANDED, STEP_RUN, STEP_TEXT, TODO } from './constants/steps.js'
import { HOST } from './constants/host.js'
import { ACTIVITY } from './constants/presentation.js'
import { isWatching, STATUS } from './constants/statuses.js'
import { clip } from './input.js'
import { changedStep, currentSteps, isEnded, isHeld, opened, isUnopened, runOf, withStep } from './procedures.js'
import { activeBindings, runsProcedure, settleProcedure, withActivity, withChange, withoutStops, withStop, withTask } from './tasks.js'
import { HOOK } from './blocks.js'

const taskIn = (doc, id) => doc.tasks.find((task) => task.id === id)
export const driveOf = (step) => step?.drive ?? {}
/** Whether the board itself runs `step` of `task`: one of its current stage that is not ended, and not the merge (after-acceptance.js). */
const isRun = (step) => step.merge !== true && !isEnded(step)
export const runSteps = (task) => (runsProcedure(task) ? currentSteps(task.procedure).filter(isRun) : [])
/** The step of `task` the board runs that has id `stepId`. */
export const runStep = (task, stepId) => (task === undefined ? undefined : runSteps(task).find((step) => step.id === stepId))

/** `doc` with step `stepId` of `taskId` changed by `fn(step)`. Bookkeeping of the board: no new task version. */
export function withRun(doc, taskId, stepId, fn) {
  const task = taskIn(doc, taskId)
  return withTask(doc, task, { ...task, procedure: withStep(task.procedure, stepId, fn) })
}
const driven = ({ drive: _before, ...step }, drive) => ({ ...step, ...(Object.keys(drive).length === 0 ? {} : { drive }) })
export const handedOver = (step, why, at, { text, ...more } = {}) => driven(step, { handed: { why, at, ...(text ? { text } : {}), ...more } })
/** `step` after a call for `kind` failed: made again at `until`, or handed over once that was often enough. */
export function triedAgain(step, kind, at, { text, until }) {
  const { tries = 0, todo } = driveOf(step)
  if (tries >= STEP_RUN.tries) return handedOver(step, HANDED.failed, at, { text })
  return driven(step, { tries: tries + 1, todo: { ...todo, kind, until } })
}

/** `line` without the Markdown, quotes or marks a model may put around it. */
const bare = (line) => line.replace(/^[^\p{L}\p{N}]+/u, '')
const wordsOf = (key) => Object.values(HAND_IN).map((words) => words[key].toLowerCase())
const startsWith = (line, words) => words.find((word) => line.toLowerCase().startsWith(word))
/** What the first line of `text` hands in: `{done: true}`, `{done: false, reason}`, or undefined when it is no such line. */
export function handIn(text) {
  const [line = '', ...rest] = text.split('\n').map((item) => bare(item).trim()).filter((item) => item !== '')
  const open = startsWith(line, wordsOf('notDone'))
  if (open !== undefined) return { done: false, reason: bare(line.slice(open.length)).trim() || rest.join('\n') }
  const done = startsWith(line, wordsOf('done'))
  // "Done" and what follows a full stop, a colon or a dash; never the first words of another sentence.
  return done !== undefined && /^\s*(?:$|[^\p{L}\p{N}\s,，、;；(（])/u.test(line.slice(done.length)) ? { done: true } : undefined
}

/** `step` after its work session stopped with `report` `{outcome, text, byOwner?}` (updater.js). What its task session had to decide before is over with it. */
export function returned(step, { outcome, text, byOwner }, at) {
  // What the owner has to look at does not change under their eyes.
  if (step.status === STATUS.awaitingReview) return step
  if (outcome !== HOST.outcomeCompleted) return handedOver(step, byOwner ? HANDED.stopped : HANDED.cut, at, { text })
  const line = handIn(text)
  if (line === undefined) return handedOver(step, HANDED.line, at, { text })
  if (!line.done) return handedOver(step, HANDED.notDone, at, { text: line.reason })
  return driven({ ...step, report: { at, text } }, { todo: { kind: step.autoJudge ? TODO.judge : TODO.finish } })
}
/** `doc` with step `stepId` of `taskId` changed by `fn` once its session stopped, and how often in a row that was before the step was done. */
export function afterStop(doc, { taskId, stepId }, fn) {
  const next = withRun(doc, taskId, stepId, fn)
  const { handed } = driveOf(runStep(taskIn(next, taskId), stepId))
  return handed === undefined ? withoutStops(next, stepId) : COUNTED_STOPS.includes(handed.why) ? withStop(next, stepId) : next
}
/** `step` once its task session passed it, where it was asked to. */
export const passed = (step, at) => driven({ ...step, report: step.report ?? { at, text: driveOf(step).handed.text ?? '' } }, { todo: { kind: TODO.finish } })
/** Whether the board asked the task session whether the step is done: to judge it, or because only the line was missing. */
export const isPassable = (step) => step.status === STATUS.inProgress && [HANDED.judge, HANDED.backs, HANDED.line].includes(driveOf(step).handed?.why)

/** Where `step`'s new work sessions run: its own place, else its task's. */
export const placeOf = (task, step) => step.place ?? task.place
/** `doc` without the places on a DSH that is gone for good (`isGone(targetId)`): such a place is none, so a step that needs it asks where it runs. */
export function withoutGonePlaces(doc, isGone) {
  const isLost = ({ place }) => place?.targetId !== undefined && isGone(place.targetId)
  const kept = (item) => { if (!isLost(item)) return item; const { place, ...rest } = item; return rest }
  const stepsOf = (task) => task.procedure?.stages.flatMap(({ steps }) => steps) ?? []
  if (!doc.tasks.some((task) => isLost(task) || stepsOf(task).some(isLost))) return doc
  return { ...doc, tasks: doc.tasks.map((task) => stepsOf(task).filter(isLost).reduce((next, step) => ({ ...next, procedure: withStep(next.procedure, step.id, kept) }), kept(task))) }
}
/** What the board has to do for `step` of `task`, whose own live bindings are `own`; undefined when it waits for something. */
export function todoOf(task, step, own) {
  const { todo, handed } = driveOf(step)
  if (step.status !== STATUS.inProgress || handed !== undefined) return undefined
  // To go on is said to the session that is on it, or to nobody.
  const due = own.length > 0 || todo?.kind !== TODO.resume ? todo : undefined
  const next = due ?? (own.length > 0 ? undefined : { kind: TODO.open })
  // The owner has a card about it: nothing new starts until they answered.
  return [TODO.open, TODO.again].includes(next?.kind) && (step.ask !== undefined || isHeld(task.procedure)) ? undefined : next
}
/** The session of `task` that did `step` before and is still there, working on nothing. */
export function formerOf(doc, task, step) {
  const mine = activeBindings(doc, task.id).filter((binding) => (binding.stepId ?? null) === null || binding.stepId === step.id)
  return (step.workers ?? []).toReversed().map((id) => mine.find(({ sessionId }) => sessionId === id)).find((binding) => binding !== undefined)
}

/** Whom `todo` of `step` goes to: `{session?, targetId?}`, the session on it (`own`), the one that did it before, or a new one where its steps run. */
export function sentTo(doc, task, step, todo, own) {
  const session = own ?? (todo.kind === TODO.again && !todo.fresh ? formerOf(doc, task, step) : undefined)
  return { session, targetId: session?.targetId ?? placeOf(task, step)?.targetId }
}

/**
 * `doc` with what its steps need of their task session: to know where they run, and that a session which worked on one is gone
 * (the owner took it back, or its DSH is another one now). Run with every evaluation (board-context.js derive), so that it is told at once.
 */
export const neededSteps = (stored, at) => stored.tasks.reduce((doc, task) => runSteps(task).reduce((next, step) => {
  const own = activeBindings(next, task.id).filter((binding) => binding.stepId === step.id)
  const todo = todoOf(task, step, own)
  if (own.length > 0 || todo === undefined) return next
  const isGone = todo.kind === TODO.open && todo.sent === undefined && step.staffedRun === runOf(step)
  const isLost = placeOf(task, step) === undefined && (todo.kind === TODO.open || (todo.kind === TODO.again && formerOf(next, task, step) === undefined))
  const why = isGone ? HANDED.gone : isLost ? HANDED.place : undefined
  return why === undefined ? next : withRun(next, task.id, step.id, (item) => ({ ...item, drive: { ...driveOf(item), handed: { why, at } } }))
}, doc), stored)
/**
 * `doc` with the steps that only waited for a time or for other tasks going on, now that this is over: the session on one is told, and
 * one that nobody worked on yet is opened. What the owner answered is its task session's to read first.
 */
export const resumedSteps = (stored, at) => stored.tasks.reduce((doc, task) => runSteps(task)
  .filter((step) => step.status === STATUS.blocked && step.block?.unlockedAt != null && step.block.resolution?.kind !== HOOK.feedback)
  .reduce((next, step) => {
    const isStaffed = activeBindings(next, task.id).some((binding) => binding.stepId === step.id)
    const resumed = withRun(next, task.id, step.id, (item) => driven(changedStep(item, { status: STATUS.inProgress }), isStaffed ? { todo: { kind: TODO.resume, text: step.block.reason } } : {}))
    return settleProcedure(withActivity(resumed, task.id, ACTIVITY.step, `wait of step ${step.id} over`, at), task.id, at)
  }, doc), stored)
/** `doc` with step `stepId` of `taskId` no longer its task session's to decide: that sent its session back to work. */
export const sentOn = (doc, taskId, stepId) => (driveOf(runStep(taskIn(doc, taskId), stepId)).handed === undefined ? doc : withRun(doc, taskId, stepId, (step) => driven(step, {})))
/** `step`, which no session works on, once its task session said where: what waited for that, or could not be started before, goes on. */
export const placed = (step) => {
  const { handed, ...drive } = driveOf(step)
  return [HANDED.place, HANDED.failed].includes(handed?.why) ? driven(step, drive) : step
}

/** Whether nothing holds `task`'s unopened procedure back: its first stage opens by itself, once the task is worked on or its wait is over. What the owner answered is its task session's to read first. */
const isReady = (task) => task.procedure !== undefined && !isWatching(task) && isUnopened(task.procedure)
  && (task.status === STATUS.inProgress || (task.status === STATUS.blocked && task.block?.unlockedAt != null))
const begun = (doc, task, at) => withActivity(withChange(doc, task, { status: STATUS.inProgress, procedure: opened(task.procedure) }, at), task.id, ACTIVITY.step, 'procedure opened', at)
export const openedProcedures = (stored, at) => stored.tasks.filter((task) => isReady(task) && task.block?.resolution?.kind !== HOOK.feedback).reduce((doc, task) => begun(doc, task, at), stored)
/** The same once its task session, which read the owner's answer, says where the steps run. */
export const openedByPlace = (doc, task, at) => (isReady(task) ? begun(doc, task, at) : doc)

/** A report as others read it: without the line it was handed in with, when it says more. */
export const reportBody = (text) => text.trim().split('\n').slice(1).join('\n').trim() || text.trim()
const textOf = (text) => clip(text, STEP_RUN.textChars)
const stepsWith = (stages, take) => stages.flatMap(({ steps }) => steps.filter((step) => step.report !== undefined).map((step) => take(step)))
const reportLine = (step) => STEP_TEXT.report(step, textOf(reportBody(step.report.text)))
/** What `step` was sent back for: the reason, and what the later steps had found. */
const backOf = ({ procedure }, step, { by } = {}) => ({ note: step.note, owner: by === 'owner', reports: stepsWith(procedure.stages.slice(procedure.stage + 1), reportLine) })
/** What `step`'s work session is told for `todo`, `isNew` when it knows nothing yet. `words`: HAND_IN's for the owner's language. */
export function messageFor(task, step, todo, { isNew, words }) {
  const line = STEP_TEXT.handIn(words)
  const back = todo.kind === TODO.again || step.note !== undefined ? backOf(task, step, todo) : undefined
  if (isNew) {
    const { procedure } = task
    const before = procedure.stages.slice(0, procedure.stage)
    const requirements = (task.additions ?? []).map(({ text }) => textOf(text))
    const brief = Object.fromEntries(['title', 'goal', 'criteria', 'background'].map((field) => [field, textOf(task[field] ?? '')]))
    return STEP_TEXT.first({
      step, at: procedure.stage + 1, of: procedure.stages.length, task: brief, requirements, back, words: step.wanted?.words, line,
      reports: stepsWith(before, reportLine),
      // Only what was sent back since this step last ran; a step that runs for the first time finds the work as it is.
      fixed: runOf(step) > 1 && back === undefined ? before.flatMap(({ steps }) => steps).filter((item) => runOf(item) > 1 && item.note).map(STEP_TEXT.fixed) : [],
    })
  }
  return STEP_TEXT[todo.kind]({ step, back, text: todo.text, line })
}
/** The first `bytes` of `text` as DSH keeps a title: one line of whole characters. */
function cut(text, bytes) {
  let kept = ''
  for (const character of text.replace(/\s+/gu, ' ').trim()) {
    if (Buffer.byteLength(kept + character) > bytes) break
    kept += character
  }
  return kept.trimEnd()
}
/** The title of `step`'s next start: no other start of the task has it, so one whose answer was lost is found by it. */
export function titleFor(task, step) {
  const shortOf = ({ name }) => cut(name, STEP_RUN.nameBytes)
  const name = shortOf(step)
  const before = task.procedure.stages.flatMap(({ steps }) => steps).filter((item) => shortOf(item) === name).reduce((count, { starts = 0 }) => count + starts, 0)
  return cut(name + (before > 0 ? ` (${before + 1})` : '') + ' · ' + task.title, STEP_RUN.titleBytes)
}
