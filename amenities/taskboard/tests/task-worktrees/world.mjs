/**
 * The world of the task-worktrees*.test.mjs files (fishball-core's DESIGN §47): ../ps1-worker/world.mjs with a target that answers
 * worktree_close. Test data is marked as such; expected values come from the requirements.
 */
import assert from 'node:assert/strict'
import { TB2A, evaluateContexts } from '../tb2a/world.mjs'
import { P, T1, TARGET, W1, accepted, clone, fixture, json, procedureTask, world } from '../ps1-worker/world.mjs'
import { stepWorld } from '../steps/world.mjs'

export const S = TB2A.status
export const CLOSE = 'worktree_close'
export const REPO = '/fbtest/repo'
export const OTHER_REPO = '/fbtest/other'
/** The actions of taskboard_task on finished work and on a task that waits for it. */
export const MERGE = 'merge'
export const WITHOUT = 'go_without_merge'
export const MERGED = Object.freeze({ ok: true, state: 'merged', into: 'main' })
/** How long until a merge that got no answer is asked for again. */
export const APART_MS = 30_000
const ROUTE = Object.freeze({ approve: '/api/fishball-taskboard/approve', reopen: '/api/fishball-taskboard/reopen' })

export const branchOf = (taskId) => 'fishball/' + taskId
/** What a start's answer tells of the task's worktree, as core's attach passes it. */
export const made = (taskId, repository = REPO) => ({ name: taskId, repository, branch: branchOf(taskId), path: `${repository}/.agents/worktrees/${taskId}` })
export const entry = (taskId, repository) => ({ taskId, targetId: TARGET.targetId, ...made(taskId, repository) })
/** The target's answer that the work is not in the branch it came from; `reason`: why a merge did not go through, none when none was asked for. */
export const kept = (reason, more = {}) => ({ ok: true, state: 'kept', into: 'main', ...(reason === undefined ? {} : { reason }), ...more })
/** The entry of finished work that is on its own branch only; no path once the folder is gone. */
export const unmerged = (taskId, { repository, path, into = 'main' } = {}) => {
  const { path: _path, ...rest } = entry(taskId, repository)
  return { ...rest, ...(path === undefined ? {} : { path }), into, unmerged: true }
}

/** What the board keeps of the worktrees, without its own note of whom it told. */
export const entries = (w) => (w.doc().worktrees ?? []).map(({ told: _told, ...rest }) => rest)
export const card = async (w, id, manager = P.own) => accepted(await w.manage(manager, W1.read, { taskIds: [id] })).tasks.find((task) => task.id === id)
export const activity = (w, id) => (w.doc().activity[id] ?? []).map(({ text }) => text)
export const drop = async (w, id, manager = P.own) => accepted(await w.manage(manager, W1.update, { id, status: S.dropped }), 'drop')
/** The manager files the task's result for the owner, who presses Accept. */
export async function accept(w, id, manager = P.own) {
  accepted(await w.manage(manager, W1.update, { id, status: S.awaitingReview, review: { whatToReview: 'fbtest what', howToVerify: 'fbtest how' } }), 'review')
  const { version, review } = w.task(id)
  return accepted(await w.ownerPost(ROUTE.approve, { taskId: id, expectedVersion: version, reviewId: review.id }), 'approve')
}
export const reopen = async (w, id) => accepted(await w.ownerPost(ROUTE.reopen, { taskId: id, expectedVersion: w.task(id).version, instruction: 'fbtest go on' }), 'reopen')
/** The waking records `projectId`'s manager gets in its next turns that name a repository or a task's branch, as it reads them. */
export const notices = async (w, projectId) => [...await w.projectTurn(projectId), ...await w.projectTurn(projectId)].filter(({ wake, text }) => wake && [REPO, 'fishball/'].some((words) => text.includes(words)))
/** The data of the live snapshot `manager`'s next model request gets. */
export async function snapshot(w, manager) {
  const { text } = evaluateContexts(await w.infoOf(manager)).find((item) => /^(?:Project|Task) Board snapshot/.test(item.text)) ?? { text: '{}' }
  return JSON.parse(text.slice(text.indexOf('{')))
}

/** A board whose target answers worktree_close with `plan.answer(payload)` and holds a session_release while `plan.release` is unsettled. */
export async function board(t, { doc = fixture({ led: [T1.own, T1.own2, T1.sib, T1.def] }), answer = () => kept(), ...options } = {}) {
  const plan = { answer, release: undefined }
  const closes = []
  const member = (instance) => ({
    ...instance,
    bridge: (namespace, operations, target) => {
      const client = instance.bridge(namespace, operations, target)
      return {
        ...client,
        async call(name, payload) {
          if (name === 'session_release') await plan.release
          // Counted by the world's own client, which throws while the target is away.
          const plain = await client.call(name, payload)
          if (name !== CLOSE) return plain
          closes.push({ operations, target: clone(target), payload: clone(payload) })
          return plan.answer(payload)
        },
      }
    },
  })
  return Object.assign(await world(t, { ...options, doc, member }), { plan, closes })
}
/**
 * The same board on ../steps/world.mjs, whose target takes the board's own starts: for the tasks that run a procedure (DESIGN §53). Each start works in
 * the worktree `plan.tree(taskId)` gives, the task's own at first; undefined: in none.
 */
