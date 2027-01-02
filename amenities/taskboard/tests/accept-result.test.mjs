/**
 * A Project session looks at a result before the owner is asked (DESIGN §46.1) and its `done` (§46.2), written from those
 * sections, §46.6 and the contract (fishball-taskboard.md) alone. What a pass does while it finishes the task is
 * accept-finish.test.mjs's. The world is accept/world.mjs.
 *
 * ACR-DT-01 who is told of a submitted result: its Project session, or main for a task directly in Default; never another, and
 *   not the owner (no card, no notice). ACR-ST-01 the setting off: a pass brings the owner's card. ACR-ST-02 a send-back and the
 *   next result. ACR-DT-02 pass, ask_owner and send_back × each refusal × the setting. ACR-BVA-01 `checked` 1 and 2000
 *   characters. ACR-BVA-02 the third send-back. ACR-DT-03 what starts that count again. ACR-ST-03 a review nobody acts on.
 * ACR-DT-04 who filed it: what counts as checked. ACR-ST-04 a step for the owner. ACR-DT-05 the owner decides on an unchecked
 *   review. ACR-ST-05 a review of an earlier version, which is the owner's.
 * ACR-EP-03 what the Project session reads that it can do with a result, with the setting on and off.
 * ACR-DT-06, ACR-DT-07 `done` by a manager with the setting off and on, from every status. ACR-DT-08 under a session at work. ACR-EP-01 the setting's route. ACR-EP-02 the page.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { textOf } from 'fishball-test-helpers/react-shim'
import { boardTab } from './view/page.mjs'
import { HOME, HOOK, Q, V3 } from './view/constants.mjs'
import { accepted, askedOwner, asksFor, backToOwner, LOOKED, markedDone, MISSING, ownersCard, passed, refusedByOwner, reopen, rounds, sentBack, TO_OWNER, unchecked, withOwner } from './accept/reviews.mjs'
import { about, acceptWorld, FAR, json, P, procedure, QUESTION, refused, refusedCall, REVIEW, SESSION_STATE, SPEC, STATUS } from './accept/world.mjs'

const { code } = SPEC
/** The setting of §46.2, on unless the owner switched it off. */
const SETTING = Object.freeze([true, false])
const SETTINGS = '/api/fishball-taskboard/settings'
const drop = (w, id) => w.lead(P.top, 'taskboard_update', { id, status: STATUS.dropped })

test('ACR-DT-01 unchecked: a submitted result wakes its own manager once (main for Default, the Project session else), and neither another session nor the owner; the review id stands on the whole card, not in the wake, the snapshot or the board\'s index', async (t) => {
  for (const project of [P.main, P.top, P.mid]) {
    const w = await acceptWorld(t)
    const id = await w.add({ project })
    const read = Object.fromEntries(Object.values(P).map((lane) => [lane, w.reader(lane)]))
    const own = w.reader(id)
    const reviewId = await w.submit(id)
    unchecked(w, id, project)
    const woken = Object.entries(read).filter(([, texts]) => about(texts(), id).length > 0).map(([lane]) => lane)
    assert.deepEqual([woken, about(read[project](), id).length, own().length], [[project], 1, 0], project + ': who was woken')
    const index = project === P.main ? w.service.read({}) : await w.lead(project, 'taskboard_read', {})
    const places = { wake: read[project]().join('\n'), snapshot: w.snapshot(project), index: json(project === P.main ? index.projects : index) }
    for (const [place, text] of Object.entries(places)) assert.ok(!text.includes(reviewId), project + ': no review id in the ' + place)
    assert.ok(w.snapshot(project).includes(id), project + ': the snapshot lists what waits for it')
    if (project !== P.main) assert.equal((await w.lead(project, 'taskboard_read', { taskIds: [id] })).tasks[0].review.id, reviewId, 'the whole card has it')
  }
})

