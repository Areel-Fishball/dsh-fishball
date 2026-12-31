/**
 * What the owner adds on the page (the owner, 2026-12-30): POST task/add {projectId, goal} and POST project/create {name, goal},
 * and the board frame's `taskSessions`, the open tasks that have a session of their own. Real index.js over ./tb2a/world.mjs.
 *
 * Rules: the text is the goal, word for word, and its first line the title; the rest of the brief says that the owner gave none.
 * The new task's session and the new Project's start at once, as after a manager's own add. Both are the board's usual writes, with
 * its usual refusals, and a refused one writes and starts nothing. The other ways to make a Project stay main's alone.
 * Techniques: EP and BVA of each field, decision table (the Project x what it is), state transition (a task's life in the frame).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { TB2A, indexWorld, json, makeDoc, pid, projectRecord } from './tb2a/world.mjs'

const ROUTE = Object.freeze({ task: '/api/fishball-taskboard/task/add', project: '/api/fishball-taskboard/project/create' })
const DEFAULT = TB2A.defaultProjectId
const OWN = pid(1)
const world = (t) => indexWorld(t, { doc: makeDoc({ projects: [projectRecord({ id: OWN, name: 'fbtest garden' })] }) })
async function post(w, route, body) {
  const handler = w.state.routes.get('POST ' + route)
  assert.ok(handler, 'route ' + route)
  const response = await handler(new Request('http://localhost' + route, { method: 'POST', headers: { 'content-type': 'application/json' }, body: json(body) }))
  return { status: response.status, ...(await response.json()) }
}
const rows = (w) => w.state.page.spec.frame('http://localhost/').taskSessions
const started = (w) => w.taskCalls.ensure.length + w.projectCalls.ensure.length

for (const [label, projectId] of [['a Project', OWN], ['Default Project', DEFAULT]]) {
  test('OWNER-ADD-TASK-UC-01 ' + label + ': the text is the goal and its first line the title; the task starts in a session of its own, whose brief is that goal', async (t) => {
    const w = await world(t)
    const goal = 'Water the tomatoes\nTwice a week, not on Sundays.'
    const out = await post(w, ROUTE.task, { projectId, goal })
    assert.deepEqual([out.status, out.ok, out.created?.length], [200, true, 1], json(out))
    const [created] = out.created
    const stored = w.doc().tasks.find((task) => task.id === created.id)
    assert.deepEqual([stored.title, stored.goal, stored.project_id, stored.status], ['Water the tomatoes', goal, projectId, TB2A.status.inProgress])
    assert.ok(stored.criteria && stored.background, 'the brief is whole')
    assert.equal(w.taskCalls.ensure.length, 1)
    assert.ok(json(w.taskCalls.ensure[0].request).includes('Twice a week, not on Sundays.'))
    assert.deepEqual(rows(w), [{ taskId: created.id, title: 'Water the tomatoes', projectId, sessionId: created.handoff.taskSessionId, createdAt: stored.createdAt }])
  })
}

test('OWNER-ADD-TASK-EP-01 refusals: no text, an unknown or archived Project, one more field; nothing is written or started', async (t) => {
  const w = await world(t)
  w.archiveProject(OWN)
  const before = [w.writes().length, started(w)]
  for (const [body, code, field] of [
    ...[undefined, '', '  \n ', 7].map((goal) => [{ projectId: DEFAULT, goal }, TB2A.code.invalidInput]),
    ...[undefined, '', 7].map((projectId) => [{ projectId, goal: 'x' }, TB2A.code.invalidInput, 'projectId']),
    [{ projectId: pid(9), goal: 'x' }, TB2A.code.projectNotFound, 'projectId'],
    [{ projectId: OWN, goal: 'x' }, TB2A.code.projectArchived, 'projectId'],
    [{ projectId: DEFAULT, goal: 'x', status: 'done' }, TB2A.code.invalidInput, 'status'],
  ]) {
    const out = await post(w, ROUTE.task, body)
    assert.deepEqual([out.ok, out.code, out.status >= 400], [false, code, true], json([body, out]))
    if (field) assert.equal(out.field, field, json([body, out]))
  }
  assert.deepEqual([w.writes().length, started(w)], before)
})

test('OWNER-CREATE-UC-01 a new Project: its name and what it is for, at Home; its session starts with a brief that has that goal', async (t) => {
  const w = await world(t)
  const before = started(w)
  const out = await post(w, ROUTE.project, { name: 'Kitchen', goal: 'Plan the new kitchen.' })
  assert.deepEqual([out.status, out.ok, out.project?.name], [200, true, 'Kitchen'], json(out))
  const stored = w.doc().projects.find((project) => project.id === out.project.id)
  assert.deepEqual([stored.brief.goal, stored.parent_project_id ?? null, stored.projectSessionStatus], ['Plan the new kitchen.', null, TB2A.session.status.active])
  assert.ok(stored.brief.criteria && stored.brief.background)
  assert.equal(started(w), before + 1)
})

test('OWNER-CREATE-EP-01 refusals: a name in use, no name, no goal, one more field; nothing is written or started; a Project session still cannot create one', async (t) => {
  const w = await world(t)
  const before = [w.writes().length, started(w)]
  for (const [body, code] of [
    [{ name: 'fbtest garden', goal: 'x' }, 'project-name-taken'],
    [{ name: '', goal: 'x' }, TB2A.code.invalidInput], [{ goal: 'x' }, TB2A.code.invalidInput], [{ name: 'New' }, TB2A.code.invalidInput], [{ name: 'New', goal: ' ' }, TB2A.code.invalidInput],
    [{ name: 'New', goal: 'x', parent: OWN }, TB2A.code.invalidInput],
  ]) {
    const out = await post(w, ROUTE.project, body)
    assert.deepEqual([out.ok, out.code, out.status >= 400], [false, code, true], json([body, out]))
  }
  assert.deepEqual([w.writes().length, started(w)], before)
  const info = await w.projectInfo(OWN)
  assert.equal((await w.callProject(info, TB2A.tool.project, { action: 'create', name: 'New', goal: 'x', criteria: 'x', background: 'x' })).ok, false)
})

test('OWNER-FRAME-ST-01 taskSessions: a task without a session is not in it; one with a session is, by its present title and Project, until it closes; the session id stays out of the cards', async (t) => {
  const w = await world(t)
  assert.deepEqual(rows(w), [])
  w.planTaskEnsure(() => ({ reject: 'fbtest-no-session', bind: false }))
  assert.equal((await post(w, ROUTE.task, { projectId: OWN, goal: 'Never started' })).ok, true)
  assert.deepEqual(rows(w), [], 'the start failed')
  w.planTaskEnsure(() => ({}))
  const { created: [{ id, handoff }] } = await post(w, ROUTE.task, { projectId: OWN, goal: 'Rake' })
  w.seed((doc) => { Object.assign(doc.tasks.find((task) => task.id === id), { title: 'Rake the leaves', project_id: DEFAULT }) })
  assert.deepEqual(rows(w).map(({ title, projectId, sessionId }) => [title, projectId, sessionId]), [['Rake the leaves', DEFAULT, handoff.taskSessionId]])
  const { board } = w.state.page.spec.frame('http://localhost/')
  assert.ok(!json(board).includes(handoff.taskSessionId), 'the cards')
  for (const status of [TB2A.status.done, TB2A.status.dropped]) {
    w.seed((doc) => { doc.tasks.find((task) => task.id === id).status = status })
    assert.deepEqual(rows(w), [], status)
  }
})
