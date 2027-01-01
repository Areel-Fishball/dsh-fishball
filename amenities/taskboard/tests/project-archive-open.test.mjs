// A Project is archived only when no task is open in it or below it, whoever asks (owner, 2027-01-01: 「子项目做成只有在没有未完成任务的情况下
// 才能归档」, and for the page 「一样」; it replaces 2026-12-24), written by the test subagent from the requirements only: DESIGN §42.1 item 4.
// OPEN-RULE: what counts, for the owner's route and the parent's session; OPEN-REFUSAL: its shape; OPEN-RUNNING; OPEN-RACE: what comes in
// while an archive is under way; OPEN-DSH: DSH's own sidebar, which asks nobody; OPEN-150: what a board of 1.5.0 left.
// What an archive does besides is project-reclaim's, taking the tasks back (takeTasks) project-sub-open's, the page's dialog tbui-archive-legacy's.
// World: ./project-archive/world.mjs, ROOT (under main) > OWN > CHILD, SIB beside OWN; here every task of the fixture is closed but SIB's and main's.
// Techniques: decision table (caller x where the open task is), EP (open statuses, writers, leftovers), BVA (20/21 named), state
// transition (under way -> archived or refused; 1.5.0 -> started -> started again), error guessing (a write in front of the archive's).
import assert from 'node:assert/strict'
import test from 'node:test'
import { TB2A, pid, projectRecord, taskRecord, tid } from './tb2a/world.mjs'
import { P, T1, W1, accepted, clone, fixture, json, next, refused, seedSession, work } from './ps1-worker/world.mjs'
import { project, quietTask, shown } from './ps1-worker/unstarted.mjs'
import { aboutProject, archive, archiveWorld, natively, restores } from './project-archive/world.mjs'

const TOOL = TB2A.tool.project
const S = TB2A.status
const C = Object.freeze({ openWork: 'project-open-work', archived: 'project-archived' })
const OPEN = 'open-tasks'
const RUNNING = 'running'
const SHOWN = 20
const ROUTE = Object.freeze({ add: '/api/fishball-taskboard/task/add', reopen: '/api/fishball-taskboard/reopen' })
/** A sub-Project of OWN whose session never started. */
const X = pid(71)
const WATCH = Object.freeze({ prompt: 'fbtest look', everyMinutes: 60 })
const REVIEW = Object.freeze({ id: 'rv_fbtest_open', whatToReview: 'fbtest what', howToVerify: 'fbtest how', filedAt: 1, unchecked: true })
const DONE = Object.freeze({ status: S.done, closedAt: 1 })
/** The fixture's open tasks in OWN and CHILD. */
const INSIDE = Object.freeze([T1.own, T1.own2, T1.child])
const open = (n, projectId = P.own, more = {}) => taskRecord({ id: tid(n), projectId, taskSessionId: seedSession(tid(n)), ...more })

/** A board where OWN, CHILD and ROOT have closed tasks alone, and `tasks`. */
const board = (tasks = [], { unstarted = false } = {}) => {
  const doc = fixture({ patch: Object.fromEntries(INSIDE.map((id) => [id, { ...DONE, taskSessionId: seedSession(id) }])), tasks })
  return unstarted ? { ...doc, projects: [...doc.projects, projectRecord({ id: X, name: 'fbtest open Unstarted', parent: P.own, status: TB2A.session.status.startFailed })] } : doc
}
const openWorld = (t, tasks, { unstarted, ...options } = {}) => archiveWorld(t, { doc: board(tasks, { unstarted }), ...options })