test('ACR-EP-03 what the wake of a result offers: a pass and a send-back, and by the setting that the pass finishes the task, unless the owner wants to accept it themself (ask_owner), or that the owner decides then', async (t) => {
  for (const on of SETTING) {
    const w = await acceptWorld(t)
    await w.mayFinish(on)
    const id = await w.add()
    const read = w.reader(P.top)
    await w.submit(id)
    const [told] = about(read(), id)
    for (const action of ['pass', 'send_back']) assert.ok(told.includes('"' + action + '"'), 'setting ' + on + ': ' + action + ': ' + told)
    assert.deepEqual([told.includes('"ask_owner"'), /finishes the task/i.test(told), /owner then/i.test(told)], [on, on, !on], 'setting ' + on + ': ' + told)
  }
})

test('ACR-ST-01 the setting off, pass: the owner gets the review as it was written, one card and one notice, and the card keeps who looked at what; the task is done only by the owner\'s acceptance, which archives it, and keeps what was looked at', async (t) => {
  const w = await acceptWorld(t)
  await w.mayFinish(false)
  const id = await w.add({ title: 'fbtest passed' })
  const reviewId = await w.submit(id)
  const out = await passed(w, id)
  assert.equal(out.ok, true, json(out))
  const { status, review } = w.card(id)
  assert.deepEqual([status, review.id, review.whatToReview, review.howToVerify, review.checking], [STATUS.awaitingReview, reviewId, REVIEW.whatToReview, REVIEW.howToVerify, undefined])
  assert.deepEqual(review.passed, { at: w.now(), projectId: P.top, checked: LOOKED })
  const [card, ...more] = ownersCard(w, id)
  assert.deepEqual([more.length, asksFor(w.notices, 'fbtest passed').length], [0, 1], 'one card, one notice')
  assert.ok(card.question.detail.includes(REVIEW.whatToReview) && card.question.detail.includes(REVIEW.howToVerify), json(card))
  const decided = await accepted(w, id)
  assert.deepEqual([decided.ok, w.card(id).status, decided.archive?.outcome], [true, STATUS.done, 'archived'], json(decided))
  assert.deepEqual(w.card(id).approvedReview, { ...REVIEW, checked: LOOKED })
})

test('ACR-ST-02 send_back: the task goes on with the text as its manager\'s words, never the owner\'s, and the owner saw nothing; the next result is a new one to look at', async (t) => {
  const w = await acceptWorld(t)
  const id = await w.add()
  const own = w.reader(id)
  const first = await w.submit(id)
  assert.equal((await sentBack(w, id)).ok, true)
  assert.equal(w.card(id).status, STATUS.inProgress)
  const [told, ...more] = own()
  assert.equal(more.length, 0, 'woken once')
  assert.ok(told.includes(MISSING) && /manager/i.test(told) && !/from the owner|owner’s reason|owner decided/i.test(told), told)
  const settled = w.task(id).exchanges.find(({ about: what }) => what === 'review')
  assert.deepEqual([settled.state, settled.answer.by, settled.answer.projectId], ['answered', 'project', P.top])
  assert.deepEqual([w.reviews().length, w.notices.length], [0, 0], 'the owner has nothing')
  const read = w.reader(P.top)
  const second = await w.submit(id)
  const third = await w.submit(id)
  assert.equal(new Set([first, second, third]).size, 3, 'a review of its own each')
  unchecked(w, id, 'the next result, filed again')
  assert.deepEqual([about(read(), id).length, w.open(id, 'review').map((item) => item.reviewId)], [2, [third]], 'its manager is told of each, and only the newest waits')
})

