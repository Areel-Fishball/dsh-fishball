/**
 * Procedures (docs/design/taskboard-procedure): the library of reusable ordered stages of parallel
 * steps, and a task's own copy, walked one stage at a time with a new session per step. Library
 * records and copies never share state. Pure: the caller passes the board, ids and clocks.
 */
import { ID, LIMITS } from './constants/persistence.js'
import { PROCEDURE } from './constants/procedures.js'
import { STATUS } from './constants/statuses.js'
import { CODE } from './constants/transitions.js'
import { actionArgs, checkFields, checkVersion, invalid, refusal, revisedTask, taskText } from './input.js'
import { isHidden } from './project-handoff.js'
import { projectById, projectName } from './projects.js'

const { pending: PENDING, skipped: SKIPPED } = PROCEDURE.status
const ENDED = Object.freeze([STATUS.done, SKIPPED])
/** The stages before a task's final review: all of them, unless its procedure goes on after the acceptance (the owner, 2027-01-01). */
export const reviewAt = (procedure) => procedure.reviewAt ?? procedure.stages.length
/** A current step's statuses that work may still change (attach, done, block); awaiting_review waits on the owner. */
const WORKING = Object.freeze([STATUS.inProgress, STATUS.blocked])
const UNFINISHED = Object.freeze([...WORKING, STATUS.awaitingReview])
const FIELD = Object.freeze({
  stage: Object.freeze(['steps']),
  step: Object.freeze(['name', 'instruction', 'review', 'autoJudge']),
  inline: Object.freeze(['name', 'stages', 'after']),
})
const LIBRARY_ARGS = Object.freeze({
  [PROCEDURE.action.list]: Object.freeze(['action', 'project']),
  [PROCEDURE.action.create]: Object.freeze(['action', 'name', 'project_id', 'stages', 'after']),
  [PROCEDURE.action.update]: Object.freeze(['action', 'id', 'expectedVersion', 'name', 'stages', 'after']),
  [PROCEDURE.action.delete]: Object.freeze(['action', 'id']),
})
const STEP_ARGS = Object.freeze({
  [PROCEDURE.stepAction.done]: Object.freeze(['taskId', 'stepId', 'action', 'expectedVersion', 'review']),
  [PROCEDURE.stepAction.skip]: Object.freeze(['taskId', 'stepId', 'action', 'expectedVersion']),
  [PROCEDURE.stepAction.redo]: Object.freeze(['taskId', 'stepId', 'action', 'expectedVersion', 'note']),
  [PROCEDURE.stepAction.revise]: Object.freeze(['taskId', 'action', 'stages', 'after', 'expectedVersion']),
  [PROCEDURE.stepAction.block]: Object.freeze(['taskId', 'stepId', 'action', 'expectedVersion', 'block']),
})
/** Omitted is '', any non-string (null too) is refused. */
const optionalText = (value, bounds, field) => taskText(value === undefined ? '' : value, bounds, field)
const path = (field, index, key) => field + '[' + index + ']' + (key ? '.' + key : '')
const inRange = (list, bounds) => Array.isArray(list) && list.length >= bounds.min && list.length <= bounds.max
function normalizeStep(step, field) {
  checkFields(step, FIELD.step, field)
  if (step.review !== undefined && typeof step.review !== 'boolean') invalid(field + '.review')
  return {
    name: taskText(step.name, PROCEDURE.stepNameChars, field + '.name'),
    instruction: taskText(step.instruction ?? '', PROCEDURE.instructionChars, field + '.instruction'),
    review: step.review === true,
    autoJudge: optionalText(step.autoJudge, PROCEDURE.autoJudgeChars, field + '.autoJudge'),
  }
}

function normalizeStages(value, field, { bounds = PROCEDURE.stages, merges = false } = {}) {
  if (!inRange(value, bounds)) invalid(field)
  return value.map((stage, index) => {
    checkFields(stage, FIELD.stage, path(field, index))
    if (!inRange(stage.steps, PROCEDURE.steps)) invalid(path(field, index, 'steps'))
    const merging = stage.steps.findIndex((step) => step?.merge === true)
    if (merging >= 0) {
      // It has the task's worktree for itself: no step beside it.
      if (!merges || stage.steps.length > 1) invalid(path(path(field, index, 'steps'), merging, 'merge'))
      const [step] = stage.steps
      checkFields(step, PROCEDURE.merge.fields, path(path(field, index, 'steps'), merging))
      return { steps: [{ name: taskText(step.name ?? PROCEDURE.merge.name, PROCEDURE.stepNameChars, path(path(field, index, 'steps'), 0, 'name')), instruction: '', review: false, autoJudge: '', merge: true }] }
    }
    return { steps: stage.steps.map((step, at) => normalizeStep(step, path(path(field, index, 'steps'), at))) }
  })
}

