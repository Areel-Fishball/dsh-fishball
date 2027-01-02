/**
 * A merge that somebody has to settle is an open request of the task that cannot go on without it (fishball-core's DESIGN §46.5,
 * §47, §48): who is asked, how often, how it climbs to the owner's card, and what ends it. Black box, from the requirements only;
 * world: ./task-worktrees/world.mjs.
 *
 * MREQ-EP-01 what is asked, of whom. MREQ-ST-01 told three times at each level, however its turns end. MREQ-ST-02 a restart.
 * MREQ-ST-03 held back. MREQ-ST-04 several awaited tasks. MREQ-DT-01 what settles it. MREQ-DT-02 who may act. MREQ-ST-05 a conflict
 * that another task resolves. MREQ-DT-03 escalate. MREQ-DT-04 the card's words. MREQ-DT-05, DT-06 each answer on it. MREQ-BVA-01 no
 * answer three times. MREQ-ST-06, ST-07 between the answer and the merge. MREQ-ST-08 settled while the card is open. MREQ-ST-09 two
 * that wait for the same. MREQ-ST-10 beside a stillness. MREQ-ST-11 a target's late answer. MREQ-ST-12 the merge card answered while
 * the card about leaving the step out is open too.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { TB2A } from './tb2a/world.mjs'
import { P, T1, W1, accepted, json, refused, work } from './ps1-worker/world.mjs'
import { MERGED, S, TURNS, WAITERS, accept, board, drop, entries, finished, holdTimers, isWaiting, kept, order, quiet, reads, reopen, snapshot, turnOf, unmerged, waits, without, working } from './task-worktrees/world.mjs'

const MERGE_ABOUT = 'merge'
const TELLS = 3
const LANES = Object.freeze({ everything: P.default, root: P.root, own: P.own, sib: P.sib, child: P.child })
const LABELS = Object.freeze({
  en: { waiting: ['Merge', 'Start Without Merging'], failed: ['Merge Again', 'Go On Without Merging'], skip: ['Skip This Step', 'Do It'] },
  zh: { waiting: ['合并', '不合并，直接开工'], failed: ['再合并一次', '不合并，继续'] },
})
const WORDS = 'fbtest ask the designer first'
const conflict = ({ merge }) => (merge ? kept('conflict') : kept())
const merging = (answer) => ({ merge }) => (merge ? answer() : kept())
const throwing = () => { throw new Error('fbtest: no answer') }

// ------------------------------------------------------------------------------------------------ what needs a merge settled

const FAILED = 'a failed merge step'
const TASK = 'a task'
const OTHERS = 'another Project\'s task'
/** An accepted task of Own whose merge step ran into `answer`, with one more step behind it. */
async function failedStep(w, answer = conflict) {
  w.plan.answer = answer
  const after = [{ steps: [{ merge: true }] }, { steps: [{ name: 'Tell' }] }]
  const { created: [{ id }] } = accepted(await w.manage(P.own, TB2A.tool.add, { tasks: [work({ procedure: { name: 'fbtest inline', stages: [], after } })] }), 'precondition: add')
  accepted(await w.act(P.own, W1.action.start, { taskId: id }), 'precondition: start')
  await working(w, id)
  await accept(w, id)
  await quiet(w)
  return { id, manager: P.own, unit: () => w.task(id).procedure.stages[0].steps[0], subject: id, labels: 'failed' }
}
/** One that waits for T1.own, which is then finished and unmerged. */
const waitsFor = (who) => async (w) => {
  const waiter = await WAITERS[who](w)
  await turnOf(w, waiter.manager)
  await finished(w, T1.own)
  return { ...waiter, subject: T1.own, labels: 'waiting' }
}
/** `{id, manager, unit}` of the task that needs it, `subject` whose work is to be merged. */
const KINDS = Object.freeze({ ...Object.fromEntries(Object.keys(WAITERS).map((who) => [who, waitsFor(who)])), [FAILED]: failedStep })
async function opened(t, kind, options) {
  const w = await board(t, options)
  return { w, ...await KINDS[kind](w) }
}

// ------------------------------------------------------------------------------------------------ what a row looks at

const asked = (w, id) => w.exchanges(id, W1.kind.request).filter(({ about }) => about === MERGE_ABOUT)
const openOf = (w, id) => asked(w, id).filter(({ state }) => state === W1.state.open)
const textOf = (w, record) => w.io.view().present(record, [record]).map((part) => part.text ?? '').join('\n')
/** Which managers would be woken now with a merge request of `id`, and how many records each. */
const due = (w, id) => Object.fromEntries(Object.entries(LANES).map(([name, lane]) => [name, w.deliverable(w.io.project, (record) => record.delivery.projectId === lane && record.wake)
  .filter((record) => asked(w, id).some((item) => textOf(w, record).includes(item.id))).length]).filter(([, count]) => count > 0))
