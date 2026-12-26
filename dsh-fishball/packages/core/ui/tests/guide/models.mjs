/** R5: the model step's model: what a choice writes to DSH's default-model form, and a catalog that could not be read. */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { GROUPS, MODEL, catalogOf } from './constants.mjs'
import { settle, snapshotForm } from './form.mjs'
import { guideWorld, ownRealm } from './world.mjs'

const SAVED = Object.freeze({ provider: MODEL.provider, model: MODEL.id, reasoningEffort: 'high' })
const REFUSED = Object.freeze({ ok: false, error: { message: 'fbtest offline' } })
const THROWS = new Error('fbtest offline')

/** The step started on `saved` over a catalog whose reads answer `answers` in turn (the last one again); an Error is thrown. */
async function started(t, { saved = {}, answers = [catalogOf(GROUPS)] } = {}) {
  const w = guideWorld(t)
  const left = [...answers]
  w.remote.models = { catalog: w.method('catalog', 0, () => {
    const answer = left.length > 1 ? left.shift() : left[0]
    if (answer instanceof Error) throw answer
    return answer.ok === false ? answer : { ok: true, value: answer }
  }) }
  const form = w.forms[MODEL.form] = snapshotForm(saved)
  const models = ownRealm(w.kit.createModels(w.ctx))
  t.after(models.start())
  await settle()
  return { w, form, models, key: (id) => models.get().models.find((one) => one.id === id).key }
}
/** An operation as DSH reads it. */
const written = (ops) => ops.map(({ op, path, value }) => [op, path.join('.'), ...(value === undefined ? [] : [value])]).sort()
/** What the page may say from: that no model is chosen is said only of a catalog that was read. */
const saysNoModel = (models) => models.get().ready && models.get().chosen === undefined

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
}
