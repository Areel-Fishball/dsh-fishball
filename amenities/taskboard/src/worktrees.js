/**
 * The Git worktrees of the tasks' work sessions (fishball-core's DESIGN §47): one of a task in each repository on each target. The target makes
 * it with the first session that starts there; the board keeps which ones there are (`doc.worktrees`) and ends each once its task is closed
 * and the sessions are let go. Nothing is merged by that (the owner, 2027-01-01): finished work stays on its own branch, its entry marked
 * `unmerged`, until the task's manager orders the merge (`merge`) because the owner asked for it or another task waits for that work.
 *
 * An entry stays until the target has answered, so nothing is forgotten over a restart or while that DSH is away. Ending one
 * twice is harmless: the target answers that it is gone.
 */
import { HOST, NAMESPACE } from './constants/host.js'
import { ACTIVITY, WORKTREE } from './constants/presentation.js'
import { PROJECT } from './constants/projects.js'
import { SCHEDULE } from './constants/scheduling.js'
import { isClosed, STATUS } from './constants/statuses.js'
import { CODE } from './constants/transitions.js'
import { newId } from './board-context.js'
import { awaitedIds, isUnmerged, pendingHook } from './blocks.js'
import { isRecord, nonblank, refusal } from './input.js'
import { mergeStep } from './procedures.js'
import { serialQueue } from './store.js'
import { managerAddress, revisedUnit, unitsOf, withActivity, withNotice, withTask } from './tasks.js'

const entriesOf = (doc) => doc.worktrees ?? []
const same = (a, b) => a.taskId === b.taskId && a.targetId === b.targetId && a.repository === b.repository
/** `taskId`'s worktrees as its card shows them: where the work is, and once it is finished that it is `unmerged`, `into` the branch it came from. */
export const worktreesOf = (doc, taskId) => entriesOf(doc).filter((entry) => entry.taskId === taskId)
  .map(({ targetId, repository, branch, path, into, unmerged }) => ({ targetId, repository, branch, ...(path === undefined ? {} : { path }), ...(into === undefined ? {} : { into }), ...(unmerged === undefined ? {} : { unmerged }) }))
/** The finished tasks of Project `projectId` whose work is not merged, for its manager's live snapshot; the newest `WORKTREE.listed` of them. */
export function unmergedTasks(doc, projectId) {
  const tasks = doc.tasks.filter((task) => task.project_id === projectId && isUnmerged(doc, task)).toSorted((a, b) => b.updatedAt - a.updatedAt)
  const unmerged = tasks.slice(0, WORKTREE.listed).map((task) => {
    const waiting = waitingFor(doc, task.id)
    return { id: task.id, title: task.title, work: entriesOf(doc).filter((entry) => entry.taskId === task.id).map(({ branch, into }) => ({ branch, ...(into === undefined ? {} : { into }) })), ...(waiting.length === 0 ? {} : { waiting: waiting.map(({ id }) => id) }) }
  })
  return tasks.length === 0 ? {} : { unmerged, ...(tasks.length > unmerged.length ? { unmergedMore: tasks.length - unmerged.length } : {}) }
}

/** `doc` with the worktree a start's session works in (core's attach, `TaskWorktree`); anything else changes nothing. */
export function withWorktree(doc, { taskId, targetId, worktree }) {
  if (!isRecord(worktree) || !WORKTREE.fields.every((field) => nonblank(worktree[field]))) return doc
  const entry = { taskId, targetId, ...Object.fromEntries(WORKTREE.fields.map((field) => [field, worktree[field]])) }
  const known = entriesOf(doc).find((item) => same(item, entry))
  if (known !== undefined && known.unmerged === undefined) return doc
  // A reopened task works on in it, and its next close looks again.
  return { ...doc, worktrees: [...entriesOf(doc).filter((item) => item !== known), entry] }
}

const taskOf = (doc, entry) => doc.tasks.find((task) => task.id === entry.taskId)
/** Whether the task is closed and its close has let its sessions go; one the board no longer has is closed too. */
function isOver(doc, entry) {
  const task = taskOf(doc, entry)
  return (task === undefined || isClosed(task)) && ![doc.closing, ...(doc.closings ?? [])].some((journal) => journal?.taskId === entry.taskId)
}

