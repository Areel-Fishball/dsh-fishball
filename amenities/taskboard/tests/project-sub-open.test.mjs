// A Project session opens sub-Projects (owner, 2027-01-01: 「好的。」, 「可以自动往下开」, 「不用，接受5层。」), written by the test subagent
// from the requirements only: DESIGN §49 and "Who creates Projects" in the plugin contract. It replaces that only main creates Projects
// (2026-12-23). SUB-OPEN: who may open with what (§49.1); SUB-TURN, SUB-CHAIN: not in the first turn, the chain of 2026-12-22;
// SUB-MARK: the same tasks open nothing again; SUB-DEPTH; SUB-MOVE: the commit and what follows it; SUB-UNDO: archive with takeTasks
// (§49.2); SUB-CALLER; SUB-WORD. What counts as the owner having spoken is core's (its project/project-sub-open, the real DSH); here a
// turn has the owner's words or none. An archive without takeTasks is project-reclaim's and project-archive-open's.
// World: ./project-archive/world.mjs, ROOT (level 2) > OWN (3) > CHILD (4), SIB beside OWN, every task with a session of its own.
// Techniques: BVA (0/1/2/3 tasks, level 4/5), decision tables (asked x tasks; kind and state of a task), EP (lists, keys, callers), state
// transitions (first turn, taken along, taken back, restarted), error guessing (two creates at once, replays).
import assert from 'node:assert/strict'
import test from 'node:test'
import { TB2A, evaluateContexts, guideText, taskRecord, tid } from './tb2a/world.mjs'
import { P, T1, W1, accepted, clone, fixture, json, next, refused, seedSession, work } from './ps1-worker/world.mjs'
import { BRIEF, CODE as MODEL_ERROR, pageEntry, project, quietTask, shown } from './ps1-worker/unstarted.mjs'
import { LED, aboutProject, archiveWorld, natively } from './project-archive/world.mjs'

const TOOL = TB2A.tool.project
const S = TB2A.status
const C = Object.freeze({
  needsTasks: 'project-needs-tasks', depth: 'project-depth-limit', notAllowed: 'project-not-allowed', notOwned: 'project-not-owned', archived: 'project-archived',
  nameTaken: 'project-name-taken', foreign: 'task-not-in-project', closed: 'TASK_CLOSED', invalid: 'invalid-input', openWork: 'project-open-work', unavailable: 'project-session-unavailable',
})
const NEEDED = 2
/** Open tasks directly in ROOT: what its session takes along. */
const R = Object.freeze([91, 92, 93, 94, 95, 96].map(tid))
const [A, B, NEW1, NEW2, WAITS, REVIEWED] = R
const OWNER_WORDS = Object.freeze([{ type: 'text', text: 'fbtest owner: give the import its own sub-Project' }])
const ASKED = Object.freeze({ ownerWords: OWNER_WORDS })
const BY = Object.freeze({ owner: ASKED, 'the session itself': {} })
const REVIEW = Object.freeze({ id: 'rv_fbtest_sub', whatToReview: 'fbtest what', howToVerify: 'fbtest how', filedAt: 1, unchecked: true })

const doc = () => fixture({
  led: LED,
  tasks: R.map((id) => taskRecord({
    id, projectId: P.root, taskSessionId: seedSession(id),
    ...(id === WAITS ? quietTask : id === REVIEWED ? { status: S.awaitingReview, review: clone(REVIEW) } : {}),
  })),
})
const subWorld = (t, options = {}) => archiveWorld(t, { doc: doc(), led: [...LED, ...R], ...options })

let turns = 1_000
/** `manager`'s create in a turn of its own, under a call id no world of the file had; `ownerWords`: the owner spoke in that turn. */
const create = (w, manager, args = {}, options = {}) => w.manage(manager, TOOL, { action: 'create', name: next('sub').slice(0, -1), ...BRIEF, ...args }, { callId: 'call-sub-' + ++turns, turn: turns, ...options })
const take = (w, manager, id, more = {}) => w.manage(manager, TOOL, { action: 'archive', id, takeTasks: true, ...more }, { turn: ++turns })
const projectIds = (w) => w.doc().projects.map((item) => item.id)
const places = (w, ids) => ids.map((id) => w.task(id).project_id)
const all = (ids, value) => ids.map(() => value)
/** All a create could touch: the board and its writes, the sessions core reserved and started. */
const facts = (w) => ({ doc: json(w.doc()), writes: w.writes().length, reserve: w.projectCalls.reserve.length, ensure: w.projectCalls.ensure.length })
/** `run` is refused with `code`, and nothing was written or started. */
async function refusedUnwritten(w, run, code, label = '') {
  const before = facts(w)
  const out = refused(await run(), code, undefined, label)
  await w.settle(12)
  assert.deepEqual(facts(w), before, label + ': nothing written or started')
  assert.equal(out.project, undefined, label + ': names no Project')
  return out
}
/** A task's exchanges without where and when its manager was told of them. */
const requests = (task) => (task.exchanges ?? []).map(({ told: _told, ...exchange }) => exchange)
/** The refusal of a session that may not open one by itself, which had `count` tasks that count; `firstTurn`: because its first turn is not over. */
async function needsTasks(w, run, count, label, firstTurn = false) {
  const out = await refusedUnwritten(w, run, C.needsTasks, label)
  assert.deepEqual([out.needed, ...(count === undefined ? [] : [out.count])], [NEEDED, ...(count === undefined ? [] : [count])], label + ': ' + json(out))
  assert.equal(out.firstTurn, firstTurn || undefined, label + ': firstTurn')
  assert.ok(typeof out.hint === 'string' && out.hint.trim() !== '', label + ': a hint')
  return out
}
/** An accepted create: one new Project under `parent` holding `taskIds` and nothing else; answers its id. */
function opened(w, out, parent, taskIds, label = 'opened') {
  const { id } = accepted(out, label).project
  assert.equal(project(w, id).parent_project_id, parent, label + ': under its own Project')
  assert.deepEqual(w.doc().tasks.filter((task) => task.project_id === id).map((task) => task.id).sort(), [...taskIds].sort(), label + ': its tasks')
  return id
}
const openBy = async (w, manager, taskIds, options) => opened(w, await create(w, manager, { taskIds }, options), manager, taskIds)
/** Project `id`'s session completes a turn: its first, for a new one. */
const firstTurnOver = async (w, id) => { const got = await w.projectTurn(id); await w.settle(12); return got }
const add = async (w, manager, tasks) => accepted(await w.manage(manager, TB2A.tool.add, { tasks }, { turn: ++turns }), 'precondition: add').created.map((task) => task.id)
/** The owner's own new task in Project `id`, from the page: the one way into a Project that never started. */
const ownerAdds = async (w, id) => accepted(await w.ownerPost('/api/fishball-taskboard/task/add', { projectId: id, goal: next('owner goal') }), 'precondition: the owner adds').created[0].id
const addWatch = async (w, manager) => (await add(w, manager, [{ kind: 'watching', watch: { prompt: 'fbtest look', everyMinutes: 60 } }]))[0]

