/**
 * The Git worktrees of the tasks' work sessions (fishball-core's DESIGN §47): one of a task in each repository on each target. The target makes
 * it with the first session that starts there; the board keeps which ones there are (`doc.worktrees`) and ends each once its task is closed
 * and the sessions are let go. Nothing is merged by that (the owner, 2027-01-01): finished work stays on its own branch, its entry marked
 * `unmerged`, until somebody orders the merge because the owner asked for it or another task waits for that work (merge-requests.js):
 * a manager (`merge`), or the owner on a card (`ordered` on the entry).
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
import { managerAddress, unitsOf, withActivity, withNotice } from './tasks.js'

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
  const { ordered: _done, ...known } = entry
  const isHeld = task?.status === STATUS.done && !WORKTREE.settled.includes(answer.state)
  const { path: _path, into: _into, ...rest } = known
  // A refusal tells nothing new of where the work is.
  const where = answer.state === WORKTREE.failed ? known : { ...rest, ...(answer.path === undefined ? {} : { path: answer.path }), ...(answer.into === undefined ? {} : { into: answer.into }) }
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

/**
 * @param deps.instance - `() => fishballInstance | undefined`
 * @returns `{settle(), merge(taskId), mergeStep(taskId)}`: `settle` ends what can be ended now and makes the merges the owner ordered. Called whenever the board or its
 * targets changed; it never rejects. `merge`: a manager's order for its finished task, answering what became of each worktree.
 */
export function createWorktrees({ board, store, instance, now }) {
  const enqueue = serialQueue()
  /** How often an entry's target failed without an answer; over `WORKTREE.attempts`, the owner looks after it. */
  const failures = new Map()
  /** Until when a merge the owner ordered is not asked about again, its target having given no answer. */
  const pauses = new Map()
  let waiting = false
  /** Null once the board is unloaded. */
  let retry

  const keyOf = (entry) => JSON.stringify([entry.taskId, entry.targetId, entry.repository])
  const targetOf = (entry) => instance()?.ui?.targets?.list?.()?.targets?.find(({ targetId, state }) => targetId === entry.targetId && state === HOST.targetConnected)
  /** An unmerged one is ended already, and is asked about again only when its merge is ordered, or its task is dropped after all or gone from the board. */
  const isDue = (entry) => !(pauses.get(keyOf(entry)) > now()) && isOver(store.read(), entry) && targetOf(entry) !== undefined && (entry.unmerged !== true || entry.ordered === true || taskOf(store.read(), entry)?.status !== STATUS.done)
  const due = () => entriesOf(store.read()).filter(isDue)

  /** Whether `entry`, whose target gave no answer, is asked about again soon: a task may wait for this work, and nothing else need ever change. */
  function isTriedAgain(entry) {
    const count = (failures.get(keyOf(entry)) ?? 0) + 1
    failures.set(keyOf(entry), count)
    if (count >= WORKTREE.attempts) return false
    if (retry !== null) {
      clearTimeout(retry)
      retry = setTimeout(settle, WORKTREE.retryMs)
      retry.unref?.()
    }
    return true
  }
  /** The merge the owner ordered on a card. Given up without an answer, or not made, its manager is asked about it again. */
  async function mergeOrdered(entry) {
    const { state } = await end(entry, { merge: true, ordered: true })
    if (state === WORKTREE.unanswered && isTriedAgain(entry)) { pauses.set(keyOf(entry), now() + WORKTREE.retryMs); return }
    failures.delete(keyOf(entry))
    if (state === WORKTREE.unanswered) await board.write((doc) => ({ doc: { ...doc, worktrees: entriesOf(doc).map((item) => { const { ordered: _given, ...rest } = item; return same(item, entry) ? rest : item }) } }))
  }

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
      if (answer?.code !== WORKTREE.refused && isTriedAgain(entry)) return undefined
      failures.delete(keyOf(entry))
      answer = { state: WORKTREE.failed, detail: answer?.message }
    }
    await board.write((doc) => ({ doc: ended(doc, entry, answer, now(), { ordered }) }))
    return answer
  }

  function settle() {
    if (waiting || !board.canWrite() || due().length === 0) return
    waiting = true
    void enqueue(async () => {
      waiting = false
      for (const given of due()) {
        const entry = entriesOf(store.read()).find((item) => same(item, given))
        if (entry !== undefined && isDue(entry)) await (entry.ordered === true && taskOf(store.read(), entry)?.status === STATUS.done ? mergeOrdered(entry) : end(entry))
      }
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
