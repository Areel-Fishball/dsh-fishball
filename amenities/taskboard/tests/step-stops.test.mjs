// Whoever stops, the session above judges the reason (fishball-core's DESIGN §53.6; the contract's §9 "Who judges a stop"): what a task
// session is woken with when a work session of its stopped, with a procedure and without one, what its Project session is asked when the
// task stands still, and who is asked when the same work stops again and again. Black box, from the requirements only; world:
// ./steps/world.mjs.
// Techniques: DT (how the turn ended x a step's session or a task's), BVA (the 3rd and 4th, the 6th and 7th stop in a row, the first after
// the count began anew), ST (stopped -> sent on -> stopped ... -> the owner answered -> stopped; done, a finished turn, the owner's words
// and a restart in between), EG (the owner's own stop, a start the DSH refuses, a parallel step).
import assert from 'node:assert/strict'
import test from 'node:test'
import { A, P, S, SPEC, TB2A, W1, accepted, flow, json, next, stepWorld } from './steps/world.mjs'

const { own: OWN, owner: OWNER } = SPEC.stops
/** DSH's ends of a turn that did not finish, as its connector passes them on, and the contract's word for each. */
const ENDS = Object.freeze({
  failed: { said: 'failed', how: { outcome: 'stopped', stop: { kind: 'error', message: 'fbtest QUOTA: used up' } } },
  stopped: { said: 'stopped in its DSH', how: { outcome: 'stopped', stop: { kind: 'aborted', message: 'fbtest the turn was cancelled (user)' } } },
  cut: { said: 'cut by a restart of its DSH', how: { outcome: 'stopped', stop: { kind: 'interrupted', message: 'fbtest its DSH stopped or restarted' } } },
})
/** The question every session is asked first that is woken because one below it stopped. */
const JUDGE = /real reason to stop/i
/** What `text` offers to do begins here. */
const OPTIONS = '\n  Options:'
const sole = (list, label) => { assert.equal(list.length, 1, label + ': ' + json(list)); return list[0] }

/** A task of Own without a procedure, with its own session and one work session at work. */
async function plain(w) {
  const { created: [{ id }] } = accepted(await w.manage(P.own, TB2A.tool.add, { tasks: [{ title: next('plain'), goal: 'fbtest goal', criteria: 'fbtest criteria', background: 'fbtest background', status: TB2A.status.inProgress }] }), 'precondition: add')
  accepted(await w.act(P.own, W1.action.start, { taskId: id }), 'precondition: start')
  const sessionId = 'session-fbtest-plain-' + id
  await w.worker(id, sessionId, 'running')
  return { id, sessionId }
}
/** The two kinds of work whose stops are judged: a step's and a task's own. `sendsOn`: its task session sends it back to work. */
const UNITS = Object.freeze({
  async step(w) {
    const id = await flow(w, ['Plan', 'Build'])
    return { id, unit: w.step(id, 'Plan').id, sessionId: w.on(id, 'Plan'), sendsOn: () => w.sendsOn(id, 'Plan') }
  },
  async task(w) {
    const { id, sessionId } = await plain(w)
    return { id, unit: id, sessionId, sendsOn: () => w.sendsOn(id, undefined, sessionId) }
  },
})
/** Whether the task session of `id` and its Project session would be woken now. */
const woken = (w, id) => ({
  own: w.deliverable(w.io.task, (record) => record.wake && record.delivery.taskId === id).length > 0,
  project: w.deliverable(w.io.project, (record) => record.wake && record.delivery.projectId === P.own && json(record).includes(id)).length > 0,
})
const TO = Object.freeze({ own: { own: true, project: false }, project: { own: false, project: true }, nobody: { own: false, project: false } })
/** `work` stops as `how` says, `times` in a row, each time told to whom it goes and then sent on by its task session. */
async function stopsAndGoesOn(w, work, how, times, label = '') {
  for (let time = 1; time <= times; time += 1) {
    await how(w, work)
    assert.deepEqual(woken(w, work.id), TO.own, label + ' stop ' + time + ': its task session')
    await w.taskTurn(work.id, W1.outcome.completed, work.sendsOn)
  }
}
const fails = (w, { sessionId }) => w.ends(sessionId, undefined, ENDS.failed.how)

// ------------------------------------------------------------------------------------------------ what the session above is asked

