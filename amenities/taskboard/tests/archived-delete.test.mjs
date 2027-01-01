// The deletion of an archived Project (the owner, 2026-12-25: "deleting what is archived tells nobody"; requirement only): its old tasks in
// Default Project are the page's alone, not the tools'. Level: the real board row over ./project-archive/world.mjs (ROOT > OWN > CHILD, SIB
// beside OWN). Techniques: decision table (what was archived x what is deleted; each tool, against a task that never was), state transition (deleted, reopened).
import assert from 'node:assert/strict'
import test from 'node:test'
import { TB2A, evaluateContexts } from './tb2a/world.mjs'
import { P, T1, accepted, json, refused, withWords } from './ps1-worker/world.mjs'
import { shown } from './ps1-worker/unstarted.mjs'
import { archiveWorld, bothAnswers, leftBy150, natively, removed } from './project-archive/world.mjs'

const { read: READ, projectSearch: SEARCH, update: UPDATE, append: APPEND, task: TASK, attach: ATTACH, detach: DETACH, step: STEP, watch: WATCH } = TB2A.tool
const S = TB2A.status
const route = '/api/fishball-taskboard/board'
const page = async (w) => (await w.state.routes.get('GET ' + route)(new Request('http://localhost' + route))).json()
const read = async (w, args = {}) => accepted(await w.manage(P.default, READ, args))
const OLD = Object.freeze([T1.own, T1.own2, T1.done, T1.dropped, T1.child])
const listed = (tasks) => OLD.filter((id) => tasks.some((task) => task.id === id))
const lanes = (w) => json(w.io.project.map((r) => r.key))
for (const [who, id] of [['the archived Project', P.own], ['a sub-Project archived with it', P.child]]) {
  test('DELETE-ARCHIVED-DT-01 the owner deletes ' + who + ': no session is told, its tasks do not come up in Default Project for main\'s tools, and the page shows them there', async (t) => {
    const w = await archiveWorld(t)
    await leftBy150(w, P.own)
    const before = lanes(w)
    await removed(w, id)
    assert.equal(lanes(w), before, 'no new notice')
    const board = await read(w)
    assert.deepEqual([listed(board.tasks), board.home.dropped, board.home.done], [[], 0, 0])
    const kept = (await page(w)).tasks.filter((task) => task.project_id === P.default)
    assert.deepEqual(listed(kept), id === P.own ? OLD : [T1.child])
    const later = await w.restarted()
    assert.deepEqual([listed((await read(later)).tasks), lanes(later).includes(id)], [[], false], 'after a restart')
  })
}
/** Each tool that takes a task, by its id. */
const BY_ID = Object.freeze({
  note: (id) => [UPDATE, { id, note: 'fbtest' }], move: (id) => [UPDATE, { id, project_id: P.sib }], drop: (id) => [UPDATE, { id, status: 'dropped' }], append: (id) => [APPEND, { id, text: 'fbtest' }],
  start: (taskId) => [TASK, { action: 'start', taskId }], attach: (taskId) => [ATTACH, { taskId, sessionId: 'session-fbtest' }], detach: (taskId) => [DETACH, { taskId, bindingId: 'b_fbtest' }],
  step: (taskId) => [STEP, { taskId, stepId: 's_fbtest', action: 'done' }], watch: (id) => [WATCH, { action: 'pause', id }],
  wait: (taskId) => [UPDATE, { id: T1.def, status: 'blocked', block: { reason: 'fbtest wait', hook: { kind: 'dependency', taskId } } }],
})
test('DELETE-ARCHIVED-DT-02 such a task by its id: every tool answers as for one that never was, the read silently leaves it out; no search or snapshot of main or a Project names it', async (t) => {
  const w = await archiveWorld(t, { member: (instance) => ({ ...instance, projectSessions: { ...instance.projectSessions, conversation: async () => [] } }) })
  await leftBy150(w, P.own)
  await removed(w, P.own)
  const [out, never] = await bothAnswers(({ task }) => w.manage(P.default, READ, { taskIds: [task, T1.def] }))
  assert.deepEqual([accepted(out).tasks.map(({ id }) => id), out], [[T1.def], never])
  const before = w.frozen()
  for (const [what, args] of Object.entries(BY_ID)) {
    const [old, unknown] = await bothAnswers(({ task }) => w.manage(P.default, ...args(task)))
    refused(unknown, unknown.code, undefined, what)
    assert.deepEqual(old, unknown, what)
  }
  assert.equal(w.frozen(), before, 'nothing written or sent')
  const titles = (await page(w)).tasks.filter((task) => [T1.own, T1.def].includes(task.id)).map((task) => [task.id, task.title])
  const hits = await Promise.all(titles.map(async ([id, q]) => [id, accepted(await w.manage(P.sib, SEARCH, { q, projectId: P.default })).total > 0]))
  assert.deepEqual(Object.fromEntries(hits), { [T1.own]: false, [T1.def]: true })
  for (const session of [P.default, P.sib]) assert.equal(evaluateContexts(await w.infoOf(session)).some(({ text }) => text.includes(T1.own)), false)
})
test('DELETE-ARCHIVED-ST-01 the owner reopens such a task: it is an ordinary task of Default Project again, for main too', async (t) => {
  const w = await archiveWorld(t)
  await natively(w, P.own, true)
  await removed(w, P.own)
  accepted(await w.ownerPost('/api/fishball-taskboard/reopen', { taskId: T1.own, expectedVersion: w.task(T1.own).version, instruction: 'fbtest go on' }))
  assert.deepEqual([w.task(T1.own).status, listed((await read(w)).tasks)], [S.inProgress, [T1.own]])
  accepted(await w.manage(P.default, UPDATE, { id: T1.own, note: 'fbtest on' }))
})
test('DELETE-OPEN-DT-01 a Project deleted while it is not archived is told as before; the tasks of a sub-Project archived earlier are left out of the notice and of the tools', async (t) => {
  const w = await archiveWorld(t)
  await natively(w, P.child, true)
  const before = w.managerLane(P.default).length
  await removed(w, P.own)
  const notices = w.managerLane(P.default).slice(before).map((r) => [r.wake, shown(w, r)])
  assert.deepEqual([notices.length, notices[0]?.[0]], [1, false], json(notices))
  assert.match(notices[0][1], /was deleted\. Its 4 task\(s\)/)
  assert.deepEqual([notices[0][1].includes(T1.own), notices[0][1].includes(T1.child)], [true, false])
  assert.deepEqual(listed((await read(w)).tasks), [T1.own, T1.own2, T1.done, T1.dropped])
})
test('DELETE-ARCHIVED-ST-02 a task elsewhere that waits for one of them hears that its wait is over: it would never go on else', async (t) => {
  const w = await archiveWorld(t)
  accepted(await w.manage(P.sib, UPDATE, { id: T1.sib, status: 'blocked', block: { reason: 'fbtest wait', hook: { kind: 'dependency', taskId: T1.own } } }))
  await natively(w, P.own, true)
  await removed(w, P.own)
  assert.equal(withWords(await w.taskTurn(T1.sib), 'Dependency status changed').length, 1)
})
