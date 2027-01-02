/**
 * The steps of a procedure and who accepts the result (DESIGN §46.2 "Only the owner skips a step", §46.1 `pass`, §53.4), written from
 * those sections and the contract (fishball-taskboard.md) alone. The cards that ask the owner are ../step-owner-cards'; here is what
 * they leave with the owner and what not. The world is accept/world.mjs; in a procedure of a row a name that ends in "!" is a step
 * marked for the owner's review.
 *
 * ACO-DT-01 the mark, a procedure of the library, either manager, either setting: nothing is taken away without the owner.
 * ACO-ST-01 a step they let be left out: who accepts the result then. ACO-ST-02 that step redone.
 * ACO-ST-03 steps given to a task after it submitted. ACO-DT-04 a done of an unfinished procedure, the setting off.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { accepted, askedOwner, markedDone, ownersCard, passed, sentBack, unchecked, withOwner } from './accept/reviews.mjs'
import { acceptWorld, json, P, procedure, refusedCall, SPEC, STATUS } from './accept/world.mjs'

const { code } = SPEC
const SETTING = Object.freeze([true, false])
const PENDING = 'pending'
const CHANGE = Object.freeze({ yes: 'Change It', no: 'Keep It' })
const ok = (out, label = '') => { assert.equal(out?.ok, true, label + ': ' + json(out)); return out }
const marked = (w, id) => w.stepsOf(id).map(({ name, review }) => name + (review ? '!' : ''))
const statuses = (w, id) => w.stepsOf(id).map(({ status }) => status)
const stepOf = (w, id, name) => w.stepsOf(id).find((step) => step.name === name)
const replace = (w, id, value, project = P.top) => w.lead(project, 'taskboard_update', { id, procedure: value })
const revise = (w, id, stages, project = P.top) => w.lead(project, 'taskboard_step', { taskId: id, action: 'revise', stages: procedure(...stages).stages })
const handsIn = (w, id, name) => w.handsIn(id, stepOf(w, id, name).id)
/** The owner lets step `name` be left out, which its Project session asks them about. */
const leftOut = (w, id, name) => w.leftOut(P.top, id, stepOf(w, id, name).id)
/** The last step `name` is handed in and the task submits its whole result, which nobody asks the owner for yet. */
async function submitted(w, id, name, label) {
  await handsIn(w, id, name)
  w.notices.length = 0
  await w.submit(id)
  unchecked(w, id, label)
}
/** A marked step is handed in, and the owner accepts it. */
async function ownersStep(w, id, name) {
  await handsIn(w, id, name)
  const { id: stepId, review_record: { id: reviewId } } = stepOf(w, id, name)
  ok(await w.owner('approve', { taskId: id, stepId, reviewId, expectedVersion: w.task(id).version }), name + ' accepted')
}

test('ACO-DT-01 taskboard_update with a procedure that takes the mark for the owner\'s review off a step, one from the library, or none, and a revise that takes a mark off: each asks the owner, for a Project session and main, with the setting on and off, and changes nothing before they let it; one that only adds a marked step is made at once', async (t) => {
  const given = [['a!', 'b'], ['c!']]
  for (const on of SETTING) for (const project of [P.top, P.main]) {
    const w = await acceptWorld(t)
    await w.mayFinish(on)
    const library = ok(await w.lead(project, 'taskboard_procedure', { action: 'create', ...procedure(['x!'], ['y']) })).procedure.id
    for (const [what, change, left] of [
      ['a mark off', (id) => replace(w, id, procedure(['a', 'b'], ['c!']), project), [['a', 'b', 'c!']]],
      ['a mark moved', (id) => replace(w, id, procedure(['a!', 'b!'], ['c']), project), [['a!', 'b!', 'c']]],
      ['from the library', (id) => replace(w, id, library, project), [['x!', 'y']]],
      ['none', (id) => replace(w, id, null, project), [undefined]],
      ['a mark off a later stage', (id) => revise(w, id, [['c']], project), [['a!', 'b', 'c']]],
    ]) for (const answer of [CHANGE.yes, CHANGE.no]) {
      const label = ['setting ' + on, project, what, answer].join(', ')
      const id = await w.add({ project, procedure: procedure(...given) })
      ok(await change(id), label)
      assert.deepEqual(marked(w, id), given.flat(), label + ': not before the owner lets it')
      await w.picks(answer)
      assert.deepEqual(w.task(id).procedure === undefined ? undefined : marked(w, id), answer === CHANGE.yes ? left[0] : given.flat(), label)
      assert.deepEqual(w.questions(), [], label)
    }
    const id = await w.add({ project, procedure: procedure(...given) })
    ok(await replace(w, id, procedure(...given, ['d!']), project))
    assert.deepEqual([marked(w, id), w.questions()], [[...given.flat(), 'd!'], []], 'setting ' + on + ', ' + project + ': one more is made at once')
  }
})

test('ACO-ST-01 a step the owner let be left out, marked for their review or not, leaves the result with nobody else: with the setting on the Project session\'s pass, or its done, finishes the task, with it off the owner gets the review card as ever; the steps left out stay skipped', async (t) => {
  const cases = {
    'one that is not marked': [[['a'], ['b']], (w, id) => leftOut(w, id, 'a')],
    'a marked one': [[['a!'], ['b']], (w, id) => leftOut(w, id, 'a')],
    'a marked one beside one that is done': [[['a!', 'c'], ['b']], async (w, id) => { await handsIn(w, id, 'c'); await leftOut(w, id, 'a') }],
    'one of two marked, the other accepted': [[['a!'], ['c!'], ['b']], async (w, id) => { await leftOut(w, id, 'a'); await ownersStep(w, id, 'c') }],
  }
  for (const [what, [stages, skips]] of Object.entries(cases)) for (const [how, on, finish] of [['pass', true, passed], ['done', true, markedDone], ['pass', false, passed]]) {
    const label = what + ', ' + how + ', setting ' + on
    const w = await acceptWorld(t)
    await w.mayFinish(on)
    const id = await w.add({ procedure: procedure(...stages) })
    await skips(w, id)
    await submitted(w, id, 'b', label)
    assert.equal(w.card(id).allowed.includes(STATUS.done), on, label + ': offered: ' + w.card(id).allowed)
    ok(await finish(w, id), label)
    if (!on) { withOwner(w, id, label); ok(await accepted(w, id), label) }
    assert.deepEqual([w.card(id).status, w.reviews().length, stepOf(w, id, 'a').status], [STATUS.done, 0, 'skipped'], label)
  }
})

test('ACO-ST-02 a redo of a marked step the owner had let be left out takes that back: it is theirs to review again, and once they accepted it the Project session\'s pass, or its done, finishes the task without them', async (t) => {
  const when = {
    'while the next stage runs': async () => {},
    'once the procedure is through': (w, id) => handsIn(w, id, 'b'),
  }
  for (const [label, reach] of Object.entries(when)) for (const [how, finish] of Object.entries({ pass: passed, done: markedDone })) {
    const w = await acceptWorld(t)
    const id = await w.add({ procedure: procedure(['a!'], ['b']) })
    await leftOut(w, id, 'a')
    await reach(w, id)
    ok(await w.lead(P.top, 'taskboard_step', { taskId: id, stepId: stepOf(w, id, 'a').id, action: 'redo' }), label)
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
    assert.equal(w.card(id).status, STATUS.inProgress, label)
    assert.deepEqual(statuses(w, id), [STATUS.inProgress], label + ': the board opens it')
    assert.deepEqual(own().map((text) => [/sent it back/, /does not know yet where this step runs/].findIndex((told) => told.test(text))), [0, 1], label + ': told both')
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
