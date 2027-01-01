/**
 * The steps of a procedure a Project session cannot decide away (DESIGN §46.2 "A step marked for the owner's review stays", §46.1
 * `pass`), written from those sections and the contract (fishball-taskboard.md) alone. The world is accept/world.mjs; in a
 * procedure of a row a name that ends in "!" is a step marked for the owner's review.
 *
 * ACO-DT-01 another procedure, or none, in the place of a task's. ACO-DT-05 the same while a marked step is with the owner. ACO-DT-02 the stages after the current one replaced.
 * ACO-ST-01 a marked step skipped: the owner accepts the result. ACO-DT-03 who may skip it, and which skipped steps count.
 * ACO-ST-02 the skipped step redone. ACO-ST-03 steps given to a task after it submitted. ACO-DT-04 a done of an unfinished procedure, the setting off.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { accepted, askedOwner, LOOKED, markedDone, ownersCard, passed, refusedByOwner, sentBack, unchecked, withOwner } from './accept/reviews.mjs'
import { about, acceptWorld, json, P, procedure, refusedCall, REVIEW, SESSION_STATE, SPEC, STATUS } from './accept/world.mjs'

const { code } = SPEC
const SETTING = Object.freeze([true, false])
const SKIPPED = 'skipped'
const PENDING = 'pending'
const ok = (out, label = '') => { assert.equal(out?.ok, true, label + ': ' + json(out)); return out }
const marks = (w, id) => w.stepsOf(id).filter(({ review }) => review === true).map(({ name }) => name)
const statuses = (w, id) => w.stepsOf(id).map(({ status }) => status)
const stepOf = (w, id, name) => w.stepsOf(id).find((step) => step.name === name)
/** The manager's taskboard_step, and the task's own. */
const step = (w, id, action, name, more = {}, project = P.top) => w.lead(project, 'taskboard_step', { taskId: id, action, stepId: stepOf(w, id, name).id, ...more })
const ownStep = (w, id, action, name, more = {}) => w.own(id, 'taskboard_step', { action, stepId: stepOf(w, id, name).id, ...more })
const replace = (w, id, value, project = P.top) => w.lead(project, 'taskboard_update', { id, procedure: value })
const revise = (w, id, stages, project = P.top) => w.lead(project, 'taskboard_step', { taskId: id, action: 'revise', stages: procedure(...stages).stages })
/** The task ends its last step `name` with its whole result, which nobody asks the owner for yet. */
async function submitted(w, id, name, label) {
  w.notices.length = 0
  ok(await ownStep(w, id, 'done', name, { review: REVIEW }), label)
  unchecked(w, id, label)
}
/** The task ends its marked step with a review, and the owner accepts that. */
async function ownersStep(w, id, name) {
  ok(await ownStep(w, id, 'done', name, { review: REVIEW }), name)
  const { id: stepId, review_record: { id: reviewId } } = stepOf(w, id, name)
  ok(await w.owner('approve', { taskId: id, stepId, reviewId, expectedVersion: w.task(id).version }), name + ' accepted')
}

test('ACO-DT-01 taskboard_update procedure: null, one without a marked step, one with fewer of them and a library one with fewer are refused OWNER_REVIEW_REQUIRED and change nothing, for a Project session and main, with the setting on and off; as many or more, whatever their names and places, are taken; where no step is marked anything is', async (t) => {
  for (const on of SETTING) for (const project of [P.top, P.main]) {
    const label = 'setting ' + on + ', ' + project
    const w = await acceptWorld(t)
    await w.mayFinish(on)
    const library = ok(await w.lead(project, 'taskboard_procedure', { action: 'create', ...procedure(['x!'], ['y']) })).procedure.id
    const given = { project, procedure: procedure(['a!', 'b'], ['c!']) }
    const id = await w.add(given)
    const fewer = { none: null, 'nothing marked': procedure(['a', 'b'], ['c']), 'one of two': procedure(['a!', 'b'], ['c']), 'one of two, elsewhere': procedure(['a'], ['b!']), 'from the library': library }
    for (const [what, value] of Object.entries(fewer)) await refusedCall(w, () => replace(w, id, value, project), code.ownersStep, undefined, label + ', ' + what)
    for (const stages of [[['d!'], ['e', 'f!']], [['g!', 'h!', 'i!']], [['j!'], ['k!'], ['l!']]]) {
      ok(await replace(w, id, procedure(...stages), project), label + ', ' + json(stages))
      assert.deepEqual(w.stepsOf(id).map(({ name, review }) => name + (review ? '!' : '')), stages.flat(), label)
    }
    await refusedCall(w, () => replace(w, id, procedure(['m!'], ['n!']), project), code.ownersStep, undefined, label + ': a step added is one of them too')
    const plain = await w.add({ project, procedure: procedure(['a'], ['b']) })
    ok(await replace(w, plain, procedure(['c']), project), label + ', nothing marked before')
    ok(await replace(w, plain, null, project), label + ', nothing marked before, none after')
    assert.equal(w.task(plain).procedure, undefined, label)
  }
})