test('ACR-DT-02 refusals, with the setting on and off: pass, ask_owner and send_back of an older review, of a task that left the review, over a running work session, of a review that is the owner\'s, of a closed task and of another Project\'s task change nothing and stop nothing', async (t) => {
  const give = { pass: { checked: LOOKED }, ask_owner: { checked: LOOKED }, send_back: { text: MISSING } }
  const cases = {
    'a newer review': [code.replaced, async (w, id) => { await w.submit(id) }],
    'the task went on': [code.changed, async (w, id) => { await refusedByOwner(w, id) }],
    'a work session runs': [code.busy, async (w, id, worker) => { w.states[worker] = SESSION_STATE.running }],
    'a work session waits': [code.busy, async (w, id, worker) => { w.states[worker] = SESSION_STATE.waiting }],
    'left to the owner already': [code.settled, async (w, id) => { await askedOwner(w, id) }],
    'accepted by the owner': [code.closed, async (w, id) => { await accepted(w, id) }],
    dropped: [code.closed, async (w, id) => { await drop(w, id) }],
    'another Project\'s': [code.notInProject, async () => {}, P.side],
    'the Project above': [code.notInProject, async () => {}, P.main],
  }
  for (const on of SETTING) for (const action of Object.keys(give)) for (const [label, [expected, before, caller = P.top]] of Object.entries(cases)) {
    const w = await acceptWorld(t)
    await w.mayFinish(on)
    const id = await w.add()
    const worker = await w.work(id)
    const reviewId = await w.submit(id)
    await before(w, id, worker)
    await refusedCall(w, () => w.act(caller, action, { taskId: id, reviewId, ...give[action] }), expected, undefined, action + ', ' + label + ', setting ' + on)
  }
  for (const on of SETTING) {
    const w = await acceptWorld(t)
    await w.mayFinish(on)
    const id = await w.add()
    const reviewId = await w.submit(id)
    await w.turn(id, 'stopped')
    await refusedCall(w, () => w.act(P.top, 'send_back', { taskId: id, reviewId, text: MISSING }), code.ownerStopped, 'taskId', 'send_back under the owner\'s Stop')
    if (on) { await refusedCall(w, () => passed(w, id), code.ownerStopped, undefined, 'a pass would finish it behind the owner\'s Stop'); continue }
    assert.equal((await passed(w, id)).ok, true, 'a pass that only asks the owner finishes nothing, and says nothing to the task')
    withOwner(w, id, 'stopped, the setting off')
  }
})

test('ACR-BVA-01 checked: 1 and 2000 characters are taken by a pass and by ask_owner and stay on the card, a finished one\'s too; missing, empty, blank, 2001 and a non-string are invalid-input on it, change nothing and stop nothing', async (t) => {
  for (const [on, action] of [[true, 'pass'], [true, 'ask_owner'], [false, 'pass'], [false, 'ask_owner']]) {
    const label = action + ', setting ' + on
    const w = await acceptWorld(t)
    await w.mayFinish(on)
    const id = await w.add()
    await w.work(id)
    const reviewId = await w.submit(id)
    for (const checked of [undefined, '', '  \n', 'x'.repeat(SPEC.checked + 1), 7]) {
      await refusedCall(w, () => w.act(P.top, action, { taskId: id, reviewId, ...(checked === undefined ? {} : { checked }) }), code.invalid, 'checked', label + ' ' + String(checked).slice(0, 8))
    }
    await refusedCall(w, () => w.act(P.top, 'send_back', { taskId: id, reviewId, text: ' ' }), code.invalid, 'text')
    for (const checked of ['x', '好'.repeat(SPEC.checked)]) {
      const task = await w.add()
      await w.submit(task)
      assert.equal((await w.act(P.top, action, { taskId: task, reviewId: w.card(task).review.id, checked })).ok, true, label + ', ' + checked.length + ' characters')
      const finishes = on && action === 'pass'
      assert.equal(finishes ? w.card(task).approvedReview.checked : w.card(task).review.passed.checked, checked, label)
    }
  }
})

test('ACR-BVA-02 three send-backs, with the setting on and off: the results after the first and the second are looked at again, the one after the third goes to the owner directly and asks the Project session nothing', async (t) => {
  for (const on of SETTING) {
    const w = await acceptWorld(t)
    await w.mayFinish(on)
    const id = await w.add()
    await rounds(w, id, SPEC.sendBacks)
    const read = w.reader(P.top)
    const reviewId = await w.submit(id)
    const { review } = w.card(id)
    assert.deepEqual([review.direct, review.checking, ownersCard(w, id).length, about(read(), id).length], ['sent-back', undefined, 1, 0], 'setting ' + on + ': ' + json(review))
    for (const action of ['pass', 'ask_owner']) await refusedCall(w, () => w.act(P.top, action, { taskId: id, reviewId, checked: LOOKED }), code.settled)
  }
})

