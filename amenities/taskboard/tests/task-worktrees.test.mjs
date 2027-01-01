// Every task works in its own Git worktree (fishball-core's DESIGN §47), the board's half: what a start's attach tells is kept on
// the task and shown on its card; once the task is closed and its sessions are let go, the target that made the worktree ends it,
// also after a restart or when that DSH comes back. Nothing is merged by that: finished work stays on its own branch, and the
// board says so. Black box, from the requirements only; world: ./task-worktrees/world.mjs. The merge itself and the tasks that wait
// for it: task-worktrees-merge; the lock between a task and its work sessions: task-worktrees-lock.
// Techniques: DT (who closed the task x the target's answer), ST (open -> closing -> released -> ended; away -> back; reopened),
// BVA (attempts 1..3, the cap of closed tasks, the snapshot's length), EP (worktree records).
import assert from 'node:assert/strict'
import test from 'node:test'
import { textOf } from 'fishball-test-helpers/react-shim'
import { emptyDoc, openStore } from '../src/store.js'
import { taskRecord, tid } from './tb2a/world.mjs'
import { P, T1, TARGET, accepted, clone, fixture, json } from './ps1-worker/world.mjs'
import { CLOSE, MERGE, MERGED, OTHER_REPO, REPO, S, accept, activity, board, branchOf, card, drop, entries, entry, finished, kept, made, notices, quiet, reopen, snapshot, unmerged, working } from './task-worktrees/world.mjs'
import { V3 } from './view/constants.mjs'
import { board as pageBoard, boardTab, task as pageTask } from './view/page.mjs'

/** How many unmerged tasks a manager's snapshot names at most. */
const LISTED = 20
const BOARD_ROUTE = '/api/fishball-taskboard/board'
const shownOf = ({ targetId, repository, branch, path, into, unmerged: isUnmerged }) => ({ targetId, repository, branch, ...(path === undefined ? {} : { path }), ...(into === undefined ? {} : { into }), ...(isUnmerged === undefined ? {} : { unmerged: isUnmerged }) })

test('TREE-ST-01 the attach of a start keeps the task\'s worktree once, however many sessions share it; one in another repository is a second; an attach without one keeps none; the card shows worktrees only when there are some', async (t) => {
  const w = await board(t)
  await w.worker(T1.own2, 'session-fbtest-tree-none')
  assert.deepEqual(entries(w), [], 'a folder without a repository')
  assert.equal(Object.hasOwn(await card(w, T1.own2), 'worktrees'), false)
  await working(w, T1.own)
  await working(w, T1.own)
  assert.deepEqual(entries(w), [entry(T1.own)])
  await working(w, T1.own, { worktree: made(T1.own, OTHER_REPO) })
  const both = [entry(T1.own), entry(T1.own, OTHER_REPO)]
  assert.deepEqual(entries(w), both)
  assert.deepEqual((await card(w, T1.own)).worktrees, both.map(shownOf))
  assert.equal(Object.hasOwn(await card(w, T1.own2), 'worktrees'), false, 'another task\'s card')
  assert.deepEqual(w.closes, [], 'an open task\'s worktree is never ended')
})

