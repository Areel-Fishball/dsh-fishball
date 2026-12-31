/**
 * The first page's section of the task sessions' own model, core's setting `taskModel`: what it says of what is saved, what its two menus
 * offer and what a choice writes, and that it and the default model leave each other alone. Techniques: DT (what is saved × the catalog →
 * the buttons and the alert; the saved effort × what the chosen model offers → the write; which of the two models is chosen → Next), EP
 * (how the setting is incomplete; how a model is missing; how a save fails), ST (settings not read → read; refused → saved; broken → mended;
 * none → a model → another → none, saved in DSH's Settings while the page is open).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { STAND_IN } from 'fishball-test-helpers/dsh-primitives'
import { CATALOG, CHOICE, GROUPS, HOOK, LANGS, TASK } from './constants.mjs'
import { firstPage } from './choice.mjs'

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

/** What the section shows: the model, the effort and whether each can be pressed, and the page's alerts. */
const shows = (page) => [page.taskModel.says(), !page.taskModel.button().props.disabled, page.taskEffort.says(), !page.taskEffort.button().props.disabled, page.alerts()]
/** Pressed: the entry of the open menu that is selected, with whether it can be chosen. */
function selected(page) {
  const { guide, taskModel } = page
  return guide.within(taskModel.list()).filter(({ props }) => props[STAND_IN.selected] !== undefined).map((node) => [guide.text(node), !node.props.disabled])
}
/** The default model was not written, and still is what it was. */
function assertDefaultKept(page) { assert.deepEqual([page.writes(), page.model.says()], [[], named(SECOND, NONE)]) }