test('ACR-DT-03 the count of send-backs starts again with a pass, whether it finishes the task or asks the owner, with either decision of the owner\'s and with a reopening: two more are looked at, and only the third after it goes to the owner directly', async (t) => {
  const restarts = {
    'a pass that finished it, reopened': async (w, id) => { await w.submit(id); await passed(w, id); await reopen(w, id) },
    'a pass, the setting off': async (w, id) => { await w.mayFinish(false); await w.submit(id); await passed(w, id) },
    'ask_owner': async (w, id) => { await w.submit(id); await askedOwner(w, id) },
    'the owner\'s send-back': async (w, id) => { await w.submit(id); await refusedByOwner(w, id) },
    'the owner\'s acceptance, reopened': async (w, id) => { await w.submit(id); await accepted(w, id); await reopen(w, id) },
    'a drop, reopened': async (w, id) => { await drop(w, id); await reopen(w, id) },
    'a third, then the owner\'s send-back of the direct one': async (w, id) => { await rounds(w, id, 1); await w.submit(id); await refusedByOwner(w, id) },
  }
  for (const [label, restart] of Object.entries({ nothing: undefined, ...restarts })) {
    const w = await acceptWorld(t)
    const id = await w.add()
    await rounds(w, id, SPEC.sendBacks - 1)
    if (restart !== undefined) await restart(w, id)
    await rounds(w, id, restart === undefined ? 1 : SPEC.sendBacks)
    await w.submit(id)
    assert.equal(w.card(id).review.direct, 'sent-back', label)
  }
})

test('ACR-ST-03 a review nobody acts on, with the setting on and off, is told at once and again at the end of each of the Project session\'s next two turns, completed, failed or cut, and at no other session\'s; after the third it is the owner\'s, directly', async (t) => {
  const ends = [['completed', 'completed', 'completed'], ['interrupted', 'completed', 'teardown'], ['teardown', 'interrupted', 'completed']]
  for (const on of SETTING) for (const outcomes of ends) {
    const w = await acceptWorld(t)
    await w.mayFinish(on)
    const id = await w.add()
    const beside = await w.add()
    const before = json(w.task(beside))
    const read = w.reader(P.top)
    const reviewId = await w.submit(id)
    for (let told = 1; told <= SPEC.tells; told += 1) {
      assert.equal(about(read(), id).length, told, 'told')
      unchecked(w, id, 'told ' + told)
      for (const outcome of ['completed', 'interrupted']) await w.turn(P.side, outcome)
      assert.equal(about(read(), id).length, told, 'another session\'s turn does not tell it again')
      await w.turn(P.top, outcomes[told - 1])
    }
    const { review } = w.card(id)
    assert.deepEqual([review.id, review.direct, review.checking, ownersCard(w, id).length], [reviewId, 'unanswered', undefined, 1], json(review))
    assert.equal(json(w.task(beside)), before, 'the task beside it is as it was')
    await w.turns(P.top, 2)
    assert.equal(about(read(), id).length, SPEC.tells, 'its manager hears no more of it')
    assert.equal((await w.owner('sendBack', { taskId: id, reviewId, feedback: 'fbtest no' })).ok, true, 'the owner decides it')
  }
})

test('ACR-DT-04 what counts as checked: a review its manager files is passed as filed, a task without its own session has nothing to check, and what the task\'s session submits is unchecked, each also once its procedure is through', async (t) => {
  const byManager = (w, id) => w.lead(P.top, 'taskboard_update', { id, status: STATUS.awaitingReview, review: REVIEW })
  const submits = (w, id) => w.own(id, 'taskboard_submit_own', { review: REVIEW })
  const through = (file) => async (w, id) => { await w.handsIn(id, w.stepsOf(id)[0].id); return file(w, id) }
  const cases = {
    'the manager sets awaiting_review': [{}, byManager, 'passed'],
    'the manager sets awaiting_review after the last step': [{ procedure: procedure(['a']) }, through(byManager), 'passed'],
    'no session of its own': [{ led: false }, byManager, 'nothing to check'],
    'the task submits': [{}, submits, 'unchecked'],
    'the task submits after the last step': [{ procedure: procedure(['a']) }, through(submits), 'unchecked'],
  }
  for (const [label, [given, file, expected]] of Object.entries(cases)) {
    const w = await acceptWorld(t)
    const id = await w.add(given)
    const read = w.reader(P.top)
    const out = await file(w, id)
    assert.equal(out.ok, true, label + ': ' + json(out))
    if (expected === 'unchecked') { unchecked(w, id, label); assert.equal(about(read(), id).length, 1, label + ': told'); continue }
    const { status, review } = w.card(id)
    assert.deepEqual([status, review.checking, ownersCard(w, id).length, about(read(), id).length], [STATUS.awaitingReview, undefined, 1, 0], label + ': the owner has it, its manager is asked nothing: ' + json(review))
    if (expected === 'passed') assert.equal(review.passed?.projectId, P.top, label + ': ' + json(review))
  }
})

