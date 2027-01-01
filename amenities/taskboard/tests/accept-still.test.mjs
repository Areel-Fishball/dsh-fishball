/**
 * A task that stands still wakes its Project session (DESIGN §46.3), written from that section alone. The world is
 * accept/world.mjs; "its manager" is the Project session of `P.top`, main in one row.
 *
 * ACS-DT-01 when the end of the task's own turn is a stillness at once. ACS-DT-02 when it is none. ACS-DT-03 what the judgement
 * waits for, and what becomes of it. ACS-DT-04 waits the manager cannot know of: told once. ACS-ST-01 one stillness, one request,
 * and no reminder on the task's own lane. ACS-DT-05 what withdraws it. ACS-DT-06 what settles it. ACS-BVA-01 the fourth in a row
 * is the owner's question. ACS-DT-07 what starts that count again: an approved pause does, a refused one does not.
 * ACS-ST-02 one the manager does not act on.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { about, acceptWorld, json, P, PAUSE, procedure, QUESTION, REVIEW, SESSION_STATE, SPEC, STATUS } from './accept/world.mjs'

const GO_ON = 'fbtest go on with the tests'
const MINUTE = 60_000
const report = (w, id, text = 'fbtest half done') => w.own(id, 'taskboard_report_own', { text })
const message = (w, id, text = GO_ON) => w.act(P.top, 'message', { taskId: id, text })
const note = (w, id, text) => w.lead(P.top, 'taskboard_update', { id, note: text })
const withOwner = async (w, id) => { await w.submit(id); await w.act(P.top, 'ask_owner', { taskId: id, reviewId: w.card(id).review.id, checked: 'fbtest' }); assert.equal(w.card(id).status, STATUS.awaitingReview, 'precondition: the owner decides') }
/** The task is told that its wait for `ms` is over, and does nothing about it. */
async function lifted(w, id, ms = MINUTE) {
  await w.act(P.top, 'approve_block', { taskId: id, requestId: await w.pause(id, PAUSE.time(w.now() + ms)) })
  await w.tick(ms)
  assert.notEqual(w.task(id).block?.unlockedAt, undefined, 'precondition: its time came')
}
/** A world with one task of `P.top`, and what its manager reads about it from now on. */
async function still(t, { given, before } = {}) {
  const w = await acceptWorld(t)
  const id = await w.add(given)
  const kept = await before?.(w, id)
  const read = w.reader(P.top)
  const own = w.reader(id)
  return { w, id, kept, own, told: () => about(read(), id), open: () => w.open(id, 'still') }
}

test('ACS-DT-01 at once: with work due and nothing active or on its way, the end of the task\'s turn files one still request with its manager (main for Default), and the task itself is told nothing', async (t) => {
  const cases = {
    'in progress, no work session': {},
    'an idle work session': { before: (w, id) => w.work(id) },
    'an open step': { given: { procedure: procedure(['a', 'b']) } },
    'one step waits, another is due': { given: { procedure: procedure(['a', 'b']) }, before: async (w, id) => { const out = await w.own(id, 'taskboard_step', { stepId: w.stepsOf(id)[0].id, action: 'block', block: PAUSE.time() }); await w.act(P.top, 'approve_block', { taskId: id, requestId: out.requestId }) } },
    'a lifted block it did not act on': { before: lifted },
  }
  for (const [label, given] of Object.entries(cases)) {
    const { w, id, own, told, open } = await still(t, given)
    await w.turn(id)
    assert.deepEqual([open().length, told().length, own().length], [1, 1, 0], label + ': ' + json(w.task(id).exchanges))
    assert.ok(w.snapshot(P.top).includes(open()[0].id), label + ': listed for its manager')
  }
  const w = await acceptWorld(t)
  const id = await w.add({ project: P.main })
  const [main, top] = [w.reader(P.main), w.reader(P.top)]
  await w.turn(id)
  assert.deepEqual([w.open(id, 'still').length, about(main(), id).length, top().length], [1, 1, 0], 'a task of Default is main\'s')
})