// ------------------------------------------------------------------------------------------------ who may open, with what
for (const count of [0, 1, 2]) {
  test('SUB-OPEN-DT-01 the owner spoke in this turn: opened with ' + count + ' tasks, one Project directly under the caller\'s own with one session started on its brief, which keeps the owner\'s words; ' + (count ? 'the tasks' : 'no task') + ' went along', async (t) => {
    const w = await subWorld(t)
    const before = projectIds(w)
    const taskIds = R.slice(0, count)
    const out = await create(w, P.root, { icon: 'rocket', ...(count ? { taskIds } : {}) }, ASKED)
    const id = opened(w, out, P.root, taskIds)
    assert.deepEqual(projectIds(w), [...before, id], 'one Project')
    const stored = project(w, id)
    assert.deepEqual([stored.icon, stored.brief.goal, stored.brief.criteria, stored.brief.background, stored.brief.ownerWords], ['rocket', BRIEF.goal, BRIEF.criteria, BRIEF.background, OWNER_WORDS])
    assert.deepEqual(w.projectCalls.ensure.filter((call) => call.request.projectId === id).map((call) => call.request.sessionId), [stored.projectSessionId], 'started once')
    assert.deepEqual([out.session?.sessionId, out.handoff?.ok], [stored.projectSessionId, true], json(out))
    assert.deepEqual(places(w, R.slice(count)), all(R.slice(count), P.root), 'the others stay')
  })
}
for (const [count, opens] of [[0, false], [1, false], [2, true], [3, true]]) {
  test('SUB-OPEN-BVA-01 nobody asked, ' + count + ' unfinished tasks: ' + (opens ? 'opened without a card, and they went along' : 'project-needs-tasks with needed 2, count ' + count + ' and a hint; nothing written, no session started'), async (t) => {
    const w = await subWorld(t)
    const taskIds = R.slice(0, count)
    if (opens) {
      await openBy(w, P.root, taskIds)
      assert.deepEqual(w.questions(), [], 'no card')
    } else {
      await needsTasks(w, () => create(w, P.root, { taskIds }), count, 'a list of ' + count)
      if (count === 0) await needsTasks(w, () => create(w, P.root), 0, 'no list')
    }
  })
}
test('SUB-OPEN-ST-01 the owner\'s words hold for their own turn only: in the next one, and in a call DSH logged no turn for, nobody asked', async (t) => {
  const w = await subWorld(t)
  await openBy(w, P.root, [], ASKED)
  await needsTasks(w, () => create(w, P.root), 0, 'the next turn')
  await needsTasks(w, () => create(w, P.root, {}, { turn: undefined }), 0, 'no turn')
})
test('SUB-OPEN-DT-02 which tasks count: a blocked one and one awaiting review do, a watching one goes along, paused, and does not', async (t) => {
  const w = await subWorld(t)
  const watches = [await addWatch(w, P.root), await addWatch(w, P.root)]
  for (const [taskIds, count] of [[watches, 0], [[A, ...watches], 1]]) await needsTasks(w, () => create(w, P.root, { taskIds }), count, json(taskIds))
  await openBy(w, P.root, [WAITS, REVIEWED, watches[0]])
  assert.deepEqual([w.task(WAITS).status, w.task(REVIEWED).status, w.task(watches[0]).status], [S.blocked, S.awaitingReview, S.watching])
  assert.deepEqual(watches.map((id) => w.task(id).watch.state), ['paused', 'armed'])
})

/** A list with two tasks that count, and one thing wrong with it or with the call. */
const WRONG = Object.freeze([
  ['a done task', { taskIds: [T1.own, T1.own2, T1.done] }, C.closed],
  ['a dropped task', { taskIds: [T1.own, T1.own2, T1.dropped] }, C.closed],
  ['a task of its child', { taskIds: [T1.own, T1.own2, T1.child] }, C.foreign],
  ['a task of a sibling', { taskIds: [T1.own, T1.own2, T1.sib] }, C.foreign],
  ['a task of its parent', { taskIds: [T1.own, T1.own2, A] }, C.foreign],
  ['a task of Default', { taskIds: [T1.own, T1.own2, T1.def] }, C.foreign],
  ['a task no board has', { taskIds: [T1.own, T1.own2, tid(999)] }, C.foreign],
  ['a task named twice', { taskIds: [T1.own, T1.own2, T1.own] }, C.invalid],
  ['null for the list', { taskIds: null }, C.invalid],
  ['one id as text', { taskIds: T1.own }, C.invalid],
  ['an object for the list', { taskIds: { 0: T1.own, 1: T1.own2 } }, C.invalid],
  ['an unknown key', { taskIds: [T1.own, T1.own2], fbtest_extra: 'x' }, C.invalid],
  ['its own Project as parent_project_id', { taskIds: [T1.own, T1.own2], parent_project_id: P.own }, C.invalid],
  ['another Project as parent_project_id', { taskIds: [T1.own, T1.own2], parent_project_id: P.root }, C.invalid],
  ['the id of an archive', { taskIds: [T1.own, T1.own2], id: P.child }, C.invalid],
  ['the takeTasks of an archive', { taskIds: [T1.own, T1.own2], takeTasks: true }, C.invalid],
  ['a name its sibling has', { taskIds: [T1.own, T1.own2], name: 'fbtest ps1w Child' }, C.nameTaken],
  ['a name with a slash', { taskIds: [T1.own, T1.own2], name: 'a/b' }, C.invalid],
  ['an icon there is not', { taskIds: [T1.own, T1.own2], icon: 'fbtest-none' }, C.invalid],
  ...['goal', 'criteria', 'background'].map((field) => ['a blank ' + field, { taskIds: [T1.own, T1.own2], [field]: ' \n' }, C.invalid]),
])
for (const [who, options] of Object.entries(BY)) {
  test('SUB-OPEN-EP-01 asked by ' + who + ' with one thing wrong: ' + WRONG.length + ' partitions, each refused with its own code; no Project, no session, and not one task moved', async (t) => {
    const w = await subWorld(t)
    for (const [label, args, code] of WRONG) await refusedUnwritten(w, () => create(w, P.own, args, options), code, label)
    assert.deepEqual(places(w, [T1.own, T1.own2]), [P.own, P.own])
  })
}

