/**
 * The manager ↔ Task session exchange (PS1-WORKER; approved PS1-ADVISOR report, 2026-12-22). A Project manages its tasks
 * and a task's own Session leads the engineering, so they talk through the card, never through a worker or a transcript.
 * `task.exchanges` holds durable entries (constants/exchanges.js):
 * - `message`: the manager's words to the Task;
 * - `request`: what the Task's manager has to settle: the Task's own question, or (`about`, acceptance.js) a pause it asks
 *   for, its result, its standing still, a merge it needs. `open` until it is settled (`answered`, `answer.by` project: never the owner's
 *   words, never proof of a high-risk approval; `decision`: how), or escalated: to the Project session above (`heldBy`,
 *   `raised`), which then holds it, and from Everything to the owner (`escalated`: the waiting unit is blocked on ONE
 *   projected owner question, `block.escalates`, whose answer settles the request, blocks.js).
 * An open request is addressed to the session that holds it NOW; a move hands it to the new manager.
 * Pure over the document: service.js runs these inside the board write, board-context.js inside derive and settle.
 */
import { ABOUT, ACCEPTANCE_TEXT } from './constants/acceptance.js'
import { EXCHANGE_BY, EXCHANGE_KIND, EXCHANGE_LIMIT, EXCHANGE_STATE, EXCHANGE_TEXT } from './constants/exchanges.js'
import { ID, LIMITS } from './constants/persistence.js'
import { ACTIVITY, WORKTREE } from './constants/presentation.js'
import { PROJECT } from './constants/projects.js'
import { FACT_RECIPIENT, SCHEDULE } from './constants/scheduling.js'
import { isClosed, STATUS } from './constants/statuses.js'
import { CODE } from './constants/transitions.js'
import { checkNoOwnerQuestion, HOOK, normalizeBlock, normalizeFeedbackQuestion, unlockBlock } from './blocks.js'
import { clip, nonblank, refusal, taskText } from './input.js'
import {
  factAddress, hasTaskSession, managerAddress, revisedUnit, runsProcedure, settleProcedure, unitOf, unitsOf, unkept, withActivity, withExchange, withNotice, withTask, withTasks,
} from './tasks.js'
import { handled } from './failures.js'
import { isOwnerStopped, isUnlocked } from './wake.js'
import { isSuspended } from './project-suspend.js'
import { notStarted } from './project-start.js'
import { passFinishes } from './rules.js'
import { projectSessionArchived } from './project-handoff.js'

const isOpen = (item) => item.kind === EXCHANGE_KIND.request && item.state === EXCHANGE_STATE.open
/** The open Task→manager requests of `task` (a closed task has none). */
export const openRequests = (task) => (isClosed(task) ? [] : (task.exchanges ?? []).filter(isOpen))
export const aboutOf = (item) => item.about ?? ABOUT.question
/** The Project whose session has to settle the open request `item` of `task`: its manager's, or the one it was raised to. */
export const holderOf = (task, item) => item.heldBy ?? task.project_id
/**
 * Whether `unit` (the task, or one of its steps) waits for what a session decides about it: nothing else is told or judged
 * of it meanwhile. After its own question a lifted block or a fired watch is news, so it is still told (the owner's answer
 * above all); a unit whose block is over and that asks to wait again, or stands still, waits as well. A result waits by its status.
 */
export const awaitsManager = (task, unit) => openRequests(task).some((item) => aboutOf(item) !== ABOUT.review
  && (item.stepId === undefined || item.stepId === unit.id)
  && (unit.status === STATUS.inProgress || (aboutOf(item) !== ABOUT.question && isUnlocked(unit))))
/**
 * Whether `exchangeId` may still be handed over: a request, to the session of `holder`, while it is unanswered and that
 * session's; a message or answer (no `holder`) while its task is open (its text is the fact's own, so it is delivered even
 * when the card's bounded list has dropped the entry).
 */
export const exchangeCurrent = (task, exchangeId, holder) => !isClosed(task)
  && (holder === undefined || openRequests(task).some((item) => item.id === exchangeId && holderOf(task, item) === holder))

