// How the board runs a task's procedure by itself (fishball-core's DESIGN §53.1; the contract's §3 "Own steps" and §9): it opens each step's work
// session where the task's session said, tells it its work, makes a call that failed again and waits where it has to. Black box, from the requirements
// only; world: ./steps/world.mjs. What a work session hands in and how it stops otherwise: step-hand-in; restarts and boards from before the update:
// step-restart; judgements and the owner's cards: the other step-*.test.mjs.
// Techniques: UC (a whole procedure; work sent back), DT (the place's arguments; which DSH a place names; what happened to a start whose answer never
// came), EP (the words of a first message by the owner's language), BVA (a title's 80 bytes; 10 s before the next try; three tries and the one after
// them), ST (no place -> one given; a wait -> its end; paused, stopped, archived -> lifted; dropped while a start is under way).
import assert from 'node:assert/strict'
import test from 'node:test'
import { natively } from './project-archive/world.mjs'
import { A, P, PLACE, S, SPEC, TARGET, TB2A, W1, accepted, flow, json, next, refused, stagesOf, stepWorld } from './steps/world.mjs'
import { T1 } from './ps1-worker/world.mjs'

const HOUR = 3_600_000
const SETTINGS = '/api/fishball-taskboard/settings'
/** Well before the next try of a call that failed, and what then is left of its wait. */
const EARLY = SPEC.retryMs / 2
/** Test data: what the DSH says when it takes no call. */
const WHY = 'fbtest the folder is not there'
const refusal = Object.freeze({ refuse: 'fbtest-refused', message: WHY })
/** One more DSH, as core lists it. */
const other = (n, state = 'connected') => ({ targetId: 'tgt-fbtest-other-' + n, endpointEpoch: 'epoch-fbtest-other-' + n, serverName: 'fbtest-other-' + n, name: 'fbtest-other-' + n, kind: 'remote', state, runningSessions: [] })

/** Every call the DSH gets from now on, each taken as `how(call, n)` says (`stepWorld` plan); the first is n = 1. */
function calls(w, how = () => undefined) {
  const list = []
  w.dsh.plan = (call) => { list.push(call); return how(call, list.length) }
  return list
}
async function pass(w, ms) { await w.clock.pass(ms); await w.quiet() }
/** Step `name` on the task's card. */
const shown = async (w, id, name) => (await w.card(id)).procedure.stages.flatMap(({ steps }) => steps).find((step) => step.name === name)
const handed = async (w, id, name) => (await shown(w, id, name)).handed?.why
const started = (w, id) => w.dsh.starts.filter((item) => item.taskId === id).map(({ stepId }) => w.steps(id).find((step) => step.id === stepId).name)
const turnsOf = (w, id) => w.io.turns.get(w.sessionOf(id)) ?? 0
const sole = (list, label) => { assert.equal(list.length, 1, label + ': ' + json(list)); return list[0] }
/** The task session asks for `block` of step `name`, and its manager finds the wait genuine. */
async function waits(w, id, name, block) {
  accepted(await w.ownStep(id, A.block, { stepId: w.step(id, name).id, block }), 'precondition: asked to wait')
  const { id: requestId } = w.exchanges(id, W1.kind.request).findLast((item) => item.about === 'block')
  accepted(await w.act(P.own, 'approve_block', { taskId: id, requestId }), 'precondition: approved')
  await w.quiet()
  assert.equal(w.step(id, name).status, S.blocked, 'precondition: it waits')
}
const inAnHour = (reason) => ({ reason, hook: { kind: 'time', at: new Date(Date.now() + HOUR).toISOString() } })

// ------------------------------------------------------------------------------------------------ the run

test('STD-UC-01 a procedure with parallel steps in the middle runs from its first step to its end without a turn of its task\'s session: each step is started once, both parallel ones together, the stage after them once both are done; the sessions stay on the task, and its session is woken only then, to hand in its result', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan', ['Build', 'Write'], 'Check'])
  const unwoken = (label) => assert.deepEqual([w.waking(id), turnsOf(w, id)], [[], 0], label + ': the task\'s session has nothing to do')
  assert.deepEqual([started(w, id), w.standing(id)], [['Plan'], [['Plan', S.inProgress], ['Build', S.pending], ['Write', S.pending], ['Check', S.pending]]])
  unwoken('Plan at work')
  assert.equal((await w.handsIn(id, 'Plan')).released, false, 'the return is the board\'s alone')
  assert.deepEqual([started(w, id), w.standing(id)], [['Plan', 'Build', 'Write'], [['Plan', S.done], ['Build', S.inProgress], ['Write', S.inProgress], ['Check', S.pending]]])
  unwoken('Plan done')
  await w.handsIn(id, 'Write')
  await pass(w, HOUR)
  assert.deepEqual([started(w, id), w.standing(id)], [['Plan', 'Build', 'Write'], [['Plan', S.done], ['Build', S.inProgress], ['Write', S.done], ['Check', S.pending]]], 'Build is not done yet')
  unwoken('Write done')
  await w.handsIn(id, 'Build')
  assert.deepEqual([started(w, id), w.standing(id)], [['Plan', 'Build', 'Write', 'Check'], [['Plan', S.done], ['Build', S.done], ['Write', S.done], ['Check', S.inProgress]]])
  unwoken('the middle stage done')
  await w.handsIn(id, 'Check')
  assert.deepEqual([started(w, id).length, w.dsh.messages, w.standing(id).map(([, status]) => status)], [4, [], Array(4).fill(S.done)])
  const sessions = w.dsh.starts.map(({ sessionId }) => sessionId)
  assert.deepEqual((await w.card(id)).sessions.map(({ sessionId, stepId }) => [sessionId, stepId]), sessions.map((sessionId) => [sessionId, null]), 'all four stay on the task, on no step')
  assert.equal(turnsOf(w, id), 0, 'its session had no turn until here')
  const text = sole(await w.wokenWith(id), 'one wake')
  assert.ok(text.includes(id) && text.includes('taskboard_submit_own'), text)
  accepted(await w.own(id, 'taskboard_submit_own', { taskId: id, review: { whatToReview: 'fbtest what', howToVerify: 'fbtest how' } }))
})

