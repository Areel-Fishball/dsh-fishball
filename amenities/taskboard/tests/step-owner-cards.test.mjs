// Who may take a step of a procedure away (fishball-core's DESIGN §53.4; the contract's §9 "The owner's cards"): the owner alone, on a
// card that a skip or a change asks them with; and the steps after the acceptance, the merge among them (§48, §53.1). Black box, from
// the requirements only; world: ./steps/world.mjs.
// Techniques: DT (who asks x where the step stands; the answer x with or without words; what a change does to what has not begun x how
// it is asked for), ST (asked -> the stage before is through -> answered; asked -> the step is over; answered -> an earlier step redone;
// passed -> Tidy -> merged -> the last step -> done), EG (an answer on a card that is gone, a second ask, a restart in between).
import assert from 'node:assert/strict'
import test from 'node:test'
import { A, P, PLACE, S, SPEC, TARGET, TB2A, W1, accepted, flow, json, refused, stagesOf, stepWorld } from './steps/world.mjs'

/** The two cards, by the owner's language. */
const SKIP = Object.freeze({ yes: 'Skip This Step', no: 'Do It' })
const CHANGE = Object.freeze({ yes: 'Change It', no: 'Keep It' })
const ZH = Object.freeze({ skip: ['跳过这一步', '照做'], change: ['按这个改', '保持原样'] })
const WHY = 'fbtest the owner has one already'
const STARTED = 'PROCEDURE_STARTED'
const INCOMPLETE = 'PROCEDURE_INCOMPLETE'

const labelsOf = ({ question }) => question.options.map(({ label }) => label)
const sole = (list, label) => { assert.equal(list.length, 1, label + ': ' + json(list)); return list[0] }
/** The owner's one open card. */
const card = (w, label = 'one card') => sole(w.questions(), label)
/** Who may ask for a skip, each with its own tool and the session that then hears the owner's words. */
const ASKERS = Object.freeze([
  ['the task session', (w, id, name, note = WHY) => w.ownStep(id, A.skip, { stepId: w.step(id, name).id, note }), (w, id) => w.wokenWith(id), (w, id) => w.managerWokenWith(id)],
  ['its manager', (w, id, name, note = WHY) => w.managerStep(id, A.skip, { stepId: w.step(id, name).id, note }), (w, id) => w.managerWokenWith(id), (w, id) => w.wokenWith(id)],
])
const [[, ownAsks], [, managerAsks]] = ASKERS
/** A card's answer as the page that still showed it gives it; `at` is taken while the card was open. */
const late = (w, item) => {
  const { questions } = [...w.io.waiting.values()].find((provider) => (provider.questions?.list?.() ?? []).some(({ cardId }) => cardId === item.cardId))
  return async (label) => { await questions.onAnswer({ cardId: item.cardId, questionId: item.question.id, selected: [label] }); await w.quiet() }
}
const idsOf = (w, id) => w.steps(id).map((step) => step.id)

// ------------------------------------------------------------------------------------------------ a skip asks

test('SO-DT-01 `skip` of a task session and of its manager only asks: the step stands as it did, at work or not begun, no session of it is stopped, and it needs a note', async (t) => {
  for (const [who, asks] of ASKERS) for (const name of ['Plan', 'Check']) {
    const label = who + ', ' + name
    const w = await stepWorld(t)
    const id = await flow(w, ['Plan', 'Build', 'Check'])
    const before = w.standing(id)
    for (const note of [null, '', '  ']) refused(await asks(w, id, name, note), W1.code.invalid, 'note', label + ', note ' + json(note))
    refused(await (who === 'its manager' ? w.managerStep : w.ownStep)(id, A.skip, { stepId: w.step(id, name).id }), W1.code.invalid, 'note', label + ', no note')
    assert.deepEqual(w.questions(), [], label + ': nobody is asked without one')
    accepted(await asks(w, id, name), label)
    await w.quiet()
    assert.deepEqual([w.standing(id), w.dsh.stops, w.io.workers.get(w.on(id, 'Plan'))], [before, [], 'running'], label)
    card(w, label)
  }
})

