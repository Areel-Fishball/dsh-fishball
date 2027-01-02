// A procedure the board runs, over a restart of Fishball, and one that was under way when the board learned to run them (fishball-core's DESIGN
// §53.1 "each stand on the step before they are made, so a restart goes on where it was" and §53.5; the contract's §9). Black box, from the
// requirements only; world: ./steps/world.mjs. A step's opening: step-drive; its end: step-hand-in; a judgement over a restart: step-judgement.
// Techniques: DT (what was under way x whether the DSH did it), ST (at work -> restart -> handed in; handed in -> restart at every write after it ->
// the next step), BVA (the tries counted over a restart), EP (how a step stood on a board from before the update).
import assert from 'node:assert/strict'
import test from 'node:test'
import { seedSession } from './ps1-worker/world.mjs'
import { bid, taskRecord, tid } from './tb2a/world.mjs'
import { A, P, PLACE, S, SPEC, TARGET, accepted, fixture, flow, json, stepWorld } from './steps/world.mjs'

const HOUR = 3_600_000
const ROUTE = Object.freeze({ approve: '/api/fishball-taskboard/approve', sendBack: '/api/fishball-taskboard/send-back' })

async function pass(w, ms) { await w.clock.pass(ms); await w.quiet() }
const sole = (list, label) => { assert.equal(list.length, 1, label + ': ' + json(list)); return list[0] }
const said = (w) => [w.dsh.starts.length, w.dsh.messages.length]
const handed = async (w, id, name) => (await w.card(id)).procedure.stages.flatMap(({ steps }) => steps).find((step) => step.name === name).handed?.why
/** The DSH's next call waits until the returned release; those after it come through at once. */
function holdNext(w) {
  const gate = Promise.withResolvers()
  let n = 0
  w.dsh.plan = () => (++n === 1 ? { hold: gate.promise } : undefined)
  return Object.assign(gate.resolve, { asked: () => n })
}

// ------------------------------------------------------------------------------------------------ a restart

test('STR-DT-01 a restart while a start is under way: the session that the DSH started meanwhile is found again and attached, and where it started none one is started; one session in all, and it goes on by itself', async (t) => {
  for (const [label, isMade] of [['it was started', true], ['it was not', false]]) {
    const w = await stepWorld(t)
    const release = holdNext(w)
    const id = await flow(w, ['Plan', 'Build'])
    assert.deepEqual([release.asked(), w.dsh.starts], [1, []], label + ': precondition: under way')
    await w.restart(async () => { if (isMade) { release(); await w.settle(12) } })
    assert.equal(isMade ? w.dsh.starts.length : 1, 1, label + ': precondition: the DSH made it while the board was away')
    await pass(w, SPEC.retryMs + 1000)
    await pass(w, HOUR)
    const { sessionId } = sole(w.startsOf(id, 'Plan'), label)
    assert.deepEqual([w.on(id, 'Plan'), w.waking(id)], [sessionId, []], label)
    await w.handsIn(id, 'Plan')
    assert.deepEqual([w.standing(id), w.dsh.starts.length], [[['Plan', S.done], ['Build', S.inProgress]], 2], label)
  }
})

test('STR-DT-02 a restart while a step is given back to the session that did it: one that got the message works on and gets no second one, one that did not gets it then', async (t) => {
  for (const [label, isSent] of [['it got the message', true], ['it did not', false]]) {
    const w = await stepWorld(t)
    const id = await flow(w, ['Plan', 'Build'])
    const planner = w.on(id, 'Plan')
    await w.handsIn(id, 'Plan')
    await w.handsIn(id, 'Build', 'Not done: fbtest the plan is wrong')
    await w.wokenWith(id)
    const release = holdNext(w)
    accepted(await w.ownStep(id, A.redo, { stepId: w.step(id, 'Plan').id, note: 'fbtest again' }))
    await w.quiet()
    assert.deepEqual([release.asked(), w.dsh.messages], [1, []], label + ': precondition: under way')
    await w.restart(async () => { if (isSent) { release(); await w.settle(12) } })
    await pass(w, SPEC.retryMs + 1000)
    await pass(w, HOUR)
    assert.deepEqual([w.messagesOf(id, 'Plan').map(({ sessionId }) => sessionId), w.on(id, 'Plan'), w.dsh.starts.length, w.waking(id)], [[planner], planner, 2, []], label)
    await w.handsIn(id, 'Plan')
    assert.deepEqual([w.standing(id), w.startsOf(id, 'Build').length], [[['Plan', S.done], ['Build', S.inProgress]], 2], label)
  }
})

