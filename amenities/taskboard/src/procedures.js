/**
 * Procedures (docs/design/taskboard-procedure): the library of reusable ordered stages of parallel
 * steps, and a task's own copy, walked one stage at a time by the board itself (steps.js, step-driver.js). Library
 * records and copies never share state. Pure: the caller passes the board, ids and clocks.
 */
import { ID, LIMITS } from './constants/persistence.js'
import { PROCEDURE } from './constants/procedures.js'
import { TODO } from './constants/steps.js'
import { STATUS } from './constants/statuses.js'
import { CODE } from './constants/transitions.js'
import { actionArgs, checkFields, checkVersion, clip, invalid, refusal, revisedTask, taskText } from './input.js'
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
  [PROCEDURE.stepAction.place]: Object.freeze(['taskId', 'stepId', 'action', 'expectedVersion', 'place']),
  [PROCEDURE.stepAction.done]: Object.freeze(['taskId', 'stepId', 'action', 'expectedVersion']),
  [PROCEDURE.stepAction.skip]: Object.freeze(['taskId', 'stepId', 'action', 'expectedVersion', 'note']),
  [PROCEDURE.stepAction.redo]: Object.freeze(['taskId', 'stepId', 'action', 'expectedVersion', 'note', 'newSession']),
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
/** A step moved to another status leaves its block, reason and review behind (as tasks.js withTasks does), and what its task session had to decide (steps.js); its history stays. */
export const changedStep = ({ block: _block, blockedReason: _reason, review_record: _record, endedAt: _ended, drive, ...step }, changes) => {
  const { handed: _handed, ...rest } = drive ?? {}
  return { ...step, ...(Object.keys(rest).length === 0 ? {} : { drive: rest }), ...changes }
}
/** A rewound step forgets what the board was doing for it, its last run's redo note and the owner's decision on it (a stale approval must not stand). */
const rewound = ({ note: _note, decision: _decision, drive: _drive, ...step }) => step
/** A step back before its run; one the owner skipped stays skipped. */
const pendingAgain = (step) => (step.status === SKIPPED || step.status === PENDING ? step : changedStep(rewound(step), { status: PENDING, ...runField(step) }))
/** Times a step was opened (Q3): stored, else 0 while pending and 1 for one stored before runs were counted; reopening adds one. */
export const runOf = (step) => step.run ?? (step.status === PENDING ? 0 : PROCEDURE.firstRun)
const runField = (step) => (runOf(step) ? { run: runOf(step) } : {})
/** `step` in a new run. `drive`: what the board does first in it (steps.js); without one it opens a work session. */
const reopened = ({ report: _report, ...step }, { note, drive } = {}) => changedStep(rewound(step), { status: STATUS.inProgress, run: runOf(step) + 1, ...(note ? { note } : {}), ...(drive ? { drive } : {}) })
const ended = (procedure, stepId, status, at, extra) => withStep(procedure, stepId, ({ drive: _drive, ask: _ask, ...step }) => changedStep(step, { status, endedAt: at, ...extra }))

/** An unopened procedure's first stage opened (its steps in_progress with no session); the same procedure otherwise. */
export const opened = (procedure) => (isUnopened(procedure) ? mapSteps(procedure, (step, index) => (index === procedure.stage ? reopened(step) : step)) : procedure)

/**
 * A watching task's procedure (its reaction) made ready for the next fire on a re-arm, and again at the fire (one that
 * finished after the re-arm, watches.js fire): a finished or unopened one is unopened again from its first stage (an
 * unopened one already is); one still in flight continues (the owner, 2026-12-09; design README).
 */
export const rearmed = (procedure) => (procedure !== undefined && isComplete(procedure)
  ? { ...mapSteps(procedure, ({ report: _report, ...step }) => changedStep(rewound(step), { status: PENDING })), stage: 0 } : procedure)

/** The merge step open `task` is at now, still to be made. */
export const mergeStep = (task) => (task?.procedure?.accepted === true && task.status !== STATUS.done && task.status !== STATUS.dropped ? currentSteps(task.procedure).find((step) => step.merge === true && step.status === STATUS.inProgress) : undefined)
/** `procedure` once the task's final review is accepted: the first stage after it opens. */
export function acceptedProcedure(procedure) {
  const { ask, ...rest } = mapSteps(procedure, (step, index) => (index === reviewAt(procedure) && !isEnded(step) ? reopened(step) : step))
  // What was accepted does not change any more, so a card that would change it is over.
  return { ...rest, ...(ask === undefined || ask.before !== undefined ? {} : { ask }), stage: reviewAt(procedure), accepted: true }
}
/** A reopened task's: what follows the acceptance waits for the next one. */
export function unacceptedProcedure(procedure) {
  if (procedure?.accepted !== true) return procedure
  const { accepted: _accepted, ...rest } = mapSteps(procedure, (step, index) => (index >= reviewAt(procedure) ? pendingAgain(step) : step))
  return { ...rest, stage: reviewAt(procedure) }
}