test('SO-DT-02 the skip card: on the conversation of the task\'s Project, in the owner\'s language, with the step, its stage, the reason and two answers', async (t) => {
  const en = await stepWorld(t)
  const id = await flow(en, ['Plan', 'Build', 'Check'])
  accepted(await ownAsks(en, id, 'Build'))
  const item = card(en)
  assert.equal(item.projectId, P.own)
  assert.equal(item.question.question, 'Skip step 2/3 "Build"?')
  assert.deepEqual(labelsOf(item), [SKIP.yes, SKIP.no])
  assert.ok(json(item.question).includes(WHY), 'the reason: ' + json(item.question))
  assert.ok(json(item.question).includes(en.task(id).title), 'the task: ' + json(item.question))

  const zh = await stepWorld(t, { language: 'zh' })
  const other = await flow(zh, ['Plan', 'Build', 'Check'])
  accepted(await ownAsks(zh, other, 'Build'))
  const { question } = card(zh)
  assert.deepEqual(question.options.map(({ label }) => label), ZH.skip)
  for (const words of ['2/3', 'Build', '跳过', WHY]) assert.ok(json(question).includes(words), words + ': ' + json(question))
  await zh.answers(card(zh), ZH.skip[0])
  await zh.handsIn(other, 'Plan', SPEC.zh.done)
  assert.deepEqual(zh.standing(other), [['Plan', S.done], ['Build', S.skipped], ['Check', S.inProgress]])
})

test('SO-ST-03 "Skip This Step" skips it: its session is stopped and stays on the task, a parallel one goes on, and the next stage opens once the whole stage is through', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, [['Left', 'Right'], 'Check'])
  const [left, right] = [w.on(id, 'Left'), w.on(id, 'Right')]
  accepted(await managerAsks(w, id, 'Left'))
  await w.answers(card(w), SKIP.yes)
  assert.deepEqual(w.standing(id), [['Left', S.skipped], ['Right', S.inProgress], ['Check', S.pending]])
  assert.deepEqual([w.dsh.stops, w.on(id, 'Right')], [[left], right])
  const kept = w.doc().bindings.find(({ sessionId }) => sessionId === left)
  assert.deepEqual([kept.taskId, kept.stepId, kept.endedAt], [id, null, null], 'still the task\'s, on no step')
  assert.deepEqual(w.questions(), [])
  accepted(await ownAsks(w, id, 'Right'))
  await w.answers(card(w), SKIP.yes)
  assert.deepEqual(w.standing(id), [['Left', S.skipped], ['Right', S.skipped], ['Check', S.inProgress]], 'all of the stage skipped')
  assert.ok(w.on(id, 'Check'), 'the next stage\'s session is opened')
})

test('SO-ST-04 a stage of which every step was skipped before it was reached is passed over, and so is one at the end', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan', ['Build', 'Write'], 'Check', 'Report'])
  for (const name of ['Build', 'Write', 'Report']) {
    accepted(await ownAsks(w, id, name), name)
    await w.answers(card(w), SKIP.yes)
    assert.equal(w.step(id, name).status, S.skipped)
  }
  assert.deepEqual([w.step(id, 'Plan').status, w.dsh.starts.length], [S.inProgress, 1], 'the stage at work is not touched')
  await w.handsIn(id, 'Plan')
  assert.deepEqual(w.standing(id), [['Plan', S.done], ['Build', S.skipped], ['Write', S.skipped], ['Check', S.inProgress], ['Report', S.skipped]])
  assert.deepEqual(w.dsh.starts.map(({ stepId }) => stepId), [w.step(id, 'Plan').id, w.step(id, 'Check').id])
  await w.handsIn(id, 'Check')
  assert.equal((await w.card(id)).procedure.complete, true, 'nothing is left')
})

