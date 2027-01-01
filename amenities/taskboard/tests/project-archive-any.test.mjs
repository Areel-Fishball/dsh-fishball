// What rests in the archive, and how it comes back (the owner, 2026-12-24, and the rule on open tasks of 2027-01-01), written by the
// test subagent from the requirements only. The page archives a Project only with nothing open in it or below it; its active
// sub-Projects go along in one core call and come back with it. Open tasks are archived in two ways only: by DSH's own sidebar, which
// asks nobody and stops what works in that one Project, and on a board that 1.5.0 left, whose archive took the open tasks and the
// sub-Projects along. Either way nothing reaches such a task until the restore, which tells each that has something to do once.
// Main path; who may archive what, and the refusals, are project-archive-open.test.mjs and project-reclaim.test.mjs.
// World: ./project-archive/world.mjs. Techniques: decision table (kind of task x way into the archive x told at the restore), state
// transition (archived -> restarted -> restored; along / earlier alone), EP (stops that fail, starts the archive meets).
import assert from 'node:assert/strict'
import test from 'node:test'
import { TB2A } from './tb2a/world.mjs'
import { P, QUESTION, T1, TARGET, W1, accepted, ensured, holdEnsures, json, next, refused, sessionsOf, until, withWords, work } from './ps1-worker/world.mjs'
import { viewOf } from './script-watch/world.mjs'
import { LED, ROUTE, aboutProject, archive, archiveWorld, current, finished, leftBy150, natively, restores } from './project-archive/world.mjs'

const S = TB2A.status
const O = W1.outcome
const WORKER = 'session-fbtest-archive-any'
const REVIEW = Object.freeze({ whatToReview: 'fbtest what', howToVerify: 'fbtest how' })
const WATCH = Object.freeze({ prompt: 'fbtest look', everyMinutes: 60 })
/** Long enough for the archive to come first. */
const HOOK_MS = 1_200
const ID = T1.own
const change = async (w, id, args, manager = P.own) => accepted(await w.manage(manager, W1.update, { id, ...args }), json(args))
const blockedOn = (hook) => (w) => change(w, ID, { status: S.blocked, block: { reason: 'fbtest wait', hook: hook() } })
const unlocked = (w) => until(() => w.task(ID).block?.unlockedAt, 'the hook resolves')
/** DSH's own sidebar archives OWN, whose board stops its work; `options`: archive's. */
const bySidebar = (w, options = {}) => archive(w, P.own, { ...options, by: () => natively(w, P.own, true) })
const message = next('a message its session has not read')
const feedback = next('send back')

/**
 * The task before the archive (`before` may answer another id) and what happens meanwhile (`during`). `told`: how many messages of
 * the restore it gets; `held`: words that wait for the restore; `stays`: still stopped after it; `ownWakes`: all that wakes it then.
 */