test('ACR-ST-04 a step marked for the owner goes straight to the owner and stays theirs, with the setting on and off: its Project session is asked nothing about it, and neither passes it nor finishes the task over it', async (t) => {
  for (const on of SETTING) {
    const w = await acceptWorld(t)
    await w.mayFinish(on)
    const id = await w.add({ procedure: procedure(['a!'], ['b']) })
    const [step] = w.stepsOf(id)
    const read = w.reader(P.top)
    await w.handsIn(id, step.id)
    const reviewId = w.stepsOf(id)[0].review_record.id
    assert.deepEqual([w.reviews().map(({ cardId }) => cardId), about(read(), id).length, w.open(id, 'review').length], [[reviewId], 0, 0], 'setting ' + on)
    const before = json(w.doc())
    for (const action of ['pass', 'ask_owner']) assert.equal((await w.act(P.top, action, { taskId: id, reviewId, checked: LOOKED })).ok, false, 'no manager decides it: ' + action)
    assert.equal((await w.lead(P.top, 'taskboard_update', { id, status: STATUS.done })).ok, false, 'nor finishes the task over it')
    assert.equal(json(w.doc()), before, 'nothing written')
    assert.deepEqual([w.stepsOf(id)[0].status, w.reviews().length, w.ended], [STATUS.awaitingReview, 1, []], 'still the owner\'s')
  }
})

test('ACR-DT-05 the owner may decide on an unchecked review: an acceptance finishes the task, a send-back goes straight to the task\'s session in the owner\'s words; its Project session has nothing left to decide, and the next result is its to look at', async (t) => {
  const w = await acceptWorld(t)
  const [kept, again] = [await w.add(), await w.add()]
  const [first, second] = [await w.submit(kept), await w.submit(again)]
  assert.equal((await w.owner('approve', { taskId: kept, reviewId: first, expectedVersion: w.task(kept).version })).ok, true)
  const own = w.reader(again)
  assert.equal((await w.owner('sendBack', { taskId: again, reviewId: second, feedback: 'fbtest the owner says no' })).ok, true)
  assert.deepEqual([w.card(kept).status, w.card(again).status], [STATUS.done, STATUS.inProgress])
  assert.ok(own().length === 1 && own()[0].includes('fbtest the owner says no') && /owner/i.test(own()[0]), json(own()))
  const read = w.reader(P.top)
  await w.turn(P.top)
  assert.deepEqual([w.open(again, 'review').length, about(read(), kept).concat(about(read(), again)).length], [0, 0], 'nothing waits for its manager')
  refused(await w.act(P.top, 'pass', { taskId: again, reviewId: second, checked: LOOKED }), code.changed)
  await w.submit(again)
  unchecked(w, again, 'the next result')
})