test('STD-ST-25 both steps of a stage handed in at the same moment: the next stage opens once', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, [['Build', 'Write'], ['Check', 'Tell']])
  await Promise.all([w.handsIn(id, 'Build'), w.handsIn(id, 'Write')])
  await pass(w, HOUR / 60)
  assert.deepEqual([started(w, id), w.standing(id).map(([, status]) => status), w.waking(id)], [['Build', 'Write', 'Check', 'Tell'], [S.done, S.done, S.inProgress, S.inProgress], []])
})

test('STD-UC-02 the steps after the acceptance run alike: once the result is passed the board opens the next one, where the others ran, and the task is done with the last', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, ['Build'], { after: stagesOf('Publish', 'Tell') })
  await w.handsIn(id, 'Build')
  await pass(w, HOUR)
  assert.deepEqual(started(w, id), ['Build'], 'nothing after the acceptance before it')
  await w.passes(id)
  assert.deepEqual([started(w, id), w.dsh.starts.at(-1).folder], [['Build', 'Publish'], PLACE.folder])
  await w.handsIn(id, 'Publish')
  assert.deepEqual(started(w, id), ['Build', 'Publish', 'Tell'])
  await w.handsIn(id, 'Tell')
  assert.equal(w.task(id).status, TB2A.status.done)
})

test('STD-UC-03 a step sent back goes on in the session that did it, told why and what the later steps had found; the steps after it run again in new sessions, which are told what was sent back and why; the earlier ones stay on the task', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan', 'Build', 'Check'])
  const [note, found] = [next('the plan forgets the export'), next('the export has no button')]
  const planner = w.on(id, 'Plan')
  await w.handsIn(id, 'Plan')
  const builder = w.on(id, 'Build')
  await w.handsIn(id, 'Build', 'Done\n' + found)
  await w.handsIn(id, 'Check', 'Not done: the export is missing')
  accepted(await w.ownStep(id, A.redo, { stepId: w.step(id, 'Plan').id, note }))
  await w.quiet()
  const back = sole(w.messagesOf(id, 'Plan'), 'the message to the session that planned')
  assert.ok(back.sessionId === planner && back.message.includes(note) && back.message.includes(found) && back.message.includes(SPEC.done), json(back))
  assert.deepEqual([w.standing(id), w.dsh.starts.length], [[['Plan', S.inProgress], ['Build', S.pending], ['Check', S.pending]], 3], 'no new session for it')
  await w.handsIn(id, 'Plan')
  const again = w.startsOf(id, 'Build').at(-1)
  assert.ok(w.startsOf(id, 'Build').length === 2 && w.on(id, 'Build') === again.sessionId && again.sessionId !== builder, 'a new session builds')
  assert.ok(again.message.includes('Plan') && again.message.includes(note), again.message)
  await w.handsIn(id, 'Build')
  await w.handsIn(id, 'Check')
  assert.deepEqual([w.standing(id).map(([, status]) => status), started(w, id)], [[S.done, S.done, S.done], ['Plan', 'Build', 'Check', 'Build', 'Check']])
  assert.deepEqual((await w.card(id)).sessions.map(({ sessionId }) => sessionId).sort(), w.dsh.starts.map(({ sessionId }) => sessionId).sort(), 'every session is still on the task')
})

// ------------------------------------------------------------------------------------------------ what a start carries

test('STD-DT-04 a start carries its task and step, the arguments of the place as they were given and nothing else of it, a title and the first message: a folder alone; every argument', async (t) => {
  const w = await stepWorld(t)
  const everything = { target: TARGET.name, folder: '/fbtest/other', work_preset: 'fbtest-preset', agent: 'fbtest-agent', model: 'fbtest-model', reasoningEffort: 'high', preset: 'fbtest-kind' }
  for (const [label, place] of Object.entries({ 'a folder alone': PLACE, 'every argument': everything })) {
    const id = await flow(w, ['Plan'], { place })
    const { taskId, stepId, sessionId, title, message, attachments = [], target, ...rest } = sole(w.startsOf(id, 'Plan'), label)
    const { target: _named, ...args } = place
    assert.deepEqual([taskId, stepId, target.targetId, attachments, rest], [id, w.step(id, 'Plan').id, TARGET.targetId, [], args], label)
    assert.ok(title.trim() !== '' && message.trim() !== '' && w.on(id, 'Plan') === sessionId, label)
  }
})