// ------------------------------------------------------------------------------------------------ the first turn, the chain
/** Main creates a Project at Home on the owner's words; its session runs its first turn. */
async function madeByMain(w, more = {}) {
  const out = accepted(await w.manage(P.default, TOOL, { action: 'create', name: next('made').slice(0, -1), ...BRIEF, ...more }, { turn: ++turns, ...ASKED }), 'precondition: main creates')
  return out.project.id
}
for (const [label, end] of [['ended in an error', [W1.outcome.interrupted, { error: true, errorCode: MODEL_ERROR }]], ['was stopped', [W1.outcome.stopped]]]) {
  test('SUB-TURN-ST-01 a new Project\'s session opens nothing by itself in its first turn, with two tasks it has just added, nor after one that ' + label + '; once it completed a turn it does', async (t) => {
    const w = await subWorld(t)
    const id = await madeByMain(w)
    const taskIds = await add(w, id, [work(), work()])
    await needsTasks(w, () => create(w, id, { taskIds }), undefined, 'first turn', true)
    await w.projectTurn(id, ...end)
    await w.settle(12)
    await needsTasks(w, () => create(w, id, { taskIds }), undefined, 'after one that ' + label, true)
    await firstTurnOver(w, id)
    await openBy(w, id, taskIds)
  })
}
test('SUB-TURN-DT-01 the owner speaks to the new session in its first turn: it opens at once, with no task and with one', async (t) => {
  const w = await subWorld(t)
  const id = await madeByMain(w)
  await openBy(w, id, [], ASKED)
  await openBy(w, id, await add(w, id, [work()]), ASKED)
})
test('SUB-CHAIN-ST-01 the chain of 2026-12-22: a new Project\'s session repeats in its first turn the request its brief quotes, by other names, several at once, and with tasks it added for it: every one is refused at the first step, and the board has main\'s Project alone', async (t) => {
  const w = await subWorld(t)
  const id = await madeByMain(w, { goal: 'fbtest create the three Projects Import, Export and Report' })
  assert.deepEqual(project(w, id).brief.ownerWords, OWNER_WORDS, 'precondition: the brief quotes the owner')
  const known = projectIds(w)
  const turn = ++turns
  for (const name of ['Import', 'Export', 'Report', 'Import 2']) await needsTasks(w, () => create(w, id, { name }, { turn }), 0, name, true)
  const taskIds = await add(w, id, [work(), work(), work(), work()])
  for (const [n, name] of ['Import', 'Export'].entries()) await needsTasks(w, () => create(w, id, { name, taskIds: taskIds.slice(n * 2, n * 2 + 2) }, { turn }), undefined, name + ' with tasks', true)
  const before = facts(w)
  for (const out of await Promise.all(['Import', 'Export', 'Report'].map((name) => create(w, id, { name, taskIds }, { turn })))) refused(out, C.needsTasks)
  assert.deepEqual(facts(w), before, 'several at once')
  assert.deepEqual([projectIds(w), places(w, taskIds)], [known, all(taskIds, id)])
})
test('SUB-CHAIN-ST-02 a sub-Project a session opened by itself does the same: refused in its first turn, with the tasks it was given and with new ones', async (t) => {
  const w = await subWorld(t)
  const id = await openBy(w, P.root, [A, B])
  const known = projectIds(w)
  const fresh = await add(w, id, [work(), work()])
  for (const taskIds of [[], [A, B], fresh, [A, B, ...fresh]]) await needsTasks(w, () => create(w, id, { taskIds }), undefined, json(taskIds), true)
  assert.deepEqual(projectIds(w), known)
})
test('SUB-CHAIN-EG-01 two creates at once with the same two tasks: one opens with both, the other is refused and writes nothing of its own', async (t) => {
  const w = await subWorld(t)
  const known = projectIds(w)
  const turn = ++turns
  const outs = await Promise.all([1, 2].map(() => create(w, P.root, { taskIds: [A, B] }, { turn })))
  assert.deepEqual(outs.map((out) => out.ok).sort(), [false, true], json(outs))
  const { id } = outs.find((out) => out.ok).project
  assert.deepEqual([projectIds(w), places(w, [A, B])], [[...known, id], [id, id]])
})

