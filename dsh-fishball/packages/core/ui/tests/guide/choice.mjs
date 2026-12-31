/**
 * The first page: its words and its two sections, and the section of the default model, whose model and reasoning effort are buttons that
 * open DSH's Menu (drawn by dsh-test-support's stand-in); the section of the task sessions' model is ./tasks.mjs. Techniques: DT (the catalog × what is saved → what the buttons say and whether they can be
 * pressed), ST (closed → open → closed by a choice, the button or the menu itself), EP (another model, the same model id at another provider, the chosen one;
 * an effort, the default), and for both sections, while the page is open: DT (the event × a model added and one taken out), ST (the chosen
 * models leave the list and come back).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { STAND_IN } from 'fishball-test-helpers/dsh-primitives'
import { CATALOG, CHOICE, GROUPS, LANGS, MODEL, SETTING, TASK, TIME, catalogOf } from './constants.mjs'
import { guidePage } from './page.mjs'

const [FIRST, SECOND] = GROUPS
const [WITH, WITHOUT] = [FIRST.models[0], SECOND.models[0]]
const EFFORT = WITH.reasoning.efforts[0]
const CHOSEN = Object.freeze({ provider: FIRST.id, model: WITH.id })
/** The same model id at both providers. */
const TWINS = Object.freeze([FIRST, { ...SECOND, models: [WITH] }])

/** The menu button named `label` and the menu it opens. */
export function menuButton(guide, label = CHOICE.en.model) {
  const find = () => guide.nodes().find(({ tag, props }) => tag === 'button' && props['aria-haspopup'] === 'menu' && props['aria-label'] === label)
  const button = () => { const found = find(); assert.ok(found !== undefined, `no button "${label}" that opens a menu`); return found }
  const menus = () => guide.nodes().filter(({ props }) => props.role === 'menu')
  const list = () => { const [menu, ...more] = menus(); assert.ok(menu !== undefined && more.length === 0, 'not one open menu'); return menu }
  const items = () => guide.within(list()).filter(({ props }) => props.role === 'menuitem')
  return {
    button, list,
    says: () => guide.text(button()),
    /** Whether the menu is open, by the button and by the page, which must agree. */
    open() { const open = String(button().props['aria-expanded']) === 'true'; assert.equal(menus().length > 0, open, 'aria-expanded is wrong'); return open },
    press: async () => { assert.ok(!button().props.disabled, `"${label}" cannot be pressed`); await guide.press(button()); await guide.settle() },
    /** The open menu's lines: a label as `[text]`, an item as its text. */
    lines: () => guide.within(list()).filter(({ props }) => props.role === 'presentation' || props.role === 'menuitem').map((node) => (node.props.role === 'menuitem' ? guide.text(node) : [guide.text(node)])),
    selected: () => items().filter(({ props }) => props[STAND_IN.selected] !== undefined).map((node) => guide.text(node)),
    /** Presses the item number `at` that has `text` in it. */
    async pick(text, at = 0) { const item = items().filter((node) => guide.text(node).includes(text))[at]; assert.ok(item !== undefined, 'not offered: ' + text); await guide.press(item); await guide.settle() },
    async choose(text, at) { await this.press(); await this.pick(text, at) },
    /** The menu has the lines `lead`, then each group's models under the group's name, and nothing else; for no groups there is nothing to choose. */
    async assertOffers(groups, lead = []) {
      if (button().props.disabled) return assert.deepEqual(groups, [], 'nothing can be chosen')
      await this.press()
      const [lines, expected] = [this.lines(), [...lead, ...groups.flatMap(({ name, models }) => [[name], ...models.map((model) => model.name)])]]
      assert.equal(lines.length, expected.length, JSON.stringify(lines))
      for (const [at, line] of expected.entries()) {
        if (Array.isArray(line)) assert.deepEqual(lines[at], line)
        else assert.ok(typeof lines[at] === 'string' && lines[at].includes(line), `${JSON.stringify(lines)} does not have ${line} at ${at}`)
      }
      await this.press()
    },
  }
}

