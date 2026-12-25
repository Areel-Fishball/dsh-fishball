// The deletion of an archived Project (the owner, 2026-12-25: "deleting what is archived tells nobody"; requirement only): its old tasks in
// Default Project are the page's alone, not the tools'. Level: the real board row over ./project-archive/world.mjs (ROOT > OWN > CHILD, SIB
// beside OWN). Techniques: decision table (what was archived x what is deleted; each tool), state transition (deleted, reopened).
import assert from 'node:assert/strict'
import test from 'node:test'
import { TB2A, evaluateContexts } from './tb2a/world.mjs'
import { P, T1, accepted, json, refused, withWords } from './ps1-worker/world.mjs'
import { shown } from './ps1-worker/unstarted.mjs'
import { archive, archiveWorld, removed } from './project-archive/world.mjs'

const { read: READ, projectSearch: SEARCH, update: UPDATE, append: APPEND } = TB2A.tool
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
    await archive(w, P.own)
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
test('DELETE-ARCHIVED-DT-02 such a task by its id: not found for every tool, with the hint; `archived: true` shows it; no search or snapshot of main or a Project names it', async (t) => {
  const w = await archiveWorld(t, { member: (instance) => ({ ...instance, projectSessions: { ...instance.projectSessions, conversation: async () => [] } }) })
  await archive(w, P.own)
  await removed(w, P.own)
  const out = await read(w, { taskIds: [T1.own] })
  assert.deepEqual([out.tasks, /archived: true/.test(out.hint)], [[], true])
  assert.deepEqual((await read(w, { taskIds: [T1.own], archived: true })).tasks.map((task) => [task.id, task.status]), [[T1.own, S.dropped]])
  const block = { reason: 'fbtest wait', hook: { kind: 'dependency', taskId: T1.own } }
  for (const [tool, args, code] of [[UPDATE, { id: T1.own, note: 'fbtest' }, 'not-found'], [APPEND, { id: T1.own, text: 'fbtest' }, 'not-found'], [UPDATE, { id: T1.def, status: 'blocked', block }, 'invalid-input']]) {
    assert.match(String(refused(await w.manage(P.default, tool, args), code).hint), /archived: true/, tool)
  }
  const titles = (await page(w)).tasks.filter((task) => [T1.own, T1.def].includes(task.id)).map((task) => [task.id, task.title])
  const hits = await Promise.all(titles.map(async ([id, q]) => [id, accepted(await w.manage(P.sib, SEARCH, { q, projectId: P.default })).total > 0]))
  assert.deepEqual(Object.fromEntries(hits), { [T1.own]: false, [T1.def]: true })
  for (const session of [P.default, P.sib]) assert.equal(evaluateContexts(await w.infoOf(session)).some(({ text }) => text.includes(T1.own)), false)
})
test('DELETE-ARCHIVED-ST-01 the owner reopens such a task: it is an ordinary task of Default Project again, for main too', async (t) => {
  const w = await archiveWorld(t)
  await archive(w, P.own)
  await removed(w, P.own)
  accepted(await w.ownerPost('/api/fishball-taskboard/reopen', { taskId: T1.own, expectedVersion: w.task(T1.own).version, instruction: 'fbtest go on' }))
  assert.deepEqual([w.task(T1.own).status, listed((await read(w)).tasks)], [S.inProgress, [T1.own]])
  accepted(await w.manage(P.default, UPDATE, { id: T1.own, note: 'fbtest on' }))
})
test('DELETE-OPEN-DT-01 a Project deleted while it is not archived is told as before; the tasks of a sub-Project archived earlier are left out of the notice and of the tools', async (t) => {
  const w = await archiveWorld(t)
  await archive(w, P.child)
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
  await archive(w, P.own)
  await removed(w, P.own)
  assert.equal(withWords(await w.taskTurn(T1.sib), 'Dependency status changed').length, 1)
})