/** A board 1.5.0 left with a result that waits for the owner: the review has no mark, it is nobody's request and nothing is on its way. */
async function boardOf150(t, project) {
  const old = await acceptWorld(t)
  const id = await old.add({ project })
  const reviewId = await old.submit(id)
  const stored = JSON.parse(json(old.doc()))
  assert.equal(stored.tasks.find((task) => task.id === id).review.unchecked, true, 'precondition: this version marks it')
  for (const task of stored.tasks) { delete task.exchanges; delete task.review?.unchecked }
  const { next } = await old.restart({ ...stored, facts: {} })
  return { w: next, id, reviewId }
}
test('ACR-ST-05 a review still pending from 1.5.0 was submitted to the owner and stays with them: after the first start it is on their card, no session is woken to check it, however long, and no manager passes it; the owner\'s acceptance finishes the task, their send-back goes straight to it, and its next result is its Project session\'s to look at first: after a send-back its pass finishes the task, and while the owner had not decided it brings them that result, which only they accept', async (t) => {
  for (const project of [P.top, P.main]) for (const decides of ['accepts', 'sends back', 'has not decided']) {
    const label = project + ', the owner ' + decides
    const { w, id, reviewId } = await boardOf150(t, project)
    const heard = [id, ...Object.values(P)].flatMap((lane) => [true, false].map((waking) => w.reader(lane, { waking, from: 0 })))
    for (const when of ['after the start', 'later']) {
      withOwner(w, id, label + ', ' + when)
      assert.deepEqual([w.card(id).review.id, w.card(id).review.passed, w.card(id).review.direct], [reviewId, undefined, undefined], label + ', ' + when)
      assert.deepEqual(heard.flatMap((texts) => about(texts(), id)), [], label + ', ' + when + ': nobody is asked to check it')
      assert.ok(!w.snapshot(project).includes('"' + reviewId + '"') && w.open(id, 'review').length === 0, label + ', ' + when + ': nothing is listed for its manager')
      await w.turns(project, SPEC.tells + 1)
      await w.tick(24 * 3_600_000)
    }
    for (const action of ['pass', 'ask_owner']) await refusedCall(w, () => w.act(project, action, { taskId: id, reviewId, checked: LOOKED }), code.settled, undefined, label + ', ' + action)
    if (decides === 'accepts') {
      assert.equal((await accepted(w, id)).ok, true, label)
      assert.deepEqual([w.card(id).status, w.card(id).approvedReview, w.reviews().length], [STATUS.done, REVIEW, 0], label)
      continue
    }
    const [own, read] = [w.reader(id), w.reader(project)]
    if (decides === 'sends back') {
      assert.equal((await refusedByOwner(w, id)).ok, true, label)
      assert.ok(w.card(id).status === STATUS.inProgress && own().length === 1 && own()[0].includes('fbtest the owner says no'), label + ': ' + json(own()))
      assert.equal(about(read(), id).length, 0, label)
    }
    await w.submit(id)
    unchecked(w, id, label + ', the next result')
    assert.equal(about(read(), id).length, 1, label + ': now its manager looks at it')
    if (decides === 'sends back') assert.equal((await passed(w, id, project)).ok, true, label)
    else {
      await backToOwner(w, id, label, project)
      assert.equal((await accepted(w, id)).ok, true, label)
    }
    assert.deepEqual([w.card(id).status, w.card(id).approvedReview, w.reviews().length], [STATUS.done, { ...REVIEW, checked: LOOKED }, 0], label)
  }
})

const block = (w, id, hook) => w.lead(P.top, 'taskboard_update', { id, status: STATUS.blocked, block: { reason: 'fbtest wait', hook } })
/** A task in each place a manager might finish it from. */
const PLACES = Object.freeze({
  in_progress: { at: STATUS.inProgress },
  'in_progress, no session of its own': { at: STATUS.inProgress, given: { led: false } },
  blocked: { at: STATUS.blocked, go: (w, id) => block(w, id, { kind: 'time', at: FAR }) },
  'blocked on the owner\'s answer': { at: STATUS.blocked, go: (w, id) => block(w, id, { kind: 'userFeedback', question: QUESTION }) },
  'awaiting_review, unchecked': { at: STATUS.awaitingReview, go: (w, id) => w.submit(id) },
  'awaiting_review, filed by its manager': { at: STATUS.awaitingReview, given: { led: false }, go: (w, id) => w.lead(P.top, 'taskboard_update', { id, status: STATUS.awaitingReview, review: REVIEW }) },
  'awaiting_review, asked by its Project session': { at: STATUS.awaitingReview, go: TO_OWNER['asked by its Project session'].go, checked: LOOKED },
  'awaiting_review, sent back three times': { at: STATUS.awaitingReview, go: TO_OWNER['sent back three times'].go },
  'awaiting_review, nobody acted on it': { at: STATUS.awaitingReview, go: TO_OWNER['nobody acted on it'].go },
  'sent back by the owner': { at: STATUS.inProgress, go: async (w, id) => { await w.submit(id); await refusedByOwner(w, id) } },
  'a complete procedure': { at: STATUS.inProgress, given: { procedure: procedure(['a']) }, go: (w, id) => w.handsIn(id, w.stepsOf(id)[0].id) },
  dropped: { at: STATUS.dropped, go: drop },
})