test('SO-DT-05 "Do It": the step is done as it stands; words beside the answer go to whoever asked, not to the other, and into the first message of a step that was not begun', async (t) => {
  for (const [who, asks, hears, other] of ASKERS) for (const words of [undefined, 'fbtest but only the first half']) {
    const label = who + (words === undefined ? ', no words' : ', with words')
    const w = await stepWorld(t)
    const id = await flow(w, ['Plan', 'Build'])
    accepted(await asks(w, id, 'Build'), label)
    await w.answers(card(w), SKIP.no, words)
    assert.deepEqual([w.standing(id), w.questions()], [[['Plan', S.inProgress], ['Build', S.pending]], []], label)
    if (words !== undefined) {
      const text = sole(await hears(w, id), label + ': whoever asked is told')
      for (const part of [words, w.step(id, 'Build').id]) assert.ok(text.includes(part), label + ': ' + part + ' in ' + text)
      assert.deepEqual(await other(w, id), [], label + ': the other one is not')
    }
    await w.handsIn(id, 'Plan')
    const { message } = sole(w.startsOf(id, 'Build'), label + ': it is opened')
    if (words !== undefined) assert.ok(message.includes(words), label + ': ' + message)
    await w.handsIn(id, 'Build')
    assert.deepEqual(w.standing(id), [['Plan', S.done], ['Build', S.done]], label)
  }
})

test('SO-DT-06 "Do It" with words about a step at work: whoever asked is woken with them, and the session on it is left at its work', async (t) => {
  for (const [who, asks] of ASKERS) {
    const w = await stepWorld(t)
    const id = await flow(w, ['Plan', 'Build'])
    const session = w.on(id, 'Plan')
    accepted(await asks(w, id, 'Plan'), who)
    await w.answers(card(w), SKIP.no, 'fbtest but only the first half')
    await w.clock.pass(SPEC.retryMs)
    assert.deepEqual([w.on(id, 'Plan'), w.dsh.stops, w.messagesOf(id, 'Plan')], [session, [], []], who + ': it goes on')
    const heard = [...await w.wokenWith(id), ...await w.managerWokenWith(id)].filter((text) => text.includes('fbtest but only the first half'))
    assert.equal(heard.length, 1, who + ': ' + json(heard))
  }
})

test('SO-ST-07 while the card is open nothing new opens for the step, and its parallel step does; the answer opens it, also after a restart', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan', ['Build', 'Write'], 'Check'])
  accepted(await managerAsks(w, id, 'Build'))
  await w.handsIn(id, 'Plan')
  await w.handsIn(id, 'Write')
  await w.clock.pass(SPEC.quietMs)
  assert.deepEqual([w.startsOf(id, 'Build').length, w.startsOf(id, 'Write').length, w.step(id, 'Check').status], [0, 1, S.pending])
  assert.deepEqual([await w.wokenWith(id), (await w.card(id)).procedure.stages[1].steps[0].wake.state], [[], 'asks-skip'], 'it is with the owner')
  await w.unload()
  await w.reload(false)
  await w.quiet()
  assert.equal(w.startsOf(id, 'Build').length, 0, 'nor after a restart')
  await w.answers(card(w, 'the card is still there'), SKIP.no)
  assert.deepEqual([w.startsOf(id, 'Build').length, w.step(id, 'Check').status], [1, S.pending])
  await w.handsIn(id, 'Build')
  assert.equal(w.step(id, 'Check').status, S.inProgress)
})

test('SO-ST-08 a session at work on the step goes on while the card is open; handed in, the step is over, its card is gone, and an answer to that card changes nothing', async (t) => {
  for (const answer of [SKIP.yes, SKIP.no]) {
    const w = await stepWorld(t)
    const id = await flow(w, ['Plan', 'Build'])
    accepted(await ownAsks(w, id, 'Plan'))
    const answers = late(w, card(w))
    await w.handsIn(id, 'Plan')
    assert.deepEqual([w.standing(id), w.questions()], [[['Plan', S.done], ['Build', S.inProgress]], []])
    const [before, at] = [w.standing(id), w.task(id).version]
    await answers(answer)
    assert.deepEqual([w.standing(id), w.task(id).version], [before, at], answer)
  }
})