export function registerTaskCases() {
  for (const lang of LANGS) {
    const { standard } = CHOICE[lang]
    const { follow, gone, effort: unsupported } = TASK[lang]
    const following = [follow, true, standard, false, []]
    for (const [part, task, expected] of [
      ['never saved', undefined, following], ['empty', {}, following], ['no model', { provider: FIRST.id }, following], ['no provider', { model: ONE.id }, following],
      ['an effort alone', { reasoningEffort: HIGH.id }, following],
      ['a model', saved(FIRST, ONE), [named(FIRST, ONE), true, standard, true, []]], ['a model and an effort', saved(FIRST, ONE, HIGH.id), [named(FIRST, ONE), true, HIGH.name, true, []]],
      ['an effort the model does not offer', saved(THIRD, LESS, HIGH.id), [named(THIRD, LESS), true, HIGH.id, true, [unsupported]]],
      ['an effort, the model offers none', saved(SECOND, NONE, HIGH.id), [named(SECOND, NONE), true, HIGH.id, true, [unsupported]]],
    ]) {
      caseTest('GUIDE-TASK-DT-01', `${part}, ${lang}`, `saved: ${part} → "${expected[0]}", the effort "${expected[2]}"${expected[3] ? '' : ', which cannot be pressed'}${expected[4].length ? ', and an alert' : ''}`, async (t) => {
        const page = await firstPage(t, { groups: ALL, model: DEFAULT, task, lang })
        assert.deepEqual(page.guide.byHook(TASK.hook), [page.taskModel.button()])
        assert.deepEqual(shows(page), expected)
      })
    }
    for (const [part, task] of [['the provider is there', GONE], ['the provider is gone', { provider: 'fbtest-nowhere', model: ONE.id }]]) {
      caseTest('GUIDE-TASK-DT-02', `${part}, ${lang}`, `the saved model is not in the catalog (${part}) → its ids and an alert; the menu has it, selected, and it cannot be chosen`, async (t) => {
        const page = await firstPage(t, { groups: ALL, model: DEFAULT, task, lang })
        const ids = CHOICE.named(task.model, task.provider)
        assert.deepEqual([page.taskModel.says(), page.alerts()], [ids, [gone]])
        await page.taskModel.press()
        assert.deepEqual(selected(page), [[ids, false]])
        assert.equal(page.taskModel.lines()[0], follow)
      })
    }
  }
  caseTest('GUIDE-TASK-DT-01', 'a model without efforts', 'saved: a model without efforts, no effort → its name, the effort cannot be pressed, no alert', async (t) => {
    const page = await firstPage(t, { model: DEFAULT, task: saved(SECOND, NONE) })
    const [model, usable, , effort, alerts] = shows(page)
    assert.deepEqual([model, usable, effort, alerts], [named(SECOND, NONE), true, false, []])
  })
  caseTest('GUIDE-TASK-DT-03', 'no models', 'there is no model → neither button can be pressed', async (t) => {
    const page = await firstPage(t, { groups: [] })
    assert.deepEqual([page.taskModel, page.taskEffort].map((one) => Boolean(one.button().props.disabled)), [true, true])
  })
  caseTest('GUIDE-TASK-ST-03', 'settings not read, then read', 'core\'s settings are not read → neither button can be pressed, the default model\'s can; once they are read the saved model is there', async (t) => {
    const page = await firstPage(t, { groups: ALL, model: DEFAULT, task: saved(FIRST, ONE, HIGH.id), read: false })
    assert.deepEqual([page.taskModel, page.taskEffort, page.model].map((one) => Boolean(one.button().props.disabled)), [true, true, false])
    assert.deepEqual(page.alerts(), [])
    await page.reads()
    assert.deepEqual(shows(page), [named(FIRST, ONE), true, HIGH.name, true, []])
  })
  for (const [part, task, chosen] of [['following', undefined, TASK.en.follow], ['a model', saved(FIRST, ONE), ONE.name]]) {
    caseTest('GUIDE-TASK-EP-04', part, `the menu: "${TASK.en.follow}", then the models under their providers; "${chosen}" is selected`, async (t) => {
      const page = await firstPage(t, { groups: ALL, model: DEFAULT, task })
      await page.taskModel.assertOffers(ALL, [TASK.en.follow])
      await page.taskModel.press()
      assert.equal(page.taskModel.list().props[STAND_IN.portal], 'true', 'the card would cut it off')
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
      const page = await firstPage(t, { groups, model: groups === ALL ? DEFAULT : {}, task })
      await page.taskModel.choose(model.name, nth)
      assert.deepEqual([page.taskWrites(), page.writes(), page.taskModel.open()], [[writes(group.id, model.id, effort)], [], false])
      assert.deepEqual([page.taskModel.says(), page.alerts()], [named(group, model), []])
      if (model.reasoning) assert.equal(page.taskEffort.says(), effort ? HIGH.name : CHOICE.en.standard)
    })
  }
  for (const [part, task] of [['a model and an effort', saved(FIRST, ONE, HIGH.id)], ['a missing model', GONE], ['an effort that is not offered', saved(THIRD, LESS, HIGH.id)]]) {
    caseTest('GUIDE-TASK-ST-06', part, `saved: ${part}; "${TASK.en.follow}" → all three are unset in one write, no alert`, async (t) => {
      const page = await firstPage(t, { groups: ALL, model: DEFAULT, task })
      await page.taskModel.choose(TASK.en.follow)
      assert.deepEqual(page.taskWrites(), [FOLLOWS])
      assert.deepEqual(shows(page), [TASK.en.follow, true, CHOICE.en.standard, false, []])
      assertDefaultKept(page)
    })
  }
  for (const lang of LANGS) {
    caseTest('GUIDE-TASK-EP-07', lang, 'the effort\'s menu: its name, the default, the model\'s efforts; one of them writes that field alone, the default unsets it', async (t) => {
      const page = await firstPage(t, { groups: ALL, model: DEFAULT, task: saved(THIRD, BOTH), lang })
      const { effort, standard } = CHOICE[lang]
      await page.taskEffort.press()
      assert.deepEqual([page.taskEffort.lines(), page.taskEffort.selected()], [[[effort], standard, LOW.name, HIGH.name], [standard]])
      await page.taskEffort.pick(LOW.name)
      assert.equal(page.taskEffort.says(), LOW.name)
      await page.taskEffort.press()
      assert.deepEqual(page.taskEffort.selected(), [LOW.name])
      await page.taskEffort.pick(standard)
      assert.deepEqual([page.taskWrites(), page.taskEffort.says(), page.taskEffort.open()], [[[['set', at('reasoningEffort'), LOW.id]], [['unset', at('reasoningEffort')]]], standard, false])
      assertDefaultKept(page)
    })
  }
  for (const [part, task, text, write] of [
    ['another effort', saved(THIRD, LESS, HIGH.id), LOW.name, ['set', at('reasoningEffort'), LOW.id]], ['the default', saved(THIRD, LESS, HIGH.id), CHOICE.en.standard, ['unset', at('reasoningEffort')]],
    ['the default, the model offers none', saved(SECOND, NONE, HIGH.id), CHOICE.en.standard, ['unset', at('reasoningEffort')]],
  ]) {
    caseTest('GUIDE-TASK-ST-08', part, `the saved effort is not offered; ${part} is chosen → that field alone is written and the alert is gone`, async (t) => {
      const page = await firstPage(t, { groups: ALL, model: DEFAULT, task })
      await page.taskEffort.choose(text)
      assert.deepEqual([page.taskWrites(), page.alerts()], [[[write]], []])
    })
  }

  for (const [part, task] of [['following', undefined], ['a model of its own', saved(FIRST, ONE, HIGH.id)]]) {
    caseTest('GUIDE-TASK-EP-09', part, `the default model and its effort are chosen, the task sessions' is ${part} → taskModel is not written and shown as before`, async (t) => {
      const page = await firstPage(t, { groups: ALL, model: DEFAULT, task })
      const before = shows(page)
      await page.model.choose(BOTH.name)
      await page.effort.choose(LOW.name)
      assert.deepEqual([page.writes().length, page.taskWrites(), shows(page)], [2, [], before])
    })
  }
  for (const [part, button, choice] of [['the default model', 'model', BOTH.name], ['its effort', 'effort', HIGH.name], ['the task sessions\' model', 'taskModel', BOTH.name], ['their effort', 'taskEffort', HIGH.name]]) {
    for (const [how, answer] of [['refused', false], ['a lost connection', 'reject']]) {
      caseTest('GUIDE-TASK-ST-10', `${part}, ${how}`, `the save of ${part} fails (${how}) → one alert says so and the button says what is saved; the next one that works clears it`, async (t) => {
        const page = await firstPage(t, { groups: ALL, model: { provider: FIRST.id, model: ONE.id }, task: saved(FIRST, ONE) })
        const before = page[button].says()
        page.guide.world.mutateAnswer = answer
        await page[button].choose(choice)
        assert.deepEqual([page.alerts(), page[button].says()], [[CHOICE.en.failed], before])
        page.guide.world.mutateAnswer = true
        await page[button].choose(choice)
        assert.deepEqual(page.alerts(), [])
        assert.ok(page[button].says().includes(choice))
      })
    }
  }
  for (const lang of LANGS) {
    const { follow } = TASK[lang]
    const { standard } = CHOICE[lang]
    const [none, first, second] = [[follow, true, standard, false, []], [named(FIRST, ONE), true, HIGH.name, true, []], [named(THIRD, BOTH), true, LOW.name, true, []]]
    const [A, B] = [saved(FIRST, ONE, HIGH.id), saved(THIRD, BOTH, LOW.id)]
    for (const [part, from, before, to, after, entry] of [
      ['none to a model', undefined, none, A, first, ONE.name], ['a model to another', A, first, B, second, BOTH.name],
      ['a model to none', A, first, undefined, none, follow], ['a model to an empty setting', A, first, {}, none, follow],
    ]) {
      caseTest('GUIDE-TASK-ST-12', `${part}, ${lang}`, `taskModel goes from ${part} in Settings while the page is open → the page says "${after[0]}", the effort "${after[2]}", and the menu has it selected; the guide writes nothing`, async (t) => {
        const page = await firstPage(t, { groups: ALL, model: DEFAULT, task: from, lang })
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
  for (const [part, model, task, goes] of [['the default alone', DEFAULT, undefined, true], ['both, the task sessions\' is missing', DEFAULT, GONE, true], ['the task sessions\' alone', {}, saved(FIRST, ONE), false]]) {
    caseTest('GUIDE-TASK-DT-11', part, `chosen: ${part} → Next ${goes ? 'goes on' : 'stays and says why'}`, async (t) => {
      const page = await firstPage(t, { groups: ALL, model, task })
      await page.guide.pressHook(HOOK.next)
      assert.equal(page.guide.byHook(TASK.hook).length, goes ? 0 : 1)
      if (!goes) assert.equal(page.alerts().length, 1)
    })
  }
}
