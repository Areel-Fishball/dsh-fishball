/**
 * What a task's manager judges about it (DESIGN §46; the owner, 2026-12-31): its result before the owner is asked for it,
 * a pause it asks for, and its standing still. Each is an open request on the task's card (exchanges.js, `about`), told to
 * the session that holds it like the task's own question, so nothing here has a queue or a reminder of its own.
 * Pure over the document: service.js and task-lead.js run the actions inside the board write, board-context.js derive runs
 * `askForReviews`, `withdrawSettled`, `judgeRest`, `passRefused` and `passUnanswered` (its turn ends `leaveTold`), and scheduler.js plan runs `lapsePauses`.
 */
import { ABOUT, ACCEPTANCE, ACCEPTANCE_TEXT, DECISION, OWNER_CARD, PAUSE, PAUSE_HINT } from './constants/acceptance.js'
import { EXCHANGE_BY, EXCHANGE_LIMIT, EXCHANGE_STATE } from './constants/exchanges.js'
import { ACTIVITY } from './constants/presentation.js'
import { isClosed, STATUS } from './constants/statuses.js'
import { CODE } from './constants/transitions.js'
import { BLOCK, checkNoOwnerQuestion, HOOK, linkedCard, normalizeBlock, pendingHook } from './blocks.js'
import {
  aboutOf, actedSince, askOwner, blockedUnit, checkLed, fileRequest, holderOf, noticeOf, openRequest, openRequests, raisedRequest, settledRequest, tellRequestAgain, textOf, toTask, whoOf,
} from './exchanges.js'
import { gaveUp, handled } from './failures.js'
import { askOwnerToMerge, mergeStands } from './merge-requests.js'
import { explicitInstant, extraKey, invalid, isRecord, refusal, taskText, transitionError } from './input.js'
import { acceptedProcedure, goesOnAfter, stepReviewOf, stepReviews } from './procedures.js'
import { needsStart } from './project-start.js'
import { isAtRest, isSuspended } from './project-suspend.js'
import { waitsForWatch } from './prompt-watch.js'
import { decisionRefusal, DIRECT, reviewChecked, roundOver, textsOf, uncheckedReview } from './reviews.js'
import { finalApprovalRefusal, transitionRefusal } from './rules.js'
import { blockable, blockedOnOwner, handlingMark } from './stall.js'
import { FACT_RECIPIENT } from './constants/scheduling.js'
import {
  hasTaskSession, managerAddress, runsProcedure, settleProcedure, unitOf, unitSessions, unitsOf, withActivity, withChange, withExchange, withNotice, withoutStops, withTask, withTaskWake, workersOf,
} from './tasks.js'
import { answered, awaitsFishball, canRemind, isUnlocked, toTaskOnly } from './wake.js'

const taskIn = (doc, id) => doc.tasks.find((task) => task.id === id)
const requestsAbout = (task, about) => openRequests(task).filter((item) => aboutOf(item) === about)
const withdrawn = (doc, task, item, changes) => withExchange(doc, task.id, item.id, { state: EXCHANGE_STATE.withdrawn, ...changes })
/** `doc` with `task`'s pending final review marked by `changes`: bookkeeping of whose turn it is, so the owner's card and version stay as they are. */
const withReview = (doc, task, changes) => withTask(doc, task, { ...task, review: { ...task.review, ...changes } })
const goesDirect = (doc, task, reason, at) => withActivity(withReview(doc, task, { direct: reason }), task.id, ACTIVITY.review, ACCEPTANCE_TEXT.activity.direct, at)

// ------------------------------------------------------------------ results

