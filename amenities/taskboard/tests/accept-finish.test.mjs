/**
 * Who finishes a task (DESIGN §46.2): its Project session, by its pass, unless the owner switched that off or the result is left
 * to them. Written from that section, §46.1, §46.4, §46.6 and the contract (fishball-taskboard.md) alone. The world is accept/world.mjs.
 *
 * ACF-EP-01 the setting stored on, off and not at all. ACF-ST-01 a pass finishes the task in one close. ACF-EP-02 so does one of a
 *   complete procedure. ACF-ST-02 a pass cut off after each thing it stored. ACF-ST-04 such a card says when it was finished. ACF-ST-03 ask_owner, with the setting on and off.
 * ACF-DT-01 a result that is the owner's stays theirs with the setting on. ACF-DT-02 the setting switched while a result waits.
 * ACF-ST-05 a result that was sent back. ACF-ST-06 a task the owner stopped. ACF-EP-03 the finished card on the page.
 * A result that left the owner's card before they decided: ACF-DT-03 how it got to them × what took it off. ACF-ST-07 what ends it.
 *   ACF-DT-04 the setting off, and switched on meanwhile. ACF-DT-05 after three send-backs in a row.
 * What a pass is refused for is accept-result's (DT-02, BVA-01), a wait on passed and accepted tasks accept-pause's (DT-08).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { findAll, textOf } from 'fishball-test-helpers/react-shim'
import { boardTab } from './view/page.mjs'
import { reducedMotion } from './view/board-readers.mjs'
import { DISCLOSE, HOME, Q, V3 } from './view/constants.mjs'
import { accepted, askedOwner, asksFor, backToOwner, LOOKED, markedDone, ownersCard, passed, refusedByOwner, reopen, sentBack, TO_OWNER, unchecked, withOwner } from './accept/reviews.mjs'
import { about, acceptWorld, json, P, procedure, refusedCall, REVIEW, SESSION_STATE, SPEC, STATUS } from './accept/world.mjs'

const { code } = SPEC
const APPROVED = Object.freeze({ ...REVIEW, checked: LOOKED })
const cardIn = (doc, id) => doc.tasks.find((task) => task.id === id)
/** A task of `P.top` that its Project session has wait for `id`. */
async function waitingFor(w, id) {
  const waiting = await w.add({ title: 'fbtest after it' })
  assert.equal((await w.act(P.top, 'block', { taskId: waiting, taskIds: [id], reason: 'fbtest after it' })).ok, true, 'precondition: it waits')
  return waiting
}
/** At none of these writes does anything ask the owner about `id`: no card in their deck, no notice, no "needs you" row on their page. */
async function neverAsked(t, writes, id, label) {
  const home = await boardTab(t, { open: null })
  for (const [i, { doc, deck, notices, view }] of writes.entries()) {
    const at = label + ', write ' + i + ' of ' + (writes.length - 1)
    assert.deepEqual([deck, asksFor(notices, cardIn(doc, id).title)], [[], []], at + ': no card and no notice')
    await home.deliver(view)
    assert.deepEqual(home.byAttr(HOME.hook.zone, HOME.zone.needs).flatMap((zone) => home.byAttr(HOME.hook.row, id, [zone])).map(textOf), [], at + ': no "needs you" row')
  }
}
/** `id` is finished by its Project session's pass: done, the review's texts and what was looked at kept, and nothing of it waits for anybody. */
function finished(w, id, label) {
  const { status, approvedReview, review, sessions } = w.card(id)
  assert.deepEqual([status, approvedReview, review, sessions], [STATUS.done, APPROVED, undefined, []], label)
  assert.deepEqual([w.open(id, 'review').length, w.reviews().length, w.questions().length], [0, 0, 0], label + ': nothing waits')
}

