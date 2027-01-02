// Where a judgement is made in a procedure the board runs (fishball-core's DESIGN §53.3; the contract's §7 and §9): the auto-judge of
// what was handed in, the owner's review of a step, and the work they send back. Black box, from the requirements only; world:
// ./steps/world.mjs. How a step opens and is handed in: the other step-*.test.mjs; a judgement's one request on DSH's real model
// service: step-judge.test.mjs.
// Techniques: DT (how the session stopped x whether the step has auto-judge instructions; the model's answer x what the board does;
// who judges x its two answers), BVA (three times sent back, and the fourth; a request at and over its size), ST (handed in ->
// judged -> with the owner -> accepted, sent back -> handed in again; accepted -> an earlier step redone -> with the owner again;
// judged while the board restarts; judged while the step went another way).
import assert from 'node:assert/strict'
import test from 'node:test'
import { A, S, SPEC, accepted, flow, json, refused, stepWorld } from './steps/world.mjs'

const ROUTE = Object.freeze({ approve: '/api/fishball-taskboard/approve', sendBack: '/api/fishball-taskboard/send-back' })
/** What the owner's card about a step's review offers. */
const CARD = Object.freeze({ approve: 'Approve', sendBack: 'Send back' })
const AUTO = 'fbtest every list is complete'
const done = { verdict: 'done', note: 'fbtest it is complete' }
/** A model's answer that sends the work back to step `name` of what it was given. */
const backTo = (name, note) => ({ targets }) => ({ verdict: 'redo', redoStepId: targets.find((target) => target.name === name).id, note })
/** A step with auto-judge instructions; one that comes to the owner. */
const judged = (name, more = {}) => ({ name, instruction: 'fbtest do ' + name, autoJudge: AUTO, ...more })
const reviewed = (name, more = {}) => ({ name, review: true, ...more })

/** A board whose model gives `answers` one after another, each an answer, a function of the request, or a promise of one; its last one for all that follow. */
async function judging(t, ...answers) {
  let at = 0
  return stepWorld(t, { judge: async (data) => { const answer = answers[Math.min(at++, answers.length - 1)]; return typeof answer === 'function' ? answer(data) : answer } })
}
const statusOf = (w, id, name) => w.step(id, name).status
const sole = (list, label) => { assert.equal(list.length, 1, label + ': ' + json(list)); return list[0] }
/** The message that a step's work goes back with: the newest the DSH got for `name`. */
const newest = (w, id, name) => w.messagesOf(id, name).at(-1)
/** The task session has step `name` done again, and the board's wait before it makes a call once more passes. */
async function redoes(w, id, name, note) {
  accepted(await w.ownStep(id, A.redo, { stepId: w.step(id, name).id, note }), 'redo of ' + name)
  await w.quiet()
  await w.clock.pass(SPEC.retryMs)
}
/** Nobody above the work session has to do anything about `id`. */
async function nobodyWoken(w, id, label = '') {
  assert.deepEqual([await w.wokenWith(id), await w.managerWokenWith(id)], [[], []], label + ': neither the task session nor its manager is woken')
}
/** The owner's open cards about `id`'s steps that are to be reviewed. */
const reviewCards = (w, id) => w.questions().filter(({ cardId }) => cardId === w.steps(id).find((step) => step.review_record?.id === cardId)?.review_record.id)

// ------------------------------------------------------------------------------------------------ when, and with what