/** The review `reviewId` a manager may decide on: the task's pending final one, which nobody passed yet. */
function toCheck(task, reviewId, sessions) {
  if (typeof reviewId !== 'string' || reviewId === '') invalid('reviewId')
  if (stepReviewOf(task, reviewId)) throw refusal(CODE.reviewOwnerOnly, 'reviewId')
  const refused = decisionRefusal(task, reviewId, sessions)
  if (refused) throw refused
  if (reviewChecked(task)) throw refusal(CODE.requestSettled, 'reviewId', undefined, { hint: ACCEPTANCE_TEXT.hint.checked })
  return requestsAbout(task, ABOUT.review).find((item) => item.reviewId === reviewId)
}
/** The manager found the result good, which changes the task by `outcome(review)`, its review with what the manager looked at. */
const passed = (outcome) => (doc, task, { reviewId, checked }, at, _newId, { projectId, sessions }) => {
  const words = taskText(checked, ACCEPTANCE.checked, 'checked')
  const item = toCheck(task, reviewId, sessions)
  // Steps it was given since it submitted are still to be done, as for the owner's Accept.
  const unfinished = finalApprovalRefusal(task, STATUS.done)
  if (unfinished) throw transitionError(unfinished)
  const changes = outcome({ ...task.review, passed: { at, projectId, checked: words } }, task.procedure)
  const next = withActivity(withChange(doc, task, { ...changes, ...roundOver(task) }, at), task.id, ACTIVITY.review, ACCEPTANCE_TEXT.activity.passed, at)
  return { doc: handled(item === undefined ? next : settledRequest(next, taskIn(next, task.id), item, { projectId, text: words, decision: DECISION.passed }, ACCEPTANCE_TEXT.activity.passed, at), task.id) }
}
/** The pass that leaves the acceptance to the owner: they are asked for the result now. */
export const passReview = passed((review) => ({ review }))
/** The pass while Project sessions may finish tasks (DESIGN §46.2): it is the acceptance, so the task is done with it, or goes on with the steps its procedure has for after that (after-acceptance.js), and the owner is never asked. Applied by a close (service.js closeByPass). */
const accepted = passed((review, procedure) => ({
  ...(goesOnAfter(procedure) ? { status: STATUS.inProgress, procedure: acceptedProcedure(procedure) } : { status: STATUS.done }), approvedReview: textsOf(review),
}))
export function acceptReview(doc, task, args, at, makeId, context) {
  const { doc: next } = accepted(doc, task, args, at, makeId, context)
  return { doc: goesOnAfter(task.procedure) ? settleProcedure(next, task.id, at) : next }
}
/** The manager found something missing: the task goes on with its words, and the owner never saw the result. */
export function sendBackReview(doc, task, { reviewId, text }, at, _newId, { projectId, sessions }) {
  checkLed(task)
  const words = textOf(text, 'text')
  const item = toCheck(task, reviewId, sessions)
  const next = withChange(doc, task, { status: STATUS.inProgress, sentBack: (task.sentBack ?? 0) + 1 }, at)
  const told = ACCEPTANCE_TEXT.sentBack(words)
  const current = taskIn(next, task.id)
  // Without its request (it was withdrawn meanwhile) the words still go, under the review's own id.
  if (item === undefined) return { doc: toTask(withActivity(next, task.id, ACTIVITY.review, ACCEPTANCE_TEXT.activity.sentBack, at), current, reviewId, noticeOf(reviewId, DECISION.sentBack), told) }
  return { doc: settledRequest(next, current, item, { projectId, text: words, decision: DECISION.sentBack }, ACCEPTANCE_TEXT.activity.sentBack, at, { told }) }
}
/** Whether `task`'s Project has no session that could look at anything: it was never started, or its start failed. */
const leaderless = (doc, task) => needsStart(doc, doc.projects.find(({ id }) => id === task.project_id))
/**
 * Every final review nobody looked at yet asks its manager once. It goes to the owner directly after too many send-backs in a
 * row, or when its Project has no session to ask.
 */
export const askForReviews = (doc, at, newId) => doc.tasks.filter((task) => uncheckedReview(task) !== undefined).reduce((next, task) => {
  if (leaderless(next, task)) return goesDirect(next, task, DIRECT.unanswered, at)
  if ((task.sentBack ?? 0) >= ACCEPTANCE.sentBack) return goesDirect(next, task, DIRECT.sentBack, at)
  if (requestsAbout(task, ABOUT.review).some((item) => item.reviewId === task.review.id)) return next
  return fileRequest(next, task, { about: ABOUT.review, reviewId: task.review.id }, () => ACCEPTANCE_TEXT.activity.submitted, at, newId).doc
}, doc)

// ------------------------------------------------------------------ pauses