test('ACS-DT-02 none: while a work session runs or waits, an open request, a pause, the owner\'s question or a result waits, or when the turn did not complete, the end of the task\'s turn wakes no manager', async (t) => {
  const cases = {
    'a work session runs': { before: (w, id) => w.work(id, SESSION_STATE.running) },
    'one of two runs': { before: async (w, id) => { await w.work(id); await w.work(id, SESSION_STATE.running) } },
    'a work session waits': { before: (w, id) => w.work(id, SESSION_STATE.waiting) },
    'its question': { before: (w, id) => w.ask(id) },
    'its pause request': { before: (w, id) => w.pause(id) },
    'a pause its manager approved': { before: async (w, id) => w.act(P.top, 'approve_block', { taskId: id, requestId: await w.pause(id, PAUSE.time()) }) },
    'a wait its manager set': { before: async (w, id) => w.act(P.top, 'block', { taskId: id, taskIds: [await w.add()], reason: 'fbtest after it' }) },
    'the owner\'s question it raised': { before: async (w, id) => { await w.lead(P.top, 'taskboard_update', { id, status: STATUS.blocked, block: { reason: 'fbtest ask', hook: { kind: 'userFeedback', question: QUESTION } } }) } },
    'its unchecked result': { before: (w, id) => w.submit(id) },
    'its passed result, with the owner': { before: withOwner },
    'its turn was cut': { end: 'interrupted' },
    'the owner stopped it': { end: 'stopped' },
  }
  for (const [label, { end, ...given }] of Object.entries(cases)) {
    const { w, id, own, told, open } = await still(t, given)
    await w.turn(id, end)
    await w.tick()
    assert.deepEqual([open().length, told().filter((text) => text.includes('still')).length], [0, 0], label + ': ' + json(told()))
    if (end === undefined) assert.equal(own().length, 0, label + ': nor is the task reminded')
  }
})

test('ACS-DT-03 unsettled: while a work session is unknown, or something is on its way to the task, the judgement waits; it is made as soon as that is settled, without another turn, and not at all when work runs then', async (t) => {
  const cases = {
    'unknown, then idle': { given: { before: (w, id) => w.work(id, SESSION_STATE.unknown) }, settle: (w, _id, worker) => w.see(worker, SESSION_STATE.idle), expected: 1 },
    'unknown, then running': { given: { before: (w, id) => w.work(id, SESSION_STATE.unknown) }, settle: (w, _id, worker) => w.see(worker, SESSION_STATE.running), expected: 0 },
    'its session goes on by itself, then not': { given: { before: async (w, id) => { w.moving.add(id) } }, settle: async (w, id) => { w.moving.delete(id); await w.tick() }, expected: 1 },
  }
  for (const [label, { given, settle, expected }] of Object.entries(cases)) {
    const { w, id, kept, told, open } = await still(t, given)
    await w.turn(id)
    await w.tick(MINUTE)
    assert.deepEqual([open().length, told().length], [0, 0], label + ': not judged yet')
    await settle(w, id, kept)
    assert.deepEqual([open().length, told().length], [expected, expected], label)
  }
  // Its manager's words are queued for it when its turn ends: it reads them in its next turn, whose end is the stillness.
  const { w, id, own, told, open } = await still(t, { before: async (world, task) => { await world.hold(task); await message(world, task) } })
  await w.turn(id)
  assert.deepEqual([open().length, told().length], [0, 0], 'words are on their way')
  w.moving.add(id)
  await w.hold(id, false)
  assert.deepEqual([own().length, open().length], [1, 0], 'it reads them')
  w.moving.delete(id)
  await w.turn(id)
  assert.deepEqual([open().length, told().length], [1, 1])
})

