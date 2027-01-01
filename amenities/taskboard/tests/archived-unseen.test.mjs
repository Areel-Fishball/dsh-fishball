// For every board tool an archived Project, and all below it, does not exist until the owner restores it: its answers are those for an id or
// path that never was (the owner, 2026-12-25 and 2026-12-26: no tool looks at archived ones any more; requirement only). The board stays whole
// for the owner's page and for the restore. A name is free again once its Project is archived, and the restored one gives way. Level: the real
// board row over ./project-archive/world.mjs (ROOT > OWN > CHILD, SIB beside OWN). Techniques: decision table (each tool x target, against the
// same call with a name that never was), state transition (archived -> restored, by the page and by DSH itself), EP (who asks), BVA (the cap).
import assert from 'node:assert/strict'
import test from 'node:test'
import { TB2A, evaluateContexts, guideText, projectRecord, taskRecord, tid } from './tb2a/world.mjs'
import { P, T1, W1, accepted, fixture, json, refused, withWords, work } from './ps1-worker/world.mjs'
import { project } from './ps1-worker/unstarted.mjs'
import { HIDDEN, LED, NEVER, archive, archiveWorld, bothAnswers, leftBy150, natively } from './project-archive/world.mjs'

const { read: READ, add: ADD, update: UPDATE, projectMessage: MESSAGE, project: PROJECT, projectExchange: ASK, projectSearch: SEARCH } = TB2A.tool
const WATCH = 'taskboard_watch'
const NOT_FOUND = 'project-not-found'
const BRIEF = Object.freeze({ goal: 'fbtest goal', criteria: 'fbtest criteria', background: 'fbtest background' })
const PROMPT = Object.freeze({ prompt: 'fbtest look', everyMinutes: 60 })
const OWN_PATH = HIDDEN.path
const main = (w, tool, args) => w.manage(P.default, tool, args)
const ids = (rows) => rows.map(({ id }) => id).sort()
const read = async (w, args = {}, from = P.default) => accepted(await w.manage(from, READ, args), 'read ' + json(args))
const contexts = async (w, from) => evaluateContexts(await w.infoOf(from)).map(({ text }) => text).join('\n')
const create = (w, args) => w.manage(P.default, PROJECT, { action: 'create', ...BRIEF, ...args }, { callId: 'call-fbtest-' + json(args) })
/** OWN, with CHILD, is in the archive with their open tasks, as 1.5.0 left them; `before` runs first. */
async function gone(t, before = async () => {}, options) {
  const w = await archiveWorld(t, options)
  await before(w)
  await leftBy150(w, P.own)
  assert.deepEqual([P.own, P.child].map(w.archived), [true, true], 'precondition')
  return w
}
/** `call(names)` is refused with `code` for the archived one, word for word as for one that never was; neither the board nor a session hears of it. */
async function unseen(w, call, code, label, hidden) {
  const before = w.frozen()
  const [gone, never] = await bothAnswers(call, hidden)
  refused(never, code, undefined, label + ', never there')
  assert.deepEqual(gone, never, label)
  assert.equal(w.frozen(), before, label + ': nothing written or sent')
}