test('SO-ST-09 the card goes with its task: dropped while it was open, and an answer then changes nothing', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan', 'Build'])
  accepted(await ownAsks(w, id, 'Build'))
  const answers = late(w, card(w))
  accepted(await w.manage(P.own, W1.update, { id, status: TB2A.status.dropped }))
  await w.quiet()
  assert.deepEqual(w.questions(), [])
  const before = w.standing(id)
  await answers(SKIP.yes)
  assert.deepEqual([w.task(id).status, w.standing(id)], [TB2A.status.dropped, before])
})

test('SO-DT-10 a second ask about the step is refused while the card is open, whoever asks; one the owner wants done the task session does not ask about again', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan', 'Build'])
  accepted(await ownAsks(w, id, 'Build'))
  for (const [who, asks] of ASKERS) refused(await asks(w, id, 'Build'), SPEC.code.ownersQuestion, undefined, who)
  const { question } = card(w, 'still one')
  assert.ok(json(question).includes(WHY))
  await w.answers(card(w), SKIP.no)
  refused(await ownAsks(w, id, 'Build'), SPEC.code.ownersReview, undefined, 'the task session')
  assert.deepEqual(w.questions(), [])
  accepted(await ownAsks(w, id, 'Plan'), 'another step')
})

test('SO-ST-11 a step the owner skipped stays skipped when an earlier one is done again, and the stages go past it as before', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan', 'Build', ['Check', 'Lint'], 'Report'])
  for (const name of ['Build', 'Lint']) { accepted(await ownAsks(w, id, name)); await w.answers(card(w), SKIP.yes) }
  await w.handsIn(id, 'Plan')
  await w.handsIn(id, 'Check')
  assert.equal(w.step(id, 'Report').status, S.inProgress, 'precondition')
  accepted(await w.managerStep(id, A.redo, { stepId: w.step(id, 'Plan').id, note: 'fbtest again' }))
  await w.quiet()
  await w.clock.pass(SPEC.retryMs)
  assert.deepEqual(w.standing(id), [['Plan', S.inProgress], ['Build', S.skipped], ['Check', S.pending], ['Lint', S.skipped], ['Report', S.pending]])
  await w.handsIn(id, 'Plan')
  await w.handsIn(id, 'Check')
  assert.deepEqual(w.standing(id), [['Plan', S.done], ['Build', S.skipped], ['Check', S.done], ['Lint', S.skipped], ['Report', S.inProgress]])
  assert.deepEqual(w.questions(), [], 'nor are they asked again')
})

// ------------------------------------------------------------------------------------------------ a change of the procedure

const revise = (w, id, parts) => w.managerStep(id, A.revise, parts)
/** The task's manager gives a task nobody worked on yet another procedure; null takes it away. */
const replace = (w, id, rows) => w.manage(P.own, W1.update, { id, procedure: rows === null ? null : { name: 'fbtest inline', stages: stagesOf(...rows) } })

