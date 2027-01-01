/**
 * The steps a procedure has after the task's final review is accepted (fishball-core's DESIGN §48; the owner, 2027-01-01). The
 * acceptance then ends nothing: the task goes on with those steps, and is done, archived and no longer waited for once the last one is.
 * The task's own Session leads them like any step. Two things the board does by itself here: the ready-made merge step, and the end.
 * Both are read from the board as it is, so a restart goes on where it was.
 */
import { CLOSE, CLOSE_SOURCE, END_REASON } from './constants/closes.js'
import { TOOL } from './constants/host.js'
import { ACTIVITY, WORKTREE } from './constants/presentation.js'
import { PROCEDURE } from './constants/procedures.js'
import { SCHEDULE } from './constants/scheduling.js'
import { isClosed, SESSION_STATE, STATUS } from './constants/statuses.js'
import { CODE } from './constants/transitions.js'
import { newId } from './board-context.js'
import { BLOCK } from './blocks.js'
import { closeNotice } from './close.js'
import { refusal } from './input.js'
import { acceptedProcedure, changedStep, isThrough, mergeStep, stepped, withStep } from './procedures.js'
import { isAtRest } from './project-suspend.js'
import { roundOver, textsOf } from './reviews.js'
import { activeBindings, anyIn, managerAddress, settleProcedure, sessionsOf, withActivity, withChange, withNotice } from './tasks.js'
import { completionFact } from './wake.js'
import { finishIntent, finishedDoc } from './whole-close.js'
import { serialQueue } from './store.js'

const TEXT = Object.freeze({
  accepted: 'accepted; its procedure goes on',
  failed: (task, stepId, text) => `Task board: the merge of task ${task.id} ${JSON.stringify(task.title)} did not go through, and its later steps wait for it. ${text.replace(/\.$/, '')}. For a conflict, create a task that merges the branch into its own and resolves it, and have that one accepted and merged first; changes of the owner's in the way are theirs to commit or put away. Then try again: ${TOOL.step} {action: "redo", taskId: "${task.id}", stepId: "${stepId}"}. Only when the owner wants to go on without the merge: {action: "skip"}.`,
})
/** How long until a merge or an end is looked at again that a session at work, or a refusal, held up. */
const RETRY_MS = 5_000
const taskIn = (doc, id) => doc.tasks.find((task) => task.id === id)

/** `doc` once `task`'s final review is accepted while its procedure has steps for after that. */
export function acceptedDoc(doc, task, at) {
  const next = withChange(doc, task, { status: STATUS.inProgress, approvedReview: textsOf(task.review), ...roundOver(task), procedure: acceptedProcedure(task.procedure) }, at)
  return settleProcedure(withActivity(next, task.id, ACTIVITY.review, TEXT.accepted, at), task.id, at)
}
/** The sessions the acceptance stops: whatever works on no step, since from here on each does. */
export const stepless = (binding) => (binding.stepId ?? null) === null

/**
 * @param deps.moving - `(taskId) => boolean`: whether the task's own Session is in a turn or about to have one
 * @returns `{settle(), dispose()}`: `settle` does what is due now. Called whenever the board or its targets changed; it never rejects.
 */