// ------------------------------------------------------------------------------------------------ the same tasks open nothing again
test('SUB-MARK-ST-01 handed down: the two tasks a session took along open nothing below, alone (count 0) or with one new task (count 1); with two new ones the next level opens', async (t) => {
  const w = await subWorld(t)
  const first = await openBy(w, P.root, [A, B])
  await firstTurnOver(w, first)
  await needsTasks(w, () => create(w, first, { taskIds: [A, B] }), 0, 'the same two')
  const fresh = await add(w, first, [work(), work()])
  await needsTasks(w, () => create(w, first, { taskIds: [A, B, fresh[0]] }), 1, 'one new')
  const second = await openBy(w, first, [A, B, ...fresh])
  assert.equal(project(w, project(w, second).parent_project_id).parent_project_id, P.root, 'level 4')
})
test('SUB-MARK-ST-02 taken back to the parent they still do not count, nor after a restart, an edit, or a move to another Project; two others do', async (t) => {
  const w = await subWorld(t)
  const id = await openBy(w, P.root, [A, B])
  accepted(await take(w, P.root, id))
  assert.deepEqual(places(w, [A, B]), [P.root, P.root], 'precondition: back')
  accepted(await w.manage(P.root, W1.update, { id: A, title: 'fbtest retitled' }))
  await needsTasks(w, () => create(w, P.root, { taskIds: [A, B] }), 0, 'taken back')
  const later = await w.restarted()
  await needsTasks(later, () => create(later, P.root, { taskIds: [A, B, NEW1] }), 1, 'after a restart')
  for (const task of [A, B]) accepted(await later.manage(P.root, W1.update, { id: task, project_id: P.own }))
  await needsTasks(later, () => create(later, P.own, { taskIds: [A, B] }), 0, 'in another Project')
  await openBy(later, P.root, [NEW1, NEW2])
})
test('SUB-MARK-ST-03 one that was finished and reopened by the owner meanwhile still does not count', async (t) => {
  const w = await subWorld(t)
  const id = await openBy(w, P.root, [A, B])
  await firstTurnOver(w, id)
  accepted(await w.finish(id, A), 'precondition: done')
  await w.settle(12)
  accepted(await w.ownerPost('/api/fishball-taskboard/reopen', { taskId: A, expectedVersion: w.task(A).version, instruction: 'fbtest again' }), 'precondition: reopened')
  await w.settle(12)
  assert.notEqual(w.task(A).status, S.done, 'precondition')
  await needsTasks(w, () => create(w, id, { taskIds: [A, B] }), 0, 'reopened')
})
test('SUB-MARK-DT-01 what went along at the owner\'s request, or was moved one by one, still counts below; what was marked before stays so when the owner asks', async (t) => {
  const w = await subWorld(t)
  const asked = await openBy(w, P.root, [A, B], ASKED)
  await firstTurnOver(w, asked)
  const below = await openBy(w, asked, [A, B])
  accepted(await take(w, asked, below))
  const again = await openBy(w, asked, [A, B], ASKED)
  accepted(await take(w, asked, again))
  await needsTasks(w, () => create(w, asked, { taskIds: [A, B] }), 0, 'marked before the owner asked')
  for (const task of [NEW1, NEW2]) accepted(await w.manage(P.root, W1.update, { id: task, project_id: P.sib }))
  await openBy(w, P.sib, [NEW1, NEW2])
})
test('SUB-MARK-EP-01 takenAlong is stored and never shown: not on the page\'s board, its stream, a tool\'s answer, the live board or a notice', async (t) => {
  const w = await subWorld(t)
  const MARK = 'takenAlong'
  const answers = []
  const say = async (manager, name, args) => { const out = accepted(await w.manage(manager, name, args, { turn: ++turns }), name); answers.push(out); return out }
  const out = await create(w, P.root, { taskIds: [A, B] })
  answers.push(out)
  const id = opened(w, out, P.root, [A, B])
  assert.ok(json(w.doc()).includes(MARK), 'precondition: stored')
  await say(id, W1.read, {})
  await say(id, W1.read, { taskIds: [A, B] })
  await say(P.root, W1.read, {})
  await say(P.default, W1.read, {})
  await say(P.default, W1.read, { taskIds: [A] })
  await say(id, W1.update, { id: A, title: 'fbtest retitled' })
  answers.push(accepted(await w.own(A, 'taskboard_read_own', { taskId: A })))
  answers.push((await w.projectTurn(id)).map((record) => record.text), await pageEntry(w, id), w.state.page.spec.frame('http://localhost/'))
  answers.push(await (await w.state.routes.get('GET /api/fishball-taskboard/board')(new Request('http://localhost/api/fishball-taskboard/board'))).json())
  for (const session of [P.default, P.root, id]) answers.push(evaluateContexts(await w.infoOf(session)))
  for (const [n, answer] of answers.entries()) assert.equal(json(answer).includes(MARK), false, n + ': ' + json(answer))
})

// ------------------------------------------------------------------------------------------------ depth
test('SUB-DEPTH-BVA-01 a level-3 Project\'s session opens a level-4 one; a level-4 Project\'s is refused project-depth-limit, by itself with no task, one and two, and when the owner asks, with and without tasks', async (t) => {
  const w = await subWorld(t)
  await openBy(w, P.own, [T1.own, T1.own2])
  const taskIds = [T1.child, ...await add(w, P.child, [work()])]
  for (const [label, args, options] of [['by itself', {}, {}], ['by itself, with one task', { taskIds: taskIds.slice(0, 1) }, {}], ['by itself, with two', { taskIds }, {}], ['the owner asks', {}, ASKED], ['the owner asks, with tasks', { taskIds }, ASKED]]) {
    await refusedUnwritten(w, () => create(w, P.child, args, options), C.depth, label)
  }
})

