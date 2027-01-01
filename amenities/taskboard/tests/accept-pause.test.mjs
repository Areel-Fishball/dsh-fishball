/**
 * A task that wants to wait asks, and its Project session judges it (DESIGN §46.4), written from that section alone. The world is
 * accept/world.mjs.
 *
 * ACP-EP-01 what asking answers and leaves. ACP-BVA-01 needs. ACP-BVA-02 the time. ACP-DT-01 what may not be asked.
 * ACP-DT-02 a step of a procedure. ACP-ST-01 a second request. ACP-DT-03 what ends a request unjudged. ACP-ST-02 its time comes
 * first. ACP-DT-04 an approval (a time, tasks). ACP-BVA-03 1 to 20 tasks. ACP-DT-05 a circle. ACP-ST-03 a refusal.
 * ACP-DT-06, ACP-DT-07 the manager's own block. ACP-DT-08 several tasks, met in every order, with the setting of §46.2 on and
 * off. ACP-DT-09 one or all dropped. ACP-DT-10 tasks that are finished already, and passed ones the owner has still to accept.
 * ACP-ST-04 with the owner, then sent back. ACP-EP-02 only the owner's card blocks at once. ACP-EP-03 the page.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { textOf } from 'fishball-test-helpers/react-shim'
import { boardTab } from './view/page.mjs'
import { HOME, Q, V3 } from './view/constants.mjs'
import { about, acceptWorld, FAR, json, NAME, P, PAUSE, procedure, QUESTION, refused, refusedCall, SESSION_STATE, SPEC, START, STATUS } from './accept/world.mjs'

const { code } = SPEC
const HOUR = 3_600_000
const WHY = 'fbtest the design is there already'
const asks = (w, id, block) => w.own(id, 'taskboard_block_own', { block })
const approve = (w, id, requestId, more) => w.act(P.top, 'approve_block', { taskId: id, requestId, ...more })
const refuse = (w, id, requestId, text = WHY) => w.act(P.top, 'refuse_block', { taskId: id, requestId, text })
const holds = (w, id, taskIds, more) => w.act(P.top, 'block', { taskId: id, taskIds, reason: 'fbtest after them', ...more })
const ok = (out, label = '') => { assert.equal(out?.ok, true, label + ': ' + json(out)); return out }
const decide = async (w, id, action) => ok(await w.act(P.top, action, { taskId: id, reviewId: w.card(id).review.id, checked: 'fbtest looked' }), action)
const accept = async (w, id) => ok(await w.owner('approve', { taskId: id, reviewId: w.card(id).review.id, expectedVersion: w.task(id).version }), 'accepted')
/** What happens to a task others wait for, by its name: accepted by the owner, by its Project session's pass (the setting on), passed but the owner's to accept. */
const END = Object.freeze({
  done: async (w, id) => { await w.submit(id); await accept(w, id) },
  passed: async (w, id) => { await w.submit(id); await decide(w, id, 'pass') },
  asked: async (w, id) => { await w.submit(id); await decide(w, id, 'ask_owner') },
  dropped: async (w, id) => ok(await w.lead(P.top, 'taskboard_update', { id, status: STATUS.dropped }), 'dropped'),
})
/** One more task of `P.top` per count, waiting for nothing. */
const tasks = async (w, count) => { const ids = []; for (let i = 0; i < count; i += 1) ids.push(await w.add()); return ids }

test('ACP-EP-01 asking: a time or what is needed first files one request with its manager and answers its id; the task stays in_progress, tells its reason and needs, and is not still', async (t) => {
  const needs = ['fbtest the design', 'fbtest a key for the service']
  for (const [block, wait] of [[PAUSE.time(), { kind: 'time', at: FAR }], [PAUSE.needs(needs), { kind: 'prerequisites', needs }]]) {
    const w = await acceptWorld(t)
    const id = await w.add()
    const read = w.reader(P.top)
    const out = ok(await asks(w, id, block))
    const [request, ...more] = w.open(id, 'block')
    assert.deepEqual([out.task.status, more.length, request.id, request.text, request.wait], [STATUS.inProgress, 0, out.requestId, block.reason, wait])
    const [told, ...again] = about(read(), id)
    assert.equal(again.length, 0, 'told once')
    for (const words of [out.requestId, block.reason, ...(wait.needs ?? [])]) assert.ok(told.includes(words), words + ' in ' + told)
    await w.turn(id)
    assert.deepEqual([w.open(id, 'still').length, about(read(), id).length, w.task(id).status], [0, 1, STATUS.inProgress], 'it waits for the judgement: not still')
  }
})