test('STR-ST-03 a restart while a step\'s session works changes nothing for it: no second start, no wake; it hands in after the restart, or while the board was away, and the next step starts', async (t) => {
  for (const isAway of [false, true]) {
    const label = isAway ? 'handed in while the board was away' : 'handed in afterwards'
    const w = await stepWorld(t)
    const id = await flow(w, [['Plan', 'Write'], 'Build'])
    const [sessionId, title, before] = [w.on(id, 'Plan'), w.dsh.starts[0].title, said(w)]
    await w.restart(() => { if (isAway) w.io.workers.set(sessionId, 'idle') })
    assert.deepEqual([w.on(id, 'Plan'), said(w), w.waking(id), w.dsh.titles.get(sessionId)], [sessionId, before, [], title], label)
    // Core offers the return once the board is there again, whose DSH shows that session idle since (`ends` starts from one at work).
    w.io.workers.set(sessionId, 'running')
    await w.handsIn(id, 'Plan')
    await w.handsIn(id, 'Write')
    assert.deepEqual([w.standing(id), w.startsOf(id, 'Build').length, w.waking(id)], [[['Plan', S.done], ['Write', S.done], ['Build', S.inProgress]], 1, []], label)
  }
})

test('STR-ST-04 a board that stops after any of its writes between a hand-in and the next step\'s work goes on where it was: the step is done once, the next one is started once, and nobody is woken', async (t) => {
  let nth = 0
  for (let isReached = true; isReached;) {
    nth += 1
    const w = await stepWorld(t)
    const id = await flow(w, ['Plan', 'Build'])
    const [{ global }, { offer }] = [w.domain, w]
    const { set } = global
    let writes = 0
    let event
    w.offer = (given) => { event = given; return offer(given) }
    global.set = async (next) => { await set(next); if (++writes === nth) { global.set = set; w.stopRow() } }
    // The stop may cut the board's own taking of the return: core then offers it again.
    await w.handsIn(id, 'Plan').catch(() => {})
    global.set = set
    isReached = writes >= nth
    assert.ok(nth < 30, 'harness: the writes of one hand-in end')
    await w.restart()
    await w.offer(event)
    await pass(w, SPEC.retryMs + 1000)
    await pass(w, HOUR)
    const label = 'stopped after write ' + nth
    assert.deepEqual([w.standing(id), w.startsOf(id, 'Plan').length, w.startsOf(id, 'Build').length, w.dsh.messages, w.waking(id)], [[['Plan', S.done], ['Build', S.inProgress]], 1, 1, [], []], label)
    assert.equal(w.on(id, 'Build'), w.startsOf(id, 'Build')[0].sessionId, label)
  }
  assert.ok(nth > 2, 'precondition: a hand-in took several writes: ' + nth)
})

test('STR-ST-05 a return offered again after the restart changes nothing twice: a hand-in whose next step works, a stop whose task\'s session was woken for it, and the stop of a session that has been sent on since', async (t) => {
  const w = await stepWorld(t)
  const frozen = (id) => json([w.task(id).procedure, w.steps(id).map((step) => w.doc().wakes[step.id]?.stops), w.doc().bindings.filter((item) => item.taskId === id).map(({ sessionId, stepId, endedAt }) => [sessionId, stepId, endedAt]), said(w), w.waking(id).length])
  const [done, stopped, sent] = [await flow(w, ['Plan', 'Build']), await flow(w, ['Plan', 'Build']), await flow(w, ['Plan', 'Build'])]
  const events = [[done, (await w.handsIn(done, 'Plan')).event]]
  for (const id of [stopped, sent]) { events.push([id, (await w.handsIn(id, 'Plan', 'Not done: fbtest')).event]); sole(await w.wokenWith(id), 'precondition: woken') }
  accepted(await w.tells(sent, 'Plan', w.on(sent, 'Plan'), 'fbtest go on'))
  const before = events.map(([id]) => frozen(id))
  await w.restart()
  for (const [, event] of events) await w.offer(event)
  await pass(w, HOUR)
  assert.deepEqual(events.map(([id]) => frozen(id)), before)
  await w.handsIn(sent, 'Plan')
  assert.deepEqual(w.standing(sent), [['Plan', S.done], ['Build', S.inProgress]])
})