const GONE_FOLDER = kept()
const KEPT_FOLDER = kept(undefined, { path: made(T1.own).path })
for (const [who, status, close, answer, left, line] of [
  ['accepted by the owner', S.done, (w) => accept(w, T1.own), GONE_FOLDER, [unmerged(T1.own)], branchOf(T1.own)],
  ['set done by its manager', S.done, async (w) => accepted(await w.finish(P.own, T1.own)), KEPT_FOLDER, [unmerged(T1.own, { path: made(T1.own).path })], branchOf(T1.own)],
  ['accepted, its work in the branch already', S.done, (w) => accept(w, T1.own), MERGED, [], 'main'],
  ['accepted with nothing to bring in', S.done, (w) => accept(w, T1.own), { ok: true, state: 'nothing' }, [], undefined],
  ['accepted, its worktree gone', S.done, (w) => accept(w, T1.own), { ok: true, state: 'gone' }, [], undefined],
  ['dropped', S.dropped, (w) => drop(w, T1.own), GONE_FOLDER, [], branchOf(T1.own)],
]) {
  test(`TREE-DT-01 ${who}: not before the task's sessions are released; then one worktree_close on its target with its title, and never a merge; ${left.length ? 'the entry stays, unmerged' : 'the entry goes'}, ${line === undefined ? 'no activity' : 'one activity line says where the work is'}; nobody is woken`, async (t) => {
    const w = await board(t, { answer: () => answer })
    await working(w, T1.own)
    const gate = Promise.withResolvers()
    w.plan.release = gate.promise
    const closing = close(w)
    await quiet(w)
    assert.equal(w.task(T1.own).status, status, 'precondition: closed, its release still on its way')
    assert.deepEqual([w.closes, entries(w)], [[], [entry(T1.own)]], 'its sessions are not let go yet')
    gate.resolve()
    await closing
    await quiet(w)
    assert.deepEqual(w.closes, [{
      operations: [CLOSE], target: { targetId: TARGET.targetId, endpointEpoch: TARGET.endpointEpoch },
      payload: { repository: REPO, worktree: T1.own, merge: false, message: w.task(T1.own).title },
    }])
    assert.deepEqual(entries(w), left)
    const about = activity(w, T1.own).filter((text) => text.includes(branchOf(T1.own)) || text.includes(REPO))
    assert.equal(about.length, line === undefined ? 0 : 1, json(activity(w, T1.own)))
    if (line !== undefined) assert.ok(about[0].includes(line), about[0])
    assert.deepEqual((await card(w, T1.own)).worktrees, left.length ? left.map(shownOf) : undefined)
    assert.deepEqual(await notices(w, P.own), [])
  })
}

for (const [who, taskId, projectId] of [['its Project session', T1.own, P.own], ['main for the Default Project', T1.def, P.default]]) {
  test(`TREE-DT-02 done, but the target kept the work with a reason: ${who} is woken once with the reason, the task and the repository; the entry stays, unmerged`, async (t) => {
    const w = await board(t, { answer: () => kept('conflict') })
    await finished(w, taskId, projectId)
    assert.deepEqual([w.closes.length, entries(w)], [1, [unmerged(taskId)]])
    assert.equal(activity(w, taskId).filter((text) => text.includes(branchOf(taskId))).length, 1, json(activity(w, taskId)))
    const told = await notices(w, projectId)
    assert.equal(told.length, 1, json(told.map(({ text }) => text)))
    for (const words of [/conflict/i, w.task(taskId).title, REPO]) assert.ok(words.test?.(told[0].text) ?? told[0].text.includes(words), words + ' in ' + told[0].text)
    assert.deepEqual(await notices(w, projectId === P.own ? P.default : P.own), [], 'and nobody else')
  })
}