const TASKS = Object.freeze({
  'running, with a work session at work': { before: (w) => w.worker(ID, WORKER, 'running'), workers: [WORKER], told: 1, ownWakes: 1 },
  'in progress and idle, a message of its manager unread': { before: async (w) => accepted(await w.act(P.own, W1.action.message, { taskId: ID, text: message })), told: 1, held: message },
  'awaiting review': { before: (w) => change(w, ID, { status: S.awaitingReview, review: REVIEW }), told: 0, ownWakes: 0 },
  'awaiting review and sent back meanwhile': {
    before: (w) => change(w, ID, { status: S.awaitingReview, review: REVIEW }),
    during: async (w) => { accepted(await w.ownerPost(ROUTE.sendBack, { taskId: ID, reviewId: w.task(ID).review.id, feedback })); assert.equal(w.task(ID).status, S.inProgress, 'stored') },
    told: 1, held: feedback,
  },
  'blocked on a time that does not come': { before: blockedOn(() => ({ kind: 'time', at: '2099-01-01T00:00:00Z' })), told: 0, ownWakes: 0 },
  'blocked on a time that comes meanwhile': { before: blockedOn(() => ({ kind: 'time', at: new Date(Date.now() + HOOK_MS).toISOString() })), during: unlocked, told: 1 },
  'blocked on a task of another Project, done meanwhile': { before: blockedOn(() => ({ kind: 'dependency', taskId: T1.sib })), during: async (w) => { accepted(await w.finish(P.sib, T1.sib)); await unlocked(w) }, told: 1 },
  'blocked on the owner, who answers its card meanwhile': { before: blockedOn(() => ({ kind: 'userFeedback', question: QUESTION })), during: async (w) => { await w.ownerAnswers(); await unlocked(w) }, told: 1, held: QUESTION.options[0].label },
  'a watching task': { before: async (w) => accepted(await w.manage(P.own, TB2A.tool.add, { tasks: [{ kind: 'watching', watch: WATCH }] })).created[0].id, unled: true, told: 0 },
  'only waiting for the watch its own session set': { before: async (w) => { accepted(await w.own(ID, 'taskboard_watch_own', { taskId: ID, watch: WATCH })) }, told: 0, ownWakes: 0 },
  'stopped by its manager': { before: async (w) => { accepted(await w.act(P.own, W1.action.stop, { taskId: ID })) }, stays: true, told: 0 },
  'stopped by the owner': { before: async (w) => { await w.taskTurn(ID, O.stopped) }, stays: true, told: 0 },
  'without a session': { led: LED.filter((id) => id !== ID), before: async () => {}, unled: true, told: 0 },
})
const WAYS = Object.freeze({
  'in DSH\'s sidebar': { rest: bySidebar, stops: true },
  'by 1.5.0': { rest: (w, options) => leftBy150(w, P.own, options), stops: false },
})
for (const [way, { rest, stops }] of Object.entries(WAYS)) for (const [kind, { led, before, workers = [], during, unled = false, told, held, stays = false, ownWakes }] of Object.entries(TASKS)) {
  test('ARCHIVE-TASK-DT archived ' + way + ', a task ' + kind + ': its status stays, it is held as a stopped one and nobody hears of it; restored it is told ' + (told ? 'once' : 'nothing') + (held ? ' and gets what was held' : '') + (stays ? ', and stays stopped' : ''), async (t) => {
    const w = await archiveWorld(t, { led })
    const made = await before(w)
    const id = kind === 'a watching task' ? made : ID
    const { status } = w.task(id)
    const managers = () => [P.own, P.root, P.default].map((manager) => w.managerLane(manager, id).filter((r) => r.wake).length)
    const [heard, { tasks: stopped, workers: ended }] = [managers(), w.stops()]
    await rest(w, { cut: unled ? [] : [id] })
    assert.deepEqual([w.archived(P.own), w.task(id).status, w.standing(id)], [true, status, true])
    const now = w.stops()
    // 1.5.0 had stopped them itself. One that is stopped already may be stopped again or not.
    if (stops && !stays) assert.equal(now.tasks.slice(stopped.length).filter((x) => x === id).length, unled ? 0 : 1, 'its session is stopped: ' + json(now.tasks))
    assert.deepEqual(now.workers.slice(ended.length), stops ? workers : [], 'and its work sessions')
    await during?.(w)
    if (!unled) await w.taskTurn(id)
    await w.settle(12)
    assert.deepEqual([w.standing(id), current(w, id), (await viewOf(w, id)).leadFailure, managers()], [true, [], undefined, heard], 'while it is archived')
    accepted(await w.restore(P.own), 'restore')
    assert.deepEqual([w.standing(id), restores(w, id).length], [stays, told])
    if (ownWakes !== undefined) assert.equal(current(w, id).length, ownWakes, 'nothing else wakes it')
    if (unled) return assert.deepEqual([w.laneOf(id), w.taskCalls.ensure], [[], []])
    const got = await w.taskTurn(id)
    if (held) assert.equal(withWords(got, held).length, 1, json(got.map((r) => r.text)))
    for (let i = 0; i < 2; i += 1) await w.taskTurn(id)
    assert.equal(restores(w, id).length, told, 'and never again')
  })
}

const OWN_WATCH = (w) => w.own(ID, 'taskboard_watch_own', { taskId: ID, watch: WATCH }).then((out) => accepted(out, 'precondition: its own watch'))
/** How the archive came for a task with a watch of its own that was in the middle of a turn; it goes the same way, or on the page. */
const CUT = Object.freeze({
  'in DSH\'s sidebar': { native: true },
  'in DSH\'s sidebar, with a restart in between': { native: true, restart: true },
  'by 1.5.0': {},
  'by 1.5.0, with a restart in between': { restart: true },
})
for (const [how, { restart = false, native = false }] of Object.entries(CUT)) {
  test('ARCHIVE-WATCH-ST archived ' + how + ' in the middle of its turn, a task whose own watch runs is told once at the restore, one that only waits for its watch is told nothing; idle at the next archive it is told nothing more', async (t) => {
    const first = await archiveWorld(t)
    await OWN_WATCH(first)
    accepted(await first.own(T1.own2, 'taskboard_watch_own', { taskId: T1.own2, watch: WATCH }))
    await (native ? bySidebar(first, { busy: [ID], cut: [ID] }) : leftBy150(first, P.own, { busy: [ID] }))
    assert.deepEqual([restores(first, ID).length, current(first, ID)], [0, []], 'at rest')
    const w = restart ? await first.restarted() : first
    const back = async () => {
      if (!native) return accepted(await w.restore(P.own))
      await natively(w, P.own, false)
      await new Promise((resolve) => setTimeout(resolve, 600))
    }
    const told = () => [ID, T1.own2].map((id) => restores(w, id).length)
    await back()
    if (native) await until(() => told()[0], 'the task is told')
    assert.deepEqual(told(), [1, 0])
    for (let i = 0; i < 3; i += 1) await w.taskTurn(ID)
    await bySidebar(w)
    await back()
    assert.deepEqual(told(), [1, 0], 'idle the next time')
  })
}

