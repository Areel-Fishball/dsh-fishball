/**
 * What a task's manager settles about a merge (DESIGN §47): a task waits for finished work that is not merged, or the merge step of an
 * accepted task did not go through. Each is an open request on that task's card (exchanges.js, `about: merge`), so it is told again
 * after a turn that settled nothing, climbs, and ends as the owner's card, as every other one (acceptance.js). Pure over the document:
 * board-context.js derive runs `mergesMoved` and `askForMerges`, panels.js `mergeAnswered`.
 */
import { ABOUT, ACCEPTANCE_TEXT, OWNER_CARD } from './constants/acceptance.js'
import { EXCHANGE_BY, EXCHANGE_STATE, EXCHANGE_TEXT } from './constants/exchanges.js'
import { ACTIVITY } from './constants/presentation.js'
import { ID } from './constants/persistence.js'
import { PROCEDURE } from './constants/procedures.js'
import { isClosed, STATUS } from './constants/statuses.js'
import { HOOK, normalizeBlock, unmergedFor, withoutMergeOf } from './blocks.js'
import { aboutOf, blockedUnit, fileRequest, holderOf, openRequests } from './exchanges.js'
import { answeredSkip, askedSkip, stepped, withStep } from './procedures.js'
import { handled } from './failures.js'
import { revisedUnit, settleProcedure, unitOf, unitsOf, withActivity, withChange, withExchange, withTask } from './tasks.js'

const taskIn = (doc, id) => doc.tasks.find((task) => task.id === id)
const isMerge = (item) => aboutOf(item) === ABOUT.merge
/** The merge step of `task` that did not go through, until somebody says what becomes of it. */
export const failedMerge = (task) => (isClosed(task) ? undefined : unitsOf(task).find((unit) => unit.merge === true && unit.status === STATUS.blocked && unit.block !== undefined && unit.block.hook === undefined))

/** What has to be settled about a merge before `unit` of `task` goes on: finished work that is not merged (`taskIds`) or its own merge (`failure`, its block); undefined when nothing has. */
function needOf(doc, task, unit) {
  // The owner has a card about leaving it out.
  if (unit === failedMerge(task)) return unit.ask === undefined ? { failure: unit.block.id } : undefined
  const taskIds = unmergedFor(doc, unit)
  return taskIds.length > 0 ? { taskIds } : undefined
}
const unitIdOf = (task, item) => item.stepId ?? task.id
const covers = (item, { failure, taskIds = [] }) => item.failure === failure && taskIds.every((id) => item.taskIds?.includes(id))
/** Whether open request `item` of `task` still asks something. */
export function mergeStands(doc, task, item) {
  const unit = unitOf(task, item.stepId)
  const need = unit && needOf(doc, task, unit)
  return need !== undefined && covers(item, need)
}
/** Whether the session of Project `projectId` holds a request about the merge of `taskId`'s work: it may order it, whoever's task it is. */
export const holdsMergeOf = (doc, projectId, taskId) => doc.tasks.some((task) => openRequests(task)
  .some((item) => isMerge(item) && holderOf(task, item) === projectId && (item.taskIds === undefined ? task.id === taskId : item.taskIds.includes(taskId))))
/** Whether it holds one of `task` itself. */
export const holdsMerge = (task, projectId) => openRequests(task).some((item) => isMerge(item) && holderOf(task, item) === projectId)

const withProcedure = (doc, task, procedure, line, at) => settleProcedure(withActivity(withChange(doc, task, { procedure }, at), task.id, ACTIVITY.step, line, at), task.id, at)
/** `doc` with `task`'s merge step tried again. */
function mergeAgain(doc, task, { id }, at) {
  const action = PROCEDURE.stepAction.redo
  const { procedure, step } = stepped(task.procedure, { action, stepId: id }, { at })
  return withProcedure(doc, task, procedure, PROCEDURE.activity(action, step), at)
}
export const retryMerge = (doc, task, at) => ({ doc: mergeAgain(doc, task, failedMerge(task), at) })
/** A manager's word that what waits goes on without the merge. Its own merge step only the owner leaves out (DESIGN §53.4): they are asked. */
export function goWithoutMerge(doc, task, _args, at, newId) {
  const failed = failedMerge(task)
  if (failed === undefined) return { doc: withoutMergeOf(doc, task, at) }
  return { doc: withProcedure(doc, task, askedSkip(task.procedure, failed.id, { id: newId(ID.ask), at, note: failed.block.reason }), PROCEDURE.asks(failed), at) }
}