const parentOf = (w, id) => project(w, id).parent_project_id ?? P.default
/** SIB, below ROOT, has an open task: closed where ROOT or SIB is archived. */
const closeSib = (w) => w.seed((doc) => Object.assign(doc.tasks.find((task) => task.id === T1.sib), DONE))
/** Everyone who may archive Project `id`. */
const BY = Object.freeze({
  'the owner on the page': (w, id) => w.byOwner(id),
  'its parent\'s session': (w, id) => w.manage(parentOf(w, id), TOOL, { action: 'archive', id }),
})
const openIn = (w, ids) => w.doc().tasks.filter((task) => ids.includes(task.project_id) && ![S.done, S.dropped].includes(task.status)).map((task) => task.id)
const named = (w, ids) => ids.map((id) => { const { title, project_id } = w.task(id); return { id, title, project_id } })
/** `run` is refused for the open tasks `ids`, with nothing written, archived, stopped, told or asked. */
async function refusedOpen(w, run, ids, label = '') {
  const facts = () => ({ doc: json(w.doc()), writes: w.writes().length, archive: w.requests('archive'), stops: w.stops(), archived: w.state.archivedProjects.size, lanes: w.io.project.length + w.io.task.length, cards: w.questions() })
  const before = facts()
  const out = refused(await run(), C.openWork, undefined, label)
  await w.settle(12)
  assert.deepEqual(facts(), before, label + ': nothing changed')
  assert.deepEqual([out.reason, out.count, out.tasks], [OPEN, ids.length, named(w, ids.slice(0, SHOWN))], label + ': ' + json(out))
  assert.ok(typeof out.hint === 'string' && out.hint.trim() !== '', label + ': a hint')
  assert.deepEqual(w.questions(), [], label + ': no card')
  return out
}
/** `out` archived `ids`, the selected one last, in one core call, and its parent was told once. */
function assertArchived(w, out, ids) {
  accepted(out, 'archived')
  assert.deepEqual(w.requests('archive').at(-1).projectSessionIds, ids.map(w.session))
  assert.deepEqual(ids.map(w.archived), ids.map(() => true))
  assert.equal(aboutProject(w, parentOf(w, ids.at(-1))).filter((r) => shown(w, r).includes(ids.at(-1))).length, 1, 'the final status')
  assert.deepEqual(w.questions(), [])
}

// ------------------------------------------------------------------------------------------------ what counts
/** The Project to archive, the one open task's place, and what goes along with it (none: refused). */
const WHERE = Object.freeze([
  ...[['in progress', {}], ['blocked', quietTask], ['awaiting review', { status: S.awaitingReview, review: REVIEW }], ['watching', { watching: true }]]
    .map(([status, more]) => ['one of its own, ' + status, P.own, P.own, more]),
  ['one of its sub-Project', P.own, P.child, {}],
  ['a watching one of its sub-Project', P.own, P.child, { watching: true }],
  ['one two levels down', P.root, P.child, {}],
  ['one of a sub-Project whose session never started', P.own, X, { taskSessionId: undefined }],
])
for (const [who, by] of Object.entries(BY)) {
  for (const [label, id, home, { watching = false, ...more }] of WHERE) {
    test('OPEN-RULE-DT-01 asked by ' + who + ' with one task open, ' + label + ': project-open-work, open-tasks, 1, that task by id, title and Project, and a hint; nothing is written, archived, stopped or asked. Once it is closed the Project is archived', async (t) => {
      const w = await openWorld(t, watching ? [] : [open(91, home, more)], { unstarted: home === X })
      if (id === P.root) closeSib(w)
      const task = watching ? accepted(await w.manage(home, TB2A.tool.add, { tasks: [{ kind: 'watching', watch: WATCH }] }), 'precondition: a watch').created[0].id : tid(91)
      await w.settle(12)
      assert.deepEqual(openIn(w, [id, home]), [task], 'precondition')
      await refusedOpen(w, () => by(w, id), [task], label)
      accepted(await w.ownerPost('/api/fishball-taskboard/drop', { taskId: task, expectedVersion: w.task(task).version }), 'the owner drops it')
      await w.settle(12)
      const out = await by(w, id)
      await w.settle(12)
      accepted(out, 'archived')
      assert.deepEqual([w.archived(id), w.requests('archive').length], [true, 1])
    })
  }
  test('OPEN-RULE-DT-02 asked by ' + who + ' with closed tasks alone in it and below it: archived with its sub-Project in one call, its parent told once, and no card', async (t) => {
    const w = await openWorld(t)
    const out = await by(w, P.own)
    await w.settle(12)
    assertArchived(w, out, [P.child, P.own])
    assert.deepEqual(w.stops(), { tasks: [], workers: [] })
  })
  test('OPEN-RULE-DT-03 asked by ' + who + ': the open tasks of a sub-Project that was archived before do not count, and it is not archived again', async (t) => {
    const w = await openWorld(t, [open(91, P.child)])
    await natively(w, P.child, true)
    const out = await by(w, P.own)
    await w.settle(12)
    accepted(out)
    assert.deepEqual([w.requests('archive').map((request) => request.projectSessionIds), w.task(tid(91)).project_id], [[[w.session(P.own)]], P.child])
  })
  test('OPEN-RULE-EP-01 asked by ' + who + ': the open tasks of its parent, of a sibling and of main do not count', async (t) => {
    const w = await openWorld(t, [open(91, P.root)])
    for (const id of [T1.sib, T1.def, tid(91)]) assert.equal(w.task(id).status, S.inProgress, 'precondition')
    accepted(await by(w, P.own))
    assert.equal(w.archived(P.own), true)
  })
  for (const count of [SHOWN, SHOWN + 1]) {
    test('OPEN-REFUSAL-BVA-01 asked by ' + who + ' with ' + count + ' open tasks, two Projects\': the true count, and ' + SHOWN + ' of them named', async (t) => {
      const ids = Array.from({ length: count }, (_, n) => 101 + n)
      const w = await openWorld(t, ids.map((n) => open(n, n % 2 ? P.own : P.child)))
      const out = refused(await by(w, P.own), C.openWork)
      assert.deepEqual([out.reason, out.count, out.tasks.length, new Set(out.tasks.map((task) => task.id)).size], [OPEN, count, SHOWN, SHOWN])
      for (const task of out.tasks) assert.deepEqual(task, named(w, [task.id])[0])
      assert.equal(w.archived(P.own), false)
    })
  }
}

