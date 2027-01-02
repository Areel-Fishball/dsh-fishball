/**
 * The model page: which model Fishball itself uses. One is chosen from DSH's Menu (drawn by dsh-test-support's stand-in) or by a press on one that
 * swims there; its reasoning effort are squares; DSH's own form adds a provider. What the page says of the task sessions' model is ./tasks.mjs, of
 * the test message ./test-message.mjs. Techniques: DT (the catalog × what is saved → title, line, button, effort, Next; the event × a model added
 * and one taken out), ST (the menu closed → open → closed by a choice, the button or itself; the form opened and left; the chosen models leave the
 * list and come back), EP (another model, the same id at another provider, the chosen one; an effort, the pressed one again), BVA (none, one,
 * five, six and sixty models; none, one, four and six efforts).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { STAND_IN } from 'fishball-test-helpers/dsh-primitives'
import { AGENT_PROVIDER } from 'fishball-shared/agent-provider'
import { CATALOG, CHOICE, GROUPS, HOOK, LANGS, MODEL, SETTING, TASK, TIME, catalogOf } from './constants.mjs'
import { MODEL_TEST, guidePage } from './page.mjs'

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
    there: () => find() !== undefined,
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

/** The effort's squares of the model whose button is named `label`. */
function squares(guide, label, lang) {
  const name = CHOICE.effortOf(label, lang)
  const group = () => guide.nodes().find(({ props }) => props.role === 'group' && props['aria-label'] === name)
  const all = () => guide.within(group()).filter(({ tag }) => tag === 'button')
  const names = (test) => all().filter(test).map(({ props }) => props['aria-label'])
  return {
    there: () => group() !== undefined,
    names: () => names(() => true),
    filled: () => names(({ props }) => props['data-in'] !== undefined),
    /** The one that is chosen, by what a screen reader hears; undefined for the model's own. */
    chosen() { const found = names(({ props }) => String(props['aria-pressed']) === 'true'); assert.ok(found.length < 2, 'chosen: ' + found); return found[0] },
    says: () => guide.text(group()),
    async press(effort) { const square = all().find(({ props }) => props['aria-label'] === effort); assert.ok(square !== undefined, 'no square ' + effort); await guide.press(square); await guide.settle() },
  }
}

/** The page's alerts that say something. */
export const alerts = (guide) => guide.nodes().filter(({ props }) => props.role === 'alert').map((node) => guide.text(node).trim()).filter((text) => text !== '')
/** The model page with what it says and offers; `default`, `task`: the button and the effort of each of the two models. */
function readerOf(guide, lang) {
  const swimming = () => guide.byHook(CHOICE.swims).filter(({ props }) => String(props['aria-hidden']) !== 'true')
  return {
    guide, model: menuButton(guide, CHOICE[lang].model), effort: squares(guide, CHOICE[lang].model, lang), taskModel: menuButton(guide, TASK[lang].model), taskEffort: squares(guide, TASK[lang].model, lang),
    alerts: () => alerts(guide),
    title: () => guide.text(guide.nodes().find(({ tag }) => tag === 'h2')),
    /** The line under the title: its kind and its words. */
    line() { const [line, ...more] = guide.byHook(HOOK.says); assert.equal(more.length, 0); return [line.props[HOOK.says], guide.text(line)] },
    /** Whether Next is there and can be pressed. */
    next() { const button = guide.one(HOOK.next); return button !== undefined && !button.props.disabled },
    /** The models that swim and can be pressed, each by what it says. */
    swims: () => swimming().filter(({ props }) => !props.disabled).map((node) => guide.text(node)),
    async feed(name) { const found = swimming().filter((node) => guide.text(node).includes(name)); assert.equal(found.length, 1, `swimming as "${name}"`); assert.ok(!found[0].props.disabled, name + ' cannot be pressed'); await guide.press(found[0]); await guide.settle() },
  }
}
/**
 * The guide's model page. `task` is the saved setting taskModel, undefined for none; `read: false` leaves core's settings unread, until
 * `reads()`. `settingsSave(next)` is taskModel saved as `next` in DSH's Settings, outside the guide, undefined for none. `writes` is what was written to DSH's default model, `taskWrites` to core's settings, each write as its sorted operations.
 * `desk` is core's side of the test message: `now` its answer for a model by its id (without one it works), `asked` the page's requests, `silent` a route that fails. Unless `settled` is false, what was tested at the start is over.
 */