/** The page's alerts that say something. */
export const alerts = (guide) => guide.nodes().filter(({ props }) => props.role === 'alert').map((node) => guide.text(node).trim()).filter((text) => text !== '')
/** The part of the page that is named `name`: what is in it. */
function sectionOf(guide, name) {
  const found = guide.nodes().filter(({ tag, props }) => tag !== 'button' && props['aria-label'] === name)
  assert.equal(found.length, 1, `sections named "${name}"`)
  return found[0]
}
/** The menu buttons of both sections, each with its `section`: `model`, `effort` of the default model, `taskModel`, `taskEffort`. */
const buttonsOf = (guide, lang) => ({
  model: menuButton(guide, CHOICE[lang].model), effort: menuButton(guide, CHOICE.effortOf(CHOICE[lang].model, lang)), section: () => sectionOf(guide, CHOICE[lang].model),
  taskModel: menuButton(guide, TASK[lang].model), taskEffort: menuButton(guide, CHOICE.effortOf(TASK[lang].model, lang)), taskSection: () => sectionOf(guide, TASK[lang].model),
})
/**
 * The guide's first page. `task` is the saved setting taskModel, undefined for none; `read: false` leaves core's settings unread, until
 * `reads()`. `settingsSave(next)` is taskModel saved as `next` in DSH's Settings, outside the guide, undefined for none. `writes` is what was written to DSH's default model, `taskWrites` to core's settings, each write as its sorted operations.
 */
export async function firstPage(t, { groups = GROUPS, model = {}, task, read = true, lang = 'en', catalog = { ok: true, value: catalogOf(groups) } } = {}) {
  const core = (own) => ({ [SETTING.done]: false, ...(own === undefined ? {} : { [TASK.field]: own }) })
  const guide = await guidePage(t, { saved: read ? core(task) : undefined, model, lang, catalog, virtual: true })
  await guide.open({ explicit: !read })
  const written = (form) => guide.world.mutations.filter(({ ns }) => ns === form).map(({ ops }) => ops.map(({ op, path, value }) => [op, path.join('.'), ...(value === undefined ? [] : [value])]).sort())
  const settingsSave = async (next) => { guide.saves(core(next)); await guide.settle() }
  return { guide, writes: () => written(MODEL.form), taskWrites: () => written(SETTING.form), settingsSave, reads: () => settingsSave(task), alerts: () => alerts(guide), ...buttonsOf(guide, lang) }
}
/** The first page over a catalog that can change while it is open: `changes(groups, event)` is the new list, and then what DSH says of it. */
async function changingPage(t, options) {
  let now = GROUPS
  const page = await firstPage(t, { ...options, catalog: () => ({ ok: true, value: catalogOf(now) }) })
  const { guide } = page
  return { ...page, async changes(groups, [event, ...args] = CATALOG.listEdited) { now = groups; guide.world.emitRemote(event, ...args); await guide.pass(TIME.laterMs) } }
}
/** Both sections' menus have the models of `groups` and no other, and nothing was saved. */
async function assertBothOffer({ guide, model, taskModel }, groups) {
  await model.assertOffers(groups)
  await taskModel.assertOffers(groups, [TASK.en.follow])
  assert.deepEqual(guide.world.mutations, [])
}
const saves = (provider, model) => [['set', 'model', model], ['set', 'provider', provider], ['unset', 'reasoningEffort']]

