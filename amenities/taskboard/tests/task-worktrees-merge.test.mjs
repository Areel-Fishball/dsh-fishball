// Finished work is merged only when its manager orders it, and a task that waits for it goes on only then (fishball-core's DESIGN
// §47). Black box, from the requirements only; world: ./task-worktrees/world.mjs.
// Techniques: DT (the target's answer x the order's answer; what is refused), ST (waiting -> done -> unmerged -> merged or gone on
// without; told once, also after a restart), EP (a waiting task, a waiting step, one of another Project).
import assert from 'node:assert/strict'
import test from 'node:test'
import { P, T1, W1, accepted, json, procedureTask, refused } from './ps1-worker/world.mjs'
import { MERGE, MERGED, OTHER_REPO, REPO, S, WITHOUT, accept, board, branchOf, drop, entries, entry, finished, isWaiting, kept, made, notices, quiet, reopen, snapshot, unmerged, waits, working } from './task-worktrees/world.mjs'

const UNMERGED_STATUS = 'done, not merged'
const order = (w, taskId, manager = P.own) => w.act(manager, MERGE, { taskId })
const without = (w, taskId, manager = P.own) => w.act(manager, WITHOUT, { taskId })
const throwing = () => { throw new Error('fbtest: no answer') }

for (const [label, answer, isMerged, into, words, stays] of [
  ['merged', () => MERGED, true, 'main', /main/, []],
  ['nothing was left', () => ({ ok: true, state: 'nothing' }), true, undefined, /nothing/i, []],
  ['the worktree and its branch are gone', () => ({ ok: true, state: 'gone' }), true, undefined, /nothing/i, []],
  ['a conflict', () => kept('conflict', { path: made(T1.own).path }), false, 'main', /conflict[^]*task/i, [unmerged(T1.own, { path: made(T1.own).path })]],
  ['changes of the owner\'s in the way', () => kept('checkout'), false, 'main', /changes of its own[^]*owner/i, [unmerged(T1.own)]],
  ['the call throws', throwing, false, undefined, /again/i, [unmerged(T1.own)]],
  ['a refusal without an outcome', () => ({ ok: false, code: 'fbtest-refused' }), false, undefined, /again/i, [unmerged(T1.own)]],
  ['Git could not do it', () => ({ ok: false, code: 'conflict', message: 'fbtest: index.lock' }), false, undefined, /index\.lock/, [unmerged(T1.own)]],
]) {
  test(`MERGE-DT-01 the order, ${label}: one worktree_close with merge true and the task's title; it answers ${isMerged ? 'merged, and the entry goes' : 'not merged and what to do, and the entry stays unmerged'}; nobody is woken for it`, async (t) => {
    const w = await board(t)
    await finished(w, T1.own)
    w.plan.answer = answer
    const out = accepted(await order(w, T1.own))
    assert.deepEqual(w.closes.slice(1).map(({ payload }) => payload), [{ repository: REPO, worktree: T1.own, merge: true, message: w.task(T1.own).title }])
    const [{ text, ...result }, ...more] = out.worktrees
    assert.deepEqual([out.merged, out.task.id, out.revision, more.length], [isMerged, T1.own, w.revision(), 0], json(out))
    assert.deepEqual(result, { repository: REPO, branch: branchOf(T1.own), ...(into === undefined ? {} : { into }), merged: isMerged })
    assert.match(text, words)
    await quiet(w)
    assert.deepEqual([entries(w), w.closes.length], [stays, 2])
    assert.deepEqual(await notices(w, P.own), [])
  })
}

test('MERGE-ST-01 work in two repositories: each is ended, merged and answered for on its own; the whole is merged only when both are, and the next order asks for the one that is left alone', async (t) => {
  const w = await board(t)
  await working(w, T1.own, { worktree: made(T1.own, OTHER_REPO) })
  await finished(w, T1.own)
  assert.deepEqual(entries(w), [unmerged(T1.own, { repository: OTHER_REPO }), unmerged(T1.own)])
  w.plan.answer = ({ repository }) => (repository === REPO ? MERGED : kept('conflict'))
  const first = accepted(await order(w, T1.own))
  assert.deepEqual([first.merged, first.worktrees.map(({ repository, merged }) => [repository, merged])], [false, [[OTHER_REPO, false], [REPO, true]]])
  assert.deepEqual(entries(w), [unmerged(T1.own, { repository: OTHER_REPO })])
  w.plan.answer = () => MERGED
  const second = accepted(await order(w, T1.own))
  assert.deepEqual([second.merged, second.worktrees.map(({ repository }) => repository), entries(w)], [true, [OTHER_REPO], []])
  refused(await order(w, T1.own), W1.code.transition, 'taskId', 'nothing is left')
})