/** A step's name of 200 characters that ends in `end`, its beginning the same for every end. */
const long = (end, head = 'fbtest every list and every form of the application ') => (head + 'x'.repeat(200)).slice(0, 200 - end.length) + end
const longZh = (end) => '实现登录页面的全部表单校验规则和错误提示文案'.repeat(9).slice(0, 200 - end.length) + end
/** The titles of a task's starts: all of `rows`, each step handed in, and then its last step done again by a new session, twice. */
async function titlesOf(w, rows, title) {
  const id = await flow(w, rows, { task: { title } })
  const last = () => w.steps(id).at(-1)
  while (last().status === S.pending) for (const { sessionId } of w.doc().bindings.filter((item) => item.taskId === id && item.stepId !== null)) await w.ends(sessionId, SPEC.done)
  for (let again = 0; again < 2; again += 1) {
    await w.ends(w.dsh.starts.at(-1).sessionId, 'Not done: fbtest nothing came out')
    accepted(await w.ownStep(id, A.redo, { stepId: last().id, newSession: true }), 'precondition: again')
    await w.quiet()
  }
  const titles = w.dsh.starts.filter(({ taskId }) => taskId === id).map((item) => item.title)
  assert.equal(titles.length, rows.flat().length + 2, 'precondition: every start was made: ' + json(titles))
  return titles
}
const TITLES = Object.freeze({
  'short names': { rows: [['Plan', 'Build']] },
  'the same name in two stages': { rows: ['Check', 'Build', 'Check'] },
  'long names with the same beginning side by side': { rows: [[long('one'), long('two')]] },
  'long Chinese names with the same beginning side by side': { rows: [[longZh('手机端'), longZh('桌面端')]], title: '把整个应用的登录和注册流程重新做一遍并且补上所有的测试'.repeat(2) },
  'names of 80 bytes and one more': { rows: [['y'.repeat(SPEC.titleBytes), 'z'.repeat(SPEC.titleBytes + 1)]] },
})
test('STD-BVA-05 a start\'s title has at most 80 bytes, all of them whole characters: ' + Object.keys(TITLES).join('; ') + '; and a step done again by a new session, twice', async (t) => {
  const w = await stepWorld(t)
  const wrong = []
  for (const { rows, title = next('titles') } of Object.values(TITLES)) wrong.push(...(await titlesOf(w, rows, title)).filter((item) => Buffer.byteLength(item) > SPEC.titleBytes || item.trim() === '' || /\n|\uFFFD/.test(item)))
  assert.deepEqual(wrong, [])
})
for (const [label, { rows, title = next('titles') }] of Object.entries(TITLES)) {
  test('STD-DT-05 no other start of the task has a start\'s title: ' + label + '; the last step done again by a new session, twice', async (t) => {
    const titles = await titlesOf(await stepWorld(t), rows, title)
    assert.deepEqual(titles.filter((item, at) => titles.indexOf(item) !== at), [], json(titles))
  })
}

test('STD-EP-06 the first message holds the step\'s name and instruction, the task\'s goal, criteria and background, what was required since, what the earlier steps reported and how to hand in, in the owner\'s language; nothing of a later step\'s instruction', async (t) => {
  const lines = { en: [SPEC.done, SPEC.notDone], zh: [SPEC.zh.done, SPEC.zh.notDone] }
  for (const [language, mine] of [[undefined, 'en'], ['en', 'en'], ['zh', 'zh']]) {
    const w = await stepWorld(t, { language })
    const words = Object.fromEntries(['goal', 'criteria', 'background', 'early', 'late', 'plan', 'write', 'check', 'planned', 'wrote'].map((name) => [name, next(name)]))
    const id = await flow(w, [[{ name: 'Plan', instruction: words.plan }, 'Write'], { name: 'Check', instruction: words.check }], { place: null, task: { goal: words.goal, criteria: words.criteria, background: words.background } })
    accepted(await w.manage(P.own, TB2A.tool.append, { id, text: words.early }), 'precondition: append')
    accepted(await w.ownStep(id, A.place, { place: PLACE }))
    await w.quiet()
    const holds = (message, names) => names.filter((name) => !message.includes(words[name]))
    const label = json(language)
    const [{ message: first }] = w.startsOf(id, 'Plan')
    assert.deepEqual([holds(first, ['plan', 'goal', 'criteria', 'background', 'early']), first.includes('Plan'), first.includes(words.check)], [[], true, false], label + ': ' + first)
    const [done, notDone] = lines[mine]
    const [foreign] = lines[mine === 'en' ? 'zh' : 'en']
    assert.deepEqual([first.includes(done), first.includes(notDone), first.includes(foreign)], [true, true, false], label + ': how to hand in: ' + first)
    accepted(await w.manage(P.own, TB2A.tool.append, { id, text: words.late }), 'precondition: append')
    await w.handsIn(id, 'Plan', done + '\n' + words.planned)
    await w.handsIn(id, 'Write', done + '\n' + words.wrote)
    const [{ message: later }] = w.startsOf(id, 'Check')
    assert.deepEqual(holds(later, ['check', 'goal', 'criteria', 'background', 'early', 'late', 'planned', 'wrote']), [], label + ': ' + later)
    assert.ok(later.includes(done) && later.includes(notDone), label)
  }
})

