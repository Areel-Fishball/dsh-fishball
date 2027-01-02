/**
 * The model page's second choice, the task sessions' own model, core's setting `taskModel`, which appears once the default model works: what the
 * page says of what is saved, what its menu offers and what a choice writes, and that it and the default model leave each other alone. Techniques: DT
 * (what is saved × the catalog → the button, the effort and the alert; the saved effort × what the chosen model offers → the write; which of the two
 * models is chosen → Next), EP (how the setting is incomplete; how a model is missing; how a save fails), ST (settings not read → read; refused →
 * saved; broken → mended; none → a model → another → none, saved in DSH's Settings while the page is open).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { STAND_IN } from 'fishball-test-helpers/dsh-primitives'
import { CATALOG, CHOICE, GROUPS, HOOK, LANGS, PAGES, TASK } from './constants.mjs'
import { modelPage } from './choice.mjs'

const [HIGH, LOW] = [{ id: 'high', name: 'High' }, { id: 'low', name: 'Low' }]
const [FIRST, SECOND] = GROUPS
/** A model that offers high alone, one without efforts, one with both, one with low alone. */
const [ONE, NONE] = [FIRST.models[0], SECOND.models[0]]
const BOTH = Object.freeze({ id: 'fbtest-both', name: 'FBTEST Both', reasoning: { efforts: [LOW, HIGH] } })
const LESS = Object.freeze({ id: 'fbtest-less', name: 'FBTEST Less', reasoning: { efforts: [LOW] } })
const THIRD = Object.freeze({ id: 'fbtest-third', name: 'FBTEST Third', models: [BOTH, LESS] })
const ALL = Object.freeze([...GROUPS, THIRD])
/** ONE's id at both providers. */
const TWINS = Object.freeze([FIRST, { ...SECOND, models: [ONE] }])
const DEFAULT = Object.freeze({ provider: SECOND.id, model: NONE.id })
const saved = (group, model, reasoningEffort) => ({ provider: group.id, model: model.id, ...(reasoningEffort === undefined ? {} : { reasoningEffort }) })
const at = (field) => `${TASK.field}.${field}`
const writes = (provider, model, effort) => [['set', at('model'), model], ['set', at('provider'), provider], effort === undefined ? ['unset', at('reasoningEffort')] : ['set', at('reasoningEffort'), effort]].sort()
const FOLLOWS = [['unset', at('model')], ['unset', at('provider')], ['unset', at('reasoningEffort')]]
const GONE = Object.freeze({ provider: FIRST.id, model: 'fbtest-gone' })
const named = (group, model) => CHOICE.named(model.name, group.name)

/** What the page shows of it: the model and whether it can be pressed, its efforts, the chosen one, and the page's alerts. */
const shows = (page) => [page.taskModel.says(), !page.taskModel.button().props.disabled, page.taskEffort.names(), page.taskEffort.chosen(), page.alerts()]
/** Pressed: the entry of the open menu that is selected, with whether it can be chosen. */
function selected(page) {
  const { guide, taskModel } = page
  return guide.within(taskModel.list()).filter(({ props }) => props[STAND_IN.selected] !== undefined).map((node) => [guide.text(node), !node.props.disabled])
}
/** The default model was not written, and still is what it was. */
function assertDefaultKept(page) { assert.deepEqual([page.writes(), page.model.says()], [[], named(SECOND, NONE)]) }

const NO_EFFORTS = Object.freeze([])
/** What a page shows whose task sessions have `model` of `group` with `effort`. */
const showing = (group, model, effort, alerts = []) => [named(group, model), true, (model.reasoning?.efforts ?? []).map(({ name }) => name), effort, alerts]

