// A step whose place is on a DSH that is gone for good: its owner removed it, and core says so with `targets.gone` (fishball-core's DESIGN §53.1 and §50's
// "A session whose DSH is gone for good"). Such a place is none any more: the step starts at its task's place where that is on another DSH, and otherwise
// the task's session is asked where it runs, as for a step that never had one (STD-ST-07). Black box, from the requirements only; world:
// ./steps/world.mjs. A DSH that is only away: step-drive; what is told of a session whose DSH is gone: ps1-worker-retired.
// Techniques: DT (where the step stands when its DSH goes x whether Fishball runs then; whose place is lost), ST (at work -> gone -> redo -> a new place;
// not listed -> back).
import assert from 'node:assert/strict'
import test from 'node:test'
import { A, S, SPEC, TARGET, accepted, flow, json, stagesOf, stepWorld } from './steps/world.mjs'

const HOUR = 3_600_000
/** A second DSH, as core lists it. */
const OTHER = Object.freeze({ targetId: 'tgt-fbtest-other', endpointEpoch: 'epoch-fbtest-other', serverName: 'fbtest-other', name: 'fbtest-other', kind: 'remote', state: 'connected', runningSessions: [] })
/** The place on a DSH. */
const on = ({ name }) => ({ target: name, folder: '/fbtest/on-' + name })
const refused = () => ({ refuse: 'fbtest-refused', message: 'fbtest not now' })

async function boot(t) {
  const w = await stepWorld(t)
  w.dsh.others.push(OTHER)
  await w.quiet()
  return w
}
async function pass(w, ms) { await w.clock.pass(ms); await w.quiet() }
const sole = (list, label) => { assert.equal(list.length, 1, label + ': ' + json(list)); return list[0] }
/** Every start of the task: its step, and the DSH it was made on, in that one's folder. */
const ran = (w, id) => w.dsh.starts.filter(({ taskId }) => taskId === id).map(({ stepId, target, folder }) => {
  const { name } = [TARGET, OTHER].find(({ targetId }) => targetId === target.targetId)
  assert.equal(folder, on({ name }).folder, 'the folder goes with its DSH')
  return [w.steps(id).find((step) => step.id === stepId).name, name]
})
const handed = async (w, id, name) => (await w.card(id)).procedure.stages.flatMap(({ steps }) => steps).find((step) => step.name === name).handed?.why
const asksPlace = (text) => /taskboard_step \{[^}]*action: "place"/.test(text)
async function place(w, id, dsh, name) {
  accepted(await w.ownStep(id, A.place, { place: on(dsh), ...(name === undefined ? {} : { stepId: w.step(id, name).id }) }), 'the place on ' + dsh.name)
  await w.quiet()
}

/** `dsh` is removed for good, and would take every call; until the next try of any call is over. */
const remove = (w, { targetId }) => { w.dsh.gone.add(targetId); w.dsh.plan = () => undefined; w.io.connected = true }
const WAYS = Object.freeze({
  'while Fishball runs': async (w, dsh) => { remove(w, dsh); await w.quiet(); await pass(w, SPEC.retryMs + 1000) },
  'while Fishball is not running': async (w, dsh) => { await w.restart(() => remove(w, dsh)); await pass(w, SPEC.retryMs + 1000) },
})
const rows = (states) => Object.entries(states).flatMap(([state, given]) => Object.entries(WAYS).map(([way, goes]) => [state + ', removed ' + way, given, goes]))

/** The task's session is asked once where step `name` runs, and nothing starts until it says so. */
async function asksWhere(w, id, name) {
  const before = ran(w, id)
  assert.equal(await handed(w, id, name), 'place', name + ' has no place')
  const text = sole((await w.wokenWith(id)).filter(asksPlace), 'one wake for the place')
  assert.ok(text.includes(w.step(id, name).id), text)
  await pass(w, HOUR)
  assert.deepEqual([(await w.wokenWith(id)).filter(asksPlace), ran(w, id)], [[], before], 'not a second time, and nothing started')
}

/** A task placed on TARGET whose step Build has to start next, Check after it: how it comes to wait. */
const BETWEEN = Object.freeze({
  'its start was refused and waits for the next try': async (w) => {
    const id = await flow(w, ['Plan', 'Build', 'Check'], { place: on(TARGET) })
    w.dsh.plan = refused
    await w.handsIn(id, 'Plan')
    return id
  },
  'the same for the first step, no session of the board being on that DSH': (w) => { w.dsh.plan = refused; return flow(w, ['Build', 'Check'], { place: on(TARGET) }) },
  'its turn came while its DSH was away': async (w) => {
    const id = await flow(w, ['Plan', 'Build', 'Check'], { place: on(TARGET) })
    const plan = w.handsIn(id, 'Plan')
    await w.connect(false)
    await plan
    return id
  },
  'its turn comes only afterwards, with the acceptance': async (w) => {
    const id = await flow(w, ['Plan'], { place: on(TARGET), after: stagesOf('Build', 'Check') })
    await w.handsIn(id, 'Plan')
    return Object.assign(() => w.passes(id), { id })
  },
})
for (const [label, given, goes] of rows(BETWEEN)) {
  test('STG-DT-01 the DSH of the task\'s place is gone for good before a step starts: ' + label + ': the task\'s session is asked once where it runs and nothing starts meanwhile; on the new place it starts, and so does the next one', async (t) => {
    const w = await boot(t)
    const made = await given(w)
    const [id, opens] = typeof made === 'function' ? [made.id, made] : [made]
    const before = ran(w, id)
    assert.ok(before.every(([name]) => name === 'Plan'), 'precondition: Build did not start')
    await goes(w, TARGET)
    await opens?.()
    assert.deepEqual(ran(w, id), before, 'nothing started')
    await asksWhere(w, id, 'Build')
    await place(w, id, OTHER)
    assert.deepEqual([ran(w, id), await handed(w, id, 'Build')], [[...before, ['Build', OTHER.name]], undefined])
    await w.handsIn(id, 'Build')
    assert.deepEqual([ran(w, id), w.waking(id)], [[...before, ['Build', OTHER.name], ['Check', OTHER.name]], []])
  })
}