test('SO-DT-12 a change that only adds steps or stages is made at once, without a card, and keeps the steps there are', async (t) => {
  for (const [label, rows] of [
    ['a stage at the end', ['Build', 'Check', 'Extra']], ['a stage in between', ['Build', 'Extra', 'Check']], ['a stage first', ['Extra', 'Build', 'Check']],
    ['a parallel step', [['Build', 'Extra'], 'Check']],
  ]) {
    const w = await stepWorld(t)
    const id = await flow(w, ['Plan', 'Build', 'Check'])
    const before = new Map(w.steps(id).map((step) => [step.name, step.id]))
    const session = w.on(id, 'Plan')
    accepted(await revise(w, id, { stages: stagesOf(...rows) }), label)
    await w.quiet()
    assert.deepEqual([w.questions(), w.standing(id).map(([name]) => name)], [[], ['Plan', ...rows.flat()]], label)
    for (const [name, stepId] of before) assert.equal(w.step(id, name).id, stepId, label + ': ' + name + ' is the same step')
    assert.deepEqual([w.on(id, 'Plan'), w.dsh.stops, w.dsh.starts.length], [session, [], 1], label + ': the work goes on')

    const fresh = await flow(w, ['Build', 'Check'], { place: null })
    const ids = idsOf(w, fresh)
    accepted(await replace(w, fresh, rows), label + ', before any work')
    assert.deepEqual([w.questions(), w.standing(fresh).map(([name]) => name)], [[], rows.flat()], label + ', before any work')
    for (const stepId of ids) assert.ok(idsOf(w, fresh).includes(stepId), label + ', before any work: the steps are kept')
  }
})

test('SO-DT-13 a change that removes a step that has not begun, or changes one, asks the owner: "Change It" makes it, "Keep It" leaves everything as it was', async (t) => {
  const told = { name: 'Check', instruction: 'fbtest twice' }
  for (const [label, rows] of [['one removed', ['Build']], ['one changed', ['Build', told]], ['one in the place of another', ['Build', 'Extra']], ['one more and one less', ['Build', 'Extra', 'More']], ['all removed', []]]) {
    for (const answer of [CHANGE.yes, CHANGE.no]) {
      const w = await stepWorld(t)
      const id = await flow(w, ['Plan', 'Build', 'Check'])
      const [before, ids, session] = [w.standing(id), idsOf(w, id), w.on(id, 'Plan')]
      accepted(await revise(w, id, { stages: stagesOf(...rows) }), label)
      await w.quiet()
      assert.deepEqual([w.standing(id), idsOf(w, id)], [before, ids], label + ': nothing changed yet')
      const item = card(w, label)
      assert.deepEqual([item.projectId, item.question.question, labelsOf(item)], [P.own, 'Change the procedure of this task?', [CHANGE.yes, CHANGE.no]], label)
      await w.answers(item, answer)
      assert.deepEqual(w.questions(), [], label)
      if (answer === CHANGE.no) assert.deepEqual([w.standing(id), idsOf(w, id)], [before, ids], label + ': kept')
      else {
        assert.deepEqual(w.steps(id).map(({ name, instruction = '' }) => [name, instruction]), [['Plan', ''], ...stagesOf(...rows).flatMap(({ steps }) => steps).map(({ name, instruction = '' }) => [name, instruction])], label)
        assert.equal(w.step(id, 'Plan').id, ids[0], label)
        if (rows.length) assert.equal(w.step(id, 'Build').id, ids[1], label + ': what stayed is the same step')
      }
      assert.deepEqual([w.on(id, 'Plan'), w.dsh.stops], [session, []], label + ': the work went on')
    }
  }
})

test('SO-DT-14 `taskboard_update` with a procedure, before anybody worked on the task: taking steps away, changing them or removing the procedure asks too, and nothing opens until the answer', async (t) => {
  for (const [label, rows] of [['a step less', ['Plan', 'Build']], ['another procedure', ['Draft', 'Send']], ['none', null]]) for (const answer of [CHANGE.yes, CHANGE.no]) {
    const w = await stepWorld(t)
    const id = await flow(w, ['Plan', 'Build', 'Check'], { place: null })
    const before = w.standing(id).map(([name]) => name)
    accepted(await replace(w, id, rows), label)
    assert.deepEqual(w.standing(id).map(([name]) => name), before, label + ': nothing changed yet')
    accepted(await w.ownStep(id, A.place, { place: PLACE }), label)
    await w.quiet()
    await w.clock.pass(SPEC.retryMs)
    assert.deepEqual(w.dsh.starts, [], label + ': nothing opens')
    await w.answers(card(w, label), answer)
    const after = answer === CHANGE.no ? before : rows
    assert.deepEqual(w.task(id).procedure === undefined ? null : w.standing(id).map(([name]) => name), after, label + ', ' + answer)
    assert.deepEqual(w.dsh.starts.map(({ stepId }) => w.steps(id).find((step) => step.id === stepId).name), after === null ? [] : [after[0]], label + ', ' + answer + ': the first stage opens')
  }
})