export async function drivenBoard(t, { doc = fixture({ led: [T1.own, T1.own2, T1.sib, T1.def] }), answer = () => kept(), tree = (taskId) => made(taskId), ...options } = {}) {
  const plan = { answer, tree }
  const closes = []
  const trees = (payload, handle) => { closes.push({ ...handle, payload: clone(payload) }); return plan.answer(payload) }
  return Object.assign(await stepWorld(t, { ...options, doc, trees, tree: (taskId) => plan.tree(taskId) }), { plan, closes })
}
let sessions = 0
/** A task with a worker session in its worktree. */
export async function working(w, taskId, { session = 'session-fbtest-tree-' + ++sessions, worktree = made(taskId) } = {}) {
  await w.worker(taskId, session, 'idle', { worktree })
  return session
}
/** Everything that is on its way has come. */
export async function quiet(w) { await w.settle(12); await w.observe() }
/** `taskId` done by the owner's acceptance, its worktree ended; its work is unmerged unless the plan answers otherwise. */
export async function finished(w, taskId, manager = P.own) {
  await working(w, taskId)
  await accept(w, taskId, manager)
  await quiet(w)
  assert.equal(w.task(taskId).status, S.done, 'precondition: ' + json(w.task(taskId)))
}
/** `taskId` waits for `taskIds`, as its manager has it. */
export const waits = (w, taskId, taskIds, manager = P.own) => w.act(manager, 'block', { taskId, taskIds, reason: 'fbtest needs their code' })
export const isWaiting = (unit) => unit.status === S.blocked && unit.block.unlockedAt === undefined
export const order = (w, taskId, manager = P.own) => w.act(manager, MERGE, { taskId })
export const without = (w, taskId, manager = P.own) => w.act(manager, WITHOUT, { taskId })
/** What is waiting: a task of the same Project, a step of one, or a task of another Project, by its manager. */
export const WAITERS = Object.freeze({
  'a task': async (w) => { accepted(await waits(w, T1.own2, [T1.own])); return { id: T1.own2, manager: P.own, unit: () => w.task(T1.own2) } },
  'a step': async (w) => {
    const { id, left } = await procedureTask(w)
    accepted(await w.act(P.own, 'block', { taskId: id, stepId: left, taskIds: [T1.own], reason: 'fbtest needs its code' }))
    return { id, manager: P.own, unit: () => w.task(id).procedure.stages[0].steps[0] }
  },
  'another Project\'s task': async (w) => { accepted(await waits(w, T1.sib, [T1.own], P.sib)); return { id: T1.sib, manager: P.sib, unit: () => w.task(T1.sib) } },
})

/** Timers of `APART_MS` run, and the clock moves on by as much, when a case says so. */
export function holdTimers(t) {
  const [real, now] = [globalThis.setTimeout, Date.now]
  const held = []
  let passed = 0
  Date.now = () => now() + passed
  globalThis.setTimeout = Object.assign((fn, ms, ...args) => {
    if (ms !== APART_MS) return real(fn, ms, ...args)
    const timer = real(() => {}, 0)
    held.push(() => fn(...args))
    return timer
  }, real)
  t.after(() => { globalThis.setTimeout = real; Date.now = now })
  return { async pass() { passed += APART_MS; for (const run of held.splice(0)) run(); await new Promise((resolve) => real(resolve, 100)) } }
}

/** How a turn of a manager ends that settles nothing; the last three fail, as core reports it: its records read, or dropped before or after the turn's end. */
export const TURNS = Object.freeze(['completed', 'read, then failed', 'failed before it read', 'failed before it read, its end told first'])
const laneOf = (projectId) => (record) => record.delivery.projectId === projectId
/** `projectId`'s manager reads what waits for it, and its turn goes on. */
export async function reads(w, projectId) {
  for (const record of w.deliverable(w.io.project, laneOf(projectId))) {
    record.handed = 'admitted'
    await w.io.view().settle(record, 'admitted')
  }
}
/** One turn of `projectId`'s manager that ends as `how`, one of TURNS, says. */
export async function turnOf(w, projectId, how = TURNS[0]) {
  if (how === TURNS[0]) return w.projectTurn(projectId)
  const taken = w.deliverable(w.io.project, laneOf(projectId))
  const cut = () => w.projectTurn(projectId, W1.outcome.interrupted)
  if (how === TURNS[1]) { await reads(w, projectId); await cut() }
  if (how === TURNS[2]) { await w.drop(taken, { failed: true }); await cut() }
  if (how === TURNS[3]) {
    for (const record of taken) record.handed = 'dismissed'
    await cut()
    await w.drop(taken, { failed: true })
  }
}