// ------------------------------------------------------------------------------------------------ the place

test('STD-ST-07 no place known: nothing starts and the task\'s session is woken for it once; the moment it says where, the step starts, and the later ones where it did', async (t) => {
  const w = await stepWorld(t)
  const asked = calls(w)
  const id = await flow(w, ['Plan', 'Build'], { place: null })
  assert.deepEqual([asked, await handed(w, id, 'Plan')], [[], 'place'])
  const text = sole(await w.wokenWith(id), 'one wake')
  assert.ok(text.includes(w.step(id, 'Plan').id) && /taskboard_step \{[^}]*action: "place"/.test(text), text)
  await pass(w, HOUR)
  assert.deepEqual([w.waking(id), asked], [[], []], 'not a second time, and still nothing started')
  accepted(await w.ownStep(id, A.place, { place: PLACE }))
  await w.quiet()
  assert.deepEqual([started(w, id), await handed(w, id, 'Plan'), w.waking(id)], [['Plan'], undefined, []])
  await w.handsIn(id, 'Plan')
  assert.deepEqual([started(w, id), w.dsh.starts.map(({ folder }) => folder), w.waking(id)], [['Plan', 'Build'], [PLACE.folder, PLACE.folder], []])
})

test('STD-ST-08 a place with a stepId holds for that step alone: the others ask for one, or run where the task\'s place is; given for a step that is not open yet it waits for it', async (t) => {
  const w = await stepWorld(t)
  const only = { folder: '/fbtest/only' }
  const id = await flow(w, ['Plan', 'Build', 'Check'], { place: null })
  accepted(await w.ownStep(id, A.place, { stepId: w.step(id, 'Plan').id, place: only }))
  await w.quiet()
  await w.handsIn(id, 'Plan')
  assert.deepEqual([started(w, id), await handed(w, id, 'Build')], [['Plan'], 'place'], 'Build has none')
  sole(await w.wokenWith(id), 'one wake for it')
  accepted(await w.ownStep(id, A.place, { place: PLACE }))
  await w.quiet()
  accepted(await w.ownStep(id, A.place, { stepId: w.step(id, 'Check').id, place: only }), 'for a step to come')
  await w.handsIn(id, 'Build')
  assert.deepEqual(w.dsh.starts.map(({ folder }) => folder), [only.folder, PLACE.folder, only.folder])
  const two = await flow(w, [['Left', 'Right']])
  assert.deepEqual([started(w, two), w.waking(two)], [['Left', 'Right'], []], 'the task\'s place is every step\'s')
})

test('STD-DT-09 which DSH a place names: by name, by id, and by none while one is connected; none while two are, an unknown one and one that is not connected are refused TARGET_UNAVAILABLE with the connected ones, and nothing changes', async (t) => {
  const w = await stepWorld(t)
  const code = 'TARGET_UNAVAILABLE'
  const listed = ({ targetId, name }) => ({ targetId, name })
  const [far, away] = [other(1), other(2, 'failed')]
  const id = await flow(w, ['Plan'], { place: null })
  const place = (target) => w.ownStep(id, A.place, { place: { ...PLACE, ...(target === undefined ? {} : { target }) } })
  async function refuses(target, connected, label) {
    const before = w.frozen()
    const out = refused(await place(target), code, 'place.target', label)
    assert.deepEqual([out.targets, w.dsh.starts, w.frozen()], [connected.map(listed), [], before], label)
  }
  w.dsh.others.push(away)
  await w.quiet()
  await refuses('fbtest-nobody', [TARGET], 'an unknown name')
  await refuses(away.name, [TARGET], 'one that is not connected')
  w.dsh.others.push(far)
  await w.quiet()
  await refuses(undefined, [TARGET, far], 'none, of two')
  await refuses('fbtest-nobody', [TARGET, far], 'an unknown name, of two')
  for (const [label, target, on] of [['by name', far.name, far], ['by id', far.targetId, far], ['the other one', TARGET.name, TARGET]]) {
    const one = await flow(w, ['Plan'], { place: { ...PLACE, target } })
    assert.equal(sole(w.startsOf(one, 'Plan'), label).target.targetId, on.targetId, label)
  }
  w.dsh.others.splice(0, 2, away)
  await w.quiet()
  accepted(await place(undefined), 'left out with one connected')
  await w.quiet()
  assert.equal(sole(w.startsOf(id, 'Plan'), 'left out').target.targetId, TARGET.targetId)
})