/** The pause {reason, hook} a task asks for, checked: until a time, or until what it needs is there, in its own words. */
function pauseOf(block, at) {
  const field = 'block'
  if (!isRecord(block) || extraKey(block, BLOCK.fields) || !isRecord(block.hook)) invalid(field)
  const text = taskText(block.reason, BLOCK.reasonChars, field + '.reason')
  const { hook } = block
  const fields = { [PAUSE.time]: ['kind', 'at'], [PAUSE.prerequisites]: ['kind', 'needs'] }[hook.kind]
  if (fields === undefined || extraKey(hook, fields)) throw refusal(CODE.invalidInput, BLOCK.ownHookField, undefined, { hint: PAUSE_HINT })
  if (hook.kind === PAUSE.time) {
    const until = explicitInstant(hook.at)
    if (!Number.isFinite(until) || until <= at) invalid(BLOCK.ownHookField + '.at')
    return { text, wait: { kind: hook.kind, at: until } }
  }
  const { max, chars } = ACCEPTANCE.needs
  if (!Array.isArray(hook.needs) || hook.needs.length === 0 || hook.needs.length > max) invalid(BLOCK.ownHookField + '.needs')
  return { text, wait: { kind: hook.kind, needs: hook.needs.map((need) => taskText(need, chars, BLOCK.ownHookField + '.needs')) } }
}
const sameUnit = (item, stepId) => (item.stepId ?? null) === (stepId ?? null)
/**
 * A task asks its manager to let it (or its step `stepId`) wait. Refused like the block itself would be (the status rules, so
 * never while its work sessions run). The task goes on being in_progress until the manager decides; asking again replaces it.
 */
export function requestPause(doc, task, { block, stepId }, sessions, at, newId) {
  checkLed(task)
  const unit = unitOf(task, stepId)
  if (unit === undefined) throw refusal(CODE.stepNotOpen, 'stepId')
  checkNoOwnerQuestion(unit)
  const pause = pauseOf(block, at)
  // A unit the board holds blocked while its work session waits is judged like one that works: it goes on by itself.
  const from = unit.status === STATUS.blocked ? { ...unit, status: STATUS.inProgress } : unit
  const refused = transitionRefusal({ task: from, to: STATUS.blocked, sessions: unitSessions(task, unit, sessions) })
  if (refused) throw transitionError({ ...refused, from: unit.status })
  const cleared = requestsAbout(task, ABOUT.block).filter((item) => sameUnit(item, stepId)).reduce((next, item) => withdrawn(next, task, item), doc)
  const { doc: next, exchange } = fileRequest(cleared, taskIn(cleared, task.id), { about: ABOUT.block, ...pause, ...(stepId === undefined ? {} : { stepId }) }, ACCEPTANCE_TEXT.activity.asksPause, at, newId)
  return { doc: handled(next, task.id), exchange }
}
/** The session that holds the request finds the wait genuine: until its time, or until the tasks `taskIds` it names for what the task needs. */
export function approvePause(doc, task, { requestId, taskIds, text }, at, newId, { projectId, sessions }) {
  const item = openRequest(task, requestId, projectId, [ABOUT.block], ACCEPTANCE_TEXT.hint.noPause)
  const words = text === undefined ? undefined : textOf(text, 'text')
  const timed = item.wait.kind === PAUSE.time
  if (timed && taskIds !== undefined) throw refusal(CODE.invalidInput, 'taskIds', undefined, { hint: ACCEPTANCE_TEXT.hint.noTime })
  const hook = timed ? { kind: HOOK.time, at: item.wait.at } : awaitedHook(taskIds)
  const unit = unitOf(task, item.stepId)
  const refused = transitionRefusal({ task: unit, to: STATUS.blocked, sessions: unitSessions(task, unit, sessions) })
  if (refused) throw transitionError(refused)
  const block = waitFor(doc, task, { reason: item.text, hook }, at, newId)
  const until = timed ? ACCEPTANCE_TEXT.untilTime(item.wait.at) : ACCEPTANCE_TEXT.untilTasks(awaitedTasks(doc, taskIds))
  const settled = settledRequest(doc, task, item, { projectId, decision: DECISION.approved, ...(words === undefined ? {} : { text: words }) }, ACCEPTANCE_TEXT.activity.approved(item.id), at,
    { told: ACCEPTANCE_TEXT.approved(item, until, whoOf(doc, task, projectId), words), quiet: true })
  return { doc: blockedUnit(settled, task.id, unit.id, block, at), blockId: block.id }
}
/** The session that holds the request does not: the task goes on, woken with the reason. */
export function refusePause(doc, task, { requestId, text }, at, _newId, { projectId }) {
  const item = openRequest(task, requestId, projectId, [ABOUT.block], ACCEPTANCE_TEXT.hint.noPause)
  const words = textOf(text, 'text')
  return { doc: settledRequest(doc, task, item, { projectId, text: words, decision: DECISION.refused }, ACCEPTANCE_TEXT.activity.refused(item.id), at, { told: ACCEPTANCE_TEXT.refused(item, words, whoOf(doc, task, projectId)) }) }
}
const awaitedHook = (taskIds) => (Array.isArray(taskIds) ? { kind: HOOK.dependency, taskIds } : invalid('taskIds'))
const awaitedTasks = (doc, taskIds) => [...new Set(taskIds)].map((id) => taskIn(doc, id))
/** normalizeBlock, a refusal of its tasks naming this tool's own argument. */
function waitFor(doc, task, input, at, newId) {
  try { return normalizeBlock(doc, task, input, at, newId) } catch (error) {
    if (error?.field === 'block.hook.taskIds') error.field = 'taskIds'
    throw error
  }
}
/**
 * The manager lets its task (or the step `stepId`) wait for others by itself, also while it runs: `standing` keeps running
 * and waiting work sessions from lifting or replacing the block (rules.js standsFast).
 */