test('STR-BVA-06 a start that the DSH refuses is tried four times in all, however often Fishball restarts between two tries; the step handed over stays so, and its session is not woken for it again', async (t) => {
  const w = await stepWorld(t)
  let asked = 0
  w.dsh.plan = () => { asked += 1; return { refuse: 'fbtest-refused', message: 'fbtest no folder' } }
  const id = await flow(w, ['Plan'])
  for (let n = 1; n <= SPEC.tries; n += 1) {
    assert.deepEqual([asked, w.waking(id)], [n, []])
    await w.restart()
    await pass(w, SPEC.retryMs + 1000)
  }
  assert.deepEqual([asked, await handed(w, id, 'Plan')], [SPEC.tries + 1, 'failed'])
  sole(await w.wokenWith(id), 'one wake')
  await w.restart()
  await pass(w, HOUR)
  assert.deepEqual([asked, await handed(w, id, 'Plan'), w.waking(id)], [SPEC.tries + 1, 'failed', []])
})

test('STR-ST-07 what the task\'s session said of the place outlives a restart: the later steps run there', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan', 'Build', 'Check'])
  accepted(await w.ownStep(id, A.place, { stepId: w.step(id, 'Check').id, place: { folder: '/fbtest/only' } }))
  await w.restart()
  await w.handsIn(id, 'Plan')
  await w.handsIn(id, 'Build')
  assert.deepEqual(w.dsh.starts.map(({ folder }) => folder), [PLACE.folder, PLACE.folder, '/fbtest/only'])
})

// ------------------------------------------------------------------------------------------------ a procedure under way at the update (§53.5)

const OLD = tid(801)
const WORKER = 'session-fbtest-old-worker'
/** A step as 1.5.0 stored it; one that was worked on names who did it. */
const oldStep = (name, status, more = {}) => ({ id: 'ps_fbtest_old_' + name.toLowerCase(), name, instruction: 'fbtest do ' + name, review: false, autoJudge: '', status, ...(status === S.pending ? {} : { run: 1 }), ...more })
const staffed = { workers: [WORKER], staffedRun: 1 }
/** A binding of then; `stepId` null: kept on the task, on no step. */
const oldBinding = (n, sessionId, stepId, more = {}) => ({ bindingId: bid(800 + n), taskId: OLD, targetId: TARGET.targetId, endpointEpoch: TARGET.endpointEpoch, sessionId, title: 'fbtest old worker', stepId, attachedAt: 1, endedAt: null, endReason: null, ...more })
/** That board, started by this version: its one task at stage `stage` of `rows`; `workers`: what its DSH shows of its sessions. */
async function oldBoard(t, { rows, stage = 0, bindings = [], workers = [], status = S.inProgress }) {
  const task = taskRecord({ id: OLD, projectId: P.own, status, taskSessionId: seedSession(OLD), procedure: { source: null, name: 'fbtest old procedure', stage, stages: rows.map((steps) => ({ steps: [steps].flat() })) } })
  const w = await stepWorld(t, { doc: fixture({ tasks: [task], bindings }), workers })
  await w.quiet()
  return w
}
/** Step `name`, which the board has to open: its task's session is woken for it once and nothing starts until it says where, and then the step does. */
async function asksWhere(w, name) {
  const before = w.startsOf(OLD, name).length
  sole((await w.wokenWith(OLD)).filter((text) => text.includes(w.step(OLD, name).id)), name + ': one wake')
  await pass(w, HOUR)
  assert.deepEqual([await handed(w, OLD, name), w.startsOf(OLD, name).length, w.waking(OLD)], ['place', before, []], name + ': no place is known')
  accepted(await w.ownStep(OLD, A.place, { place: PLACE }))
  await w.quiet()
  assert.deepEqual([w.startsOf(OLD, name).length, await handed(w, OLD, name)], [before + 1, undefined], name + ' starts')
}