test('ACF-EP-01 a board that stores no choice has the setting on, a stored one stays: every board view and the Project session\'s snapshot say so, and by it a pass and a done of a submitted result finish the task or are left to the owner', async (t) => {
  for (const [label, stored, on] of [['nothing stored', undefined, true], ['stored on', true, true], ['stored off', false, false]]) {
    const old = await acceptWorld(t)
    const [byPass, byDone] = [await old.add(), await old.add()]
    for (const id of [byPass, byDone]) await old.submit(id)
    if (stored !== undefined) await old.mayFinish(stored)
    const w = await acceptWorld(t, { stored: JSON.parse(json(old.doc())), after: old })
    assert.equal(w.doc().projectMayFinish, stored, 'precondition: ' + label)
    assert.deepEqual([w.service.view().projectMayFinish, w.service.read({}).projectMayFinish, (await w.lead(P.top, 'taskboard_read', {})).projectMayFinish], [on, on, on], label + ': the board views')
    assert.equal(JSON.parse(w.snapshot(P.top).split('\n').at(-1)).youMayFinish, on, label + ': the snapshot')
    assert.equal(w.card(byDone).allowed.includes(STATUS.done), on, label + ': the allowed moves')
    assert.equal((await passed(w, byPass)).ok, true, label)
    const done = await markedDone(w, byDone)
    assert.deepEqual([w.card(byPass).status, done.ok, done.code], on ? [STATUS.done, true, undefined] : [STATUS.awaitingReview, false, code.ownerAccepts], label)
    assert.equal(w.doc().projectMayFinish, stored, label + ': nobody chose anything')
  }
})

test('ACF-ST-01 a pass finishes the task in one close: done once, its own session archived, its work sessions stopped and released, the request settled, who looked at what kept; at no write in between is the owner asked, nobody is woken for it, and a task that waits for it goes on once', async (t) => {
  const w = await acceptWorld(t)
  const id = await w.add({ title: 'fbtest finished by a pass' })
  const waiting = await waitingFor(w, id)
  const beside = await w.add()
  const [worker, other] = [await w.work(id), await w.work(beside)]
  await w.submit(id)
  const [kept, before, log] = [json(w.task(beside)), w.task(id).version, w.ended.length]
  const read = Object.fromEntries([...Object.values(P), id, beside].flatMap((lane) => [true, false].map((waking) => [lane + (waking ? ' woken' : ' told'), w.reader(lane, { waking })])))
  const own = w.reader(waiting)
  const writes = w.writes()
  const out = await passed(w, id)
  assert.equal(out.ok, true, json(out))
  finished(w, id, 'finished')
  assert.equal(out.task.status, STATUS.done, 'and the pass says so')
  await neverAsked(t, writes, id, 'pass')
  // One close: the card changes once, from a result that waits for its Project session to a finished task.
  const cards = writes.map(({ doc }) => cardIn(doc, id))
  assert.deepEqual(new Set(cards.map(({ status, review }) => json([status, review?.passed, review?.direct]))), new Set([json([STATUS.awaitingReview, undefined, undefined]), json([STATUS.done, undefined, undefined])]), 'nothing in between')
  assert.ok(w.task(id).version > before, 'its version went on')
  assert.equal(w.card(id).activity.filter(({ kind, text }) => kind === 'status' && text.endsWith(STATUS.done)).length, 1, 'done once: ' + json(w.card(id).activity))
  const settled = w.task(id).exchanges.find(({ about: what }) => what === 'review')
  assert.deepEqual([settled.state, settled.answer.by, settled.answer.projectId, settled.answer.text], ['answered', 'project', P.top, LOOKED])
  const ended = w.ended.slice(log)
  assert.deepEqual(ended.filter(([what]) => what.startsWith('archive')), [['archiveTask', id]], 'its own session is archived: ' + json(ended))
  assert.deepEqual(ended.filter(([, whom]) => whom === worker).map(([what]) => what), ['session_stop', 'session_release'], 'its work session: ' + json(ended))
  assert.deepEqual([ended.filter(([, whom]) => whom === other || whom === beside), json(w.task(beside))], [[], kept], 'the task beside it goes on')
  await w.tick()
  await w.turns(P.top, 2)
  for (const [lane, texts] of Object.entries(read)) assert.deepEqual(about(texts(), id).filter((text) => !text.includes(waiting)), [], lane + ': told of it')
  assert.deepEqual([own().length, w.task(waiting).block?.unlockedAt === undefined], [1, false], 'the one that waited for it goes on, once')
})