test('SJ-DT-01 a step is judged once, when its session handed it in as done and it has auto-judge instructions; no other stop of its session and no step without instructions is', async (t) => {
  const w = await judging(t, done)
  for (const [label, text, how] of [
    ['not done', SPEC.notDone + ': fbtest no access'], ['without the line', 'fbtest the lists are there'],
    ['failed', undefined, { outcome: 'stopped', stop: { kind: 'error', message: 'fbtest quota used up' } }],
    ['cut by a restart', undefined, { outcome: 'stopped', stop: { kind: 'interrupted', message: 'fbtest its DSH restarted' } }],
    ['stopped by the owner', undefined, { outcome: 'stopped', stop: { kind: 'aborted', message: 'fbtest cancelled (user)' } }],
  ]) {
    const id = await flow(w, [judged('Lists'), 'Report'])
    await w.ends(w.on(id, 'Lists'), text, how)
    assert.deepEqual([w.dsh.model, w.standing(id)], [[], [['Lists', S.inProgress], ['Report', S.pending]]], label)
  }
  const plain = await flow(w, ['Lists', 'Report'])
  await w.handsIn(plain, 'Lists')
  assert.deepEqual([w.dsh.model, w.standing(plain)], [[], [['Lists', S.done], ['Report', S.inProgress]]], 'no instructions, no judgement')
  const id = await flow(w, [judged('Lists'), 'Report'])
  await w.handsIn(id, 'Lists')
  assert.equal(w.dsh.model.length, 1, 'handed in as done')
  assert.deepEqual(w.standing(id), [['Lists', S.done], ['Report', S.inProgress]])
  await nobodyWoken(w, id)
})

test('SJ-DT-02 what the model is given: the instruction, the auto-judge instructions, the run, the whole report, and the step itself and every step of an earlier stage by name alone; nothing else of the task', async (t) => {
  const w = await judging(t, backTo('Search', 'fbtest search again'), done)
  const id = await flow(w, [['Plan', 'Search'], judged('Lists'), 'Report'])
  await w.handsIn(id, 'Plan')
  await w.handsIn(id, 'Search')
  const report = SPEC.done + '\n' + 'fbtest a long report. '.repeat(600) + 'fbtest its last words'
  await w.handsIn(id, 'Lists', report)
  const first = sole(w.dsh.model, 'one request')
  assert.deepEqual(Object.keys(first).toSorted(), ['autoJudge', 'instruction', 'report', 'run', 'targets'])
  assert.deepEqual({ ...first, targets: undefined }, { instruction: 'fbtest do Lists', autoJudge: AUTO, run: 1, report, targets: undefined })
  assert.deepEqual(first.targets, ['Plan', 'Search', 'Lists'].map((name, index) => ({ id: 'S' + (index + 1), name })))
  const sent = json(first)
  for (const secret of [id, w.task(id).title, w.task(id).goal, ...w.steps(id).map((step) => step.id)]) assert.equal(sent.includes(secret), false, 'not given: ' + secret)
  await w.handsIn(id, 'Search')
  await w.handsIn(id, 'Lists')
  assert.equal(w.dsh.model[1].run, 2, 'its second run')
})

test('SJ-DT-03 a parallel step is no target of its sibling\'s judgement, and after the acceptance only steps after it are, without the merge', async (t) => {
  const w = await judging(t, done)
  const id = await flow(w, ['Plan', [judged('Left'), 'Right']])
  await w.handsIn(id, 'Plan')
  await w.handsIn(id, 'Left')
  assert.deepEqual(w.dsh.model[0].targets.map(({ name }) => name), ['Plan', 'Left'])
  assert.deepEqual(w.standing(id), [['Plan', S.done], ['Left', S.done], ['Right', S.inProgress]], 'the stage waits for its sibling')

  const later = await flow(w, ['Build'], { after: [{ steps: [{ name: 'Tidy' }] }, { steps: [{ merge: true }] }, { steps: [judged('Notes')] }] })
  await w.handsIn(later, 'Build')
  await w.passes(later)
  await w.handsIn(later, 'Tidy')
  await w.handsIn(later, 'Notes')
  assert.deepEqual(w.dsh.model[1].targets.map(({ name }) => name), ['Tidy', 'Notes'])
})

// ------------------------------------------------------------------------------------------------ what its two answers do