test('SS-DT-01 a work session of a task without a procedure stopped: its task session is woken with how it ended and its last words, and is asked first whether that is a real reason to stop', async (t) => {
  for (const [label, end, text] of [['finished', { said: undefined, how: {} }, 'fbtest two lists are left'], ...Object.entries(ENDS).map(([kind, end]) => [kind, end, undefined])]) {
    const w = await stepWorld(t)
    const { id, sessionId } = await plain(w)
    await w.ends(sessionId, text, end.how)
    const wake = sole(await w.wokenWith(id), label)
    for (const words of [sessionId, text ?? end.how.stop.message]) assert.ok(wake.includes(words), label + ': ' + words + ' in ' + wake)
    for (const { said } of Object.values(ENDS)) assert.equal(wake.includes(`(${said}`), said === end.said, label + ': ' + said + ' in ' + wake)
    assert.match(wake, JUDGE, label)
    assert.ok(wake.search(JUDGE) < wake.indexOf(OPTIONS), label + ': asked before what it may do')
  }
})

test('SS-DT-02 a work session of a step stopped before the step was done: the same, and the step is its own to decide', async (t) => {
  for (const [label, end, text] of [
    ['not done', { how: {} }, SPEC.notDone + ': fbtest no access to the repository'], ['without the line', { how: {} }, 'fbtest two lists are left'],
    ['failed', ENDS.failed, undefined], ['cut', ENDS.cut, undefined],
  ]) {
    const w = await stepWorld(t)
    const id = await flow(w, ['Plan', 'Build'])
    const sessionId = w.on(id, 'Plan')
    await w.ends(sessionId, text, end.how)
    assert.deepEqual(w.standing(id), [['Plan', S.inProgress], ['Build', S.pending]], label)
    const wake = sole(await w.wokenWith(id), label)
    for (const words of [sessionId, w.step(id, 'Plan').id, text === undefined ? end.how.stop.message : text.split(': ').at(-1)]) assert.ok(wake.includes(words), label + ': ' + words + ' in ' + wake)
    for (const { said } of Object.values(ENDS)) assert.equal(wake.includes(`(${said}`), said === end.said, label + ': ' + said + ' in ' + wake)
    assert.match(wake, JUDGE, label)
    assert.ok(wake.search(JUDGE) < wake.indexOf(OPTIONS), label + ': asked before what it may do')
  }
})

test('SS-DT-03 the owner stopped the session of a step in its DSH: its task session is woken with that and its last words, the owner\'s own stop is not put to it as a reason to judge, and nobody starts it again', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan', 'Build'])
  await w.ends(w.on(id, 'Plan'), undefined, ENDS.stopped.how)
  await w.clock.pass(SPEC.quietMs)
  assert.deepEqual([w.dsh.starts.length, w.dsh.messages], [1, []], 'nothing starts it again')
  const wake = sole(await w.wokenWith(id), 'one wake')
  for (const words of [ENDS.stopped.said, ENDS.stopped.how.stop.message, w.step(id, 'Plan').id]) assert.ok(wake.includes(words), words + ' in ' + wake)
  assert.doesNotMatch(wake, JUDGE)
})

test('SS-ST-04 a step handed in as done is no stop: the next one opens and its task session is not woken', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan', 'Build'])
  await w.handsIn(id, 'Plan')
  assert.deepEqual([w.standing(id), woken(w, id)], [[['Plan', S.done], ['Build', S.inProgress]], TO.nobody])
})

test('SS-DT-05 a task that stands still, with a procedure and without one: its Project session is asked about it, and to judge the reason first', async (t) => {
  for (const [kind, make] of Object.entries(UNITS)) {
    const w = await stepWorld(t)
    const work = await make(w)
    await w.ends(work.sessionId, 'fbtest two lists are left')
    assert.deepEqual(woken(w, work.id), TO.own, kind + ': its task session first')
    await w.taskTurn(work.id)
    const request = sole(w.stills(work.id), kind + ': one request')
    const text = sole(await w.managerWokenWith(work.id), kind)
    assert.ok(text.includes(request.id), text)
    assert.match(text, /judge that reason first/i, kind)
    accepted(await w.act(P.own, W1.action.message, { taskId: work.id, text: 'fbtest do the other two' }), kind)
    assert.ok((await w.wokenWith(work.id)).some((words) => words.includes('fbtest do the other two')), kind + ': its words reach the task session')
  }
})

// ------------------------------------------------------------------------------------------------ no endless rounds