const nameOf = (lane) => Object.keys(LANES).find((name) => LANES[name] === lane)
const once = (lane) => ({ [nameOf(lane)]: 1 })
const merges = (w) => w.closes.filter(({ payload }) => payload.merge).map(({ payload }) => payload.worktree)
const managerStep = (w, { id, unit }, action, more = {}) => w.manage(P.own, W1.step, { taskId: id, stepId: unit().id, action, ...more })
/** The owner picks `label` on the card that offers it, or answers that card with `selected` and their own words. */
async function picks(w, label, { selected = [label], custom } = {}) {
  const offers = ({ question }) => question.options?.some((option) => option.label === label)
  const list = [...w.io.waiting.values()].map(({ questions }) => questions).find((item) => (item?.list?.() ?? []).some(offers))
  assert.ok(list, 'a card offers ' + label + ': ' + json(w.questions()))
  const { cardId, question } = list.list().find(offers)
  await list.onAnswer({ cardId, questionId: question.id, selected, ...(custom === undefined ? {} : { custom }) })
  await w.settle()
}
/** What leaves a merge step out (§53.4) has the owner asked, and they let it. */
async function lets(w, out) {
  accepted(out)
  await picks(w, LABELS.en.skip[0])
  return out
}
const leftOut = async (w, made) => lets(w, await managerStep(w, made, 'skip', { note: 'fbtest it can go' }))
/** Every manager and `id`'s own session have turns, and nothing of it is told, written or asked of the target: R9. */
async function atRest(w, id, label) {
  // A task that has something to do (another step, a wait that is over) stands still after such a turn, which is no matter of a merge.
  const units = [w.task(id), ...(w.task(id).procedure?.stages.flatMap(({ steps }) => steps) ?? [])]
  const isResting = units.every((unit) => unit.status !== S.inProgress && unit.block?.unlockedAt === undefined)
  const turns = async () => { for (const lane of Object.values(LANES)) await turnOf(w, lane); if (isResting) await w.taskTurn(id) }
  // What those turns still had to read.
  await turns()
  await turns()
  const before = [json(w.doc()), w.closes.length]
  for (let round = 0; round < 2; round += 1) {
    await turns()
    await quiet(w)
    assert.deepEqual([due(w, id), json(w.doc()), w.closes.length], [{}, ...before], label + ': round ' + round)
  }
}
/** The request climbs by its holders' own word, to the owner's card. */
async function toCard(w, { id, manager }) {
  const [{ id: requestId }] = openOf(w, id)
  for (const lane of [manager, P.root, P.default]) accepted(await w.act(lane, W1.action.escalate, { taskId: id, requestId, reason: 'fbtest not mine to decide' }), 'precondition: escalate by ' + nameOf(lane))
  await quiet(w)
  assert.equal(w.questions().length, 1, 'precondition: the card')
}
async function carded(t, kind, options) {
  const made = await opened(t, kind, options)
  await toCard(made.w, made)
  return made
}
const restart = async (w, connected = true) => { await w.unload(); w.io.connected = connected; await w.reload(false); await quiet(w) }

// ------------------------------------------------------------------------------------------------ who is asked, and how often

for (const kind of Object.keys(KINDS)) {
  test('MREQ-EP-01 ' + kind + ': one open request on its own card, held by its own manager, who alone is woken and lists it; nothing before its worktree has ended, nothing for the task\'s own session', async (t) => {
    const w = await board(t)
    const gate = Promise.withResolvers()
    const plain = w.plan.answer
    if (kind !== FAILED) w.plan.answer = async (payload) => { await gate.promise; return plain(payload) }
    const { id, manager, unit } = await KINDS[kind](w)
    if (kind !== FAILED) assert.deepEqual([asked(w, id), due(w, id)], [[], {}], 'its worktree has not ended')
    gate.resolve()
    await quiet(w)
    const [{ about, taskIds, stepId, failure, text }, ...more] = openOf(w, id)
    assert.deepEqual([about, taskIds, stepId, more], [MERGE_ABOUT, kind === FAILED ? undefined : [T1.own], unit().id === id ? undefined : unit().id, []])
    if (kind === FAILED) { assert.ok(failure); assert.match(text, /conflict/i) }
    assert.deepEqual(due(w, id), once(manager))
    const [{ id: requestId }] = openOf(w, id)
    for (const lane of Object.values(LANES)) {
      const listed = ((await snapshot(w, lane)).openRequests ?? []).filter((item) => item.about === MERGE_ABOUT)
      assert.deepEqual(listed.map((item) => [item.taskId, item.requestId]), lane === manager ? [[id, requestId]] : [], nameOf(lane))
    }
    const own = await w.taskTurn(id)
    assert.deepEqual([...own, ...w.laneOf(id)].filter((record) => json(record).includes(requestId)), [])
  })
}

