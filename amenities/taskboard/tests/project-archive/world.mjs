/**
 * What the suites on archived Projects share (../project-archive-any.test.mjs, ../archived-*.test.mjs, ../archive-told.test.mjs, ...):
 * the real board row over ../ps1-worker/world.mjs (ROOT > OWN > CHILD, SIB beside OWN, every task with a session of its own) on a
 * board file, so that it can stop and start again while DSH keeps what is archived. Calls and readers only; expectations are in
 * the suites.
 * The page and the parent's session archive only what has no open task (the owner, 2027-01-01): `archive` over a `finished` board.
 * Open tasks get into the archive in two other ways: `natively` (DSH's own sidebar, one Project) and `leftBy150` (a stored board).
 */
import assert from 'node:assert/strict'
import { P, T1, accepted, fixture, json, world } from '../ps1-worker/world.mjs'
import { TB2A, pid, tid } from '../tb2a/world.mjs'
import { project, shown } from '../ps1-worker/unstarted.mjs'
import { storedBoard } from '../script-watch/world.mjs'
import { PROJECT } from '../system/constants/projects.mjs'

export const ROUTE = Object.freeze({ archive: PROJECT.routes.archive, unarchive: PROJECT.routes.unarchive, remove: PROJECT.route, sendBack: '/api/fishball-taskboard/send-back' })
export const LED = Object.freeze([T1.own, T1.own2, T1.sib, T1.child, T1.def])
/** The open tasks of OWN and of CHILD below it. */
export const BRANCH = Object.freeze([T1.own, T1.own2, T1.child])
/** The board with `tasks` done, so that their Projects can be archived on the page; by default nothing of OWN and CHILD is open. */
export const finished = (tasks = BRANCH) => fixture({ led: LED, patch: Object.fromEntries(tasks.map((id) => [id, { status: TB2A.status.done, closedAt: 1 }])) })
/** OWN, CHILD below it and a task of OWN, by every name a tool takes; and names of the same shape that no board ever had. */
export const HIDDEN = Object.freeze({ id: P.own, path: 'fbtest ps1w Root/fbtest ps1w Own', childId: P.child, childPath: 'fbtest ps1w Root/fbtest ps1w Own/fbtest ps1w Child', task: T1.own })
export const NEVER = Object.freeze({ id: pid(998), path: 'fbtest ps1w Root/fbtest ps1w Never', childId: pid(999), childPath: 'fbtest ps1w Root/fbtest ps1w Never/fbtest ps1w Child', task: tid(999) })
/** What `call(names)` answers for `hidden` and then for NEVER, each side's own names alike and the clock left out. */
export async function bothAnswers(call, hidden = HIDDEN) {
  const of = async (names) => {
    const { now: _now, __error: _stack, ...out } = await call(names)
    return JSON.parse(Object.keys(NEVER).sort((a, b) => NEVER[b].length - NEVER[a].length).reduce((text, key) => text.replaceAll(names[key], '<' + key + '>'), json(out)))
  }
  return [await of(hidden), await of(NEVER)]
}

/** options: `disk` (an earlier board's), `led` (the tasks with a session), and those of ../ps1-worker/world.mjs. */
export async function archiveWorld(t, { led = LED, doc = fixture({ led }), disk = storedBoard(t, doc), archived = [], ...options } = {}) {
  const w = await world(t, { disk, archived, ...options })
  await w.settle(12)
  return Object.assign(w, {
    disk,
    session: (id) => project(w, id).projectSessionId,
    archived: (id) => w.state.archivedProjects.has(project(w, id).projectSessionId),
    byOwner: (projectId) => w.ownerPost(ROUTE.archive, { projectId }),
    async restore(projectId, more = {}) { const out = await w.ownerPost(ROUTE.unarchive, { projectId, ...more }); await w.settle(12); return out },
    requests: (kind) => w.projectCalls[kind].map((call) => call.request),
    stops: () => ({ tasks: w.io.stopActivity.map((call) => call.taskId), workers: w.bridgeCalls.filter((call) => call.method === 'session_stop').map((call) => call.payload.sessionId) }),
    standing: (id) => w.port().taskStanding(id)?.stopped === true,
    /** The board stops and starts again; DSH kept its archive. */
    async restarted() { w.stopRow(); await w.settle(2); return archiveWorld(t, { disk, archived: [...w.state.archivedProjects], ...options }) },
  })
}
/** DSH's own archive of Project `id`'s session, past the board (`archived` false: its restore, announced before it is one). */
export async function natively(w, id, archived) {
  const sessionId = w.session(id)
  if (archived) w.state.archivedProjects.add(sessionId)
  w.hostEmit(archived ? 'workspace/session-archived' : 'workspace/session-unarchiving', { sessionId })
  if (!archived) w.state.archivedProjects.delete(sessionId)
  await w.settle(12)
}
/**
 * Project `id` as an archive of 1.5.0 left it: that version took along what was open and every active Project below, marked them on
 * the board and stopped their work. Written past the board, which does nothing about it. `running`: the Projects whose session was in
 * a turn; `busy`: the same of tasks; `cut`: the tasks whose session's turn ends with it.
 */
