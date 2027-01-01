/**
 * A task's review payload and the owner's decision rule (docs/design/taskboard-v3 "Send back"): the
 * review ID is the decision token; only the task leaving awaiting_review, a newer review, or a current
 * worker running or waiting refuses it.
 */
import { extraKey, invalid, isRecord, refusal, taskText } from './input.js'
import { SESSION_STATE, STATUS } from './constants/statuses.js'
import { TOOL } from './constants/host.js'
import { CODE } from './constants/transitions.js'
import { stepReviewOf } from './procedures.js'
import { hasTaskSession } from './tasks.js'

export const REVIEW = Object.freeze({
  idPrefix: 'review:',
  /** What a review decides (the owner, 2026-12-06): one procedure step, or the task's final result. */
  kind: Object.freeze({ step: 'step', final: 'final' }),
  fields: Object.freeze(['whatToReview', 'howToVerify']),
  text: Object.freeze({ min: 1, max: 2000 }),
  /** The owner's typed review-card answer (Accept note or Send back reason): non-blank, with no length cap. */
  feedback: Object.freeze({ min: 1 }),
  approved: 'Review approved', sentBack: 'Review sent back',
  notice: (task, action, detail, feedback) => [
    'Task board: ' + action + ' ' + JSON.stringify(task.title) + ' (task ' + task.id + '). ' + detail,
    feedback === undefined ? undefined : 'Owner’s reason or question (quoted): ' + JSON.stringify(feedback),
  ].filter(Boolean).join('\n'),
  approvedDetail: 'Task is done. This is information only; no further work is requested.',
  goesOnDetail: 'It goes on with the steps its procedure has for after the acceptance, and is done after the last one. This is information only.',
  sentBackDetail: 'Task is in_progress again; its idle sessions stay attached. Address the owner’s reason or question: prompt a session, attach one, or change the status.',
  /** The same decision read by the task’s own session (P01): only its own task-callable steps. */
  sentBackDetailTask: `Task is in_progress again; continue the work and submit it again with ${TOOL.submitOwn}. Address the owner’s reason or question.`,
  /** A procedure step's review (the owner, Q8): the same row and decisions, scoped to the step. */
  step: Object.freeze({
    approved: 'Step review approved', sentBack: 'Step review sent back',
    approvedDetail: (step) => `Step ${step.id} ${JSON.stringify(step.name)} is done. This is information only.`,
    sentBackDetail: (step) => `Step ${step.id} ${JSON.stringify(step.name)} is in_progress again; its idle session stays attached. Address the owner’s reason or question.`,
    sentBackDetailTask: (step) => `Step ${step.id} ${JSON.stringify(step.name)} is in_progress again; continue the work and mark it done with ${TOOL.step}, starting a work session with session_start and its stepId if needed. Address the owner’s reason or question.`,
  }),
})

export function normalizeReview(value, at, newId, kind = REVIEW.kind.final) {
  if (!isRecord(value) || extraKey(value, REVIEW.fields)) invalid('review')
  const text = Object.fromEntries(REVIEW.fields.map((field) => [field, taskText(value[field], REVIEW.text, 'review.' + field)]))
  return { id: newId(REVIEW.idPrefix), kind, createdAt: at, ...text }
}

/** `review` as the task's manager filed it itself: it looked at the result when it wrote it (DESIGN §46.1). */
export const filedByManager = (review, task, at) => ({ ...review, passed: { at, projectId: task.project_id } })
/** `review` as the task's own session filed it: its Project session looks at it before the owner is asked. One filed before 1.6.0 has no such mark: it was the owner's already and stays theirs. */
export const filedByTask = (review) => ({ ...review, unchecked: true })
/** Why a final review went to the owner without its Project session's word (`review.direct`). */
export const DIRECT = Object.freeze({ sentBack: 'sent-back', unanswered: 'unanswered' })
/**
 * Whether the owner is asked for `task`'s final review now: nobody has to look at it first (filedByTask), its Project session
 * passed it, it goes to the owner directly, or the task has no Session of its own, so that its manager led the work (DESIGN §46.1).
 */
export const reviewChecked = (task) => task.review?.unchecked !== true || task.review.passed !== undefined || task.review.direct !== undefined || !hasTaskSession(task)
/** `task`'s final review that its Project session still has to look at, or undefined. */
export const uncheckedReview = (task) => (reviewOf(task) !== undefined && !reviewChecked(task) ? task.review : undefined)

/**
 * Whether `old`'s result waited for the owner and leaves their card undecided with `task`, the same task's next state: it
 * submits again, or its work goes on. They were asked, so its next result is theirs too (`task.ownerDecides`, DESIGN §46.2).
 */
export const leavesOwner = (old, task) => hasTaskSession(old) && reviewOf(old) !== undefined && reviewChecked(old) && reviewOf(task)?.id !== old.review.id

/** The change that forgets how often `task`'s Project session sent it back: that round is over (passed, or decided by the owner). */
export const roundOver = (task) => (task.sentBack === undefined ? {} : { sentBack: undefined })
/** What a closed task keeps of its accepted review: the texts and what its Project session looked at, never the decision token. */
export const textsOf = ({ whatToReview, howToVerify, passed }) => ({ whatToReview, howToVerify, ...(passed?.checked === undefined ? {} : { checked: passed.checked }) })

export function reviewOf(task) {
  if (task?.status !== STATUS.awaitingReview || !task.review) return undefined
  const { id, kind, whatToReview, howToVerify } = task.review
  return { id, kind, whatToReview, howToVerify }
}

const sessionOf = ({ sessionId, targetId }) => ({ sessionId, targetId })
/** Why the workers keep a review from being filed or decided: a running or waiting one wins over an unknown one (a verification failure). */
export function workersRefusal(sessions) {
  const busy = sessions.find(({ state }) => state === SESSION_STATE.running || state === SESSION_STATE.waiting)
  if (busy) return refusal(CODE.reviewSessionBusy, undefined, undefined, { ...sessionOf(busy), state: busy.state })
  const unknown = sessions.find(({ state }) => state !== SESSION_STATE.idle)
  return unknown && refusal(CODE.reviewUnavailable, undefined, undefined, sessionOf(unknown))
}

/** Why a decision on `reviewId` cannot apply now; a busy worker is named before the status it forced. */
export function decisionRefusal(task, reviewId, sessions) {
  // A step review is decided against that step's own workers; its siblings may keep working.
  const step = stepReviewOf(task, reviewId)
  const workers = workersRefusal(step ? sessions.filter((session) => session.stepId === step.id) : sessions)
  if (workers?.code === CODE.reviewSessionBusy) return workers
  // reviewOf is the same final-review identity appendTask invalidates on an addition (L10): a task whose status
  // left awaiting_review, or whose final review was replaced/closed, refuses the old decision token here.
  const review = reviewOf(task)
  if (!step && task.status !== STATUS.awaitingReview) return refusal(CODE.reviewStatusChanged, undefined, undefined, { status: task.status })
  if (!step && review?.id !== reviewId) return refusal(CODE.reviewReplaced, 'reviewId')
  return workers
}