/**
 * The two parts of a procedure, checked: `stages` up to the final review, `after` what follows its acceptance. One left out is
 * `previous`'s; one of them has to have a stage.
 */
function normalizeParts(args, previous = {}) {
  const bounds = { min: 0, max: PROCEDURE.stages.max }
  const after = args.after === undefined ? previous.after ?? [] : normalizeStages(args.after, 'after', { bounds, merges: true })
  const stages = args.stages === undefined && previous.stages !== undefined ? previous.stages : normalizeStages(args.stages, 'stages', { bounds })
  if (!inRange([...stages, ...after], PROCEDURE.stages)) invalid(args.after === undefined || stages.length > PROCEDURE.stages.max ? 'stages' : 'after')
  return { stages, ...(after.length > 0 || previous.after !== undefined ? { after } : {}) }
}

export const procedureArgs = (args) => actionArgs(args, LIBRARY_ARGS)
const indexOf = (doc, id) => {
  if (typeof id !== 'string') invalid('id')
  const index = doc.procedures.findIndex((item) => item.id === id)
  if (index < 0) throw refusal(CODE.procedureNotFound, 'id')
  return index
}
const checkName = (doc, scope, value, except) => {
  const name = projectName(value, 'name')
  // Unique within one scope only: Fishball and the UI always refer to IDs.
  if (doc.procedures.some((item) => item.project_id === scope && item.name === name && item.id !== except)) throw refusal(CODE.procedureNameTaken, 'name')
  return name
}

export function createProcedure(doc, args, at, newId) {
  const scope = args.project_id ?? null
  if (scope !== null) projectById(doc, scope, 'project_id')
  const name = checkName(doc, scope, args.name)
  const parts = normalizeParts(args)
  if (doc.procedures.length >= PROCEDURE.perBoard) throw refusal(CODE.limitReached, 'procedures')
  const procedure = { id: newId(ID.procedure), project_id: scope, name, ...parts, version: LIMITS.firstVersion, createdAt: at, updatedAt: at }
  return { doc: { ...doc, procedures: [...doc.procedures, procedure] }, id: procedure.id }
}

export function updateProcedure(doc, args, at) {
  const index = indexOf(doc, args.id)
  const previous = doc.procedures[index]
  if (!Number.isSafeInteger(args.expectedVersion)) invalid('expectedVersion')
  checkVersion(previous, args.expectedVersion)
  if (args.name === undefined && args.stages === undefined && args.after === undefined) invalid('name|stages')
  const changes = {
    ...(args.name === undefined ? {} : { name: checkName(doc, previous.project_id, args.name, previous.id) }),
    ...(args.stages === undefined && args.after === undefined ? {} : normalizeParts(args, previous)),
  }
  const procedure = revisedTask(previous, changes, at)
  return { doc: procedure === previous ? doc : { ...doc, procedures: doc.procedures.with(index, procedure) }, id: previous.id }
}

const tasksUsing = (doc, id) => doc.tasks.filter((task) => task.procedure?.source?.id === id).length
export function deleteProcedure(doc, args) {
  const index = indexOf(doc, args.id)
  return { doc: { ...doc, procedures: doc.procedures.toSpliced(index, 1) }, deleted: args.id, tasks_using: tasksUsing(doc, args.id) }
}

/** The procedures a task in `projectId` may use (the owner, Q2: subprojects inherit): its Project's, each ancestor's nearest first but an archived one's, the global ones. */
export function availableTo(doc, projectId) {
  const byId = new Map(doc.projects.map((project) => [project.id, project]))
  const scopes = []
  for (let project = byId.get(projectId); project; project = byId.get(project.parent_project_id)) if (!isHidden(doc, project, projectId)) scopes.push(project.id)
  scopes.push(null)
  return scopes.flatMap((scope) => doc.procedures.filter((item) => item.project_id === scope))
}