test('ACP-BVA-01 needs: 1 and 10 of them, 1 and 500 characters each, are taken; none, 11, an empty, blank or 501-character one and another shape are invalid-input on them', async (t) => {
  const w = await acceptWorld(t)
  const id = await w.add()
  const many = (count) => Array.from({ length: count }, (_, i) => 'fbtest need ' + i)
  for (const needs of [[], many(SPEC.needs + 1), ['fbtest', ''], ['  '], ['x'.repeat(SPEC.needChars + 1)], [7], 'fbtest', undefined]) {
    await refusedCall(w, () => asks(w, id, { reason: 'fbtest', hook: { kind: 'prerequisites', needs } }), code.invalid, 'block.hook.needs', json(needs)?.slice(0, 20))
  }
  for (const needs of [['x'], many(SPEC.needs), ['好'.repeat(SPEC.needChars)]]) ok(await asks(w, id, PAUSE.needs(needs)), needs.length + ' needs')
})

test('ACP-BVA-02 the time: this very instant and the past are invalid-input, the next millisecond is taken', async (t) => {
  const w = await acceptWorld(t)
  const id = await w.add()
  for (const at of [START - 1, START]) await refusedCall(w, () => asks(w, id, PAUSE.time(at)), code.invalid, 'block.hook.at', String(at - START))
  ok(await asks(w, id, PAUSE.time(START + 1)))
})

test('ACP-DT-01 refusals: a dependency or another hook of a task\'s own is invalid-input with the hint to say what it needs; while a work session runs or an owner\'s question waits a pause is refused like a block', async (t) => {
  const w = await acceptWorld(t)
  const [id, other] = await tasks(w, 2)
  for (const hook of [{ kind: 'dependency', taskId: other }, { kind: 'dependency', taskIds: [other] }]) {
    const out = await refusedCall(w, () => asks(w, id, { reason: 'fbtest', hook }), code.invalid, 'block.hook', json(hook))
    assert.ok(/prerequisites/.test(out.hint), json(out))
  }
  await refusedCall(w, () => asks(w, id, { reason: 'fbtest', hook: { kind: 'userFeedback', question: QUESTION } }), code.invalid, 'block.hook')
  const worker = await w.work(id, SESSION_STATE.running)
  await refusedCall(w, () => asks(w, id, PAUSE.needs()), code.running)
  await w.see(worker, SESSION_STATE.idle)
  ok(await w.lead(P.top, 'taskboard_update', { id, status: STATUS.blocked, block: { reason: 'fbtest ask', hook: { kind: 'userFeedback', question: QUESTION } } }))
  await refusedCall(w, () => asks(w, id, PAUSE.needs()), code.ownerQuestion, 'taskId')
})

test('ACP-DT-02 a step: the task\'s own step block asks for that step alone; a request for another step stands beside it, a second one for the same step replaces the first, and an approval blocks only the step it is for', async (t) => {
  const w = await acceptWorld(t)
  const id = await w.add({ procedure: procedure(['a', 'b']) })
  const [a, b] = w.stepsOf(id).map((step) => step.id)
  const ask = async (stepId, block) => ok(await w.own(id, 'taskboard_step', { stepId, action: 'block', block })).requestId
  const first = await ask(a, PAUSE.time())
  const beside = await ask(b, PAUSE.time())
  const second = await ask(a, PAUSE.needs())
  assert.deepEqual(w.open(id, 'block').map((item) => [item.id, item.stepId]), [[beside, b], [second, a]])
  assert.equal(w.exchange(id, first).state, 'withdrawn')
  assert.deepEqual(w.stepsOf(id).map(({ status }) => status), [STATUS.inProgress, STATUS.inProgress])
  ok(await approve(w, id, beside))
  assert.deepEqual(w.stepsOf(id).map(({ status }) => status), [STATUS.inProgress, STATUS.blocked])
})

test('ACP-ST-01 a second request of the same task replaces the first: only the newest can be judged, and its manager is told of both', async (t) => {
  const w = await acceptWorld(t)
  const id = await w.add()
  const read = w.reader(P.top)
  const first = await w.pause(id, PAUSE.time())
  const second = await w.pause(id, PAUSE.needs())
  assert.deepEqual([w.exchange(id, first).state, w.open(id, 'block').map((item) => item.id), about(read(), id).length], ['withdrawn', [second], 2])
  for (const judge of [approve, refuse]) await refusedCall(w, () => judge(w, id, first), code.settled, 'requestId')
  ok(await refuse(w, id, second))
})