test('TREE-DT-03 files that Git ignores keep the worktree: the record says in one line what is there and where, and the manager is woken once to tell the owner, whoever closed the task and wherever its work is', async (t) => {
  const at = made(T1.own).path
  const left = { names: ['dist/', 'a "b"\n.log'], more: 2 }
  for (const [close, answer, more, stays] of [
    [accept, MERGED, /main/, false], [accept, { ok: true, state: 'nothing' }, /stays/, false], [accept, kept(), /fishball\//, true],
    [accept, kept('conflict'), /conflict/, true], [drop, kept(), /fishball\//, false],
  ]) {
    const w = await board(t, { answer: () => ({ ...answer, path: at, left }) })
    await working(w, T1.own)
    await close(w, T1.own)
    await quiet(w)
    assert.deepEqual(entries(w), stays ? [unmerged(T1.own, { path: at })] : [], String(more))
    const lines = activity(w, T1.own).filter((text) => text.includes(at))
    assert.equal(lines.length, 1, json(activity(w, T1.own)))
    assert.match(lines[0], more)
    assert.ok(lines[0].includes('"dist/"') && lines[0].includes('and 2 more') && !lines[0].includes('\n'), lines[0])
    const told = [...await w.projectTurn(P.own), ...await w.projectTurn(P.own)].filter(({ wake, text }) => wake && text.includes(at))
    assert.equal(told.length, 1, json(told.map(({ text }) => text)))
    assert.ok(told[0].text.includes('"dist/"') && told[0].text.includes(w.task(T1.own).title), told[0].text)
  }
})

test('TREE-ST-02 the target is away when the task is done, and the board is unloaded meanwhile: nothing is asked, the entry stays; loaded again and the DSH back at another address, it is ended there', async (t) => {
  const w = await board(t)
  await working(w, T1.own)
  await w.fileReview(P.own, T1.own)
  await w.connect(false)
  accepted(await w.finish(P.own, T1.own))
  await w.settle(12)
  assert.deepEqual([w.closes, entries(w)], [[], [entry(T1.own)]])
  await w.unload()
  await w.reload(false)
  assert.deepEqual([w.closes, entries(w)], [[], [entry(T1.own)]], 'still away after the restart')
  w.io.epoch = 'epoch-fbtest-tree-back'
  await w.connect(true)
  await w.settle(12)
  assert.deepEqual(w.closes.map(({ target }) => target), [{ targetId: TARGET.targetId, endpointEpoch: 'epoch-fbtest-tree-back' }])
  assert.deepEqual(entries(w), [unmerged(T1.own)])
})

test('TREE-ST-03 a stored board: after the load the worktree of a task that closed before is ended without any event; unmerged work is never asked about again, nor an open task\'s worktree', async (t) => {
  const merged = taskRecord({ id: T1.review, projectId: P.own, status: S.done, closedAt: 1 })
  const w = await board(t, { doc: { ...fixture({ tasks: [merged] }), worktrees: [entry(T1.done), unmerged(T1.review), entry(T1.own)] } })
  for (let more = 0; more < 3; more += 1) await quiet(w)
  assert.deepEqual(w.closes.map(({ payload }) => [payload.worktree, payload.merge]), [[T1.done, false]])
  assert.deepEqual(entries(w).toSorted((a, b) => (a.taskId < b.taskId ? -1 : 1)), [entry(T1.own), unmerged(T1.done), unmerged(T1.review)].toSorted((a, b) => (a.taskId < b.taskId ? -1 : 1)))
  assert.deepEqual(await notices(w, P.own), [])
})

for (const [label, answer, attempts] of [
  ['a call that throws is tried again later, three times in all', () => { throw new Error('fbtest: no answer') }, 3],
  ['a refusal that says what Git could not do is an outcome at once', () => ({ ok: false, code: 'conflict', message: 'fbtest: index.lock' }), 1],
]) {
  test('TREE-BVA-01 ' + label + '; then the entry stays, unmerged, with what it knew, and its manager gets the one notice', async (t) => {
    const w = await board(t, { answer })
    await working(w, T1.own)
    await accept(w, T1.own)
    await w.settle(12)
    if (w.closes.length < attempts) assert.deepEqual(entries(w), [entry(T1.own)], 'kept between the attempts')
    for (let more = 0; more < 8; more += 1) await w.observe()
    assert.equal(w.closes.length, attempts)
    assert.deepEqual(entries(w), [{ ...entry(T1.own), unmerged: true }])
    assert.equal((await notices(w, P.own)).length, 1)
  })
}

test('TREE-BVA-02 a second attempt that is answered ends it as a first would', async (t) => {
  let calls = 0
  const w = await board(t, { answer: () => { calls += 1; if (calls === 1) throw new Error('fbtest: no answer'); return kept() } })
  await finished(w, T1.own)
  for (let more = 0; more < 4; more += 1) await w.observe()
  assert.deepEqual([w.closes.length, entries(w)], [2, [unmerged(T1.own)]])
  assert.deepEqual(await notices(w, P.own), [])
})

test('TREE-ST-04 a task reopened while its worktree is being ended, whose next start makes it anew: the board keeps the new one and ends it with the task', async (t) => {
  const gate = Promise.withResolvers()
  const w = await board(t, { answer: () => gate.promise })
  await finished(w, T1.def, P.default)
  assert.equal(w.closes.length, 1, 'precondition: on its way')
  await reopen(w, T1.def)
  await working(w, T1.def)
  gate.resolve(kept())
  await quiet(w)
  assert.deepEqual(entries(w), [entry(T1.def)])
  await accept(w, T1.def, P.default)
  await quiet(w)
  assert.deepEqual([w.closes.length, entries(w)], [2, [unmerged(T1.def)]])
})

test('TREE-ST-05 a reopened task with unmerged work: its next start makes the entry a plain one again, and the next close asks again', async (t) => {
  const w = await board(t)
  await finished(w, T1.own)
  await reopen(w, T1.own)
  await working(w, T1.own)
  assert.deepEqual(entries(w), [entry(T1.own)])
  assert.deepEqual((await card(w, T1.own)).worktrees, [shownOf(entry(T1.own))])
  w.plan.answer = () => MERGED
  await accept(w, T1.own)
  await quiet(w)
  assert.deepEqual([w.closes.length, entries(w)], [2, []])
})

test('TREE-ST-06 a done task with unmerged work that is dropped afterwards: its entry goes as of any dropped task, and no snapshot lists it', async (t) => {
  const w = await board(t)
  await finished(w, T1.own)
  await drop(w, T1.own)
  await quiet(w)
  assert.deepEqual([entries(w), (await snapshot(w, P.own)).unmerged], [[], undefined])
})

test('TREE-BVA-03 over the cap of closed tasks a done task with unmerged work stays, whoever else goes; once it is merged it goes as any other', async (t) => {
  const older = taskRecord({ id: T1.review, projectId: P.own, status: S.done, closedAt: 1 })
  const w = await board(t, { config: { taskSessions: false, maxClosedTasks: 1 }, doc: { ...fixture({ led: [T1.own], tasks: [older] }), worktrees: [unmerged(T1.review)] } })
  const closed = () => w.doc().tasks.filter(({ status }) => [S.done, S.dropped].includes(status)).map(({ id }) => id)
  await drop(w, T1.own2)
  assert.deepEqual([closed().includes(T1.review), closed().includes(T1.dropped)], [true, false], json(closed()))
  w.plan.answer = () => MERGED
  accepted(await w.act(P.own, MERGE, { taskId: T1.review }))
  await drop(w, T1.own)
  assert.equal(closed().includes(T1.review), false, json(closed()))
})

test('TREE-BVA-04 the live snapshots: a manager reads which finished tasks of its own Project have unmerged work, with the branch and where it goes, at most 20 and how many more; nothing while there is none', async (t) => {
  const ids = Array.from({ length: LISTED + 1 }, (_, i) => tid(700 + i))
  const doneIn = (projectId) => (id, i) => taskRecord({ id, projectId, title: 'fbtest finished ' + id, status: S.done, closedAt: i + 1 })
  const docOf = (count, projectId) => {
    const mine = ids.slice(0, count)
    return { ...fixture({ tasks: mine.map(doneIn(projectId)) }), worktrees: [...mine.map((id) => unmerged(id)), entry(T1.own)] }
  }
  for (const projectId of [P.own, P.default]) for (const count of [0, 1, LISTED, LISTED + 1]) {
    const w = await board(t, { doc: docOf(count, projectId) })
    const label = projectId + ', ' + count
    const { unmerged: listed, unmergedMore } = await snapshot(w, projectId)
    assert.deepEqual([listed?.length, unmergedMore], [count === 0 ? undefined : Math.min(count, LISTED), count > LISTED ? count - LISTED : undefined], label)
    for (const item of listed ?? []) assert.deepEqual(item, { id: item.id, title: 'fbtest finished ' + item.id, work: [{ branch: branchOf(item.id), into: 'main' }] }, label)
    assert.equal(new Set((listed ?? []).map(({ id }) => id)).size, listed?.length ?? 0, label)
    for (const other of [P.own, P.default, P.sib].filter((id) => id !== projectId)) assert.equal(Object.hasOwn(await snapshot(w, other), 'unmerged'), false, label + ', another Project')
  }
})

/** The lines of finished, unmerged work that the page shows on the card of the one task of `view`, closed or open. */
async function unmergedLines(t, lang, view) {
  const tab = await boardTab(t, { lang, open: V3.defaultId })
  await tab.deliver(view)
  const task = view.tasks.find(({ id }) => id === T1.def) ?? view.tasks[0]
  await tab.openTask(task.id)
  assert.equal(tab.byAttr('data-fishball-task', task.id).length, 1, 'precondition: the card is drawn')
  return tab.byAttr('data-fishball-unmerged').map(textOf)
}

test('TREE-UI-01 the page (en, zh): a finished task with unmerged work says so in one line with the branch; a card without such work does not', async (t) => {
  const copy = { en: 'Not Merged: ', zh: '未合并：' }
  const held = shownOf(unmerged(T1.own))
  const cards = [
    [{ status: S.done, worktrees: [held] }, 1],
    [{ status: S.done, worktrees: [held, { ...held, repository: OTHER_REPO }] }, 1],
    [{ status: S.done }, 0],
    [{ status: S.done, worktrees: [shownOf(entry(T1.own))] }, 0],
    [{ worktrees: [shownOf(entry(T1.own))] }, 0],
  ]
  for (const [lang, words] of Object.entries(copy)) for (const [given, lines] of cards) {
    assert.deepEqual(await unmergedLines(t, lang, pageBoard([pageTask(1, given)])), Array(lines).fill(words + branchOf(T1.own)), lang + ', ' + json(given))
  }
})

for (const [label, act, status] of [['reopened', reopen, S.inProgress], ['dropped after it was done', (w, id) => drop(w, id, P.default), S.dropped]]) {
  test('TREE-UI-02 the page shows the line on a finished task alone: a task with unmerged work that is ' + label + ' has none', async (t) => {
    const w = await board(t)
    const view = async () => (await w.state.routes.get('GET ' + BOARD_ROUTE)(new Request('http://localhost' + BOARD_ROUTE))).json()
    await finished(w, T1.def, P.default)
    assert.deepEqual(entries(w), [unmerged(T1.def)], 'precondition')
    await act(w, T1.def)
    await quiet(w)
    assert.equal(w.task(T1.def).status, status, 'precondition')
    assert.deepEqual(await unmergedLines(t, 'en', await view()), [])
  })
}

test('TREE-EP-02 a board saved before worktrees loads; one that holds them, unmerged ones too, loads as it is; a broken record is refused as any other is', async () => {
  /** The stored board's own reader, as DSH's storage domain runs it on a load. */
  let spec
  await openStore({ storage: { domain: { open: async () => ({ global: {} }) } } }, { defineDomain: (given) => { spec = given; return given } })
  const load = (doc) => spec.global.schema.parse(clone(doc))
  const { worktrees: _none, ...before } = emptyDoc()
  assert.deepEqual(load(before), before)
  const holding = { ...before, worktrees: [entry(T1.own), entry(T1.own, OTHER_REPO), unmerged(T1.own2)] }
  assert.deepEqual(load(holding), holding)
  assert.throws(() => load({ ...before, closings: 'x' }), 'control: another broken record')
  const fields = ['taskId', 'targetId', 'repository', 'name'].flatMap((field) => [undefined, '', 7].map((value) => [{ ...entry(T1.own), [field]: value }]))
  for (const worktrees of [null, {}, 'x', [null], ['x'], ...fields]) assert.throws(() => load({ ...before, worktrees }), json(worktrees))
})