export const libraryEntry = (doc, projects, { after = [], ...procedure }) => ({
  ...procedure, ...(after.length > 0 ? { after } : {}), scope: procedure.project_id === null ? null : { project_id: procedure.project_id, project_path: projects.path(procedure.project_id) },
  tasks_using: tasksUsing(doc, procedure.id),
})

const runs = (stages, status, newId) => stages.map(({ steps }) => ({ steps: steps.map((step) => ({ id: newId(ID.step), ...step, status })) }))

/** An inline procedure's parts, a refusal naming them under `field`. */
function inlineParts(value, field) {
  try { return normalizeParts(value) } catch (error) {
    if (typeof error?.field === 'string') error.field = field + '.' + error.field
    throw error
  }
}

/**
 * A task's copy of an available library procedure (by ID) or an inline `{name, stages}`. `open`: its first stage
 * opens now (its steps in_progress with no session); otherwise it stays unopened (every step pending) until an
 * attach to a first-stage step, or a watching task's fire, opens it (Task Board v4 §3).
 */
export function snapshotOf(doc, projectId, value, newId, field, open = true) {
  let base
  if (typeof value === 'string') {
    const found = availableTo(doc, projectId).find((item) => item.id === value)
    if (!found) throw refusal(CODE.procedureNotFound, field)
    base = { source: { id: found.id, version: found.version, name: found.name, project_id: found.project_id }, name: found.name, stages: found.stages, after: found.after ?? [] }
  } else {
    checkFields(value, FIELD.inline, field)
    base = { source: null, name: projectName(value.name, field + '.name'), ...inlineParts(value, field) }
  }
  const { after = [] } = base
  const first = base.stages.slice(0, 1)
  const rest = [...base.stages.slice(1), ...after]
  // Only the current stage's steps exist as tasks (in_progress); later ones are created when their stage opens.
  return { source: base.source, name: base.name, stage: 0, ...(after.length > 0 ? { reviewAt: base.stages.length } : {}), stages: [...runs(first, open ? STATUS.inProgress : PENDING, newId), ...runs(rest, PENDING, newId)] }
}

/** Whether its steps are through for now: all before the final review until that is accepted (`accepted`), then all of them. */
export const isComplete = (procedure) => procedure.stage >= (procedure.accepted === true ? procedure.stages.length : reviewAt(procedure))
export const currentSteps = (procedure) => (isComplete(procedure) ? [] : procedure.stages[procedure.stage]?.steps ?? [])
/** Whether the final review's acceptance starts more steps instead of ending the task. */
export const goesOnAfter = (procedure) => procedure !== undefined && procedure.accepted !== true && isComplete(procedure) && reviewAt(procedure) < procedure.stages.length
/** Whether the accepted task has every step behind it, so that the board finishes it (after-acceptance.js). */
export const isThrough = (procedure) => procedure?.accepted === true && isComplete(procedure)
/** Whether the steps are done and the task's review is to be filed; a procedure of steps after the acceptance alone is none to hand in. */
export const awaitsReview = (procedure) => procedure !== undefined && procedure.accepted !== true && isComplete(procedure) && reviewAt(procedure) > 0
export const isEnded = (step) => ENDED.includes(step.status)
/** A procedure held before its first stage (every current step pending): its task acts as a plain task until it opens. */
export const isUnopened = (procedure) => !isComplete(procedure) && currentSteps(procedure).every((step) => step.status === PENDING)
export const isIncomplete = (procedure) => procedure !== undefined && !isComplete(procedure)
/** The current stage's steps not yet done or skipped. */
export const unendedSteps = (procedure) => currentSteps(procedure).filter((step) => !isEnded(step))
const stepsOf = (procedure) => (procedure?.stages ?? []).flatMap(({ steps }) => steps)
/**
 * Refuses `next` (undefined: none) in the place of `procedure` when it has fewer steps marked for the owner's review that the
 * owner has not decided, or when it loses one that is with them now: such a step is not a manager's to take away (DESIGN §46.2).
 */