export function registerChoiceCases() {
  for (const lang of LANGS) {
    const words = CHOICE[lang]
    for (const [part, options, says, effort] of [
      ['no provider', { groups: [] }, words.empty, false], ['a provider without models', { groups: [{ ...FIRST, models: [] }] }, words.empty, false],
      ['one model, none chosen', { groups: [FIRST] }, words.none, false], ['a model without efforts', { model: { provider: SECOND.id, model: WITHOUT.id } }, CHOICE.named(WITHOUT.name, SECOND.name), false],
      ['a model with efforts', { model: CHOSEN }, CHOICE.named(WITH.name, FIRST.name), words.standard], ['an effort', { model: { ...CHOSEN, reasoningEffort: EFFORT.id } }, CHOICE.named(WITH.name, FIRST.name), EFFORT.name],
    ]) {
      caseTest('GUIDE-CHOICE-DT-01', `${part}, ${lang}`, `${part} → the model button says "${says}"${says === words.empty ? ' and cannot be pressed' : ''}; the effort ${effort ? `is "${effort}"` : 'cannot be pressed'}`, async (t) => {
        const page = await firstPage(t, { ...options, lang })
        assert.deepEqual(page.guide.nodes().filter(({ tag }) => tag === 'select'), [], 'a native select')
        for (const one of [page.model, page.effort]) assert.deepEqual([one.button().props.type, one.open()], ['button', false])
        assert.deepEqual(page.guide.byHook(CHOICE.hook), [page.model.button()])
        assert.deepEqual([page.model.says(), Boolean(page.model.button().props.disabled), Boolean(page.effort.button().props.disabled)], [says, says === words.empty, !effort])
        if (effort) assert.equal(page.effort.says(), effort)
      })
    }
    caseTest('GUIDE-CHOICE-DT-02', 'words, ' + lang, 'the page has its title and lead and two sections, each with its name, what it is for, and the two buttons; no tooltip and no other button', async (t) => {
      const page = await firstPage(t, { model: CHOSEN, lang })
      const { guide } = page
      assert.equal(guide.text(guide.nodes().find(({ tag }) => tag === 'h2')), words.title)
      assert.ok(guide.text().includes(words.lead), 'no lead')
      assert.deepEqual(guide.nodes().filter(({ props }) => props[STAND_IN.tooltip] !== undefined || props.role === 'tooltip'), [])
      for (const [section, { model, about }, buttons] of [[page.section(), words, [page.model, page.effort]], [page.taskSection(), TASK[lang], [page.taskModel, page.taskEffort]]]) {
        const said = guide.text(section)
        for (const text of [model, about]) assert.ok(said.includes(text), `${said} does not say ${text}`)
        assert.deepEqual(guide.within(section).filter(({ tag }) => tag === 'button'), buttons.map((one) => one.button()))
      }
    })
    caseTest('GUIDE-CHOICE-EP-03', 'effort, ' + lang, 'the effort\'s menu: its name, the default, the model\'s efforts; one of them is saved, the default unsets it', async (t) => {
      const { effort, writes } = await firstPage(t, { model: CHOSEN, lang })
      await effort.press()
      assert.deepEqual([effort.lines(), effort.selected()], [[[words.effort], words.standard, EFFORT.name], [words.standard]])
      await effort.pick(EFFORT.name)
      assert.deepEqual([writes(), effort.open(), effort.says()], [[[['set', 'reasoningEffort', EFFORT.id]]], false, EFFORT.name])
      await effort.press()
      assert.deepEqual(effort.selected(), [EFFORT.name])
      await effort.pick(words.standard)
      assert.deepEqual([writes().slice(1), effort.says()], [[[['unset', 'reasoningEffort']]], words.standard])
    })
  }
  caseTest('GUIDE-CHOICE-DT-01', 'not read', 'the catalog could not be read → the page does not say that a provider is missing', async (t) => {
    const { model } = await firstPage(t, { model: CHOSEN, catalog: { ok: false, error: { message: 'fbtest offline' } } })
    assert.notEqual(model.says(), CHOICE.en.empty)
  })
  caseTest('GUIDE-CHOICE-ST-04', 'open, closed', 'the menu lists the models under their providers, the chosen one selected; the button or the menu itself (Escape) closes it, nothing is saved', async (t) => {
    const { guide, model, writes } = await firstPage(t, { model: CHOSEN })
    await model.assertOffers(GROUPS)
    for (const close of [() => model.press(), async () => { model.list().props.onKeyDown({ key: 'Escape' }); await guide.settle() }]) {
      await model.press()
      assert.equal(model.open(), true)
      assert.equal(model.list().props[STAND_IN.portal], 'true', 'the card would cut it off')
      assert.equal(model.selected().length, 1)
      assert.ok(model.selected()[0].includes(WITH.name))
      await close()
      assert.equal(model.open(), false)
    }
    assert.deepEqual(writes(), [])
  })
  for (const [part, groups, saved, text, at, expected] of [
    ['the first one', GROUPS, {}, WITH.name, 0, saves(FIRST.id, WITH.id)],
    ['another provider\'s model', GROUPS, { ...CHOSEN, reasoningEffort: EFFORT.id }, WITHOUT.name, 0, saves(SECOND.id, WITHOUT.id)],
    ['the same id at another provider', TWINS, { ...CHOSEN, reasoningEffort: EFFORT.id }, WITH.name, 1, saves(SECOND.id, WITH.id)],
    ['the chosen one again', TWINS, { ...CHOSEN, reasoningEffort: EFFORT.id }, WITH.name, 0, undefined],
  ]) {
    caseTest('GUIDE-CHOICE-EP-05', part, `${part} is chosen → ${expected ? 'provider and model are saved in one write and the effort is cleared' : 'nothing is saved, the effort stays'}; the menu is closed`, async (t) => {
      const { model, effort, writes } = await firstPage(t, { groups, model: saved })
      await model.choose(text, at)
      assert.deepEqual([writes(), model.open()], [expected ? [expected] : [], false])
      const [provider, id] = expected ? [expected[1][2], expected[0][2]] : [FIRST.id, WITH.id]
      const group = groups.find((one) => one.id === provider)
      const chosen = group.models.find((one) => one.id === id)
      assert.equal(model.says(), CHOICE.named(chosen.name, group.name))
      if (chosen === WITH) assert.equal(effort.says(), expected ? CHOICE.en.standard : EFFORT.name)
      await model.press()
      assert.equal(model.selected().length, 1, 'one model is selected')
    })
  }
  /** Both providers are there already: the first gets one more model, the second's only one is replaced. */
  const [ADDED, OTHER] = [{ id: 'fbtest-added', name: 'FBTEST Added' }, { id: 'fbtest-replaces', name: 'FBTEST Replaces' }]
  const EDITED = [{ ...FIRST, models: [WITH, ADDED] }, { ...SECOND, models: [OTHER] }]
  for (const event of CATALOG.events) {
    caseTest('GUIDE-CHOICE-DT-06', event[0], `${event[0]} while the page is open → both menus have the added models and no longer the one that was taken out; nothing is saved`, async (t) => {
      const page = await changingPage(t, { model: CHOSEN })
      await assertBothOffer(page, GROUPS)
      await page.changes(EDITED, event)
      await assertBothOffer(page, EDITED)
    })
  }
  caseTest('GUIDE-CHOICE-ST-07', 'the chosen models leave the list and come back', 'what is saved for the default model and the task sessions stays as it was, and both sections say it again once the models are back', async (t) => {
    const chosen = { ...CHOSEN, reasoningEffort: EFFORT.id }
    const page = await changingPage(t, { model: chosen, task: chosen })
    const { world } = page.guide
    const says = () => [page.model, page.effort, page.taskModel, page.taskEffort].map((button) => button.says())
    const assertKept = () => assert.deepEqual([world.mutations, world.valueOf(MODEL.form), world.valueOf(SETTING.form)[TASK.field]], [[], chosen, chosen])
    const before = says()
    await page.changes([SECOND])
    await page.model.assertOffers([SECOND])
    assertKept()
    await page.changes(GROUPS)
    assertKept()
    assert.deepEqual(says(), before)
  })
}