// ------------------------------------------------------------------------------------------------ the commit, and after it
test('SUB-MOVE-ST-01 the Project and its tasks are one commit: no write has the one without the others, and the tasks\' sessions, work sessions, brief and open requests stay as they were; nothing is stopped or started for them', async (t) => {
  const w = await subWorld(t)
  await w.worker(A, 'session-fbtest-sub-worker', 'running')
  const request = await w.ask(A)
  const [before, bindings, mark, started] = [clone(w.doc()), clone(w.doc().bindings), w.writes().length, w.taskCalls.ensure.length]
  const id = await openBy(w, P.root, [A, B])
  const states = w.writes().slice(mark).map((written) => [written.revision, written.projects.some((item) => item.id === id), ...[A, B].map((task) => written.tasks.find((item) => item.id === task).project_id === id)])
  const first = states.find(([, ...rest]) => rest.some(Boolean))
  assert.deepEqual(first, [before.revision + 1, true, true, true], 'one revision step: ' + json(states))
  assert.deepEqual(states.filter(([, ...rest]) => new Set(rest).size > 1), [], 'never half')
  for (const task of [A, B]) {
    const [was, is] = [before.tasks.find((item) => item.id === task), w.task(task)]
    for (const key of ['taskSessionId', 'generation', 'title', 'goal', 'criteria', 'background', 'status', 'ownerWords', 'block', 'review', 'createdAt']) assert.deepEqual(is[key], was[key], key)
    assert.deepEqual(requests(is), requests(was))
  }
  assert.deepEqual([w.doc().bindings, w.stops(), w.taskCalls.ensure.length], [bindings, { tasks: [], workers: [] }, started])
  refused(await w.act(P.root, W1.action.answer, { taskId: A, requestId: request.id, text: 'fbtest old manager' }), C.foreign)
  accepted(await w.act(id, W1.action.answer, { taskId: A, requestId: request.id, text: 'fbtest new manager' }))
  assert.equal(w.request(A, request.id).state, W1.state.answered)
})
test('SUB-MOVE-ST-02 the new session is told of each task, and of what one asked before, and the old one of neither any more; what a task asks later goes to the new one', async (t) => {
  const w = await subWorld(t)
  const request = await w.ask(A)
  const id = await openBy(w, P.root, [A, B])
  const got = await w.projectTurn(id)
  for (const task of [A, B]) assert.equal(got.filter((r) => r.wake && r.delivery.taskId === task && /\bmoved\b/.test(r.text)).length, 1, task + ': ' + json(got.map((r) => r.text)))
  assert.ok(got.some((r) => r.text.includes(request.id)), 'the open request: ' + json(got.map((r) => r.text)))
  const later = await w.ask(B)
  assert.ok((await w.projectTurn(id)).some((r) => r.text.includes(later.id)))
  assert.deepEqual((await w.projectTurn(P.root)).filter((r) => [A, B].some((task) => json([r.text, r.delivery]).includes(task))).map((r) => r.text), [])
})
test('SUB-MOVE-ST-03 a running watch on a task that goes along is paused, and its new manager resumes it', async (t) => {
  const w = await subWorld(t)
  const watch = await addWatch(w, P.root)
  assert.equal(w.task(watch).watch.state, 'armed', 'precondition')
  const id = await openBy(w, P.root, [A, B, watch])
  assert.deepEqual([w.task(watch).watch.state, w.task(watch).watch.dueAt], ['paused', undefined])
  accepted(await w.manage(id, TB2A.tool.watch, { action: 'resume', id: watch, expectedVersion: w.task(watch).version }))
  assert.equal(w.task(watch).watch.state, 'armed')
})
test('SUB-MOVE-ST-04 a manager\'s stop on its way to a task lands before the task goes along, and holds there', async (t) => {
  const w = await subWorld(t)
  const worker = 'session-fbtest-sub-stopped'
  await w.worker(A, worker, 'running')
  const gate = Promise.withResolvers()
  w.io.stopPlan.set(worker, () => gate.promise)
  const stopping = w.act(P.root, W1.action.stop, { taskId: A })
  await w.settle()
  const opening = create(w, P.root, { taskIds: [A, B] })
  await w.settle(12)
  assert.deepEqual([w.stops().workers, places(w, [A, B])], [[worker], [P.root, P.root]], 'the stop is on its way')
  gate.resolve()
  accepted(await stopping, 'the stop')
  const id = opened(w, await opening, P.root, [A, B])
  assert.equal(w.standing(A), true)
  accepted(await w.act(id, W1.action.resume, { taskId: A }), 'its new manager lifts it')
})
for (const [who, options] of Object.entries(BY)) {
  test('SUB-MOVE-ST-05 asked by ' + who + ', the same call replayed answers the same Project, makes none and moves nothing, also once a task left it again', async (t) => {
    const w = await subWorld(t)
    const args = { name: 'fbtest replayed', taskIds: [A, B] }
    const call = { callId: 'call-sub-replay-' + who, turn: ++turns, ...options }
    w.planEnsure(() => ({ admitted: true, briefAdmitted: true }))
    const id = opened(w, await create(w, P.root, args, call), P.root, [A, B])
    await firstTurnOver(w, id)
    accepted(await w.manage(id, W1.update, { id: A, project_id: P.root }))
    const before = facts(w)
    for (let time = 0; time < 2; time += 1) {
      const replay = accepted(await create(w, P.root, args, call), 'replay')
      assert.deepEqual([replay.project.id, replay.project.projectSessionId], [id, project(w, id).projectSessionId])
    }
    assert.deepEqual(facts(w), before)
    assert.deepEqual(places(w, [A, B]), [P.root, id])
  })
}
test('SUB-MOVE-ST-06 a start that fails is told in the answer: the Project and its tasks stand, main is told and starts it again, and its own session opens no second one for them', async (t) => {
  const w = await subWorld(t)
  w.planEnsure(() => ({ reject: 'project-session-unavailable' }))
  const out = await create(w, P.root, { taskIds: [A, B] })
  const id = opened(w, out, P.root, [A, B])
  assert.deepEqual([out.handoff.ok, out.handoff.code, project(w, id).projectSessionStatus], [false, 'project-session-unavailable', TB2A.session.status.startFailed], json(out))
  const told = w.io.project.filter((r) => r.wake && r.target.kind === 'main' && shown(w, r).includes(id))
  assert.equal(told.length, 1, json(told.map((r) => shown(w, r))))
  w.planEnsure(null)
  accepted(await w.manage(P.default, TOOL, { action: 'start', id }), 'main starts it')
  assert.deepEqual([project(w, id).projectSessionStatus, places(w, [A, B])], [TB2A.session.status.active, [id, id]])
  const got = (await w.projectTurn(id)).map((r) => r.text).join('\n')
  for (const task of [A, B]) assert.ok(got.includes(task), task + ' is told: ' + got)
})
test('SUB-MOVE-ST-07 Fishball stops between the commit and the start: after the restart the one Project is started, under its one session, and told of its tasks', async (t) => {
  const w = await subWorld(t)
  w.planEnsure(() => ({ wait: new Promise(() => {}) }))
  void create(w, P.root, { name: 'fbtest cut', taskIds: [A, B] })
  await w.settle(12)
  const { id, projectSessionId } = w.doc().projects.find((item) => item.name === 'fbtest cut')
  const later = await w.restarted()
  await later.settle(12)
  assert.deepEqual(later.doc().projects.filter((item) => item.name === 'fbtest cut').map((item) => [item.id, item.projectSessionStatus]), [[id, TB2A.session.status.active]])
  assert.deepEqual([...new Set(later.projectCalls.ensure.filter((call) => call.request.projectId === id).map((call) => call.request.sessionId))], [projectSessionId])
  const got = (await later.projectTurn(id)).map((r) => r.text).join('\n')
  for (const task of [A, B]) assert.ok(got.includes(task), task + ' is told: ' + got)
})

