/**
 * FOLLOWMODEL, the General settings model/effort control: it reads and writes the hosting DSH's default
 * model through DSH's own `agent-default-model` config form (fields provider, model, reasoningEffort),
 * never fishball-core's namespace (whose stale model value, if any, is ignored). It offers no unset/"use
 * DSH default" choice; the stored DSH default always shows. On a model change an effort the new model
 * supports is kept, otherwise the catalog default (or first supported) effort is used, and the effort
 * select is absent when the model advertises no effort. The controls' labels are localized in English
 * and Chinese.
 *
 * What this card and the Task session model card (./task-model.mjs) share is here too, each case over both
 * (MODEL_CARDS): their model selects follow DSH's catalog while the page is open, and an effort is one native
 * select however many levels the model offers.
 *
 * Techniques: EP (DSH default with/without reasoning, stale core model, failed catalog), DT (choice ×
 * written default × effort outcome, no unset option; event × both cards; the order and the outcome of two
 * reads; the saved effort × the levels; read-only), ST (choose model/effort → form mutate → shown; the saved
 * model leaves the list and comes back; a failed first read → repaired; closed → a late answer), BVA (number
 * of levels: 0, 1 and more), EP locale en/zh.
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { deferred } from 'fishball-test-helpers/wait'
import { CARD, CATALOG, CORE, DSH, MARK, MODEL_CARDS, ROUTE, TAB, TABS, WORD } from './constants.mjs'
import { loadSettings, set, settingsPage, settingsWorld, show, textOf, unset } from './page.mjs'

const [GROUP] = CATALOG.groups
const ALPHA = Object.freeze({ provider: GROUP.id, model: GROUP.models[0].id, name: GROUP.models[0].name })
const BETA = Object.freeze({ provider: GROUP.id, model: GROUP.models[1].id, name: GROUP.models[1].name, efforts: GROUP.models[1].reasoning.efforts, defaultEffort: GROUP.models[1].reasoning.defaultEffort })
const NS = DSH.defaultModelNamespace
const selection = (model, reasoningEffort) => ({ provider: model.provider, model: model.model, ...(reasoningEffort === undefined ? {} : { reasoningEffort }) })

const card = (page) => page.card(CARD.model)
const selects = (page) => page.within(card(page), (n) => n.tag === 'select')
const options = (page, select) => page.within(select, (n) => n.tag === 'option')
const optionWith = (page, select, predicate) => options(page, select).find((o) => predicate(textOf(o)))
const modelSelect = (page) => selects(page).find((s) => optionWith(page, s, (t) => t.includes(ALPHA.name) || t.includes(BETA.name))) ?? selects(page)[0]
const selectedText = (page, select) => textOf(options(page, select).find((o) => o.props.value === select.props.value) ?? '')
const effortControl = (page) => page.select(MARK.effort, 'fb.effort')
const pick = async (page, select, predicate) => {
  const option = optionWith(page, select, predicate)
  assert.ok(option, 'no option matching the choice; options: ' + JSON.stringify(options(page, select).map(textOf)))
  select.props.onChange({ target: { value: option.props.value } })
  await page.settled()
}
const pickModel = (page, model) => pick(page, modelSelect(page), (t) => t.includes(model.name))
const writesAllToDefault = (page, where) => {
  const writes = page.writes()
  assert.ok(writes.length > 0, where + ': the control wrote nothing')
  for (const w of writes) assert.equal(w.ns, NS, where + ': wrote outside DSH\'s default-model form: ' + JSON.stringify(w))
  assert.equal(writes.some((w) => w.ns === CORE.namespace), false, where + ': wrote fishball-core\'s namespace')
}

/** What both model cards share: DSH's catalog as a case changes it, and both cards with one choice saved. */
const [ONE, TWO] = GROUP.models
const THREE = Object.freeze({ id: 'm-gamma', name: 'Fbtest Gamma' })
/** Levels in an order that neither their ids nor their names have, and names that no id tells. */
const LEVELS = Object.freeze([['max', 'Utmost'], ['low', 'Light'], ['none', 'Off'], ['high', 'Deep'], ['mini', 'Slight'], ['x-high', 'Deeper'], ['medium', 'Usual']].map(([id, name]) => Object.freeze({ id, name })))
const thinker = (efforts) => Object.freeze({ id: 'm-thinks', name: 'Fbtest Thinker', reasoning: { defaultEffort: efforts[0]?.id, efforts } })
const listOf = (...models) => ({ ok: true, value: { groups: [{ ...GROUP, models }] } })
const FAILS = Object.freeze({ refused: Object.freeze({ ok: false, error: { code: 'models/provider-models-unavailable' } }), 'a lost connection': new Error('fbtest offline') })
/** A catalog whose reads give what `answer` is when they are asked: an answer, an Error (thrown), or a promise of one. */
function scriptedCatalog(answer) {
  const scripted = { answer, async catalog() { const given = await scripted.answer; if (given instanceof Error) throw given; return given } }
  return scripted
}
const bothSaved = (saved, options = {}) => ({ dshDefault: saved, core: { taskModel: saved }, ...options })
/** What can be chosen in both model selects is these models and no other (an option says its model's name), and nothing was written. */
function assertBothOffer(page, models, when) {
  for (const { model: key, first } of MODEL_CARDS) {
    const usable = page.offered(page.select(MARK.model, key)).filter(([, enabled]) => enabled).map(([text]) => text)
    const expected = [...first.model, ...models.map(({ name }) => name)]
    assert.ok(usable.length === expected.length && expected.every((name, at) => usable[at].includes(name)), `${when}, ${key} offers ${show(usable)}, not ${show(expected)}`)
  }
  assert.deepEqual(page.writes(), [], when + ': written')
}
/** Two reads of the catalog under way, over the list BEFORE: which one answers and how, then what both selects offer. */
const [BEFORE, OLDER, NEWER] = [[TWO], [ONE, TWO], [TWO, THREE]]
const OVERLAPS = Object.freeze([
  ['the newer answers first', ['newer', listOf(...NEWER), NEWER], ['older', listOf(...OLDER), NEWER]],
  ['the older answers first', ['older', listOf(...OLDER), OLDER], ['newer', listOf(...NEWER), NEWER]],
  ['the newer is refused after the older', ['older', listOf(...OLDER), OLDER], ['newer', FAILS.refused, OLDER]],
  ['the older is lost after the newer', ['newer', listOf(...NEWER), NEWER], ['older', FAILS['a lost connection'], NEWER]],
  ['both fail', ['newer', FAILS.refused, BEFORE], ['older', FAILS['a lost connection'], BEFORE]],
])