const LEFT = Object.freeze({
  'with its sub-Project, by 1.5.0': (t) => gone(t),
  'in DSH\'s sidebar, its sub-Project going on below it': async (t) => { const w = await archiveWorld(t); await natively(w, P.own, true); assert.equal(w.archived(P.child), false, 'precondition'); return w },
})
for (const [how, left] of Object.entries(LEFT)) test('ARCHIVED-UNSEEN-EP-01 the reads of one archived ' + how + ': main\'s index, its counts and the parent\'s own read leave out both and their tasks; after the restore all is back', async (t) => {
  const w = await left(t)
  const board = await read(w)
  assert.deepEqual([ids(board.projects), ids(board.tasks)], [[P.default, P.root, P.sib].sort(), [T1.def, T1.sib].sort()])
  assert.deepEqual([board.unfinished, board.home.in_progress, board.projects.find(({ id }) => id === P.root).subtree.in_progress], [2, 2, 1], 'counts')
  const parent = await read(w, {}, P.root)
  assert.deepEqual([ids(parent.projects), parent.scope.subtree.in_progress], [[P.root, P.sib].sort(), 1])
  accepted(await w.restore(P.own))
  assert.deepEqual([(await read(w)).projects.length, ids((await read(w, { project: OWN_PATH })).tasks)], [5, [T1.done, T1.dropped, T1.own, T1.own2].sort()])
})
test('ARCHIVED-UNSEEN-EP-02 a card asked for by an id main still holds is silently left out, as one that never was, beside a card that is there', async (t) => {
  const w = await gone(t)
  const [out, never] = await bothAnswers(({ task }) => main(w, READ, { taskIds: [task, T1.def] }))
  assert.deepEqual([ids(accepted(out).tasks), out], [[T1.def], never])
})
for (const [who, from] of [['main', P.default], ['a Project session', P.root]]) {
  test('ARCHIVED-FIELD-EP-01 ' + who + ' has no way to look at archived ones: `archived` of the read and `scope` of the search are unknown fields, whatever they say, and neither tool declares them', async (t) => {
    const w = await gone(t)
    const { tools } = await w.infoOf(from)
    for (const [tool, field, values] of [[READ, 'archived', [true, false]], [SEARCH, 'scope', ['active', 'archived-descendants']]]) {
      const unknown = refused(await w.manage(from, tool, { fbtest: true }), 'invalid-input', 'fbtest')
      for (const value of values) assert.deepEqual(await w.manage(from, tool, { [field]: value }), { ...unknown, field }, tool + ' ' + json(value))
      assert.equal(Object.hasOwn(tools.get(tool).parameters.properties, field), false, tool + ' declares ' + field)
    }
  })
  test('ARCHIVED-FIELD-EP-02 ' + who + ': no guide, tool or field text tells how to look at archived Projects', async (t) => {
    const info = await (await archiveWorld(t)).infoOf(from)
    const told = [['the guide', guideText(info)], ...[...info.tools].map(([name, tool]) => [name, tool.description + json(tool.parameters)])]
    assert.deepEqual(told.filter(([, text]) => /archived\W{1,4}true|archived-descendants/i.test(text)).map(([where]) => where), [])
  })
}