export async function modelPage(t, { groups = GROUPS, model = {}, task, read = true, lang = 'en', catalog = { ok: true, value: catalogOf(groups) }, now = {}, settled = true, open = {} } = {}) {
  const core = (own) => ({ [SETTING.done]: false, ...(own === undefined ? {} : { [TASK.field]: own }) })
  const desk = { now, asked: [], silent: false }
  const guide = await guidePage(t, { saved: read ? core(task) : undefined, model, lang, catalog, virtual: true, prepare(world) {
    world.route(MODEL_TEST, (call) => {
      desk.asked.push(call.json())
      if (desk.silent) return { status: 500, json: {} }
      return { status: 200, json: { ok: true, models: call.json().models.map(({ provider, model: id }) => ({ provider, model: id, ...(desk.now[id] ?? { state: 'ok' }) })) } }
    }, { method: 'POST' })
  } })
  await guide.open({ explicit: !read, ...open })
  const written = (form) => guide.world.mutations.filter(({ ns }) => ns === form).map(({ ops }) => ops.map(({ op, path, value }) => [op, path.join('.'), ...(value === undefined ? [] : [value])]).sort())
  const settingsSave = async (next) => { guide.saves(core(next)); await guide.settle() }
  const page = { ...readerOf(guide, lang), desk, writes: () => written(MODEL.form), taskWrites: () => written(SETTING.form), settingsSave, reads: () => settingsSave(task), rests: () => guide.pass(CHOICE.holdMs + CHOICE.overMs + TIME.shortMs) }
  if (settled) await page.rests()
  return page
}
/** The page over a catalog that can change while it is open: `changes(groups, event)` is the new list, and then what DSH says of it. */
export async function changingPage(t, options) {
  let now = options.groups ?? GROUPS
  const page = await modelPage(t, { ...options, catalog: () => ({ ok: true, value: catalogOf(now) }) })
  const { guide } = page
  return Object.assign(page, { async changes(groups, [event, ...args] = CATALOG.listEdited) { now = groups; guide.world.emitRemote(event, ...args); await guide.pass(TIME.laterMs) } })
}
/** Both menus have the models of `groups` and no other, all of them swim, and nothing was saved. */
async function assertBothOffer({ guide, model, taskModel, swims }, groups) {
  await model.assertOffers(groups)
  await taskModel.assertOffers(groups, [TASK.en.follow])
  const names = groups.flatMap((group) => group.models.map(({ name }) => [name, group.name]))
  assert.equal(swims().length, names.length)
  for (const parts of names) assert.ok(swims().some((text) => parts.every((part) => text.includes(part))), 'does not swim: ' + parts)
  assert.deepEqual(guide.world.mutations, [])
}
const saves = (provider, model) => [['set', 'model', model], ['set', 'provider', provider], ['unset', 'reasoningEffort']]
const taskSaves = (provider, model) => saves(provider, model).map(([op, field, ...value]) => [op, `${TASK.field}.${field}`, ...value])
const many = (count, from = 1) => Array.from({ length: count }, (_, at) => ({ id: `fbtest-many-${from + at}`, name: `FBTEST Many ${String(from + at).padStart(2, '0')}` }))
const efforts = (count) => Array.from({ length: count }, (_, at) => ({ id: 'fbtest-effort-' + (at + 1), name: 'FBTEST Effort ' + (at + 1) }))
/** `asked`: what DSH was asked to draw of its own, each part as its slot and its id. */
const ownParts = () => { const asked = []; return { asked, open: { renderFactorySlot: (slot, props) => { asked.push([slot, props?.id]); return null } } } }