const never = () => new Promise(() => {})
/** What the stops of an archive in DSH's sidebar meet: it neither waits for them nor fails with them. */
const STOPS = Object.freeze({
  'a work session\'s DSH never answers': (w) => w.io.stopPlan.set(WORKER, never),
  'a work session\'s stop throws': (w) => w.io.stopPlan.set(WORKER, 'throw'),
  'a work session\'s DSH is away': (w) => w.connect(false),
  'core cannot stop a task\'s session': (w) => { w.core.instance.taskSessions.stopActivity = async () => { throw new Error('fbtest stop failure') } },
  'core never answers a task\'s stop': (w) => { w.core.instance.taskSessions.stopActivity = never },
})
for (const [label, plan] of Object.entries(STOPS)) {
  test('ARCHIVE-STOP-EP ' + label + ': the session above is told of the archive all the same, the task rests, and is told once at the restore', async (t) => {
    const w = await archiveWorld(t)
    await w.worker(ID, WORKER, 'running')
    await plan(w)
    await natively(w, P.own, true)
    assert.deepEqual([w.archived(P.own), w.standing(ID), aboutProject(w, P.root).length], [true, true, 1])
    accepted(await w.restore(P.own), 'restore')
    assert.equal(restores(w, ID).length, 1)
  })
}

test('ARCHIVE-WORK-ST no work session is started, attached by a start or given new work for a task of an archived Project; another Project\'s is, and the task\'s again after the restore', async (t) => {
  const w = await archiveWorld(t)
  const at = { targetId: TARGET.targetId, endpointEpoch: TARGET.endpointEpoch }
  const other = WORKER + '-new'
  await w.worker(ID, WORKER)
  w.io.workers.set(other, 'idle')
  const calls = [() => w.port().check({ taskId: ID }), () => w.port().workSession({ taskId: ID, ...at, sessionId: WORKER, order: true }), () => w.port().attach({ taskId: ID, ...at, sessionId: other })]
  await bySidebar(w)
  const before = json(w.doc())
  for (const call of calls) refused(await call(), 'TASK_STOPPED')
  assert.equal(json(w.doc()), before, 'nothing written')
  accepted(await w.port().check({ taskId: T1.sib }), 'another Project\'s task')
  accepted(await w.restore(P.own))
  for (const call of calls) accepted(await call(), 'restored')
})

test('ARCHIVE-START-ST a start core is still busy with when its Project is archived: the session is stopped once it is there, gets nothing, and is told once at the restore', async (t) => {
  const w = await archiveWorld(t, { led: LED.filter((id) => id !== ID) })
  const release = holdEnsures(w)
  const starting = w.act(P.own, W1.action.start, { taskId: ID })
  await w.settle()
  assert.equal(w.sessionOf(ID), null, 'precondition: not there yet')
  await bySidebar(w)
  release()
  await starting
  await w.settle(12)
  const session = w.sessionOf(ID)
  assert.ok(session, 'bound')
  assert.ok(w.io.stopActivity.some((call) => call.taskId === ID && call.sessionId === session), json(w.io.stopActivity))
  assert.deepEqual([w.standing(ID), current(w, ID)], [true, []])
  accepted(await w.restore(P.own))
  assert.equal(restores(w, ID).length, 1)
})

test('ARCHIVE-START-ST (restart) a start that had not reached its session is not run by the board started again while its Project is archived, another Project\'s is; the restore runs it, in the one session reserved for it', async (t) => {
  const w = await archiveWorld(t, { taskSessions: true })
  holdEnsures(w)
  for (const manager of [P.own, P.sib]) void w.manage(manager, TB2A.tool.add, { tasks: [work()] })
  await w.settle(12)
  const added = (projectId) => w.doc().tasks.findLast((task) => task.project_id === projectId).id
  const [mine, other] = [added(P.own), added(P.sib)]
  assert.ok(![...LED].includes(mine) && ![...LED].includes(other), 'precondition: added')
  await natively(w, P.own, true)
  const later = await w.restarted()
  assert.deepEqual(ensured(later), [other])
  accepted(await later.restore(P.own))
  const session = later.sessionOf(mine)
  assert.ok(session, 'started')
  assert.deepEqual(sessionsOf([w, later], mine), [session], 'in the session reserved for it')
})