/** What a session's live view says of one open request besides whose it is (prompt.js, project-prompt.js). */
const VIEW = Object.freeze({
  [ABOUT.question]: ({ text }) => ({ question: text }),
  [ABOUT.block]: ({ text, wait }) => ({ about: ABOUT.block, reason: text, ...(wait.needs === undefined ? { until: wait.at } : { needs: wait.needs }) }),
  // Its id is on the card, so that the card is read before the result is passed.
  [ABOUT.review]: () => ({ about: ABOUT.review }),
  [ABOUT.still]: ({ count, stops }) => ({ about: ABOUT.still, ...(stops === undefined ? { count } : { stops }) }),
  [ABOUT.merge]: ({ text, taskIds }) => ({ about: ABOUT.merge, ...(taskIds === undefined ? { reason: text } : { unmerged: taskIds }) }),
})
/** The open requests the session of Project `projectId` has to settle, as its live view lists them; `tasks`: those it may know of. */
export const requestsView = (doc, projectId, tasks = doc.tasks) => tasks.filter((task) => !isSuspended(doc, task)).flatMap((task) => openRequests(task)
  .filter((item) => holderOf(task, item) === projectId)
  .map((item) => ({
    taskId: task.id, requestId: item.id, ...(item.stepId === undefined ? {} : { stepId: item.stepId }), ...VIEW[aboutOf(item)](item),
    ...(item.raised === undefined ? {} : { from: item.raised.name }),
  })))

/** Every request that still waits (open, or escalated to the owner) and the newest settled entries, so a card never grows without bound. */
function kept(entries) {
  const waits = (item) => isOpen(item) || item.state === EXCHANGE_STATE.escalated
  const settled = new Set(entries.filter((item) => !waits(item)).slice(-EXCHANGE_LIMIT.settled))
  return entries.filter((item) => waits(item) || settled.has(item))
}
const added = (doc, task, entry, line, at) => withActivity(
  withTask(doc, task, { ...task, exchanges: kept([...(task.exchanges ?? []), entry]) }), task.id, ACTIVITY.exchange, line, at)

export const noticeOf = (...parts) => SCHEDULE.notice.exchange + parts.join(SCHEDULE.notice.separator)
/** One exchange text handed to the Task's own Session alone, as a requirement addition is. */
export const toTask = (doc, task, exchangeId, noticeId, text, stepId, quiet = false) => withNotice(handled(doc, task.id), {
  noticeId, taskIds: [task.id], ...(stepId === undefined ? {} : { stepId }), exchangeId, text, wake: !quiet, recipient: FACT_RECIPIENT.task,
})
/** The text of request `item` for the session that holds it, by what it is about. */
function requestText(doc, task, item) {
  const top = holderOf(task, item) === PROJECT.defaultId
  const text = ACCEPTANCE_TEXT[item.about]
  return text === undefined ? EXCHANGE_TEXT.request(task, item, { cameUp: ACCEPTANCE_TEXT.cameUp(item), upwards: ACCEPTANCE_TEXT.upwards(top) })
    : text(task, item, item.about === ABOUT.review ? { mayFinish: passFinishes(doc, task) } : item.about === ABOUT.merge ? { top, work: workOf(doc, item) } : top)
}
/** The finished tasks a merge request names, with where their work is; one that is gone from the board has none. */
const workOf = (doc, { taskIds = [] }) => doc.tasks.filter(({ id }) => taskIds.includes(id)).map((task) => WORKTREE.work(task, (doc.worktrees ?? []).filter((entry) => entry.taskId === task.id)))
/**
 * One telling of open request `item` to the session that holds it now; `key` makes the telling its own occurrence. A raised
 * one names a task of another Project, so core takes it as that Project's own record (board-context.js terminalProjectFact).
 */