export function holdTask(doc, task, { taskIds, reason, stepId }, at, newId, { projectId }) {
  if (stepId === undefined && runsProcedure(task)) throw refusal(CODE.stepRequired, 'stepId')
  const unit = stepId === task.id ? undefined : unitOf(task, stepId)
  if (unit === undefined) throw refusal(CODE.stepNotOpen, 'stepId')
  if (unit.status !== STATUS.inProgress && unit.status !== STATUS.blocked) throw refusal(CODE.notAllowed, 'taskId')
  checkNoOwnerQuestion(unit)
  const text = taskText(reason, BLOCK.reasonChars, 'reason')
  const block = { ...waitFor(doc, task, { reason: text, hook: awaitedHook(taskIds) }, at, newId), standing: true }
  const settled = openRequests(task).filter((item) => aboutOf(item) === ABOUT.still || (aboutOf(item) === ABOUT.block && sameUnit(item, stepId)))
    .reduce((next, item) => withExchange(next, task.id, item.id, { state: EXCHANGE_STATE.answered, answer: { by: EXCHANGE_BY.project, projectId, at } }), doc)
  const next = withActivity(blockedUnit(settled, task.id, unit.id, block, at), task.id, ACTIVITY.exchange, ACCEPTANCE_TEXT.activity.held, at)
  const told = ACCEPTANCE_TEXT.held(text, awaitedTasks(doc, taskIds), unit === task ? undefined : unit)
  return { doc: hasTaskSession(task) ? toTask(next, taskIn(next, task.id), block.id, noticeOf(block.id), told) : handled(next, task.id), blockId: block.id }
}
/** A pause whose time came before anybody decided it is needed no more: the task is told to go on. @returns the next time to look. */
export function lapsePauses(doc, { now, held = new Set() }) {
  let nextAt
  const next = doc.tasks.filter((task) => !held.has(task.id)).reduce((result, task) => requestsAbout(task, ABOUT.block).filter((item) => item.wait.kind === PAUSE.time).reduce((current, item) => {
    if (item.wait.at > now) {
      nextAt = Math.min(nextAt ?? item.wait.at, item.wait.at)
      return current
    }
    const over = withActivity(withdrawn(current, task, item, { decision: DECISION.lapsed }), task.id, ACTIVITY.exchange, ACCEPTANCE_TEXT.activity.lapsed(item.id), now)
    return toTask(over, taskIn(over, task.id), item.id, noticeOf(item.id, DECISION.lapsed), ACCEPTANCE_TEXT.lapsed(item))
  }, result), doc)
  return { doc: next, nextAt }
}