test('ACF-EP-02 a pass finishes a task whose procedure is complete too, with a step of it that was the owner\'s: that step was accepted by them, the last result by the Project session', async (t) => {
  const w = await acceptWorld(t)
  const id = await w.add({ procedure: procedure(['a!'], ['b']) })
  const [a, b] = w.stepsOf(id).map((step) => step.id)
  const done = async (stepId) => assert.equal((await w.own(id, 'taskboard_step', { stepId, action: 'done', review: REVIEW })).ok, true)
  await done(a)
  const reviewId = w.stepsOf(id)[0].review_record.id
  assert.deepEqual(w.reviews().map(({ cardId }) => cardId), [reviewId], 'the step is the owner\'s')
  assert.equal((await w.owner('approve', { taskId: id, stepId: a, reviewId, expectedVersion: w.task(id).version })).ok, true)
  w.notices.length = 0
  await done(b)
  unchecked(w, id, 'the whole result')
  const writes = w.writes()
  assert.equal((await passed(w, id)).ok, true)
  finished(w, id, 'finished')
  assert.deepEqual(w.stepsOf(id).map(({ status }) => status), [STATUS.done, STATUS.done])
  await neverAsked(t, writes, id, 'pass')
})

test('ACF-ST-02 a pass cut off by a restart: before the close recorded anything the task is as it was; after any write from its first record on, the next start finishes it with the same result, stops and archives what was left, and the owner is never asked', async (t) => {
  const w = await acceptWorld(t)
  const id = await w.add({ title: 'fbtest cut off' })
  const waiting = await waitingFor(w, id)
  const worker = await w.work(id)
  await w.submit(id)
  const log = w.ended.length
  const writes = w.writes()
  assert.equal((await passed(w, id)).ok, true)
  const [first, ...cut] = writes
  assert.ok(cut.length > 0 && cardIn(cut[0].doc, id).status === STATUS.awaitingReview, 'precondition: a record before the task is done')

  const { next: untouched, writes: started } = await w.restart(first.doc)
  unchecked(untouched, id, 'nothing recorded')
  assert.deepEqual([untouched.ended, untouched.task(id).version, untouched.open(id, 'review').length], [[], cardIn(first.doc, id).version, 1], 'nothing recorded: as it was')
  await neverAsked(t, started, id, 'nothing recorded')

  for (const [i, { doc, ended }] of cut.entries()) {
    const label = 'cut off after write ' + (i + 1) + ' of ' + cut.length
    const { next, writes: after } = await w.restart(doc)
    await next.turns(P.top, 2)
    finished(next, id, label)
    assert.deepEqual([next.task(id).version, next.card(id).activity.filter(({ kind, text }) => kind === 'status' && text.endsWith(STATUS.done)).length], [w.task(id).version, 1], label + ': done once')
    assert.notEqual(next.task(waiting).block?.unlockedAt, undefined, label + ': the task that waited goes on')
    await neverAsked(t, after, id, label)
    // What was ended before the cut, and by the next start.
    const all = [...ended.slice(log), ...next.ended]
    for (const call of [['session_stop', worker], ['session_release', worker], ['archiveTask', id]]) assert.ok(all.some((item) => json(item) === json(call)), label + ': ' + call[0] + ': ' + json(all))
  }
})

test('ACF-ST-04 a pass the next start finished leaves the same times as one that was not cut off: when the task changed, when the request was settled, and the time of every line of its activity; and the board starts on it again', async (t) => {
  const w = await acceptWorld(t)
  const id = await w.add()
  await w.work(id)
  await w.submit(id)
  const writes = w.writes()
  assert.equal((await passed(w, id)).ok, true)
  const timesOf = (world) => {
    const { updatedAt, exchanges, activity } = world.card(id)
    return { updated: typeof updatedAt, settled: exchanges.filter((item) => item.answer).map((item) => typeof item.answer.at), lines: [...new Set(activity.map(({ at }) => typeof at))] }
  }
  const expected = { updated: 'number', settled: ['number'], lines: ['number'] }
  assert.deepEqual(timesOf(w), expected, 'not cut off')
  const { next } = await w.restart(writes[1].doc)
  const { next: again } = await next.restart()
  finished(again, id, 'started again')
  assert.deepEqual([timesOf(next), timesOf(again)], [expected, expected], 'cut off after the close\'s first record')
})

