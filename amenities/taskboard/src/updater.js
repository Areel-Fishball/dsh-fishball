/**
 * Returns of attached sessions (contract §5; fishball-core's DESIGN §53): an attached session's turn-finished is the board's first. Its report becomes
 * the binding's `lastReport`.
 * - Of a session on a step that the board runs, it is the board's alone: what the step is handed in with stands on the step in the same commit
 *   (steps.js returned). Done, step-driver.js goes on by it; else the board wakes the task's Session, which judges the reason (DESIGN §53.6).
 * - W03 (DESIGN §41.1, the owner 2026-12-18): of any other, when every task it is attached to has its own task Session, the event is released to
 *   Fishball, whose core routes it, payload intact, to that task's Session only; main gets no report notice. Otherwise (a task without its own
 *   Session, or a release that is refused) the report is one held notice (never a wake) for the task's owning Project manager (PS1-WORKER; main for Default).
 */
import { createHash } from 'node:crypto'
import { ACCEPTANCE } from './constants/acceptance.js'
import { HOST, NAMESPACE } from './constants/host.js'
import { LIMITS } from './constants/persistence.js'
import { ACTIVITY, TEXT as BOARD_TEXT } from './constants/presentation.js'
import { SCHEDULE } from './constants/scheduling.js'
import { clip, codePoints } from './input.js'
import { afterStop, returned, runStep } from './steps.js'
import { activeBindings, hasTaskSession, managerAddress, runsProcedure, stopsOf, withActivity, withNotice, withoutStops, withStop } from './tasks.js'

const KEY = Object.freeze({ algorithm: 'sha256', encoding: 'hex' })
const receiptOf = (event) => createHash(KEY.algorithm).update(JSON.stringify([event.source?.targetId, event.source?.endpointEpoch, event.eventId])).digest(KEY.encoding)
/** Ends the receipt of a return that went to its task's own Session, or that the board keeps for itself; without one it is its manager's notice. */
const ROUTE = Object.freeze({ task: ':task', board: ':board' })
const TEXT = Object.freeze({
  /** A turn its DSH cut by stopping or restarting. */
  cutByHost: Object.freeze({ before: 'the turn was cancelled (disposed)', text: 'the turn was interrupted: its DSH stopped or restarted, and it did not finish; any request it was waiting on is closed' }),
  report: (sessionId, taskIds, outcome, text) => `Task board: session ${sessionId} (attached to ${taskIds.join(BOARD_TEXT.listSeparator)}) returned (${outcome}). Its report, quoted data: ${JSON.stringify(text)}`,
})

const taskIdsOf = (bindings) => [...new Set(bindings.map((binding) => binding.taskId))]
const boundAt = (doc, event) => activeBindings(doc).filter((binding) => binding.targetId === event.source?.targetId &&
  binding.endpointEpoch === event.source?.endpointEpoch && binding.sessionId === event.payload?.sessionId)

/**
 * W03: whether core delivers this return to its task (released) instead of a main notice: every task `bindings` names
 * has its own task Session. Core applies the same rule when it routes the released event (recipients.js
 * `ownerOfWork`). A bound pair never changes (service.js bindTaskSession), so a re-offered return after a restart
 * decides as its first offer did, unless its task gained a Session in between (then both a main notice and a task
 * delivery are possible; tasks get their Session at creation, before any worker, so this is not expected).
 */
const toOwnSessions = (doc, bindings) => bindings.every((binding) => hasTaskSession(doc.tasks.find((task) => task.id === binding.taskId)))

/**
 * PS1-WORKER (the owner, 2026-12-20): the held report notice goes to the owning Project manager of the returning worker's
 * task (`managerAddress`, stamped with that task; p_default's manager is main), never to main for another Project, as
 * core routes that task's other worker events. A worker key has at most one live binding (tasks.js attach), so the first
 * binding names its one task; with no card left to name, the notice keeps main's legacy address.
 */
function reportAddress(doc, bindings) {
  const task = doc.tasks.find((item) => item.id === bindings[0]?.taskId)
  return task === undefined ? {} : { taskIds: [task.id], ...managerAddress(task) }
}

/** How a turn ended that did not finish (`lastReport.ended`), as the wake entries say it. The manager's own stop is no report at all. */
const ENDED = Object.freeze({ failed: 'failed', stopped: 'stopped in its DSH', cut: 'cut by a restart of its DSH' })
function reportOf(event) {
  const payload = event.payload ?? {}
  // A connector from before this wording names only DSH's cancel cause.
  const stop = payload.stop?.message === TEXT.cutByHost.before ? TEXT.cutByHost.text : payload.stop?.message
  const text = typeof payload.finalMessage?.text === 'string' ? payload.finalMessage.text : typeof stop === 'string' ? stop : ''
  const ended = payload.outcome === HOST.outcomeCompleted ? undefined : text === TEXT.cutByHost.text || payload.stop?.kind === HOST.interrupted ? ENDED.cut
    : payload.stop?.kind === HOST.aborted ? ENDED.stopped : ENDED.failed
  return { outcome: payload.outcome, text, truncated: payload.finalMessage?.truncated === true, ...(ended === undefined ? {} : { ended }) }
}
/**
 * What a step's session stopped with: this turn's own last message (`turnFinal`; `finalMessage` may be an older turn's, and is read only from a
 * connector that does not tell them apart), or why it was cut. `byOwner`: they stopped it in its DSH.
 */