test('SJ-ST-04 `redo` of the step itself: the session that did it goes on with the note, in the next run, and nobody else is asked; its next hand-in is judged again and `done` opens the next stage', async (t) => {
  const note = 'fbtest the third list is missing'
  const w = await judging(t, backTo('Lists', note), done)
  const id = await flow(w, [judged('Lists'), 'Report'])
  const session = w.on(id, 'Lists')
  await w.handsIn(id, 'Lists')
  assert.deepEqual(w.standing(id), [['Lists', S.inProgress], ['Report', S.pending]])
  assert.deepEqual([w.on(id, 'Lists'), w.dsh.starts.length], [session, 1], 'the same session, no new one')
  const sent = sole(w.messagesOf(id, 'Lists'), 'one message')
  assert.equal(sent.sessionId, session)
  assert.ok(sent.message.includes(note), sent.message)
  assert.equal((await w.card(id)).procedure.stages[0].steps[0].run, 2)
  await nobodyWoken(w, id, 'sent back')
  await w.handsIn(id, 'Lists')
  assert.deepEqual([w.dsh.model.length, w.standing(id)], [2, [['Lists', S.done], ['Report', S.inProgress]]])
  await nobodyWoken(w, id, 'done')
})

test('SJ-ST-05 `redo` of an earlier step: the session that did that one gets the note and what the later steps had found; the steps after it wait, and run again in new sessions that are told what was sent back and why', async (t) => {
  const note = 'fbtest the plan forgets the second case'
  const w = await judging(t, backTo('Plan', note), done)
  const id = await flow(w, ['Plan', ['Build', 'Write'], judged('Check')])
  const planner = w.on(id, 'Plan')
  await w.handsIn(id, 'Plan')
  const before = ['Build', 'Write'].map((name) => w.on(id, name))
  await w.handsIn(id, 'Build', SPEC.done + '\nfbtest the build has a hole')
  await w.handsIn(id, 'Write')
  before.push(w.on(id, 'Check'))
  await w.handsIn(id, 'Check', SPEC.done + '\nfbtest the second case fails')
  assert.deepEqual(w.standing(id), [['Plan', S.inProgress], ['Build', S.pending], ['Write', S.pending], ['Check', S.pending]])
  assert.equal(w.on(id, 'Plan'), planner)
  const sent = sole(w.messagesOf(id, 'Plan'), 'one message')
  assert.equal(sent.sessionId, planner)
  for (const words of [note, 'fbtest the build has a hole', 'fbtest the second case fails']) assert.ok(sent.message.includes(words), words + ' in ' + sent.message)
  await nobodyWoken(w, id)

  await w.handsIn(id, 'Plan')
  assert.deepEqual(w.standing(id).slice(0, 3), [['Plan', S.done], ['Build', S.inProgress], ['Write', S.inProgress]])
  await w.handsIn(id, 'Build')
  await w.handsIn(id, 'Write')
  for (const name of ['Build', 'Write', 'Check']) {
    const again = w.startsOf(id, name)
    assert.equal(again.length, 2, name + ' got a new session')
    assert.equal(before.includes(w.on(id, name) ?? again[1].sessionId), false, name + ': not one of the first round')
    assert.equal(again[0].message.includes(note), false, name + ': nothing was sent back before its first run')
    for (const words of [note, 'Plan']) assert.ok(again[1].message.includes(words), name + ' is told ' + words + ': ' + again[1].message)
    assert.equal(w.messagesOf(id, name).length, 0, name + ': its former session gets nothing')
  }
})