test('ARCHIVE-ALONG-ST finished Projects archived on the page: one core call, the selected one last; the restore brings back the sub-Projects archived along with it, not one archived earlier on its own, and one that DSH\'s sidebar restored first stays as it is', async (t) => {
  const w = await archiveWorld(t, { doc: finished([T1.own, T1.own2, T1.child, T1.sib]) })
  await archive(w, P.sib)
  const { sessions } = await archive(w, P.root)
  const [{ projectId, projectSessionIds }] = w.requests('archive').slice(1)
  assert.deepEqual([w.requests('archive').length, projectId, projectSessionIds.at(-1), [...projectSessionIds].sort()], [2, P.root, w.session(P.root), [P.root, P.own, P.child].map(w.session).sort()], 'one call, the selected one last')
  assert.deepEqual([...sessions].sort(), [...projectSessionIds].sort())
  await assertBroughtBack(w, 0)
})
test('ARCHIVE-ALONG-ST Projects with open tasks that 1.5.0 archived along come back the same way, and each time only the tasks of those restored are told', async (t) => {
  const w = await archiveWorld(t)
  await leftBy150(w, P.sib)
  await leftBy150(w, P.root)
  await assertBroughtBack(w, 1)
})
/** ROOT was archived with OWN and CHILD, SIB before: CHILD is restored alone in DSH's sidebar, then ROOT and SIB on the page; each open task is told `count` times. */
async function assertBroughtBack(w, count) {
  const told = () => [T1.own, T1.own2, T1.child, T1.sib].map((id) => restores(w, id).length)
  const counts = (...those) => those.map((n) => n * count)
  await natively(w, P.child, false)
  // The board looks a moment after DSH announced the restore.
  await new Promise((resolve) => setTimeout(resolve, 600))
  assert.deepEqual([told(), w.standing(T1.own)], [counts(0, 0, 1, 0), true], 'one alone')
  accepted(await w.restore(P.root))
  assert.deepEqual([w.requests('unarchive').length, w.requests('unarchive').at(-1).projectSessionIds, told()], [1, [P.root, P.own].map(w.session), counts(1, 1, 1, 0)], 'the rest')
  assert.deepEqual([P.root, P.own, P.child, P.sib].map(w.archived), [false, false, false, true])
  accepted(await w.restore(P.sib))
  assert.deepEqual([w.requests('unarchive').at(-1).projectSessionIds, told()], [[w.session(P.sib)], counts(1, 1, 1, 1)])
}

test('ARCHIVE-RESTART-ST a board that 1.5.0 left is opened: the tasks of its archived Projects stay held and none is started; the restore still knows what was archived along and which session was at work, and tells each once, also over another restart', async (t) => {
  const w = await archiveWorld(t)
  await leftBy150(w, P.sib)
  await leftBy150(w, P.root, { running: [P.root], cut: [ID] })
  const later = await w.restarted()
  await later.taskTurn(ID)
  assert.deepEqual([[T1.own, T1.child, T1.sib, T1.def].map(later.standing), current(later, ID), ensured(later)], [[true, true, true, false], [], []])
  accepted(await later.restore(P.root))
  const [{ projectSessionIds }] = later.requests('unarchive')
  assert.deepEqual([projectSessionIds[0], [...projectSessionIds].sort()], [w.session(P.root), [P.root, P.own, P.child].map(w.session).sort()])
  const last = await later.restarted()
  const occurrences = (records) => new Set([later, last].flatMap(records).map((r) => r.key)).size
  assert.deepEqual([T1.own, T1.own2, T1.child, T1.sib].map((id) => occurrences((each) => restores(each, id))), [1, 1, 1, 0])
  assert.deepEqual([P.root, P.own].map((id) => occurrences((each) => aboutProject(each, id))), [1, 0])
})

for (const [label, running, more, count] of [['was at work', [P.own], {}, 1], ['was idle', [], {}, 0], ['was at work, restored with an instruction', [P.own], { instruction: 'fbtest do this next' }, 0]]) {
  test('ARCHIVE-SESSION-DT a Project session that ' + label + ' is told ' + (count ? 'once to go on' : 'nothing more') + ' at the restore, and its parent of no failure', async (t) => {
    const w = await archiveWorld(t, { doc: finished() })
    const facts = () => [P.own, P.root, P.default].map((id) => aboutProject(w, id).length)
    await archive(w, P.own, { running })
    assert.deepEqual(facts(), [0, 1, 0], 'archived: the final status alone')
    accepted(await w.restore(P.own, more))
    assert.deepEqual([facts(), w.requests('unarchive').at(-1).instruction], [[count, 1, 0], more.instruction])
    const got = await w.projectTurn(P.own)
    assert.equal(got.filter((r) => r.wake && r.delivery.taskId === null).length, count)
    await archive(w, P.own)
    accepted(await w.restore(P.own))
    assert.equal(aboutProject(w, P.own).length, count, 'idle at the next archive: not again')
  })
}