// ------------------------------------------------------------------------------------------------ a session at work there
test('OPEN-RUNNING-DT-01 a parent\'s session waits while the Project\'s session or a sub-Project\'s runs: project-open-work, running, how many, a hint; an open task is told first; idle, it is archived', async (t) => {
  const w = await openWorld(t)
  for (const running of [[P.own], [P.child], [P.own, P.child]]) {
    for (const id of running) w.runningProject(id)
    const before = [json(w.doc()), w.requests('archive').length]
    const out = refused(await BY['its parent\'s session'](w, P.own), C.openWork, undefined, json(running))
    assert.deepEqual([out.reason, out.count, typeof out.hint, out.tasks], [RUNNING, running.length, 'string', undefined], json(out))
    assert.deepEqual([json(w.doc()), w.requests('archive').length], before)
    for (const id of running) w.runningProject(id, false)
  }
  w.runningProject(P.own)
  const [task] = accepted(await w.manage(P.own, TB2A.tool.add, { tasks: [work()] })).created
  await refusedOpen(w, () => BY['its parent\'s session'](w, P.own), [task.id], 'both')
  accepted(await w.finish(P.own, task.id))
  w.runningProject(P.own, false)
  accepted(await BY['its parent\'s session'](w, P.own))
})
test('OPEN-RUNNING-DT-02 the owner\'s archive does not wait for a session at work there, but is refused for an open task as well', async (t) => {
  const w = await openWorld(t, [open(91)])
  for (const id of [P.own, P.child]) w.runningProject(id)
  await refusedOpen(w, () => w.byOwner(P.own), [tid(91)])
  accepted(await w.finish(P.own, tid(91)))
  const out = await w.byOwner(P.own)
  await w.settle(12)
  assertArchived(w, out, [P.child, P.own])
})