/** [label, the model's answer]: none of them a valid one. */
const NO_ANSWERS = Object.freeze([
  ['another verdict', { verdict: 'unsure', note: 'fbtest?' }], ['no verdict', { note: 'fbtest?' }], ['no note', { verdict: 'done' }], ['a blank note', { verdict: 'done', note: '  ' }],
  ['redo of no step', { verdict: 'redo', note: 'fbtest?' }], ['redo of a step it was not given', { verdict: 'redo', redoStepId: 'S9', note: 'fbtest?' }],
  ['done with a step', { verdict: 'done', redoStepId: 'S1', note: 'fbtest?' }], ['one field more', { verdict: 'done', note: 'fbtest', sure: true }],
])
test('SJ-DT-06 no model set, a model that fails, and one that gives no valid answer: the task session judges, woken with the auto-judge instructions and the report, and the step waits for it', async (t) => {
  for (const [label, made] of [
    ['no model set', () => stepWorld(t)], ['the model fails', () => judging(t, () => { throw new Error('fbtest no answer') })],
    ...NO_ANSWERS.map(([name, answer]) => [name, () => judging(t, answer)]),
  ]) {
    const w = await made()
    const id = await flow(w, [judged('Lists'), 'Report'])
    await w.handsIn(id, 'Lists', SPEC.done + '\nfbtest two lists of three')
    assert.deepEqual(w.standing(id), [['Lists', S.inProgress], ['Report', S.pending]], label)
    const text = sole(await w.wokenWith(id), label + ': one wake')
    for (const words of [AUTO, 'fbtest two lists of three', w.step(id, 'Lists').id]) assert.ok(text.includes(words), label + ': ' + words + ' in ' + text)
    assert.ok(w.dsh.model.length <= 1, label + ': the model is asked once at most')
    accepted(await w.ownStep(id, A.done, { stepId: w.step(id, 'Lists').id }), label)
    await w.quiet()
    assert.deepEqual(w.standing(id), [['Lists', S.done], ['Report', S.inProgress]], label)
  }
})

test('SJ-BVA-07 a request over 32768 bytes is not made smaller: the task session judges', async (t) => {
  const w = await judging(t, done)
  const id = await flow(w, [judged('Lists'), 'Report'])
  await w.handsIn(id, 'Lists', SPEC.done + '\n' + 'x'.repeat(32_768))
  assert.deepEqual([w.dsh.model, statusOf(w, id, 'Lists')], [[], S.inProgress])
  assert.ok(sole(await w.wokenWith(id), 'one wake').includes(AUTO))
})

test('SJ-DT-08 the task session, asked to judge, has the same two answers: back to this step or to an earlier one goes as the model\'s does', async (t) => {
  for (const [name, left] of [['Lists', [['Plan', S.done], ['Lists', S.inProgress]]], ['Plan', [['Plan', S.inProgress], ['Lists', S.pending]]]]) {
    const w = await stepWorld(t)
    const id = await flow(w, ['Plan', judged('Lists')])
    await w.handsIn(id, 'Plan')
    const sessions = { Plan: w.startsOf(id, 'Plan')[0].sessionId, Lists: w.on(id, 'Lists') }
    await w.handsIn(id, 'Lists', SPEC.done + '\nfbtest what came out')
    await redoes(w, id, name, 'fbtest once more')
    assert.deepEqual([w.standing(id), w.on(id, name), w.dsh.starts.length], [left, sessions[name], 2], name)
    assert.ok(newest(w, id, name).message.includes('fbtest once more'), name)
    assert.deepEqual(await w.wokenWith(id), [], name + ': the step is the board\'s again')
  }
})

test('SJ-BVA-09 a step sent back three times goes back no more by itself: at the fourth time the task session judges, told what the model wants, and has both answers', async (t) => {
  const note = 'fbtest the plan is still wrong'
  for (const answer of [A.done, A.redo]) {
    const w = await judging(t, backTo('Plan', note))
    const id = await flow(w, ['Plan', judged('Check')])
    for (let time = 1; time <= SPEC.backs; time += 1) {
      await w.handsIn(id, 'Plan')
      await w.handsIn(id, 'Check')
      assert.deepEqual([statusOf(w, id, 'Plan'), w.messagesOf(id, 'Plan').length], [S.inProgress, time], 'sent back by the board, time ' + time)
      await nobodyWoken(w, id, 'time ' + time)
    }
    await w.handsIn(id, 'Plan')
    await w.handsIn(id, 'Check')
    assert.deepEqual([w.standing(id), w.messagesOf(id, 'Plan').length], [[['Plan', S.done], ['Check', S.inProgress]], SPEC.backs], 'the fourth time')
    const text = sole(await w.wokenWith(id), 'one wake')
    for (const words of [note, w.step(id, 'Plan').id]) assert.ok(text.includes(words), words + ' in ' + text)
    if (answer === A.done) accepted(await w.ownStep(id, A.done, { stepId: w.step(id, 'Check').id }))
    else await redoes(w, id, 'Plan', 'fbtest another way')
    await w.quiet()
    assert.deepEqual(w.standing(id), answer === A.done ? [['Plan', S.done], ['Check', S.done]] : [['Plan', S.inProgress], ['Check', S.pending]], answer)
  }
})

