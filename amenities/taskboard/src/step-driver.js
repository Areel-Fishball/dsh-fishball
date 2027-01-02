/**
 * The board's run of its tasks' procedures (fishball-core's DESIGN §53): what steps.js finds due for a step is done here. It opens the step's work
 * session or gives it back to the one that did it, has judged what was handed in, and ends it, so that the next stage opens. It
 * calls the step's DSH as a task session does, so a start gets the task's worktree and presets and is attached (fishball-core's bridge, startTask).
 *
 * Everything is read from the board as it is, and each call stands on the step before it is made, so a restart goes on where it was: a start whose
 * answer never came is looked for by its title before another one is made, and a message whose answer never came is sent again only to a session
 * that stands still.
 */
import { HOST, NAMESPACE } from './constants/host.js'
import { ACTIVITY } from './constants/presentation.js'
import { PROCEDURE } from './constants/procedures.js'
import { isClosed, SESSION_STATE, STATUS } from './constants/statuses.js'
import { HAND_IN, HANDED, STEP_RUN, TODO } from './constants/steps.js'
import { CODE } from './constants/transitions.js'
import { JUDGE } from './updater-constants.js'
import { currentSteps } from './procedures.js'
import { gaveUp } from './failures.js'
import { claimOf } from './projects.js'
import { isAtRest } from './project-suspend.js'
import { afterStop, driveOf, handedOver, messageFor, placeOf, runStep, runSteps, sentTo, titleFor, todoOf, triedAgain, withRun } from './steps.js'
import { activeBindings, sessionKey, withActivity } from './tasks.js'

const taskIn = (doc, id) => doc.tasks.find((task) => task.id === id)
/** Whether the owner has a step of `task`'s current stage before them. */
const isWithOwner = (task) => currentSteps(task.procedure).some((step) => step.status === STATUS.awaitingReview)
/** What the board calls a DSH with. */
const CALL = Object.freeze({ start: 'session_start', message: 'session_message' })
const CALLS = Object.freeze(Object.values(CALL))

/**
 * @param deps.sessions - the observed sessions (sessions.js)
 * @param deps.judge - step-judge.js
 * @param deps.runStep - procedure-service.js runStep
 * @param deps.adopt - `({targetId, endpointEpoch}, {taskId, stepId, sessionId}) => Promise`: the attach of a start that was found again
 * @param deps.moving - `(taskId) => boolean`: whether the task's own Session is in a turn or about to have one
 * @param deps.isClosing - `(task) => boolean`: whether a close of the whole task is under way
 * @param deps.isOwned - `(binding) => boolean`: whether a close still stops that session (close.js owns)
 * @returns `{settle(), isOpening(taskId, stepId), dispose()}`: `settle` does what is due now. Called whenever the board, its sessions or its targets changed; it never rejects.
 */