// ------------------------------------------------------------------------------------------------ races
/** Core's next archive, that one alone, waits until `go()`; `refuse`: and is then refused. `reached`: core was asked. */
function holdArchive(w, { refuse = false } = {}) {
  const [gate, reached] = [Promise.withResolvers(), Promise.withResolvers()]
  const member = w.core.instance.projectSessions
  const original = member.archive
  member.archive = async (request) => {
    member.archive = original
    reached.resolve()
    await gate.promise
    return refuse ? { ok: false, code: 'archive-failed' } : original(request)
  }
  return { reached: reached.promise, go: gate.resolve }
}
/** The board's next write waits on the disk until `go()`. */
function holdWrite(w) {
  const [gate, reached] = [Promise.withResolvers(), Promise.withResolvers()]
  const { global } = w.domain
  const { set } = global
  global.set = async (doc) => { global.set = set; reached.resolve(); await gate.promise; return set(doc) }
  return { reached: reached.promise, go: gate.resolve }
}
/** Every way an open task comes into OWN or CHILD; each on a task of its own. */
const WRITERS = Object.freeze({
  'its own session adds one': (w) => w.manage(P.own, TB2A.tool.add, { tasks: [work()] }),
  'its own session adds a watch': (w) => w.manage(P.own, TB2A.tool.add, { tasks: [{ kind: 'watching', watch: WATCH }] }),
  'its sub-Project\'s session adds one': (w) => w.manage(P.child, TB2A.tool.add, { tasks: [work()] }),
  'the owner adds one on the page': (w) => w.ownerPost(ROUTE.add, { projectId: P.own, goal: next('owner goal') }),
  'the owner reopens a finished one': (w) => w.ownerPost(ROUTE.reopen, { taskId: T1.own, expectedVersion: w.task(T1.own).version, instruction: 'fbtest again' }),
})
for (const [who, by] of Object.entries(BY)) {
  for (const refuse of [false, true]) {
    test('OPEN-RACE-ST-01 asked by ' + who + ', DSH is still archiving: ' + Object.keys(WRITERS).length + ' ways to bring an open task in are each refused project-archived, other Projects\' writes go on; ' + (refuse ? 'DSH refuses in the end: the Project is active, its parent is told nothing, and the same calls work again' : 'the archive stands, and nothing open is in it'), async (t) => {
      const w = await openWorld(t, [open(91, P.root)])
      const held = holdArchive(w, { refuse })
      const archiving = by(w, P.own)
      await held.reached
      for (const [label, write] of Object.entries(WRITERS)) refused(await write(w), C.archived, undefined, label)
      refused(await w.manage(P.root, W1.update, { id: tid(91), project_id: P.own }), C.archived, undefined, 'its parent moves one in')
      assert.deepEqual([openIn(w, [P.own, P.child]), w.task(tid(91)).project_id], [[], P.root])
      for (const manager of [P.sib, P.root]) accepted(await w.manage(manager, TB2A.tool.add, { tasks: [work()] }), manager)
      accepted(await w.manage(P.default, 'taskboard_memo', { text: 'fbtest memo' }), 'main')
      held.go()
      const out = await archiving
      await w.settle(12)
      if (!refuse) {
        assertArchived(w, out, [P.child, P.own])
        assert.deepEqual(openIn(w, [P.own, P.child]), [])
        return
      }
      assert.equal(out?.ok, false, json(out))
      assert.deepEqual([[P.own, P.child].map(w.archived), aboutProject(w, P.root)], [[false, false], []])
      for (const [label, write] of Object.entries(WRITERS)) accepted(await write(w), label)
      accepted(await w.manage(P.root, W1.update, { id: tid(91), project_id: P.own }), 'its parent moves one in')
      assert.equal(openIn(w, [P.own, P.child]).length, Object.keys(WRITERS).length + 1)
    })
  }
  test('OPEN-RACE-EG-01 asked by ' + who + ' while a write that adds a task there is still on its way to the disk: that write stands, the archive is refused for its task, and DSH is asked nothing', async (t) => {
    const w = await openWorld(t)
    const held = holdWrite(w)
    const adding = w.manage(P.own, TB2A.tool.add, { tasks: [work()] })
    await held.reached
    const archiving = by(w, P.own)
    await w.settle(12)
    assert.deepEqual(openIn(w, [P.own]), [], 'precondition: not stored yet')
    held.go()
    const [{ id }] = accepted(await adding, 'the add').created
    const out = refused(await archiving, C.openWork)
    await w.settle(12)
    assert.deepEqual([out.reason, out.count, out.tasks], [OPEN, 1, named(w, [id])], json(out))
    assert.deepEqual([w.requests('archive'), [P.own, P.child].map(w.archived), w.task(id).status, aboutProject(w, P.root)], [[], [false, false], S.inProgress, []])
    accepted(await w.manage(P.own, TB2A.tool.add, { tasks: [work()] }), 'and it takes tasks as before')
  })
}
test('OPEN-RACE-EG-02 the archives of two Projects at once: each takes no task while its own is under way, the other\'s end does not let one in', async (t) => {
  const w = await openWorld(t)
  closeSib(w)
  const first = holdArchive(w)
  const own = w.byOwner(P.own)
  await first.reached
  accepted(await w.byOwner(P.sib), 'the other')
  refused(await WRITERS['its own session adds one'](w), C.archived)
  first.go()
  accepted(await own)
  assert.deepEqual([P.own, P.sib].map(w.archived), [true, true])
})
for (const [who, adder] of [['the Project\'s session', P.own], ['its sub-Project\'s', P.child]]) {
  test('OPEN-RACE-EG-03 a call of ' + who + ' that was still running in its cut turn adds a task once the archive is over: refused project-archived, since only DSH\'s sidebar and 1.5.0 leave open tasks in an archived Project', async (t) => {
    const w = await openWorld(t)
    w.runningProject(adder)
    accepted(await w.byOwner(P.own))
    const out = await w.manage(adder, TB2A.tool.add, { tasks: [work()] })
    assert.deepEqual([out?.ok, out?.code, openIn(w, [P.own, P.child])], [false, C.archived, []], json(out))
  })
}