test('ACP-DT-03 a request ends unjudged when a work session runs or the task moves on, and can be judged no more', async (t) => {
  const cases = {
    'a work session runs': (w, id) => w.work(id, SESSION_STATE.running),
    'it submits': (w, id) => w.submit(id),
    'its manager blocks it': async (w, id) => holds(w, id, [await w.add()]),
    'it is dropped': END.dropped,
  }
  for (const [label, end] of Object.entries(cases)) {
    const w = await acceptWorld(t)
    const id = await w.add()
    const requestId = await w.pause(id)
    await end(w, id)
    assert.notEqual(w.exchange(id, requestId).state, 'open', label)
    assert.equal((await approve(w, id, requestId, { taskIds: [await w.add()] })).ok, false, label)
  }
})

test('ACP-ST-02 its time comes before anybody judged it, its own manager or one it was raised to: the request lapses, the task is woken to go on, and nobody can judge it any more', async (t) => {
  for (const raised of [false, true]) {
    const w = await acceptWorld(t)
    const id = await w.add({ project: P.mid })
    const requestId = await w.pause(id, PAUSE.time(START + HOUR))
    if (raised) ok(await w.act(P.mid, 'escalate', { taskId: id, requestId, reason: 'fbtest not mine' }))
    const own = w.reader(id)
    await w.tick(HOUR - 1)
    assert.deepEqual([w.open(id, 'block').length, own().length], [1, 0], 'a millisecond before')
    await w.tick(1)
    assert.deepEqual([w.open(id, 'block').length, own().length, w.task(id).status], [0, 1, STATUS.inProgress], 'raised ' + raised)
    for (const project of [P.mid, P.top]) assert.equal((await w.act(project, 'approve_block', { taskId: id, requestId })).ok, false, NAME[project])
    await w.tick(HOUR)
    assert.equal(own().length, 1, 'once')
  }
})

test('ACP-DT-04 approve_block: a time blocks until then, needs block until the tasks named for them are finished; the task is not woken but reads it with its next input, is no stillness, and goes on once when the wait is over', async (t) => {
  const cases = {
    'a time': [PAUSE.time(START + HOUR), async () => [], { kind: 'time', at: START + HOUR }, (w) => w.tick(HOUR)],
    'one task': [PAUSE.needs(), (w) => tasks(w, 1), undefined, async (w, [id]) => END.passed(w, id)],
    'two tasks': [PAUSE.needs(), (w) => tasks(w, 2), undefined, async (w, ids) => { for (const id of ids) await END.passed(w, id) }],
  }
  for (const [label, [block, find, hook, finish]] of Object.entries(cases)) {
    const w = await acceptWorld(t)
    const id = await w.add()
    const requestId = await w.pause(id, block)
    const taskIds = await find(w)
    const [woken, quiet] = [w.reader(id), w.reader(id, { waking: false })]
    ok(await approve(w, id, requestId, { text: 'fbtest go and rest', ...(taskIds.length ? { taskIds } : {}) }), label)
    const { status, block: held } = w.task(id)
    assert.deepEqual([status, held.reason], [STATUS.blocked, block.reason], label)
    if (hook) assert.deepEqual(held.hook, hook, label)
    assert.deepEqual([woken().length, quiet().length, w.exchange(id, requestId).state], [0, 1, 'answered'], label + ': read later, not woken')
    for (const words of [requestId, 'fbtest go and rest', ...taskIds]) assert.ok(quiet()[0].includes(words), label + ': ' + words + ' in ' + quiet()[0])
    await w.turn(id)
    assert.equal(w.open(id, 'still').length, 0, label + ': no stillness')
    await finish(w, taskIds)
    assert.deepEqual([w.task(id).block.unlockedAt === undefined, woken().length], [false, 1], label + ': it goes on, woken once: ' + json(woken()))
  }
})

