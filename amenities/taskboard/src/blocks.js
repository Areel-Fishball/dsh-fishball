/** Authored blocks are additive task data; old waiting/routine blocks have no explicit hook. */
import { isWatching, STATUS, WATCH_STATE } from './constants/statuses.js'
import { CODE } from './constants/transitions.js'
import { isHidden, isTaskHidden } from './project-handoff.js'
import { explicitInstant, extraKey, invalid, isRecord, nonblank, refusal, taskText } from './input.js'
import { revisedUnit, unitOf, unitsOf, withActivity, withTask } from './tasks.js'
import { PROMPT_WATCH } from './constants/prompt-watch.js'
import { SCRIPT_WATCH } from './constants/script-watch.js'
import { ACTIVITY, WORKTREE } from './constants/presentation.js'
import { firedWatch, isScheduledWatch, retiredWatch, watchReplied } from './watches.js'

export const HOOK = Object.freeze({ time: 'time', dependency: 'dependency', feedback: 'userFeedback' })
/** The one hook a task may set on its own card itself (split task C04): the owner's decision, as a link to a question card its own Session already filed (linkedFeedback). Any other pause it asks its manager for (acceptance.js requestPause). */
export const OWN_HOOKS = Object.freeze([HOOK.feedback])
export const BLOCK = Object.freeze({
  idPrefix: 'block:', reasonChars: Object.freeze({ min: 1, max: 500 }),
  fields: Object.freeze(['reason', 'hook']),
  /** Where a task's own block (B03) names its hook in a refusal. */
  ownHookField: 'block.hook',
  hint: Object.freeze({
    dropped: 'That task was dropped, so it is never done. Wait for another task, or ask for it to be reopened first.',
    met: 'Nothing is left to wait for: every task named is finished already, and its work is merged. The task can go on.',
  }),
  /** How many tasks one block may wait for. */
  awaited: 20,
  /** The fields of the hooks the board resolves by itself; a userFeedback hook's are its way's (projectedFeedback, linkedFeedback). */
  hookFields: Object.freeze({ [HOOK.time]: ['kind', 'at'], [HOOK.dependency]: ['kind', 'taskId', 'taskIds'] }),
})

const FEEDBACK = Object.freeze({
  fields: Object.freeze(['question', 'header', 'options', 'multi_select']),
  optionFields: Object.freeze(['label', 'description']),
  field: '.hook.question',
  hookField: '.hook',
  projectedHook: Object.freeze(['kind', 'question']),
  linkedHook: Object.freeze(['kind', 'cardId', 'questionId']),
  /** Where a linked hook keeps the card question it waits on: `{cardId, questionId}`. */
  cardField: 'card',
})
/** The tasks a hook waits for, all of them: a dependency hook names one (`taskId`) or several (`taskIds`); any other hook none. */
export const awaitedIds = (hook) => (hook?.kind === HOOK.dependency ? hook.taskIds ?? [hook.taskId] : [])
const watchingMet = (task) => (isScheduledWatch(task) ? watchReplied(task) : firedWatch(task) !== undefined)
const isFinished = (task) => task !== undefined && (isWatching(task) ? watchingMet(task) : task.status === STATUS.done)
/** Whether finished `task` has work that is not in the branch it was started from (worktrees.js). */
export const isUnmerged = (doc, task) => task?.status === STATUS.done && (doc.worktrees ?? []).some((entry) => entry.taskId === task.id)
/** The finished tasks `unit` waits for only because their work is not merged, once each worktree of theirs has ended so and no merge the owner ordered is on its way (worktrees.js). */
export function unmergedFor(doc, unit) {
  const hook = pendingHook(unit)
  return awaitedIds(hook).filter((id) => hook.withoutMerge?.includes(id) !== true && isUnmerged(doc, doc.tasks.find((task) => task.id === id))
    && doc.worktrees.every((entry) => entry.taskId !== id || (entry.unmerged === true && entry.ordered !== true)))
}
/** Waiting `task` does not need the code of the finished tasks it waits for (`only` these, if given): their work no longer has to be merged first. */
export function withoutMergeOf(doc, task, at, only) {
  const unmerged = (unit) => awaitedIds(pendingHook(unit)).filter((id) => pendingHook(unit).withoutMerge?.includes(id) !== true && isUnmerged(doc, doc.tasks.find((item) => item.id === id)) && (only === undefined || only.includes(id)))
  const units = unitsOf(task).filter((unit) => unmerged(unit).length > 0)
  if (units.length === 0) throw refusal(CODE.notAllowed, 'taskId', undefined, { hint: WORKTREE.hint.noWait })
  const next = units.reduce((result, { id }) => {
    const current = result.tasks.find((item) => item.id === task.id)
    const unit = unitOf(current, id === task.id ? undefined : id)
    const { hook } = unit.block
    return withTask(result, current, revisedUnit(current, unit, { block: { ...unit.block, hook: { ...hook, withoutMerge: [...(hook.withoutMerge ?? []), ...unmerged(unit)] } } }, at))
  }, doc)
  return withActivity(next, task.id, ACTIVITY.worktree, WORKTREE.without, at)
}
/**
 * What dependency hook `hook` waits for (Task Board v4): a work task being done and its work merged, since the waiting task's own
 * worktree is made from there when it starts (the owner, 2027-01-01), unless the manager of the waiting one said that it does not
 * need that work (`withoutMerge`, merge-requests.js); or a watching task's watch firing (the event happening is the dependency being
 * met; a watching task is never done).
 */