export const requestFact = (doc, task, item, ...key) => ({
  noticeId: noticeOf(item.id, ...key), taskIds: [task.id], exchangeId: item.id, wake: true, text: requestText(doc, task, item),
  ...(item.heldBy === undefined ? managerAddress(task) : { recipient: FACT_RECIPIENT.project, projectId: item.heldBy, raised: true }),
})

/**
 * `told`: how often a request was handed to the session that holds it (`count`) and whether one telling is still queued
 * (`pending`, its notice `noticeId`), for the Project it was last addressed to: at most EXCHANGE_LIMIT.tells. `at`: when that
 * session got it. `left`: nothing came of the telling, so the request is told again or goes on without that session as soon as the
 * board may act (acceptance.js passUnanswered).
 */
const firstTelling = (task, item, { noticeId }) => ({ count: 0, pending: true, noticeId, projectId: holderOf(task, item) })
/** `doc` with open request `item` of `task` handed to another session, which is told of it under `key`: `to` replaces whose it was. */
function handedOn(doc, task, item, to, ...key) {
  const { heldBy: _holder, raised: _from, ...rest } = item
  const next = { ...rest, ...to }
  const fact = requestFact(doc, task, next, ...key)
  const exchanges = task.exchanges.map((entry) => (entry === item ? { ...next, told: firstTelling(task, next, fact) } : entry))
  return withNotice(withTask(doc, task, { ...task, exchanges }), fact)
}

/**
 * A new open request on `task`'s card, its manager told of it: `fields` besides its id and time, `line` its activity line
 * (`line(id)`). A task that asks for something does not stand still: that request of it is over.
 */
export function fileRequest(before, prior, fields, line, at, newId) {
  const doc = openRequests(prior).filter((item) => aboutOf(item) === ABOUT.still && fields.about !== ABOUT.merge).reduce((next, item) => withExchange(next, prior.id, item.id, { state: EXCHANGE_STATE.withdrawn }), before)
  const task = doc.tasks.find(({ id }) => id === prior.id)
  const asked = { id: newId(ID.exchange), kind: EXCHANGE_KIND.request, state: EXCHANGE_STATE.open, at, ...fields }
  const fact = requestFact(doc, task, asked)
  const entry = { ...asked, told: firstTelling(task, asked, fact) }
  return { doc: withNotice(added(doc, task, entry, line(asked.id), at), fact), exchange: entry }
}

/** An exchange needs an open task led by its own Session; a manager's refusal says how to start one. */
export function checkLed(task) {
  if (isClosed(task)) throw refusal(CODE.taskClosed, 'taskId')
  if (!hasTaskSession(task)) throw refusal(CODE.taskSessionUnavailable, 'taskId', undefined, { hint: EXCHANGE_TEXT.startFirst })
}
/**
 * What a manager may not do while the owner's Stop of the task stands: say anything to it. Refused before anything is
 * written, so nothing of the manager's waits behind that Stop (the owner, 2026-12-22).
 */
export function checkNotOwnerStopped(doc, task, field) {
  if (isOwnerStopped(doc, task.id)) throw refusal(CODE.taskOwnerStopped, field, undefined, { hint: EXCHANGE_TEXT.ownerStopped })
}
export const textOf = (value, field) => taskText(value, EXCHANGE_LIMIT.chars, field)

/** The manager's message to the Task: kept on the card and delivered to its Session. */
export function sendMessage(doc, task, { text }, at, newId) {
  checkLed(task)
  const entry = { id: newId(ID.exchange), kind: EXCHANGE_KIND.message, text: textOf(text, 'text'), at, projectId: task.project_id }
  // Its words are what a task that stands still was waiting for.
  const still = openRequests(task).filter((item) => aboutOf(item) === ABOUT.still)
  const answer = { by: EXCHANGE_BY.project, projectId: task.project_id, at }
  const next = still.reduce((result, item) => withExchange(result, task.id, item.id, { state: EXCHANGE_STATE.answered, answer }), added(doc, task, entry, EXCHANGE_TEXT.activity.message, at))
  return { doc: toTask(next, task, entry.id, noticeOf(entry.id), EXCHANGE_TEXT.message(entry.text)), exchange: entry }
}