export function registerChoiceCases() {
  for (const lang of LANGS) {
    const [words, task] = [CHOICE[lang], TASK[lang]]
    const [first, second] = [[words.title, ['plain', words.lead]], [task.title, ['plain', task.lead]]]
    for (const [part, options, [title, line], says, squared, chosen] of [
      ['no provider', { groups: [] }, [words.title, ['plain', words.empty]], words.none], ['a provider without models', { groups: [{ ...FIRST, models: [] }] }, [words.title, ['plain', words.empty]], words.none],
      ['one model, none chosen', { groups: [FIRST] }, first, words.none], ['a model without efforts', { model: { provider: SECOND.id, model: WITHOUT.id } }, second, CHOICE.named(WITHOUT.name, SECOND.name)],
      ['a model with efforts', { model: CHOSEN }, second, CHOICE.named(WITH.name, FIRST.name), words.standard], ['an effort', { model: { ...CHOSEN, reasoningEffort: EFFORT.id } }, second, CHOICE.named(WITH.name, FIRST.name), EFFORT.name, EFFORT.name],
    ]) {
      const [empty, done] = [line[1] === words.empty, title === task.title]
      caseTest('GUIDE-CHOICE-DT-01', `${part}, ${lang}`, `${part} → "${title}", "${line[1]}"; the button says "${says}"${empty ? ' and cannot be pressed' : ''}; ${squared ? `the effort is "${squared}"` : 'there is no effort'}; the task sessions' model ${done ? 'is asked for and Next goes on' : 'is not asked for yet and Next waits'}`, async (t) => {
        const page = await modelPage(t, { ...options, lang })
        const { guide, model, effort } = page
        assert.deepEqual([page.title(), page.line()], [title, line])
        assert.deepEqual(guide.nodes().filter(({ tag }) => tag === 'select'), [], 'a native select')
        assert.deepEqual([model.button().props.type, model.open(), guide.byHook(CHOICE.hook)], ['button', false, [model.button()]])
        assert.deepEqual([model.says(), Boolean(model.button().props.disabled), effort.there()], [says, empty, squared !== undefined])
        if (squared) {
          assert.deepEqual([effort.names(), effort.chosen(), effort.filled()], [[EFFORT.name], chosen, chosen ? [chosen] : []])
          assert.ok(effort.says().includes(words.effort) && effort.says().includes(squared), effort.says())
        }
        assert.deepEqual([page.taskModel.there(), page.next(), page.alerts()], [done, done, []])
      })
    }
    caseTest('GUIDE-CHOICE-DT-02', 'buttons, ' + lang, 'nothing is chosen → the page has Skip guide, Back, Manage Providers and Next, the button of the one choice and the models that swim; no tooltip and no other button', async (t) => {
      const { guide, model } = await modelPage(t, { lang })
      const named = [HOOK.skip, HOOK.back, HOOK.side, HOOK.next].map((hook) => guide.one(hook))
      assert.ok(named.every((node) => node?.tag === 'button'), 'a button is missing')
      assert.equal(guide.text(guide.one(HOOK.side)), words.manage)
      const others = guide.nodes().filter((node) => node.tag === 'button' && String(node.props['aria-hidden']) !== 'true' && !named.includes(node) && node !== model.button())
      assert.deepEqual(others, guide.byHook(CHOICE.swims))
      assert.deepEqual(guide.nodes().filter(({ props }) => props[STAND_IN.tooltip] !== undefined || props.role === 'tooltip'), [])
    })
    for (const [part, groups, label] of [['no provider', [], words.add], ['external agents alone', [{ ...FIRST, id: AGENT_PROVIDER }], words.add], ['a provider beside them', [{ ...FIRST, id: AGENT_PROVIDER }, SECOND], words.manage]]) {
      caseTest('GUIDE-CHOICE-DT-11', `${part}, ${lang}`, `${part} → the button and the title of the page it opens both say "${label}"`, async (t) => {
        const page = await modelPage(t, { lang, groups, ...ownParts() })
        const button = page.guide.text(page.guide.one(HOOK.side))
        await page.guide.pressHook(HOOK.side)
        assert.deepEqual([button, page.title()], [label, label])
      })
    }
    caseTest('GUIDE-CHOICE-ST-08', lang, `"${words.manage}" opens DSH's own Models form in the page, with nothing to choose beside it; "${words.form.back}" comes back to the choice, and a model that DSH has since then swims and is offered`, async (t) => {
      const parts = ownParts()
      const page = await changingPage(t, { lang, groups: [FIRST], open: parts.open })
      const { guide } = page
      assert.equal(guide.scene().form, undefined)
      parts.asked.length = 0
      await guide.pressHook(HOOK.side)
      const { title, lead, back } = words.form
      assert.deepEqual([page.title(), page.line(), guide.text(guide.one(HOOK.next)), page.next()], [title, ['plain', lead], back, true])
      assert.ok(parts.asked.length > 0 && parts.asked.every(([slot, id]) => slot === CHOICE.slot && id === CHOICE.section), 'not DSH\'s own form: ' + JSON.stringify(parts.asked))
      assert.deepEqual([guide.scene().form, page.swims(), page.model.there(), page.taskModel.there()], [true, [], false, false])
      await page.changes(GROUPS)
      await guide.pressHook(HOOK.next)
      assert.deepEqual([page.title(), guide.scene().form], [words.title, undefined])
      assert.equal(page.swims().length, GROUPS.length)
      await page.model.assertOffers(GROUPS)
      assert.deepEqual(guide.world.mutations, [])
    })
  }
  caseTest('GUIDE-CHOICE-DT-01', 'not read', 'the catalog could not be read → the page does not say that there are no models', async (t) => {
    const page = await modelPage(t, { model: CHOSEN, catalog: { ok: false, error: { message: 'fbtest offline' } } })
    assert.deepEqual([page.line(), page.next()], [['plain', CHOICE.en.lead], false])
  })
  caseTest('GUIDE-CHOICE-ST-04', 'open, closed', 'the menu lists the models under their providers, the chosen one selected; the button or the menu itself (Escape) closes it, nothing is saved', async (t) => {
    const { guide, model, writes } = await modelPage(t, { model: CHOSEN })
    await model.assertOffers(GROUPS)
    for (const close of [() => model.press(), async () => { model.list().props.onKeyDown({ key: 'Escape' }); await guide.settle() }]) {
      await model.press()
      assert.equal(model.open(), true)
      assert.equal(model.list().props[STAND_IN.portal], 'true', 'the page would cut it off')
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
      const { model, effort, writes, taskWrites } = await modelPage(t, { groups, model: saved })
      await model.choose(text, at)
      assert.deepEqual([writes(), taskWrites(), model.open()], [expected ? [expected] : [], [], false])
      const [provider, id] = expected ? [expected[1][2], expected[0][2]] : [FIRST.id, WITH.id]
      const group = groups.find((one) => one.id === provider)
      const chosen = group.models.find((one) => one.id === id)
      assert.equal(model.says(), CHOICE.named(chosen.name, group.name))
      assert.equal(effort.there(), chosen === WITH)
      if (chosen === WITH) assert.equal(effort.chosen(), expected ? undefined : EFFORT.name)
      await model.press()
      assert.equal(model.selected().length, 1, 'one model is selected')
    })
  }
  for (const [part, groups, name, written] of [['a model', GROUPS, WITH.name, [FIRST.id, WITH.id]], ['the same id at another provider', TWINS, SECOND.name, [SECOND.id, WITH.id]]]) {
    caseTest('GUIDE-CHOICE-EP-09', part, `${part} that swims is pressed → it is saved as the default model; once it is eaten, the next one that is pressed is the task sessions'`, async (t) => {
      const page = await modelPage(t, { groups })
      await page.feed(name)
      assert.deepEqual([page.writes(), page.taskWrites()], [[saves(...written)], []])
      await page.rests()
      const other = groups.find(({ id }) => id !== written[0])
      await page.feed(other.name)
      assert.deepEqual([page.writes().length, page.taskWrites()], [1, [taskSaves(other.id, other.models[0].id)]])
      assert.equal(page.taskModel.says(), CHOICE.named(other.models[0].name, other.name))
    })
  }
  for (const count of [0, 1, 4, 6]) {
    caseTest('GUIDE-CHOICE-BVA-10', String(count), `the model has ${count} efforts → ${count ? 'one square for each, in its order' : 'nothing to set'}; a pressed one is saved and fills all up to itself, pressed again it is the model's own again`, async (t) => {
      const steps = efforts(count)
      const names = steps.map(({ name }) => name)
      const page = await modelPage(t, { groups: [{ ...FIRST, models: [{ ...WITH, reasoning: { efforts: steps } }] }], model: CHOSEN })
      assert.equal(page.effort.there(), count > 0)
      if (count === 0) return
      assert.deepEqual([page.effort.names(), page.effort.filled(), page.effort.chosen()], [names, [], undefined])
      for (const at of new Set([count - 1, 0])) {
        await page.effort.press(names[at])
        assert.deepEqual([page.writes().at(-1), page.effort.filled(), page.effort.chosen()], [[['set', 'reasoningEffort', steps[at].id]], names.slice(0, at + 1), names[at]])
        assert.ok(page.effort.says().includes(names[at]))
      }
      await page.effort.press(names[0])
      assert.deepEqual([page.writes().at(-1), page.effort.filled(), page.effort.chosen()], [[['unset', 'reasoningEffort']], [], undefined])
      assert.ok(page.effort.says().includes(CHOICE.en.standard))
      assert.deepEqual(page.taskWrites(), [])
    })
  }
  for (const count of [0, 1, 5, 6, 60]) {
    caseTest('GUIDE-CHOICE-BVA-11', String(count), `${count} models of two providers → ${Math.min(count, CHOICE.swimming)} swim, of each provider when there are two, and the list has all`, async (t) => {
      const half = Math.ceil(count / 2)
      const groups = [{ ...FIRST, models: many(half) }, { ...SECOND, models: many(count - half, half + 1) }].filter(({ models }) => models.length > 0)
      const page = await modelPage(t, { groups })
      const seen = page.swims()
      assert.deepEqual([seen.length, new Set(seen).size, page.guide.scene().pellets.length], Array(3).fill(Math.min(count, CHOICE.swimming)))
      for (const { name } of groups) assert.ok(seen.some((text) => text.includes(name)), 'none of ' + name)
      await page.model.assertOffers(groups)
    })
  }
  caseTest('GUIDE-CHOICE-BVA-11', 'the last of 60', 'the last of 60 models is chosen from the list → it is one of the five that swim, and waits at the mouth', async (t) => {
    const models = many(60)
    const last = models.at(-1)
    const page = await modelPage(t, { groups: [{ ...FIRST, models }] })
    assert.ok(!page.swims().some((text) => text.includes(last.name)), 'precondition: it does not swim yet')
    await page.model.choose(last.name)
    const { pellets, hold } = page.guide.scene()
    assert.deepEqual([pellets.length, pellets.includes(hold), hold.endsWith(last.id)], [CHOICE.swimming, true, true])
    await page.rests()
    assert.ok(page.swims().some((text) => text.includes(last.name)))
  })
  /** Both providers are there already: the first gets one more model, the second's only one is replaced. */
  const [ADDED, OTHER] = [{ id: 'fbtest-added', name: 'FBTEST Added' }, { id: 'fbtest-replaces', name: 'FBTEST Replaces' }]
  const EDITED = [{ ...FIRST, models: [WITH, ADDED] }, { ...SECOND, models: [OTHER] }]
  for (const event of CATALOG.events) {
    caseTest('GUIDE-CHOICE-DT-06', event[0], `${event[0]} while the page is open → both menus and the water have the added models and no longer the one that was taken out; nothing is saved`, async (t) => {
      const page = await changingPage(t, { model: CHOSEN })
      await assertBothOffer(page, GROUPS)
      await page.changes(EDITED, event)
      await assertBothOffer(page, EDITED)
    })
  }
  caseTest('GUIDE-CHOICE-ST-07', 'the chosen models leave the list and come back', 'the page asks for a default model again, and what is saved for it and the task sessions stays as it was; both are there again once the models are back', async (t) => {
    const chosen = { ...CHOSEN, reasoningEffort: EFFORT.id }
    const page = await changingPage(t, { model: chosen, task: chosen })
    const { world } = page.guide
    const says = () => [page.title(), page.line(), page.model.says(), page.effort.chosen(), page.taskModel.says(), page.next()]
    const assertKept = () => assert.deepEqual([world.mutations, world.valueOf(MODEL.form), world.valueOf(SETTING.form)[TASK.field]], [[], chosen, chosen])
    const before = says()
    assert.deepEqual(before.slice(2), [CHOICE.named(WITH.name, FIRST.name), EFFORT.name, CHOICE.named(WITH.name, FIRST.name), true])
    await page.changes([SECOND])
    await page.model.assertOffers([SECOND])
    assert.deepEqual([page.title(), page.model.says(), page.next(), page.guide.scene().hold], [CHOICE.en.title, CHOICE.en.none, false, undefined])
    assertKept()
    await page.changes(GROUPS)
    await page.rests()
    assertKept()
    assert.deepEqual(says(), before)
  })
}