test('STD-DT-10 a place without a folder, with a field it does not have, or with the words of a start is refused invalid-input, and so is none at all; nothing changes and nothing starts', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan'], { place: null })
  for (const [label, place, field] of [
    ['no folder', { target: TARGET.name }, 'place.folder'], ['a blank folder', { folder: '  ' }, 'place.folder'],
    ['a field it does not have', { ...PLACE, fbtest: 'x' }], ['a message', { ...PLACE, message: 'fbtest go' }], ['a title', { ...PLACE, title: 'fbtest title' }], ['no place', undefined],
  ]) {
    const before = w.frozen()
    refused(await w.ownStep(id, A.place, place === undefined ? {} : { place }), W1.code.invalid, field, label)
    assert.deepEqual([w.frozen(), w.dsh.starts], [before, []], label)
  }
})

// ------------------------------------------------------------------------------------------------ calls that fail

/** A step that the board starts, and one it gives back to the session that did it, until the DSH is asked. */
const CALLS = Object.freeze({
  start: async (w, how) => { const list = calls(w, how); return { id: await flow(w, ['Plan', 'Build']), list, took: () => w.dsh.starts.length } },
  message: async (w, how) => {
    const id = await flow(w, ['Plan', 'Build'])
    await w.handsIn(id, 'Plan')
    await w.handsIn(id, 'Build', 'Not done: the plan is wrong')
    const list = calls(w, how)
    accepted(await w.ownStep(id, A.redo, { stepId: w.step(id, 'Plan').id, note: 'fbtest plan it again' }), 'precondition: sent back')
    await w.quiet()
    return { id, list, took: () => w.dsh.messages.length }
  },
})
for (const [kind, run] of Object.entries(CALLS)) {
  test('STD-BVA-11 a ' + kind + ' that the DSH refuses is made again after 10 s, three times; then the task\'s session is woken with what the DSH said, and nothing more is tried until it acts; then the board tries anew', async (t) => {
    const w = await stepWorld(t)
    let isOpen = false
    const { id, list, took } = await run(w, () => (isOpen ? undefined : refusal))
    for (let n = 1; n <= SPEC.tries; n += 1) {
      assert.deepEqual([list.length, w.waking(id), (await shown(w, id, 'Plan')).wake.state], [n, [], 'opening'], 'after try ' + n)
      await pass(w, EARLY)
      assert.equal(list.length, n, 'not before its time')
      await pass(w, SPEC.retryMs - EARLY + 1000)
    }
    assert.deepEqual([list.length, took(), await handed(w, id, 'Plan'), new Set(list.map((call) => json(call.kind))).size], [SPEC.tries + 1, 0, 'failed', 1])
    const text = sole(await w.wokenWith(id), 'one wake')
    assert.ok(text.includes(w.step(id, 'Plan').id) && text.includes(WHY), text)
    isOpen = true
    await pass(w, HOUR)
    assert.deepEqual([list.length, w.waking(id)], [SPEC.tries + 1, []], 'nothing by itself, though the DSH would take it now')
    accepted(await w.ownStep(id, A.redo, { stepId: w.step(id, 'Plan').id }))
    await pass(w, SPEC.retryMs + 1000)
    assert.deepEqual([took(), await handed(w, id, 'Plan')], [1, undefined])
    await w.handsIn(id, 'Plan')
    assert.equal(w.step(id, 'Build').status, S.inProgress, 'and the procedure goes on')
  })
}

test('STD-BVA-27 a start that the DSH answers with ok while no session is attached to the step is a call that failed, and no start: it is made again after 10 s, three times; then the task\'s session is told, once, and nothing more is tried until it acts', async (t) => {
  const w = await stepWorld(t)
  // Asked without end, the DSH answers no more, so that the case comes to its end.
  const list = calls(w, (_call, n) => (n > 5 * SPEC.tries ? { hold: new Promise(() => {}) } : 'empty'))
  const id = await flow(w, ['Plan', 'Build'])
  for (let n = 1; n <= SPEC.tries; n += 1) {
    const { wake, handed: why, sessions } = await shown(w, id, 'Plan')
    assert.deepEqual([list.length, w.on(id, 'Plan'), sessions, wake.state, why, w.waking(id)], [n, undefined, [], 'opening', undefined, []], 'after try ' + n)
    await pass(w, EARLY)
    assert.equal(list.length, n, 'not before its time')
    await pass(w, SPEC.retryMs - EARLY + 1000)
  }
  assert.deepEqual([list.map(({ kind }) => kind), await handed(w, id, 'Plan')], [Array(SPEC.tries + 1).fill('start'), 'failed'])
  const text = sole(await w.wokenWith(id), 'one wake')
  assert.ok(text.includes(w.step(id, 'Plan').id), text)
  await pass(w, HOUR)
  assert.deepEqual([list.length, w.waking(id)], [SPEC.tries + 1, []], 'not without end')
  const anew = calls(w)
  accepted(await w.ownStep(id, A.place, { place: PLACE }))
  await w.quiet()
  assert.deepEqual([anew.length, w.on(id, 'Plan'), await handed(w, id, 'Plan')], [1, sole(w.startsOf(id, 'Plan'), 'one session in all').sessionId, undefined])
  await w.handsIn(id, 'Plan')
  assert.deepEqual(w.standing(id), [['Plan', S.done], ['Build', S.inProgress]], 'and the procedure goes on')
})