/** How a step's session stops before the step is done, one after another. */
const STOPS = Object.freeze([
  ['says it is not done', (w, { sessionId }) => w.ends(sessionId, SPEC.notDone + ': fbtest no access')],
  ['says nothing of it', (w, { sessionId }) => w.ends(sessionId, 'fbtest two lists are left')],
  ['failed', fails],
  ['was cut', (w, { sessionId }) => w.ends(sessionId, undefined, ENDS.cut.how)],
])
/** What the work of each unit stops with at the n-th time. */
const stopOf = (kind, time) => (kind === 'step' ? STOPS[(time - 1) % STOPS.length] : STOPS[2 + ((time - 1) % 2)])

test('SS-BVA-06 the same work stops again and again: the 1st to 3rd stop go to its task session, the 4th to 6th are a request to its Project session, whose words the task session hears, the 7th asks the owner, and after their answer the count begins anew', async (t) => {
  for (const [kind, make] of Object.entries(UNITS)) for (const [language, chinese] of [[undefined, false], ['zh', true]]) {
    const w = await stepWorld(t, { language })
    const work = await make(w)
    const { id } = work
    for (let time = 1; time < OWNER; time += 1) {
      const [how, stop] = stopOf(kind, time)
      const label = `${kind}, stop ${time} (${how})`
      await stop(w, work)
      const isOwn = time <= OWN
      assert.deepEqual([woken(w, id), w.questions()], [isOwn ? TO.own : TO.project, []], label)
      if (!isOwn) {
        const request = sole(w.stills(id).filter(({ state }) => state === W1.state.open), label + ': one request')
        assert.deepEqual([request.stops, request.stepId], [time, kind === 'step' ? work.unit : undefined], label)
        const text = sole(await w.managerWokenWith(id), label)
        assert.ok(text.includes(request.id), label + ': ' + text)
        assert.match(text, /judge that reason first/i, label)
        const words = 'fbtest try it without the lists, ' + time
        accepted(await w.act(P.own, W1.action.message, { taskId: id, text: words }), label)
        const heard = await w.taskTurn(id, W1.outcome.completed, work.sendsOn)
        assert.ok(heard.some((record) => record.wake && record.text.includes(words)), label + ': the task session hears it: ' + json(heard.map((record) => record.text)))
      } else await w.taskTurn(id, W1.outcome.completed, work.sendsOn)
      assert.deepEqual(w.stills(id).filter(({ state }) => state === W1.state.open), [], label + ': over once the work goes on')
    }
    const [, last] = stopOf(kind, OWNER)
    await last(w, work)
    assert.deepEqual(woken(w, id), TO.nobody, kind + ', the last stop: the owner is asked, and nobody else')
    const { question, projectId } = sole(w.questions(), kind + ': one card')
    assert.equal(projectId, P.own)
    assert.equal(/\p{Script=Han}/u.test(question.question), chinese, 'in the owner\'s language: ' + question.question)
    assert.ok(json(question).includes(kind === 'step' ? 'Plan' : w.task(id).title), json(question))
    await w.ownerAnswers([], 'fbtest leave the lists out')
    const heard = await w.taskTurn(id, W1.outcome.completed, work.sendsOn)
    assert.ok(heard.some((record) => record.wake && record.text.includes('fbtest leave the lists out')), kind + ': their answer reaches the task session')
    await stopsAndGoesOn(w, work, fails, OWN, kind + ', anew')
    await fails(w, work)
    assert.deepEqual(woken(w, id), TO.project, kind + ', the 4th anew')
  }
})

test('SS-ST-07 what ends a count: the step is done, a turn of a task without a procedure finished, the owner\'s words in the task\'s conversation', async (t) => {
  for (const [kind, label, over] of [
    ['step', 'the step was done', async (w, work) => {
      await w.ends(work.sessionId, SPEC.done)
      assert.equal(w.step(work.id, 'Plan').status, S.done, 'precondition')
      accepted(await w.managerStep(work.id, A.redo, { stepId: work.unit, note: 'fbtest again' }))
      await w.quiet()
      await w.clock.pass(SPEC.retryMs)
    }],
    ['task', 'a turn finished', async (w, work) => { await w.ends(work.sessionId, 'fbtest two lists are left'); await w.taskTurn(work.id, W1.outcome.completed, work.sendsOn) }],
    ['step', 'the owner said something', (w, { id }) => w.ownerSays(id)],
    ['task', 'the owner said something', (w, { id }) => w.ownerSays(id)],
  ]) {
    const w = await stepWorld(t)
    const work = await UNITS[kind](w)
    await stopsAndGoesOn(w, work, fails, OWN, kind + ', ' + label)
    await over(w, work)
    assert.equal(w.io.workers.get(work.sessionId), 'running', 'precondition: at work again: ' + label)
    await stopsAndGoesOn(w, work, fails, OWN, `${kind}, ${label}, then`)
    await fails(w, work)
    assert.deepEqual(woken(w, work.id), TO.project, `${kind}, ${label}: the 4th since`)
  }
})