export async function leftBy150(w, id, { running = [], busy = [], cut = busy } = {}) {
  const below = (parent) => w.doc().projects.filter((item) => item.parent_project_id === parent).flatMap((item) => [item.id, ...below(item.id)])
  // A start that failed before it had a session left none to archive.
  const bound = (each) => !['reserved', 'failed'].includes(project(w, each).projectHandoff.state)
  const taken = [id, ...below(id).filter((each) => !w.archived(each) && bound(each))]
  const inside = new Set(w.doc().tasks.filter((task) => taken.includes(task.project_id)).map((task) => task.id))
  w.seed((doc) => {
    for (const item of doc.projects.filter((each) => taken.includes(each.id))) {
      const cutTasks = doc.tasks.filter((task) => task.project_id === item.id && busy.includes(task.id)).map((task) => task.id)
      Object.assign(item, item.id === id ? {} : { archivedWith: id }, running.includes(item.id) ? { cut: true } : {}, cutTasks.length > 0 ? { cutTasks } : {})
    }
  })
  w.disk.write(w.doc())
  for (const each of taken) w.state.archivedProjects.add(w.session(each))
  for (const binding of w.doc().bindings.filter((each) => inside.has(each.taskId) && each.endedAt === null)) w.io.workers.set(binding.sessionId, 'idle')
  await w.observe()
  for (const each of running) await w.projectTurn(each, 'interrupted')
  for (const each of cut) await w.taskTurn(each, 'interrupted')
  await w.settle(12)
}
/**
 * The owner archives `id` on the page (`by`: another way), and core ends the turn its archive cut in each of `running` Projects' sessions and `cut`
 * tasks' sessions; `busy`: the tasks whose session DSH shows in a turn when the archive comes.
 */
export async function archive(w, id, { running = [], cut = [], busy = [], by = async () => accepted(await w.byOwner(id), 'archive') } = {}) {
  for (const each of running) w.runningProject(each)
  for (const each of busy) w.state.runningSessions.add(w.sessionOf(each))
  const out = await by()
  for (const each of busy) w.state.runningSessions.delete(w.sessionOf(each))
  for (const each of running) { w.runningProject(each, false); await w.projectTurn(each, 'interrupted') }
  for (const each of cut) await w.taskTurn(each, 'interrupted')
  await w.settle(12)
  return out
}
const RESTORED = [/archived/i, /restored/i]
/** The waking messages on a task's own lane that tell it of the restore. */
export const restores = (w, taskId) => w.laneOf(taskId).filter((r) => r.wake && RESTORED.every((words) => words.test(shown(w, r))))
/** What would wake the session of `taskId` now, by the board's own view of its lane (core's hold of a stopped one aside). */
export const current = (w, taskId) => w.laneOf(taskId).filter((r) => r.wake && r.handed === null && !w.io.view().isObsolete(r) && w.io.view().isCurrent(r))
/** The waking records about a Project itself, not one of its tasks, on the lane of `projectId`'s session (main's for Default). */
export const aboutProject = (w, projectId) => w.managerLane(projectId).filter((r) => r.wake && r.delivery.taskId === null)
export async function removed(w, id) {
  const { preview } = accepted(await w.ownerPost(ROUTE.remove, { id }), 'preview')
  accepted(await w.ownerPost(ROUTE.remove, { id, confirm_token: preview.confirm_token }), 'delete')
  await w.settle(12)
  assert.equal(project(w, id), undefined, 'precondition: deleted: ' + json(w.doc().projects.map((item) => item.id)))
}