const add = (tasks, args = {}) => [ADD, { ...args, tasks }]
const dependency = (taskId) => ({ reason: 'fbtest wait', hook: { kind: 'dependency', taskId } })
const TARGETS = Object.freeze({
  'reads it by id': [P.default, ({ id }) => [READ, { project: id }]],
  'reads it by path': [P.default, ({ path }) => [READ, { project: path }]],
  'reads what is below it': [P.default, ({ childId }) => [READ, { project: childId }]],
  'reads what is below it by path': [P.default, ({ childPath }) => [READ, { project: childPath }]],
  'its parent reads it': [P.root, ({ id }) => [READ, { project: id }], 'project-not-owned'],
  'its parent reads it by path': [P.root, ({ path }) => [READ, { project: path }], 'project-not-owned'],
  'messages it': [P.default, ({ id }) => [MESSAGE, { project: id, text: 'fbtest go on' }]],
  'messages it by path': [P.default, ({ path }) => [MESSAGE, { project: path, text: 'fbtest go on' }]],
  'creates under it': [P.default, ({ id }) => [PROJECT, { action: 'create', name: 'fbtest late', parent_project_id: id, ...BRIEF }]],
  'creates under what is below it': [P.default, ({ childId }) => [PROJECT, { action: 'create', name: 'fbtest late', parent_project_id: childId, ...BRIEF }]],
  'starts it': [P.default, ({ id }) => [PROJECT, { action: 'start', id }]],
  'main archives it again': [P.default, ({ id }) => [PROJECT, { action: 'archive', id }]],
  'the parent archives it again': [P.root, ({ id }) => [PROJECT, { action: 'archive', id }]],
  'adds a watch to it': [P.default, ({ id }) => add([{ kind: 'watching', watch: PROMPT }], { project: id })],
  'adds a watch to it by path': [P.default, ({ path }) => add([{ kind: 'watching', watch: PROMPT }], { project: path })],
  'asks it': [P.default, ({ id }) => [ASK, { action: 'ask', projectId: id, text: 'fbtest?' }]],
  'its parent asks it': [P.root, ({ id }) => [ASK, { action: 'ask', projectId: id, text: 'fbtest?' }]],
  'searches it': [P.default, ({ id }) => [SEARCH, { q: 'fbtest', projectId: id }]],
  'searches what is below it': [P.root, ({ childId }) => [SEARCH, { q: 'fbtest', projectId: childId }]],
  'moves a task to it': [P.default, ({ id }) => [UPDATE, { id: T1.def, project_id: id }]],
  'a sibling moves a task below it': [P.sib, ({ childId }) => [UPDATE, { id: T1.sib, project_id: childId }]],
  'changes a task of it': [P.default, ({ task }) => [UPDATE, { id: task, note: 'fbtest' }], 'task-not-in-project'],
  'its parent changes a task of it': [P.root, ({ task }) => [UPDATE, { id: task, note: 'fbtest' }], 'task-not-in-project'],
  'waits for a task of it': [P.default, ({ task }) => [UPDATE, { id: T1.def, status: 'blocked', block: dependency(task) }], 'invalid-input'],
})
for (const [label, [from, args, code = NOT_FOUND]] of Object.entries(TARGETS)) {
  test('ARCHIVED-UNSEEN-DT-01 a session that still holds its id or path ' + label + ': the very answer for one that never was, near matches and all, and nothing happens', async (t) => {
    const w = await gone(t)
    await unseen(w, (names) => w.manage(from, ...args(names)), code, label)
  })
}
test('ARCHIVED-UNSEEN-DT-02 a watch in an archived Project: main neither pauses, resumes, changes nor drops it, as one that never was; after the restore it does', async (t) => {
  let id
  const w = await gone(t, async (each) => { id = accepted(await each.manage(P.own, ADD, { tasks: [{ kind: 'watching', watch: PROMPT }] })).created[0].id })
  for (const [tool, args] of [[WATCH, { action: 'pause' }], [WATCH, { action: 'resume' }], [UPDATE, { watch: { everyMinutes: 5 } }], [UPDATE, { status: 'dropped' }]]) {
    await unseen(w, ({ task }) => main(w, tool, { id: task, ...args }), (await main(w, tool, { id: NEVER.task, ...args })).code, json(args), { ...HIDDEN, task: id })
  }
  accepted(await w.restore(P.own))
  accepted(await main(w, WATCH, { action: 'pause', id }), 'after the restore')
})
test('ARCHIVED-UNSEEN-DT-03 a task itself cannot wait for a task of an archived Project: refused as for one that never was', async (t) => {
  const w = await gone(t)
  await unseen(w, ({ task }) => w.own(T1.sib, 'taskboard_block_own', { taskId: T1.sib, block: dependency(task) }), 'invalid-input', 'task')
})
const wait = (taskId) => ({ status: 'blocked', block: dependency(taskId) })
/**
 * What the snapshot of `from`'s session says of the tasks that each of its tasks waits for: {taskId: status}. Main names them one by
 * one, a Project session in a list, since one wait may name several (DESIGN §46.4).
 */
const awaited = (text) => Object.fromEntries([...text.matchAll(/"dependsOn":(?:"([^"]+)","status":("[^"]*"|null)|(\[[^\]]*\]))/g)]
  .flatMap(([, id, status, list]) => (list ? JSON.parse(list).map((each) => [each.id, each.status]) : [[id, JSON.parse(status)]])))