export function checkOwnersSteps(procedure, next, field) {
  const waiting = (item) => stepsOf(item).filter((step) => step.review && step.status !== STATUS.done)
  const lost = waiting(procedure).some((step) => step.status === STATUS.awaitingReview && !stepsOf(next).includes(step))
  if (lost || waiting(next).length < waiting(procedure).length) throw refusal(CODE.reviewOwnerOnly, field, undefined, { hint: PROCEDURE.ownersStep })
}
/** Whether a step marked for the owner's review was skipped: the owner then accepts the task's result (DESIGN §46.2). */
export const skippedReview = (procedure) => stepsOf(procedure).some((step) => step.review && step.status === SKIPPED)
function locate(procedure, stepId) {
  if (typeof stepId !== 'string') invalid('stepId')
  for (const [stage, { steps }] of procedure.stages.entries()) {
    const index = steps.findIndex((step) => step.id === stepId)
    if (index >= 0) return { stage, index, step: steps[index] }
  }
  throw refusal(CODE.stepNotFound, 'stepId')
}
function currentStep(procedure, stepId, statuses) {
  const found = locate(procedure, stepId)
  if (found.stage !== procedure.stage || !statuses.includes(found.step.status)) throw refusal(CODE.stepNotOpen, 'stepId')
  return found
}
const mapSteps = (procedure, fn) => ({ ...procedure, stages: procedure.stages.map((stage, index) => ({ steps: stage.steps.map((step) => fn(step, index)) })) })
/** `procedure` with step `stepId` replaced by `fn(step)`. */
export const withStep = (procedure, stepId, fn) => mapSteps(procedure, (step) => (step.id === stepId ? fn(step) : step))
/** A step moved to another status leaves its block, reason, review and step-judge handoff behind (as tasks.js withTasks does); its history stays. */
export const changedStep = ({ block: _block, blockedReason: _reason, review_record: _record, endedAt: _ended, handoff: _handoff, ...step }, changes) => ({ ...step, ...changes })
/** A rewound step forgets its last run's redo note and the owner's decision on it (a stale approval must not stand). */
const rewound = ({ note: _note, decision: _decision, ...step }) => step
/** Whether a redo of `stepId` reopens an owner-review step or rewinds a step the owner approved (only Fishball may, the owner 2026-12-07). */
export function redoesReview(procedure, stepId) {
  const { stage, step } = locate(procedure, stepId)
  return step.review || procedure.stages.slice(stage + 1).some(({ steps }) => steps.some((item) => item.decision === PROCEDURE.decision.approved))
}
/** Times a step was opened (Q3): stored, else 0 while pending and 1 for one stored before runs were counted; reopening adds one. */
export const runOf = (step) => step.run ?? (step.status === PENDING ? 0 : PROCEDURE.firstRun)
const runField = (step) => (runOf(step) ? { run: runOf(step) } : {})
const reopened = (step, note) => changedStep(rewound(step), { status: STATUS.inProgress, run: runOf(step) + 1, ...(note ? { note } : {}) })
const ended = (procedure, stepId, status, at, extra) => withStep(procedure, stepId, (step) => changedStep(step, { status, endedAt: at, ...extra }))

/** An unopened procedure's first stage opened (its steps in_progress with no session); the same procedure otherwise. */
export const opened = (procedure) => (isUnopened(procedure) ? mapSteps(procedure, (step, index) => (index === procedure.stage ? reopened(step) : step)) : procedure)

/**
 * A watching task's procedure (its reaction) made ready for the next fire on a re-arm, and again at the fire (one that
 * finished after the re-arm, watches.js fire): a finished or unopened one is unopened again from its first stage (an
 * unopened one already is); one still in flight continues (the owner, 2026-12-09; design README).
 */
export const rearmed = (procedure) => (procedure !== undefined && isComplete(procedure)
  ? { ...mapSteps(procedure, (step) => changedStep(rewound(step), { status: PENDING })), stage: 0 } : procedure)