/** The next stage opened once every current step is done or skipped (its steps created as in_progress); the same procedure otherwise. A stage the owner skipped whole is passed over. */
export function advanced(procedure) {
  let next = procedure
  while (!isComplete(next) && currentSteps(next).every(isEnded)) {
    const stage = next.stage + 1
    const opens = next.accepted === true || stage < reviewAt(next)
    next = { ...mapSteps(next, (step, index) => (opens && index === stage && !isEnded(step) ? reopened(step) : step)), stage }
  }
  return next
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
export const resetSteps = ({ ask: _ask, ...procedure }) => mapSteps(procedure, ({ drive: _drive, ask: _asked, ...step }, index) => (
  index === procedure.stage && UNFINISHED.includes(step.status) && step.status !== STATUS.inProgress ? changedStep(step, { status: STATUS.inProgress }) : step))
const reviewing = (step) => step.status === STATUS.awaitingReview && step.review_record
export const stepReviews = (task) => (isIncomplete(task.procedure) ? currentSteps(task.procedure).filter(reviewing) : [])
export const stepReviewOf = (task, reviewId) => (task ? stepReviews(task).find((step) => step.review_record.id === reviewId) : undefined)
/** What a step's card shows of what the board does for it: why it is its task session's now, and its report, whole only for the task itself (`whole`). */
const shownStep = ({ drive, report, ask, ...step }, whole) => ({
  ...step, ...(drive?.handed === undefined ? {} : { handed: whole ? drive.handed : { why: drive.handed.why } }),
  ...(report === undefined ? {} : { report: whole ? report.text : clip(report.text, LIMITS.reportChars) }), ...(ask === undefined ? {} : { asksSkip: ask.note }),
})
/** A procedure as the board shows it; each unfinished step of the current stage carries its own wake (`wakeOf(step)`). */
export const procedureView = (procedure, bindings, wakeOf, { whole = false } = {}) => ({
  source: procedure.source, name: procedure.name, stage: procedure.stage, complete: isComplete(procedure),
  ...(procedure.reviewAt === undefined ? {} : { reviewAt: procedure.reviewAt, accepted: procedure.accepted === true }),
  ...(procedure.ask === undefined ? {} : { asksChange: true }),
  stages: procedure.stages.map(({ steps }, index) => ({
    steps: steps.map((step) => ({
      autoJudge: '', ...shownStep(step, whole), ...runField(step), sessions: bindings.filter((binding) => binding.stepId === step.id).map((binding) => binding.bindingId),
      ...(index === procedure.stage && !isComplete(procedure) && !isEnded(step) ? { wake: wakeOf(step) } : {}),
    })),
  })),
})

export function stepArgs(args) {
  actionArgs(args, STEP_ARGS)
  if (typeof args.taskId !== 'string') invalid('taskId')
  return args
}

/**
 * One change of a step and the steps whose sessions end (`closing`); the stage advances as the task settles (tasks.js). `done` is the board's own, once
 * the step was handed in and nobody has to judge it any more; `skip` follows the owner's word (answeredSkip).
 */
export function stepped(procedure, change, { at }) {
  if (!procedure) throw refusal(CODE.noProcedure, 'taskId')
  const { action, stepId } = change
  if (action !== PROCEDURE.stepAction.redo && isComplete(procedure)) throw refusal(CODE.procedureComplete, 'taskId')
  switch (action) {
    case PROCEDURE.stepAction.done: {
      const { step } = currentStep(procedure, stepId, WORKING)
      // Only a step flagged for the owner's review waits for it (m06865); any other is done at once.
      if (step.review) return { procedure: withStep(procedure, stepId, ({ drive: _drive, ...item }) => changedStep(item, { status: STATUS.awaitingReview, review_record: change.review(step) })), closing: [], step }
      return { procedure: ended(procedure, stepId, STATUS.done, at), closing: [stepId], step }
    }
    case PROCEDURE.stepAction.block: {
      const { step } = currentStep(procedure, stepId, WORKING)
      if (step.merge === true) throw refusal(CODE.stepNotOpen, 'stepId')
      // Blocked again replaces the hook as a task's does, keeping the block's reason (a wait stays a wait).
      return { procedure: withStep(procedure, stepId, (item) => (item.status === STATUS.blocked ? { ...item, ...change.block(item) } : changedStep(item, change.block(item)))), closing: [], step }
    }
    default: {
      // Any step of the current or an earlier stage; an earlier one rewinds the procedure there and
      // every later step is pending again. The step's own sessions stop too and leave it (they stay on the
      // task), so its new run is given to the one that did it, or to a new one (`newSession`).
      const { stage, step } = locate(procedure, stepId)
      // Nor is a step redone that the owner's acceptance is based on, or one that waits for it: the owner reopens the task instead.
      if (stage > procedure.stage || (stage >= reviewAt(procedure)) !== (procedure.accepted === true)) throw refusal(CODE.stepNotOpen, 'stepId')
      const note = optionalText(change.note, PROCEDURE.noteChars, 'note')
      if (change.newSession !== undefined && typeof change.newSession !== 'boolean') invalid('newSession')
      const drive = step.merge === true ? undefined : { todo: { kind: TODO.again, ...(change.newSession ? { fresh: true } : {}) } }
      // A complete procedure's rework bindings name no step (null): reopening it ends their work too, so
      // every session at work for an incomplete procedure names a step again.
      const closing = [stepId, ...(isComplete(procedure) ? [null] : []),
        ...procedure.stages.slice(stage + 1).flatMap(({ steps }) => steps.filter((item) => item.status !== PENDING && !isEnded(item)).map((item) => item.id))]
      const steps = mapSteps(procedure, (item, index) => (item.id === stepId ? { ...reopened(item, { note, drive }), ...(change.judged ? { backs: (item.backs ?? 0) + 1 } : {}) }
        : index > stage ? pendingAgain(item) : item))
      return { procedure: { ...steps, stage }, closing, step }
    }
  }
}

const reviewed = (procedure, stepId) => currentStep(procedure, stepId, [STATUS.awaitingReview])
export function approvedStep(procedure, stepId, at) {
  reviewed(procedure, stepId)
  return ended(procedure, stepId, STATUS.done, at, { decision: PROCEDURE.decision.approved })
}
/** `note`: the owner's words, with which the session that did the step goes on. */
export const sentBackStep = (procedure, stepId, note) => {
  reviewed(procedure, stepId)
  return withStep(procedure, stepId, (step) => changedStep(step, { status: STATUS.inProgress, decision: PROCEDURE.decision.sentBack, note, drive: { todo: { kind: TODO.again, by: PROCEDURE.owner } } }))
}

// ------------------------------------------------------------------ what only the owner may do: leave a step out, or change one that has not begun (DESIGN §53.4)

/** `procedure` with the owner asked to let step `stepId` be left out: one of the current stage, or of a later one. `ask`: `{id, at, note, own?}`. */
export function askedSkip(procedure, stepId, ask) {
  if (!procedure) throw refusal(CODE.noProcedure, 'taskId')
  const { stage, step } = locate(procedure, stepId)
  if (isEnded(step) || stage < procedure.stage || (isComplete(procedure) && stage < reviewAt(procedure))) throw refusal(CODE.stepNotOpen, 'stepId')
  return withStep(procedure, stepId, (item) => ({ ...item, ask }))
}
/** The owner's answer: the step is skipped, or done as it stands (`wanted`), with their `words` for whoever does it. */
export const answeredSkip = (procedure, stepId, { skips, words, at }) => (skips ? ended(procedure, stepId, SKIPPED, at)
  : withStep(procedure, stepId, ({ ask: _ask, ...step }) => ({ ...step, wanted: words ? { words } : {} })))

/** Everything a caller gives a step: two steps alike in it are one to a change of the procedure. */
const contentOf = ({ name, instruction = '', review, autoJudge = '', merge }) => JSON.stringify([name, instruction, review === true, autoJudge, merge === true])
/**
 * `next`, stages as a caller gives them, in the place of the stages `old`: a step that stands in both keeps its record. `isAdding`: none of `old` is
 * lost or changed, and its stages come in their order, each within one of `next`.
 */
function replacedStages(old, next, newId) {
  const left = old.flatMap(({ steps }) => steps)
  const stages = next.map(({ steps }) => ({ steps: steps.map((step) => {
    const index = left.findIndex((item) => contentOf(item) === contentOf(step))
    return index < 0 ? { id: newId(ID.step), ...step, status: PENDING } : left.splice(index, 1)[0]
  }) }))
  let at = -1
  const isAdding = old.every(({ steps }) => {
    at = stages.findIndex((stage, index) => index > at && steps.every((step) => stage.steps.includes(step)))
    return at >= 0
  })
  return { stages, isAdding }
}
/** `procedure` with what follows its first `kept` stages replaced, `before` its final review and `after` it; undefined leaves that part as it is. */
function changedAfter(procedure, { kept, before, after, name, source }, newId) {
  const { reviewAt: _review, ...rest } = procedure
  const review = Math.max(kept, reviewAt(procedure))
  const part = (old, next) => (next === undefined ? { stages: old, isAdding: true } : replacedStages(old, next, newId))
  const first = part(procedure.stages.slice(kept, review), before)
  const last = part(procedure.stages.slice(review), after)
  const stages = [...procedure.stages.slice(0, kept), ...first.stages, ...last.stages]
  const at = kept > reviewAt(procedure) ? reviewAt(procedure) : kept + first.stages.length
  return { isAdding: first.isAdding && last.isAdding, procedure: { ...rest, ...(name === undefined ? {} : { name, source }), stages, ...(procedure.accepted === true || at < stages.length ? { reviewAt: at } : {}) } }
}
/** `procedure` at `stage`: its steps open when `isOpen`, and nothing after them begun. */
const standingAt = (procedure, stage, isOpen) => mapSteps({ ...procedure, stage }, (step, index) => (
  index > stage || (index === stage && !isOpen) ? pendingAgain(step) : index === stage && step.status === PENDING ? reopened(step) : step))
/** Whether the owner is asked about a change of what `procedure` has come to, so that the board opens nothing more of it. */
export const isHeld = (procedure) => procedure?.ask !== undefined && procedure.stage >= procedure.ask.kept
/**
 * `procedure` after `change` `{kept, before?, after?, name?, source?}`, or, when a step that has not begun would be lost or another one, the procedure as it
 * is with the owner asked (`ask`, `{id, at}`) and the change kept for their answer. `change` undefined takes the whole procedure away.
 */
function changedOrAsked(procedure, change, ask, newId) {
  if (change !== undefined) {
    const { ask: _before, ...rest } = procedure
    const { procedure: next, isAdding } = changedAfter(rest, change, newId)
    if (isAdding) return standingAt(next, next.stage, !isUnopened(procedure))
  }
  return { ...procedure, ask: { ...ask, kept: 0, ...(change ?? { removes: true }) } }
}
/** The owner's answer to that card. `undefined`: the task has no procedure any more. */
export function answeredChange(procedure, agrees, newId) {
  const { ask, ...rest } = procedure
  if (!agrees) return rest
  if (ask.removes) return undefined
  const { procedure: next } = changedAfter(rest, ask, newId)
  return standingAt(next, Math.min(next.stage, ask.kept), !isUnopened(procedure))
}

/** A manager's `revise` of what comes after the current stage, and after the acceptance only after that. */
export function revised(procedure, { stages, after }, ask, newId) {
  if (!procedure) throw refusal(CODE.noProcedure, 'taskId')
  if (isComplete(procedure)) throw refusal(CODE.procedureComplete, 'taskId')
  const review = reviewAt(procedure)
  if (stages === undefined ? after === undefined : procedure.accepted === true) invalid('stages')
  const kept = procedure.accepted === true ? procedure.stage + 1 : Math.min(procedure.stage + 1, review)
  const bounds = { min: 0, max: PROCEDURE.stages.max }
  const before = stages === undefined ? undefined : normalizeStages(stages, 'stages', { bounds })
  const last = after === undefined ? undefined : normalizeStages(after, 'after', { bounds, merges: true })
  const length = kept + (before ?? procedure.stages.slice(kept, Math.max(kept, review))).length + (last ?? procedure.stages.slice(Math.max(kept, review))).length
  if (length > PROCEDURE.stages.max) invalid(after === undefined ? 'stages' : 'after')
  return changedOrAsked(procedure, { kept, ...(before === undefined ? {} : { before }), ...(last === undefined ? {} : { after: last }) }, ask, newId)
}
/** Another whole procedure (`next`, of snapshotOf; undefined: none) in the place of `procedure`, none of whose steps a session has worked on. */
export function replaced(procedure, next, ask, newId) {
  if (procedure === undefined) return next
  const part = (stages) => stages.map(({ steps }) => ({ steps: steps.map(({ id: _id, status: _status, run: _run, ...step }) => step) }))
  return changedOrAsked(procedure, next && { kept: 0, before: part(next.stages.slice(0, reviewAt(next))), after: part(next.stages.slice(reviewAt(next))), name: next.name, source: next.source }, ask, newId)
}
/** The steps that the open card of `procedure` would take away, those it would change or add, by name. */
export function askedChange(procedure) {
  const { ask } = procedure
  const namesOf = (stages) => stages.flatMap(({ steps }) => steps)
  const review = Math.max(ask.kept, reviewAt(procedure))
  const old = [...(ask.before === undefined && !ask.removes ? [] : namesOf(procedure.stages.slice(ask.kept, review))), ...(ask.after === undefined && !ask.removes ? [] : namesOf(procedure.stages.slice(review)))]
  const next = namesOf([...(ask.before ?? []), ...(ask.after ?? [])])
  const nextNames = next.map(({ name }) => name)
  const oldNames = old.map(({ name }) => name)
  return {
    removed: oldNames.filter((name) => !nextNames.includes(name)), added: nextNames.filter((name) => !oldNames.includes(name)),
    changed: next.filter((step) => oldNames.includes(step.name) && !old.some((item) => contentOf(item) === contentOf(step))).map(({ name }) => name),
  }
}