test('ARCHIVED-UNSEEN-EP-03 the live snapshots: neither main\'s nor the parent\'s names an archived Project or its tasks; of one that a task still waits for they say what they say of a task that never was', async (t) => {
  const w = await gone(t, async (each) => {
    accepted(await each.manage(P.own, ADD, { tasks: [{ kind: 'watching', title: 'fbtest hidden watch', watch: PROMPT }] }))
    accepted(await each.manage(P.own, UPDATE, { id: T1.own2, ...wait(T1.own) }))
    accepted(await each.manage(P.default, UPDATE, { id: T1.def, ...wait(T1.own) }))
    accepted(await each.manage(P.sib, UPDATE, { id: T1.sib, ...wait(T1.child) }))
  })
  const texts = async () => Promise.all([P.default, P.root, P.sib].map((from) => contexts(w, from)))
  const [forMain, forParent, forSibling] = await texts()
  for (const text of [forMain, forParent]) for (const word of ['fbtest hidden watch', T1.own2, P.own, P.child]) assert.equal(text.includes(word), false, word + ': ' + text)
  // The same two waits, for a task no board ever had.
  const doc = w.doc()
  w.seed((next) => { for (const task of next.tasks) if ([T1.def, T1.sib].includes(task.id)) task.block.hook.taskId = NEVER.task })
  const [mainNever, , siblingNever] = (await texts()).map((text) => awaited(text)[NEVER.task])
  assert.notEqual(mainNever, undefined, 'precondition: main\'s snapshot names what never was')
  w.seed((next) => { next.tasks = doc.tasks })
  assert.deepEqual([awaited(forMain)[T1.own], awaited(forSibling)[T1.child], siblingNever], [mainNever, null, null])
})
test('ARCHIVED-UNSEEN-ST-01 a wait for a task of a Project archived meanwhile stays, with nobody unblocked or woken; after the restore the snapshot says the real status again, and the end of that task ends the wait as usual', async (t) => {
  const WOKEN = 'Dependency status changed'
  const w = await archiveWorld(t)
  accepted(await w.manage(P.default, UPDATE, { id: T1.def, ...wait(T1.own) }))
  const standing = () => json([w.task(T1.def), w.laneOf(T1.def).filter((r) => r.wake).map((r) => r.key)])
  const before = standing()
  await natively(w, P.own, true)
  assert.equal(standing(), before, 'archived')
  assert.equal(withWords(await w.taskTurn(T1.def), WOKEN).length, 0)
  accepted(await w.restore(P.own))
  assert.equal(awaited(await contexts(w, P.default))[T1.own], 'in_progress')
  assert.equal(w.task(T1.def).block.unlockedAt, undefined)
  accepted(await w.manage(P.own, UPDATE, { id: T1.own, status: 'dropped' }))
  assert.equal(withWords(await w.taskTurn(T1.def), WOKEN).length, 1, 'the wait ends')
})
test('ARCHIVED-UNSEEN-EP-04 a sub-Project that DSH\'s sidebar restored alone goes on by itself: its session reads and changes its own tasks, while main and the parent above still see neither', async (t) => {
  const w = await gone(t)
  await natively(w, P.child, false)
  // The board looks a moment after DSH announced the restore.
  await new Promise((resolve) => setTimeout(resolve, 600))
  assert.deepEqual([w.archived(P.own), w.archived(P.child)], [true, false], 'precondition')
  assert.deepEqual(ids((await read(w, {}, P.child)).tasks), [T1.child])
  accepted(await w.manage(P.child, UPDATE, { id: T1.child, note: 'fbtest on' }))
  accepted(await w.manage(P.child, ADD, { tasks: [work()] }))
  assert.equal((await read(w)).projects.some(({ id }) => [P.own, P.child].includes(id)), false)
  await unseen(w, ({ id }) => w.manage(P.child, ASK, { action: 'ask', projectId: id, text: 'fbtest?' }), NOT_FOUND, 'the archived one above')
  accepted(await w.manage(P.child, ASK, { action: 'ask', projectId: P.default, text: 'fbtest?' }), 'main above that')
})
test('ARCHIVED-UNSEEN-EP-05 a near match never names an archived Project', async (t) => {
  const w = await gone(t)
  const out = refused(await main(w, READ, { project: 'fbtest ps1w Root/fbtest nope' }), NOT_FOUND)
  assert.deepEqual([out.near_matches.map(({ id }) => id), out.hint], [[P.sib], undefined])
})
test('ARCHIVED-UNSEEN-EP-06 the owner\'s page keeps it: the board frame holds the archived Project with its tasks', async (t) => {
  const w = await gone(t)
  const route = '/api/fishball-taskboard/board'
  const page = await (await w.state.routes.get('GET ' + route)(new Request('http://localhost' + route))).json()
  assert.deepEqual([page.projects.find(({ id }) => id === P.own).archived, page.projects.length, page.tasks.some(({ id }) => id === T1.own)], [true, 5, true])
})

test('ARCHIVED-CAP-BVA-01 the open-task cap leaves out the tasks of archived Projects: with as many of them as the cap allows, live Projects still take tasks up to the cap and not one more; a restore over the cap goes through and counts them again', async (t) => {
  // Open: three in OWN and CHILD, one in SIB, one in Default.
  const w = await archiveWorld(t, { config: { taskSessions: true, maxOpenTasks: 3 } })
  const adds = () => w.manage(P.sib, ADD, { tasks: [work()] })
  refused(await adds(), W1.code.limit, undefined, 'precondition: all count while none is archived')
  await leftBy150(w, P.own)
  accepted(await adds(), 'the third open one')
  refused(await adds(), W1.code.limit, undefined, 'the fourth')
  accepted(await w.restore(P.own), 'restore over the cap')
  assert.deepEqual([w.archived(P.own), w.archived(P.child)], [false, false])
  accepted(await w.manage(P.sib, UPDATE, { id: T1.sib, status: 'dropped' }))
  refused(await adds(), W1.code.limit, undefined, 'they count again')
})