for (const [offset, kind] of Object.keys(KINDS).entries()) {
  test('MREQ-ST-01 ' + kind + ': told again after every turn of its holder that settled nothing, completed or failed, three times; then one level up, and from Everything the owner\'s card, after which nothing more happens', async (t) => {
    const { w, id, manager } = await opened(t, kind)
    const closes = w.closes.length
    let turn = offset
    for (const lane of [manager, P.root, P.default]) {
      for (let told = 1; told <= TELLS; told += 1) {
        const how = TURNS[++turn % TURNS.length]
        assert.deepEqual([due(w, id), w.questions().length], [once(lane), 0], nameOf(lane) + ', telling ' + told)
        for (const other of Object.values(LANES)) if (other !== lane) await turnOf(w, other, TURNS[1])
        assert.deepEqual(due(w, id), once(lane), 'another session\'s turn')
        await turnOf(w, lane, how)
      }
    }
    assert.deepEqual([due(w, id), openOf(w, id), w.questions().length, w.task(id).status, w.closes.length], [{}, [], 1, S.blocked, closes])
    await atRest(w, id, 'the card')
    assert.equal(w.questions().length, 1)
  })
}

for (const kind of [TASK, FAILED]) {
  test('MREQ-ST-02 ' + kind + ', over a restart: told and not settled, it is told once more at the start; still on its way, once; told three times, it goes up; the owner\'s card stays', async (t) => {
    const read = await opened(t, kind)
    await reads(read.w, P.own)
    assert.deepEqual(due(read.w, read.id), {}, 'precondition: read')
    for (const [told, lane] of [[2, P.own], [3, P.own], ['up', P.root]]) {
      await restart(read.w)
      assert.deepEqual(due(read.w, read.id), once(lane), 'telling ' + told)
      if (lane === P.own) await reads(read.w, P.own)
    }
    const { w, id } = await opened(t, kind)
    await restart(w)
    for (let told = 1; told <= TELLS; told += 1) {
      assert.deepEqual(due(w, id), once(P.own), 'on its way, telling ' + told)
      await turnOf(w, P.own)
    }
    assert.deepEqual(due(w, id), once(P.root))
    const card = await carded(t, kind)
    const closes = card.w.closes.length
    const [{ cardId }] = card.w.questions()
    await restart(card.w)
    assert.deepEqual([card.w.questions().map((item) => item.cardId), due(card.w, card.id), card.w.closes.length], [[cardId], {}, closes])
    await atRest(card.w, card.id, 'the card after a restart')
  })

  test('MREQ-ST-03 ' + kind + ' while the board is paused or its Project archived: neither asked, told again nor passed on; once that is over it is', async (t) => {
    const HELD = {
      paused: [async (w) => { await w.projectTurn(P.default, W1.outcome.stopped); assert.ok(w.doc().paused, 'precondition') }, async (w) => accepted(await w.ownerPost('/api/fishball-taskboard/settings', { resume: true }))],
      archived: [async (w) => { w.archiveProject(P.own); await w.observe() }, async (w) => { w.state.archivedProjects.delete(P.own); await w.observe() }],
    }
    for (const [label, [hold, goOn]] of Object.entries(HELD)) for (const told of [1, TELLS]) {
      const { w, id } = await opened(t, kind, { archived: [] })
      for (let n = 1; n < told; n += 1) await turnOf(w, P.own)
      await reads(w, P.own)
      await hold(w)
      await turnOf(w, P.own, TURNS[1])
      for (let more = 0; more < 2; more += 1) await quiet(w)
      assert.deepEqual([due(w, id), openOf(w, id).length, w.questions()], [{}, 1, []], label + ' after telling ' + told)
      await goOn(w)
      await quiet(w)
      assert.deepEqual(due(w, id), once(told < TELLS ? P.own : P.root), label + ' is over, after telling ' + told)
    }
  })
}

test('MREQ-ST-04 several awaited tasks: only the finished ones are named; one more that is finished and unmerged takes the request back for one that names both; one of them merged leaves it as it is and tells nobody anew; merged both, it is over', async (t) => {
  const w = await board(t)
  accepted(await waits(w, T1.own2, [T1.own, T1.sib]))
  await turnOf(w, P.own)
  await finished(w, T1.own)
  const [first] = openOf(w, T1.own2)
  assert.deepEqual([first.taskIds, due(w, T1.own2)], [[T1.own], once(P.own)])
  await finished(w, T1.sib, P.sib)
  const [both, ...more] = openOf(w, T1.own2)
  assert.deepEqual([both.taskIds.toSorted(), more, w.request(T1.own2, first.id).state, due(w, T1.own2)], [[T1.own, T1.sib].toSorted(), [], W1.state.withdrawn, once(P.own)])
  await reads(w, P.own)
  w.plan.answer = () => MERGED
  accepted(await order(w, T1.own))
  await quiet(w)
  assert.deepEqual([openOf(w, T1.own2).map(({ id }) => id), due(w, T1.own2), isWaiting(w.task(T1.own2))], [[both.id], {}, true])
  accepted(await order(w, T1.sib), 'its holder, for another Project\'s task')
  await quiet(w)
  assert.deepEqual([openOf(w, T1.own2), due(w, T1.own2), isWaiting(w.task(T1.own2))], [[], {}, false])
})

// ------------------------------------------------------------------------------------------------ what settles it, and who may