test('ACP-BVA-03 taskIds: needs take 1 to 20 existing tasks; none, no field, 21 and one that does not exist are invalid-input on taskIds, for approve_block and block alike, and change nothing', async (t) => {
  const w = await acceptWorld(t)
  const id = await w.add()
  const many = []
  for (let i = 0; i <= SPEC.awaited; i += 1) many.push(await w.add({ led: false }))
  const requestId = await w.pause(id)
  for (const act of [(taskIds) => approve(w, id, requestId, { taskIds }), (taskIds) => holds(w, id, taskIds)]) {
    for (const taskIds of [undefined, [], many, ['t_fbtest_none'], [many[0], 't_fbtest_none'], many[0]]) await refusedCall(w, () => act(taskIds), code.invalid, 'taskIds', json(taskIds)?.slice(0, 30))
  }
  await refusedCall(w, () => w.act(P.top, 'block', { taskId: id, taskIds: [many[0]], reason: ' ' }), code.invalid, 'reason')
  const byHand = (taskIds) => w.lead(P.top, 'taskboard_update', { id, status: STATUS.blocked, block: { reason: 'fbtest', hook: { kind: 'dependency', taskIds } } })
  for (const taskIds of [[], many, ['t_fbtest_none']]) await refusedCall(w, () => byHand(taskIds), code.invalid, undefined, 'a dependency hook by hand')
  ok(await approve(w, id, requestId, { taskIds: many.slice(0, SPEC.awaited) }), 'twenty')
  ok(await byHand(many.slice(1)), 'twenty by hand')
  const one = await w.add()
  ok(await approve(w, one, await w.pause(one), { taskIds: [many[0]] }), 'one')
  assert.deepEqual([w.task(id).status, w.task(one).status], [STATUS.blocked, STATUS.blocked])
})

test('ACP-DT-05 a circle is refused through any of the tasks: itself, one that waits for it, and one that waits for it through another, alone or beside a good one', async (t) => {
  const w = await acceptWorld(t)
  const [id, near, far, good] = await tasks(w, 4)
  ok(await holds(w, near, [id, good]))
  ok(await holds(w, far, [good, near]))
  const requestId = await w.pause(id)
  for (const act of [(taskIds) => approve(w, id, requestId, { taskIds }), (taskIds) => holds(w, id, taskIds)]) {
    for (const [label, taskIds] of Object.entries({ itself: [id], near: [near], far: [far], 'a good one first': [good, far] })) await refusedCall(w, () => act(taskIds), code.cycle, 'taskIds', label)
  }
  ok(await approve(w, id, requestId, { taskIds: [good] }))
})

test('ACP-ST-03 refuse_block: the task is woken with the reason and goes on, in_progress; without a reason nothing changes', async (t) => {
  const w = await acceptWorld(t)
  const id = await w.add()
  const requestId = await w.pause(id)
  const own = w.reader(id)
  await refusedCall(w, () => w.act(P.top, 'refuse_block', { taskId: id, requestId }), code.invalid, 'text')
  ok(await refuse(w, id, requestId))
  assert.ok(own().length === 1 && own()[0].includes(WHY) && !/from the owner|owner’s reason/i.test(own()[0]), json(own()))
  assert.deepEqual([w.task(id).status, w.exchange(id, requestId).state, w.exchange(id, requestId).answer.by], [STATUS.inProgress, 'answered', 'project'])
  await refusedCall(w, () => approve(w, id, requestId, { taskIds: [id] }), code.settled, 'requestId')
  await w.turn(id)
  assert.equal(w.open(id, 'still').length, 1, 'a turn that does nothing with it is a stillness')
})

test('ACP-DT-06 the manager\'s own block, whatever the task\'s work sessions do: the task waits, is woken with the reason and the tasks, work that runs or waits neither lifts nor replaces it, and it is told once when they are finished', async (t) => {
  for (const [state, next] of [[SESSION_STATE.idle, SESSION_STATE.running], [SESSION_STATE.running, SESSION_STATE.waiting], [SESSION_STATE.running, SESSION_STATE.idle]]) {
    const label = state + ' → ' + next
    const w = await acceptWorld(t)
    const [id, first, second] = await tasks(w, 3)
    const worker = await w.work(id, state)
    const own = w.reader(id)
    ok(await holds(w, id, [first, second]), label)
    const blockId = w.task(id).block.id
    assert.ok(own().length === 1 && ['fbtest after them', first, second].every((words) => own()[0].includes(words)), label + ': ' + json(own()))
    for (const seen of [next, state]) {
      await w.see(worker, seen)
      assert.deepEqual([w.task(id).status, w.task(id).block?.id], [STATUS.blocked, blockId], label + ', ' + seen)
    }
    await END.passed(w, first)
    assert.equal(w.task(id).block.unlockedAt, undefined, label + ': one is not all')
    const before = own().length
    await END.done(w, second)
    assert.equal(own().length - before, 1, label + ': told that they are finished: ' + json(own().slice(before)))
  }
})