export const dependencyMet = (doc, hook) => (task) => isFinished(task) && (!isUnmerged(doc, task) || hook?.withoutMerge?.includes(task.id) === true)
/** A dependency's state as the board tracks and shows it: a work task's status, or "fired" for a fired watching task. */
export const dependencyStatus = (task) => (task === undefined ? null : isWatching(task) && watchingMet(task) ? WATCH_STATE.fired : task.status)
/** The resolution evidence of the met dependencies `tasks`. */
const metDetails = (tasks) => ({ ...(tasks.length === 1 ? { taskId: tasks[0].id } : { taskIds: tasks.map(({ id }) => id) }), ...(tasks.every(isWatching) ? { fired: true } : {}) })

const optional = (value, predicate) => value === undefined || predicate(value)

/**
 * A task's own move away from its block (B03's re-block, L02's submission) must not replace a pending userFeedback hook
 * on its card: that is the board's projected question, a card in the owner's (viewer-scoped) deck, and replacing the
 * block would withdraw it (the owner, 2026-12-18: OWNER_QUESTION_PENDING). A task's own linked question (C04) is held
 * the same way: a task cannot give up a wait for the owner's decision itself; only the owner's admitted answer resolves it.
 */
export function checkNoOwnerQuestion(task) {
  if (pendingHook(task)?.kind === HOOK.feedback) throw refusal(CODE.ownerQuestionPending, 'taskId')
}

/** Whether a task's own `block` names the owner's answer to its own card, which blocks at once; any other is a request to its manager (acceptance.js requestPause). */
export const isOwnerWait = (block) => isRecord(block) && isRecord(block.hook) && OWN_HOOKS.includes(block.hook.kind)
/**
 * What a task's own block (B03) must pass beyond normalizeBlock, checked on its open card in the same write:
 * - no pending owner question (checkNoOwnerQuestion);
 * - a hook record of a kind outside OWN_HOOKS, or (C04) a userFeedback hook in another form than a card link (the
 *   projected question above all), is refused on `block.hook`, before the status table as B03 orders it.
 * Every other check (shape, reason) stays normalizeBlock's; the hook is taken there only as linkedFeedback (service.js blockOwn).
 */
export function checkOwnBlock(task, input) {
  checkNoOwnerQuestion(task)
  const hook = isRecord(input) && isRecord(input.hook) ? input.hook : undefined
  if (hook && (!OWN_HOOKS.includes(hook.kind) || (hook.kind === HOOK.feedback && extraKey(hook, FEEDBACK.linkedHook)))) invalid(BLOCK.ownHookField)
}