// ------------------------------------------------------------------ what ends a request by itself

/** Whether open request `item` of `task` still asks something. A question always does. */
function stands(doc, task, item, sessions) {
  switch (aboutOf(item)) {
    case ABOUT.review: return uncheckedReview(task)?.id === item.reviewId && !leaderless(doc, task)
    case ABOUT.block: {
      const unit = unitOf(task, item.stepId)
      return unit !== undefined && (unit.status === STATUS.inProgress || unit.status === STATUS.blocked) && !answered(unitSessions(task, unit, sessions))
    }
    case ABOUT.still: {
      if (item.stops === undefined) return doc.wakes[task.id]?.still?.mark === handlingMark(doc, task) && !answered(sessions)
      const unit = unitOf(task, item.stepId)
      return unit !== undefined && doc.wakes[unit.id]?.stops?.asked === item.stops && !answered(unitSessions(task, unit, sessions))
    }
    case ABOUT.merge: return mergeStands(doc, task, item)
    default: return true
  }
}
/** `doc` without the requests that something else settled: a review decided or replaced, a pause of a task that works on, a stillness that is over. */
export const withdrawSettled = (doc, stateOf) => doc.tasks.reduce((next, task) => openRequests(task)
  .filter((item) => !stands(doc, task, item, workersOf(doc, task, stateOf))).reduce((result, item) => withdrawn(result, task, item), next), doc)

// ------------------------------------------------------------------ standing still

/** A wait of `task` its manager had no part in, in words, or undefined: the owner's card, the owner's review of a step, the task's own watch. */
function unknownWait(doc, task, sessions) {
  const units = unitsOf(task)
  if (units.some((unit) => linkedCard(pendingHook(unit)) !== undefined)) return ACCEPTANCE_TEXT.why.card
  const asking = units.find((unit) => unit.ask?.own === true)
  if (asking !== undefined) return ACCEPTANCE_TEXT.why.skip(asking)
  const [step] = stepReviews(task)
  if (step !== undefined) return ACCEPTANCE_TEXT.why.review(step)
  return units.some((unit) => waitsForWatch(task, unit, unitSessions(task, unit, sessions), doc.wakes[unit.id])) ? ACCEPTANCE_TEXT.why.watch : undefined
}
/**
 * `task`'s own Session ended its turn (`wakes[taskId].rest`, board-context.js evaluate) and nothing of the task is active or on
 * its way: its manager is woken for that, once (DESIGN §46.3). `due`: its units that still need somebody to act; with none, it
 * is told of a wait it cannot know of. `moving(taskId)`: core's answer whether the Session goes on by itself; while that, an
 * unknown session or a hold stands in the way, the mark stays and is judged at the next evaluation.
 */
export function judgeRest(doc, task, due, { at, newId, sessions, held, moving, language }) {
  const { rest, still: before } = doc.wakes[task.id] ?? {}
  if (rest !== true) return doc
  const judged = withTaskWake(doc, task.id, ({ rest: _judged, ...record }) => record)
  // Work of it runs, its manager was told of something already, or nobody is to be told.
  if (isClosed(task) || answered(sessions) || gaveUp(doc, task.id) || openRequests(task).some((item) => aboutOf(item) !== ABOUT.merge)) return judged
  const onItsWay = Object.values(doc.facts ?? {}).some((fact) => fact.wake && fact.recipient === FACT_RECIPIENT.task && fact.taskIds.includes(task.id))
    || [task, ...unitsOf(task)].some(({ id }) => doc.wakes[id]?.pendingKey !== undefined && toTaskOnly(doc.wakes[id]))
  if (held || doc.paused || isAtRest(doc, task.id) || !canRemind(task, sessions) || onItsWay || moving(task.id)) return doc
  const mark = handlingMark(doc, task)
  if (due.length === 0) {
    const why = unknownWait(doc, task, sessions)
    if (why === undefined || before?.told === mark) return judged
    const told = withTaskWake(judged, task.id, (record) => ({ ...record, still: { ...record.still, told: mark } }))
    return withNotice(told, { noticeId: newId(ACCEPTANCE.restNotice), taskIds: [task.id], wake: true, text: ACCEPTANCE_TEXT.rest(task, why), ...managerAddress(task) })
  }
  const count = before?.mark === mark ? before.count + 1 : 1
  const counted = withTaskWake(judged, task.id, (record) => ({ ...record, still: { count, mark } }))
  if (count > ACCEPTANCE.stills) {
    const asked = askOwnerAbout(counted, task, due, 'still', { at, newId, sessions, language })
    if (asked !== undefined) return asked
  }
  return fileRequest(counted, task, { about: ABOUT.still, count }, () => ACCEPTANCE_TEXT.activity.still(count), at, newId).doc
}
/**
 * `doc` with everybody asked whose turn it is once the same work stopped again and again before it was done (DESIGN §53.6; `wakes[unitId].stops`, tasks.js
 * withStop): the task's Project session, as for a task that stands still, and at last the owner. Until then its own Session is woken each time (wake.js).
 */