test('ACR-DT-06 the setting off: a manager\'s done is refused OWNER_ACCEPTS_TASKS from every status, with a hint to submit or pass a review, and changes nothing; the card does not offer it, nor does a wake', async (t) => {
  for (const [label, { at, given, go }] of Object.entries({ ...PLACES, 'a work session runs': { at: STATUS.inProgress, go: (w, id) => w.work(id, SESSION_STATE.running) } })) {
    const w = await acceptWorld(t)
    await w.mayFinish(false)
    const read = w.reader(P.top)
    const id = await w.add(given)
    await go?.(w, id)
    await w.turn(id)
    await w.turns(P.top, 2)
    assert.equal(w.card(id).status, at, 'precondition: ' + label)
    assert.ok(!w.card(id).allowed.includes(STATUS.done), label + ': not offered: ' + w.card(id).allowed)
    assert.ok(!read().some((text) => /status: "done"|status "done"/.test(text)), label + ': no wake offers it')
    const out = await refusedCall(w, () => w.lead(P.top, 'taskboard_update', { id, status: STATUS.done }), code.ownerAccepts, undefined, label)
    assert.ok(/submit/i.test(out.hint) && /pass/i.test(out.hint) && !out.allowed.includes(STATUS.done), label + ': ' + json(out))
  }
})

test('ACR-DT-07 the setting on (the default): a manager\'s done finishes a submitted result, also one that is with the owner; of its review the texts stay as the approved one, with what was looked at, and its id decides nothing more. From every other status it is STATUS_TRANSITION_NOT_ALLOWED and changes nothing, and neither the card nor a wake offers it', async (t) => {
  for (const [label, { at, given, go, checked }] of Object.entries(PLACES)) {
    const w = await acceptWorld(t)
    const read = w.reader(P.top)
    const id = await w.add(given)
    await go?.(w, id)
    assert.equal(w.card(id).status, at, 'precondition: ' + label)
    const submitted = at === STATUS.awaitingReview
    assert.equal(w.card(id).allowed.includes(STATUS.done), submitted, label + ': offered: ' + w.card(id).allowed)
    if (!submitted) {
      const out = await refusedCall(w, () => markedDone(w, id), code.notAllowed, undefined, label)
      assert.ok(!out.allowed.includes(STATUS.done), label + ': ' + json(out))
      await w.turn(id)
      await w.turns(P.top, 2)
      assert.ok(!read().some((text) => /status: "done"|status "done"/.test(text)), label + ': no wake offers it: ' + json(read()))
      await refusedCall(w, () => markedDone(w, id), code.notAllowed, undefined, label + ', later')
      continue
    }
    const reviewId = w.card(id).review.id
    const out = await markedDone(w, id)
    assert.deepEqual([out.ok, w.card(id).status], [true, STATUS.done], label + ': ' + json(out))
    assert.deepEqual([w.card(id).approvedReview, w.card(id).review], [{ ...REVIEW, ...(checked === undefined ? {} : { checked }) }, undefined], label)
    assert.equal(w.reviews().length, 0, label + ': no card left for the owner')
    refused(await w.owner('sendBack', { taskId: id, reviewId, feedback: 'fbtest late' }), code.changed)
  }
})

test('ACR-DT-08 a manager\'s done of a task whose work session runs, waits or is unknown, or whose procedure is not through, keeps that refusal and stops nothing, with the setting on; only a drop closes it', async (t) => {
  const cases = {
    'a work session runs': [code.running, {}, (w, id) => w.work(id, SESSION_STATE.running)],
    'a work session waits for the owner': [code.waiting, {}, (w, id) => w.work(id, SESSION_STATE.waiting)],
    'a work session is unknown': [code.unknown, {}, (w, id) => w.work(id, SESSION_STATE.unknown)],
    'a running procedure': [code.incomplete, { procedure: procedure(['a'], ['b']) }],
  }
  for (const [label, [expected, given, go]] of Object.entries(cases)) {
    const w = await acceptWorld(t)
    const id = await w.add(given)
    await go?.(w, id)
    assert.ok(!w.card(id).allowed.includes(STATUS.done), label + ': ' + w.card(id).allowed)
    await refusedCall(w, () => markedDone(w, id), expected, undefined, label)
    assert.deepEqual([(await drop(w, id)).ok, w.card(id).status], [true, STATUS.dropped], label)
  }
})