test('SO-ST-15 what has begun or is done does not change: a `revise` reaches the stages after the current one alone, a whole procedure is not replaced once a session worked on it, and "Change It" leaves both as they are', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan', ['Build', 'Write'], 'Check', 'Report'])
  await w.handsIn(id, 'Plan')
  await w.handsIn(id, 'Write')
  const before = w.revision()
  for (const rows of [['Plan', 'Build', 'Extra'], ['Extra'], null]) refused(await replace(w, id, rows), STARTED)
  assert.equal(w.revision(), before)
  const begun = json(w.steps(id).slice(0, 3))
  const session = w.on(id, 'Build')
  accepted(await revise(w, id, { stages: stagesOf('Extra') }))
  await w.answers(card(w), CHANGE.yes)
  assert.equal(json(w.steps(id).slice(0, 3)), begun, 'the steps done and at work')
  assert.deepEqual([w.standing(id).slice(3), w.on(id, 'Build'), w.dsh.stops.includes(session)], [[['Extra', S.pending]], session, false])
  await w.handsIn(id, 'Build')
  assert.deepEqual(w.standing(id), [['Plan', S.done], ['Build', S.done], ['Write', S.done], ['Extra', S.inProgress]])
})

test('SO-ST-16 while the card of a change is open no step it would take away or change is opened, and a session at work goes on; after the answer the board goes on by it', async (t) => {
  for (const [answer, name] of [[CHANGE.yes, 'Extra'], [CHANGE.no, 'Build']]) {
    const w = await stepWorld(t)
    const id = await flow(w, [['Plan', 'Draft'], 'Build'])
    accepted(await revise(w, id, { stages: stagesOf('Extra') }))
    await w.handsIn(id, 'Plan')
    await w.handsIn(id, 'Draft')
    await w.clock.pass(SPEC.quietMs)
    assert.deepEqual([w.step(id, 'Plan').status, w.step(id, 'Draft').status, w.dsh.starts.length], [S.done, S.done, 2], 'handed in, and nothing opened after it')
    assert.equal((await w.card(id)).procedure.stages[1].steps[0].wake.state, 'asks-change')
    assert.deepEqual([await w.wokenWith(id), await w.managerWokenWith(id)], [[], []], 'it is with the owner')
    await w.answers(card(w), answer)
    assert.deepEqual([w.standing(id).at(-1), w.dsh.starts.length], [[name, S.inProgress], 3], answer)
    assert.equal(w.startsOf(id, name).length, 1, answer)
  }
})

test('SO-DT-17 the change card in Chinese, and words beside an answer: its manager, who asked, reads them, and the task session does not', async (t) => {
  for (const [index, answer] of ZH.change.entries()) {
    const w = await stepWorld(t, { language: 'zh' })
    const id = await flow(w, ['Plan', 'Build', 'Check'])
    accepted(await revise(w, id, { stages: stagesOf('Build') }))
    const item = card(w)
    assert.deepEqual([item.projectId, labelsOf(item)], [P.own, ZH.change])
    await w.answers(item, answer, 'fbtest the owner has a reason')
    assert.equal(w.standing(id).some(([name]) => name === 'Check'), index === 1, answer)
    const text = sole(await w.managerWokenWith(id), answer)
    assert.ok(text.includes('fbtest the owner has a reason'), text)
    assert.deepEqual(await w.wokenWith(id), [], answer)
  }
})

// ------------------------------------------------------------------------------------------------ no other way