/** Question data only: a task block cannot grant permissions or supply its own card identity. */
export function normalizeFeedbackQuestion(input, field) {
  if (!isRecord(input) || extraKey(input, FEEDBACK.fields) || !nonblank(input.question) ||
      !optional(input.header, nonblank) || !optional(input.multi_select, (value) => typeof value === 'boolean')) invalid(field)
  const { question, header, options, multi_select } = input
  const labels = new Set()
  if (options !== undefined) {
    if (!Array.isArray(options)) invalid(field + '.options')
    for (const option of options) {
      if (!isRecord(option) || extraKey(option, FEEDBACK.optionFields) || !nonblank(option.label) ||
          !optional(option.description, (value) => typeof value === 'string') || labels.has(option.label.trim())) invalid(field + '.options')
      labels.add(option.label.trim())
    }
  }
  return {
    question: question.trim(),
    ...(header === undefined ? {} : { header: header.trim() }),
    ...(options === undefined ? {} : { options: options.map(({ label, description }) => ({ label: label.trim(), ...(description === undefined ? {} : { description }) })) }),
    ...(multi_select === undefined ? {} : { multi_select }),
  }
}

/**
 * One way to wait for the owner's decision: `fields`, the hook's only fields; `hook(input, field, id)`, the stored hook
 * (`id`: the block's, which is also its request id; `field`: the block's path in a refusal).
 * Board-projected (projectedFeedback): a question the board projects as a card into the owner's scoped deck (panels.js)
 * and resolves there.
 */
export const projectedFeedback = Object.freeze({
  fields: FEEDBACK.projectedHook,
  hook: (input, field, id) => ({ kind: HOOK.feedback, requestId: id, question: normalizeFeedbackQuestion(input.question, field + FEEDBACK.field) }),
})
/**
 * A task's own wait for the owner's decision (split task C04): its request id linked to one question of a card the
 * task's own Session filed with ask_user (`{cardId, questionId}`). `isOpen(card)` is core's answer for that question
 * now (core main/index.js `taskCards.isOpen`): it must still wait in the owner's deck (not answered, withdrawn, settled
 * or with an answer already queued), else nothing could ever resolve the wait; QUESTION_NOT_OPEN otherwise. The card is
 * core's, so the board projects no second one for it (panels.js) and resolves it only on core's report of the admitted
 * answer (service.js feedbackAnswered).
 */
export const linkedFeedback = (isOpen) => Object.freeze({
  fields: FEEDBACK.linkedHook,
  hook({ cardId, questionId }, field, id) {
    if (!nonblank(cardId) || !nonblank(questionId)) invalid(field + FEEDBACK.hookField)
    if (!isOpen({ cardId, questionId })) throw refusal(CODE.questionNotOpen, field + FEEDBACK.hookField)
    return { kind: HOOK.feedback, requestId: id, [FEEDBACK.cardField]: { cardId, questionId } }
  },
})
/** Whether a card question belongs to `task`'s own Session and still waits in core's task cards (may be absent). */
export const openQuestionFor = (task, cards) => (card) => cards()?.isOpen?.({ sessionId: task.taskSessionId, taskId: task.id, ...card }) === true
/** The card question `hook` waits on when it is a task's linked userFeedback hook (linkedFeedback), else undefined. */
export const linkedCard = (hook) => (hook?.kind === HOOK.feedback ? hook[FEEDBACK.cardField] : undefined)

/**
 * A dependency hook {kind, taskId} or {kind, taskIds} checked: every task named exists, can still be met and does not wait
 * for `task` itself, and one of them at least is not met yet. `field` names the hook in a refusal.
 */