test('STD-ST-28 a start that the DSH answers with ok and attaches nothing, up to the last try: a session that comes of that one is the step\'s, and nobody is woken', async (t) => {
  const w = await stepWorld(t)
  const list = calls(w, (_call, n) => (n <= SPEC.tries ? 'empty' : undefined))
  const id = await flow(w, ['Plan'])
  for (let n = 0; n < SPEC.tries; n += 1) await pass(w, SPEC.retryMs + 1000)
  assert.deepEqual([list.length, w.on(id, 'Plan'), await handed(w, id, 'Plan'), w.waking(id)], [SPEC.tries + 1, sole(w.startsOf(id, 'Plan'), 'started').sessionId, undefined, []])
  await pass(w, HOUR)
  assert.equal(list.length, SPEC.tries + 1)
})

test('STD-ST-12 a start that failed is made again at once where its task\'s session gives another place; one that the DSH takes at the last try wakes nobody; the other step of the stage is not held up by it', async (t) => {
  const w = await stepWorld(t)
  const list = calls(w, ({ folder }) => (folder === PLACE.folder ? refusal : undefined))
  const id = await flow(w, ['Plan'])
  for (let n = 0; n < SPEC.tries; n += 1) await pass(w, SPEC.retryMs + 1000)
  assert.equal(await handed(w, id, 'Plan'), 'failed', 'precondition')
  accepted(await w.ownStep(id, A.place, { place: { folder: '/fbtest/right' } }))
  await w.quiet()
  assert.deepEqual([list.length, sole(w.dsh.starts, 'started').folder], [SPEC.tries + 2, '/fbtest/right'])

  let refusals = 0
  calls(w, ({ title }) => (title.startsWith('Left') && ++refusals <= SPEC.tries ? refusal : undefined))
  const two = await flow(w, [['Left', 'Right'], 'After'])
  assert.deepEqual(started(w, two), ['Right'], 'Right works while Left waits for its next try')
  await w.handsIn(two, 'Right')
  for (let n = 0; n < SPEC.tries; n += 1) await pass(w, SPEC.retryMs + 1000)
  assert.deepEqual([started(w, two), w.waking(two)], [['Right', 'Left'], []])
})

for (const [kind, run] of Object.entries(CALLS)) {
  test('STD-ST-13 a ' + kind + ' for a DSH that is not connected is waited for, hours long: nobody is woken, and it is made when the DSH is back; the wait does not count as a try', async (t) => {
    const w = await stepWorld(t)
    let refuses = true
    const { id, list, took } = await run(w, () => (refuses ? refusal : undefined))
    assert.equal(list.length, 1, 'precondition: refused once')
    await w.connect(false)
    for (let hour = 0; hour < 5; hour += 1) await pass(w, HOUR)
    assert.deepEqual([list.length, w.waking(id), await handed(w, id, 'Plan')], [1, [], undefined])
    await w.connect(true)
    await w.quiet()
    assert.deepEqual([list.length, await handed(w, id, 'Plan')], [2, undefined], 'made again when it is back, as the second try')
    await pass(w, SPEC.retryMs + 1000)
    assert.equal(await handed(w, id, 'Plan'), undefined, 'the third')
    refuses = false
    await pass(w, SPEC.retryMs + 1000)
    assert.deepEqual([list.length, took(), w.waking(id)], [4, 1, []], 'the fourth is taken')
  })
}

for (const [kind, run] of Object.entries(CALLS)) {
  test('STD-ST-23 the card says what the board is at for a step whose ' + kind + ' waits for its next try: "opening", "away" while its DSH is not connected, "opening" again once it is back', async (t) => {
    const w = await stepWorld(t)
    const { id } = await run(w, () => refusal)
    const state = async () => (await shown(w, id, 'Plan')).wake.state
    const states = [await state()]
    await w.connect(false)
    await w.quiet()
    states.push(await state())
    await w.connect(true)
    await w.quiet()
    states.push(await state())
    assert.deepEqual(states, ['opening', 'away', 'opening'])
  })
}

test('STD-ST-14 a step whose turn comes while its DSH is away starts when that is back, without a word to anybody', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan', 'Build'])
  const plan = w.handsIn(id, 'Plan')
  await w.connect(false)
  await plan
  await pass(w, HOUR)
  const early = w.startsOf(id, 'Build').length
  await w.connect(true)
  await w.quiet()
  assert.deepEqual([w.startsOf(id, 'Build').length, w.step(id, 'Plan').status, w.waking(id)], [1, S.done, []], 'started ' + early + ' before')
})

test('STD-ST-26 a DSH that goes away while it is asked for a start: that call is no try; back again, the board asks once and three times more before the task\'s session is woken', async (t) => {
  const w = await stepWorld(t)
  const gate = Promise.withResolvers()
  const list = calls(w, (_call, n) => (n === 1 ? { hold: gate.promise } : refusal))
  const id = await flow(w, ['Plan'])
  assert.equal(list.length, 1, 'precondition: under way')
  await w.connect(false)
  gate.reject(new Error('fbtest the connection is gone'))
  await pass(w, HOUR)
  assert.deepEqual([list.length, w.waking(id), await handed(w, id, 'Plan')], [1, [], undefined])
  await w.connect(true)
  await w.quiet()
  for (let n = 1; n <= SPEC.tries; n += 1) {
    assert.deepEqual([list.length, await handed(w, id, 'Plan')], [1 + n, undefined], 'after try ' + n)
    await pass(w, SPEC.retryMs + 1000)
  }
  assert.deepEqual([list.length, await handed(w, id, 'Plan'), w.waking(id).length], [1 + SPEC.tries + 1, 'failed', 1])
})

