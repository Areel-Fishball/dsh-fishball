/** The procedure library (taskboard_procedure, the owner's route) and a task's steps (taskboard_step; the board's own changes, step-driver.js), through the one close. */
import { handled } from './failures.js'
import { CLOSE_SOURCE, END_REASON } from './constants/closes.js'
import { ID } from './constants/persistence.js'
import { ACTIVITY } from './constants/presentation.js'
import { PROCEDURE } from './constants/procedures.js'
import { SCHEDULE } from './constants/scheduling.js'
import { isClosed, STATUS } from './constants/statuses.js'
import { STEP_HINT, STEP_RUN } from './constants/steps.js'
import { CODE } from './constants/transitions.js'
import { checkFields, clip, invalid, isRecord, nonblank, refusal, taskText, transitionError } from './input.js'
import { newId, openTaskIn, sessionsOut } from './board-context.js'
import { activeBindings, factAddress, hostChange, managerAddress, settleProcedure, unitSessions, withActivity, withChange, withNotice } from './tasks.js'
import { stepCloseNotice } from './close.js'
import { requestPause } from './acceptance.js'
import { HOOK, checkNoOwnerQuestion, checkOwnBlock, isOwnerWait, linkedFeedback, normalizeBlock, openQuestionFor, pendingHook } from './blocks.js'
import { REVIEW, normalizeReview, reviewOf, workersRefusal } from './reviews.js'
import { projection, resolveProject } from './projects.js'
import { answeredChange, answeredSkip, askedSkip, availableTo, createProcedure, currentSteps, deleteProcedure, isEnded, libraryEntry, procedureArgs, revised, stepArgs, stepped, updateProcedure, withStep } from './procedures.js'
import { isPassable, openedByPlace, passed, placed, reportBody, runStep, runSteps, withRun } from './steps.js'
import { transitionRefusal } from './rules.js'
import { projectForScope, projectInScope, taskInScope } from './board.js'

const ACTION = PROCEDURE.stepAction
/** What a task's own session may do with its steps, and what its manager may; the board itself ends a step (DESIGN §53). */
const OWN_STEP_ACTIONS = Object.freeze([ACTION.place, ACTION.done, ACTION.skip, ACTION.redo, ACTION.block])
const MANAGER_STEP_ACTIONS = Object.freeze([ACTION.skip, ACTION.redo, ACTION.block, ACTION.revise])
const withStepLine = (doc, taskId, action, step, at) => withActivity(doc, taskId, ACTIVITY.step, PROCEDURE.activity(action, step), at)

/**
 * @param deps.targets - `() => {targetId, name, state}[]`: the connected DSHs, one of which a place names
 */