test('MERGE-ST-02 the target is not connected: nothing is sent, the answer says so, the entry stays; an order after it is back merges', async (t) => {
  const w = await board(t)
  await finished(w, T1.own)
  await w.connect(false)
  const calls = w.bridgeCalls.length
  const out = accepted(await order(w, T1.own))
  assert.deepEqual([out.merged, out.worktrees.map(({ merged }) => merged), w.bridgeCalls.length, entries(w)], [false, [false], calls, [unmerged(T1.own)]])
  assert.match(out.worktrees[0].text, /not connected/i)
  await w.connect(true)
  assert.equal(w.closes.length, 1, 'nothing merges by itself')
  w.plan.answer = () => MERGED
  assert.equal(accepted(await order(w, T1.own)).merged, true)
})

test('MERGE-DT-02 refused, with nothing sent or written: an open task, one without unmerged work, a dropped one, another Project\'s, and one whose sessions are still being let go; a task\'s own session has no such tool', async (t) => {
  const w = await board(t)
  await working(w, T1.own2)
  await finished(w, T1.own)
  const nothing = async (taskId, manager, code) => {
    const before = [json(w.doc()), w.closes.length]
    refused(await order(w, taskId, manager), code, 'taskId', taskId + ' by ' + manager)
    assert.deepEqual([json(w.doc()), w.closes.length], before)
  }
  await nothing(T1.own2, P.own, W1.code.transition)
  await nothing(T1.done, P.own, W1.code.transition)
  await nothing(T1.dropped, P.own, W1.code.transition)
  for (const other of [P.sib, P.root, P.default]) await nothing(T1.own, other, W1.code.notInProject)
  assert.equal((await w.taskInfoOf(T1.own)).tools.has(W1.task), false)

  const gate = Promise.withResolvers()
  w.plan.release = gate.promise
  const closing = accept(w, T1.own2)
  await quiet(w)
  assert.equal(w.task(T1.own2).status, S.done, 'precondition: its release is on its way')
  await nothing(T1.own2, P.own, 'board-unavailable')
  gate.resolve()
  await closing
  await quiet(w)
  w.plan.answer = () => MERGED
  assert.equal(accepted(await order(w, T1.own2)).merged, true)
})

// ------------------------------------------------------------------------------------------------ waiting for another task

/** What is waiting: a task of the same Project, a step of one, or a task of another Project, by its manager. */
const WAITERS = Object.freeze({
  'a task': async (w) => { accepted(await waits(w, T1.own2, [T1.own])); return { id: T1.own2, manager: P.own, unit: () => w.task(T1.own2) } },
  'a step': async (w) => {
    const { id, left } = await procedureTask(w)
    accepted(await w.act(P.own, 'block', { taskId: id, stepId: left, taskIds: [T1.own], reason: 'fbtest needs its code' }))
    return { id, manager: P.own, unit: () => w.task(id).procedure.stages[0].steps[0] }
  },
  'another Project\'s task': async (w) => { accepted(await waits(w, T1.sib, [T1.own], P.sib)); return { id: T1.sib, manager: P.sib, unit: () => w.task(T1.sib) } },
})
/** A board where `who` waits for T1.own, which is then done and unmerged. */
async function waiting(t, who, options) {
  const w = await board(t, options)
  const waiter = await WAITERS[who](w)
  await w.projectTurn(P.own)
  await finished(w, T1.own)
  return { w, ...waiter }
}
const toldOf = async (w, id) => (await notices(w, P.own)).filter(({ text }) => text.includes(id))