test('ACP-DT-07 the manager\'s own block and a procedure: with a running one the step has to be named, else STEP_REQUIRED, and only that step waits', async (t) => {
  const w = await acceptWorld(t)
  const other = await w.add()
  const id = await w.add({ procedure: procedure(['a', 'b'], ['c']) })
  const [a, , c] = w.stepsOf(id).map((step) => step.id)
  await refusedCall(w, () => holds(w, id, [other]), code.stepRequired, 'stepId')
  assert.equal((await holds(w, id, [other], { stepId: c })).ok, false, 'a step that is not open yet')
  ok(await holds(w, id, [other], { stepId: a }))
  assert.deepEqual(w.stepsOf(id).map(({ status }) => status), [STATUS.blocked, STATUS.inProgress, 'pending'])
})

test('ACP-DT-08 several tasks: each met once its result is accepted, by its Project session\'s pass or by the owner, in any order; a submitted one and a passed one that waits for the owner are not enough, and the waiting task goes on once, when the last one is met', async (t) => {
  const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]
  // What the Project session does with each result: its pass finishes the task while the setting is on, else it asks the owner.
  const cases = [[true, ['ask_owner', 'pass', 'ask_owner']], [true, ['pass', 'ask_owner', 'pass']], [false, ['pass', 'pass', 'ask_owner']]]
  for (const [on, actions] of cases) for (const order of orders) {
    const label = 'setting ' + on + ': ' + order.map((i) => i + ' ' + actions[i]).join(', ')
    const w = await acceptWorld(t)
    await w.mayFinish(on)
    const [id, ...awaited] = await tasks(w, 4)
    ok(await approve(w, id, await w.pause(id), { taskIds: awaited }))
    const own = w.reader(id)
    const waits = (why) => assert.deepEqual([w.task(id).status, w.task(id).block.unlockedAt, own().length], [STATUS.blocked, undefined, 0], label + ': ' + why)
    for (const i of order) {
      waits('not before the last')
      await w.submit(awaited[i])
      waits('submitted is not accepted')
      if (on && actions[i] === 'pass') { await decide(w, awaited[i], 'pass'); continue }
      await decide(w, awaited[i], actions[i])
      await w.tick()
      waits('passed, but the owner has still to accept it')
      await accept(w, awaited[i])
    }
    const lifted = w.task(id).block
    assert.notEqual(lifted.unlockedAt, undefined, label + ': lifted')
    await w.tick()
    assert.deepEqual([own().length, w.task(id).block], [1, lifted], label + ': once')
  }
})

test('ACP-DT-09 dropped: the waiting task\'s manager is woken once to change its plan, the wait stands and the task is not woken, for one dropped among others and for the last one left', async (t) => {
  const cases = { 'one of two': ['dropped'], 'the one left after the other passed': ['passed', 'dropped'], 'dropped, then the other passed': ['dropped', 'passed'] }
  for (const [label, ends] of Object.entries(cases)) {
    const w = await acceptWorld(t)
    const [id, ...awaited] = await tasks(w, 3)
    ok(await approve(w, id, await w.pause(id), { taskIds: awaited }))
    const [read, own] = [w.reader(P.top), w.reader(id)]
    for (const [i, end] of ends.entries()) await END[end](w, awaited[i])
    const gone = awaited[ends.indexOf('dropped')]
    const told = () => read().filter((text) => text.includes(id) && text.includes(gone))
    assert.deepEqual([told().length, w.task(id).status, w.task(id).block.unlockedAt, own().length], [1, STATUS.blocked, undefined, 0], label + ': ' + json(read()))
    await w.turns(P.top, 2)
    await w.turn(id)
    assert.equal(told().length, 1, label + ': once')
    ok(await holds(w, id, [await w.add()]), label + ': a new plan')
  }
  const w = await acceptWorld(t)
  const [id, ...awaited] = await tasks(w, 3)
  ok(await approve(w, id, await w.pause(id), { taskIds: awaited }))
  const [read, own] = [w.reader(P.top), w.reader(id)]
  for (const [i, each] of awaited.entries()) {
    await END.dropped(w, each)
    assert.equal(read().filter((text) => text.includes(id)).length, i + 1, 'all dropped: told of each')
  }
  assert.deepEqual([w.task(id).status, w.task(id).block.unlockedAt, own().length], [STATUS.blocked, undefined, 0], 'all dropped: nothing finished, so it still waits')
})