function stepReportOf(event) {
  const { outcome, turnFinal } = event.payload ?? {}
  const report = reportOf(event)
  if (outcome !== HOST.outcomeCompleted) return { outcome, text: report.text, byOwner: report.ended === ENDED.stopped }
  return { outcome, text: turnFinal === undefined ? report.text : turnFinal.message?.text ?? '' }
}
/** `doc` with how often in a row the work of `taskId` itself failed or was cut (DESIGN §53.6). A turn that finished is ordinary work there; the owner's stop says nothing of it. */
function stoppedTask(doc, taskId, { ended }) {
  const task = doc.tasks.find((item) => item.id === taskId)
  if (ended === ENDED.stopped || task === undefined || runsProcedure(task)) return doc
  return ended === undefined ? withoutStops(doc, taskId) : withStop(doc, taskId)
}
/** The step that `binding` works on and the board runs, or undefined. */
const stepFor = (doc, { taskId, stepId }) => (stepId === undefined || stepId === null ? undefined : runStep(doc.tasks.find((task) => task.id === taskId), stepId))

/**
 * The returns' interception registration: a bound session's turn-finished. It reads only the board
 * store, so the row can register it before its queue import and the returns themselves exist
 * (index.js: core's connector recovery re-offers a persisted return only to a registered plugin).
 */
export function returnRegistration(store) {
  const filter = (event) => event?.type === HOST.turnFinished && boundAt(store.read(), event).length > 0
  return Object.freeze({ pluginId: NAMESPACE, types: Object.freeze([HOST.turnFinished]), filter })
}

export function createReturns({ store, sessions, scheduler, now }) {
  /**
   * Record the return, and what follows for its step or its held report notice, unless it goes to its tasks' own Sessions (`toOwnSessions`),
   * in the receipt's commit, so a re-offered event records nothing again. Resolves to `{route, notice}` (the
   * notice main gets when a release falls back), or undefined when the session is no longer attached.
   */
  async function record(event) {
    const receipt = receiptOf(event)
    const report = reportOf(event)
    let outcome
    await store.change((doc) => {
      const bindings = boundAt(doc, event)
      if (bindings.length === 0) return {}
      const text = clip(report.text, LIMITS.reportChars)
      const taskIds = taskIdsOf(bindings)
      const notice = { noticeId: SCHEDULE.notice.report + receipt, taskIds: [], text: TEXT.report(event.payload.sessionId, taskIds, report.outcome, text), wake: false, ...reportAddress(doc, bindings) }
      // A re-offered event (a restart before core's own record closed) keeps the route its first commit chose: the task may
      // have gained its Session since, and the same return must not reach its manager and then the task too.
      const settled = ['', ROUTE.task, ROUTE.board].find((route) => doc.receipts.includes(receipt + route))
      const working = bindings.filter((binding) => stepFor(doc, binding) !== undefined)
      const at = now()
      const counted = working.length > 0 ? doc : bindings.reduce((next, { taskId }) => stoppedTask(next, taskId, report), doc)
      const own = toOwnSessions(doc, bindings)
      // What stopped so often in a row is no longer its task Session's to judge alone (acceptance.js askForStops).
      const isOften = own && bindings.some(({ taskId }) => stopsOf(counted, taskId) > ACCEPTANCE.stops.own)
      outcome = { route: settled ?? (working.length > 0 || isOften ? ROUTE.board : own ? ROUTE.task : ''), notice }
      if (settled !== undefined) return {}
      const lastReport = { at, outcome: report.outcome, ...(report.ended === undefined ? {} : { ended: report.ended }), text, truncated: report.truncated || codePoints(report.text) > LIMITS.reportChars }
      const ids = new Set(bindings.map((binding) => binding.bindingId))
      const next = {
        ...counted, receipts: [...doc.receipts, receipt + outcome.route].slice(-LIMITS.receipts),
        bindings: doc.bindings.map((binding) => ids.has(binding.bindingId) ? { ...binding, lastReport } : binding),
      }
      const logged = taskIds.reduce((result, taskId) => withActivity(result, taskId, ACTIVITY.return, lastReport.text, at), next)
      if (outcome.route === '') return { doc: withNotice(logged, notice) }
      return { doc: working.reduce((result, binding) => afterStop(result, binding, (step) => returned(step, stepReportOf(event), at)), logged) }
    })
    return outcome
  }

  return Object.freeze({
    registration: returnRegistration(store),
    async intercept(event, ctl) {
      if (!await ctl.accept()) return
      const outcome = await record(event)
      // W03: released at once, before anything else here can change the board, because core reads the worker's binding
      // again to route it: the release moves the event to core once (its acceptance ledger fences a second move). A
      // refused release (the handler no longer holds it) falls back to the manager's notice, the owner's rule, so the report
      // is not lost.
      try {
        if (outcome?.route === ROUTE.task && !await ctl.release(event, { toFishball: true })) {
          // The receipt follows the fallback, so a later re-offer does not give the task the report its manager now has.
          const receipt = receiptOf(event)
          await store.change((doc) => ({
            doc: withNotice({ ...doc, receipts: doc.receipts.map((entry) => (entry === receipt + ROUTE.task ? receipt : entry)) }, outcome.notice),
          }))
        }
      } finally {
        sessions.stopped(event.source.targetId, event.source.endpointEpoch, event.payload.sessionId)
        void scheduler.evaluate()
      }
    },
  })
}