export function createProcedureService({ board, closes, sessionsFor, taskOut, targets = () => [], cards = () => undefined }) {
  /** One step change with its activity line and the procedure's hold in one commit; `closing`: the steps whose sessions end. `own`: the task's own session makes it. */
  function stepCommit(doc, args, at, { own, scope }) {
    // A scoped caller's missing/foreign task is refused before version, review or hook checks (no hint).
    if (scope !== undefined) taskInScope(doc, args.taskId, 'taskId', scope)
    const task = openTaskIn(doc, args.taskId, args.expectedVersion)
    // A task awaiting its final review has a complete procedure: the owner decides it first.
    if (reviewOf(task)) throw refusal(CODE.procedureComplete, 'taskId')
    const sessions = sessionsFor(doc)(task.id)
    // A step marked for the owner's review puts its report, or its name where its session left no words, on their card, once its session is verified idle.
    const stepReview = (step) => {
      const busy = workersRefusal(sessions.filter((session) => session.stepId === args.stepId))
      if (busy) throw busy
      const { max } = REVIEW.text
      return normalizeReview({ whatToReview: clip(reportBody(step.report?.text ?? '') || step.name, max), howToVerify: clip([step.instruction, task.criteria, step.name].find(nonblank), max) }, at, newId, REVIEW.kind.step)
    }
    // A step is blocked by the task's own rule for → blocked: its table, its session locks and its hooks.
    // A step whose session is observed waiting is judged as blocked (waiting_for_owner), the status the host
    // forces, even before the scheduler stores it (asynchronously, only when an evaluation runs): the re-block
    // is accepted and keeps waiting_for_owner, as over a stored one. Only the wait is applied here.
    const stepBlock = (unit) => {
      const ownSessions = unitSessions(task, unit, sessions)
      const forced = hostChange(unit, ownSessions)
      const waiting = forced?.status === STATUS.blocked ? forced : undefined
      const refused = transitionRefusal({ task: waiting ? { ...unit, ...waiting } : unit, to: STATUS.blocked, sessions: ownSessions })
      if (refused) throw transitionError(refused)
      // A task's own step wait follows its own block rules (C04): a card link to its own ask_user question, never a question projected by the board.
      if (own) checkOwnBlock(unit, args.block)
      const feedback = own ? linkedFeedback(openQuestionFor(task, cards)) : undefined
      return { status: STATUS.blocked, ...waiting, block: normalizeBlock(doc, task, args.block, at, newId, undefined, feedback) }
    }
    const { procedure, closing, step } = stepped(task.procedure, { ...args, review: stepReview, block: stepBlock }, { at })
    if (own) {
      // C04: a task cannot give up its own wait for the owner's decision; only the owner's admitted answer resolves it.
      checkNoOwnerQuestion(step)
      if (step.merge === true) throw refusal(CODE.stepByBoard, 'stepId', undefined, { hint: STEP_HINT.merge })
      const open = currentSteps(task.procedure)
      if (args.action === ACTION.redo && open.some((item) => pendingHook(item)?.kind === HOOK.feedback)) throw refusal(CODE.ownerQuestionPending, 'taskId')
      // The owner decides a review that is with them first. One they decided before is asked again once its step is done again.
      if (args.action === ACTION.redo && open.some((item) => item.status === STATUS.awaitingReview)) throw refusal(CODE.reviewOwnerOnly, 'stepId')
    }
    const next = settleProcedure(withStepLine(withChange(doc, task, { procedure }, at), task.id, args.action, step, at), task.id, at)
    return { doc: args.byBoard === true ? next : handled(next, task.id), closing }
  }

  /**
   * A step change whose ending sessions go through the close, which stops them and keeps them on the task. `signal`: the task's own turn's, which waits
   * for this call, while a close of the task waits for that turn (close.js closeOwn). `ready`, `line`: the board's own (step-driver.js).
   */
  async function stepRun(args, { own, signal, scope, ready, line = (doc) => doc } = {}) {
    let closing = []
    const done = await closes.closeApplying({
      taskId: args.taskId, reason: PROCEDURE.reason, endReason: END_REASON.closed, noticePrefix: SCHEDULE.notice.close, ready,
      source: CLOSE_SOURCE.procedure,
      ...(own ? { own: { signal } } : {}),
      // The check's apply picks what is stopped; the commit plans again on the same queue (another write: overtaken).
      apply: (doc, at) => {
        const committed = stepCommit(doc, args, at, { own, scope })
        closing = committed.closing
        return { ...committed, doc: line(committed.doc, at) }
      },
      select: (binding) => closing.includes(binding.stepId),
      notice: stepCloseNotice,
    })
    return { ok: true, revision: done.revision, task: taskOut(args.taskId), sessions: sessionsOut(done.results) }
  }

  /** A change of one task's steps that ends no session. */
  async function stepWrite({ taskId, expectedVersion }, scope, change) {
    const done = await board.write((doc, at) => {
      if (scope !== undefined) taskInScope(doc, taskId, 'taskId', scope)
      const task = openTaskIn(doc, taskId, expectedVersion)
      return { doc: handled(settleProcedure(change(doc, task, at), taskId, at), taskId) }
    })
    return { ok: true, revision: done.revision, task: taskOut(taskId), sessions: [] }
  }

  /** Where a task's steps run, as its session says it: on a connected DSH, with the arguments a start there takes. */
  function placeArgs(value) {
    checkFields(value, STEP_RUN.place, 'place')
    for (const [name, text] of Object.entries(value)) if (!nonblank(text)) invalid('place.' + name)
    if (!nonblank(value.folder)) invalid('place.folder')
    const known = targets()
    const found = known.filter(({ targetId, name }) => (value.target === undefined ? known.length === 1 : targetId === value.target || name === value.target))
    if (found.length !== 1) throw refusal(CODE.targetUnavailable, 'place.target', undefined, { targets: known.map(({ targetId, name }) => ({ targetId, name: name ?? null })) })
    const { target: _target, ...rest } = value
    return { targetId: found[0].targetId, ...rest }
  }
  const place = ({ stepId, ...args }) => {
    const where = placeArgs(args.place)
    return stepWrite(args, undefined, (doc, task, at) => {
      if (task.procedure === undefined) throw refusal(CODE.noProcedure, 'taskId')
      const step = stepId === undefined ? undefined : stepIn(task, stepId)
      if (step && isEnded(step)) throw refusal(CODE.stepNotOpen, 'stepId')
      const said = withChange(doc, task, step ? { procedure: withStep(task.procedure, stepId, (item) => ({ ...item, place: where })) } : { place: where }, at)
      // What waited for it goes on.
      const staffed = new Set(activeBindings(doc, task.id).map((binding) => binding.stepId))
      const next = runSteps(said.tasks.find(({ id }) => id === task.id)).filter((item) => !staffed.has(item.id) && (step === undefined || item.id === stepId))
        .reduce((result, item) => withRun(result, task.id, item.id, placed), said)
      const noted = withStepLine(next, task.id, ACTION.place, step, at)
      return openedByPlace(noted, noted.tasks.find(({ id }) => id === task.id), at)
    })
  }

  /** The step `stepId` of `task`, whatever it stands at. */
  function stepIn(task, stepId) {
    if (typeof stepId !== 'string') invalid('stepId')
    const step = task.procedure?.stages.flatMap(({ steps }) => steps).find(({ id }) => id === stepId)
    if (step === undefined) throw refusal(task.procedure === undefined ? CODE.noProcedure : CODE.stepNotFound, 'stepId')
    return step
  }
  /** The task session's word that a step is done: only where the board asked it to judge that, or only the first line was missing. */
  const pass = ({ stepId, ...args }) => stepWrite(args, undefined, (doc, task, at) => {
    if (stepIn(task, stepId).merge === true) throw refusal(CODE.stepByBoard, 'stepId', undefined, { hint: STEP_HINT.merge })
    const step = runStep(task, stepId)
    if (step === undefined) throw refusal(CODE.stepNotOpen, 'stepId')
    if (!isPassable(step)) throw refusal(CODE.stepByBoard, 'stepId', undefined, { hint: STEP_HINT.pass })
    return withStepLine(withRun(doc, task.id, stepId, (item) => passed(item, at)), task.id, ACTION.done, step, at)
  })

  /** A step somebody wants left out: the owner is asked on a card (panels.js). */
  const askSkip = ({ stepId, note, ...args }, { own, scope }) => stepWrite(args, scope, (doc, task, at) => {
    const step = stepIn(task, stepId)
    if (step.ask !== undefined) throw refusal(CODE.ownerQuestionPending, 'stepId', undefined, { hint: STEP_HINT.asked })
    if (own && step.wanted) throw refusal(CODE.reviewOwnerOnly, 'stepId', undefined, { hint: STEP_HINT.wanted })
    const ask = { id: newId(ID.ask), at, note: taskText(note, { min: 1, max: PROCEDURE.noteChars.max }, 'note'), ...(own ? { own } : {}) }
    return withActivity(withChange(doc, task, { procedure: askedSkip(task.procedure, stepId, ask) }, at), task.id, ACTIVITY.step, PROCEDURE.asks(step), at)
  })
  /** A manager's change of what has not begun yet: made when it only adds, else the owner is asked. */
  const revise = ({ stages, after, ...args }, scope) => stepWrite(args, scope, (doc, task, at) => {
    if (reviewOf(task)) throw refusal(CODE.procedureComplete, 'taskId')
    const procedure = revised(task.procedure, { stages, after }, { id: newId(ID.ask), at }, newId)
    return withActivity(withChange(doc, task, { procedure }, at), task.id, ACTIVITY.step, procedure.ask === undefined ? PROCEDURE.activity(ACTION.revise) : PROCEDURE.asksChange, at)
  })

  /** What the owner answered on card `id` about `taskId`'s steps, for the one who asked; with words of theirs it wakes them. */
  function withAnswer(doc, task, { id, own }, text, words) {
    if (own && words === undefined) return doc
    return withNotice(doc, { noticeId: SCHEDULE.notice.owner + id, taskIds: [task.id], text: PROCEDURE.answered(task, text, words), wake: words !== undefined, ...(own ? factAddress(task) : managerAddress(task)) })
  }
  /**
   * The owner's answer to a card of askSkip or of a change (`agrees`: the first of its two options; `words`: what they wrote beside it). A card that
   * is over, because its step is or the procedure went another way, changes nothing.
   */
  async function answerStep({ taskId, id, agrees, words }) {
    const findStep = (doc) => doc.tasks.find((task) => task.id === taskId && !isClosed(task))?.procedure?.stages.flatMap(({ steps }) => steps).find((step) => step.ask?.id === id)
    const answered = (doc, at) => {
      const task = doc.tasks.find((item) => item.id === taskId)
      const step = findStep(doc)
      const { ask } = step ?? task.procedure
      const text = step ? (agrees ? PROCEDURE.skippedText : PROCEDURE.wantedText)(step) : agrees ? PROCEDURE.changedText : PROCEDURE.keptText
      const procedure = step ? answeredSkip(task.procedure, step.id, { skips: agrees, words, at }) : answeredChange(task.procedure, agrees, newId)
      return withAnswer(settleProcedure(withActivity(withChange(doc, task, { procedure }, at), taskId, ACTIVITY.owner, text, at), taskId, at), task, ask, text, words)
    }
    if (findStep(board.read()) !== undefined && agrees) {
      await closes.closeApplying({
        taskId, reason: PROCEDURE.reason, endReason: END_REASON.closed, noticePrefix: SCHEDULE.notice.close, source: CLOSE_SOURCE.procedure,
        ready: () => findStep(board.read()) !== undefined, apply: (doc, at) => ({ doc: answered(doc, at) }),
        select: (binding) => binding.stepId === findStep(board.read())?.id, notice: stepCloseNotice,
      })
      return
    }
    await board.write((doc, at) => (findStep(doc) === undefined && doc.tasks.find((task) => task.id === taskId && !isClosed(task))?.procedure?.ask?.id !== id ? {} : { doc: answered(doc, at) }))
  }

  /** A manager's taskboard_step. */
  async function step(args, scope) {
    stepArgs(args)
    if (scope !== undefined) taskInScope(board.read(), args.taskId, 'taskId', scope)
    if (!MANAGER_STEP_ACTIONS.includes(args.action)) invalid('action')
    if (args.action === ACTION.skip) return askSkip(args, { scope })
    return args.action === ACTION.revise ? revise(args, scope) : stepRun(args, { scope })
  }

  /** A task's step that has to wait for a time or for something else: its manager is asked (DESIGN §46.4, acceptance.js requestPause). */
  async function askToWait({ taskId, stepId, block, expectedVersion }) {
    const done = await board.write((doc, at) => {
      const task = openTaskIn(doc, taskId, expectedVersion)
      if (reviewOf(task)) throw refusal(CODE.procedureComplete, 'taskId')
      // Only for its refusals: the step has to be one that may be blocked now.
      stepped(task.procedure, { action: ACTION.block, stepId, block: () => ({}) }, { at })
      const { doc: next, exchange } = requestPause(doc, task, { block, stepId }, sessionsFor(doc)(taskId), at, newId)
      return { doc: next, requestId: exchange.id }
    })
    return { ok: true, revision: done.revision, task: taskOut(taskId), sessions: [], requestId: done.requestId }
  }

  /** A task session's taskboard_step: its own card only (task-entries.js guard). */
  async function stepOwn(args, signal) {
    stepArgs(args)
    if (!OWN_STEP_ACTIONS.includes(args.action)) invalid('action')
    switch (args.action) {
      case ACTION.place: return place(args)
      case ACTION.done: return pass(args)
      case ACTION.skip: return askSkip(args, { own: true })
      case ACTION.block: if (!isOwnerWait(args.block)) return askToWait(args)
      // falls through
      default: return stepRun(args, { own: true, signal })
    }
  }

  const libraryWrite = (change) => board.writeEntry(change, (doc, id) => ({
    procedure: libraryEntry(doc, projection(doc), doc.procedures.find((item) => item.id === id)),
  }))

  /**
   * The procedure library. Unscoped (owner routes/internal) keeps every action. A scoped caller (`{role, projectId}`
   * from a role setup: a Project session or main's Default-pinned own surface) lists only procedures available to
   * its own Project (own, ancestors', global) and may create/update/delete only procedures owned by its own Project.
   */
  function procedure(args, scope) {
    procedureArgs(args)
    switch (args.action) {
      case PROCEDURE.action.list: {
        const doc = board.read()
        const projects = projection(doc)
        if (scope === undefined) {
          const items = args.project === undefined ? doc.procedures : availableTo(doc, resolveProject(doc, args.project, 'project', projects).id)
          return { ok: true, revision: doc.revision, procedures: items.map((item) => libraryEntry(doc, projects, item)) }
        }
        projectForScope(doc, args.project, 'project', projects, scope)
        const items = availableTo(doc, scope.projectId)
        return { ok: true, revision: doc.revision, procedures: items.map((item) => libraryEntry(doc, projects, item)) }
      }
      case PROCEDURE.action.create: return libraryWrite((doc, at) => {
        if (scope === undefined) return createProcedure(doc, args, at, newId)
        projectInScope(doc, scope.projectId, 'project_id', scope)
        if (args.project_id === null) throw refusal(CODE.projectNotOwned, 'project_id')
        if (args.project_id !== undefined) {
          if (typeof args.project_id !== 'string') invalid('project_id')
          if (args.project_id !== scope.projectId) throw refusal(CODE.projectNotOwned, 'project_id')
        }
        // A scoped create is always its own Project's procedure; global/ancestor procedures stay owner-managed.
        return createProcedure(doc, { ...args, project_id: scope.projectId }, at, newId)
      })
      case PROCEDURE.action.update: return libraryWrite((doc, at) => {
        if (scope === undefined) return updateProcedure(doc, args, at)
        projectInScope(doc, scope.projectId, 'id', scope)
        if (typeof args.id === 'string') {
          // Missing and foreign/global/ancestor ids are one refusal for a scoped caller: no existence oracle.
          const found = doc.procedures.find((item) => item.id === args.id)
          if (found === undefined || found.project_id !== scope.projectId) throw refusal(CODE.projectNotOwned, 'id')
        }
        return updateProcedure(doc, args, at)
      })
      default: return board.write((doc) => {
        if (scope === undefined) return deleteProcedure(doc, args)
        projectInScope(doc, scope.projectId, 'id', scope)
        if (typeof args.id === 'string') {
          const found = doc.procedures.find((item) => item.id === args.id)
          if (found === undefined || found.project_id !== scope.projectId) throw refusal(CODE.projectNotOwned, 'id')
        }
        return deleteProcedure(doc, args)
      })
    }
  }

  return Object.freeze({
    step, stepOwn, procedure, answerStep,
    /** The board's own change of a step it runs (step-driver.js): `done` once it was handed in, or the `redo` of a judgement (`judged`). */
    runStep: (args, options) => stepRun({ ...args, byBoard: true }, options),
    ownerProcedure: (body) => (isRecord(body) && body.action === PROCEDURE.action.list ? invalid('action') : procedure(body)),
  })
}