// ------------------------------------------------------------------------------------------------ while something else goes on

test('SJ-ST-10 a judgement waits while another step of the stage is with the owner, and is made once they decided', async (t) => {
  for (const [label, decide] of [['accepted', CARD.approve], ['sent back', CARD.sendBack]]) {
    const w = await judging(t, done)
    const id = await flow(w, [[reviewed('Draft'), judged('Lists')], 'Report'])
    await w.handsIn(id, 'Draft')
    await w.handsIn(id, 'Lists')
    await w.clock.pass(SPEC.retryMs)
    assert.deepEqual([w.dsh.model, statusOf(w, id, 'Draft'), statusOf(w, id, 'Lists')], [[], S.review, S.inProgress], label + ': it waits')
    assert.deepEqual(await w.wokenWith(id), [], label + ': nor is the task session asked')
    await w.answers(sole(reviewCards(w, id), 'the owner\'s card'), decide, decide === CARD.sendBack ? 'fbtest again' : undefined)
    assert.deepEqual([w.dsh.model.length, statusOf(w, id, 'Lists')], [1, S.done], label + ': judged')
    assert.equal(statusOf(w, id, 'Draft'), decide === CARD.approve ? S.done : S.inProgress, label)
  }
})

test('SJ-ST-11 a judgement that was due when the board restarted is made again, and only that one counts', async (t) => {
  const late = Promise.withResolvers()
  const w = await judging(t, late.promise, done)
  const id = await flow(w, [judged('Lists'), 'Report'])
  await w.handsIn(id, 'Lists')
  assert.deepEqual([w.dsh.model.length, statusOf(w, id, 'Lists')], [1, S.inProgress], 'precondition: no answer yet')
  await w.unload()
  await w.reload(false)
  await w.quiet()
  assert.deepEqual(w.dsh.model[1], w.dsh.model[0], 'the same request')
  assert.deepEqual([w.dsh.model.length, w.standing(id)], [2, [['Lists', S.done], ['Report', S.inProgress]]])
  late.resolve({ verdict: 'redo', redoStepId: 'S1', note: 'fbtest too late' })
  await w.quiet()
  assert.deepEqual([w.standing(id), w.messagesOf(id, 'Lists')], [[['Lists', S.done], ['Report', S.inProgress]], []], 'the answer to the board that is gone')
})

test('SJ-ST-12 an answer that comes when the step went another way meanwhile changes nothing', async (t) => {
  const late = Promise.withResolvers()
  const w = await judging(t, late.promise)
  const id = await flow(w, [judged('Lists'), 'Report'])
  await w.handsIn(id, 'Lists')
  accepted(await w.managerStep(id, A.redo, { stepId: w.step(id, 'Lists').id, note: 'fbtest the other way' }))
  late.resolve(done)
  await w.quiet()
  await w.clock.pass(SPEC.retryMs)
  assert.deepEqual(w.standing(id), [['Lists', S.inProgress], ['Report', S.pending]])
  assert.ok(newest(w, id, 'Lists').message.includes('fbtest the other way'))
})

// ------------------------------------------------------------------------------------------------ the owner's review of a step