test('ACF-ST-03 ask_owner, with the setting on and off: the owner gets the card and decides; until they accept, the task is not done and nothing that waits for it goes on; their send-back goes to the task\'s session, and the next result is its Project session\'s to look at again', async (t) => {
  for (const on of [true, false]) {
    const label = 'setting ' + on
    const w = await acceptWorld(t)
    await w.mayFinish(on)
    const id = await w.add({ title: 'fbtest for the owner' })
    const waiting = await waitingFor(w, id)
    const worker = await w.work(id)
    const go = w.reader(waiting)
    const reviewId = await w.submit(id)
    const log = w.ended.length
    const out = await askedOwner(w, id)
    assert.equal(out.ok, true, json(out))
    withOwner(w, id, label)
    assert.deepEqual([w.card(id).review.id, w.card(id).review.passed], [reviewId, { at: w.now(), projectId: P.top, checked: LOOKED }], label)
    const [card] = ownersCard(w, id)
    assert.ok(card.question.detail.includes(REVIEW.whatToReview) && card.question.detail.includes(REVIEW.howToVerify), json(card))
    assert.equal(asksFor(w.notices, 'fbtest for the owner').length, 1, label + ': one notice')
    await w.turns(P.top, SPEC.tells + 1)
    assert.deepEqual([w.ended.slice(log), go().length, w.task(waiting).block.unlockedAt], [[], 0, undefined], label + ': nothing ended and nothing met before the owner accepts')
    withOwner(w, id, label + ', later')

    const [own, read] = [w.reader(id), w.reader(P.top)]
    assert.equal((await refusedByOwner(w, id, 'fbtest not like this')).ok, true)
    assert.equal(w.card(id).status, STATUS.inProgress, label)
    assert.ok(own().length === 1 && own()[0].includes('fbtest not like this') && /owner/i.test(own()[0]), label + ': straight to the task: ' + json(own()))
    assert.equal(about(read(), id).length, 0, label + ': its Project session is not asked')
    w.notices.length = 0
    await w.submit(id)
    unchecked(w, id, label + ', the next result')
    assert.equal(about(read(), id).length, 1, label + ': its Project session looks at it')

    assert.equal((await askedOwner(w, id)).ok, true)
    assert.equal(w.task(waiting).block.unlockedAt, undefined, label + ': still not met')
    assert.equal((await accepted(w, id)).ok, true)
    finished(w, id, label)
    assert.deepEqual([go().length, w.ended.some((item) => json(item) === json(['session_release', worker]))], [1, true], label + ': accepted, so the task that waited goes on, once')
  }
})

/** TO_OWNER, and the Project session files the result itself. */
const WAYS = Object.freeze({ ...TO_OWNER, 'filed by its Project session': { go: (w, id) => w.lead(P.top, 'taskboard_update', { id, status: STATUS.awaitingReview, review: REVIEW }) } })
test('ACF-DT-01 a result that is the owner\'s is decided by nobody else while the setting is on: asked for, sent to them after three send-backs or because nobody acted, and filed by the Project session itself, it waits for them, and their acceptance finishes the task', async (t) => {
  for (const [label, { go, direct }] of Object.entries(WAYS)) {
    const w = await acceptWorld(t)
    const id = await w.add()
    const waiting = await waitingFor(w, id)
    await go(w, id)
    withOwner(w, id, label)
    assert.equal(w.card(id).review.direct, direct, label)
    const reviewId = w.card(id).review.id
    for (const action of ['pass', 'ask_owner']) await refusedCall(w, () => w.act(P.top, action, { taskId: id, reviewId, checked: LOOKED }), code.settled, undefined, label + ': ' + action)
    await w.turns(P.top, SPEC.tells + 1)
    withOwner(w, id, label + ', later')
    assert.equal(w.task(waiting).block.unlockedAt, undefined, label + ': not met')
    assert.equal((await accepted(w, id)).ok, true, label)
    assert.deepEqual([w.card(id).status, w.task(waiting).block.unlockedAt === undefined], [STATUS.done, false], label)
  }
})