export function registerModelCases() {
  caseTest('SET4-MOD-EP-01', 'read', 'the control reads DSH\'s default model (including reasoning effort), ignoring a stale fishball-core.model value', async (t) => {
    const page = await settingsPage(t, {
      core: { model: { provider: 'legacy-provider', model: 'legacy-model' } },
      dshDefault: selection(BETA, 'high'),
    }, TAB.general)
    const model = modelSelect(page)
    assert.ok(model, 'no model select in the General model card')
    assert.ok(selectedText(page, model).includes(BETA.name), 'model select shows: ' + selectedText(page, model))
    const effort = effortControl(page)
    assert.ok(effort && page.shown(effort), 'the effort select is shown for a reasoning model')
    assert.equal(page.chosen(effort), 'High')
    assert.deepEqual(page.writes(), [], 'reading the control wrote nothing')
    assert.deepEqual(page.defaultModel(), selection(BETA, 'high'), 'the DSH default is untouched by reading')
  })

  caseTest('SET4-MOD-EP-02', 'no reasoning', 'for a DSH default model advertising no reasoning effort, no effort select is shown and no write is made', async (t) => {
    const page = await settingsPage(t, { dshDefault: selection(ALPHA) }, TAB.general)
    assert.ok(selectedText(page, modelSelect(page)).includes(ALPHA.name), 'model select shows the DSH default')
    const effort = effortControl(page)
    assert.ok(effort === undefined || !page.shown(effort), 'an effort select is shown for a model without reasoning')
    assert.deepEqual(page.writes(), [])
  })

  caseTest('SET4-MOD-DT-01', 'model change', 'choosing another model writes the provider/model to DSH\'s default-model form at once (✓ Saved); an unsupported effort is dropped and a reasoning model gets its catalog default effort', async (t) => {
    const page = await settingsPage(t, { dshDefault: selection(BETA, 'high') }, TAB.general)
    // Reasoning model with an effort → model without reasoning: model written, effort removed.
    await pickModel(page, ALPHA)
    assert.ok(await page.until(() => page.defaultModel()?.model === ALPHA.model), 'DSH default model did not become ' + ALPHA.model + ': ' + JSON.stringify(page.defaultModel()))
    assert.equal(page.defaultModel().provider, ALPHA.provider)
    assert.equal('reasoningEffort' in page.defaultModel(), false, 'the removed model\'s effort must not remain: ' + JSON.stringify(page.defaultModel()))
    writesAllToDefault(page, 'model change')
    assert.ok(page.saved(card(page)), 'no ✓ Saved in the model card')
    assert.equal(page.control(card(page), MARK.save), undefined, 'a Save footer on an immediate control')
    assert.equal(page.coreValue().model, undefined, 'the stale fishball-core.model was written')

    // Back to the reasoning model: provider/model written and a supported effort chosen (catalog default or first supported).
    await pickModel(page, BETA)
    assert.ok(await page.until(() => page.defaultModel()?.model === BETA.model), 'DSH default model did not become ' + BETA.model + ': ' + JSON.stringify(page.defaultModel()))
    assert.equal(page.defaultModel().provider, BETA.provider)
    assert.ok(BETA.efforts.some((e) => e.id === page.defaultModel().reasoningEffort), 'effort must be one the model supports: ' + JSON.stringify(page.defaultModel()))
    writesAllToDefault(page, 'model change back')
  })

  caseTest('SET4-MOD-DT-02', 'effort change', 'choosing a reasoning effort writes only DSH\'s default reasoningEffort, keeping provider and model', async (t) => {
    const page = await settingsPage(t, { dshDefault: selection(BETA, 'high') }, TAB.general)
    await page.choose(effortControl(page), BETA.efforts.find((e) => e.id === 'low').name)
    assert.ok(await page.until(() => page.defaultModel()?.reasoningEffort === 'low'), 'DSH default effort did not become low: ' + JSON.stringify(page.defaultModel()))
    assert.deepEqual({ provider: page.defaultModel().provider, model: page.defaultModel().model }, { provider: BETA.provider, model: BETA.model })
    writesAllToDefault(page, 'effort change')
    assert.ok(page.saved(card(page)), 'no ✓ Saved in the model card')
  })

  caseTest('SET4-MOD-DT-03', 'no unset option', 'the model picker offers only catalog models: no unset/"use DSH default" choice and no empty value', async (t) => {
    const page = await settingsPage(t, { dshDefault: selection(BETA, 'high') }, TAB.general)
    const model = modelSelect(page)
    const all = options(page, model)
    assert.equal(all.length, GROUP.models.length, 'one option per catalog model: ' + JSON.stringify(all.map(textOf)))
    for (const option of all) {
      const text = textOf(option)
      assert.ok(option.props.value !== undefined && String(option.props.value).length > 0, 'an option has an empty value: ' + JSON.stringify(option.props))
      assert.doesNotMatch(text, /unset|use dsh|this dsh|default model/i, 'a use-default/unset choice is offered: ' + text)
      assert.equal(option.props.disabled === true, false, 'model option disabled: ' + text)
    }
    assert.ok(all.some((o) => textOf(o).includes(ALPHA.name)) && all.some((o) => textOf(o).includes(BETA.name)), 'catalog models are listed')
    assert.ok(selectedText(page, model).includes(BETA.name), 'the stored DSH default is selected')
  })

  caseTest('SET4-MOD-EP-05', 'nothing chosen', 'with a blank DSH default the picker says so instead of showing the first model as chosen, and a model can be chosen', async (t) => {
    // fishball-desktop ships the default blank. A browser draws a select's first option when no option has its value.
    const page = await settingsPage(t, { dshDefault: { provider: '', model: '' } }, TAB.general)
    const model = modelSelect(page)
    const [first, ...models] = options(page, model)
    assert.equal(first.props.value, model.props.value, 'the shown option is not the select\'s value: ' + textOf(first))
    assert.equal(first.props.disabled, true, '"nothing chosen" can be chosen')
    assert.match(textOf(first), /not set/i)
    assert.equal(models.length, GROUP.models.length, 'every catalog model is still offered')
    await pickModel(page, ALPHA)
    assert.ok(await page.until(() => page.defaultModel()?.model === ALPHA.model), 'DSH default model did not become ' + ALPHA.model + ': ' + JSON.stringify(page.defaultModel()))
    assert.equal(options(page, modelSelect(page)).length, GROUP.models.length, 'the entry stays after a choice')
  })

  caseTest('SET4-MOD-EP-03', 'catalog refused', 'a failed model catalog read leaves DSH\'s default selection intact and writes nothing', async (t) => {
    let requested = false
    const remoteModels = { async catalog() {
      requested = true
      return { ok: false, error: { code: 'models/provider-models-unavailable' } }
    } }
    const page = await settingsPage(t, { dshDefault: selection(BETA, 'high'), remoteModels }, TAB.general)
    assert.ok(requested, 'the page did not try to read the model catalog')
    assert.ok(card(page), 'the model card is missing')
    assert.deepEqual(page.defaultModel(), selection(BETA, 'high'), 'the DSH default was changed without a catalog')
    assert.deepEqual(page.writes(), [])
  })

  for (const lang of ['en', 'zh']) {
    caseTest('SET4-MOD-EP-04', lang, 'the model and effort controls render localized labels and the stored DSH default in ' + lang, async (t) => {
      const page = await settingsPage(t, { lang, dshDefault: selection(BETA, 'high') }, TAB.general)
      const node = card(page)
      assert.ok(selectedText(page, modelSelect(page)).includes(BETA.name), 'model name shown')
      assert.ok(effortControl(page) && page.shown(effortControl(page)), 'effort control shown')
      const labels = page.within(node, (n) => n.tag === 'label').map((n) => textOf(n).trim()).filter(Boolean)
      assert.ok(labels.length > 0, 'no localizable labels in the model card')
      assert.equal(labels.includes(''), false)
      assert.ok(page.offered(effortControl(page)).some(([name, enabled]) => name === 'High' && enabled), 'the High effort choice is offered')
      const text = textOf(node)
      if (lang === 'zh') {
        assert.match(labels.join(' '), /[\u4e00-\u9fff]/, 'Chinese labels must be translated: ' + JSON.stringify(labels))
        assert.match(text, /[\u4e00-\u9fff]/, 'Chinese model card copy must be translated')
      }
      assert.equal(text.includes('This DSH\'s default model'), false, 'the retired unset copy is still shown')
    })
  }
  caseTest('SET4-MOD-EP-04', 'en/zh differ', 'the model card labels and copy differ between English and Chinese', async (t) => {
    const [en, zh] = await Promise.all([
      settingsPage(t, { lang: 'en', dshDefault: selection(BETA, 'high') }, TAB.general),
      settingsPage(t, { lang: 'zh', dshDefault: selection(BETA, 'high') }, TAB.general),
    ])
    const labelsOf = (page) => page.within(card(page), (n) => n.tag === 'label').map((n) => textOf(n).trim()).filter(Boolean)
    const [enLabels, zhLabels] = [labelsOf(en), labelsOf(zh)]
    assert.notDeepEqual(enLabels, zhLabels, 'the English and Chinese labels are identical: ' + JSON.stringify(enLabels))
    assert.notEqual(textOf(card(en)), textOf(card(zh)), 'the English and Chinese card copy are identical')
  })

  // ---- both model cards: the model list while the page is open
  for (const event of DSH.catalogEvents) {
    caseTest('SET4-MOD-DT-04', event[0], `${event[0]} while the page is open → both model selects offer the added model and no longer the removed one; the saved choice is not written`, async (t) => {
      const catalog = scriptedCatalog(listOf(ONE, TWO))
      const page = await settingsPage(t, bothSaved(selection(BETA, 'high'), { remoteModels: catalog }), TAB.general)
      assertBothOffer(page, [ONE, TWO], 'opened')
      catalog.answer = listOf(TWO, THREE)
      await page.tells(event)
      assertBothOffer(page, [TWO, THREE], event[0])
    })
  }
  caseTest('SET4-MOD-ST-01', 'the saved model leaves the list and comes back', 'it stays shown as chosen, as an option that cannot be chosen, and nothing is written; back in the list it can be chosen, with its saved effort', async (t) => {
    const catalog = scriptedCatalog(listOf(ONE, TWO))
    const page = await settingsPage(t, bothSaved(selection(BETA, 'high'), { remoteModels: catalog }), TAB.general)
    catalog.answer = listOf(ONE)
    await page.tells()
    assertBothOffer(page, [ONE], 'gone')
    for (const { model: key } of MODEL_CARDS) {
      const select = page.select(MARK.model, key)
      const [[text, enabled], ...more] = page.offered(select).filter(([, usable]) => !usable)
      assert.deepEqual([page.chosen(select), enabled, more], [text, false, []], key)
      assert.ok(text.includes(BETA.model), key + ' shows ' + text)
    }
    catalog.answer = listOf(ONE, TWO)
    await page.tells()
    assertBothOffer(page, [ONE, TWO], 'back')
    for (const { model, effort } of MODEL_CARDS) {
      assert.ok(page.chosen(page.select(MARK.model, model)).includes(BETA.name), model)
      assert.equal(page.chosen(page.select(MARK.effort, effort)), 'High', effort)
    }
  })
  for (const [part, ...answers] of OVERLAPS) {
    caseTest('SET4-MOD-DT-05', part, `two reads overlap, ${part} → an older list never replaces a newer one, a failed read keeps the list that is shown`, async (t) => {
      const catalog = scriptedCatalog(listOf(...BEFORE))
      const page = await settingsPage(t, bothSaved(selection(BETA, 'high'), { remoteModels: catalog }), TAB.general)
      const reads = { older: deferred(), newer: deferred() }
      for (const { promise } of Object.values(reads)) { catalog.answer = promise; await page.tells() }
      assertBothOffer(page, BEFORE, 'nothing answered')
      for (const [which, answer, offered] of answers) {
        reads[which].resolve(answer)
        await page.settled()
        assertBothOffer(page, offered, 'after the ' + which)
      }
    })
  }
  for (const [how, answer] of Object.entries(FAILS)) {
    caseTest('SET4-MOD-ST-02', how, `the first read fails (${how}) → both cards say Unavailable; a later event with a good answer → both offer the models and no longer say it`, async (t) => {
      const catalog = scriptedCatalog(answer)
      const page = await settingsPage(t, bothSaved(selection(BETA, 'high'), { remoteModels: catalog }), TAB.general)
      const unavailable = () => MODEL_CARDS.map((one) => textOf(page.card(one.card)).includes(WORD.unavailable))
      assert.deepEqual(unavailable(), [true, true])
      catalog.answer = listOf(ONE, TWO)
      await page.tells()
      assert.deepEqual(unavailable(), [false, false])
      assertBothOffer(page, [ONE, TWO], 'repaired')
    })
  }
  for (const [how, answer] of [['a list', listOf(THREE)], ...Object.entries(FAILS)]) {
    caseTest('SET4-MOD-ST-03', how, `the page closes while the catalog is read, and the answer comes late (${how}) → the page's listeners are gone, no state changes, nothing is thrown`, async (t) => {
      const late = deferred()
      const page = await loadSettings(t, settingsWorld(bothSaved(selection(BETA, 'high'), { remoteModels: scriptedCatalog(late.promise) })))
      const { world } = page
      const closed = page.listening()
      await page.openPlugin()
      await page.selectTab(TAB.general)
      for (const [event] of DSH.catalogEvents) assert.ok(page.listening().includes(event), 'the open page does not hear ' + event)
      await page.tells()
      await page.closeConfig()
      assert.deepEqual(page.listening(), closed)
      const before = [world.staleUpdates, [...world.console], [...world.errors]]
      late.resolve(answer)
      await page.settled()
      assert.deepEqual([[world.staleUpdates, world.console, world.errors], page.writes()], [before, []])
    })
  }

  // ---- both model cards: the effort select
  for (const count of [1, 3, 5, LEVELS.length]) {
    caseTest('SET4-MOD-BVA-01', 'levels: ' + count, `the saved model offers ${count} of them → one native select in the model select's look, named by its row's label, with DSH's level names in DSH's order`, async (t) => {
      const levels = LEVELS.slice(0, count)
      const model = thinker(levels)
      const saved = { provider: GROUP.id, model: model.id, reasoningEffort: levels.at(-1).id }
      const page = await settingsPage(t, bothSaved(saved, { remoteModels: scriptedCatalog(listOf(ONE, model)) }), TAB.general)
      for (const { card: name, model: modelKey, effort, first } of MODEL_CARDS) {
        const card = page.card(name)
        const [select, ...more] = page.within(card, (n) => n.props[MARK.effort] !== undefined)
        assert.deepEqual([select?.tag, select?.props[MARK.effort], more], ['select', effort, []], name)
        assert.equal(select.props.className, page.select(MARK.model, modelKey).props.className, name + ': another look')
        const named = page.within(card, (n) => n.tag === 'label' && n.props.htmlFor === select.props.id)
        assert.deepEqual([Boolean(select.props.id), named.map(textOf)], [true, [WORD.label.effort]], name)
        assert.deepEqual(page.offered(select), [...first.effort, ...levels.map((level) => level.name)].map((text) => [text, true]), name)
        assert.equal(page.chosen(select), levels.at(-1).name, name)
      }
    })
  }
  for (const [part, model] of [['no levels are named', ONE], ['the list of levels is empty', thinker([])]]) {
    caseTest('SET4-MOD-EP-06', part, `the saved model offers no levels (${part}) → neither card has an effort row`, async (t) => {
      const page = await settingsPage(t, bothSaved({ provider: GROUP.id, model: model.id }, { remoteModels: scriptedCatalog(listOf(model)) }), TAB.general)
      for (const { card: name, model: key } of MODEL_CARDS) {
        assert.ok(page.chosen(page.select(MARK.model, key)).includes(model.name), name)
        assert.deepEqual(page.within(page.card(name), (n) => n.props[MARK.effort] !== undefined || (n.tag === 'label' && textOf(n) === WORD.label.effort)), [], name)
      }
    })
  }
  for (const [part, effort] of [['none', undefined], ['one the model does not offer', 'no-such-effort']]) {
    caseTest('SET4-MOD-DT-06', part, `the DSH default model's saved effort is ${part} → "Not set" is shown first, as chosen, and cannot be chosen; a level that is chosen is saved and "Not set" is gone`, async (t) => {
      const page = await settingsPage(t, { dshDefault: selection(BETA, effort) }, TAB.general)
      const levels = BETA.efforts.map(({ name }) => [name, true])
      assert.deepEqual([page.offered(effortControl(page)), page.chosen(effortControl(page)), page.writes()], [[[WORD.notSet, false], ...levels], WORD.notSet, []])
      await page.choose(effortControl(page), 'High')
      assert.deepEqual(page.defaultModel(), selection(BETA, 'high'))
      assert.deepEqual([page.offered(effortControl(page)), page.chosen(effortControl(page))], [levels, 'High'])
    })
  }
  for (const { card: name, effort, ns } of MODEL_CARDS) {
    caseTest('SET4-MOD-DT-07', name, `${ns} can only be read → the effort select of ${name} is disabled; before, it is not`, async (t) => {
      const page = await settingsPage(t, bothSaved(selection(BETA, 'high')), TAB.general)
      const disabled = () => Boolean(page.select(MARK.effort, effort).props.disabled)
      assert.equal(disabled(), false)
      page.world.serve(ns, page.world.valueOf(ns), { writable: false })
      await page.settled()
      assert.equal(disabled(), true)
    })
  }
  const [DEFAULT_CARD, TASK_CARD] = MODEL_CARDS
  for (const [part, { effort, ns, path }, text, saves] of [
    ['DSH default model, a level', DEFAULT_CARD, 'Low', 'low'], ['Task session model, a level', TASK_CARD, 'Low', 'low'],
    ['Task session model, the model\'s default', TASK_CARD, WORD.modelDefault, undefined],
  ]) {
    caseTest('SET4-MOD-DT-08', part, `"${text}" is chosen → one write to ${ns}, at once: the same provider and model, and the effort ${saves === undefined ? 'unset' : 'set'}`, async (t) => {
      const page = await settingsPage(t, bothSaved(selection(BETA, 'high')), TAB.general)
      await page.choose(page.select(MARK.effort, effort), text)
      const at = (field) => [...path, field]
      assert.deepEqual(page.writes(), [{ ns, ops: [set(at('provider'), BETA.provider), set(at('model'), BETA.model), saves === undefined ? unset(at('reasoningEffort')) : set(at('reasoningEffort'), saves)] }])
    })
  }
  caseTest('SET4-MOD-EP-07', 'no segmented control', 'with an effort in both model cards no tab of the page draws DSH\'s segmented control', async (t) => {
    const page = await settingsPage(t, bothSaved(selection(BETA, 'high')))
    for (const { id } of TABS) {
      await page.selectTab(id)
      assert.deepEqual(page.byAttr(MARK.primitive, MARK.segmented), [], id)
    }
  })
  // The line's texts are core/ui/tests/external-agents.test.mjs.
  for (const [lang, label, none, button] of [['zh', '外部智能体', '未安装', '安装 DSH-NTR'], ['en', 'External Agents', 'Not Installed', 'Install DSH-NTR']]) {
    caseTest('SET4-MOD-AGENTS-ST-01', lang, 'the model card has the external agents\' line; its button asks core once, and the agents that came can be chosen in both model lists without leaving the page', async (t) => {
      const agents = { id: 'fishball-agents', name: 'FBTEST agents', models: [{ id: 'codex', name: 'Codex' }] }
      let there = false
      const page = await settingsPage(t, {
        lang,
        remoteModels: { async catalog() { return { ok: true, value: there ? { ...CATALOG, groups: [...CATALOG.groups, agents] } : CATALOG } } },
      }, TAB.general)
      page.world.answers[ROUTE.ownAgents.install] = () => { there = true; return { status: ROUTE.ok, json: { ok: true, state: 'ready', version: '0.9.2', agents: [{ agent: 'codex', name: 'Codex' }] } } }
      const line = () => page.within(card(page), (n) => n.props?.[MARK.agents] !== undefined)[0]
      const press = () => page.within(card(page), (n) => n.props?.[MARK.agentsInstall] !== undefined)[0]
      const listed = () => [CARD.model, 'fb.card.taskModel'].flatMap((id) => page.within(page.card(id), (n) => n.tag === 'select')).filter((s) => options(page, s).some((o) => textOf(o).includes('Codex'))).length
      for (const words of [label, none]) assert.ok(textOf(line()).includes(words), textOf(line()))
      assert.equal(textOf(press()).trim(), button)
      assert.equal(listed(), 0)
      await page.press(press())
      await page.tells(['llm/adapters-updated'])
      assert.equal(page.posts(ROUTE.ownAgents.install).length, 1)
      assert.ok(textOf(line()).includes('Codex'), textOf(line()))
      assert.equal(press(), undefined)
      assert.equal(listed(), 2)
    })
  }
}