for (const [label, text, isPassed] of [
  ['its stop without the line', 'fbtest both forms are there', true], ['its reply that happens to start with the line', 'Done\nfbtest both forms are there', false],
]) {
  test('STR-EP-08 a step whose session is at work at the update: the session goes on untouched; ' + label + (isPassed ? ' wakes the task\'s session, which passes the step' : ' ends the step') + '; the next step is the board\'s, once it knows where', async (t) => {
    const plan = oldStep('Plan', S.inProgress, staffed)
    const w = await oldBoard(t, { rows: [plan, oldStep('Build', S.pending)], bindings: [oldBinding(1, WORKER, plan.id)], workers: [[WORKER, 'running']] })
    await pass(w, HOUR)
    assert.deepEqual([said(w), w.dsh.stops, w.on(OLD, 'Plan'), w.standing(OLD), w.waking(OLD)], [[0, 0], [], WORKER, [['Plan', S.inProgress], ['Build', S.pending]], []], 'untouched')
    await w.ends(WORKER, text)
    if (isPassed) {
      assert.deepEqual([w.step(OLD, 'Plan').status, await handed(w, OLD, 'Plan')], [S.inProgress, 'line'])
      assert.ok(sole(await w.wokenWith(OLD), 'one wake').includes(text))
      accepted(await w.ownStep(OLD, A.done, { stepId: plan.id }))
      await w.quiet()
    }
    assert.deepEqual(w.standing(OLD), [['Plan', S.done], ['Build', S.inProgress]])
    await asksWhere(w, 'Build')
    assert.ok(w.startsOf(OLD, 'Build')[0].message.includes('fbtest both forms are there'), 'it reads what the old session reported')
  })
}

/** What an idle session of a step looked like; `handoff`: what the step judge of then left for its task's session to decide. */
const IDLE = Object.freeze({
  'whose session stands still': {},
  'that the step judge of 1.5.0 left to its task\'s session': { handoff: { verdict: 'unsure', note: 'fbtest I cannot tell', at: 5 }, autoJudge: 'fbtest every list is complete' },
  'that the step judge of 1.5.0 wanted to send back': { handoff: { verdict: 'redo', note: 'fbtest the plan is wrong', at: 5, redoStepId: 'ps_fbtest_old_plan' }, autoJudge: 'fbtest every list is complete' },
})
for (const [label, more] of Object.entries(IDLE)) {
  const isJudged = more.autoJudge !== undefined
  test('STR-EP-09 a step ' + label + ' at the update: nothing is started or sent, the task\'s session is woken for it within a minute, and may pass it' + (isJudged ? '' : ', or send the session on, whose "Done" then ends it'), async (t) => {
    const plan = oldStep('Plan', S.done, { workers: ['session-fbtest-old-planner'], staffedRun: 1, endedAt: 2 })
    const build = oldStep('Build', S.inProgress, { ...staffed, ...more })
    const start = () => oldBoard(t, {
      rows: [plan, build, oldStep('Check', S.pending)], stage: 1, workers: [[WORKER, 'idle'], ['session-fbtest-old-planner', 'idle']],
      bindings: [oldBinding(1, 'session-fbtest-old-planner', null, { keptAt: 2 }), oldBinding(2, WORKER, build.id, { lastReport: { at: 4, outcome: 'completed', text: 'fbtest all lists', truncated: false } })],
    })
    const first = await start()
    await pass(first, SPEC.quietMs + 1000)
    assert.deepEqual([said(first), first.standing(OLD), first.waking(OLD).length], [[0, 0], [['Plan', S.done], ['Build', S.inProgress], ['Check', S.pending]], 1])
    const text = sole(await first.wokenWith(OLD), 'one wake')
    assert.ok(text.includes(build.id) && text.includes('fbtest all lists'), 'its step and its last words: ' + text)
    accepted(await first.ownStep(OLD, A.done, { stepId: build.id }), 'passed')
    await first.quiet()
    assert.equal(first.step(OLD, 'Build').status, S.done)
    await asksWhere(first, 'Check')

    if (isJudged) return
    const second = await start()
    await pass(second, SPEC.quietMs + 1000)
    await second.wokenWith(OLD)
    accepted(await second.tells(OLD, 'Build', WORKER, 'fbtest go on'), 'sent on')
    await second.ends(WORKER, SPEC.done)
    assert.deepEqual(second.standing(OLD), [['Plan', S.done], ['Build', S.done], ['Check', S.inProgress]])
  })
}