test('SO-DT-18 no tool lets a model skip, end or open a step by itself: whatever its work session stopped with, the task session\'s and the manager\'s tools refuse, and the steps stand as they did', async (t) => {
  for (const [label, stops] of [
    ['at work', undefined], ['not done', (w, id) => w.handsIn(id, 'Plan', SPEC.notDone + ': fbtest no access')],
    ['cut', (w, id) => w.ends(w.on(id, 'Plan'), undefined, { outcome: 'stopped', stop: { kind: 'error', message: 'fbtest quota' } })],
    ['stopped by the owner', (w, id) => w.ends(w.on(id, 'Plan'), undefined, { outcome: 'stopped', stop: { kind: 'aborted', message: 'fbtest cancelled (user)' } })],
  ]) {
    const w = await stepWorld(t)
    const id = await flow(w, ['Plan', 'Build'])
    await stops?.(w, id)
    const [before, steps] = [w.standing(id), { Plan: w.step(id, 'Plan').id, Build: w.step(id, 'Build').id }]
    const at = (name) => label + ', ' + name
    refused(await w.ownStep(id, A.done, { stepId: steps.Plan }), SPEC.code.byBoard, undefined, at('done'))
    assert.equal((await w.ownStep(id, A.done, { stepId: steps.Build })).ok, false, at('done of a later one'))
    refused(await w.ownStep(id, A.revise, { stages: [] }), W1.code.invalid, undefined, at('revise of the task session'))
    for (const [action, more] of [[A.done, { stepId: steps.Plan }], [A.place, { place: PLACE }]]) refused(await w.managerStep(id, action, more), W1.code.invalid, undefined, at('the manager\'s ' + action))
    refused(await w.manage(P.own, W1.update, { id, status: TB2A.status.done }), INCOMPLETE, undefined, at('the task to done'))
    for (const stepId of [steps.Plan, steps.Build, undefined]) refused(await w.port().check({ taskId: id, stepId }), SPEC.code.byBoard, undefined, at('a start of its own'))
    assert.deepEqual([w.standing(id), w.dsh.starts.length, w.questions()], [before, 1, []], label)
  }
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan', 'Build'])
  const planner = w.on(id, 'Plan')
  await w.handsIn(id, 'Plan')
  refused(await w.port().workSession({ taskId: id, stepId: w.step(id, 'Build').id, targetId: TARGET.targetId, endpointEpoch: w.io.epoch, sessionId: planner, order: true }), SPEC.code.byBoard, undefined, 'a step given to a session')
})

// ------------------------------------------------------------------------------------------------ after the acceptance

const CONFLICT = Object.freeze({ ok: true, state: 'kept', into: 'main', reason: 'conflict' })
const MERGED = Object.freeze({ ok: true, state: 'merged', into: 'main' })
const AFTER = stagesOf('Tidy', { name: 'Merge', merge: true }, 'Report')
const merges = (w) => w.dsh.closes.filter(({ merge }) => merge === true).length
/** A task whose result its Project session passed, and that stands at the merge step of `AFTER`; `plan.answer`: how the merge goes. */
async function merging(t, plan) {
  const w = await stepWorld(t, { trees: () => plan.answer })
  const id = await flow(w, ['Build'], { after: AFTER })
  await w.handsIn(id, 'Build')
  await w.passes(id)
  await w.handsIn(id, 'Tidy')
  await w.quiet()
  return { w, id }
}