test('ACS-DT-04 a wait its manager cannot know of (its own high-risk card, a step\'s review by the owner, its own watch) wakes that manager once, and never again while it lasts', async (t) => {
  const cases = {
    'its own card': { before: async (w, id) => { w.openCard('card', 'q'); const out = await w.own(id, 'taskboard_block_own', { block: { reason: 'fbtest may I delete it?', hook: { kind: 'userFeedback', cardId: 'card', questionId: 'q' } } }); assert.equal(out.ok, true, json(out)) } },
    'a step\'s review': { given: { procedure: procedure(['a!'], ['b']) }, before: (w, id) => w.own(id, 'taskboard_step', { stepId: w.stepsOf(id)[0].id, action: 'done', review: REVIEW }) },
    'its own watch': { before: async (w, id) => { const out = await w.own(id, 'taskboard_watch_own', { watch: { prompt: 'fbtest is it deployed?', everyMinutes: 24 * 60 } }); assert.equal(out.ok, true, json(out)) } },
  }
  for (const [label, given] of Object.entries(cases)) {
    const { w, id, own, told } = await still(t, given)
    await w.turn(id)
    assert.equal(told().length, 1, label + ': told')
    for (let i = 0; i < 2; i += 1) { await w.turns(P.top, 2); await w.turn(id) }
    assert.deepEqual([told().length, own().length], [1, 0], label + ': once')
  }
})

test('ACS-ST-01 one stillness, one request: more evaluations and more turns of the task file no second one, and over all of them the task\'s own session is reminded of nothing', async (t) => {
  const { w, id, own, told, open } = await still(t)
  await w.turn(id)
  const [first] = open()
  for (let i = 0; i < 3; i += 1) { await w.tick(60 * MINUTE); await w.turn(id) }
  assert.deepEqual([open().map((item) => item.id), told().length, own().length], [[first.id], 1, 0])
})

test('ACS-DT-05 withdrawn: a change the task makes, or a work session that runs, ends the request by itself, and its manager is told no more of it', async (t) => {
  const cases = {
    'the task reports': report,
    'the task submits': (w, id) => w.submit(id),
    'a work session runs': (w, id) => w.work(id, SESSION_STATE.running),
  }
  for (const [label, change] of Object.entries(cases)) {
    const { w, id, open } = await still(t)
    await w.turn(id)
    const [request] = open()
    await change(w, id)
    await w.tick()
    assert.deepEqual([open().length, w.exchange(id, request.id).state], [0, 'withdrawn'], label)
    const read = w.reader(P.top)
    await w.turns(P.top, SPEC.tells)
    assert.equal(about(read(), id).filter((text) => text.includes(request.id)).length, 0, label)
  }
})

test('ACS-DT-06 settled: a message, a block, a drop or any other change by its manager ends the request; the message reaches the task, and its next idle turn is a stillness of its own', async (t) => {
  const cases = {
    'a message': [(w, id) => message(w, id), true],
    'an answer': [(w, id, requestId) => w.act(P.top, 'answer', { taskId: id, requestId, text: GO_ON }), true],
    'a wait for other tasks': [async (w, id) => w.act(P.top, 'block', { taskId: id, taskIds: [await w.add()], reason: 'fbtest after it' }), false],
    'a wait for a time': [(w, id) => w.lead(P.top, 'taskboard_update', { id, status: STATUS.blocked, block: PAUSE.time() }), false],
    'a drop': [(w, id) => w.lead(P.top, 'taskboard_update', { id, status: STATUS.dropped }), false],
    'a note': [(w, id) => note(w, id, 'fbtest noted'), false],
    'a new requirement': [(w, id) => w.lead(P.top, 'taskboard_append', { id, text: 'fbtest also in Chinese' }), false],
  }
  for (const [label, [settle, goesOn]] of Object.entries(cases)) {
    const { w, id, own, told, open } = await still(t)
    await w.turn(id)
    const [request] = open()
    const out = await settle(w, id, request.id)
    assert.equal(out.ok, true, label + ': ' + json(out))
    assert.deepEqual([open().length, w.exchange(id, request.id).state === 'open'], [0, false], label)
    if (!goesOn) continue
    assert.ok(own().length === 1 && own()[0].includes(GO_ON), label + ': ' + json(own()))
    await w.turn(id)
    assert.deepEqual([open().length, open()[0]?.id === request.id, told().length], [1, false, 2], label + ': the next stillness')
  }
})

