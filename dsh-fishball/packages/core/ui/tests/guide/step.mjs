/**
 * R2: the guide as one step of DSH's onboarding. Techniques: DT (asked for × the stored setting → drawn, completed), ST (the setting
 * is read late; the ways out: skipped, the first message sent; the way through the four pages, the last of which has no dots; a model catalog that could not be read:
 * opened again, left open, closed; the plugin stops), EP (with or without DSH's plugin manager), and the line over the main session's composer.
 * The first message and an unsent one in the main session's composer: DT (text × files × language; whose composer), BVA (a blank draft),
 * ST (what the composer holds changes before Send, between two of them, after it while the guide closes, or is only known after it).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { deferred } from 'fishball-test-helpers/wait'
import { CATALOG, GROUPS, HOOK, LANGS, MODEL, PAGES, PLUGIN_ROUTES, SETTING, STEP, TARGET, TIME, TYPED, UNSENT, UNSENT_SAYS, catalogOf } from './constants.mjs'
import { alerts, menuButton } from './choice.mjs'
import { MAIN, MODEL_TEST, guidePage } from './page.mjs'
import { guideWords } from './world.mjs'

export const done = (value) => ({ [SETTING.done]: value })
export const CHOSEN = Object.freeze({ provider: MODEL.provider, model: MODEL.id })
export const WORDS = 'FBTEST look at my project'
export const SAVED = Object.freeze([['set', SETTING.done, true]])
/** How a read of the model catalog fails. */
const UNREAD = Object.freeze({ refused: () => ({ ok: false, error: { message: 'fbtest offline' } }), thrown: () => { throw new Error('fbtest offline') } })

/** The guide on a virtual clock over a catalog whose reads are counted; they answer `catalog.answer()`, at first a failure of the kind `how`. */
async function catalogPage(t, how, saved = done(false)) {
  const catalog = { reads: 0, answer: UNREAD[how], works() { catalog.answer = () => ({ ok: true, value: catalogOf(GROUPS) }) } }
  if (how === undefined) catalog.works()
  const guide = await guidePage(t, { saved, virtual: true, catalog: () => { catalog.reads += 1; return catalog.answer() } })
  await guide.pass(CATALOG.quietMs)
  assert.equal(catalog.reads, 1, 'the page itself reads the catalog once')
  return { guide, catalog, model: menuButton(guide) }
}
/** What the main session's composer may hold unsent. */
export const HELD = Object.freeze({
  'text': { draft: UNSENT.draft, attachmentIds: [] }, 'a file': { draft: '', attachmentIds: UNSENT.files.slice(0, 1) },
  'text and files': { draft: UNSENT.draft, attachmentIds: UNSENT.files }, 'a file and blank text': { draft: UNSENT.blank, attachmentIds: UNSENT.files.slice(0, 1) },
})
const EMPTIED = Object.freeze({ draft: '', attachmentIds: [] })

