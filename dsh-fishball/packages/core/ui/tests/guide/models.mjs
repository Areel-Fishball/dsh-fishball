/**
 * R5: the model step's model: what a choice writes to DSH's default-model form, a catalog that could not be read, two reads of it at once, and what is left once it stops;
 * and the model at the fish's mouth: how long it waits there, is eaten or is out (BVA, ST).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { deferred } from 'fishball-test-helpers/wait'
import { CATALOG, CHOICE, GROUPS, MODEL, TIME, catalogOf } from './constants.mjs'
import { settle, snapshotForm } from './form.mjs'
import { guideWorld, ownRealm } from './world.mjs'

const SAVED = Object.freeze({ provider: MODEL.provider, model: MODEL.id, reasoningEffort: 'high' })
const REFUSED = Object.freeze({ ok: false, error: { message: 'fbtest offline' } })
const THROWS = new Error('fbtest offline')

/** The step started on `saved` over a catalog whose reads answer `answers` in turn (the last one again), a promise once it is settled; an Error is thrown. */
async function started(t, { saved = {}, answers = [catalogOf(GROUPS)] } = {}) {
  const w = guideWorld(t)
  const left = [...answers]
  w.remote.models = { catalog: w.method('catalog', 0, async () => {
    const answer = await (left.length > 1 ? left.shift() : left[0])
    if (answer instanceof Error) throw answer
    return answer.ok === false ? answer : { ok: true, value: answer }
  }) }
  const form = w.forms[MODEL.form] = snapshotForm(saved)
  const models = ownRealm(w.kit.createModels(w.ctx))
  const stop = models.start()
  t.after(stop)
  await settle()
  return { w, form, models, stop, key: (id) => models.get().models.find((one) => one.id === id).key }
}
/** An operation as DSH reads it. */
const written = (ops) => ops.map(({ op, path, value }) => [op, path.join('.'), ...(value === undefined ? [] : [value])]).sort()
/** What the page may say from: that no model is chosen is said only of a catalog that was read. */
const saysNoModel = (models) => models.get().ready && models.get().chosen === undefined
/** Two reads under way over the list GROUPS: which one answers and how, then the models there are. */
const [OLDER, NEWER] = GROUPS.map((group) => [group])
const OVERLAPS = Object.freeze([
  ['the newer answers first', ['newer', catalogOf(NEWER), NEWER], ['older', catalogOf(OLDER), NEWER]],
  ['the older answers first', ['older', catalogOf(OLDER), OLDER], ['newer', catalogOf(NEWER), NEWER]],
  ['the newer is refused after the older', ['older', catalogOf(OLDER), OLDER], ['newer', REFUSED, OLDER]],
  ['the older is lost after the newer', ['newer', catalogOf(NEWER), NEWER], ['older', THROWS, NEWER]],
  ['both fail', ['newer', REFUSED, GROUPS], ['older', THROWS, GROUPS]],
])

/** The model at the mouth, and what is seen of it: each `[key, state]` it came to, in turn. */
function meal(t) {
  const w = guideWorld(t)
  const one = ownRealm(w.kit.createMeal())
  const seen = []
  const now = () => { const { key, state } = one.get(); return [key, state] }
  one.subscribe(() => seen.push(now()))
  return { w, one, seen, now }
}
const [HELD, NOTHING, KEYS] = ['hold', Object.freeze(['', '']), Object.freeze(['fbtest-one', 'fbtest-two'])]
const [KEY, NEXT] = KEYS
const step = TIME.stepMs