for (const who of Object.keys(WAITERS)) {
  test('WAIT-ST-01 ' + who + ' waits for a task: neither its pass, nor its acceptance, nor its close ends the wait while its work is unmerged; the manager of the finished one is woken once, with both tasks, the branch and both ways on; after the merge the wait is over', async (t) => {
    const w = await board(t)
    const gate = Promise.withResolvers()
    w.plan.answer = async () => { await gate.promise; return kept() }
    const { id, unit } = await WAITERS[who](w)
    await finished(w, T1.own)
    assert.deepEqual([w.closes.length, isWaiting(unit())], [1, true], 'between the acceptance and the target\'s answer')
    assert.deepEqual(await toldOf(w, id), [], 'nothing to do yet')
    gate.resolve()
    await quiet(w)
    assert.equal(isWaiting(unit()), true, 'finished is not merged')
    const told = await toldOf(w, id)
    assert.equal(told.length, 1, json(told.map(({ text }) => text)))
    for (const words of [T1.own, id, branchOf(T1.own), MERGE, WITHOUT]) assert.ok(told[0].text.includes(words), words + ' in ' + told[0].text)
    w.plan.answer = () => MERGED
    accepted(await order(w, T1.own))
    await quiet(w)
    assert.deepEqual([isWaiting(unit()), unit().block?.resolution?.kind], [false, 'dependency'], json(unit()))
    assert.deepEqual(await toldOf(w, id), [], 'told once')
  })

  test('WAIT-ST-02 ' + who + ' goes on without the merge when its own manager says so; the work stays unmerged', async (t) => {
    const { w, id, manager, unit } = await waiting(t, who)
    if (manager !== P.own) refused(await without(w, id), W1.code.notInProject, 'taskId', 'the finished task\'s manager')
    accepted(await without(w, id, manager))
    assert.deepEqual([isWaiting(unit()), entries(w), w.closes.length], [false, [unmerged(T1.own)], 1])
    refused(await without(w, id, manager), W1.code.transition, 'taskId', 'again')
  })
}

test('WAIT-DT-01 an order that does not merge leaves the wait as it is; work that turns out to be merged, or to be none, ends it at the close', async (t) => {
  const { w, unit } = await waiting(t, 'a task')
  for (const answer of [() => kept('conflict'), throwing]) {
    w.plan.answer = answer
    accepted(await order(w, T1.own))
    await quiet(w)
    assert.equal(isWaiting(unit()), true)
  }
  for (const answer of [MERGED, { ok: true, state: 'nothing' }]) {
    const other = await waiting(t, 'a task', { answer: () => answer })
    assert.equal(isWaiting(other.unit()), false, json(answer))
    assert.deepEqual(await notices(other.w, P.own), [], json(answer))
  }
})

test('WAIT-ST-03 after a restart nothing is merged, asked or told again by itself, and the merge still ends the wait', async (t) => {
  const { w, id, unit } = await waiting(t, 'a task')
  assert.equal((await toldOf(w, id)).length, 1, 'precondition: told')
  await w.unload()
  await w.reload(false)
  for (let more = 0; more < 3; more += 1) await quiet(w)
  assert.deepEqual([w.closes.length, isWaiting(unit()), await toldOf(w, id)], [1, true, []])
  w.plan.answer = () => MERGED
  accepted(await order(w, T1.own))
  await quiet(w)
  assert.equal(isWaiting(unit()), false)
})

test('WAIT-ST-04 a task that starts to wait for finished work later: taken while that is unmerged, and its manager is told of this one too; refused once it is merged', async (t) => {
  const { w, id } = await waiting(t, 'a task')
  assert.equal((await toldOf(w, id)).length, 1, 'precondition: told of the first')
  accepted(await waits(w, T1.sib, [T1.own], P.sib))
  await quiet(w)
  assert.equal(isWaiting(w.task(T1.sib)), true)
  assert.equal((await toldOf(w, T1.sib)).length, 1)
  w.plan.answer = () => MERGED
  accepted(await order(w, T1.own))
  await quiet(w)
  assert.deepEqual([isWaiting(w.task(T1.own2)), isWaiting(w.task(T1.sib))], [false, false])
  refused(await waits(w, T1.child, [T1.own, T1.done], P.child), W1.code.invalid, 'taskIds')
  assert.equal(w.task(T1.child).status, S.inProgress)
})