export const askForStops = (doc, { at, newId, stateOf, language }) => doc.tasks.reduce((next, { id }) => unitsOf(taskIn(next, id)).reduce((result, { id: unitId }) => {
  const task = taskIn(result, id)
  const unit = unitOf(task, unitId)
  const { count = 0, asked } = result.wakes[unitId]?.stops ?? {}
  if (count <= ACCEPTANCE.stops.own || asked === count || !hasTaskSession(task) || isAtRest(result, id) || gaveUp(result, id) || !awaitsFishball(task, unit)) return result
  const sessions = workersOf(result, task, stateOf)
  if (!canRemind(unit, unitSessions(task, unit, sessions))) return result
  if (count > ACCEPTANCE.stops.own + ACCEPTANCE.stops.project) {
    const owners = askOwnerAbout(result, task, [unit], 'stops', { at, newId, sessions, language })
    return owners === undefined ? result : withoutStops(owners, unitId)
  }
  const marked = withTaskWake(result, unitId, (record) => ({ ...record, stops: { count, asked: count } }))
  return fileRequest(marked, task, { about: ABOUT.still, stops: count, ...(unit === task ? {} : { stepId: unitId }) }, () => ACCEPTANCE_TEXT.activity.stops(count), at, newId).doc
}, next), doc)
/** `doc` with the first of `units` that may be blocked asked of the owner, or undefined when none may (an old watching task). `card`: OWNER_CARD's. */
function askOwnerAbout(doc, task, units, card, { at, newId, sessions, language }) {
  const unit = units.find((item) => blockable(task, item, unitSessions(task, item, sessions)))
  return unit && blockedOnOwner(doc, task, unit, OWNER_CARD[language][card], { at, newId })
}

// ------------------------------------------------------------------ nobody acts

const nameOf = (task, unit) => JSON.stringify(task.title) + (unit === undefined || unit === task ? '' : ' · ' + JSON.stringify(unit.name))
const isDue = (unit) => unit.status === STATUS.inProgress || isUnlocked(unit)
/** Request `item`, which the session that holds it does not settle (`refused`: it refused the same too often): one level up, or to the owner. */
function passedOn(doc, task, item, { at, newId, sessions, language, refused = false }) {
  const copy = OWNER_CARD[language]
  switch (aboutOf(item)) {
    case ABOUT.review: {
      const over = withdrawn(doc, task, item)
      return goesDirect(over, taskIn(over, task.id), DIRECT.unanswered, at)
    }
    case ABOUT.still: {
      const over = withdrawn(doc, task, item)
      const current = taskIn(over, task.id)
      const due = unitsOf(current).filter((unit) => awaitsFishball(current, unit) && (item.stepId === undefined || item.stepId === unit.id))
      return askOwnerAbout(over, current, due, 'silent', { at, newId, sessions, language }) ?? doc
    }
    case ABOUT.merge: return raisedRequest(doc, task, item, {}, at)?.doc ?? askOwnerToMerge(doc, task, item, { at, newId, language })
    default: {
      const raised = raisedRequest(doc, task, item, refused ? { reason: ACCEPTANCE_TEXT.refusedOften } : {}, at)
      if (raised !== undefined) return raised.doc
      // Everything held it. A question of a whole procedure, or of a step that is over, blocks what is due: a step, or the task after its last one.
      const own = item.stepId === undefined && runsProcedure(task) ? undefined : unitOf(task, item.stepId)
      const unit = own ?? unitsOf(task).find(isDue)
      const stepId = unit === undefined || unit === task ? undefined : unit.id
      const question = item.ownerQuestion ?? { question: aboutOf(item) === ABOUT.block ? copy.pause(nameOf(task, unit), item.text, item.wait.needs) : item.text }
      try { return askOwner(doc, task, { ...item, stepId }, { reason: refused ? copy.refused : copy.unanswered, ownerQuestion: question }, at, newId).doc } catch { return doc }
    }
  }
}
/**
 * `doc` with each open request told to the sessions of `holds(projectId)` marked `left`: the turn that had it is over, however it
 * ended, or a start of Fishball cut it, and the request still stands (DESIGN §46.5). A turn in which that session settled another
 * request does not count: it is working through them.
 */