test('OPEN-RACE-EG-04 a call of the Project\'s session that was still running in its cut turn takes its sub-Project back once DSH\'s sidebar has archived it: refused project-archived with nothing moved; after the restore it goes through', async (t) => {
  const w = await openWorld(t, [open(91, P.child)])
  w.runningProject(P.own)
  await natively(w, P.own, true)
  for (const takeTasks of [true, false]) {
    refused(await w.manage(P.own, TOOL, { action: 'archive', id: P.child, takeTasks }), C.archived)
    assert.deepEqual([w.task(tid(91)).project_id, w.archived(P.child)], [P.child, false])
  }
  w.runningProject(P.own, false)
  accepted(await w.restore(P.own))
  accepted(await w.manage(P.own, TOOL, { action: 'archive', id: P.child, takeTasks: true }))
  assert.deepEqual([w.task(tid(91)).project_id, w.archived(P.child)], [P.own, true])
})

// ------------------------------------------------------------------------------------------------ DSH's own sidebar
test('OPEN-DSH-ST-01 DSH\'s own sidebar archives a Project with open tasks: it stands, its tasks are at rest and those of the Project below go on, no card, and its parent is told once how many are unfinished; restored there, each is told once to go on', async (t) => {
  const w = await openWorld(t, [open(91), open(92), open(93, P.child)])
  await natively(w, P.own, true)
  const [mine, below] = [[tid(91), tid(92)], tid(93)]
  assert.deepEqual([w.archived(P.own), openIn(w, [P.own]), w.stops().tasks.sort(), w.questions()], [true, mine, mine, []])
  assert.deepEqual([...mine, below].map(w.standing), [true, true, false])
  const told = aboutProject(w, P.root)
  assert.equal(told.length, 1, json(told.map((r) => shown(w, r))))
  assert.match(shown(w, told[0]), /\b2\b[^\d\n]{0,12}unfinished|unfinished[^\d\n]{0,12}\b2\b/i)
  accepted(await w.restore(P.own), 'the owner restores it on the page')
  assert.deepEqual([...mine, below].map((id) => [w.standing(id), restores(w, id).length]), [[false, 1], [false, 1], [false, 0]])
})