export function registerModelCases() {
  caseTest('GUIDE-MODEL-ST-01', 'choose', 'choosing another provider\'s model writes provider and model to agent-default-model and unsets reasoningEffort, in one write', async (t) => {
    const { form, models, key } = await started(t, { saved: SAVED })
    assert.equal(models.get().chosen.id, MODEL.id)
    models.choose(key(MODEL.second))
    await settle()
    assert.deepEqual(form.writes.map(written), [[['set', 'model', MODEL.second], ['set', 'provider', MODEL.other], ['unset', 'reasoningEffort']]])
    assert.deepEqual([models.get().chosen.id, models.get().effort, models.get().failed], [MODEL.second, '', false])
  })
  caseTest('GUIDE-MODEL-EP-02', 'effort', 'an effort writes reasoningEffort alone, the model\'s own default unsets it', async (t) => {
    const { form, models } = await started(t, { saved: { provider: MODEL.provider, model: MODEL.id } })
    models.think('high')
    await settle()
    models.think('')
    await settle()
    assert.deepEqual(form.writes.map(written), [[['set', 'reasoningEffort', 'high']], [['unset', 'reasoningEffort']]])
  })
  for (const [part, answer] of [['refused', false], ['a lost connection', THROWS]]) {
    caseTest('GUIDE-MODEL-EP-03', part, 'a write that is ' + part + ' is shown as not saved, and a later one that works clears it', async (t) => {
      const { form, models, key } = await started(t)
      form.answer = answer
      models.choose(key(MODEL.id))
      await settle()
      assert.deepEqual([models.get().failed, models.get().chosen], [true, undefined])
      form.answer = true
      models.choose(key(MODEL.id))
      await settle()
      assert.deepEqual([models.get().failed, models.get().chosen?.id], [false, MODEL.id])
    })
  }
  for (const [part, answer] of [['refused', REFUSED], ['a lost connection', THROWS], ['the chosen provider could not be asked', catalogOf(GROUPS.slice(1), [{ id: MODEL.provider, name: 'FBTEST Provider', message: 'fbtest offline' }])]]) {
    caseTest('GUIDE-MODEL-DT-04', part, 'a model is saved and the catalog read fails (' + part + ') → the guide does not read as if no model were chosen', async (t) => {
      const { models } = await started(t, { saved: SAVED, answers: [answer] })
      assert.equal(saysNoModel(models), false)
    })
  }
  caseTest('GUIDE-MODEL-DT-04', 'control', 'nothing saved and a catalog that was read → no model is chosen', async (t) => {
    assert.equal(saysNoModel((await started(t)).models), true)
  })
  caseTest('GUIDE-MODEL-ST-05', 'read again', 'a failed read after a good one keeps the models; one that works after a failed one shows them', async (t) => {
    const good = catalogOf(GROUPS)
    const { w, models } = await started(t, { saved: SAVED, answers: [REFUSED, good, REFUSED] })
    const again = async () => { for (const { listener } of w.listeners) listener(); await settle() }
    assert.deepEqual(models.get().models.map(({ id }) => id), [])
    await again()
    assert.equal(models.get().chosen?.id, MODEL.id)
    await again()
    assert.deepEqual([models.get().models.length, models.get().chosen?.id], [GROUPS.length, MODEL.id])
  })
  for (const [part, ...answers] of OVERLAPS) {
    caseTest('GUIDE-MODEL-DT-06', part, `two reads overlap, ${part} → an older list never replaces a newer one, a failed read keeps the list there is`, async (t) => {
      const reads = { older: deferred(), newer: deferred() }
      const { w, form, models } = await started(t, { saved: SAVED, answers: [catalogOf(GROUPS), reads.older.promise, reads.newer.promise] })
      for (const _ of Object.keys(reads)) { w.tells(...CATALOG.adapters); await settle() }
      assert.equal(w.calls('catalog').length, 1 + Object.keys(reads).length, 'precondition: a read for each event')
      for (const [which, answer, groups] of answers) {
        reads[which].resolve(answer)
        await settle()
        assert.deepEqual(models.get().models.map(({ id }) => id), groups.flatMap((group) => group.models.map(({ id }) => id)), 'after the ' + which)
      }
      assert.deepEqual(form.writes, [])
    })
  }
  caseTest('GUIDE-MODEL-ST-07', 'stopped', 'DSH says that the list changed and the step stops at once → it listens to nothing and never reads the catalog again', async (t) => {
    const { w, stop } = await started(t, { saved: SAVED })
    const listening = () => [w.listeners.size, ...Object.values(w.forms).map((form) => form.listening())]
    assert.ok(listening().every((count) => count > 0), 'precondition: it listens to DSH and to every form it uses')
    w.tells(...CATALOG.listEdited)
    stop()
    const reads = w.calls('catalog').length
    await w.pass(CATALOG.quietMs)
    assert.deepEqual([listening().every((count) => count === 0), w.calls('catalog').length], [true, reads])
  })
  for (const [part, ok, after] of [['works', true, 'eaten'], ['failed', false, 'out']]) {
    caseTest('GUIDE-MEAL-BVA-08', `${part}, at once`, `the test ${part} at once → the model waits ${CHOICE.holdMs} ms, is ${after} for about ${CHOICE.overMs} ms, then nothing is there`, async (t) => {
      const { w, one, now, seen } = meal(t)
      assert.deepEqual(now(), NOTHING)
      one.hold(KEY)
      one.answer(ok)
      await w.pass(CHOICE.holdMs - step)
      assert.deepEqual(now(), [KEY, HELD])
      await w.pass(step)
      assert.deepEqual(now(), [KEY, after])
      await w.pass(CHOICE.overMs - 3 * step)
      assert.deepEqual(now(), [KEY, after])
      await w.pass(4 * step)
      assert.deepEqual(seen, [[KEY, HELD], [KEY, after], NOTHING])
    })
    caseTest('GUIDE-MEAL-BVA-08', `${part}, later`, `the test ${part} after a long time → the model waits all the while, and then no longer`, async (t) => {
      const { w, one, now } = meal(t)
      one.hold(KEY)
      await w.pass(TIME.attemptMs)
      assert.deepEqual(now(), [KEY, HELD])
      one.answer(ok)
      await w.pass(step)
      assert.deepEqual(now(), [KEY, after])
    })
  }
  caseTest('GUIDE-MEAL-ST-09', 'another one', 'another model comes to the mouth while the first one\'s answer waits → the first one\'s answer does not count, and the second waits its own time', async (t) => {
    const { w, one, now, seen } = meal(t)
    one.hold(KEY)
    one.answer(true)
    await w.pass(CHOICE.holdMs - step)
    one.hold(NEXT)
    await w.pass(CHOICE.holdMs - step)
    assert.deepEqual(now(), [NEXT, HELD])
    one.answer(false)
    await w.pass(step)
    assert.deepEqual([now(), seen], [[NEXT, 'out'], [[KEY, HELD], [NEXT, HELD], [NEXT, 'out']]])
  })
  caseTest('GUIDE-MEAL-ST-09', 'answered twice', 'two answers for one model → the first counts, at its time', async (t) => {
    const { w, one, now } = meal(t)
    one.hold(KEY)
    one.answer(true)
    await w.pass(CHOICE.holdMs - step)
    one.answer(false)
    await w.pass(step)
    assert.deepEqual(now(), [KEY, 'eaten'])
  })
  for (const [part, before] of [['it waits', 0], ['its answer waits', 0], ['it is eaten', CHOICE.holdMs]]) {
    caseTest('GUIDE-MEAL-ST-10', part, `let go of while ${part} → nothing is there at once, and nothing comes later; an answer for nothing does nothing`, async (t) => {
      const { w, one, now, seen } = meal(t)
      one.hold(KEY)
      if (part !== 'it waits') one.answer(true)
      await w.pass(before)
      one.stop()
      assert.deepEqual(now(), NOTHING)
      const count = seen.length
      one.answer(true)
      await w.pass(CATALOG.quietMs)
      assert.deepEqual([now(), seen.length], [NOTHING, count])
    })
  }
}