test('ACF-DT-02 switching the setting finishes nothing by itself: a result that is with the owner stays with them whichever way it is switched, and one not looked at yet is finished or left to the owner by the setting at its pass', async (t) => {
  for (const [from, to] of [[false, true], [true, false]]) {
    const label = from + ' to ' + to
    const w = await acceptWorld(t)
    await w.mayFinish(from)
    const [theirs, fresh] = [await w.add(), await w.add()]
    await w.submit(theirs)
    assert.equal((await (from ? askedOwner : passed)(w, theirs)).ok, true)
    withOwner(w, theirs, label + ', before')
    await w.submit(fresh)
    const before = [theirs, fresh].map((id) => json([w.card(id).status, w.card(id).review, w.task(id).version]))
    await w.mayFinish(to)
    await w.tick()
    assert.deepEqual([theirs, fresh].map((id) => json([w.card(id).status, w.card(id).review, w.task(id).version])), before, label + ': both as they were')
    withOwner(w, theirs, label)
    await refusedCall(w, () => passed(w, theirs), code.settled, undefined, label)
    assert.equal((await passed(w, fresh)).ok, true)
    if (to) assert.deepEqual([w.card(fresh).status, w.card(fresh).approvedReview], [STATUS.done, APPROVED], label + ': the pass finishes it')
    else withOwner(w, fresh, label + ', passed')
    assert.equal((await accepted(w, theirs)).ok, true)
    assert.deepEqual([w.card(theirs).status, w.card(theirs).approvedReview], [STATUS.done, APPROVED], label + ': accepted by the owner')
  }
})

/** The two ways a Project session finishes a task, and what stays of its review then. */
const FINISH = Object.freeze({ 'a pass': [passed, APPROVED], 'a done': [markedDone, REVIEW] })
test('ACF-ST-05 only a submitted result finishes a task: one that was sent back, by the owner or by the Project session, is finished neither by a done nor by a pass of the old review, however often it is tried; the next one submitted is, by either', async (t) => {
  const back = {
    'the owner, asked by the Project session': async (w, id) => { await askedOwner(w, id); return refusedByOwner(w, id) },
    'the owner, before anybody checked it': refusedByOwner,
    'the Project session': sentBack,
  }
  for (const [who, send] of Object.entries(back)) for (const [how, [finish, kept]] of Object.entries(FINISH)) {
    const label = who + ', ' + how
    const w = await acceptWorld(t)
    const id = await w.add()
    const waiting = await waitingFor(w, id)
    const reviewId = await w.submit(id)
    assert.equal((await send(w, id)).ok, true, label)
    for (const when of ['at once', 'after a turn of each']) {
      assert.deepEqual([w.card(id).status, w.card(id).allowed.includes(STATUS.done)], [STATUS.inProgress, false], label + ', ' + when)
      await refusedCall(w, () => markedDone(w, id), code.notAllowed, undefined, label + ', ' + when)
      await refusedCall(w, () => w.act(P.top, 'pass', { taskId: id, reviewId, checked: LOOKED }), code.changed, undefined, label + ', ' + when)
      await w.turn(id)
      await w.turn(P.top)
    }
    assert.equal(w.task(waiting).block.unlockedAt, undefined, label + ': what waits for it still waits')
    await w.submit(id)
    assert.equal((await finish(w, id)).ok, true, label)
    assert.deepEqual([w.card(id).status, w.card(id).approvedReview, w.task(waiting).block.unlockedAt === undefined], [STATUS.done, kept, false], label)
  }
})

test('ACF-ST-06 a task the owner stopped is finished neither by its Project session\'s pass nor by its done: both are TASK_STOPPED_BY_OWNER and stop nothing, and its result waits as it was; once the owner lets it go on, either finishes it', async (t) => {
  for (const [how, [finish, kept]] of Object.entries(FINISH)) {
    const w = await acceptWorld(t)
    const id = await w.add()
    await w.work(id)
    await w.submit(id)
    await w.turn(id, 'stopped')
    for (const when of ['at once', 'later']) {
      await refusedCall(w, () => finish(w, id), code.ownerStopped, undefined, how + ', ' + when)
      unchecked(w, id, how + ', ' + when)
      await w.tick(3_600_000)
    }
    await w.ownerContinues(id)
    assert.equal((await finish(w, id)).ok, true, how)
    assert.deepEqual([w.card(id).status, w.card(id).approvedReview], [STATUS.done, kept], how)
  }
})