const merged = (w) => { w.plan.answer = () => MERGED }
/** [label, kind, what is done, whether the task still waits (undefined: it is closed)]. */
const SETTLED = Object.freeze([
  ['merged by order', TASK, (w) => { merged(w); return order(w, T1.own) }, false],
  ['found merged', TASK, (w) => { w.plan.answer = () => ({ ok: true, state: 'nothing' }); return order(w, T1.own) }, false],
  ['gone on without', TASK, (w, { id }) => without(w, id), false],
  ['made to wait for another task', TASK, (w, { id }) => waits(w, id, [T1.def]), true],
  ['dropped', TASK, (w, { id }) => drop(w, id)],
  ['the awaited one reopened', TASK, (w) => reopen(w, T1.own), true],
  ['merged by order', FAILED, (w, { id }) => { merged(w); return order(w, id) }, false],
  ['tried again by its step', FAILED, (w, made) => { merged(w); return managerStep(w, made, 'redo') }, false],
  ['skipped by its step, as the owner lets it', FAILED, leftOut, false],
  ['gone on without, as the owner lets it', FAILED, async (w, { id }) => lets(w, await without(w, id)), false],
  ['dropped', FAILED, (w, { id }) => drop(w, id)],
])
for (const [label, kind, settle, waitsOn] of SETTLED) {
  test('MREQ-DT-01 ' + kind + ', ' + label + ': the request is over; a telling that was queued is not delivered, and one that was read is not repeated', async (t) => {
    for (const isRead of [false, true]) {
      const made = await opened(t, kind)
      const { w, id, unit } = made
      if (isRead) await reads(w, P.own)
      accepted(await settle(w, made))
      await quiet(w)
      assert.deepEqual([openOf(w, id), due(w, id), w.questions()], [[], {}, []], 'read: ' + isRead)
      if (waitsOn === undefined) assert.equal(w.task(id).status, S.dropped)
      else assert.equal(isWaiting(unit()), waitsOn)
      await turnOf(w, P.own)
      assert.deepEqual(due(w, id), {}, 'after its turn, read: ' + isRead)
    }
  })
}


/** `call(lane)` of each of `lanes` is refused as another Project's, with nothing written or sent. */
async function foreign(w, lanes, call, label) {
  for (const lane of lanes) {
    const before = [json(w.doc()), w.closes.length]
    refused(await call(lane), W1.code.notInProject, 'taskId', label + ', ' + nameOf(lane))
    assert.deepEqual([json(w.doc()), w.closes.length], before, label + ', ' + nameOf(lane))
  }
}
const raise = async (w, id, lane) => accepted(await w.act(lane, W1.action.escalate, { taskId: id, requestId: openOf(w, id)[0].id, reason: 'fbtest not mine to decide' }), 'precondition: escalate by ' + nameOf(lane))

test('MREQ-DT-02 the session that holds the request may merge the finished work it names, and have its task go on without, whoever\'s tasks they are, and is not given them in the answer; every other is refused as before: one that holds none, one that passed it on, and the holder once it is settled', async (t) => {
  const w = await board(t)
  const merge = (lane) => order(w, T1.own, lane)
  await finished(w, T1.own)
  await foreign(w, [P.sib, P.root], merge, 'before')
  accepted(await waits(w, T1.sib, [T1.own], P.sib))
  await quiet(w)
  await foreign(w, [P.root, P.default, P.child], merge, 'holds none')
  await foreign(w, [P.own, P.root, P.default], (lane) => without(w, T1.sib, lane), 'holds none')
  w.plan.answer = conflict
  const first = accepted(await merge(P.sib))
  assert.deepEqual([first.merged, Object.hasOwn(first, 'task'), openOf(w, T1.sib).length], [false, false, 1], json(first))
  await raise(w, T1.sib, P.sib)
  await foreign(w, [P.sib, P.default], merge, 'passed on')
  merged(w)
  const second = accepted(await merge(P.root))
  assert.deepEqual([second.merged, Object.hasOwn(second, 'task')], [true, false], json(second))
  await quiet(w)
  assert.equal(isWaiting(w.task(T1.sib)), false)
  await foreign(w, [P.root, P.sib], merge, 'settled')
  await foreign(w, [P.root], (lane) => without(w, T1.sib, lane), 'settled')

  const other = await opened(t, OTHERS)
  await raise(other.w, other.id, P.sib)
  const out = accepted(await without(other.w, other.id, P.root))
  assert.deepEqual([Object.hasOwn(out, 'task'), isWaiting(other.unit()), merges(other.w), openOf(other.w, other.id)], [false, false, [], []], json(out))
})