/** The guide on its last page with `words` in its box, on a virtual clock. */
export async function lastPage(t, lang = 'en', { words = WORDS, ...options } = {}) {
  const guide = await guidePage(t, { saved: done(false), model: CHOSEN, virtual: true, lang, ...options })
  await guide.open()
  await guide.main()
  for (let page = PAGES.model; page < PAGES.say; page += 1) await guide.pressHook(HOOK.next)
  if (words !== '') await guide.page.edit(guide.one(HOOK.say), words)
  return guide
}
/** Presses Send and lets longer than the guide's way out go by. */
async function send(guide) { await guide.pressHook(HOOK.next); await guide.pass(TIME.fadeMs) }
export const given = ({ typed, submitted, edits }) => ({ typed, submitted, edits })
export const UNTOUCHED = Object.freeze({ typed: [], submitted: 0, edits: [] })
const FIRST_MESSAGE = Object.freeze({ typed: [WORDS], submitted: 1, edits: [] })
/** What came into `composer` after Send was pressed is still in it. */
const assertKept = (composer, holds) => assert.deepEqual([composer.state().draft, composer.state().attachmentIds], [holds.draft, holds.attachmentIds], 'what arrived after Send is gone from the composer')
/** Send did nothing to `composer`, and the guide is still there, says why and offers its way out. */
export function assertRefused(guide, composer, holds, lang = 'en') {
  assert.deepEqual(given(composer), UNTOUCHED, 'the composer with an unsent message was used')
  assert.deepEqual([composer.state().draft, composer.state().attachmentIds], [holds.draft, holds.attachmentIds])
  assert.deepEqual([guide.one(HOOK.phase)?.props[HOOK.phase], guide.completed, guide.written()], ['open', 0, []], 'the guide did not stay')
  assert.equal(guide.one(HOOK.say)?.props.value, WORDS, 'the typed words are gone')
  const said = alerts(guide)
  assert.equal(said.length, 1, 'alerts: ' + JSON.stringify(said))
  for (const part of UNSENT_SAYS[lang]) assert.match(said[0], part)
  assert.equal(guide.byHook(HOOK.unsent).length, 1, 'no way to the main session')
  assert.equal(guide.one(HOOK.unsent).tag, 'button')
}
/** The first message went once, through `composer`, and the step is over. */
export function assertSent(guide, composer) {
  assert.deepEqual(given(composer), FIRST_MESSAGE)
  assert.deepEqual([guide.written(), guide.completed], [SAVED, 1])
}

/** What a node is called: its aria-label, else its text without what is aria-hidden. */
export function nameOf(node) {
  const read = (one) => (typeof one === 'string' ? one : String(one.props['aria-hidden']) === 'true' ? '' : one.children.map(read).join(''))
  return node.props['aria-label'] ?? read(node).trim()
}
export const buttonsNamed = (guide, name) => guide.nodes().filter((node) => node.tag === 'button' && nameOf(node) === name)
/** The page's dots, whichever page they say. */
export const dotsOf = (guide, lang) => [...guideWords()[lang].steps].flatMap((name, at) => guide.nodes().filter(({ props }) => props['aria-label'] === PAGES[lang].dots(at + 1, name)))
/** The page that is shown: the last one by its field, without dots; another by its dots, which must be four. */
export function pageOf(guide, lang) {
  const { dots } = PAGES[lang]
  const names = guideWords()[lang].steps
  if (guide.one(HOOK.say) !== undefined) { assert.deepEqual(dotsOf(guide, lang), [], 'dots on the last page'); return PAGES.say }
  const shown = names.flatMap((name, at) => guide.nodes().filter(({ props }) => props['aria-label'] === dots(at + 1, name)).map((node) => [at, node]))
  assert.equal(shown.length, 1, 'the dots name no page, or several')
  assert.equal(shown[0][1].children.length, names.length, 'dots')
  return shown[0][0]
}
export async function pressText(guide, text) {
  const buttons = buttonsNamed(guide, text)
  assert.equal(buttons.length, 1, `buttons "${text}"`)
  await guide.press(buttons[0])
  await guide.settle()
}