/** The Task's question to its manager; `stepId` names the one running step that waits for it, if not the whole task. */
export function askManager(doc, task, { question, stepId }, at, newId) {
  checkLed(task)
  if (stepId !== undefined && (!nonblank(stepId) || stepId === task.id || unitOf(task, stepId) === undefined)) throw refusal(CODE.stepNotFound, 'stepId')
  if (openRequests(task).length >= EXCHANGE_LIMIT.open) throw refusal(CODE.limitReached, 'question')
  return fileRequest(doc, task, { text: textOf(question, 'question'), ...(stepId === undefined ? {} : { stepId }) }, EXCHANGE_TEXT.activity.request, at, newId)
}

/**
 * The open request `requestId` of `task` that the session of Project `projectId` may settle: it holds it, or manages the task, which
 * may have the answer meanwhile for what was raised above it. `about`: what it may be about; anything else has its own actions (`hint`).
 */
export function openRequest(task, requestId, projectId, about, hint) {
  checkLed(task)
  const item = (task.exchanges ?? []).find((entry) => entry.id === requestId && entry.kind === EXCHANGE_KIND.request)
  if (item === undefined) throw refusal(CODE.requestNotFound, 'requestId')
  if (!isOpen(item)) throw refusal(CODE.requestSettled, 'requestId')
  if (holderOf(task, item) !== projectId && task.project_id !== projectId) throw refusal(CODE.requestSettled, 'requestId', undefined, { hint: ACCEPTANCE_TEXT.hint.raised })
  if (!about.includes(aboutOf(item))) throw refusal(CODE.invalidInput, 'requestId', undefined, { hint })
  return item
}
/** `doc` with request `item` of `task` settled by the session of Project `projectId`, logged as `line` and, with `text`, told to the Task (`told`: the words it reads; `quiet`: with its next input only). */
export function settledRequest(doc, task, item, { projectId, text, decision }, line, at, { told, quiet = false } = {}) {
  const answer = { by: EXCHANGE_BY.project, projectId, ...(text === undefined ? {} : { text }), at }
  const settled = withExchange(doc, task.id, item.id, { state: EXCHANGE_STATE.answered, answer, ...(decision === undefined ? {} : { decision }) })
  const next = withActivity(settled, task.id, ACTIVITY.exchange, line, at)
  return told === undefined ? next : toTask(next, task, item.id, noticeOf(item.id, EXCHANGE_STATE.answered), told, undefined, quiet)
}
/** Who settles a request of `task`, as the Task reads it. */
export const whoOf = (doc, task, projectId) => (projectId === task.project_id ? EXCHANGE_TEXT.who.manager
  : EXCHANGE_TEXT.who.above(doc.projects.find(({ id }) => id === projectId)?.name ?? projectId))

/** The session that holds the request answers within its authority; the Task is told whose answer it is. */
export function answerRequest(doc, task, { requestId, text }, at, _newId, { projectId }) {
  const item = openRequest(task, requestId, projectId, [ABOUT.question, ABOUT.still], ACCEPTANCE_TEXT.hint.judge)
  const words = textOf(text, 'text')
  // A task that stands still asked nothing: the answer is the manager's message to it.
  const told = aboutOf(item) === ABOUT.still ? EXCHANGE_TEXT.message(words) : EXCHANGE_TEXT.answer(item, words, whoOf(doc, task, projectId))
  return { doc: settledRequest(doc, task, item, { projectId, text: words }, EXCHANGE_TEXT.activity.answered(item.id), at, { told }) }
}