test('SJ-ST-13 a step marked for the owner\'s review is on their card once it was handed in, with its report, and Approve opens the next stage; until then nothing after it opens', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, [reviewed('Draft'), 'Report'])
  assert.deepEqual(reviewCards(w, id), [], 'nothing before it was handed in')
  await w.ends(w.on(id, 'Draft'), 'fbtest a word in between')
  assert.deepEqual(reviewCards(w, id), [], 'nor for another stop')
  await w.sendsOn(id, 'Draft')
  await w.handsIn(id, 'Draft', SPEC.done + '\nfbtest the draft has four parts')
  const card = sole(reviewCards(w, id), 'one card')
  assert.ok(json(card).includes('fbtest the draft has four parts'), json(card))
  assert.equal(card.projectId, w.task(id).project_id)
  assert.deepEqual(w.standing(id), [['Draft', S.review], ['Report', S.pending]])
  assert.deepEqual(await w.wokenWith(id), [], 'the task session has nothing to do about it')
  await w.answers(card, CARD.approve)
  assert.deepEqual([w.standing(id), reviewCards(w, id)], [[['Draft', S.done], ['Report', S.inProgress]], []])
  assert.ok(w.on(id, 'Report'), 'its session is opened')
})

test('SJ-DT-14 with auto-judge instructions too, it comes to the owner after the judgement alone: `done` of the model or of the task session, never what they sent back', async (t) => {
  const w = await judging(t, backTo('Draft', 'fbtest no title'), done)
  const id = await flow(w, [judged('Draft', { review: true }), 'Report'])
  await w.handsIn(id, 'Draft')
  assert.deepEqual([statusOf(w, id, 'Draft'), reviewCards(w, id)], [S.inProgress, []], 'the model sent it back')
  await w.handsIn(id, 'Draft')
  assert.equal(statusOf(w, id, 'Draft'), S.review, 'the model found it done')
  sole(reviewCards(w, id), 'one card')

  const own = await stepWorld(t)
  const other = await flow(own, [judged('Draft', { review: true }), 'Report'])
  await own.handsIn(other, 'Draft')
  assert.deepEqual([statusOf(own, other, 'Draft'), reviewCards(own, other)], [S.inProgress, []], 'the task session judges first')
  accepted(await own.ownStep(other, A.done, { stepId: own.step(other, 'Draft').id }))
  await own.quiet()
  assert.deepEqual(own.standing(other), [['Draft', S.review], ['Report', S.pending]], 'its `done` is not the owner\'s')
  sole(reviewCards(own, other), 'one card')
})

test('SJ-ST-15 Send back gives the owner\'s words to the session that did the step and wakes nobody above it; handed in again, it comes to them again', async (t) => {
  const w = await stepWorld(t)
  for (const [label, sends] of [
    ['the card', (id, words) => w.answers(sole(reviewCards(w, id), 'the card'), CARD.sendBack, words)],
    ['the page', async (id, words) => { accepted(await w.ownerPost(ROUTE.sendBack, { taskId: id, reviewId: w.step(id, 'Draft').review_record.id, feedback: words })); await w.quiet() }],
  ]) {
    const id = await flow(w, [reviewed('Draft'), 'Report'])
    const session = w.on(id, 'Draft')
    await w.handsIn(id, 'Draft')
    const starts = w.dsh.starts.length
    await sends(id, 'fbtest shorter, please')
    assert.deepEqual([w.standing(id), w.on(id, 'Draft'), w.dsh.starts.length], [[['Draft', S.inProgress], ['Report', S.pending]], session, starts], label)
    const sent = sole(w.messagesOf(id, 'Draft'), label + ': one message')
    assert.equal(sent.sessionId, session, label)
    assert.ok(sent.message.includes('fbtest shorter, please'), sent.message)
    await nobodyWoken(w, id, label)
    await w.handsIn(id, 'Draft')
    assert.equal(statusOf(w, id, 'Draft'), S.review, label)
    const { version, procedure } = w.task(id)
    accepted(await w.ownerPost(ROUTE.approve, { taskId: id, expectedVersion: version, reviewId: procedure.stages[0].steps[0].review_record.id }), label)
    await w.quiet()
    assert.deepEqual(w.standing(id), [['Draft', S.done], ['Report', S.inProgress]], label)
  }
})