/** Its DSH went while `sessionId` worked on step `name`: the task's session is told so, and answers that the step is done again. */
async function doneAgain(w, id, name, sessionId) {
  const text = sole((await w.wokenWith(id)).filter((item) => item.includes(sessionId)), 'one wake for the session')
  assert.match(text.split('\n').find((line) => line.includes(sessionId)), /no longer exists/i)
  accepted(await w.ownStep(id, A.redo, { stepId: w.step(id, name).id, note: 'fbtest again' }), 'redo')
  await w.quiet()
}
for (const [way, goes] of Object.entries(WAYS)) {
  test('STG-ST-02 the DSH is gone for good while a session works on a step, removed ' + way + ': the task\'s session is told that the session is gone; it answers with redo and is asked where the step runs; on the new place it starts again, and the next one after it', async (t) => {
    const w = await boot(t)
    const id = await flow(w, ['Plan', 'Build'], { place: on(TARGET) })
    const sessionId = w.on(id, 'Plan')
    await goes(w, TARGET)
    await doneAgain(w, id, 'Plan', sessionId)
    await asksWhere(w, id, 'Plan')
    await place(w, id, OTHER)
    await w.handsIn(id, 'Plan')
    assert.deepEqual([ran(w, id), w.waking(id)], [[['Plan', TARGET.name], ['Plan', OTHER.name], ['Build', OTHER.name]], []])
  })
}

/** A task placed on TARGET, its step Left on OTHER alone, Right at work beside it: where Left stands. */
const ALONE = Object.freeze({
  'its start waits for the next try': { plan: ({ title }) => (title.startsWith('Left') ? refused() : undefined), before: [] },
  'it is at work and is done again': { before: [['Left', OTHER.name]] },
})
for (const [label, { plan, before }, goes] of rows(ALONE)) {
  test('STG-DT-03 the DSH of one step\'s own place is gone for good, the task\'s place is on another: ' + label + ': that step starts at the task\'s place and nobody is asked; the others go on there', async (t) => {
    const w = await boot(t)
    const id = await flow(w, ['Plan', ['Left', 'Right'], 'Check'], { place: on(TARGET) })
    await place(w, id, OTHER, 'Left')
    if (plan) w.dsh.plan = plan
    await w.handsIn(id, 'Plan')
    const first = [['Plan', TARGET.name], ...before, ['Right', TARGET.name]]
    assert.deepEqual(ran(w, id), first, 'precondition')
    const [left, right] = [w.on(id, 'Left'), w.on(id, 'Right')]
    await goes(w, OTHER)
    if (left !== undefined) await doneAgain(w, id, 'Left', left)
    assert.deepEqual([ran(w, id), w.on(id, 'Right'), w.waking(id), await handed(w, id, 'Left')], [[...first, ['Left', TARGET.name]], right, [], undefined])
    await w.handsIn(id, 'Left')
    await w.handsIn(id, 'Right')
    assert.deepEqual([ran(w, id).at(-1), w.waking(id)], [['Check', TARGET.name], []])
  })
}

for (const [way, goes] of Object.entries(WAYS)) {
  test('STG-ST-04 the same where the task has no place, removed ' + way + ': its session is asked for that step alone, the one beside it works on; given a new place the step starts there', async (t) => {
    const w = await boot(t)
    const id = await flow(w, [['Left', 'Right']], { place: null })
    w.dsh.plan = ({ title }) => (title.startsWith('Left') ? refused() : undefined)
    await place(w, id, OTHER, 'Left')
    await place(w, id, TARGET, 'Right')
    await w.wokenWith(id)
    const right = w.on(id, 'Right')
    await goes(w, OTHER)
    await asksWhere(w, id, 'Left')
    assert.deepEqual([w.on(id, 'Right'), await handed(w, id, 'Right')], [right, undefined])
    await place(w, id, TARGET, 'Left')
    assert.deepEqual([ran(w, id), w.standing(id)], [[['Right', TARGET.name], ['Left', TARGET.name]], [['Left', S.inProgress], ['Right', S.inProgress]]])
  })
}

test('STG-ST-05 a DSH that core does not list at the moment and does not call gone keeps its place: an hour long nobody is woken, and the step starts there when it is back', async (t) => {
  const w = await boot(t)
  w.dsh.plan = refused
  const id = await flow(w, ['Plan'], { place: on(TARGET) })
  w.dsh.unlisted.add(TARGET.targetId)
  await w.connect(false)
  await pass(w, HOUR)
  assert.deepEqual([w.waking(id), await handed(w, id, 'Plan'), ran(w, id)], [[], undefined, []])
  w.dsh.plan = () => undefined
  w.dsh.unlisted.clear()
  await w.connect(true)
  await w.quiet()
  assert.deepEqual([ran(w, id), w.waking(id)], [[['Plan', TARGET.name]], []])
})