test('MREQ-DT-02 a failed merge step: its holder has the board try it again, or asks the owner to leave it out, also one of another Project; refused to every other, and to its own manager where no merge step failed', async (t) => {
  for (const isRaised of [false, true]) for (const act of [order, without]) {
    const { w, id, unit } = await opened(t, FAILED)
    await foreign(w, [P.root, P.sib, P.default], (lane) => act(w, id, lane), 'no holder')
    if (isRaised) await raise(w, id, P.own)
    merged(w)
    const out = accepted(await act(w, id, isRaised ? P.root : P.own))
    if (act === without) { assert.equal(unit().status, S.blocked, 'not before the owner lets it'); await lets(w, out) }
    await quiet(w)
    assert.deepEqual([unit().status, merges(w), out.trying], act === order ? [S.done, [id, id], true] : ['skipped', [id], undefined], json(out))
    if (isRaised) assert.equal(Object.hasOwn(out, 'task'), false, json(out))
    await foreign(w, [P.root, P.sib], (lane) => act(w, id, lane), 'settled')
    refused(await act(w, id), W1.code.transition, 'taskId', 'no failed merge step')
  }
})

test('MREQ-DT-03 escalate: below Everything it goes to the session above, whose own it is then; at Everything the owner gets the card at once, without a question in the call; no other session may pass it on', async (t) => {
  for (const kind of [OTHERS, FAILED]) {
    const { w, id, manager } = await opened(t, kind)
    const [{ id: requestId }] = openOf(w, id)
    const raise = (lane) => w.act(lane, W1.action.escalate, { taskId: id, requestId, reason: 'fbtest not mine to decide' })
    for (const [lane, above] of [[manager, P.root], [P.root, P.default]]) {
      accepted(await raise(lane))
      assert.deepEqual([due(w, id), w.questions()], [once(above), []], kind)
      assert.equal((await raise(lane)).ok, false, 'it is not ' + nameOf(lane) + '\'s any more')
      assert.ok((await snapshot(w, above)).openRequests.some((item) => item.about === MERGE_ABOUT && item.requestId === requestId))
    }
    accepted(await raise(P.default))
    assert.deepEqual([due(w, id), w.questions().length, openOf(w, id)], [{}, 1, []], kind)
  }
})

test('MREQ-ST-05 a conflict that another task resolves: the failed merge step waits for it; that one\'s own unmerged work is asked about in turn; once it is merged the board tries the merge step again by itself, and when that fails asks anew', async (t) => {
  for (const [label, after, answer, standing, asks] of [
    ['merged', kept, () => MERGED, S.done, {}],
    ['nothing to merge', () => ({ ok: true, state: 'nothing' }), () => MERGED, S.done, {}],
    ['merged, in conflict again', kept, conflict, S.blocked, once(P.own)],
  ]) {
    const { w, id, unit } = await opened(t, FAILED)
    const [{ id: first }] = openOf(w, id)
    accepted(await w.act(P.own, 'block', { taskId: id, stepId: unit().id, taskIds: [T1.own], reason: 'fbtest it resolves the conflict' }))
    await quiet(w)
    assert.deepEqual([openOf(w, id), due(w, id), isWaiting(unit()), merges(w)], [[], {}, true, [id]], label + ': it waits')
    w.plan.answer = ({ worktree }) => (worktree === id ? answer({ merge: true }) : after())
    await finished(w, T1.own)
    if (after === kept) {
      assert.deepEqual([openOf(w, id).map(({ taskIds, stepId }) => [taskIds, stepId]), due(w, id), merges(w)], [[[[T1.own], unit().id]], once(P.own), [id]], label + ': finished, not merged')
      w.plan.answer = ({ worktree }) => (worktree === id ? answer({ merge: true }) : MERGED)
      accepted(await order(w, T1.own))
      await quiet(w)
    }
    assert.deepEqual([merges(w).filter((name) => name === id).length, unit().status, due(w, id)], [2, standing, asks], label)
    assert.equal(openOf(w, id).some((item) => item.id === first), false, label)
  }
})

// ------------------------------------------------------------------------------------------------ the owner's card

for (const language of ['en', 'zh']) {
  test('MREQ-DT-04 the card, ' + language + ': the task is blocked on one question with exactly two options, by what it asks', async (t) => {
    for (const kind of Object.keys(KINDS)) {
      const { w, id, labels, unit } = await carded(t, kind, { language })
      const [{ question, projectId }] = w.questions()
      assert.deepEqual([question.options.map(({ label }) => label), projectId, unit().status], [LABELS[language][labels], w.task(id).project_id, S.blocked], kind)
      assert.ok(question.question.includes(w.task(id).title), question.question)
      assert.equal(/[\u4e00-\u9fff]/.test(question.question), language === 'zh', question.question)
    }
  })
}