test('ACO-DT-05 a marked step that is with the owner now: another procedure is refused OWNER_REVIEW_REQUIRED and changes nothing, also one with as many marked steps or more, with the setting on and off; once the owner decided, the rule on the others holds again', async (t) => {
  for (const on of SETTING) {
    const label = 'setting ' + on
    const w = await acceptWorld(t)
    await w.mayFinish(on)
    const id = await w.add({ procedure: procedure(['a!'], ['b']) })
    ok(await ownStep(w, id, 'done', 'a', { review: REVIEW }), label)
    assert.equal(w.reviews().length, 1, 'precondition: the owner has its card, ' + label)
    for (const value of [null, procedure(['c!']), procedure(['a!'], ['b!'])]) await refusedCall(w, () => replace(w, id, value), code.ownersStep, undefined, label + ', ' + json(value))
    const { id: stepId, review_record: { id: reviewId } } = stepOf(w, id, 'a')
    ok(await w.owner('approve', { taskId: id, stepId, reviewId, expectedVersion: w.task(id).version }), label)
    ok(await replace(w, id, procedure(['d'])), label + ', accepted')
  }
})
test('ACO-DT-02 taskboard_step revise: later stages with fewer marked steps than those they replace are refused OWNER_REVIEW_REQUIRED and change nothing, with the setting on and off; as many or more are taken; a marked step of the current stage stays as it is and a step the owner accepted holds nothing back', async (t) => {
  for (const on of SETTING) {
    const world = async (...stages) => { const w = await acceptWorld(t); await w.mayFinish(on); return { w, id: await w.add({ procedure: procedure(...stages) }) } }
    const label = 'setting ' + on
    const { w, id } = await world(['a'], ['b!'], ['c!', 'd'])
    for (const stages of [[['b'], ['c', 'd']], [['b!'], ['c', 'd']], [['d'], ['c!']], [['e']]]) await refusedCall(w, () => revise(w, id, stages), code.ownersStep, undefined, label + ', ' + json(stages))
    for (const stages of [[['e!'], ['f!']], [['g!', 'h!'], ['i']], [['j!'], ['k!'], ['l!']]]) {
      ok(await revise(w, id, stages), label + ', ' + json(stages))
      assert.deepEqual([marks(w, id).length, w.stepsOf(id).map(({ name }) => name)], [stages.flat().filter((name) => name.endsWith('!')).length, ['a', ...stages.flat().map((name) => name.replace('!', ''))]], label)
    }

    // The current stage's own marked step is not among what a revise replaces, being done or in the owner's review.
    const current = await world(['a!'], ['b'], ['c'])
    for (const review of [false, true]) {
      if (review) ok(await ownStep(current.w, current.id, 'done', 'a', { review: REVIEW }))
      ok(await revise(current.w, current.id, [['d' + review]]), label + ', in review: ' + review)
      assert.deepEqual(marks(current.w, current.id), ['a'], label)
    }

    const through = await world(['a!'], ['b'], ['c!'])
    await ownersStep(through.w, through.id, 'a')
    await refusedCall(through.w, () => revise(through.w, through.id, [['c']]), code.ownersStep, undefined, label + ': the one still to come')
    ok(await revise(through.w, through.id, [['c!'], ['d']]), label)
    const last = await world(['a!'], ['b'], ['c'])
    await ownersStep(last.w, last.id, 'a')
    ok(await revise(last.w, last.id, [['d']]), label + ': the owner has accepted the only one')
  }
})