function dependencyHook(doc, task, hook, field) {
  const several = hook.taskIds !== undefined
  const named = field + (several ? '.taskIds' : '.taskId')
  if (several && (hook.taskId !== undefined || !Array.isArray(hook.taskIds) || hook.taskIds.length === 0)) invalid(named)
  const ids = [...new Set(awaitedIds(hook))]
  if (ids.length > BLOCK.awaited) invalid(named)
  const tasks = new Map(doc.tasks.map((item) => [item.id, item]))
  const awaited = ids.map((id) => tasks.get(id))
  if (awaited.some((item) => !item || isTaskHidden(doc, item, task.project_id))) invalid(named)
  // Already met: a finished and merged task, or a watching task whose watch fired and was not re-armed.
  const isMet = dependencyMet(doc, hook)
  if (awaited.every(isMet)) throw refusal(CODE.invalidInput, named, undefined, { hint: BLOCK.hint.met })
  for (const item of awaited.filter((each) => !isMet(each))) {
    // Never met: a dropped task, whose block nobody would hear of again.
    if (item.status === STATUS.dropped) throw refusal(CODE.invalidInput, named, undefined, { hint: BLOCK.hint.dropped })
    if (isScheduledWatch(item)) throw refusal(CODE.invalidInput, named, undefined, { hint: PROMPT_WATCH.hint.inactive })
    if (retiredWatch(item)) throw refusal(CODE.scriptWatchRetired, named, undefined, { hint: SCRIPT_WATCH.hint })
  }
  // `task` is the blocked unit's task: a step waiting on its own task, or on a task that waits on it, never ends.
  const seen = new Set()
  for (const stack = [...awaited]; stack.length > 0;) {
    const current = stack.pop()
    if (current.id === task.id) throw refusal(CODE.dependencyCycle, named)
    if (seen.has(current.id)) continue
    seen.add(current.id)
    for (const unit of unitsOf(current)) stack.push(...awaitedIds(pendingHook(unit)).map((id) => tasks.get(id)).filter(Boolean))
  }
  return { kind: hook.kind, ...(ids.length === 1 ? { taskId: ids[0] } : { taskIds: ids }) }
}

/**
 * A block {reason, hook} checked and stamped; `field` names it in a refusal (`tasks[i].block` in taskboard_add).
 * `feedback`: how a userFeedback hook is taken, projectedFeedback unless the caller passes another way (a task's own
 * block: linkedFeedback).
 */
export function normalizeBlock(doc, task, input, at, newId, field = 'block', feedback = projectedFeedback) {
  if (!isRecord(input) || extraKey(input, BLOCK.fields) || !isRecord(input.hook)) invalid(field)
  const reason = taskText(input.reason, BLOCK.reasonChars, field + '.reason')
  const { hook } = input
  const fields = hook.kind === HOOK.feedback ? feedback.fields : Object.hasOwn(BLOCK.hookFields, hook.kind) ? BLOCK.hookFields[hook.kind] : undefined
  if (fields === undefined || extraKey(hook, fields)) invalid(field + FEEDBACK.hookField)
  const id = newId(BLOCK.idPrefix)
  if (hook.kind === HOOK.time) {
    const due = explicitInstant(hook.at)
    if (!Number.isFinite(due) || due <= at) invalid(field + '.hook.at')
    return { id, reason, hook: { kind: hook.kind, at: due } }
  }
  if (hook.kind === HOOK.dependency) return { id, reason, hook: dependencyHook(doc, task, hook, field + FEEDBACK.hookField) }
  return { id, reason, createdAt: at, hook: feedback.hook(hook, field, id) }
}

/**
 * The status of each task as a live snapshot of `own`'s session gives it for what waits on it. One in an archived Project has none, as
 * if it did not exist (the owner, 2026-12-26); the wait stays, and ends as usual once the Project is restored.
 */
export function awaitedStatuses(doc, own) {
  const hidden = new Set(doc.projects.filter((project) => isHidden(doc, project, own)).map(({ id }) => id))
  return new Map(doc.tasks.filter((task) => !hidden.has(task.project_id) && task.fromArchive !== true).map((task) => [task.id, isUnmerged(doc, task) ? WORKTREE.unmerged : dependencyStatus(task)]))
}

export const pendingHook = (task) => task.status === STATUS.blocked && task.block?.unlockedAt === undefined ? task.block?.hook : undefined

/**
 * Latch immutable resolution evidence on a unit (the task or a step of it, by ID) without selecting its next status. A block
 * its manager set while the task's work ran on (`standing`) also marks the unit's wake record: with work running nobody
 * would tell the task's Session that the wait is over (board-context.js derive).
 */