test('ACR-EP-01 the settings route: {projectMayFinish: true | false} is stored and read by every board view, on at first; anything but a boolean, and a second key with it, is invalid-input and changes nothing', async (t) => {
  const w = await acceptWorld(t)
  const shown = async () => [w.service.view().projectMayFinish, w.service.read({}).projectMayFinish, (await w.lead(P.top, 'taskboard_read', {})).projectMayFinish]
  assert.deepEqual([w.doc().projectMayFinish, ...await shown()], [undefined, true, true, true], 'nothing stored: on')
  for (const value of [false, true, false]) {
    assert.equal((await w.owner('settings', { projectMayFinish: value })).ok, true)
    assert.deepEqual([w.doc().projectMayFinish, ...await shown()], Array(4).fill(value))
  }
  for (const value of ['true', 'false', 1, 0, null, undefined, {}, []]) await refusedCall(w, () => w.owner('settings', { projectMayFinish: value }), code.invalid, 'projectMayFinish', String(value))
  await refusedCall(w, () => w.owner('settings', { projectMayFinish: false, resume: true }), code.invalid, undefined, 'two settings')
})

test('ACR-EP-02 the page (en, zh): an unchecked review has the status "Checking", the result only, and is no "needs you" row; one the Project session asked the owner to accept is, with a line under the review of what its Project session looked at; the setting stands on the board', async (t) => {
  const copy = {
    en: { checking: 'Checking', checked: 'Checked: ' + LOOKED, setting: 'Let Project sessions mark tasks as finished' },
    zh: { checking: '检查中', checked: '已检查：' + LOOKED, setting: '允许项目会话自行标注任务完成' },
  }
  const w = await acceptWorld(t)
  const id = await w.add({ project: P.main })
  await w.submit(id)
  const before = w.service.view()
  await askedOwner(w, id, P.main)
  const after = w.service.view()
  await w.mayFinish(false)
  const off = w.service.view()
  const needs = (tab) => tab.byAttr(HOME.hook.zone, HOME.zone.needs).flatMap((zone) => tab.byAttr(HOME.hook.row, id, [zone])).length
  const wakeLine = (tab) => tab.byAttr(Q.hook.wake).map(textOf)
  for (const [lang, words] of Object.entries(copy)) {
    const home = await boardTab(t, { lang, open: null })
    await home.deliver(before)
    assert.equal(needs(home), 0, lang + ': the owner has nothing to do')
    await home.deliver(after)
    assert.equal(needs(home), 1, lang + ': now it needs the owner')
    await home.press(home.action(HOOK.settingsAction)[0], 'the settings gear')
    const box = () => home.byAttr('role', 'switch', home.byAttr(HOOK.settingsScreen)).map(({ tag, props }) => [tag, props['aria-label'], props['aria-checked']])
    assert.deepEqual(box(), [['button', words.setting, true]], lang + ': the setting, on by default')
    await home.deliver(off)
    assert.deepEqual(box(), [['button', words.setting, false]], lang + ': the setting, switched off')
    home.answer(SETTINGS, () => ({ status: 200, json: { ok: true } }))
    await home.press(home.byAttr('role', 'switch')[0], words.setting)
    assert.deepEqual(home.fetches().filter(({ path }) => path === SETTINGS).map((call) => call.json()), [{ projectMayFinish: true }], lang + ': a press sends the other value')
    const tab = await boardTab(t, { lang, open: V3.defaultId })
    await tab.deliver(before)
    assert.deepEqual(wakeLine(tab), [words.checking], lang)
    await tab.deliver(after)
    assert.ok(!tab.text().includes(words.checking) && tab.text().includes(words.checked), lang + ': ' + tab.text().slice(0, 400))
  }
})