/** The next Project up from `projectId` whose session runs; Everything (main) at the end, which nothing is above. */
function sessionAbove(doc, projectId) {
  for (let id = projectId; id !== PROJECT.defaultId;) {
    id = doc.projects.find((project) => project.id === id)?.parent_project_id ?? PROJECT.defaultId
    const project = doc.projects.find((item) => item.id === id)
    if (id === PROJECT.defaultId || (project !== undefined && !notStarted(project) && !projectSessionArchived(project))) return id
  }
  return undefined
}
/** `doc` with request `item` of `task` handed one level up, or undefined when Everything holds it already. */
export function raisedRequest(doc, task, item, { reason, ownerQuestion }, at) {
  const holder = holderOf(task, item)
  const above = sessionAbove(doc, holder)
  if (above === undefined) return undefined
  const { name } = doc.projects.find(({ id }) => id === holder) ?? { name: holder }
  const next = handedOn(doc, task, item, {
    // A task directly in the Project above cannot be raised to it, so this always names another Project.
    heldBy: above, raised: { projectId: holder, name, ...(reason === undefined ? {} : { reason }) },
    ...(ownerQuestion === undefined ? {} : { ownerQuestion }),
  }, above, at)
  const to = doc.projects.find(({ id }) => id === above)?.name ?? above
  return { doc: withActivity(next, task.id, ACTIVITY.exchange, ACCEPTANCE_TEXT.activity.raised(item.id, to), at), raisedTo: above }
}

/**
 * The session that holds an open question or pause hands it on. Below Everything it goes to the session above
 * (`raisedRequest`; DESIGN §46.5). At Everything it goes to the owner: the waiting unit (the task, or the request's step)
 * is blocked on one projected owner question in this write. Unlike a hand-set block it is taken while the Task's workers
 * run, and running work does not lift it (rules.js forcedInProgress): only what depends on the decision waits. The owner's
 * answer goes to the Task directly through the block's own unlock, and settles the request with it.
 */
export function escalateRequest(doc, task, { requestId, reason, ownerQuestion }, at, newId, { projectId }) {
  const item = openRequest(task, requestId, projectId, [ABOUT.question, ABOUT.block, ABOUT.merge], ACCEPTANCE_TEXT.hint.judge)
  if (holderOf(task, item) !== projectId) throw refusal(CODE.requestSettled, 'requestId', undefined, { hint: ACCEPTANCE_TEXT.hint.raised })
  const above = () => raisedRequest(doc, task, item, {
    reason: textOf(reason, 'reason'), ownerQuestion: ownerQuestion === undefined ? undefined : normalizeFeedbackQuestion(ownerQuestion, 'ownerQuestion'),
  }, at)
  // The board's own card asks about a merge (merge-requests.js askOwnerToMerge): as if its holder had been told often enough.
  const onCard = () => ({ doc: withExchange(doc, task.id, item.id, { told: { ...item.told, pending: false, count: EXCHANGE_LIMIT.tells, left: true } }) })
  const toOwner = () => (aboutOf(item) === ABOUT.merge ? onCard() : askOwner(doc, task, item, { reason, ownerQuestion }, at, newId))
  const { doc: next, ...passed } = projectId === PROJECT.defaultId ? toOwner() : above()
  return { ...passed, doc: withExchange(next, task.id, item.id, { handedUp: { projectId, at } }) }
}
/** Whether the session of Project `projectId` settled a request, or escalated one (`handedUp`), since `at`. */
export const actedSince = (doc, projectId, at) => doc.tasks.some((task) => (task.exchanges ?? [])
  .some(({ answer, handedUp }) => [answer, handedUp].some((by) => by?.projectId === projectId && by.at >= at)))