test('WAIT-DT-02 several awaited tasks, one unmerged, one open: a go_without_merge leaves the wait for the open one; that one\'s own unmerged work is told of and needs a word of its own', async (t) => {
  for (const second of ['merge', 'without']) {
    const w = await board(t)
    accepted(await waits(w, T1.def, [T1.own, T1.sib], P.default))
    await finished(w, T1.own)
    accepted(await without(w, T1.def, P.default))
    assert.equal(isWaiting(w.task(T1.def)), true, 'the open one')
    refused(await without(w, T1.def, P.default), W1.code.transition, 'taskId', 'the open one is not finished')
    await finished(w, T1.sib, P.sib)
    assert.equal(isWaiting(w.task(T1.def)), true, 'finished, not merged')
    assert.equal((await notices(w, P.sib)).filter(({ text }) => text.includes(T1.def)).length, 1)
    w.plan.answer = () => MERGED
    accepted(second === 'merge' ? await order(w, T1.sib, P.sib) : await without(w, T1.def, P.default))
    await quiet(w)
    assert.equal(isWaiting(w.task(T1.def)), false, second)
    assert.deepEqual(entries(w).map(({ taskId }) => taskId), second === 'merge' ? [T1.own] : [T1.own, T1.sib])
  }
})

test('WAIT-DT-03 go_without_merge is refused for a task that waits for no finished unmerged work, and under the owner\'s Stop, and changes nothing', async (t) => {
  const { w, id } = await waiting(t, 'a task')
  accepted(await waits(w, T1.sib, [T1.def], P.sib))
  const nothing = async (taskId, manager, code) => {
    const before = json(w.doc())
    refused(await without(w, taskId, manager), code, 'taskId', taskId)
    assert.equal(json(w.doc()), before)
  }
  await nothing(T1.sib, P.sib, W1.code.transition)
  await nothing(T1.child, P.child, W1.code.transition)
  await w.taskTurn(id, W1.outcome.stopped)
  await nothing(id, P.own, W1.code.ownerStopped)
})

test('WAIT-EP-01 the live snapshots: what waits for finished unmerged work reads its status as "done, not merged", and the finished task lists who waits for it', async (t) => {
  const { w, id } = await waiting(t, 'a task')
  accepted(await waits(w, T1.def, [T1.own], P.default))
  await quiet(w)
  const own = await snapshot(w, P.own)
  assert.deepEqual(own.tasks.find((task) => task.id === id).block.dependsOn, [{ id: T1.own, status: UNMERGED_STATUS }])
  const [{ waiting: listed, ...item }, ...more] = own.unmerged
  assert.deepEqual([item, listed.toSorted(), more], [{ id: T1.own, title: w.task(T1.own).title, work: [{ branch: branchOf(T1.own), into: 'main' }] }, [id, T1.def].toSorted(), []])
  const main = await snapshot(w, P.default)
  assert.deepEqual([json(main.dependencies).includes(UNMERGED_STATUS), Object.hasOwn(main, 'unmerged')], [true, false], json(main))
})

test('WAIT-ST-05 a finished task that is reopened is awaited until it is finished and merged again; one that is dropped is never met, and the waiting task\'s manager hears of it', async (t) => {
  const { w, id, unit } = await waiting(t, 'a task')
  await toldOf(w, id)
  await reopen(w, T1.own)
  await working(w, T1.own)
  refused(await without(w, id), W1.code.transition, 'taskId', 'it is open again')
  await accept(w, T1.own)
  await quiet(w)
  assert.deepEqual([isWaiting(unit()), (await toldOf(w, id)).length], [true, 1], 'finished again, told again')
  await drop(w, T1.own)
  await quiet(w)
  assert.equal(isWaiting(unit()), true)
  const heard = [...await w.projectTurn(P.own), ...await w.projectTurn(P.own)].filter(({ wake, text }) => wake && text.includes(id) && /dropped/.test(text))
  assert.equal(heard.length, 1, json(heard.map(({ text }) => text)))
})