// ------------------------------------------------------------------------------------------------ taking one back
/** What an undo leaves of `taskIds`: in `parent`'s Project, as they were and at work. */
function assertBack(w, before, taskIds, parent) {
  for (const id of taskIds) {
    const was = before.tasks.find((task) => task.id === id)
    for (const key of ['status', 'taskSessionId', 'block', 'review', 'closedAt']) assert.deepEqual(w.task(id)[key], was[key], id + ' ' + key)
    assert.deepEqual(requests(w.task(id)), requests(was), id + ' requests')
    assert.equal(w.standing(id), false, id + ' is not at rest')
  }
  assert.deepEqual(places(w, taskIds), all(taskIds, parent))
}
for (const [label, manager, id, along, back, stay] of [
  ['a Project session its child', P.root, P.own, [P.child], [T1.own, T1.own2, T1.child], [[T1.done, P.own], [T1.dropped, P.own]]],
  ['main its child, to Everything', P.default, P.root, [P.own, P.child, P.sib], [T1.own, T1.own2, T1.child, T1.sib, ...R], [[T1.done, P.own], [T1.dropped, P.own]]],
]) {
  for (const running of [false, true]) {
    test('SUB-UNDO-DT-01 ' + label + (running ? ', whose session works' : '') + ': archived with what is below it and no card; every unfinished task of them comes to the caller\'s Project with its status and session, none is stopped, and the finished ones stay', async (t) => {
      const w = await subWorld(t)
      const before = clone(w.doc())
      if (running) for (const each of [id, ...along]) w.runningProject(each)
      const out = accepted(await take(w, manager, id), 'taken back')
      await w.settle(12)
      assert.equal(out.pending, undefined, json(out))
      assert.deepEqual([[id, ...along].map(w.archived), w.questions(), w.stops()], [all([id, ...along], true), [], { tasks: [], workers: [] }])
      assertBack(w, before, back, manager)
      for (const [task, home] of stay) assert.equal(w.task(task).project_id, home, task + ' stays')
      const told = aboutProject(w, manager).filter((r) => shown(w, r).includes(id))
      assert.equal(told.length, 1, 'the one final status: ' + json(told.map((r) => shown(w, r))))
      assert.doesNotMatch(shown(w, told[0]), /unfinished/i)
    })
  }
}
test('SUB-UNDO-ST-01 the tasks are moved before anything is archived; what they ask then reaches the parent\'s session, and a running watch came back paused; unarchived later, the sub-Project does not get them back', async (t) => {
  const w = await subWorld(t)
  const id = await openBy(w, P.root, [A, B])
  const [watch] = await add(w, id, [{ kind: 'watching', watch: { prompt: 'fbtest look', everyMinutes: 60 } }])
  const member = w.core.instance.projectSessions
  const { archive } = member
  let atArchive
  member.archive = async (request) => { atArchive = places(w, [A, B]); return archive(request) }
  accepted(await take(w, P.root, id))
  assert.deepEqual(atArchive, [P.root, P.root])
  assert.deepEqual([w.task(watch).project_id, w.task(watch).watch.state], [P.root, 'paused'])
  const request = await w.ask(A)
  assert.ok((await w.projectTurn(P.root)).some((r) => r.text.includes(request.id)))
  accepted(await w.restore(id), 'the owner unarchives it')
  assert.deepEqual(places(w, [A, B, watch]), [P.root, P.root, P.root], 'they stay with the parent')
})
test('SUB-UNDO-ST-02 a sub-Project below that was archived before, in DSH\'s own sidebar with a task open, is not archived with it: its task stays there and is not among taskIds', async (t) => {
  const w = await subWorld(t)
  await natively(w, P.child, true)
  const out = accepted(await take(w, P.root, P.own))
  await w.settle(12)
  assert.deepEqual([places(w, [T1.own, T1.own2, T1.child]), [...out.taskIds].sort()], [[P.root, P.root, P.child], [T1.own, T1.own2]])
  assert.deepEqual(w.requests('archive').map((request) => request.projectSessionIds), [[w.session(P.own)]])
})
test('SUB-UNDO-ST-03 without takeTasks, left out or false, an unfinished task refuses it: project-open-work, open-tasks, nothing moved and no card; with it then, the Project is archived and the answer names the tasks that moved', async (t) => {
  const w = await subWorld(t)
  const ask = (more) => w.manage(P.root, TOOL, { action: 'archive', id: P.own, ...more }, { turn: ++turns })
  for (const more of [{}, { takeTasks: false }]) {
    const out = await refusedUnwritten(w, () => ask(more), C.openWork, json(more))
    assert.deepEqual([out.reason, out.count, out.tasks.map((task) => task.id).sort()], ['open-tasks', 3, [T1.own, T1.own2, T1.child]], json(out))
    assert.deepEqual([w.questions(), w.requests('archive'), w.archived(P.own), places(w, [T1.own, T1.own2])], [[], [], false, [P.own, P.own]], json(more))
  }
  const out = accepted(await take(w, P.root, P.own))
  await w.settle(12)
  assert.deepEqual([w.archived(P.own), w.questions(), [...out.taskIds].sort()], [true, [], [T1.own, T1.own2, T1.child]])
})
test('SUB-UNDO-ST-04 core refuses the archive: the caller is told, no task is lost, and the next try archives', async (t) => {
  const w = await subWorld(t)
  const member = w.core.instance.projectSessions
  const { archive } = member
  member.archive = async () => ({ ok: false, code: 'archive-failed' })
  assert.equal((await take(w, P.root, P.own))?.ok, false)
  member.archive = archive
  assert.equal(w.archived(P.own), false)
  accepted(await take(w, P.root, P.own))
  await w.settle(12)
  assertBack(w, doc(), [T1.own, T1.own2, T1.child], P.root)
  assert.equal(w.archived(P.own), true)
})
/** A sub-Project that `parent`'s session opens and whose session does not start, with the open tasks `taskIds`; main's gets one from the owner. */
async function unstartedBelow(w, parent, taskIds = []) {
  w.planEnsure(() => ({ reject: C.unavailable }))
  const { id } = accepted(await create(w, parent, parent === P.default ? {} : { taskIds }, ASKED), 'precondition: opened').project
  w.planEnsure(null)
  if (parent === P.default) await ownerAdds(w, id)
  assert.equal(project(w, id).projectSessionStatus, TB2A.session.status.startFailed, 'precondition')
  return id
}
test('SUB-UNDO-ST-05 one below it whose session never started: its tasks come back too, taskIds is exactly what moved, and only the sessions there are go into the archive', async (t) => {
  const w = await subWorld(t)
  const below = await unstartedBelow(w, P.own, [T1.own, T1.own2])
  const before = clone(w.doc())
  const out = accepted(await take(w, P.root, P.own))
  await w.settle(12)
  assert.deepEqual([...out.taskIds].sort(), [T1.own, T1.own2, T1.child])
  assertBack(w, before, [T1.own, T1.own2, T1.child], P.root)
  assert.deepEqual([w.requests('archive').map((request) => request.projectSessionIds), w.questions()], [[[P.child, P.own].map(w.session)], []])
  assert.deepEqual(w.doc().tasks.filter((task) => task.project_id === below), [])
})
for (const [label, manager] of [['a Project session\'s', P.root], ['main\'s', P.default]]) {
  test('SUB-UNDO-ST-06 ' + label + ' own sub-Project never started: its tasks, and those of a Project below it, come back and go on, and the answer has archived false and their ids; core archives nothing, no card, and it stays, empty and not archived; called again, nothing moves', async (t) => {
    const w = await subWorld(t)
    const id = await unstartedBelow(w, manager, [A, B])
    const below = accepted(await w.manage(P.default, TOOL, { action: 'create', name: 'fbtest below', parent_project_id: id, ...BRIEF }, { turn: ++turns, ...ASKED }), 'precondition: one below it').project.id
    await ownerAdds(w, below)
    const inside = w.doc().tasks.filter((task) => [id, below].includes(task.project_id)).map((task) => task.id)
    assert.equal(inside.length, manager === P.root ? 3 : 2, 'precondition')
    const before = clone(w.doc())
    const out = accepted(await take(w, manager, id))
    await w.settle(12)
    assert.deepEqual([out.archived, out.projectId, [...out.taskIds].sort()], [false, id, [...inside].sort()], json(out))
    assertBack(w, before, inside, manager)
    assert.deepEqual([w.requests('archive'), w.questions(), w.archived(id), project(w, id).projectSessionStatus], [[], [], false, TB2A.session.status.startFailed])
    const stored = json(w.doc())
    const again = accepted(await take(w, manager, id), 'again')
    assert.deepEqual([again.archived, again.taskIds, json(w.doc()), w.requests('archive')], [false, [], stored, []])
  })
}
for (const [label, id] of [['it', undefined], ['one below it', P.own]]) {
  test('SUB-UNDO-ST-07 a start of ' + label + ' is still under way: refused project-session-unavailable, nothing moved, archived or asked; once it has ended the tasks come back and it is archived', async (t) => {
    const w = await subWorld(t)
    const [parent, taskIds] = id === undefined ? [P.root, [A, B]] : [P.own, [T1.own, T1.own2]]
    const gate = Promise.withResolvers()
    w.planEnsure(() => ({ wait: gate.promise }))
    const starting = create(w, parent, { name: 'fbtest starting', taskIds })
    await w.settle(12)
    const made = w.doc().projects.find((item) => item.name === 'fbtest starting').id
    const target = id ?? made
    await refusedUnwritten(w, () => take(w, P.root, target), C.unavailable, 'under way')
    assert.deepEqual([places(w, taskIds), w.requests('archive'), w.questions()], [all(taskIds, made), [], []])
    gate.resolve()
    w.planEnsure(null)
    accepted(await starting)
    const out = accepted(await take(w, P.root, target))
    await w.settle(12)
    assert.deepEqual([w.archived(target), w.archived(made), places(w, taskIds), taskIds.every((task) => out.taskIds.includes(task))], [true, true, all(taskIds, P.root), true])
  })
}
/** Open tasks that stand in an archived Project. */
const leftBehind = (w) => w.doc().tasks.filter((task) => ![S.done, S.dropped].includes(task.status) && task.project_id !== P.default && w.archived(task.project_id)).map((task) => task.id)
for (const adder of [P.own, P.child]) {
  const who = adder === P.own ? 'its session' : 'the session of the one below it'
  test('SUB-UNDO-EG-02 ' + who + ' adds a task whose write is on its way when it is taken back: the task comes along and is in taskIds, none stays behind in the archive', async (t) => {
    const w = await subWorld(t)
    const gate = Promise.withResolvers()
    const { global } = w.domain
    const { set } = global
    global.set = async (next) => { global.set = set; await gate.promise; return set(next) }
    const adding = w.manage(adder, TB2A.tool.add, { tasks: [work()] }, { turn: ++turns })
    await w.settle()
    const taking = take(w, P.root, P.own)
    await w.settle(12)
    assert.deepEqual([w.requests('archive'), w.doc().tasks.filter((task) => task.project_id === adder).length], [[], adder === P.own ? 4 : 1], 'precondition: neither is stored')
    gate.resolve()
    const [{ id }] = accepted(await adding, 'the add').created
    const out = accepted(await taking, 'taken back')
    await w.settle(12)
    assert.deepEqual([[...out.taskIds].sort(), places(w, [id]), w.archived(P.own), leftBehind(w)], [[T1.own, T1.own2, T1.child, id].sort(), [P.root], true, []])
  })
  test('SUB-UNDO-EG-03 ' + who + ' adds a task after the tasks were taken, while DSH still archives: refused project-archived, and none stays behind in the archive', async (t) => {
    const w = await subWorld(t)
    const member = w.core.instance.projectSessions
    const { archive } = member
    const [gate, reached] = [Promise.withResolvers(), Promise.withResolvers()]
    member.archive = async (request) => { reached.resolve(); await gate.promise; return archive(request) }
    const taking = take(w, P.root, P.own)
    await reached.promise
    refused(await w.manage(adder, TB2A.tool.add, { tasks: [work()] }, { turn: ++turns }), C.archived)
    gate.resolve()
    const out = accepted(await taking, 'taken back')
    await w.settle(12)
    assert.deepEqual([[...out.taskIds].sort(), w.archived(P.own), leftBehind(w)], [[T1.own, T1.own2, T1.child], true, []])
  })
}
test('SUB-UNDO-EG-01 called twice at once: the tasks come back once, the sub-Project is archived once', async (t) => {
  const w = await subWorld(t)
  const outs = await Promise.all([1, 2].map(() => take(w, P.root, P.own)))
  await w.settle(12)
  assert.ok(outs.some((out) => out.ok), json(outs))
  assertBack(w, doc(), [T1.own, T1.own2, T1.child], P.root)
  assert.deepEqual([w.archived(P.own), w.questions(), aboutProject(w, P.root).filter((r) => shown(w, r).includes(P.own)).length], [true, [], 1])
})
test('SUB-UNDO-EP-01 refused, with nothing moved, archived or asked: a Project that is not the caller\'s direct child (project-not-owned), and a takeTasks that is no boolean (invalid-input)', async (t) => {
  const w = await subWorld(t)
  const untouched = async (run, code, label) => {
    await refusedUnwritten(w, run, code, label)
    assert.deepEqual([w.requests('archive'), w.questions()], [[], []], label)
  }
  for (const [label, manager, id] of [['the grandparent', P.root, P.child], ['main', P.default, P.own], ['a sibling', P.sib, P.own], ['a child its parent', P.child, P.own], ['itself', P.own, P.own]]) {
    await untouched(() => take(w, manager, id), C.notOwned, label)
  }
  for (const manager of [P.root, P.default]) {
    const id = manager === P.root ? P.own : P.root
    for (const takeTasks of ['yes', 1, 0, null, {}, []]) await untouched(() => take(w, manager, id, { takeTasks }), C.invalid, manager + ' ' + json(takeTasks))
  }
})