const pick = (made, at, custom) => made.w.ownerAnswers(at === undefined ? [] : [LABELS.en[made.labels][at]], custom)
/** [label, the option's place, own words, the target's answer to a merge, whether it is asked to merge, whether the task goes on, whether its manager is asked anew]. */
const ANSWERS = Object.freeze([
  ['Merge', 0, undefined, () => MERGED, true, true, false],
  ['Merge, in conflict', 0, undefined, () => kept('conflict'), true, false, true],
  ['Merge, which Git could not do', 0, undefined, () => ({ ok: false, code: 'conflict', message: 'fbtest: index.lock' }), true, false, true],
  ['without', 1, undefined, () => MERGED, false, true, false],
  ['own words', undefined, WORDS, () => MERGED, false, false, true],
  ['Merge, with own words', 0, WORDS, () => MERGED, false, false, true],
  ['without, with own words', 1, WORDS, () => MERGED, false, false, true],
])
for (const [label, at, custom, answer, asksTarget, goesOn, asksAnew] of ANSWERS) {
  test('MREQ-DT-05 the owner answers ' + label + ': ' + (asksTarget ? 'the board has it merged, once' : 'nothing is merged') + (goesOn ? ', and the task goes on' : ', the task waits as before, and its manager gets a new request' + (custom ? ' with their words' : '')), async (t) => {
    for (const kind of Object.keys(KINDS)) {
      const made = await carded(t, kind)
      const { w, id, manager, unit, subject } = made
      const known = asked(w, id).map((item) => item.id)
      const before = merges(w).length
      const gate = Promise.withResolvers()
      w.plan.answer = async (payload) => { await gate.promise; return merging(answer)(payload) }
      await pick(made, at, custom)
      await quiet(w)
      if (asksTarget) assert.deepEqual([w.questions(), goesOnNow(made), due(w, id)], [[], false, {}], kind + ': the merge is on its way')
      gate.resolve()
      await quiet(w)
      assert.deepEqual([merges(w).slice(before), w.questions(), goesOnNow(made)], [asksTarget ? [subject] : [], [], goesOn], kind)
      const anew = openOf(w, id)
      assert.deepEqual([anew.length, due(w, id), anew.some((item) => known.includes(item.id))], [asksAnew ? 1 : 0, asksAnew ? once(manager) : {}, false], kind)
      if (kind !== FAILED) assert.deepEqual(entries(w), goesOn && asksTarget ? [] : [unmerged(T1.own)], kind)
      if (custom) assert.ok((await w.projectTurn(manager)).some(({ text }) => text.includes(anew[0].id) && text.includes(WORDS)), kind)
      if (goesOn && [TASK, FAILED].includes(kind)) await atRest(w, id, kind)
      if (!goesOn) assert.equal(unit().status, S.blocked, kind)
      assert.equal(merges(w).length, before + (asksTarget ? 1 : 0), kind + ': later')
    }
  })
}
/** Whether what was held up goes on: the wait is over, or the merge step is. */
function goesOnNow({ unit, labels }) { return labels === 'failed' ? ['skipped', S.done].includes(unit().status) : !isWaiting(unit()) }

for (const isLate of [false, true]) {
  test('MREQ-DT-06 ' + (isLate ? 'work that is finished while the card is open is not merged or left out by the owner\'s answer: the card did not name it, so its manager is asked about it' : 'the card names finished work only: whatever the owner picks, the task still waits for an unfinished awaited one, which is asked about once it is finished'), async (t) => {
    for (const at of [0, 1]) {
      const label = LABELS.en.waiting[at]
      const w = await board(t)
      accepted(await waits(w, T1.own2, [T1.own, T1.sib]))
      await turnOf(w, P.own)
      await finished(w, T1.own)
      const made = { w, id: T1.own2, manager: P.own, unit: () => w.task(T1.own2), labels: 'waiting' }
      await toCard(w, made)
      const [{ question: { question } }] = w.questions()
      assert.deepEqual([T1.own, T1.sib].map((id) => question.includes(w.task(id).title)), [true, false], question)
      if (isLate) await finished(w, T1.sib, P.sib)
      assert.equal(w.questions().length, 1, label)
      merged(w)
      await pick(made, at)
      await quiet(w)
      assert.deepEqual([merges(w), isWaiting(made.unit())], [at === 0 ? [T1.own] : [], true], label)
      w.plan.answer = () => kept()
      if (!isLate) await finished(w, T1.sib, P.sib)
      assert.deepEqual([openOf(w, T1.own2).map(({ taskIds }) => taskIds), due(w, T1.own2)], [[[T1.sib]], once(P.own)], label)
      merged(w)
      accepted(await order(w, T1.sib))
      await quiet(w)
      assert.equal(isWaiting(made.unit()), false, label)
    }
  })
}

for (const isBusy of [false, true]) {
  test('MREQ-BVA-01 the merge the owner chose gets no answer: it is asked for three times, 30 seconds apart' + (isBusy ? ', however often its DSH reports something meanwhile' : '') + ', and then the manager is asked anew and the target no more; an answer before that merges', async (t) => {
    for (const kind of [TASK, FAILED]) for (const answered of [0, 2, 3]) {
      const timers = holdTimers(t)
      const made = await carded(t, kind)
      const { w, id } = made
      const label = kind + ', answered ' + answered
      const before = merges(w).length
      let calls = 0
      w.plan.answer = merging(() => { calls += 1; return calls === answered ? MERGED : throwing() })
      await pick(made, 0)
      for (let n = 1; n <= TELLS; n += 1) {
        await w.settle(12)
        if (isBusy) for (let more = 0; more < 2; more += 1) await w.observe()
        assert.equal(merges(w).length - before, n, label)
        if (n === (answered || TELLS)) break
        assert.deepEqual([due(w, id), goesOnNow(made)], [{}, false], label)
        await timers.pass()
      }
      await quiet(w)
      assert.deepEqual([goesOnNow(made), due(w, id)], answered ? [true, {}] : [false, once(P.own)], label)
      await timers.pass()
      await quiet(w)
      assert.equal(merges(w).length - before, answered || TELLS, label + ': no more')
    }
  })
}