test('STR-EP-10 a step that nobody worked on yet at the update: its task\'s session is asked once where it runs, and then the board opens it, and the rest by itself', async (t) => {
  const w = await oldBoard(t, { rows: [[oldStep('Plan', S.inProgress), oldStep('Write', S.inProgress)], oldStep('Build', S.pending)] })
  assert.deepEqual([said(w), await handed(w, OLD, 'Write')], [[0, 0], 'place'])
  await asksWhere(w, 'Plan')
  assert.equal(w.startsOf(OLD, 'Write').length, 1)
  await w.handsIn(OLD, 'Plan')
  await w.handsIn(OLD, 'Write')
  await w.handsIn(OLD, 'Build')
  assert.deepEqual([w.standing(OLD).map(([, status]) => status), said(w)], [[S.done, S.done, S.done], [3, 0]])
})

test('STR-EP-11 a step that was skipped before the update stays skipped: when its stage ends, and when a step before it is done again', async (t) => {
  const w = await oldBoard(t, {
    rows: [oldStep('Plan', S.done, { ...staffed, endedAt: 2 }), [oldStep('Write', S.skipped, { endedAt: 3 }), oldStep('Build', S.inProgress)], oldStep('Tell', S.pending)], stage: 1,
    bindings: [oldBinding(1, WORKER, null, { keptAt: 2 })], workers: [[WORKER, 'idle']],
  })
  await asksWhere(w, 'Build')
  await w.handsIn(OLD, 'Build', 'Not done: fbtest the plan is wrong')
  accepted(await w.ownStep(OLD, A.redo, { stepId: w.step(OLD, 'Plan').id, note: 'fbtest plan it again' }))
  await w.quiet()
  const back = sole(w.messagesOf(OLD, 'Plan'), 'the session that planned then')
  assert.ok(back.sessionId === WORKER && back.message.includes('fbtest plan it again') && back.message.includes(SPEC.done), json(back))
  await w.handsIn(OLD, 'Plan')
  await w.handsIn(OLD, 'Build')
  assert.deepEqual([w.standing(OLD), w.startsOf(OLD, 'Write')], [[['Plan', S.done], ['Write', S.skipped], ['Build', S.done], ['Tell', S.inProgress]], []])
})

test('STR-EP-12 a step whose review was with the owner at the update is still theirs: it waits, accepted it ends and the next one is the board\'s; sent back, their words go to the session that did it', async (t) => {
  const review = { id: 'review:fbtest-old', kind: 'step', createdAt: 3, whatToReview: 'fbtest what', howToVerify: 'fbtest how' }
  const start = () => {
    const plan = oldStep('Plan', S.review, { ...staffed, review: true, review_record: review })
    return oldBoard(t, { status: S.review, rows: [plan, oldStep('Build', S.pending)], bindings: [oldBinding(1, WORKER, plan.id)], workers: [[WORKER, 'idle']] })
  }
  const accepting = await start()
  await pass(accepting, HOUR)
  assert.deepEqual([said(accepting), accepting.standing(OLD), accepting.waking(OLD)], [[0, 0], [['Plan', S.review], ['Build', S.pending]], []], 'it waits for the owner')
  accepted(await accepting.ownerPost(ROUTE.approve, { taskId: OLD, expectedVersion: accepting.task(OLD).version, reviewId: review.id }))
  await accepting.quiet()
  assert.deepEqual(accepting.standing(OLD), [['Plan', S.done], ['Build', S.inProgress]])
  await asksWhere(accepting, 'Build')

  const back = await start()
  accepted(await back.ownerPost(ROUTE.sendBack, { taskId: OLD, reviewId: review.id, feedback: 'fbtest the export is missing' }))
  await back.quiet()
  await pass(back, SPEC.retryMs + 1000)
  const told = sole(back.messagesOf(OLD, 'Plan'), 'one message')
  assert.ok(told.sessionId === WORKER && told.message.includes('fbtest the export is missing') && told.message.includes(SPEC.done), json(told))
  await back.handsIn(OLD, 'Plan')
  assert.deepEqual(back.standing(OLD), [['Plan', S.review], ['Build', S.pending]], 'it comes to them again')
})