test('STD-DT-15 a start whose answer never came: the session that was started is found again and attached, and there is no second one; where none was started, one new start is made; the work goes on by itself', async (t) => {
  const w = await stepWorld(t)
  const ways = {
    'it was started': (_call, n) => (n === 1 ? 'lost' : undefined),
    'nothing was started': (_call, n) => { if (n === 1) throw new Error('fbtest the call never came through') },
  }
  for (const [label, how] of Object.entries(ways)) {
    calls(w, how)
    const id = await flow(w, ['Plan', 'Build'])
    await pass(w, SPEC.retryMs + 1000)
    await pass(w, HOUR)
    const { sessionId } = sole(w.startsOf(id, 'Plan'), label + ': one session in all')
    assert.deepEqual([w.on(id, 'Plan'), w.waking(id), await handed(w, id, 'Plan')], [sessionId, [], undefined], label)
    await w.handsIn(id, 'Plan')
    assert.deepEqual([w.step(id, 'Plan').status, w.startsOf(id, 'Build').length], [S.done, 1], label)
  }
})

test('STD-DT-24 two steps beside each other whose names are alike for as long as a title is, both starts without an answer: each gets the session that was started for it, and there is no third', async (t) => {
  const w = await stepWorld(t)
  calls(w, (_call, n) => (n <= 2 ? 'lost' : undefined))
  const names = [longZh('手机端'), longZh('桌面端')]
  const id = await flow(w, [names])
  await pass(w, SPEC.retryMs + 1000)
  await pass(w, HOUR)
  assert.equal(w.dsh.starts.length, 2, 'two sessions in all: ' + json(w.dsh.starts.map(({ title }) => title)))
  assert.deepEqual(names.map((name) => w.on(id, name)), names.map((name) => w.startsOf(id, name)[0].sessionId))
})

test('STD-ST-16 a start whose answer never came, of a session that came to rest before it was found: it is attached all the same, nothing else is started, and as it says nothing to the board the task\'s session is woken for it within a minute', async (t) => {
  const w = await stepWorld(t)
  calls(w, (_call, n) => (n === 1 ? 'lost' : undefined))
  const id = await flow(w, ['Plan', 'Build'])
  const { sessionId } = sole(w.dsh.starts, 'precondition: started')
  await w.setWorker(sessionId, 'idle')
  await pass(w, SPEC.retryMs + 1000)
  assert.deepEqual([w.on(id, 'Plan'), w.waking(id)], [sessionId, []])
  await pass(w, SPEC.quietMs + 1000)
  assert.deepEqual([w.dsh.starts.length, await handed(w, id, 'Plan'), w.waking(id).length], [1, 'line', 1])
})

// ------------------------------------------------------------------------------------------------ it waits

/** What holds a procedure back, and what lifts that. */
const HOLDS = Object.freeze({
  'the owner\'s Stop of the whole board': { hold: (w) => w.projectTurn(P.default, W1.outcome.stopped), lift: async (w) => accepted(await w.ownerPost(SETTINGS, { resume: true })) },
  'its manager\'s stop of the task': { hold: async (w, id) => accepted(await w.act(P.own, W1.action.stop, { taskId: id })), lift: async (w, id) => accepted(await w.act(P.own, W1.action.resume, { taskId: id })) },
  'the archive of its Project': { hold: (w) => natively(w, P.own, true), lift: (w) => natively(w, P.own, false) },
})
for (const [what, { hold, lift }] of Object.entries(HOLDS)) {
  test('STD-ST-17 ' + what + ' holds a step that is to be opened, however long; lifted, it goes on by itself and is started once', async (t) => {
    const w = Object.assign(await stepWorld(t, { archived: [] }), { session: (projectId) => w.doc().projects.find((project) => project.id === projectId).projectSessionId })
    let refuses = true
    const list = calls(w, () => (refuses ? refusal : undefined))
    const waiting = await flow(w, ['Plan'])
    assert.equal(list.length, 1, 'precondition: it waits for its next try')
    await hold(w, waiting)
    await w.quiet()
    refuses = false
    await pass(w, HOUR)
    assert.deepEqual([list.length, w.dsh.starts, w.waking(waiting)], [1, [], []], 'nothing meanwhile')
    await lift(w, waiting)
    await pass(w, SPEC.retryMs + 1000)
    assert.deepEqual([list.length, started(w, waiting)], [2, ['Plan']])
  })
}

test('STD-ST-18 the board paused between two stages: what is handed in meanwhile is kept, the next stage opens once it goes on', async (t) => {
  const w = await stepWorld(t)
  const { hold, lift } = HOLDS['the owner\'s Stop of the whole board']
  const id = await flow(w, ['Plan', 'Build'])
  await hold(w)
  await w.handsIn(id, 'Plan')
  await pass(w, HOUR)
  assert.deepEqual(started(w, id), ['Plan'])
  await lift(w)
  await w.quiet()
  assert.deepEqual([w.standing(id), started(w, id), w.waking(id)], [[['Plan', S.done], ['Build', S.inProgress]], ['Plan', 'Build'], []])
})