for (const kind of [TASK, FAILED]) {
  test('MREQ-ST-06 ' + kind + ', its DSH away when the owner chooses the merge: nobody is asked and nothing is written over and over; the merge is made once it is back, also after a restart, and only once', async (t) => {
    for (const how of ['back', 'a restart, then back', 'back at a restart']) {
      const made = await carded(t, kind)
      const { w, id } = made
      const before = merges(w).length
      merged(w)
      await w.connect(false)
      await pick(made, 0)
      if (how === 'back') await atRest(w, id, how)
      else await quiet(w)
      assert.deepEqual([goesOnNow(made), w.questions(), openOf(w, id)], [false, [], []], how)
      if (how !== 'back') await restart(w, how === 'back at a restart')
      if (how !== 'back at a restart') { assert.equal(merges(w).length, before); await w.connect(true) }
      await quiet(w)
      assert.deepEqual([goesOnNow(made), merges(w).length, due(w, id)], [true, before + 1, {}], how)
    }
  })
}

test('MREQ-ST-07 the finished task is reopened before the merge the owner chose was made: it is not made, not for what is finished later either; its manager is asked anew then', async (t) => {
  const made = await carded(t, TASK)
  const { w, id } = made
  await w.connect(false)
  await pick(made, 0)
  await reopen(w, T1.own)
  await quiet(w)
  w.plan.answer = merging(() => MERGED)
  await w.connect(true)
  await quiet(w)
  assert.deepEqual([merges(w), isWaiting(made.unit()), due(w, id)], [[], true, {}])
  await finished(w, T1.own)
  assert.deepEqual([merges(w), entries(w), isWaiting(made.unit()), due(w, id)], [[], [unmerged(T1.own)], true, once(P.own)])
})

for (const [label, kind, settle, waitsOn] of [
  ['merged by order', TASK, (w) => { merged(w); return order(w, T1.own) }, false],
  ['the awaited one reopened', TASK, (w) => reopen(w, T1.own), true],
  ['dropped', TASK, (w, { id }) => drop(w, id)],
  ['tried again by its step', FAILED, (w, made) => { merged(w); return managerStep(w, made, 'redo') }, false],
  ['skipped by its step, as the owner lets it', FAILED, leftOut, false],
  ['a skip asked for, and the owner goes on without', FAILED, async (w, made) => {
    const out = await managerStep(w, made, 'skip', { note: 'fbtest it can go' })
    await picks(w, LABELS.en.failed[1])
    return out
  }, false],
  ['dropped', FAILED, (w, { id }) => drop(w, id)],
]) {
  test('MREQ-ST-08 ' + kind + ', ' + label + ' while the card is open: the card goes away and nobody is asked; the task ' + (waitsOn === undefined ? 'is closed' : waitsOn ? 'waits as before' : 'goes on'), async (t) => {
    const made = await carded(t, kind)
    const { w, id } = made
    accepted(await settle(w, made))
    await quiet(w)
    assert.deepEqual([w.questions(), due(w, id), openOf(w, id)], [[], {}, []])
    if (waitsOn === undefined) assert.equal(w.task(id).status, S.dropped)
    else assert.equal(goesOnNow(made), !waitsOn)
  })
}