export function createAfterAcceptance({ board, store, closes, worktrees, stateOf, moving, now }) {
  const enqueue = serialQueue()
  /** By merge step: how often its target gave no answer, and when it is asked again. */
  const silences = new Map()
  let waiting = false
  let retry

  const WORKING = [SESSION_STATE.running, SESSION_STATE.waiting, SESSION_STATE.unknown]
  const atWork = (doc, task) => WORKING.some((state) => anyIn(sessionsOf(doc, task.id, stateOf), state))
  /** As its DSH says, a session that finished its step included: none may write while the worktree is merged. */
  const inWorktree = (doc, task) => activeBindings(doc, task.id).some((binding) => WORKING.includes(stateOf(binding)))
  /** The merge step to run now, or undefined. */
  function merging(doc, task) {
    const step = mergeStep(task)
    return step !== undefined && !doc.paused && !isAtRest(doc, task.id) && !(silences.get(step.id)?.until > now()) ? step : undefined
  }
  const finishes = (doc, task) => !isClosed(task) && isThrough(task.procedure)
  const due = (doc) => doc.tasks.filter((task) => task.procedure?.accepted === true && (finishes(doc, task) || merging(doc, task) !== undefined))

  function later(ms) {
    // Null once the board is unloaded.
    if (retry === null) return
    clearTimeout(retry)
    retry = setTimeout(settle, ms)
    retry.unref?.()
  }

  /** The merge step ends with the merge, or is blocked with the reason and its manager woken. */
  function merged(doc, taskId, stepId, results, at) {
    const task = taskIn(doc, taskId)
    // Redone, skipped or closed meanwhile.
    if (task === undefined || isClosed(task) || mergeStep(task)?.id !== stepId) return {}
    const failed = results.filter((result) => !result.merged)
    if (failed.length === 0) {
      const { procedure, step } = stepped(task.procedure, { action: PROCEDURE.stepAction.done, stepId, host: true }, { at, newId })
      return { doc: settleProcedure(withActivity(withChange(doc, task, { procedure }, at), taskId, ACTIVITY.step, PROCEDURE.activity(PROCEDURE.stepAction.done, step), at), taskId, at) }
    }
    const text = failed.map((result) => result.text).join(' ')
    const reason = [...text].slice(0, BLOCK.reasonChars.max).join('')
    const procedure = withStep(task.procedure, stepId, (step) => changedStep(step, { status: STATUS.blocked, block: { id: newId(BLOCK.idPrefix), reason } }))
    const blocked = settleProcedure(withChange(doc, task, { procedure }, at), taskId, at)
    return { doc: withNotice(blocked, { noticeId: newId(SCHEDULE.notice.close), taskIds: [], wake: true, text: TEXT.failed(task, stepId, text), ...managerAddress(task) }) }
  }
  async function merge(taskId) {
    const before = store.read()
    const { id: stepId } = mergeStep(taskIn(before, taskId))
    if (inWorktree(before, taskIn(before, taskId))) { later(RETRY_MS); return }
    const results = await worktrees.mergeStep(taskId)
    // A DSH that is away is waited for; one that does not answer is asked a few times.
    if (results.some(({ state }) => state === WORKTREE.away)) return
    if (results.some(({ state }) => state === WORKTREE.unanswered)) {
      const count = (silences.get(stepId)?.count ?? 0) + 1
      silences.set(stepId, { count, until: now() + WORKTREE.retryMs })
      if (count < WORKTREE.attempts) { later(WORKTREE.retryMs); return }
    }
    silences.delete(stepId)
    await board.change((doc) => merged(doc, taskId, stepId, results, now()))
  }

  /** Every step is done: the task is, as a manager's `done` ends it, and its manager hears it. */
  async function finish(taskId) {
    // Its Session made the last step done in the turn that runs now: that turn ends first.
    if (moving(taskId) || atWork(store.read(), taskIn(store.read(), taskId))) { later(RETRY_MS); return }
    await closes.closeApplying({
      taskId, reason: CLOSE.reason.fishball, endReason: END_REASON.closed, noticePrefix: SCHEDULE.notice.close, source: CLOSE_SOURCE.toolDone,
      intent: finishIntent(taskId), notice: closeNotice,
      apply: (doc, at) => {
        const done = finishedDoc(doc, taskId, at)
        if (done === undefined) throw refusal(CODE.stale)
        return { doc: done }
      },
    })
  }

  function settle() {
    if (waiting || !board.canWrite() || due(store.read()).length === 0) return
    waiting = true
    void enqueue(async () => {
      waiting = false
      for (const { id } of due(store.read())) {
        const doc = store.read()
        const task = taskIn(doc, id)
        // One that fails is looked at again with the next change, and holds none of the others.
        if (task !== undefined && finishes(doc, task)) await finish(id).catch(() => later(RETRY_MS))
        else if (task !== undefined && merging(doc, task) !== undefined) await merge(id).catch(() => later(WORKTREE.retryMs))
      }
    }).catch(() => {})
  }

  return Object.freeze({ settle, dispose() { clearTimeout(retry); retry = null } })
}