test('SJ-ST-16 a step they accepted comes to them again once an earlier step was redone, whoever had it redone, and nothing after it opens before they accept it again', async (t) => {
  for (const [label, made, redo] of [
    ['the task session', () => stepWorld(t), (w, id) => redoes(w, id, 'Plan', 'fbtest the plan has changed')],
    ['the model', () => judging(t, backTo('Plan', 'fbtest the plan has changed'), done), (w, id) => w.handsIn(id, 'Check')],
  ]) {
    const w = await made()
    const id = await flow(w, ['Plan', reviewed('Draft'), judged('Check')])
    await w.handsIn(id, 'Plan')
    await w.handsIn(id, 'Draft')
    await w.answers(sole(reviewCards(w, id), 'the first card'), CARD.approve)
    assert.deepEqual(w.standing(id), [['Plan', S.done], ['Draft', S.done], ['Check', S.inProgress]], label)
    await redo(w, id)
    assert.deepEqual(w.standing(id), [['Plan', S.inProgress], ['Draft', S.pending], ['Check', S.pending]], label)
    await w.handsIn(id, 'Plan')
    await w.handsIn(id, 'Draft', SPEC.done + '\nfbtest the second draft')
    assert.deepEqual(w.standing(id), [['Plan', S.done], ['Draft', S.review], ['Check', S.pending]], label)
    const card = sole(reviewCards(w, id), label + ': the second card')
    assert.ok(json(card).includes('fbtest the second draft'), json(card))
    await w.answers(card, CARD.approve)
    assert.deepEqual(w.standing(id), [['Plan', S.done], ['Draft', S.done], ['Check', S.inProgress]], label)
  }
})

test('SJ-ST-17 the task session can have no step redone while one is with the owner, neither that one nor another; once they decided it can', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan', [reviewed('Draft'), 'Lists']])
  await w.handsIn(id, 'Plan')
  await w.handsIn(id, 'Draft')
  const before = w.revision()
  for (const name of ['Plan', 'Draft', 'Lists']) refused(await w.ownStep(id, A.redo, { stepId: w.step(id, name).id, note: 'fbtest again' }), SPEC.code.ownersReview, undefined, name)
  refused(await w.ownStep(id, A.done, { stepId: w.step(id, 'Draft').id }), SPEC.code.byBoard)
  assert.equal(w.revision(), before, 'nothing changed')
  await w.answers(sole(reviewCards(w, id), 'the card'), CARD.approve)
  await redoes(w, id, 'Plan', 'fbtest again')
  assert.deepEqual(w.standing(id), [['Plan', S.inProgress], ['Draft', S.pending], ['Lists', S.pending]])
})

test('SJ-DT-18 a step for the owner whose session stopped without a word and that the task session found done is on their card all the same, by its name', async (t) => {
  const w = await stepWorld(t)
  for (const words of [undefined, ' \n']) {
    const id = await flow(w, [reviewed('Draft'), 'Report'])
    await w.ends(w.on(id, 'Draft'), words)
    accepted(await w.ownStep(id, A.done, { stepId: w.step(id, 'Draft').id }), json(words)); await w.quiet()
    assert.deepEqual(w.standing(id), [['Draft', S.review], ['Report', S.pending]], json(words))
    const card = sole(reviewCards(w, id), json(words))
    assert.ok(json(card).includes('Draft'), json(card))
    await w.answers(card, CARD.approve)
    assert.deepEqual(w.standing(id), [['Draft', S.done], ['Report', S.inProgress]], json(words))
  }
})