test('SS-EG-08 the owner\'s own stop is not counted, whenever it comes: it goes to the task session, and the next stop is counted on from where it was', async (t) => {
  for (const [kind, make] of Object.entries(UNITS)) {
    const w = await stepWorld(t)
    const work = await make(w)
    await stopsAndGoesOn(w, work, fails, OWN, kind)
    await stopsAndGoesOn(w, work, () => w.ends(work.sessionId, undefined, ENDS.stopped.how), OWN + 1, kind + ', the owner\'s')
    await fails(w, work)
    assert.deepEqual(woken(w, work.id), TO.project, kind + ': the 4th')
  }
})

test('SS-EG-09 a start the DSH refused is not counted: handed to the task session each time, it never comes to its Project session, and the work\'s own stops are counted from the first', async (t) => {
  const w = await stepWorld(t)
  w.dsh.plan = ({ kind }) => (kind === 'start' ? { refuse: 'fbtest-refused', message: 'fbtest no room' } : undefined)
  const id = await flow(w, ['Plan', 'Build'])
  const unit = w.step(id, 'Plan').id
  for (let time = 1; time <= OWN + 1; time += 1) {
    await w.clock.pass(SPEC.retryMs * (SPEC.tries + 1))
    assert.deepEqual([woken(w, id), w.dsh.starts], [TO.own, []], 'handed over, time ' + time)
    accepted(await w.ownStep(id, A.redo, { stepId: unit, note: 'fbtest try again', newSession: true }))
    await w.quiet()
  }
  w.dsh.plan = () => undefined
  await w.clock.pass(SPEC.retryMs * (SPEC.tries + 1))
  const work = { id, unit, sessionId: w.on(id, 'Plan'), sendsOn: () => w.sendsOn(id, 'Plan') }
  assert.ok(work.sessionId, 'precondition: started at last')
  await stopsAndGoesOn(w, work, fails, OWN)
  await fails(w, work)
  assert.deepEqual(woken(w, id), TO.project, 'the 4th stop of the work')
})

test('SS-EG-10 two parallel steps are counted apart, and the request is about the one that stops', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, [['Left', 'Right'], 'Build'])
  const [left, right] = ['Left', 'Right'].map((name) => ({ id, unit: w.step(id, name).id, sessionId: w.on(id, name), sendsOn: () => w.sendsOn(id, name) }))
  await stopsAndGoesOn(w, left, fails, OWN, 'Left')
  await stopsAndGoesOn(w, right, fails, OWN, 'Right')
  await fails(w, left)
  assert.equal(woken(w, id).project, true)
  const request = sole(w.stills(id).filter(({ state }) => state === W1.state.open), 'one request')
  assert.deepEqual([request.stepId, request.stops], [left.unit, OWN + 1])
})

test('SS-BVA-11 turns of a task without a procedure that finished are ordinary work, however many: each goes to its task session, also one that says it is not done', async (t) => {
  const w = await stepWorld(t)
  const work = await UNITS.task(w)
  await stopsAndGoesOn(w, work, () => w.ends(work.sessionId, 'fbtest one list more'), OWNER + 1, 'finished')
  await stopsAndGoesOn(w, work, () => w.ends(work.sessionId, SPEC.notDone + ': fbtest no access'), OWN + 1, 'not done')
  assert.deepEqual(w.questions(), [])
})

test('SS-BVA-12 a step\'s session that stands still without a word, again and again, is counted as any stop: the 4th goes to its Project session', async (t) => {
  const w = await stepWorld(t)
  const work = await UNITS.step(w)
  const silent = async () => { await w.setWorker(work.sessionId, 'idle'); await w.clock.pass(SPEC.quietMs + SPEC.retryMs); await w.quiet() }
  await stopsAndGoesOn(w, work, silent, OWN, 'silent')
  await silent()
  assert.deepEqual(woken(w, work.id), TO.project, 'the 4th')
})

test('SS-ST-13 the count outlives a restart of the board', async (t) => {
  for (const [kind, make] of Object.entries(UNITS)) {
    const w = await stepWorld(t)
    const work = await make(w)
    await stopsAndGoesOn(w, work, fails, OWN, kind)
    await w.unload()
    await w.reload(false)
    await w.quiet()
    await fails(w, work)
    assert.deepEqual(woken(w, work.id), TO.project, kind)
  }
})