/** The merge step open `task` is at now, still to be made. */
export const mergeStep = (task) => (task?.procedure?.accepted === true && task.status !== STATUS.done && task.status !== STATUS.dropped ? currentSteps(task.procedure).find((step) => step.merge === true && step.status === STATUS.inProgress) : undefined)
/** `procedure` once the task's final review is accepted: the first stage after it opens. */
export const acceptedProcedure = (procedure) => ({ ...mapSteps(procedure, (step, index) => (index === reviewAt(procedure) ? reopened(step) : step)), stage: reviewAt(procedure), accepted: true })
/** A reopened task's: what follows the acceptance waits for the next one. */
export function unacceptedProcedure(procedure) {
  if (procedure?.accepted !== true) return procedure
  const { accepted: _accepted, ...rest } = mapSteps(procedure, (step, index) => (index >= reviewAt(procedure) ? changedStep(rewound(step), { status: PENDING, ...runField(step) }) : step))
  return { ...rest, stage: reviewAt(procedure) }
}

/** The next stage opened once every current step is done or skipped (its steps created as in_progress); the same procedure otherwise. */
export function advanced(procedure) {
  if (isComplete(procedure) || !currentSteps(procedure).every(isEnded)) return procedure
  const stage = procedure.stage + 1
  const opens = procedure.accepted === true || stage < reviewAt(procedure)
  return { ...mapSteps(procedure, (step, index) => (opens && index === stage ? reopened(step) : step)), stage }
}

/** The step a new binding works on: an unstaffed working step of the current stage; none for a complete procedure (rework after Send back). */
export function claimStep(procedure, bindings, stepId) {
  const given = stepId !== undefined && stepId !== null
  if (!isIncomplete(procedure)) {
    if (given) throw refusal(procedure ? CODE.procedureComplete : CODE.noProcedure, 'stepId')
    return null
  }
  if (!given) throw refusal(CODE.stepRequired, 'stepId')
  // The board runs a merge itself.
  if (currentStep(procedure, stepId, WORKING).step.merge === true) throw refusal(CODE.stepNotOpen, 'stepId')
  if (bindings.some((binding) => binding.stepId === stepId)) throw refusal(CODE.stepAlreadyStaffed, 'stepId')
  return stepId
}

/** A closed task's unfinished current steps start again from in_progress: their sessions are gone and their reviews void. */
export const resetSteps = (procedure) => mapSteps(procedure, (step, index) => (
  index === procedure.stage && UNFINISHED.includes(step.status) && step.status !== STATUS.inProgress ? changedStep(step, { status: STATUS.inProgress }) : step))
const reviewing = (step) => step.status === STATUS.awaitingReview && step.review_record
export const stepReviews = (task) => (isIncomplete(task.procedure) ? currentSteps(task.procedure).filter(reviewing) : [])
export const stepReviewOf = (task, reviewId) => (task ? stepReviews(task).find((step) => step.review_record.id === reviewId) : undefined)
/** A procedure as the board shows it; each unfinished step of the current stage carries its own wake (`wakeOf(step)`). */
export const procedureView = (procedure, bindings, wakeOf) => ({
  source: procedure.source, name: procedure.name, stage: procedure.stage, complete: isComplete(procedure),
  ...(procedure.reviewAt === undefined ? {} : { reviewAt: procedure.reviewAt, accepted: procedure.accepted === true }),
  stages: procedure.stages.map(({ steps }, index) => ({
    steps: steps.map((step) => ({
      autoJudge: '', ...step, ...runField(step), sessions: bindings.filter((binding) => binding.stepId === step.id).map((binding) => binding.bindingId),
      ...(index === procedure.stage && !isComplete(procedure) && !isEnded(step) ? { wake: wakeOf(step) } : {}),
    })),
  })),
})

export function stepArgs(args) {
  actionArgs(args, STEP_ARGS)
  if (typeof args.taskId !== 'string') invalid('taskId')
  return args
}