test('STD-ST-19 a task dropped while a start of its step is under way: the session that comes of it is not on the task, and nothing more is started for it', async (t) => {
  const w = await stepWorld(t)
  const gate = Promise.withResolvers()
  const list = calls(w, () => ({ hold: gate.promise }))
  const id = await flow(w, ['Plan', 'Build'])
  assert.deepEqual([list.length, w.dsh.starts.length, (await shown(w, id, 'Plan')).wake.state], [1, 0, 'opening'], 'precondition: under way')
  accepted(await w.manage(P.own, W1.update, { id, status: TB2A.status.dropped }))
  gate.resolve()
  await pass(w, HOUR)
  assert.deepEqual([list.length, w.task(id).status, w.doc().bindings.filter((item) => item.taskId === id && item.endedAt === null), w.waking(id)], [1, TB2A.status.dropped, [], []])
})

test('STD-ST-20 a task whose own session gave up opens nothing more', async (t) => {
  const w = await stepWorld(t)
  const list = calls(w, () => refusal)
  const id = await flow(w, ['Plan'])
  accepted(await w.own(id, W1.giveUp, { taskId: id, reason: 'fbtest no access', progress: 'fbtest none' }))
  await pass(w, HOUR)
  assert.equal(list.length, 1)
})

test('STD-ST-21 a step\'s approved wait for a time that is over goes on by itself: the session on it is told so with how to hand in, one that nobody worked on is opened; the task\'s session is not woken for it', async (t) => {
  const w = await stepWorld(t)
  const reason = next('the night build is not there')
  const id = await flow(w, [['Plan', 'Write'], 'Build'])
  const planner = w.on(id, 'Plan')
  await w.handsIn(id, 'Plan', 'Not done: ' + reason)
  await w.wokenWith(id)
  await waits(w, id, 'Plan', inAnHour(reason))
  await w.wokenWith(id)
  await pass(w, HOUR / 2)
  assert.deepEqual([w.dsh.messages, w.dsh.starts.length, w.waking(id)], [[], 2, []], 'not before')
  await pass(w, HOUR)
  const told = sole(w.messagesOf(id, 'Plan'), 'the session on it')
  assert.ok(told.sessionId === planner && told.message.includes(reason) && told.message.includes(SPEC.done), json(told))
  assert.deepEqual([w.step(id, 'Plan').status, w.dsh.starts.length, w.waking(id)], [S.inProgress, 2, []])
  await w.handsIn(id, 'Plan')
  await w.handsIn(id, 'Write')
  assert.equal(w.step(id, 'Build').status, S.inProgress, 'and its stage ends as any')

  const fresh = await flow(w, ['Plan'], { place: null })
  await w.wokenWith(fresh)
  await waits(w, fresh, 'Plan', inAnHour(reason))
  accepted(await w.ownStep(fresh, A.place, { place: PLACE }))
  await pass(w, HOUR / 2)
  assert.deepEqual(started(w, fresh), [], 'a place does not end the wait')
  await w.wokenWith(fresh)
  await pass(w, HOUR)
  assert.deepEqual([started(w, fresh), w.waking(fresh)], [['Plan'], []])
})

test('STD-ST-22 a task made blocked with a procedure stands unopened until what it waits for is there, a time or another task; then its first stage opens by itself, or its session is asked where when it has not said', async (t) => {
  const ways = {
    'a time': { hook: () => ({ kind: 'time', at: new Date(Date.now() + HOUR).toISOString() }), over: (w) => pass(w, HOUR) },
    'another task': { hook: () => ({ kind: 'dependency', taskId: T1.own2 }), over: async (w) => { accepted(await w.finish(P.own, T1.own2)); await w.quiet() } },
  }
  for (const [label, { hook, over }] of Object.entries(ways)) {
    const w = await stepWorld(t)
    const blocked = (place) => flow(w, [['Plan', 'Write'], 'Build'], { status: S.blocked, place, task: { block: { reason: 'fbtest too early', hook: hook() } } })
    const [placed, unplaced] = [await blocked(PLACE), await blocked(null)]
    await pass(w, HOUR / 4)
    for (const id of [placed, unplaced]) assert.deepEqual([w.task(id).status, started(w, id), w.standing(id).map(([, status]) => status)], [S.blocked, [], [S.pending, S.pending, S.pending]], label)
    await w.wokenWith(unplaced)
    await over(w)
    await w.quiet()
    assert.deepEqual([w.task(placed).status, started(w, placed), w.waking(placed)], [S.inProgress, ['Plan', 'Write'], []], label)
    assert.deepEqual([started(w, unplaced), await handed(w, unplaced, 'Plan'), await handed(w, unplaced, 'Write'), w.waking(unplaced).length], [[], 'place', 'place', 2], label + ': once for each step')
    accepted(await w.ownStep(unplaced, A.place, { place: PLACE }))
    await w.quiet()
    assert.deepEqual(started(w, unplaced), ['Plan', 'Write'], label)
  }
})