/** The block on one owner question for request `item` (escalateRequest). */
export function askOwner(doc, task, item, { reason, ownerQuestion }, at, newId) {
  if (item.stepId === undefined && runsProcedure(task)) throw refusal(CODE.stepRequired, 'requestId', undefined, { hint: EXCHANGE_TEXT.stepNeeded })
  const unit = unitOf(task, item.stepId)
  if (unit === undefined) throw refusal(CODE.stepNotOpen, 'requestId')
  if (unit.status !== STATUS.inProgress && unit.status !== STATUS.blocked) throw refusal(CODE.notAllowed, 'taskId')
  checkNoOwnerQuestion(unit)
  const block = { ...normalizeBlock(doc, task, { reason, hook: { kind: HOOK.feedback, question: ownerQuestion } }, at, newId), escalates: item.id }
  const marked = withExchange(doc, task.id, item.id, { state: EXCHANGE_STATE.escalated, blockId: block.id })
  const next = blockedUnit(marked, task.id, unit.id, block, at)
  return { doc: withActivity(handled(next, task.id), task.id, ACTIVITY.exchange, EXCHANGE_TEXT.activity.escalated(item.id), at), blockId: block.id }
}
/** `doc` with unit `unitId` of `taskId` blocked by the checked `block`; a step's status goes up to its task in the same write. */
export function blockedUnit(doc, taskId, unitId, block, at) {
  const task = doc.tasks.find((candidate) => candidate.id === taskId)
  const unit = unitOf(task, unitId)
  const written = withTask(doc, task, revisedUnit(task, unit, { status: STATUS.blocked, block }, at, unit.status !== STATUS.blocked))
  return settleProcedure(withTasks(doc, written.tasks, { at }), taskId, at)
}

/**
 * After `task` moved: each open request is told to its new manager, also one that was raised (the old lane's copy is
 * obsolete by its stamp or its holder). A repeated call for the same move changes nothing.
 */
export const readdressRequests = (doc, task) => openRequests(task).filter((item) => item.heldBy !== undefined || item.told.projectId !== task.project_id)
  .reduce((next, item) => handedOn(next, next.tasks.find(({ id }) => id === task.id), item, {}, task.project_id, task.version), doc)

/** Whether nobody can take what the Project `projectId` holds: it is gone, or its session is archived. */
const holderGone = (doc, projectId) => {
  const project = doc.projects.find(({ id }) => id === projectId)
  return project === undefined || projectSessionArchived(project)
}
/** The raised requests whose holder cannot take them any more, while their task's own Project goes on: that manager has them again. */
export const withdrawHolders = (doc, at) => doc.tasks.filter((task) => !isSuspended(doc, task)).reduce((next, task) => openRequests(task)
  .filter(({ heldBy }) => heldBy !== undefined && holderGone(doc, heldBy))
  .reduce((result, item) => handedOn(result, result.tasks.find(({ id }) => id === task.id), item, {}, task.project_id, at), next), doc)

/**
 * The owner's answer to an escalated request: settled as the owner's decision and handed to the Task's Session at once, in
 * the write that lifts the block. A lifted block alone is only told while no worker runs, and an escalation is taken
 * while they do. It goes to the Task alone: neither its manager nor main is woken for it.
 */
export function ownerAnswered(doc, taskId, unitId, exchangeId, answer, at) {
  const settled = withExchange(doc, taskId, exchangeId, { state: EXCHANGE_STATE.answered, answer: { by: EXCHANGE_BY.owner, ...answer, at } })
  const task = settled.tasks.find((item) => item.id === taskId)
  const item = task?.exchanges?.find((entry) => entry.id === exchangeId)
  if (item === undefined || isClosed(task) || !hasTaskSession(task)) return settled
  return toTask(settled, task, item.id, noticeOf(item.id, EXCHANGE_BY.owner), EXCHANGE_TEXT.ownerAnswer(item, answer), unitId === task.id ? undefined : unitId)
}

/**
 * The owner's answer `{selected, custom?}` resolving the unit's pending userFeedback hook, main's projected question
 * (panels.js) or a task's linked one (service.js feedbackAnswered): unlocked with the answer as its evidence, and logged.
 */
export function answeredBlock(doc, taskId, unitId, at, { selected, custom }) {
  const answer = { selected: [...selected], ...(custom === undefined ? {} : { custom }) }
  // A question its manager escalated (exchanges.js) settles the Task's request too, as the owner's decision.
  const escalated = unitOf(doc.tasks.find((task) => task.id === taskId), unitId)?.block?.escalates
  const resolved = withActivity(unlockBlock(doc, taskId, unitId, at, { answer }), taskId, ACTIVITY.owner, EXCHANGE_TEXT.activity.feedback, at)
  return escalated === undefined ? resolved : ownerAnswered(resolved, taskId, unitId, escalated, answer, at)
}