/** The task goes on while its result is on the owner's card, which goes with that. */
async function goesOn(w, id, go) {
  await go()
  assert.deepEqual([w.card(id).status, w.reviews()], [STATUS.inProgress, []], 'precondition: the card is gone')
}
const addRequirement = (w, id) => goesOn(w, id, async () => assert.equal((await w.lead(P.top, 'taskboard_append', { id, text: 'fbtest also in Chinese' })).ok, true))
/** What takes a result off the owner's card before they decided, each up to the next result to look at; answers the world that goes on. */
const TAKEN_OFF = Object.freeze({
  'the task submits again': async (w, id) => { await w.submit(id); return w },
  'its work session runs again': async (w, id, worker) => { await goesOn(w, id, () => w.see(worker, SESSION_STATE.running)); await w.see(worker, SESSION_STATE.idle); await w.submit(id); return w },
  'a requirement is added': async (w, id) => { await addRequirement(w, id); await w.submit(id); return w },
  'its Project session sends the next one back once': async (w, id) => { await w.submit(id); assert.equal((await sentBack(w, id)).ok, true); await w.submit(id); return w },
  'a restart after the next one was submitted': async (w, id) => { await w.submit(id); return (await w.restart()).next },
})
/** How it got to them, and what of TAKEN_OFF is tried with that. */
const COMES_BACK = Object.freeze({
  'asked by its Project session': ['the task submits again', 'its Project session sends the next one back once', 'a restart after the next one was submitted'],
  'nobody acted on it': ['the task submits again', 'its work session runs again', 'a restart after the next one was submitted'],
  'filed by its Project session': ['a requirement is added', 'its Project session sends the next one back once'],
})
for (const [way, offs] of Object.entries(COMES_BACK)) {
  test('ACF-DT-03 ' + way + ': the result left the owner\'s card before they decided, whatever took it off, so the next one comes back to them, with the setting on: its Project session looks at it first, whose done is OWNER_ACCEPTS_TASKS and whose pass brings the owner the card and one notice; their acceptance finishes the task, which keeps nothing of it', async (t) => {
    for (const off of offs) {
      const label = way + ', then ' + off
      const before = await acceptWorld(t)
      const id = await before.add()
      const worker = await before.work(id)
      await WAYS[way].go(before, id)
      withOwner(before, id, label)
      before.notices.length = 0
      const w = await TAKEN_OFF[off](before, id, worker)
      await backToOwner(w, id, label)
      assert.equal((await accepted(w, id)).ok, true, label)
      finished(w, id, label)
      assert.equal(w.task(id).ownerDecides, undefined, label + ': a closed task keeps nothing of it')
    }
  })
}

test('ACF-DT-05 after three send-backs in a row the next result is on the owner\'s card at once too, whatever took the one before off it: no Project session is asked, and their acceptance finishes the task', async (t) => {
  for (const off of ['the task submits again', 'its work session runs again', 'a requirement is added', 'a restart after the next one was submitted']) {
    const before = await acceptWorld(t)
    const id = await before.add()
    const worker = await before.work(id)
    await WAYS['sent back three times'].go(before, id)
    withOwner(before, id, off)
    const read = before.reader(P.top)
    const w = await TAKEN_OFF[off](before, id, worker)
    withOwner(w, id, off + ', the next one')
    assert.equal(w.card(id).review.direct, 'sent-back', off)
    if (w === before) assert.deepEqual(about(read(), id), [], off + ': nobody is asked to look at it')
    assert.equal((await accepted(w, id)).ok, true, off)
    assert.deepEqual([w.card(id).status, w.card(id).approvedReview, w.task(id).ownerDecides], [STATUS.done, REVIEW, undefined], off)
  }
})