/** The request the owner's card `block` is about. */
const requestOf = (task, block) => task.exchanges.find(({ id }) => id === block.escalates)
const restored = (doc, taskId, unitId, at) => {
  const task = taskIn(doc, taskId)
  const unit = unitOf(task, unitId)
  return withTask(doc, task, revisedUnit(task, unit, { block: unit.block.merge }, at))
}
/** `doc` without the owner's order to merge the work of a task that is not finished any more: it was for what was finished then. */
function withoutOldOrders(doc) {
  const isOld = (entry) => entry.ordered === true && taskIn(doc, entry.taskId)?.status !== STATUS.done
  return doc.worktrees?.some(isOld) ? { ...doc, worktrees: doc.worktrees.map((entry) => { const { ordered: _old, ...rest } = entry; return isOld(entry) ? rest : entry }) } : doc
}
/** `doc` with what goes on by itself: a merge step whose wait for other tasks is over is tried again, and a wait whose merge was made while the owner was asked about it is that wait again. */
export const mergesMoved = (stored, at) => stored.tasks.filter((task) => !isClosed(task)).reduce((next, task) => unitsOf(task).reduce((result, unit) => {
  const current = taskIn(result, task.id)
  if (unit.merge === true && unit.status === STATUS.blocked && unit.block?.hook?.kind === HOOK.dependency && unit.block.unlockedAt !== undefined) return mergeAgain(result, current, unit, at)
  const before = unit.status === STATUS.blocked && unit.block?.unlockedAt === undefined ? unit.block?.merge : undefined
  const { taskIds: named } = before?.hook === undefined ? {} : requestOf(current, unit.block)
  return named === undefined || unmergedFor(result, { ...unit, block: before }).some((id) => named.includes(id)) ? result : restored(result, task.id, unit.id, at)
}, next), withoutOldOrders(stored))

const filed = (doc, task, unit, need, at, newId, more = {}) => fileRequest(doc, task, {
  about: ABOUT.merge, ...need, ...(need.failure === undefined ? {} : { text: unit.block.reason }), ...(unit.id === task.id ? {} : { stepId: unit.id }), ...more,
}, ACCEPTANCE_TEXT.activity.asksMerge, at, newId).doc
/** Every such need asks its manager. */
export const askForMerges = (doc, at, newId) => doc.tasks.filter((task) => !isClosed(task)).reduce((next, task) => unitsOf(task).reduce((result, unit) => {
  const need = needOf(result, task, unit)
  const isAsked = need === undefined || openRequests(taskIn(result, task.id)).some((item) => isMerge(item) && unitIdOf(task, item) === unit.id && covers(item, need))
  return isAsked ? result : filed(result, taskIn(result, task.id), unit, need, at, newId)
}, next), doc)

/** Request `item` no session settled: the owner decides on a card. The block it stands for is kept on that card's (`merge`) and comes back with the answer. */
export function askOwnerToMerge(doc, task, item, { at, newId, language }) {
  const unit = unitOf(task, item.stepId)
  const copy = OWNER_CARD[language]
  const question = item.failure === undefined
    ? { question: copy.merge.waits(task.title, item.taskIds.map((id) => taskIn(doc, id).title)), options: copy.merge.waiting } : { question: copy.merge.failed(task.title), options: copy.merge.again }
  const block = { ...normalizeBlock(doc, task, { reason: copy.unanswered, hook: { kind: HOOK.feedback, question } }, at, newId), escalates: item.id, merge: unit.block }
  const marked = withExchange(doc, task.id, item.id, { state: EXCHANGE_STATE.escalated, blockId: block.id })
  return withActivity(handled(blockedUnit(marked, task.id, unit.id, block, at), task.id), task.id, ACTIVITY.exchange, EXCHANGE_TEXT.activity.escalated(item.id), at)
}
/** `doc` without the card about leaving out merge step `stepId`: the owner answered the one about the same merge. */
function unasked(doc, taskId, stepId) {
  const task = taskIn(doc, taskId)
  return unitOf(task, stepId).ask === undefined ? doc : withTask(doc, task, { ...task, procedure: withStep(task.procedure, stepId, ({ ask: _ask, ...step }) => step) })
}
/** The owner's answer to that card: its first option merges, its second goes on without; own words go to the manager, who settles it by them. */
export function mergeAnswered(doc, taskId, unitId, at, newId, { selected, custom }) {
  const asked = taskIn(doc, taskId)
  const { block } = unitOf(asked, unitId)
  const choice = block.hook.question.options.findIndex(({ label }) => label === selected[0])
  const answer = { by: EXCHANGE_BY.owner, selected: [...selected], ...(custom === undefined ? {} : { custom }), at }
  const settled = withExchange(doc, taskId, block.escalates, { state: EXCHANGE_STATE.answered, answer })
  const next = withActivity(unasked(restored(settled, taskId, unitId, at), taskId, unitId), taskId, ACTIVITY.owner, EXCHANGE_TEXT.activity.feedback, at)
  const task = taskIn(next, taskId)
  const unit = unitOf(task, unitId)
  const need = needOf(next, task, unit)
  if (need === undefined) return next
  const words = custom?.trim()
  if (words || choice < 0) return filed(next, task, unit, need, at, newId, { ownerWords: [...selected, ...(words ? [words] : [])].join('; ') })
  if (need.failure !== undefined) return choice > 0 ? withProcedure(next, task, answeredSkip(task.procedure, unit.id, { skips: true, at }), PROCEDURE.skippedText(unit), at) : mergeAgain(next, task, unit, at)
  // Only the work the card named: what was finished since is asked about by itself.
  const named = need.taskIds.filter((id) => requestOf(task, block).taskIds.includes(id))
  if (named.length === 0) return next
  if (choice > 0) return withoutMergeOf(next, task, at, named)
  // The board makes it (worktrees.js settle).
  return { ...next, worktrees: next.worktrees.map((entry) => (named.includes(entry.taskId) ? { ...entry, ordered: true } : entry)) }
}