/** A failed merge step whose manager asks to leave it out (§53.4) while the card the merge request came to is open too: the owner has both. */
async function bothCards(t) {
  const made = await carded(t, FAILED)
  accepted(await managerStep(made.w, made, 'skip', { note: 'fbtest it can go' }), 'precondition: asked')
  await quiet(made.w)
  const offered = made.w.questions().map(({ question }) => question.options.map(({ label }) => label))
  assert.deepEqual(offered.toSorted(), [LABELS.en.failed, LABELS.en.skip].toSorted(), 'precondition: both cards')
  return made
}
for (const [label, answer, goesOn] of [['it is merged', () => MERGED, true], ['it fails again', () => kept('conflict'), false]]) {
  test('MREQ-ST-12 the owner answers the merge card with Merge Again while the step is also asked to be left out, and ' + label + ': the merge is tried again, once, both cards are gone at once, and ' + (goesOn ? 'the task goes on' : 'its manager is asked anew'), async (t) => {
    const made = await bothCards(t)
    const { w, id, unit } = made
    const [known, before, gate] = [asked(w, id).map((item) => item.id), merges(w).length, Promise.withResolvers()]
    w.plan.answer = async (payload) => { await gate.promise; return merging(answer)(payload) }
    await picks(w, LABELS.en.failed[0])
    await quiet(w)
    assert.deepEqual([w.questions(), merges(w).slice(before), due(w, id)], [[], [id], {}], 'the merge is on its way')
    gate.resolve()
    await quiet(w)
    const anew = openOf(w, id)
    assert.deepEqual([unit().status, w.questions(), anew.length, due(w, id), anew.some((item) => known.includes(item.id))], [goesOn ? S.done : S.blocked, [], goesOn ? 0 : 1, goesOn ? {} : once(P.own), false])
    if (goesOn) await atRest(w, id, label)
    assert.equal(merges(w).length, before + 1, 'tried once')
  })
}
for (const [label, selected] of [['their own words', []], ['Merge Again and words beside it', [LABELS.en.failed[0]]]]) {
  test('MREQ-ST-12 the owner answers the merge card with ' + label + ' while the step is also asked to be left out: nothing is merged, both cards are gone, and the manager is asked anew, with the words; it may ask to leave the step out again', async (t) => {
    const made = await bothCards(t)
    const { w, id, unit } = made
    const [known, before] = [asked(w, id).map((item) => item.id), merges(w).length]
    w.plan.answer = merging(() => MERGED)
    await picks(w, LABELS.en.failed[0], { selected, custom: WORDS })
    await quiet(w)
    const anew = openOf(w, id)
    assert.deepEqual([unit().status, w.questions(), merges(w).length, anew.length, due(w, id), anew.some((item) => known.includes(item.id))], [S.blocked, [], before, 1, once(P.own), false])
    assert.ok((await w.projectTurn(P.own)).some(({ text }) => text.includes(anew[0].id) && text.includes(WORDS)))
    await leftOut(w, made)
    await quiet(w)
    assert.deepEqual([unit().status, w.questions(), openOf(w, id), merges(w).length], ['skipped', [], [], before])
  })
}

test('MREQ-ST-09 two tasks wait for the same work: what settles one leaves the other\'s request as it is; the merge ends both', async (t) => {
  const { w, id, unit } = await opened(t, TASK)
  accepted(await waits(w, T1.sib, [T1.own], P.sib))
  await quiet(w)
  assert.deepEqual([due(w, id), due(w, T1.sib)], [once(P.own), once(P.sib)])
  accepted(await without(w, id))
  assert.deepEqual([isWaiting(unit()), isWaiting(w.task(T1.sib)), due(w, T1.sib), openOf(w, T1.sib).length], [false, true, once(P.sib), 1])
  const both = await opened(t, TASK)
  accepted(await waits(both.w, T1.sib, [T1.own], P.sib))
  merged(both.w)
  accepted(await order(both.w, T1.own, P.sib))
  await quiet(both.w)
  for (const one of [both.id, T1.sib]) assert.deepEqual([isWaiting(both.w.task(one)), openOf(both.w, one), due(both.w, one)], [false, [], {}])
})

test('MREQ-ST-10 a step waits for a merge while another is open: that the task stands still is told beside the merge request, and neither ends the other', async (t) => {
  const { w, id } = await opened(t, 'a step')
  const [{ id: requestId }] = openOf(w, id)
  await reads(w, P.own)
  await w.taskTurn(id)
  await w.taskTurn(id)
  assert.equal(w.stills(id).filter(({ state }) => state === W1.state.open).length, 1, json(w.exchanges(id)))
  assert.deepEqual(openOf(w, id).map((item) => item.id), [requestId])
  merged(w)
  accepted(await order(w, T1.own))
  await quiet(w)
  assert.deepEqual([openOf(w, id), due(w, id)], [[], {}])
})

/** [label, what comes before, the answer of the target that is the last thing to happen, whether a request is due then]. */
const LATE = Object.freeze([
  ['the finished work\'s worktree is ended', async (t) => {
    const w = await board(t)
    accepted(await waits(w, T1.own2, [T1.own]))
    await turnOf(w, P.own)
    await working(w, T1.own)
    return { w, id: T1.own2, last: () => accept(w, T1.own) }
  }, () => kept(), true],
  ['the merge the owner chose is not made', async (t) => { const made = await carded(t, TASK); return { ...made, last: () => pick(made, 0) } }, () => kept('conflict'), true],
  ['the merge step the owner chose to try again fails', async (t) => { const made = await carded(t, FAILED); return { ...made, last: () => pick(made, 0) } }, () => kept('conflict'), true],
  ['the work is merged by order while the card is open', async (t) => { const made = await carded(t, TASK); return { ...made, last: () => { void order(made.w, T1.own) } } }, () => MERGED, false],
])
for (const [label, before, answer, asks] of LATE) {
  test('MREQ-ST-11 a slow target whose answer is the last thing that happens, ' + label + ': ' + (asks ? 'the manager is asked' : 'the card goes away') + ' at once, without another event', async (t) => {
    const { w, id, last } = await before(t)
    const gate = Promise.withResolvers()
    w.plan.answer = async () => { await gate.promise; return answer() }
    await last()
    await w.settle(12)
    gate.resolve()
    await w.settle(40)
    assert.deepEqual([openOf(w, id).length, due(w, id), w.questions()], [asks ? 1 : 0, asks ? once(P.own) : {}, []])
  })
}