test('ACF-ST-07 the owner\'s decision ends it: after their send-back of the result that came back to them, and in a task that was closed, accepted or dropped, and that they reopened, the next result is an ordinary one, which its Project session\'s pass, or its done, finishes without asking them', async (t) => {
  const dropped = async (w, id) => { assert.equal((await w.owner('drop', { taskId: id, expectedVersion: w.task(id).version })).ok, true, 'dropped'); return reopen(w, id) }
  const ends = {
    'sent back by the owner': async (w, id) => { await backToOwner(w, id, 'sent back'); return refusedByOwner(w, id) },
    'accepted, reopened': async (w, id) => { await backToOwner(w, id, 'accepted'); assert.equal((await accepted(w, id)).ok, true); return reopen(w, id) },
    'dropped while it was with them, reopened': async (w, id) => { await backToOwner(w, id, 'dropped'); return dropped(w, id) },
    'dropped while its Project session looked at it, reopened': dropped,
  }
  for (const [end, go] of Object.entries(ends)) for (const [how, [finish, kept]] of Object.entries(FINISH)) {
    const label = end + ', ' + how
    const w = await acceptWorld(t)
    const id = await w.add()
    await w.submit(id)
    assert.equal((await askedOwner(w, id)).ok, true, label)
    w.notices.length = 0
    await w.submit(id)
    const out = await go(w, id)
    assert.deepEqual([out.ok, w.card(id).status], [true, STATUS.inProgress], label + ': ' + json(out))
    w.notices.length = 0
    await w.submit(id)
    unchecked(w, id, label)
    assert.equal((await finish(w, id)).ok, true, label)
    assert.deepEqual([w.card(id).status, w.card(id).approvedReview, w.reviews(), asksFor(w.notices, w.card(id).title)], [STATUS.done, kept, [], []], label)
  }
})

test('ACF-DT-04 the setting off: a result that left the owner\'s card after a pass is looked at first too, and the next pass asks the owner; it is still theirs when the setting is switched on once it left the card, before the next result or after it', async (t) => {
  const cases = {
    'it stays off': async (w, id) => { await w.submit(id) },
    'switched on before the next result': async (w, id) => { await addRequirement(w, id); await w.mayFinish(true); await w.submit(id) },
    'switched on after it': async (w, id) => { await w.submit(id); await w.mayFinish(true) },
  }
  for (const [label, next] of Object.entries(cases)) {
    const w = await acceptWorld(t)
    await w.mayFinish(false)
    const id = await w.add()
    await w.submit(id)
    assert.equal((await passed(w, id)).ok, true, label)
    withOwner(w, id, label)
    w.notices.length = 0
    await next(w, id)
    await backToOwner(w, id, label)
    assert.equal((await accepted(w, id)).ok, true, label)
    finished(w, id, label)
  }
})

test('ACF-EP-03 the page (en, zh): a finished card says what its Project session looked at, whether its pass or the owner\'s acceptance finished it; one nobody checked says nothing of it', async (t) => {
  const copy = { en: ['Checked: ' + LOOKED, 'Checked:'], zh: ['已检查：' + LOOKED, '已检查：'] }
  const w = await acceptWorld(t)
  const [byPass, byOwner, plain] = [await w.add({ project: P.main }), await w.add({ project: P.main }), await w.add({ project: P.main, note: 'fbtest a note' })]
  await w.submit(byPass)
  await passed(w, byPass, P.main)
  await w.submit(byOwner)
  await askedOwner(w, byOwner, P.main)
  await accepted(w, byOwner)
  await w.submit(plain)
  await accepted(w, plain)
  for (const [lang, [line, word]] of Object.entries(copy)) {
    const tab = await boardTab(t, { lang, open: V3.defaultId, media: reducedMotion })
    await tab.deliver(w.service.view())
    const row = (id) => tab.byAttr(Q.hook.task, id)
    for (const id of [byPass, byOwner, plain]) {
      // A finished task stands on no list: the page's search opens its card (DESIGN §45.4).
      await tab.openTask(id)
      const [toggle] = findAll(row(id), (node) => node.tag === 'button' && node.props[DISCLOSE.hook.expanded] !== undefined)
      if (toggle !== undefined && String(toggle.props[DISCLOSE.hook.expanded]) === 'false') await tab.press(toggle, 'its details')
      const text = row(id).map(textOf).join(' ')
      if (id === plain) assert.ok(text.includes('fbtest a note') && !text.includes(word), lang + ', nobody checked: ' + text)
      else assert.ok(text.includes(line), lang + ': ' + text)
    }
  }
})