const NAME = 'fbtest ps1w Own'
const pathOf = async (w, id) => (await read(w)).projects.find((item) => item.id === id)?.project_path
for (const [how, restore] of Object.entries({ 'the page': async (w) => accepted(await w.restore(P.own)), 'DSH\'s own sidebar': (w) => natively(w, P.own, false) })) {
  test('ARCHIVED-NAME-ST-01 its name is free: a new Project beside it takes it and is the one the path means; restored by ' + how + ' the old one gets a number, and both are told apart', async (t) => {
    const w = await gone(t)
    const made = accepted(await create(w, { name: NAME, parent_project_id: P.root })).project
    assert.equal((await read(w, { project: OWN_PATH })).scope.project.id, made.id)
    await restore(w)
    // DSH only announces its restore, so the board looks a moment later.
    for (let i = 0; i < 100 && project(w, P.own).name === NAME; i += 1) await w.settle(2)
    assert.deepEqual([project(w, P.own).name, project(w, made.id).name], [NAME + ' (2)', NAME])
    assert.deepEqual([await pathOf(w, P.own), await pathOf(w, made.id)], [OWN_PATH + ' (2)', OWN_PATH])
  })
}
test('ARCHIVED-NAME-BVA-01 the number is the next free one, and a name at its longest is cut to fit; an untaken name comes back as it was', async (t) => {
  const LONG = 'fbtest ' + '长'.repeat(200 - 7)
  const LONE = 'p_10000000-0000-4000-8000-000000000071'
  const doc = fixture({ led: LED })
  const w = await archiveWorld(t, { doc: { ...doc, projects: [...doc.projects, projectRecord({ id: LONE, name: LONG })], tasks: [...doc.tasks, taskRecord({ id: tid(71), projectId: LONE, status: TB2A.status.done, closedAt: 1 })] } })
  const max = [...LONG].length
  await archive(w, LONE)
  accepted(await w.restore(LONE))
  assert.equal(project(w, LONE).name, LONG, 'untaken')
  await archive(w, LONE)
  accepted(await create(w, { name: LONG }))
  accepted(await create(w, { name: [...LONG].slice(0, max - 4).join('') + ' (2)' }))
  accepted(await w.restore(LONE))
  const { name } = project(w, LONE)
  assert.deepEqual([name.endsWith('长 (3)'), [...name].length], [true, max], name)
})
test('ARCHIVED-NAME-EP-01 a name an open Project has is still refused, for a create and for the owner\'s rename; the owner may give an open one an archived one\'s name', async (t) => {
  const w = await gone(t)
  refused(await create(w, { name: 'fbtest ps1w Sibling', parent_project_id: P.root }), 'project-name-taken')
  const rename = (projectId, name) => w.ownerPost('/api/fishball-taskboard/project/rename', { projectId, name })
  refused(await rename(P.own, 'fbtest ps1w Sibling'), 'project-name-taken')
  accepted(await rename(P.sib, NAME))
})
test('ARCHIVED-START-EP-01 main is not told that a sub-Project below an archived one needs a start; restored, it is', async (t) => {
  const LOST = 'p_10000000-0000-4000-8000-000000000072'
  const doc = fixture({ led: LED })
  const failed = { ...projectRecord({ id: LOST, name: 'fbtest lost', parent: P.own, status: 'start-failed' }), startNotice: { noticeId: 'project-start:fbtest' }, startTold: 1 }
  const w = await gone(t, undefined, { doc: { ...doc, projects: [...doc.projects, { ...failed, projectHandoff: { ...failed.projectHandoff, state: 'failed', lastError: 'fbtest-lost' } }] } })
  const lists = async () => (await contexts(w, P.default)).includes(LOST)
  assert.equal(await lists(), false)
  await unseen(w, ({ id }) => main(w, PROJECT, { action: 'start', id }), NOT_FOUND, 'start', { ...HIDDEN, id: LOST })
  accepted(await w.restore(P.own))
  assert.equal(await lists(), true)
})