test('SO-ST-19 the steps after the acceptance run by themselves once the Project session passed the result: each opened and ended by the board, the merge between them, and then the task is done', async (t) => {
  const w = await stepWorld(t, { trees: () => MERGED })
  const id = await flow(w, ['Build'], { after: AFTER })
  await w.handsIn(id, 'Build')
  assert.deepEqual(w.standing(id), [['Build', S.done], ['Tidy', S.pending], ['Merge', S.pending], ['Report', S.pending]], 'nothing before the acceptance')
  assert.equal(w.dsh.starts.length, 1)
  await w.passes(id)
  assert.deepEqual([w.standing(id)[1], w.startsOf(id, 'Tidy').length, merges(w)], [['Tidy', S.inProgress], 1, 0])
  await w.handsIn(id, 'Tidy')
  await w.quiet()
  assert.deepEqual([w.standing(id).slice(1), merges(w)], [[['Tidy', S.done], ['Merge', S.done], ['Report', S.inProgress]], 1])
  assert.deepEqual(w.startsOf(id, 'Merge'), [], 'the merge has no session')
  assert.equal(w.startsOf(id, 'Report').length, 1)
  assert.deepEqual([await w.wokenWith(id), await w.managerWokenWith(id)], [[], []], 'nobody had to do anything')
  await w.handsIn(id, 'Report')
  await w.taskTurn(id)
  await w.quiet()
  assert.deepEqual([w.task(id).status, w.standing(id).map(([, status]) => status)], [TB2A.status.done, [S.done, S.done, S.done, S.done]])
})

test('SO-ST-20 a merge that cannot be made is its manager\'s to settle: the manager is asked, the task session is not, what follows waits, and a merge the manager orders goes on with it', async (t) => {
  const plan = { answer: CONFLICT }
  const { w, id } = await merging(t, plan)
  assert.deepEqual(w.standing(id).slice(1), [['Tidy', S.done], ['Merge', S.blocked], ['Report', S.pending]])
  assert.deepEqual(await w.wokenWith(id), [], 'the task session')
  const text = sole(await w.managerWokenWith(id), 'the manager')
  assert.ok(text.includes(w.step(id, 'Merge').id), text)
  assert.deepEqual(w.questions(), [], 'nor the owner')
  for (const action of [A.done, A.redo]) assert.equal((await w.ownStep(id, action, { stepId: w.step(id, 'Merge').id, note: 'fbtest again' })).ok, false, 'the task session neither ends nor redoes it: ' + action)
  assert.equal(w.startsOf(id, 'Report').length, 0)
  plan.answer = MERGED
  accepted(await w.act(P.own, 'merge', { taskId: id }))
  await w.quiet()
  assert.deepEqual([w.standing(id).slice(2), w.startsOf(id, 'Report').length], [[['Merge', S.done], ['Report', S.inProgress]], 1])
})

test('SO-DT-21 to go on without the merge asks the owner, by `skip` and by `go_without_merge`: until they answer nothing follows, "Skip This Step" goes on without it and "Do It" leaves it with the manager', async (t) => {
  for (const [way, asks] of [
    ['skip', (w, id) => managerAsks(w, id, 'Merge')], ['go_without_merge', (w, id) => w.act(P.own, 'go_without_merge', { taskId: id })],
  ]) for (const answer of [SKIP.yes, SKIP.no]) {
    const label = way + ', ' + answer
    const { w, id } = await merging(t, { answer: CONFLICT })
    accepted(await asks(w, id), label)
    await w.quiet()
    const item = card(w, label)
    assert.deepEqual([item.question.question, labelsOf(item)], ['Skip step 3/4 "Merge"?', [SKIP.yes, SKIP.no]], label)
    assert.deepEqual([w.standing(id).slice(2), w.startsOf(id, 'Report').length], [[['Merge', S.blocked], ['Report', S.pending]], 0], label + ': it waits')
    const before = merges(w)
    await w.answers(item, answer)
    if (answer === SKIP.yes) assert.deepEqual([w.standing(id).slice(2), w.startsOf(id, 'Report').length, merges(w)], [[['Merge', S.skipped], ['Report', S.inProgress]], 1, before], label)
    else {
      assert.deepEqual([w.step(id, 'Merge').status === S.skipped, w.step(id, 'Report').status, w.startsOf(id, 'Report').length], [false, S.pending, 0], label)
      assert.ok((await w.managerWokenWith(id)).some((text) => text.includes(w.step(id, 'Merge').id)), label + ': the manager still has it')
    }
  }
})