// ------------------------------------------------------------------------------------------------ the caller
test('SUB-CALLER-EP-01 a Project that is archived opens nothing: project-archived, also when the owner asks', async (t) => {
  const w = await subWorld(t)
  w.archiveProject(w.session(P.root))
  for (const [who, options] of Object.entries(BY)) await refusedUnwritten(w, () => create(w, P.root, { taskIds: [A, B] }, options), C.archived, who)
})
test('SUB-CALLER-ST-01 a session its Project is no longer bound to is refused project-not-allowed, also when the owner asks; the one it is bound to now opens', async (t) => {
  const w = await subWorld(t)
  const old = await w.infoOf(P.root)
  w.seed((board) => { project({ doc: () => board }, P.root).projectSessionId = 'session-fishball-project-fbtest-replacement' })
  for (const [who, options] of Object.entries(BY)) {
    await refusedUnwritten(w, () => w.callProject(old, TOOL, { action: 'create', name: 'fbtest replaced', ...BRIEF, taskIds: [A, B] }, { turn: ++turns, ...options }), C.notAllowed, who)
  }
  const now = await w.projectInfo(P.root)
  opened(w, await w.callProject(now, TOOL, { action: 'create', name: 'fbtest bound', ...BRIEF, taskIds: [A, B] }, { turn: ++turns }), P.root, [A, B])
})
test('SUB-CALLER-EP-02 a Project\'s tool run by any other Agent (main\'s, a sibling\'s, its child\'s) is refused with nothing written, also in a turn with the owner\'s words', async (t) => {
  const w = await subWorld(t)
  const info = await w.infoOf(P.root)
  for (const other of [P.default, P.sib, P.child]) {
    const { agent } = await w.infoOf(other)
    const before = facts(w)
    const out = await w.callProject(info, TOOL, { action: 'create', name: 'fbtest foreign', ...BRIEF, taskIds: [A, B] }, { agent, turn: ++turns, ...ASKED })
    assert.deepEqual([out?.ok, facts(w)], [false, before], other + ': ' + json(out))
  }
})
test('SUB-CALLER-EP-03 a Project session\'s other actions, and words that are none, are refused project-not-allowed with nothing written', async (t) => {
  const w = await subWorld(t)
  for (const args of [{ action: 'start', id: P.own }, { action: 'rename', id: P.own, name: 'fbtest renamed' }, { action: 'list' }, { action: 'delete', id: P.own }, { action: 'unarchive', id: P.own }, { action: 'Create', name: 'fbtest', ...BRIEF }, {}]) {
    await refusedUnwritten(w, () => w.manage(P.root, TOOL, args, { turn: ++turns, ...ASKED }), C.notAllowed, json(args))
  }
})
test('SUB-CALLER-EP-04 main\'s create does not take taskIds: invalid-input, and nothing moves', async (t) => {
  const w = await subWorld(t)
  await refusedUnwritten(w, () => create(w, P.default, { taskIds: [T1.def] }, ASKED), C.invalid)
})