test('ACO-ST-01 the setting on: once a manager skipped a marked step, its done is OWNER_ACCEPTS_TASKS and not offered, and its pass brings the owner the review card and finishes nothing; the owner\'s acceptance finishes the task, and after their send-back the next result is theirs again', async (t) => {
  for (const inReview of [false, true]) for (const ends of ['accepts', 'sends back first']) {
    const label = (inReview ? 'skipped in review' : 'skipped while it was due') + ', the owner ' + ends
    const w = await acceptWorld(t)
    const id = await w.add({ procedure: procedure(['a!'], ['b']) })
    const waiting = await w.add()
    ok(await w.act(P.top, 'block', { taskId: waiting, taskIds: [id], reason: 'fbtest after it' }))
    if (inReview) ok(await ownStep(w, id, 'done', 'a', { review: REVIEW }))
    ok(await step(w, id, 'skip', 'a'), label)
    assert.deepEqual([statuses(w, id), w.reviews().length], [[SKIPPED, STATUS.inProgress], 0], label)
    const read = w.reader(P.top)
    await submitted(w, id, 'b', label)
    for (const round of ends === 'accepts' ? [1] : [1, 2]) {
      const at = label + ', result ' + round
      const told = about(read(), id).at(-1)
      assert.ok(told.includes('"pass"') && !/finishes the task/i.test(told), at + ': it is not told that its pass finishes the task: ' + told)
      assert.ok(!w.card(id).allowed.includes(STATUS.done), at + ': not offered: ' + w.card(id).allowed)
      await refusedCall(w, () => markedDone(w, id), code.ownerAccepts, undefined, at)
      const log = w.ended.length
      ok(await passed(w, id), at)
      withOwner(w, id, at)
      assert.deepEqual([w.card(id).review.passed, w.ended.slice(log), w.task(waiting).block.unlockedAt], [{ at: w.now(), projectId: P.top, checked: LOOKED }, [], undefined], at)
      await refusedCall(w, () => markedDone(w, id), code.ownerAccepts, undefined, at + ', with the owner')
      if (ends === 'accepts' || round === 2) continue
      ok(await refusedByOwner(w, id), at)
      w.notices.length = 0
      await w.submit(id)
      unchecked(w, id, at + ', sent back')
    }
    ok(await accepted(w, id), label)
    assert.deepEqual([w.card(id).status, w.card(id).approvedReview, w.task(waiting).block.unlockedAt === undefined], [STATUS.done, { ...REVIEW, checked: LOOKED }, false], label)
  }
})

test('ACO-DT-03 which skips leave the result to the owner: a marked step\'s, alone or beside one the owner accepted; not one of a step that is not marked; the task itself cannot skip a marked step, and a skipped one cannot be taken away with its procedure', async (t) => {
  const cases = {
    'a step that is not marked': [[['a'], ['b']], (w, id) => step(w, id, 'skip', 'a'), false],
    'an unmarked one, the marked one accepted': [[['a!', 'c'], ['b']], async (w, id) => { await ownersStep(w, id, 'a'); return step(w, id, 'skip', 'c') }, false],
    'the marked one beside one that is not': [[['a!', 'c'], ['b']], async (w, id) => { ok(await ownStep(w, id, 'done', 'c')); return step(w, id, 'skip', 'a') }, true],
    'one of two marked, the other accepted': [[['a!'], ['c!'], ['b']], async (w, id) => { ok(await step(w, id, 'skip', 'a')); await ownersStep(w, id, 'c'); return { ok: true } }, true],
  }
  for (const [label, [stages, skips, owners]] of Object.entries(cases)) for (const [how, finish] of Object.entries({ pass: passed, done: markedDone })) {
    const w = await acceptWorld(t)
    const id = await w.add({ procedure: procedure(...stages) })
    ok(await skips(w, id), label)
    await submitted(w, id, 'b', label)
    if (owners && how === 'done') { await refusedCall(w, () => finish(w, id), code.ownerAccepts, undefined, label); continue }
    ok(await finish(w, id), label)
    if (owners) withOwner(w, id, label)
    else assert.deepEqual([w.card(id).status, w.reviews().length], [STATUS.done, 0], label + ', ' + how)
  }
  const w = await acceptWorld(t)
  const id = await w.add({ procedure: procedure(['a!'], ['b']) })
  for (const inReview of [false, true]) {
    if (inReview) ok(await ownStep(w, id, 'done', 'a', { review: REVIEW }))
    await refusedCall(w, () => ownStep(w, id, 'skip', 'a'), code.ownersStep, undefined, 'the task itself, in review: ' + inReview)
  }
  // The owner has not accepted a skipped step, so a procedure without one is one with fewer.
  const skipped = await w.add({ procedure: procedure(['a!'], ['b']) })
  ok(await step(w, skipped, 'skip', 'a'))
  for (const value of [null, procedure(['b'])]) await refusedCall(w, () => replace(w, skipped, value), code.ownersStep, undefined, 'skipped, then ' + json(value))
})