export function registerTaskCases() {
  for (const lang of LANGS) {
    const { title, lead, follow, gone, effort: unsupported } = TASK[lang]
    const following = [follow, true, NO_EFFORTS, undefined, []]
    for (const [part, task, expected] of [
      ['never saved', undefined, following], ['empty', {}, following], ['no model', { provider: FIRST.id }, following], ['no provider', { model: ONE.id }, following],
      ['an effort alone', { reasoningEffort: HIGH.id }, following],
      ['a model', saved(FIRST, ONE), showing(FIRST, ONE)], ['a model and an effort', saved(FIRST, ONE, HIGH.id), showing(FIRST, ONE, HIGH.name)],
      ['a model without efforts', saved(SECOND, NONE), showing(SECOND, NONE)],
      ['an effort the model does not offer', saved(THIRD, LESS, HIGH.id), showing(THIRD, LESS, undefined, [unsupported])],
      ['an effort, the model offers none', saved(SECOND, NONE, HIGH.id), showing(SECOND, NONE, undefined, [unsupported])],
    ]) {
      caseTest('GUIDE-TASK-DT-01', `${part}, ${lang}`, `saved: ${part} → "${title}", "${expected[0]}", ${expected[2].length ? `the efforts ${expected[2]}, chosen: ${expected[3] ?? 'the model\'s own'}` : 'no effort'}${expected[4].length ? ', and one sentence of what is wrong' : ''}`, async (t) => {
        const page = await modelPage(t, { groups: ALL, model: DEFAULT, task, lang })
        assert.deepEqual(page.guide.byHook(TASK.hook), [page.taskModel.button()])
        assert.deepEqual([page.title(), shows(page)], [title, expected])
        if (expected === following) assert.deepEqual(page.line(), ['plain', lead])
      })
    }
    for (const [part, task] of [['the provider is there', GONE], ['the provider is gone', { provider: 'fbtest-nowhere', model: ONE.id }]]) {
      caseTest('GUIDE-TASK-DT-02', `${part}, ${lang}`, `the saved model is not in the catalog (${part}) → its ids and an alert; the menu has it, selected, and it cannot be chosen; it does not swim`, async (t) => {
        const page = await modelPage(t, { groups: ALL, model: DEFAULT, task, lang })
        const ids = CHOICE.named(task.model, task.provider)
        assert.deepEqual([page.taskModel.says(), page.alerts(), page.taskEffort.there()], [ids, [gone], false])
        await page.taskModel.press()
        assert.deepEqual(selected(page), [[ids, false]])
        assert.equal(page.taskModel.lines()[0], follow)
        assert.equal(page.swims().length, ALL.flatMap(({ models }) => models).length)
      })
    }
  }
  for (const [part, options] of [['no models', { groups: [] }], ['no default model', { task: saved(FIRST, ONE) }]]) {
    caseTest('GUIDE-TASK-DT-03', part, `${part} → the task sessions' model is not asked for`, async (t) => {
      const page = await modelPage(t, options)
      assert.deepEqual([page.title(), page.taskModel.there(), page.next()], [CHOICE.en.title, false, false])
    })
  }
  caseTest('GUIDE-TASK-ST-03', 'settings not read, then read', 'core\'s settings are not read → the task sessions\' button cannot be pressed, the default model\'s can; once they are read the saved model is there', async (t) => {
    const page = await modelPage(t, { groups: ALL, model: DEFAULT, task: saved(FIRST, ONE, HIGH.id), read: false })
    assert.deepEqual([page.taskModel, page.model].map((one) => Boolean(one.button().props.disabled)), [true, false])
    assert.deepEqual([page.taskEffort.there(), page.alerts()], [false, []])
    await page.reads()
    assert.deepEqual(shows(page), showing(FIRST, ONE, HIGH.name))
  })
  for (const [part, task, chosen] of [['following', undefined, TASK.en.follow], ['a model', saved(FIRST, ONE), ONE.name]]) {
    caseTest('GUIDE-TASK-EP-04', part, `the menu: "${TASK.en.follow}", then the models under their providers; "${chosen}" is selected`, async (t) => {
      const page = await modelPage(t, { groups: ALL, model: DEFAULT, task })
      await page.taskModel.assertOffers(ALL, [TASK.en.follow])
      await page.taskModel.press()
      assert.equal(page.taskModel.list().props[STAND_IN.portal], 'true', 'the page would cut it off')
      const [[text, usable], ...more] = selected(page)
      assert.deepEqual([text.includes(chosen), usable, more], [true, true, []])
    })
  }

  for (const [part, task, [group, model, nth = 0], effort, groups = ALL] of [
    ['from the default', undefined, [FIRST, ONE]], ['no effort saved', saved(FIRST, ONE), [THIRD, BOTH]],
    ['an effort it offers too', saved(FIRST, ONE, HIGH.id), [THIRD, BOTH], HIGH.id], ['an effort it does not offer', saved(FIRST, ONE, HIGH.id), [THIRD, LESS]],
    ['an effort, it offers none', saved(FIRST, ONE, HIGH.id), [SECOND, NONE]], ['an effort the old one did not offer', saved(THIRD, LESS, HIGH.id), [THIRD, BOTH], HIGH.id],
    ['the same id at another provider', saved(FIRST, ONE), [TWINS[1], ONE, 1], undefined, TWINS], ['from a missing one', GONE, [FIRST, ONE]],
  ]) {
    caseTest('GUIDE-TASK-DT-05', part, `${model.name} is chosen (${part}) → provider, model and ${effort ? 'the saved effort' : 'no effort'} in one write; the alert is gone, the default model untouched`, async (t) => {
      const page = await modelPage(t, { groups, model: groups === ALL ? DEFAULT : saved(FIRST, ONE), task })
      await page.taskModel.choose(model.name, nth)
      assert.deepEqual([page.taskWrites(), page.writes(), page.taskModel.open()], [[writes(group.id, model.id, effort)], [], false])
      assert.deepEqual(shows(page), showing(group, model, effort && HIGH.name))
    })
  }
  for (const [part, task] of [['a model and an effort', saved(FIRST, ONE, HIGH.id)], ['a missing model', GONE], ['an effort that is not offered', saved(THIRD, LESS, HIGH.id)], ['an effort, the model offers none', saved(SECOND, NONE, HIGH.id)]]) {
    caseTest('GUIDE-TASK-ST-06', part, `saved: ${part}; "${TASK.en.follow}" → all three are unset in one write, no alert, and Next goes on`, async (t) => {
      const page = await modelPage(t, { groups: ALL, model: DEFAULT, task })
      await page.taskModel.choose(TASK.en.follow)
      assert.deepEqual([page.taskWrites(), page.next()], [[FOLLOWS], true])
      assert.deepEqual(shows(page), [TASK.en.follow, true, NO_EFFORTS, undefined, []])
      assertDefaultKept(page)
    })
  }
  for (const lang of LANGS) {
    caseTest('GUIDE-TASK-EP-07', lang, 'the task sessions\' effort: a square writes that field alone, pressed again it unsets it', async (t) => {
      const page = await modelPage(t, { groups: ALL, model: DEFAULT, task: saved(THIRD, BOTH), lang })
      const { standard } = CHOICE[lang]
      assert.deepEqual([page.taskEffort.names(), page.taskEffort.filled()], [[LOW.name, HIGH.name], []])
      assert.ok(page.taskEffort.says().includes(standard))
      await page.taskEffort.press(HIGH.name)
      assert.deepEqual([page.taskEffort.chosen(), page.taskEffort.filled()], [HIGH.name, [LOW.name, HIGH.name]])
      await page.taskEffort.press(HIGH.name)
      assert.deepEqual([page.taskEffort.chosen(), page.taskEffort.filled()], [undefined, []])
      assert.deepEqual(page.taskWrites(), [[['set', at('reasoningEffort'), HIGH.id]], [['unset', at('reasoningEffort')]]])
      assertDefaultKept(page)
    })
  }
  caseTest('GUIDE-TASK-ST-08', 'another effort', 'the saved effort is not offered; one that is offered is pressed → that field alone is written and the alert is gone', async (t) => {
    const page = await modelPage(t, { groups: ALL, model: DEFAULT, task: saved(THIRD, LESS, HIGH.id) })
    await page.taskEffort.press(LOW.name)
    assert.deepEqual([page.taskWrites(), page.alerts(), page.taskEffort.chosen()], [[[['set', at('reasoningEffort'), LOW.id]]], [], LOW.name])
  })

  for (const [part, task] of [['following', undefined], ['a model of its own', saved(FIRST, ONE, HIGH.id)]]) {
    caseTest('GUIDE-TASK-EP-09', part, `the default model and its effort are chosen, the task sessions' is ${part} → taskModel is not written and shown as before`, async (t) => {
      const page = await modelPage(t, { groups: ALL, model: DEFAULT, task })
      const before = shows(page)
      await page.model.choose(BOTH.name)
      await page.effort.press(LOW.name)
      await page.rests()
      assert.deepEqual([page.writes().length, page.taskWrites(), shows(page)], [2, [], before])
    })
  }
  for (const [part, button, act] of [
    ['the default model', 'model', (page) => page.model.choose(BOTH.name)], ['its effort', 'effort', (page) => page.effort.press(HIGH.name)],
    ['the task sessions\' model', 'taskModel', (page) => page.taskModel.choose(BOTH.name)], ['their effort', 'taskEffort', (page) => page.taskEffort.press(HIGH.name)],
    ['the task sessions\' model, one that swims', 'taskModel', (page) => page.feed(BOTH.name)],
  ]) {
    const says = (page) => (button.endsWith('ffort') ? page[button].chosen() : page[button].says())
    for (const [how, answer] of [['refused', false], ['a lost connection', 'reject']]) for (const lang of LANGS) {
      caseTest('GUIDE-TASK-ST-10', `${part}, ${how}, ${lang}`, `the save of ${part} fails (${how}) → one sentence says so, nothing waits at the mouth or is tested, and the page shows what is saved; the next one that works clears it`, async (t) => {
        const page = await modelPage(t, { groups: ALL, model: { provider: FIRST.id, model: ONE.id }, task: saved(FIRST, ONE), lang })
        const [before, asked] = [says(page), page.desk.asked.length]
        page.guide.world.mutateAnswer = answer
        await act(page)
        const { hold, sign } = page.guide.scene()
        assert.deepEqual([page.line(), page.alerts(), says(page), hold, sign], [['bad', CHOICE[lang].failed], [CHOICE[lang].failed], before, undefined, undefined])
        await page.rests()
        assert.deepEqual([page.alerts(), page.desk.asked.length], [[CHOICE[lang].failed], asked])
        page.guide.world.mutateAnswer = true
        await act(page)
        await page.rests()
        assert.deepEqual(page.alerts(), [])
        assert.notEqual(says(page), before)
      })
    }
  }
  for (const lang of LANGS) {
    const { follow } = TASK[lang]
    const [none, first, second] = [[follow, true, NO_EFFORTS, undefined, []], showing(FIRST, ONE, HIGH.name), showing(THIRD, BOTH, LOW.name)]
    const [A, B] = [saved(FIRST, ONE, HIGH.id), saved(THIRD, BOTH, LOW.id)]
    for (const [part, from, before, to, after, entry] of [
      ['none to a model', undefined, none, A, first, ONE.name], ['a model to another', A, first, B, second, BOTH.name],
      ['a model to none', A, first, undefined, none, follow], ['a model to an empty setting', A, first, {}, none, follow],
    ]) {
      caseTest('GUIDE-TASK-ST-12', `${part}, ${lang}`, `taskModel goes from ${part} in Settings while the page is open → the page says "${after[0]}", the effort ${after[3] ?? 'none'}, and the menu has it selected; the guide writes nothing`, async (t) => {
        const page = await modelPage(t, { groups: ALL, model: DEFAULT, task: from, lang })
        assert.deepEqual(shows(page), before)
        await page.settingsSave(to)
        assert.deepEqual(shows(page), after)
        await page.taskModel.press()
        const [[text, usable], ...more] = selected(page)
        assert.deepEqual([text.includes(entry), usable, more], [true, true, []])
        await page.taskModel.press()
        await page.guide.pass(CATALOG.quietMs)
        assert.deepEqual([shows(page), page.model.says(), page.guide.world.mutations], [after, named(SECOND, NONE), []])
      })
    }
  }
  for (const [part, model, task, goes] of [['the default alone', DEFAULT, undefined, true], ['both', DEFAULT, saved(FIRST, ONE), true], ['both, the task sessions\' is missing', DEFAULT, GONE, true], ['the task sessions\' alone', {}, saved(FIRST, ONE), false]]) {
    caseTest('GUIDE-TASK-DT-11', part, `chosen: ${part} → Next ${goes ? 'goes on' : 'cannot be pressed'}`, async (t) => {
      const page = await modelPage(t, { groups: ALL, model, task })
      assert.equal(page.next(), goes)
      if (!goes) return
      await page.guide.pressHook(HOOK.next)
      assert.equal(page.guide.one(HOOK.step, PAGES.agents)?.props[HOOK.step], PAGES.agents)
    })
  }
}