/** Whether `unit` waits for `taskId`'s work (blocks.js dependencyMet). */
const waitsFor = (unit, taskId) => awaitedIds(pendingHook(unit)).includes(taskId) && pendingHook(unit).withoutMerge?.includes(taskId) !== true
const waitingFor = (doc, taskId) => doc.tasks.filter((task) => unitsOf(task).some((unit) => waitsFor(unit, taskId)))
const toManager = (doc, task, text) => withNotice(doc, { noticeId: newId(SCHEDULE.notice.close), taskIds: [], wake: true, text, ...managerAddress({ project_id: task.project_id ?? PROJECT.defaultId }) })

/**
 * `doc` after `entry`'s worktree ended with `answer`: on the task's card. Work that is not in its branch keeps the entry, as
 * `unmerged`. Unless the manager ordered this (`ordered`), it is told when something went wrong or files are in no branch.
 */
function ended(doc, entry, answer, at, { ordered = false } = {}) {
  const task = taskOf(doc, entry)
  const text = WORKTREE.ended(entry, answer)
  const isHeld = task?.status === STATUS.done && !WORKTREE.settled.includes(answer.state)
  const { path: _path, into: _into, ...rest } = entry
  // A refusal tells nothing new of where the work is.
  const where = answer.state === WORKTREE.failed ? entry : { ...rest, ...(answer.path === undefined ? {} : { path: answer.path }), ...(answer.into === undefined ? {} : { into: answer.into }) }
  const held = { ...where, unmerged: true }
  const isMerging = task !== undefined && mergeStep(task) !== undefined
  // A task reopened meanwhile goes on in a worktree of that name, which ends with it the next time.
  const next = isOver(doc, entry) || isMerging ? { ...doc, worktrees: entriesOf(doc).flatMap((item) => (!same(item, entry) ? [item] : isHeld ? [held] : isMerging && !WORKTREE.settled.includes(answer.state) ? [where] : [])) } : doc
  if (task === undefined) return next
  const noted = text === undefined ? next : withActivity(next, task.id, ACTIVITY.worktree, text, at)
  if (ordered) return noted
  const isWrong = isHeld && (answer.reason !== undefined || answer.state === WORKTREE.failed)
  const told = isWrong ? WORKTREE.notice(task, entry, text) : WORKTREE.leftNotice(task, entry, answer)
  return told === undefined ? noted : toManager(noted, task, told)
}

/** The unmerged tasks some other waits for whose manager was not told of that one yet. */
const untold = (doc) => doc.tasks.flatMap((task) => {
  const entries = isUnmerged(doc, task) ? entriesOf(doc).filter((entry) => entry.taskId === task.id) : []
  if (entries.length === 0 || !entries.every(({ unmerged }) => unmerged === true)) return []
  const waiting = waitingFor(doc, task.id)
  return waiting.some(({ id }) => entries[0].told?.includes(id) !== true) ? [{ task, entries, waiting }] : []
})
/** `doc` with each such manager woken once: it merges the work, or says that it is not needed. */
const tellWaiting = (doc) => untold(doc).reduce((next, { task, entries, waiting }) => toManager(
  { ...next, worktrees: entriesOf(next).map((entry) => (entry.taskId === task.id ? { ...entry, told: waiting.map(({ id }) => id) } : entry)) },
  task, WORKTREE.waitingNotice(task, entries, waiting)), doc)

/** The manager of waiting `task` says that it does not need the code of what it waits for: finished work no longer has to be merged first. */
export function waitWithoutMerge(doc, task, _args, at) {
  const unmerged = (unit) => awaitedIds(pendingHook(unit)).filter((id) => waitsFor(unit, id) && isUnmerged(doc, doc.tasks.find((item) => item.id === id)))
  const units = unitsOf(task).filter((unit) => unmerged(unit).length > 0)
  if (units.length === 0) throw refusal(CODE.notAllowed, 'taskId', undefined, { hint: WORKTREE.hint.noWait })
  const next = units.reduce((result, { id }) => {
    const current = result.tasks.find((item) => item.id === task.id)
    const unit = unitsOf(current).find((item) => item.id === id)
    const { hook } = unit.block
    return withTask(result, current, revisedUnit(current, unit, { block: { ...unit.block, hook: { ...hook, withoutMerge: [...(hook.withoutMerge ?? []), ...unmerged(unit)] } } }, at))
  }, doc)
  return { doc: withActivity(next, task.id, ACTIVITY.worktree, WORKTREE.without, at) }
}

/**
 * @param deps.instance - `() => fishballInstance | undefined`
 * @returns `{settle(), merge(taskId), mergeStep(taskId)}`: `settle` ends what can be ended now and tells who has to merge. Called whenever the board or its
 * targets changed; it never rejects. `merge`: a manager's order for its finished task, answering what became of each worktree.
 */