/**
 * The owner wrote `text` to a work session on its own page, or stopped its turn there (no text; DESIGN §45.3). It has
 * happened already: a line on the card, and a held notice for who leads the task, read with the wake the session's own
 * turn end brings. No requirement: no version, status or acceptance changes. A kept session written to works again, as
 * when its task writes to it (service.js reuse).
 */
export function ownerTold(doc, { taskId, sessionId, bindingId }, text, at, newId) {
  const task = doc.tasks.find((item) => item.id === taskId)
  const { ownerTold: words, activity } = EXCHANGE_TEXT
  const [line, told] = text === undefined ? [activity.ownerStopped(sessionId), words.stopped(sessionId)]
    : [activity.ownerWrote(sessionId, clip(text, LIMITS.reportChars)), words.message(sessionId, clip(text, EXCHANGE_LIMIT.chars.max))]
  return withNotice(withActivity(text === undefined || runsProcedure(task) ? doc : unkept(doc, bindingId), taskId, ACTIVITY.owner, line, at), {
    noticeId: noticeOf(newId(ID.exchange)), taskIds: [taskId], text: told, wake: false, ...factAddress(task),
  })
}

/** An escalated request whose owner question was replaced by hand (its block is no longer the unit's) waits for nobody: withdrawn. */
export const withdrawStranded = (doc) => doc.tasks.reduce((next, task) => (task.exchanges ?? [])
  .filter((item) => item.state === EXCHANGE_STATE.escalated && !unitsOf(task).concat(task).some((unit) => unit.block?.id === item.blockId))
  .reduce((result, item) => withExchange(result, task.id, item.id, { state: EXCHANGE_STATE.withdrawn }), next), doc)

/**
 * The manager's words (an exchange or a requirement addition) that a turn of the Task took but ended before reading, the
 * owner's Stop above all: DSH drops such a message. They are queued again under a new key, a bounded number of times; the
 * Stop's latch then holds them until the owner continues the task. A retired script watch's notice (watch/retirement.js),
 * which may be its manager's, is too; it goes to whoever is responsible by now. So is what a watch found, to the lane it was on: the
 * manager's, or the Task's while that is open.
 */
export function redeliver(doc, { key, summary, payloadRef: { redelivery = 0, projectId: past, ...ref } }) {
  const { taskIds: [taskId] } = ref
  const task = doc.tasks.find((item) => item.id === taskId)
  const managersFind = ref.foundId !== undefined && past !== undefined
  if (task === undefined || (isClosed(task) && !managersFind) || redelivery >= EXCHANGE_LIMIT.redeliveries) return doc
  return withNotice(doc, {
    ...ref, noticeId: [key, redelivery + 1].join(SCHEDULE.notice.separator), text: summary, wake: true,
    ...(managersFind ? managerAddress(task) : factAddress(task)), redelivery: redelivery + 1,
  })
}

/** The telling with notice `key` left the queue: `admitted` counts it as handed to the manager, `failed`: its turn ended in an error. */
export function settleTelling(doc, taskId, exchangeId, key, { at, admitted, failed }) {
  const item = doc.tasks.find((task) => task.id === taskId)?.exchanges?.find((entry) => entry.id === exchangeId)
  // A task may move away and back: an earlier telling's late outcome is not the present one's.
  if (item?.told?.pending !== true || item.told.noticeId !== key) return doc
  return withExchange(doc, taskId, exchangeId, { told: { ...item.told, ...(admitted ? { count: item.told.count + 1, at } : {}), pending: false, ...(failed ? { left: true } : {}) } })
}

/** Open request `item` told once more, under `key`, to the session that holds it. */
export function tellRequestAgain(doc, task, item, key) {
  const fact = requestFact(doc, task, item, key)
  const { left: _left, at: _at, ...told } = item.told
  return withNotice(withExchange(doc, task.id, item.id, { told: { ...told, pending: true, noticeId: fact.noticeId } }), fact)
}