/** Its task stands still `count` times, its manager answering each with a message only. */
async function stillnesses(w, id, count) {
  for (let i = 0; i < count; i += 1) {
    await w.turn(id)
    assert.equal(w.open(id, 'still').length, 1, 'stillness ' + (i + 1) + ': ' + json(w.task(id).status))
    assert.equal((await message(w, id)).ok, true)
  }
}

/** A plain task, and one whose running procedure has an open step: the block is the step's then. */
const SHAPES = Object.freeze({ 'a task': undefined, 'a step': { procedure: procedure(['a'], ['b']) } })

test('ACS-BVA-01 three in a row without a change are the Project session\'s; at the fourth the board blocks the task (or its due step) on one question to the owner instead, whose answer goes to the task', async (t) => {
  for (const [label, given] of Object.entries(SHAPES)) {
    const { w, id, own, told, open } = await still(t, { given })
    await stillnesses(w, id, SPEC.stills)
    assert.deepEqual([told().length, w.questions().length, w.task(id).status], [SPEC.stills, 0, STATUS.inProgress], label)
    const before = own().length
    await w.turn(id)
    assert.deepEqual([told().length, open().length, w.questions().length, w.task(id).status], [SPEC.stills, 0, 1, STATUS.blocked], label + ': the fourth is the owner\'s')
    assert.equal(w.questions()[0].projectId, P.top)
    await w.answerOwner(id, 'fbtest drop the old format')
    assert.ok(own().slice(before).some((text) => text.includes('fbtest drop the old format')), label + ': ' + json(own().slice(before)))
  }
})

test('ACS-DT-07 the count starts again with a change of the task, an approved pause among them; a refused pause is none', async (t) => {
  const cases = {
    'a report': [report, true],
    'a note of its manager': [(w, id) => note(w, id, 'fbtest noted'), true],
    'an approved pause': [lifted, true],
    'a refused pause': [async (w, id) => w.act(P.top, 'refuse_block', { taskId: id, requestId: await w.pause(id), text: GO_ON }), false],
    'its manager\'s words alone': [message, false],
  }
  for (const [label, [change, restarts]] of Object.entries(cases)) {
    const { w, id } = await still(t)
    await stillnesses(w, id, SPEC.stills)
    await change(w, id)
    await w.turn(id)
    assert.deepEqual([w.open(id, 'still').length, w.questions().length], restarts ? [1, 0] : [0, 1], label)
    if (!restarts) continue
    await message(w, id)
    await stillnesses(w, id, SPEC.stills - 1)
    assert.equal(w.questions().length, 0, label + ': three more are the Project session\'s')
    await w.turn(id)
    assert.equal(w.questions().length, 1, label + ': the fourth is the owner\'s')
  }
})

test('ACS-ST-02 a stillness its manager does not act on is told at its next two completed turns too; after the third it becomes one question to the owner', async (t) => {
  for (const [label, given] of Object.entries(SHAPES)) {
    const { w, id, told } = await still(t, { given })
    const beside = await w.add()
    const before = json(w.task(beside))
    await w.turn(id)
    for (let count = 1; count <= SPEC.tells; count += 1) {
      assert.deepEqual([told().length, w.questions().length], [count, 0], label + ': told')
      await w.turn(P.top)
    }
    assert.deepEqual([told().length, w.open(id, 'still').length, w.questions().length, w.task(id).status], [SPEC.tells, 0, 1, STATUS.blocked], label)
    await w.turns(P.top, 2)
    await w.turn(id)
    assert.deepEqual([told().length, w.questions().length], [SPEC.tells, 1], label + ': and nobody hears of it again')
    assert.equal(json(w.task(beside)), before, label + ': the task beside it is as it was')
  }
})