export function unlockBlock(doc, taskId, unitId, at, details = {}) {
  const task = doc.tasks.find((item) => item.id === taskId)
  const unit = task && unitOf(task, unitId)
  const hook = unit && pendingHook(unit)
  if (!hook) return doc
  const block = { ...unit.block, unlockedAt: at, resolution: { kind: hook.kind, at, ...details } }
  const next = withTask(doc, task, revisedUnit(task, unit, { block }, at))
  return unit.block.standing === true ? { ...next, wakes: { ...next.wakes, [unit.id]: { ...next.wakes[unit.id], over: block.id } } } : next
}

/** `doc` with that unit's block an ordinary one again, which running work lifts. */
function loosened(doc, taskId, unitId, at) {
  const task = doc.tasks.find((item) => item.id === taskId)
  const unit = unitOf(task, unitId)
  const { standing: _standing, ...block } = unit.block
  return withTask(doc, task, revisedUnit(task, unit, { block }, at))
}
/** Preserve a dependency transition even if another writer changes its status before the scheduler runs. */
export function latchDependencyChanges(before, proposed) {
  if (proposed.tasks === before.tasks && proposed.worktrees === before.worktrees) return proposed
  const previous = new Map(before.tasks.map((task) => [task.id, task]))
  const current = new Map(proposed.tasks.map((task) => [task.id, task]))
  let next = proposed
  for (const task of proposed.tasks) for (const unit of unitsOf(task)) {
    const ids = awaitedIds(pendingHook(unit))
    const prior = previous.has(task.id) ? unitOf(previous.get(task.id), unit.id) : undefined
    if (ids.length === 0 || prior?.block?.id !== unit.block.id) continue
    const isMet = dependencyMet(proposed, unit.block.hook)
    const wasMet = dependencyMet(before, prior.block.hook)
    const isSame = (id) => dependencyStatus(current.get(id)) === dependencyStatus(previous.get(id))
    if (ids.every((id) => isSame(id) && isMet(current.get(id)) === wasMet(previous.get(id)))) continue
    const awaited = ids.map((id) => current.get(id))
    // Its manager hears of finished work that is not merged from merge-requests.js.
    const changed = ids.filter((id) => !isSame(id) && !isUnmerged(proposed, current.get(id)))
    if (awaited.every(isMet)) {
      next = unlockBlock(next, task.id, unit.id, Math.max(...awaited.map(({ updatedAt }) => updatedAt)), metDetails(awaited))
    } else if (changed.length > 0) {
      // A dropped one is never met: whoever manages the waiting task has to change its plan.
      const dropped = changed.find((id) => current.get(id)?.status === STATUS.dropped)
      next = { ...next, wakes: { ...next.wakes, [unit.id]: { ...next.wakes[unit.id], dependency: { id: unit.block.id, status: dependencyStatus(current.get(changed[0])), pending: true, ...(dropped === undefined ? {} : { dropped }) } } } }
      // So a block that work of the task cannot lift no longer stands: the task may go on.
      if (dropped !== undefined && unit.block.standing === true) next = loosened(next, task.id, unit.id, current.get(dropped).updatedAt)
    }
  }
  return next
}

/** Resolve persisted hooks without needing a live manager or an open delivery gate. */
export function resolveBlocks(doc, { now, held = new Set() }) {
  let nextAt
  const finished = new Map(doc.tasks.filter(isFinished).map((task) => [task.id, task]))
  for (const task of doc.tasks) for (const unit of unitsOf(task)) {
    const hook = pendingHook(unit)
    if (!hook || held.has(task.id)) continue
    const ids = awaitedIds(hook)
    if (hook.kind === HOOK.time) {
      if (hook.at > now) nextAt = Math.min(nextAt ?? hook.at, hook.at)
      else doc = unlockBlock(doc, task.id, unit.id, now)
    } else if (ids.length > 0 && ids.every((id) => dependencyMet(doc, hook)(finished.get(id)))) {
      doc = unlockBlock(doc, task.id, unit.id, now, metDetails(ids.map((id) => finished.get(id))))
    }
  }
  return { doc, nextAt }
}