export function registerStepCases() {
  caseTest('GUIDE-STEP-EP-01', 'one entry', `one entry of ${STEP.slot}, id ${STEP.id}, after DSH's notice and before its provider step`, async (t) => {
    const guide = await guidePage(t, { saved: done(false) })
    const entries = guide.world.entries(STEP.slot)
    assert.deepEqual(entries.map(({ options }) => options.id), [STEP.id])
    const [{ options: { order } }] = entries
    assert.ok(order > STEP.after && order < STEP.before, 'order ' + order)
    assert.deepEqual(guide.world.failedFibers, [])
  })
  for (const [part, saved, explicit, drawn, completed] of [
    ['not asked for, not read', undefined, false, false, 0], ['not asked for, not done', done(false), false, true, 0], ['not asked for, never stored', {}, false, true, 0], ['not asked for, done', done(true), false, false, 1],
    ['asked for, not read', undefined, true, true, 0], ['asked for, not done', done(false), true, true, 0], ['asked for, done', done(true), true, true, 0],
  ]) {
    caseTest('GUIDE-STEP-DT-02', part, `${part} → ${drawn ? 'drawn' : 'nothing drawn'}, ${completed ? 'completed at once' : 'not completed'}; nothing is saved`, async (t) => {
      const guide = await guidePage(t, { saved })
      await guide.open({ explicit })
      assert.equal(guide.drawn(), drawn)
      assert.equal(guide.completed, completed)
      assert.deepEqual(guide.written(), [])
    })
  }
  for (const [part, value, drawn, completed] of [['not done', false, true, 0], ['done', true, false, 1]]) {
    caseTest('GUIDE-STEP-ST-03', part, `the setting is read later and is ${part} → ${drawn ? 'the guide shows' : 'the step completes and never draws'}`, async (t) => {
      const guide = await guidePage(t)
      await guide.open()
      assert.deepEqual([guide.drawn(), guide.completed], [false, 0])
      guide.saves(done(value))
      await guide.reaches(() => guide.drawn() || guide.completed > 0)
      assert.deepEqual([guide.drawn(), guide.completed], [drawn, completed])
    })
  }

  for (const [part, explicit, stored] of [['the first time', false, false], ['asked for again', true, true]]) {
    caseTest('GUIDE-STEP-ST-04', 'skipped, ' + part, 'Skip saves guideDone true and completes the step once', async (t) => {
      const guide = await guidePage(t, { saved: done(stored) })
      await guide.open({ explicit })
      await guide.pressHook(HOOK.skip)
      assert.ok(await guide.reaches(() => guide.completed > 0), 'the step never completed')
      assert.deepEqual([guide.written(), guide.completed], [SAVED, 1])
    })
  }
  caseTest('GUIDE-STEP-ST-05', 'finished', 'the model, the DSHs and the first message: it goes through the main session\'s own composer once, guideDone is saved and the step completes', async (t) => {
    const guide = await guidePage(t, { saved: done(false), model: CHOSEN })
    const [main, other] = [await guide.composer(MAIN), await guide.composer('fbtest-other-session')]
    await guide.open()
    await guide.main()
    for (let page = PAGES.model; page < PAGES.say; page += 1) await guide.pressHook(HOOK.next)
    await guide.page.edit(guide.one(HOOK.say), `  ${WORDS} `)
    assert.deepEqual(guide.written(), [], 'saved before it was finished')
    await guide.pressHook(HOOK.next)
    assert.ok(await guide.reaches(() => guide.completed > 0), 'the step never completed')
    assert.deepEqual([main.typed, main.submitted], [[WORDS], 1])
    assert.deepEqual([other.typed, other.submitted], [[], 0])
    assert.deepEqual([guide.written(), guide.completed], [SAVED, 1])
  })
  caseTest('GUIDE-STEP-ST-06', 'no model', 'Next without a model stays on the model page and says why; the page that asks for a model offers the ones there are', async (t) => {
    const guide = await guidePage(t, { saved: done(false) })
    await guide.open()
    await guide.pressHook(HOOK.next)
    assert.equal(guide.byHook(HOOK.model).length, 1, 'the model page is gone')
    assert.equal(guide.nodes().filter((node) => node.props.role === 'alert' && guide.text(node).trim() !== '').length, 1)
    await menuButton(guide).assertOffers(GROUPS)
  })
  for (const lang of LANGS) {
    const { back, later } = PAGES[lang]
    caseTest('GUIDE-STEP-ST-15', lang, 'Next goes model → DSH → first message and Back the same way back; Skip on the connect page goes to the first message; four dots say which page it is, the last has none', async (t) => {
      const guide = await guidePage(t, { saved: done(false), model: CHOSEN, virtual: true, lang, prepare: (world) => world.route(TARGET.route.list, () => ({ status: TARGET.http.ok, json: { version: 1, targets: [] } })) })
      await guide.open()
      await guide.main()
      const next = () => guide.pressHook(HOOK.next)
      const seen = [pageOf(guide, lang)]
      for (const go of [next, next, () => pressText(guide, back), () => pressText(guide, back), next, () => guide.pressHook(HOOK.join), () => pressText(guide, later)]) { await go(); seen.push(pageOf(guide, lang)) }
      const { model, agents, say } = PAGES
      assert.deepEqual(seen, [model, agents, say, agents, model, agents, agents, say])
      assert.equal(guide.byHook(HOOK.say).length, 1)
    })
  }
  caseTest('GUIDE-STEP-ST-16', 'nothing loaded', 'neither the agents nor the DSHs have answered → Next on the DSH page can be pressed and goes on', async (t) => {
    const held = deferred()
    const guide = await guidePage(t, { saved: done(false), model: CHOSEN, virtual: true, prepare(world) { world.route(TARGET.route.list, () => held.promise) } })
    await guide.open()
    await guide.main()
    await guide.pressHook(HOOK.next)
    assert.ok(!guide.one(HOOK.next).props.disabled)
    await guide.pressHook(HOOK.next)
    assert.equal(pageOf(guide, 'en'), PAGES.say)
  })
  caseTest('GUIDE-STEP-ST-17', 'the chip', 'the fish gets a chip at Next on the model page, once and only with a model, and none at the other presses', async (t) => {
    const guide = await guidePage(t, { saved: done(false), virtual: true })
    await guide.composer(MAIN)
    await guide.open()
    await guide.main()
    await guide.pressHook(HOOK.next)
    assert.deepEqual(guide.gave, [], 'a chip without a model')
    await menuButton(guide).choose(GROUPS[0].models[0].name)
    const seen = [guide.gave.length]
    for (let page = PAGES.model; page < PAGES.say; page += 1) { await guide.pressHook(HOOK.next); seen.push(guide.gave.length) }
    await guide.page.edit(guide.one(HOOK.say), WORDS)
    await send(guide)
    assert.deepEqual([...seen, guide.gave.length], [0, 1, 1, 1])
    assert.ok(guide.gave[0].length === 2 && guide.gave[0].every(Number.isFinite), 'from no place')
  })
  caseTest('GUIDE-STEP-EP-18', 'no plugins', 'the guide from its model page to the first message asks for no plugins, at core or at DSH\'s plugin manager', async (t) => {
    const guide = await lastPage(t)
    await guide.composer(MAIN)
    await send(guide)
    assert.equal(guide.completed, 1)
    assert.deepEqual(guide.world.fetches.map(({ url }) => String(url)).filter((url) => PLUGIN_ROUTES.some((route) => url.includes(route))), [])
    assert.deepEqual(guide.managed, [])
  })
  caseTest('GUIDE-STEP-EP-18', 'no plugin manager', 'a DSH without a plugin manager has the guide too', async (t) => {
    const guide = await guidePage(t, { saved: done(false), manager: false })
    assert.equal(guide.entries().length, 1)
    await guide.open()
    assert.equal(guide.drawn(), true)
  })
  caseTest('GUIDE-STEP-UC-08', 'an existing DSH', 'on the DSH page the owner types address and token and presses Connect → core gets the address, DSH the token, and the page goes back to the list with that DSH in it', async (t) => {
    const { route, http, state } = TARGET
    const guide = await guidePage(t, { saved: done(false), model: CHOSEN })
    const targets = []
    const answers = { status: http.ok, json: { ok: true, targetId: TARGET.id(1) } }
    guide.world.route(route.list, () => ({ status: http.ok, json: { version: 1, targets } }), { method: 'GET' })
    guide.world.route(route.add, (call) => { targets.push({ targetId: TARGET.id(1), endpointEpoch: TARGET.epoch, kind: 'remote', name: null, url: call.json().url, state: state.notSet }); return answers }, { method: 'POST' })
    guide.world.route(route.retry, () => { targets[0].state = state.connected; return answers }, { method: 'POST' })
    await guide.open()
    await guide.pressHook(HOOK.next)
    await guide.pressHook(HOOK.join)
    await guide.page.edit(guide.one(HOOK.field, 'url'), TYPED.url)
    await guide.page.edit(guide.one(HOOK.field, 'token'), TYPED.token)
    await guide.pressHook(HOOK.next)
    assert.ok(await guide.reaches(() => guide.one(HOOK.says) === undefined), 'still on the connect page: ' + guide.one(HOOK.says)?.props[HOOK.says])
    assert.deepEqual(guide.world.fetches.filter(({ method, path }) => method === 'POST' && !path.endsWith('targets/agents') && !path.endsWith('own-agents') && !path.endsWith(MODEL_TEST)).map((call) => call.json()), [{ url: TYPED.url + TARGET.endpoint }, { targetId: TARGET.id(1) }])
    assert.deepEqual(guide.world.credentialSets, [{ ref: TARGET.tokenRef(1), value: TYPED.token }])
    assert.equal(guide.one(HOOK.target, TARGET.id(1))?.props[HOOK.state], state.connected)
  })
  for (const lang of LANGS) for (const [part, link, says] of [['did not prove itself', TARGET.unproven, (t) => t.join.unproven], ['is not there', TARGET.unreachable, (t) => t.agents.state.failed]]) {
    caseTest('GUIDE-STEP-DT-14', `${part}, ${lang}`, `a saved DSH that ${part} → its row on the DSH page says so`, async (t) => {
      const { route, http, state } = TARGET
      const guide = await guidePage(t, { saved: done(false), model: CHOSEN, lang })
      guide.world.route(route.list, () => ({ status: http.ok, json: { version: 1, targets: [{ targetId: TARGET.id(1), endpointEpoch: TARGET.epoch, kind: 'remote', name: 'Office', url: TYPED.url + TARGET.endpoint, state: state.failed, link }] } }), { method: 'GET' })
      await guide.open()
      await guide.pressHook(HOOK.next)
      assert.ok(await guide.reaches(() => guide.one(HOOK.target, TARGET.id(1)) !== undefined), 'the DSH is not listed')
      const alert = guide.within(guide.one(HOOK.target, TARGET.id(1))).find((node) => node.props.role === 'alert')
      assert.equal(guide.text(alert), says(guideWords()[lang]))
    })
  }

  for (const how of Object.keys(UNREAD)) {
    caseTest('GUIDE-STEP-ST-09', how, `the catalog's reads were ${how}, then the guide is opened again → it reads the catalog again and a model can be chosen`, async (t) => {
      const { guide, catalog, model } = await catalogPage(t, how)
      await guide.open()
      await model.assertOffers([])
      await guide.close()
      const { reads } = catalog
      catalog.works()
      await guide.open()
      assert.ok(catalog.reads > reads, 'the guide opened again without reading the catalog')
      await model.assertOffers(GROUPS)
      await model.choose(GROUPS[0].models[0].name)
      const chosen = guide.world.mutations.filter(({ ns }) => ns === MODEL.form).flatMap(({ ops }) => ops.filter(({ op }) => op === 'set').map(({ path, value }) => [path.join('.'), value]))
      assert.deepEqual(Object.fromEntries(chosen), CHOSEN)
    })
    caseTest('GUIDE-STEP-ST-10', how, `the guide is open and the catalog's reads are ${how} → it is read again within ${CATALOG.againMs} ms, each time, until it was read; then no more`, async (t) => {
      const { guide, catalog, model } = await catalogPage(t, how)
      await guide.open()
      for (const round of ['first', 'second']) {
        const { reads } = catalog
        await guide.pass(CATALOG.againMs)
        assert.ok(catalog.reads > reads, `no ${round} new read within ${CATALOG.againMs} ms`)
      }
      catalog.works()
      await guide.pass(CATALOG.againMs)
      await model.assertOffers(GROUPS)
      const { reads } = catalog
      await guide.pass(CATALOG.quietMs)
      assert.equal(catalog.reads, reads, 'still read after it had been read')
    })
  }
  for (const [part, saved, drawn] of [['opened and closed', done(false), true], ['done, so never drawn', done(true), false]]) {
    caseTest('GUIDE-STEP-ST-11', part, 'the catalog was never read and the guide is not open (' + part + ') → nothing is polled', async (t) => {
      const { guide, catalog } = await catalogPage(t, 'refused', saved)
      await guide.open()
      assert.equal(guide.drawn(), drawn)
      if (drawn) await guide.close()
      const { reads } = catalog
      await guide.pass(CATALOG.quietMs)
      assert.equal(catalog.reads, reads)
    })
  }
  caseTest('GUIDE-STEP-ST-12', 'read', 'a catalog that was read is not read again by opening the guide, nor while it is open', async (t) => {
    const { guide, catalog, model } = await catalogPage(t)
    for (const time of ['first', 'again']) {
      await guide.open()
      await model.assertOffers(GROUPS)
      await guide.pass(CATALOG.quietMs)
      await guide.close()
    }
    assert.equal(catalog.reads, 1)
  })
  caseTest('GUIDE-STEP-ST-19', 'the plugin stops', 'the guide is open and hears of every change of the model list; once its plugin has stopped it hears no event', async (t) => {
    const { guide: { world, open } } = await catalogPage(t)
    const heard = () => world.remoteEvents.filter(({ live }) => live).map(({ event }) => event)
    await open()
    for (const [event] of CATALOG.events) assert.ok(heard().includes(event), 'the running guide does not hear ' + event)
    for (const { fiber } of world.plugins) await fiber.dispose()
    assert.deepEqual(heard(), [])
  })

  for (const lang of LANGS) for (const [part, holds] of Object.entries(HELD)) {
    caseTest('GUIDE-SEND-DT-13', part + ', ' + lang, `the main session's composer holds ${part} → Send leaves it alone; the guide stays with the typed words, says why and offers a button`, async (t) => {
      const guide = await lastPage(t, lang)
      const main = await guide.composer(MAIN, holds)
      assert.deepEqual([alerts(guide), guide.byHook(HOOK.unsent)], [[], []], 'said before Send')
      await send(guide)
      assertRefused(guide, main, holds, lang)
    })
  }
  for (const part of ['text', 'a file']) {
    caseTest('GUIDE-SEND-ST-14', part, `refused because of ${part}, then the button → the guide closes as with Skip and the composer still holds it`, async (t) => {
      const guide = await lastPage(t)
      const main = await guide.composer(MAIN, HELD[part])
      await send(guide)
      assertRefused(guide, main, HELD[part])
      await guide.pressHook(HOOK.unsent)
      await guide.pass(TIME.fadeMs)
      assert.deepEqual([guide.written(), guide.completed], [SAVED, 1])
      assert.deepEqual(given(main), UNTOUCHED)
      assert.deepEqual([main.state().draft, main.state().attachmentIds], [HELD[part].draft, HELD[part].attachmentIds])
    })
  }
  for (const [part, mainHolds, otherHolds] of [
    ['one blank', { draft: ' ' }, {}], ['only blank characters', { draft: UNSENT.blank }, {}], ['nothing, another session\'s an unsent message', {}, HELD['text and files']],
  ]) {
    caseTest('GUIDE-SEND-BVA-15', part, `the main session's composer holds ${part} → the message is sent as before`, async (t) => {
      const guide = await lastPage(t)
      const [main, other] = [await guide.composer(MAIN, mainHolds), await guide.composer('fbtest-other-session', otherHolds)]
      await send(guide)
      assertSent(guide, main)
      assert.deepEqual(given(other), UNTOUCHED)
    })
  }
  caseTest('GUIDE-SEND-ST-16', 'emptied after a refusal', 'refused, its text removed but not its files → refused again; emptied → Send sends', async (t) => {
    const guide = await lastPage(t)
    const main = await guide.composer(MAIN, HELD['text and files'])
    await send(guide)
    assertRefused(guide, main, HELD['text and files'])
    const files = { draft: '', attachmentIds: UNSENT.files }
    await main.holds(files)
    await send(guide)
    assertRefused(guide, main, files)
    await main.holds(EMPTIED)
    await send(guide)
    assertSent(guide, main)
  })
  for (const part of ['text', 'a file']) {
    caseTest('GUIDE-SEND-ST-17', part + ' comes', `the composer is empty when the guide reaches its last page and holds ${part} when Send is pressed → refused`, async (t) => {
      const guide = await lastPage(t)
      const main = await guide.composer(MAIN)
      await main.holds(HELD[part])
      await send(guide)
      assertRefused(guide, main, HELD[part])
    })
    caseTest('GUIDE-SEND-ST-17', part + ' goes', `the composer holds ${part} when the guide reaches its last page and nothing when Send is pressed → sent`, async (t) => {
      const guide = await lastPage(t)
      const main = await guide.composer(MAIN, HELD[part])
      await main.holds(EMPTIED)
      await send(guide)
      assertSent(guide, main)
    })
  }
  for (const [part, holds] of [...Object.entries(HELD).slice(0, 2), ['nothing', EMPTIED]]) {
    caseTest('GUIDE-SEND-ST-18', part, `the main session's composer appears only after Send and holds ${part} → ${holds === EMPTIED ? 'sent' : 'refused'}`, async (t) => {
      const guide = await lastPage(t)
      await guide.pressHook(HOOK.next)
      assert.equal(guide.completed, 0, 'closed without a composer')
      const main = await guide.composer(MAIN, holds)
      await guide.pass(TIME.laterMs)
      if (holds === EMPTIED) assertSent(guide, main)
      else assertRefused(guide, main, holds)
    })
  }
  caseTest('GUIDE-SEND-ST-19', 'at once', 'Send with an empty composer → the words are submitted once before any time passes, while the guide is still closing', async (t) => {
    const guide = await lastPage(t)
    const main = await guide.composer(MAIN)
    await guide.pressHook(HOOK.next)
    assert.deepEqual([guide.drawn(), guide.completed], [true, 0], 'the guide is not closing any more')
    assert.deepEqual(given(main), FIRST_MESSAGE, 'not submitted when Send was pressed')
    await guide.pass(TIME.fadeMs)
    assertSent(guide, main)
  })
  for (const [when, afterMs] of [['at the start', 0], ['in the middle', TIME.stepMs]]) for (const [part, holds] of Object.entries(HELD).slice(0, 3)) {
    caseTest('GUIDE-SEND-ST-19', part + ' ' + when, `${part} arrives in the composer ${when} of the guide's way out → not submitted, still there when the guide has closed`, async (t) => {
      const guide = await lastPage(t)
      const main = await guide.composer(MAIN)
      await guide.pressHook(HOOK.next)
      await guide.pass(afterMs)
      assert.deepEqual([guide.drawn(), guide.completed], [true, 0], 'the guide is not closing any more')
      await main.holds(holds)
      await guide.pass(TIME.fadeMs)
      assertKept(main, holds)
      assertSent(guide, main)
    })
  }
  for (const [part, holds] of [['twice', undefined], ['twice, text between', HELD.text]]) {
    caseTest('GUIDE-SEND-ST-19', part, `Send pressed ${part} before any time passes → one submission${holds ? ', the text is still there when the guide has closed' : ''}`, async (t) => {
      const guide = await lastPage(t)
      const main = await guide.composer(MAIN)
      const button = guide.one(HOOK.next)
      await guide.press(button)
      if (holds) await main.holds(holds)
      await guide.press(guide.one(HOOK.next) ?? button)
      await guide.pass(TIME.fadeMs)
      if (holds) assertKept(main, holds)
      assertSent(guide, main)
    })
  }

  for (const lang of LANGS) {
    caseTest('GUIDE-PROMPT-DT-07', 'no model, main, ' + lang, 'no model is chosen → the main session\'s composer says so, and its button asks for the guide', async (t) => {
      const guide = await guidePage(t, { saved: done(true), lang })
      await guide.composer(MAIN)
      await guide.main()
      const prompt = guide.one(HOOK.prompt)
      assert.ok(prompt !== undefined, 'nothing is said')
      await guide.press(guide.within(prompt).find(({ tag }) => tag === 'button'))
      assert.deepEqual(guide.sent, ['fishball:guide'])
    })
  }
  for (const [part, options, session] of [
    ['a model is chosen', { model: CHOSEN }, MAIN], ['another session', {}, 'fbtest-other-session'], ['the catalog cannot be read', { model: CHOSEN, catalog: { ok: false, error: { message: 'fbtest offline' } } }, MAIN],
  ]) {
    caseTest('GUIDE-PROMPT-DT-07', part, part + ' → the composer says nothing', async (t) => {
      const guide = await guidePage(t, { saved: done(true), ...options })
      await guide.composer(session)
      await guide.main()
      assert.equal(guide.one(HOOK.prompt), undefined)
    })
  }
}