// ------------------------------------------------------------------------------------------------ a board of 1.5.0
const REQUEST = Object.freeze({ id: 'pa_fbtest', at: 1 })
/** That board: `marks` on the Projects' records. */
const of150 = (tasks, marks) => { const doc = board(tasks); return { ...doc, projects: doc.projects.map((item) => ({ ...item, ...marks[item.id] })) } }
const sessionIn = (doc, id) => doc.projects.find((item) => item.id === id).projectSessionId
const asked = (w) => w.doc().projects.filter((item) => item.archiveRequest !== undefined).map((item) => item.id)
for (const [label, id, manager] of [['a Project session', P.own, P.root], ['main, about a Project at Home', P.root, P.default]]) {
  test('OPEN-150-ST-01 a 1.5.0 board on which the owner was still asked by ' + label + ': after the start the request is gone, no card asks, that session alone is told once, naming the Project, and the Project goes on; the next start tells nobody', async (t) => {
    const w = await archiveWorld(t, { doc: of150([open(91)], { [id]: { archiveRequest: clone(REQUEST) } }) })
    const told = (world) => [P.default, P.root, P.own, P.child, P.sib].flatMap((each) => aboutProject(world, each).map((r) => [each, shown(world, r).includes(id)]))
    assert.deepEqual([asked(w), w.questions(), told(w), w.archived(id)], [[], [], [[manager, true]], false])
    assert.ok(shown(w, aboutProject(w, manager)[0]).includes(project(w, id).name))
    assert.equal((await w.projectTurn(manager)).filter((r) => r.wake && r.text.includes(id)).length, 1, 'read once')
    const later = await w.restarted()
    assert.deepEqual([asked(later), later.questions(), told(later)], [[], [], []], 'the next start')
    await refusedOpen(later, () => BY['its parent\'s session'](later, P.own), [tid(91)], 'the rule of now')
  })
}
test('OPEN-150-ST-02 the same for a Project that was archived meanwhile: the request is gone and nobody is told, also after its restore', async (t) => {
  const doc = of150([open(91)], { [P.own]: { archiveRequest: clone(REQUEST) } })
  const w = await archiveWorld(t, { doc, archived: [sessionIn(doc, P.own)] })
  const told = () => [P.default, P.root, P.own, P.child, P.sib].flatMap((each) => aboutProject(w, each))
  assert.deepEqual([asked(w), w.questions(), told(), w.archived(P.own)], [[], [], [], true])
  accepted(await w.restore(P.own))
  assert.deepEqual([w.questions(), told()], [[], []])
})
/** OWN, archived on 1.5.0 in the middle of its turn and of one task's, with its sub-Project; every one of them has an open task. */
const archived150 = (tasks = [open(91), open(92), open(93, P.child)]) => {
  const doc = of150(tasks, { [P.own]: { cut: true, cutTasks: [tid(91)] }, [P.child]: { archivedWith: P.own } })
  return { doc, archived: [P.own, P.child].map((id) => sessionIn(doc, id)) }
}
test('OPEN-150-ST-03 a Project archived on 1.5.0 with open tasks, its sub-Project along: they are at rest after the start; the restore brings both back, and each task and the session whose turn was cut is told once to go on, not again after another start', async (t) => {
  const w = await archiveWorld(t, archived150())
  const ids = [91, 92, 93].map(tid)
  assert.deepEqual([ids.map(w.standing), openIn(w, [P.own, P.child]), ids.map((id) => restores(w, id).length)], [[true, true, true], ids, [0, 0, 0]])
  accepted(await w.restore(P.own))
  assert.deepEqual([[P.own, P.child].map(w.archived), ids.map(w.standing)], [[false, false], [false, false, false]])
  assert.deepEqual([...ids.map((id) => restores(w, id).length), ...[P.own, P.child].map((id) => aboutProject(w, id).length)], [1, 1, 1, 1, 0])
  for (const id of ids) assert.equal((await w.taskTurn(id)).filter((r) => /restored/i.test(r.text)).length, 1, id)
  await w.projectTurn(P.own)
  const later = await w.restarted()
  assert.deepEqual([...ids.map((id) => restores(later, id).length), ...[P.own, P.child].map((id) => aboutProject(later, id).length)], [0, 0, 0, 0, 0])
})
for (const [who, by] of Object.entries(BY)) {
  test('OPEN-150-ST-04 of the two, the Project alone is restored in DSH\'s sidebar: asked by ' + who + ', the sub-Project that stays archived does not count, and the Project is archived', async (t) => {
    const w = await archiveWorld(t, archived150([open(93, P.child)]))
    await natively(w, P.own, false)
    await new Promise((resolve) => setTimeout(resolve, 600))
    await w.settle(12)
    assert.deepEqual([P.own, P.child].map(w.archived), [false, true], 'precondition')
    const before = w.requests('archive').length
    accepted(await by(w, P.own), 'archived')
    await w.settle(12)
    assert.deepEqual([w.requests('archive').length - before, w.archived(P.own), openIn(w, [P.child])], [1, true, [tid(93)]])
  })
}
test('OPEN-150-DT-01 a Project above one that 1.5.0 archived with open tasks is archived: they do not count', async (t) => {
  const { doc, archived } = archived150()
  doc.tasks = doc.tasks.map((task) => (task.id === T1.sib ? { ...task, ...DONE } : task))
  const w = await archiveWorld(t, { doc, archived })
  const out = await archive(w, P.root)
  assert.deepEqual(out.sessions, [P.sib, P.root].map(w.session))
  assert.deepEqual(openIn(w, [P.own, P.child]), [91, 92, 93].map(tid), 'they stay where they are')
})