test('ACO-ST-02 a redo of the skipped step takes that back: it is the owner\'s to review again, and once they accepted it the Project session\'s pass, or its done, finishes the task without them', async (t) => {
  const when = {
    'while the next stage runs': async () => {},
    'once the procedure is through': async (w, id) => { ok(await ownStep(w, id, 'done', 'b')) },
  }
  for (const [label, reach] of Object.entries(when)) for (const [how, finish] of Object.entries({ pass: passed, done: markedDone })) {
    const w = await acceptWorld(t)
    const id = await w.add({ procedure: procedure(['a!'], ['b']) })
    ok(await step(w, id, 'skip', 'a'))
    await reach(w, id)
    ok(await step(w, id, 'redo', 'a'), label)
    assert.deepEqual(statuses(w, id), [STATUS.inProgress, PENDING], label)
    await ownersStep(w, id, 'a')
    await submitted(w, id, 'b', label)
    assert.ok(w.card(id).allowed.includes(STATUS.done), label + ': offered: ' + w.card(id).allowed)
    ok(await finish(w, id), label + ', ' + how)
    assert.deepEqual([w.card(id).status, w.reviews().length], [STATUS.done, 0], label + ', ' + how)
  }
})

test('ACO-ST-03 steps a task was given after it submitted are still to be done: pass and ask_owner are PROCEDURE_INCOMPLETE and change nothing, with the setting on and off, as is a done; send_back lets the task do them, and its next result can be passed', async (t) => {
  for (const on of SETTING) {
    const label = 'setting ' + on
    const w = await acceptWorld(t)
    await w.mayFinish(on)
    const id = await w.add()
    await w.submit(id)
    ok(await replace(w, id, procedure(['a'])), label)
    unchecked(w, id, label)
    for (const act of [passed, askedOwner, ...(on ? [markedDone] : [])]) await refusedCall(w, () => act(w, id), code.incomplete, undefined, label)
    assert.equal(ownersCard(w, id).length, 0, label)
    const own = w.reader(id)
    ok(await sentBack(w, id), label)
    assert.deepEqual([w.card(id).status, own().length], [STATUS.inProgress, 1], label)
    // Its session staffs the step, which opens the procedure.
    await w.work(id, SESSION_STATE.idle, stepOf(w, id, 'a').id)
    assert.deepEqual(statuses(w, id), [STATUS.inProgress], label)
    await submitted(w, id, 'a', label + ', the next result')
    ok(await passed(w, id), label)
    if (on) assert.equal(w.card(id).status, STATUS.done)
    else withOwner(w, id, label)
  }
})

test('ACO-DT-04 the setting off: a done of a task whose procedure is not through keeps its own refusal, PROCEDURE_INCOMPLETE, and not the owner\'s OWNER_ACCEPTS_TASKS, whether that procedure runs or has not opened yet', async (t) => {
  const cases = {
    'it runs': async (w) => w.add({ procedure: procedure(['a']) }),
    'given after the task submitted': async (w) => { const id = await w.add(); await w.submit(id); ok(await replace(w, id, procedure(['a']))); return id },
  }
  for (const [label, file] of Object.entries(cases)) {
    const w = await acceptWorld(t)
    await w.mayFinish(false)
    const id = await file(w)
    await refusedCall(w, () => markedDone(w, id), code.incomplete, undefined, label)
  }
})