export function createWorktrees({ board, store, instance, now }) {
  const enqueue = serialQueue()
  /** How often an entry's target failed without an answer; over `WORKTREE.attempts`, the owner looks after it. */
  const failures = new Map()
  let waiting = false
  /** Null once the board is unloaded. */
  let retry

  const targetOf = (entry) => instance()?.ui?.targets?.list?.()?.targets?.find(({ targetId, state }) => targetId === entry.targetId && state === HOST.targetConnected)
  /** An unmerged one is ended already, and is asked about again only when its task is dropped after all or gone from the board. */
  const isDue = (entry) => isOver(store.read(), entry) && targetOf(entry) !== undefined && (entry.unmerged !== true || taskOf(store.read(), entry)?.status !== STATUS.done)
  const due = () => entriesOf(store.read()).filter(isDue)

  async function end(entry, { merge = false, ordered = false } = {}) {
    const task = taskOf(store.read(), entry)
    const { targetId, endpointEpoch } = targetOf(entry)
    let answer
    try {
      answer = await instance().bridge(NAMESPACE, [HOST.worktreeClose], { targetId, endpointEpoch })
        .call(HOST.worktreeClose, { repository: entry.repository, worktree: entry.name, merge, message: task?.title ?? entry.name })
    } catch { answer = undefined }
    if (answer?.ok !== true && merge) {
      if (answer?.code !== WORKTREE.refused) return { state: WORKTREE.unanswered }
      answer = { state: WORKTREE.failed, detail: answer.message }
    } else if (answer?.ok !== true) {
      // No answer is no outcome: it is asked again when something changes. A refusal with a reason is one.
      const key = JSON.stringify([entry.taskId, entry.targetId, entry.repository])
      const count = (failures.get(key) ?? 0) + 1
      failures.set(key, count)
      if (answer?.code !== WORKTREE.refused && count < WORKTREE.attempts) {
        // A task may wait for this work, and nothing else need ever change.
        if (retry !== null) {
          clearTimeout(retry)
          retry = setTimeout(settle, WORKTREE.retryMs)
          retry.unref?.()
        }
        return undefined
      }
      failures.delete(key)
      answer = { state: WORKTREE.failed, detail: answer?.message }
    }
    await board.change((doc) => ({ doc: ended(doc, entry, answer, now(), { ordered }) }))
    return answer
  }

  function settle() {
    if (waiting || !board.canWrite() || (due().length === 0 && untold(store.read()).length === 0)) return
    waiting = true
    void enqueue(async () => {
      waiting = false
      for (const entry of due()) if (isDue(entry)) await end(entry)
      if (untold(store.read()).length > 0) await board.change((doc) => ({ doc: tellWaiting(doc) }))
    }).catch(() => {})
  }

  const merge = (taskId) => enqueue(async () => {
    const mine = () => entriesOf(store.read()).filter((entry) => entry.taskId === taskId)
    const entries = mine()
    if (entries.length === 0) throw refusal(CODE.notAllowed, 'taskId', undefined, { hint: WORKTREE.hint.nothing })
    const results = []
    for (const given of entries) {
      const entry = mine().find((item) => same(item, given))
      if (entry === undefined || !isOver(store.read(), entry)) throw refusal(CODE.unavailable, 'taskId', undefined, { hint: WORKTREE.hint.closing })
      const answer = targetOf(entry) === undefined ? { state: WORKTREE.away } : await end(entry, { merge: true, ordered: true })
      results.push({ repository: entry.repository, branch: entry.branch, ...(answer.into === undefined ? {} : { into: answer.into }), merged: WORKTREE.settled.includes(answer.state), text: WORKTREE.mergeText(entry, answer) })
    }
    return results
  })

  /** The merge step of an accepted task (after-acceptance.js): each worktree's `{state, merged, text}`, none when the task has none. */
  const mergeOpen = (taskId) => enqueue(async () => {
    const results = []
    for (const entry of entriesOf(store.read()).filter((item) => item.taskId === taskId)) {
      const answer = targetOf(entry) === undefined ? { state: WORKTREE.away } : await end(entry, { merge: true })
      results.push({ state: answer.state, merged: WORKTREE.settled.includes(answer.state), text: WORKTREE.ended(entry, answer) ?? WORKTREE.mergeText(entry, answer) })
    }
    return results
  })

  return Object.freeze({ settle, merge, mergeStep: mergeOpen, dispose() { clearTimeout(retry); retry = null } })
}