export function createStepDriver({ board, store, sessions, instance, judge, runStep: changeStep, adopt, moving, isClosing, isOwned, language, now }) {
  /** The steps something is done for now. */
  const acting = new Set()
  /** Those of them that a session is being started on or given to: what core's port asks (service.js). */
  const opening = new Set()
  /** By binding: since when its session stands still without a word. */
  const quiet = new Map()
  /** By step: until when it is left alone after something that changed nothing. */
  const pauses = new Map()
  let retry
  let retryAt = Number.POSITIVE_INFINITY

  function later(ms) {
    // Null once the board is unloaded.
    if (retry === null || now() + ms >= retryAt) return
    clearTimeout(retry)
    retryAt = now() + ms
    retry = setTimeout(() => { retryAt = Number.POSITIVE_INFINITY; settle() }, ms)
    retry.unref?.()
  }

  const stateOf = (binding) => sessions.stateOf(binding.targetId, binding.endpointEpoch, binding.sessionId)
  const connected = (targetId) => sessions.targets().find((target) => target.targetId === targetId && target.state === HOST.targetConnected)
  const ownOf = (doc, task, step) => activeBindings(doc, task.id).filter((binding) => binding.stepId === step.id)
  const change = (taskId, stepId, fn, line) => board.write((doc, at) => {
    if (runStep(taskIn(doc, taskId), stepId) === undefined) return {}
    const next = withRun(doc, taskId, stepId, (step) => fn(step, at))
    return { doc: line === undefined ? next : withActivity(next, taskId, ACTIVITY.step, line, at) }
  })
  /** A hand-over is told by the evaluation that follows its write (board-context.js derive). */
  const handOver = (task, step, why, more) => change(task.id, step.id, (item, at) => handedOver(item, why, at, more), STEP_RUN.handed(step, why))

  /**
   * What is due for `step`: `{kind, binding?}`, or undefined while it waits: for its session, its DSH, a pause, the time of its next try. `binding`:
   * the session it is about, the one on the step or the one that did it before.
   */
  function dueOf(doc, task, step) {
    const own = ownOf(doc, task, step)
    const [binding] = own
    const todo = todoOf(task, step, own)
    // Its start came through, though nothing was noted of it any more.
    if (binding !== undefined && todo?.sent !== undefined) return { ...todo, isStarted: true, binding }
    if (binding !== undefined && stateOf(binding) !== SESSION_STATE.idle) { quiet.delete(binding.bindingId); return undefined }
    if (todo === undefined) return binding === undefined || driveOf(step).handed !== undefined || step.status !== STATUS.inProgress ? undefined : silentOf(task, binding)
    const wait = Math.max(todo.until ?? 0, pauses.get(step.id) ?? 0) - now()
    if (wait > 0) { later(wait); return undefined }
    if (todo.kind === TODO.finish) return { ...todo, binding }
    // An open card of the owner's about another step of the stage is answered first: the verdict may send all of them back.
    if (todo.kind === TODO.judge) return isWithOwner(task) ? undefined : { ...todo, binding }
    const { session, targetId } = sentTo(doc, task, step, todo, binding)
    // The close that ended its last run still stops it; the end of that calls `settle`.
    if (session !== undefined && isOwned(session)) return undefined
    // A DSH that is away is waited for, and so is a session it does not show as standing still.
    return targetId === undefined || connected(targetId) === undefined || (session !== undefined && stateOf(session) !== SESSION_STATE.idle) ? undefined : { ...todo, binding: session }
  }
  /** A session that stands still and never said how it stopped: that is a stop like any. Its task session may be about to send it on. */
  function silentOf(task, binding) {
    if (moving(task.id)) { quiet.delete(binding.bindingId); later(STEP_RUN.retryMs); return undefined }
    if (!quiet.has(binding.bindingId)) quiet.set(binding.bindingId, now())
    const wait = quiet.get(binding.bindingId) + STEP_RUN.quietMs - now()
    if (wait > 0) { later(wait); return undefined }
    return { isSilent: true, binding }
  }
  function due(doc) {
    if (doc.paused) return []
    return doc.tasks.filter((task) => !isClosed(task) && runSteps(task).length > 0 && !isAtRest(doc, task.id) && !gaveUp(doc, task.id) && claimOf(doc)?.tasks.has(task.id) !== true && !isClosing(task))
      .flatMap((task) => runSteps(task).filter((step) => !acting.has(step.id)).map((step) => ({ task, step, todo: dueOf(doc, task, step) })))
      .filter(({ todo }) => todo !== undefined)
  }

  /** The DSH's answer to one call. */
  async function call(name, binding, args) {
    const { targetId, endpointEpoch } = binding
    try {
      return await instance().bridge(NAMESPACE, CALLS, { targetId, endpointEpoch }).call(name, args)
    } catch (error) { return { ok: false, message: error?.message } }
  }
  /** Something could not be sent: later again, which does not count while the DSH is away. */
  async function failed(task, step, todo, targetId, answer) {
    if (connected(targetId) === undefined) return
    // Sent back or changed meanwhile: what stands on it now is another thing to do.
    await change(task.id, step.id, (item, at) => (driveOf(item).todo?.kind === todo.kind ? triedAgain(item, todo.kind, at, { text: answer.message ?? answer.code, until: at + STEP_RUN.retryMs }) : item))
  }
  /** `todo` was sent: the session has the word now, unless it came back with something already. */
  const isSent = (task, step, todo) => change(task.id, step.id, (item) => {
    const { drive, ...rest } = item
    return drive?.todo?.kind === todo.kind ? rest : item
  })

  /** A session started for `step` whose answer never came, found by its title; it is attached as that start would have been. */
  async function foundAgain(task, step, title, { targetId, endpointEpoch }) {
    await sessions.refresh(targetId, endpointEpoch)
    const held = new Set(activeBindings(store.read()).map(sessionKey))
    const found = sessions.listed().filter((item) => item.targetId === targetId && item.endpointEpoch === endpointEpoch && item.title === title && !held.has(sessionKey(item)))
    if (found.length !== 1) return false
    await adopt({ targetId, endpointEpoch }, { taskId: task.id, stepId: step.id, sessionId: found[0].sessionId })
    return true
  }
  async function open(task, step, todo) {
    const { targetId, ...where } = placeOf(task, step)
    const target = connected(targetId)
    let title = todo.sent
    if (title !== undefined && await foundAgain(task, step, title, target)) { await isSent(task, step, todo); return }
    const message = messageFor(task, step, todo, { isNew: true, words: HAND_IN[language.read()] })
    if (title === undefined) {
      await board.write((doc) => {
        const current = taskIn(doc, task.id)
        if (runStep(current, step.id) === undefined) return {}
        title = titleFor(current, step)
        return { doc: withRun(doc, task.id, step.id, (item) => ({ ...item, starts: (item.starts ?? 0) + 1, drive: { ...driveOf(item), todo: { ...driveOf(item).todo, kind: todo.kind, sent: title } } })) }
      })
      if (title === undefined) return
    }
    const answer = await call(CALL.start, target, { taskId: task.id, stepId: step.id, title, message, attachments: [], ...where })
    // A start that attached nothing came to nothing.
    if (answer.ok !== true || ownOf(store.read(), task, step).length === 0) { await failed(task, step, todo, targetId, answer); return }
    await isSent(task, step, todo)
    await sessions.refresh(targetId, target.endpointEpoch)
  }
  async function tell(task, step, todo) {
    const { binding } = todo
    const message = messageFor(task, step, todo, { isNew: false, words: HAND_IN[language.read()] })
    const answer = await call(CALL.message, binding, { taskId: task.id, stepId: step.id, sessionId: binding.sessionId, message, attachments: [] })
    if (answer.ok !== true) { await failed(task, step, todo, binding.targetId, answer); return }
    await isSent(task, step, todo)
    await sessions.refresh(binding.targetId, binding.endpointEpoch)
  }
  /** It stood still without a word, unless a new look shows that it is at work after all. */
  async function silent(task, step, { binding }) {
    quiet.delete(binding.bindingId)
    await sessions.refresh(binding.targetId, binding.endpointEpoch)
    if (stateOf(binding) !== SESSION_STATE.idle) return
    await board.write((doc, at) => {
      const { todo, handed } = driveOf(runStep(taskIn(doc, task.id), step.id) ?? { drive: { todo: {} } })
      return todo === undefined && handed === undefined ? { doc: afterStop(doc, { taskId: task.id, stepId: step.id }, (item) => handedOver(item, HANDED.line, at)) } : {}
    })
  }

  /** Whether `step` still stands as it did when what is done for it began. */
  const isSame = (task, step) => {
    const current = runStep(taskIn(store.read(), task.id), step.id)
    return current?.status === STATUS.inProgress && current.report?.at === step.report?.at && driveOf(current).todo?.kind === driveOf(step).todo?.kind
  }
  const finish = (task, step) => changeStep({ taskId: task.id, stepId: step.id, action: PROCEDURE.stepAction.done }, { ready: () => isSame(task, step) })
  async function judged(task, step) {
    const answer = await judge(task, step)
    if (!isSame(task, step)) return
    if (answer === undefined) { await handOver(task, step, HANDED.judge); return }
    const { verdict, note, stepId } = answer
    // The owner has another step of the stage before them since: they answer first, as in `dueOf`.
    if (verdict === JUDGE.verdict.redo && isWithOwner(taskIn(store.read(), task.id))) return
    const line = JUDGE.activity(verdict, step.id, note)
    if (verdict === JUDGE.verdict.done) { await change(task.id, step.id, (item) => ({ ...item, drive: { todo: { kind: TODO.finish } } }), line); return }
    const target = taskIn(store.read(), task.id).procedure.stages.flatMap(({ steps }) => steps).find(({ id }) => id === stepId)
    // The same step was sent back often enough: its task session looks at it.
    if ((target.backs ?? 0) >= STEP_RUN.backs) { await change(task.id, step.id, (item, at) => handedOver(item, HANDED.backs, at, { text: note, stepId }), line); return }
    await changeStep({ taskId: task.id, stepId, action: PROCEDURE.stepAction.redo, note, judged: true }, { ready: () => isSame(task, step), line: (doc, at) => withActivity(doc, task.id, ACTIVITY.update, line, at) })
  }

  function act(task, step, todo) {
    if (todo.isSilent) return silent(task, step, todo)
    if (todo.isStarted) return isSent(task, step, todo)
    if (todo.kind === TODO.finish) return finish(task, step)
    if (todo.kind === TODO.judge) return judged(task, step)
    return todo.binding === undefined ? open(task, step, todo) : tell(task, step, todo)
  }
  async function run({ task, step, todo }) {
    acting.add(step.id)
    opening.add(step.id)
    const before = runStep(taskIn(store.read(), task.id), step.id)
    try { await act(task, step, todo) } catch (error) {
      // Another write came first: what is due is read anew.
      if (error?.code !== CODE.stale) pauses.set(step.id, now() + STEP_RUN.retryMs)
    }
    acting.delete(step.id)
    opening.delete(step.id)
    // The board was unloaded meanwhile: the next one goes on from what stands on the step.
    if (retry === null) return
    const after = runStep(taskIn(store.read(), task.id), step.id)
    // Nothing came of it, so nothing is due any sooner.
    if (after !== undefined && after === before) pauses.set(step.id, now() + STEP_RUN.retryMs)
    else if (!(pauses.get(step.id) > now())) pauses.delete(step.id)
    settle()
  }
  function settle() {
    if (retry === null || !board.canWrite()) return
    for (const item of due(store.read())) void run(item)
  }

  return Object.freeze({
    settle,
    /** Whether the board itself starts or sends the session that asks for step `stepId` now. */
    isOpening: (stepId) => opening.has(stepId),
    dispose() { clearTimeout(retry); retry = null },
  })
}