// ------------------------------------------------------------------------------------------------ wording, by meaning
const sentencesOf = (text) => String(text).replace(/[\u2018\u2019]/g, '\'').split(/(?<=[.!?])\s+|\n+/)
/** A meaning: what one sentence says together. */
const SAYS = Object.freeze({
  'at once when the owner asks': [/\bowner asks\b/i, /\bat once\b/i, /\bopen\b/i],
  'by itself with two unfinished tasks, and not in the first turn': [/\bby yourself\b/i, /\b2\b/, /\bunfinished tasks\b/i, /\bfirst turn\b/i],
  'the owner is told in one sentence': [/\btell the owner\b/i, /\bone sentence\b/i, /\bhow many tasks\b/i],
  'takeTasks undoes one': [/\btakeTasks\b/, /\bunfinished tasks\b/i],
  'undone when the owner does not want it': [/\bowner\b/i, /\bund(?:o|one)\b/i],
  'tasks go along in taskIds': [/\btaskIds\b/, /\bmove\b/i],
})
for (const taskSessions of [true, false]) {
  test('SUB-WORD-EP-01 (taskSessions ' + taskSessions + ') the Project guide and the tool each say the whole rule, and no text of a Project session or of main says that only main creates Projects', async (t) => {
    const w = await subWorld(t, { taskSessions })
    const own = await w.infoOf(P.root)
    const tool = own.tools.get(TOOL)
    for (const [where, text] of [['guide', guideText(own)], ['tool', tool.description]]) {
      for (const [meaning, patterns] of Object.entries(SAYS)) {
        assert.ok(sentencesOf(text).some((sentence) => patterns.every((pattern) => pattern.test(sentence))), where + ' does not say: ' + meaning + '\n' + text)
      }
    }
    assert.deepEqual(Object.keys(tool.parameters.properties).sort(), ['action', 'background', 'criteria', 'goal', 'icon', 'id', 'name', 'preset', 'takeTasks', 'taskIds'])
    for (const session of [own, await w.infoOf(P.default)]) {
      const text = guideText(session) + json([...session.tools.values()].map((each) => [each.description, each.parameters]))
      assert.doesNotMatch(text, /only (?:the )?main(?: session)? creates|project-create-main-only|ask main to create/i)
    }
  })
}