export const leaveTold = (doc, holds = () => true) => doc.tasks.reduce((next, task) => openRequests(task)
  .filter((item) => item.told.pending === false && item.told.left !== true && holds(holderOf(task, item)))
  .reduce((result, item) => {
    const count = item.told.count - (actedSince(doc, holderOf(task, item), item.told.at) ? 1 : 0)
    return withExchange(result, task.id, item.id, { told: { ...item.told, count, left: true } })
  }, next), doc)
/** The open requests of `task` the board may pass on now: none while it is paused, the task's Project is archived or the task is closing (`held`). */
const passable = (doc, task, held) => (doc.paused || isSuspended(doc, task) || held.has(task.id) ? [] : openRequests(task))
/** How often the session of Project `projectId` refused `task`'s pauses in a row: none was approved or answered by the owner, and no result judged, since. */
function refusalsOf(task, projectId) {
  const judged = (task.exchanges ?? []).filter((item) => [ABOUT.block, ABOUT.review].includes(item.about) && item.state === EXCHANGE_STATE.answered)
  return judged.slice(judged.findLastIndex(({ decision }) => decision !== DECISION.refused) + 1).filter(({ answer }) => answer.projectId === projectId).length
}
/**
 * A pause is not asked of a session that refused the task's last ones ACCEPTANCE.refusals times in a row: it goes on at once, one
 * level up past each such session, and from Everything to the owner (DESIGN §46.4).
 */
export const passRefused = (doc, held, { stateOf, ...context }) => doc.tasks.reduce((next, task) => passable(doc, task, held)
  .filter((item) => aboutOf(item) === ABOUT.block).reduce((result, { id }) => {
    for (let before = result; ;) {
      const current = taskIn(before, task.id)
      const entry = openRequests(current).find((item) => item.id === id)
      if (entry === undefined || refusalsOf(current, holderOf(current, entry)) < ACCEPTANCE.refusals) return before
      const after = passedOn(before, current, entry, { ...context, sessions: workersOf(before, current, stateOf), refused: true })
      if (after === before) return before
      before = after
    }
  }, next), doc)
/**
 * Each request `left` by the session that holds it is told to it once more, and after EXCHANGE_LIMIT.tells tellings goes on without
 * it. While it is not passable it stays `left` and is judged once it is.
 */
export const passUnanswered = (doc, held, { stateOf, ...context }) => doc.tasks.reduce((next, task) => passable(doc, task, held)
  .filter((item) => item.told.left === true).reduce((result, item) => {
    const current = taskIn(result, task.id)
    // Another request of the task, passed on in this same turn end, may have ended this one.
    const entry = openRequests(current).find(({ id }) => id === item.id)
    if (entry === undefined) return result
    return entry.told.count < EXCHANGE_LIMIT.tells ? tellRequestAgain(result, current, entry, context.newId(ACCEPTANCE.again))
      : passedOn(result, current, entry, { ...context, sessions: workersOf(result, current, stateOf) })
  }, next), doc)