test('ACP-DT-10 finished already, accepted by the owner or by their Project session\'s pass: approve_block and block that name only such tasks are refused on taskIds with the hint that nothing is left to wait for, and change nothing; with an open one beside them, or one whose passed result waits for the owner, they are taken, and wait for that one', async (t) => {
  const act = {
    approve_block: async (w, id) => { const requestId = await w.pause(id); return (taskIds) => approve(w, id, requestId, { taskIds }) },
    block: (w, id) => (taskIds) => holds(w, id, taskIds),
  }
  for (const [action, ready] of Object.entries(act)) for (const last of ['open', 'with the owner']) {
    const label = action + ', ' + last
    const w = await acceptWorld(t)
    const [id, accepted, passed, left] = await tasks(w, 4)
    await END.done(w, accepted)
    await END.passed(w, passed)
    if (last === 'with the owner') await END.asked(w, left)
    const wait = await ready(w, id)
    for (const taskIds of [[accepted], [passed], [accepted, passed]]) {
      const out = await refusedCall(w, () => wait(taskIds), code.invalid, 'taskIds', label + ' ' + json(taskIds))
      assert.match(String(out.hint), /nothing is left to wait for/i, label + ': ' + json(out))
    }
    ok(await wait(last === 'open' ? [accepted, left, passed] : [left]), label)
    assert.deepEqual([w.task(id).status, w.task(id).block.unlockedAt], [STATUS.blocked, undefined], label + ': it waits')
    await (last === 'open' ? END.passed(w, left) : accept(w, left))
    assert.notEqual(w.task(id).block.unlockedAt, undefined, label + ': until that one is finished')
  }
})

test('ACP-ST-04 a passed result that is with the owner, with the setting off or by ask_owner, meets nothing, nor when the owner sends it back; the next one does, once it is accepted', async (t) => {
  for (const [on, action] of [[false, 'pass'], [true, 'ask_owner']]) {
    const label = action + ', setting ' + on
    const w = await acceptWorld(t)
    await w.mayFinish(on)
    const [id, first, second] = await tasks(w, 3)
    ok(await approve(w, id, await w.pause(id), { taskIds: [first, second] }))
    const own = w.reader(id)
    await END.done(w, second)
    const waits = (why) => assert.deepEqual([w.task(id).block.unlockedAt, own().length], [undefined, 0], label + ': ' + why)
    for (const round of [1, 2]) {
      await w.submit(first)
      await decide(w, first, action)
      waits('passed, round ' + round)
      if (round === 1) ok(await w.owner('sendBack', { taskId: first, reviewId: w.card(first).review.id, feedback: 'fbtest no' }))
      waits('sent back or waiting, round ' + round)
    }
    await accept(w, first)
    assert.notEqual(w.task(id).block.unlockedAt, undefined, label)
    assert.equal(own().length, 1, label + ': told once')
  }
})

test('ACP-EP-02 only the owner\'s card blocks at once: a high-risk approval only they can give waits for no Project session, with the setting on and off', async (t) => {
  for (const on of [true, false]) {
    const w = await acceptWorld(t)
    await w.mayFinish(on)
    const id = await w.add()
    const read = w.reader(P.top)
    w.openCard('card', 'q')
    const out = ok(await asks(w, id, { reason: 'fbtest may I delete it?', hook: { kind: 'userFeedback', cardId: 'card', questionId: 'q' } }))
    assert.deepEqual([out.task.status, out.requestId, w.open(id, 'block').length, about(read(), id).length], [STATUS.blocked, undefined, 0, 0])
  }
})

test('ACP-EP-03 the page (en, zh): a task that asks to pause has that as its status, the result only, and is no "needs you" row; once judged the status is gone', async (t) => {
  const copy = { en: 'Pause Requested', zh: '请求暂停' }
  const w = await acceptWorld(t)
  const id = await w.add({ project: P.main })
  const requestId = await w.pause(id)
  const before = w.service.view()
  ok(await w.act(P.main, 'refuse_block', { taskId: id, requestId, text: WHY }))
  const after = w.service.view()
  for (const [lang, words] of Object.entries(copy)) {
    const home = await boardTab(t, { lang, open: null })
    await home.deliver(before)
    assert.equal(home.byAttr(HOME.hook.zone, HOME.zone.needs).flatMap((zone) => home.byAttr(HOME.hook.row, id, [zone])).length, 0, lang)
    const tab = await boardTab(t, { lang, open: V3.defaultId })
    await tab.deliver(before)
    assert.deepEqual(tab.byAttr(Q.hook.wake).map(textOf), [words], lang)
    await tab.deliver(after)
    assert.ok(!tab.text().includes(words), lang)
  }
})