/** One taskboard_step change and the steps whose sessions end (`closing`); the stage advances as the task settles (tasks.js). */
export function stepped(procedure, change, { at, newId }) {
  if (!procedure) throw refusal(CODE.noProcedure, 'taskId')
  const { action, stepId } = change
  if (action !== PROCEDURE.stepAction.redo && isComplete(procedure)) throw refusal(CODE.procedureComplete, 'taskId')
  switch (action) {
    case PROCEDURE.stepAction.done: {
      const { step } = currentStep(procedure, stepId, WORKING)
      if (step.merge === true && change.host !== true) throw refusal(CODE.stepNotOpen, 'stepId')
      // Only a step flagged for the owner's review waits for it (m06865); any other is done at once.
      if (step.review) return { procedure: withStep(procedure, stepId, (item) => changedStep(item, { status: STATUS.awaitingReview, review_record: change.review() })), closing: [], step }
      return { procedure: ended(procedure, stepId, STATUS.done, at), closing: [stepId], step }
    }
    case PROCEDURE.stepAction.skip: {
      const { step } = currentStep(procedure, stepId, UNFINISHED)
      return { procedure: ended(procedure, stepId, SKIPPED, at), closing: [stepId], step }
    }
    case PROCEDURE.stepAction.block: {
      const { step } = currentStep(procedure, stepId, WORKING)
      if (step.merge === true) throw refusal(CODE.stepNotOpen, 'stepId')
      // Blocked again replaces the hook as a task's does, keeping the block's reason (a wait stays a wait).
      return { procedure: withStep(procedure, stepId, (item) => (item.status === STATUS.blocked ? { ...item, ...change.block(item) } : changedStep(item, change.block(item)))), closing: [], step }
    }
    case PROCEDURE.stepAction.redo: {
      // Any step of the current or an earlier stage; an earlier one rewinds the procedure there and
      // every later step is pending again. The step's own sessions stop too and leave it (they stay on the
      // task), so its new run is given to one of them again or to a new one.
      const { stage, step } = locate(procedure, stepId)
      // Nor is a step redone that the owner's acceptance is based on, or one that waits for it: the owner reopens the task instead.
      if (stage > procedure.stage || (stage >= reviewAt(procedure)) !== (procedure.accepted === true)) throw refusal(CODE.stepNotOpen, 'stepId')
      const note = optionalText(change.note, PROCEDURE.noteChars, 'note')
      // A complete procedure's rework bindings name no step (null): reopening it ends their work too, so
      // every session at work for an incomplete procedure names a step again.
      const closing = [stepId, ...(isComplete(procedure) ? [null] : []),
        ...procedure.stages.slice(stage + 1).flatMap(({ steps }) => steps.filter((item) => item.status !== PENDING && !isEnded(item)).map((item) => item.id))]
      const steps = mapSteps(procedure, (item, index) => (item.id === stepId ? reopened(item, note)
        : index > stage ? changedStep(rewound(item), { status: PENDING, ...runField(item) }) : item))
      return { procedure: { ...steps, stage }, closing, step }
    }
    default: {
      // Only the stages after the current one change; done and current stages are kept as they are, and once the task is
      // accepted so is all before that.
      const review = reviewAt(procedure)
      const isAccepted = procedure.accepted === true
      if (change.stages === undefined ? change.after === undefined : isAccepted) invalid('stages')
      const kept = procedure.stages.slice(0, isAccepted ? procedure.stage + 1 : Math.min(procedure.stage + 1, review))
      const room = (used) => ({ bounds: { min: 0, max: PROCEDURE.stages.max - used } })
      const before = isAccepted ? [] : change.stages === undefined ? procedure.stages.slice(kept.length, review) : runs(normalizeStages(change.stages, 'stages', room(kept.length)), PENDING, newId)
      const after = change.after === undefined ? procedure.stages.slice(review) : runs(normalizeStages(change.after, 'after', { ...room(kept.length + before.length), merges: true }), PENDING, newId)
      const stages = [...kept, ...before, ...after]
      if (stages.length > PROCEDURE.stages.max) invalid('stages')
      const { reviewAt: _review, ...rest } = procedure
      const at = isAccepted ? review : kept.length + before.length
      const revised = { ...rest, stages, ...(isAccepted || at < stages.length ? { reviewAt: at } : {}) }
      checkOwnersSteps(procedure, revised, change.stages === undefined ? 'after' : 'stages')
      return { procedure: revised, closing: [] }
    }
  }
}

const reviewed = (procedure, stepId) => currentStep(procedure, stepId, [STATUS.awaitingReview])
export function approvedStep(procedure, stepId, at) {
  reviewed(procedure, stepId)
  return ended(procedure, stepId, STATUS.done, at, { decision: PROCEDURE.decision.approved })
}
export const sentBackStep = (procedure, stepId) => {
  reviewed(procedure, stepId)
  return withStep(procedure, stepId, (step) => changedStep(step, { status: STATUS.inProgress, decision: PROCEDURE.decision.sentBack }))
}
