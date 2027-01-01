/**
 * Requirement (6), the Add-ons tab: it renders the add-on slot of its host ('fishball.plugins.addon' on the plugin
 * page; the Settings window's 'fishball.settings.addon' is in ../native-fishball-settings.test.mjs) with the props
 * {registry, hosted, requestRestart}; requestRestart() in a hosted child shows the Restart needed bar. The task
 * board's card ([data-fishball-addon="fishball-taskboard"]) appears only while the fishball-taskboard row exists
 * (DSH's plugin manager lists it among a bundle's rows).
 * Its second switch (DESIGN §46.2, §46.6): "Let Project sessions mark tasks as finished", on unless the owner switched it off and for
 * all Projects, is the board's own `projectMayFinish`, read from the board's view and written through the board's settings route.
 * Requirement (7), the Plugins tab: the installed, non-official bundles, each with its switch; fishball-core shows
 * Built in and no switch; a switch turns its bundle on or off through DSH's plugin manager. A bundle that is not
 * enabled and whose every row id is also a row of some enabled bundle (a member fishball-core carries, e.g.
 * fishball-heartbeat) is not listed; an enabled bundle is always listed.
 * The task board card's Auto-update model select follows the task board's model list while the card is shown (1.6.0):
 * read again on each event after which DSH's own pickers read theirs (DSH.catalogEvents), never replaced by an older or
 * a failed read, and nothing listens or reads once the card is gone.
 *
 * Techniques: DT (host hosted / not → props and the bar; event × the model list; taskboard row present / absent → card; member enabled /
 * not × every row carried / not → listed; stored value → what the finish switch shows; which control × how its save fails), EP (bundle
 * partitions: core, installed non-official, official, not installed; how a read fails; en/zh), UC (a switch toggled), ST (event → list; first
 * read failed → read → a later one failed; two reads at once; the page or the tab left; the finish switch off, on, refused, then accepted;
 * before and after the board is loaded).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { deferred } from 'fishball-test-helpers/wait'
import { ADDON, CORE, DSH, FIXTURE, MARK, ROUTE, TAB, WORD } from './constants.mjs'
import { loadSettings, settingsWorld, show, textOf } from './page.mjs'

/** A DSH BundleInfo (test data: only the fields the page may read). */
const bundle = (name, extra = {}) => ({ name, official: false, availability: 'profile', version: '1.0.0', enabled: true, installed: true, optional: false, removable: true, rows: [], overrides: [], ...extra })
const TASKBOARD = () => bundle(ADDON.taskboardRow, { rows: [{ rowId: ADDON.taskboardRow, moduleName: ADDON.taskboardRow, entryId: FIXTURE.entry }] })
/** A member bundle's rows: one an enabled carrier also inserts (as fishball-core inserts fishball-heartbeat), one only it has. */
const MEMBER = Object.freeze({ bundle: 'fbtest-member', carriedRow: 'fbtest-member', ownRow: 'fbtest-member-own' })
const rowsOf = (...rowIds) => rowIds.map((rowId) => ({ rowId }))
/** The test occupant's marker in an add-on slot. */
const OCCUPANT = 'data-fbtest-addon'

/** A page whose plugin manager lists bundles (and the task board's plugin entry), with add-on occupants recorded. */
async function addonsPage(t, { hosted = false, bundles = [], tab = TAB.addons, prepare, lang } = {}) {
  const world = settingsWorld({ hosted, ...(lang === undefined ? {} : { lang }) })
  prepare?.(world)
  world.manager.bundles = bundles
  world.manager.plugins = [{ entryId: FIXTURE.entry, enabled: true, patchId: FIXTURE.entry }]
  world.launch = { requestedPort: null, port: FIXTURE.busyPort, busy: false, trustedHost: null }
  const seen = { [ADDON.pluginSlot]: [], [ADDON.settingsSlot]: [] }
  for (const slot of Object.keys(seen)) {
    world.services.slots.register({ name: slot, id: FIXTURE.addon }, (props) => { seen[slot].push(props); return world.React.createElement('div', { [OCCUPANT]: slot }) })
  }
  const page = await loadSettings(t, world)
  await page.openPlugin()
  await page.selectTab(tab)
  return { page, seen }
}

export function registerAddonCases() {
  for (const hosted of [true, false]) {
    caseTest('SET4-ADD-DT-01', hosted ? 'hosted' : 'standalone', 'the plugin page Add-ons tab renders the occupants of ' + ADDON.pluginSlot + ' (not ' + ADDON.settingsSlot + ') with {registry, hosted: ' + hosted + ', requestRestart}; requestRestart() ' + (hosted ? 'shows' : 'shows no') + ' Restart needed bar', async (t) => {
      const { page, seen } = await addonsPage(t, { hosted })
      assert.deepEqual(page.byAttr(OCCUPANT).map((n) => n.props[OCCUPANT]), [ADDON.pluginSlot])
      assert.equal(seen[ADDON.settingsSlot].length, 0)
      const props = seen[ADDON.pluginSlot].at(-1)
      for (const key of ADDON.props) assert.ok(key in props, 'no prop ' + key)
      assert.equal(props.hosted, hosted)
      assert.equal(typeof props.requestRestart, 'function')
      props.requestRestart()
      await page.settled()
      const bar = page.byAttr(MARK.restart).find((n) => page.shown(n))
      assert.equal(Boolean(bar), hosted)
      if (hosted) assert.ok(page.text([bar]).includes(WORD.restartNeeded))
    })
  }
  for (const [part, bundles, present] of [['row present', [TASKBOARD()], true], ['row absent', [bundle(FIXTURE.plugin)], false]]) {
    caseTest('SET4-ADD-DT-02', part, 'the fishball-taskboard ' + part + ' → its Add-ons card is ' + (present ? 'shown' : 'absent'), async (t) => {
      const { page } = await addonsPage(t, { bundles })
      assert.equal(page.byAttr(MARK.addon, ADDON.taskboardRow).length, present ? 1 : 0)
    })
  }

  // The owner's report (2026-12-07): after a pick the Auto-update model select still showed "—" (saved, never re-read).
  const TB = ADDON.taskboard
  const PICKED = Object.freeze({ provider: 'fbtest-provider', model: 'fbtest-model' })
  /** What GET models tells: rows of one provider, by model id and name; and how the select names one. */
  const rowOf = (model, name) => Object.freeze({ provider: PICKED.provider, model, providerName: 'FB Test', name })
  const labelOf = ({ providerName, name }) => providerName + ' / ' + name
  const listOf = (...models) => ({ status: ROUTE.ok, json: { ok: true, models } })
  const MODEL = rowOf(PICKED.model, 'FB Test Model')
  const PICKED_LABEL = labelOf(MODEL)
  /** The task board's routes over one stored updater model, which a settings POST replaces; GET models gives `list.answer` as it is when asked. */
  const taskboardRoutes = (stored, list = { answer: listOf(MODEL) }) => (world) => {
    const ok = (json) => ({ status: ROUTE.ok, json })
    world.route(TB.board, () => ok({ ok: true, updater: { model: stored } }), { method: ROUTE.get })
    world.route(TB.models, () => list.answer, { method: ROUTE.get })
    world.route(TB.settings, (call) => { stored = call.json()[TB.modelKey]; return ok({ ok: true }) }, { method: ROUTE.post })
  }
  const shownModel = (page) => {
    const select = page.byAttr(MARK.model, TB.field)[0]
    return textOf(page.within(select, (n) => n.tag === 'option' && n.props.value === select.props.value)[0] ?? '')
  }
  for (const [part, stored, choose, expected] of [
    ['off → a model', null, PICKED_LABEL, PICKED_LABEL],
    ['a model → off', PICKED, TB.off, TB.off],
  ]) {
    caseTest('SET4-ADD-ST-01', part, 'picking "' + choose + '" in the task board card\'s Auto-update model posts it and the select then shows "' + expected + '"', async (t) => {
      const { page } = await addonsPage(t, { bundles: [TASKBOARD()], prepare: taskboardRoutes(stored) })
      await page.until(() => shownModel(page) === (stored ? PICKED_LABEL : TB.off))
      const select = page.byAttr(MARK.model, TB.field)[0]
      const option = page.within(select, (n) => n.tag === 'option' && textOf(n) === choose)[0]
      select.props.onChange({ target: { value: option.props.value } })
      await page.settled()
      assert.deepEqual(page.posts(TB.settings), [{ [TB.modelKey]: choose === TB.off ? null : PICKED }])
      await page.until(() => shownModel(page) === expected)
      assert.equal(shownModel(page), expected)
    })
  }

  // ---- "Let Project sessions mark tasks as finished" (DESIGN §46.2; the owner, 2026-12-31 and 2027-01-01)
  /**
   * The board's routes over one stored setting: the view says the choice in force, on while none is stored. `refuse`: the answer a
   * save gets instead of being stored; `loaded`: what the board's view waits for.
   */
  const finishRoutes = (board) => (world) => {
    const ok = (json) => ({ status: ROUTE.ok, json })
    world.route(TB.board, async () => { await board.loaded; return ok({ ok: true, updater: { model: null }, [TB.mayFinishKey]: board.stored ?? true }) }, { method: ROUTE.get })
    world.route(TB.models, () => ok({ ok: true, models: [{ ...PICKED, providerName: 'FB Test', name: 'FB Test Model' }] }), { method: ROUTE.get })
    world.route(TB.settings, (call) => {
      if (board.refuse) return board.refuse
      const body = call.json()
      if (Object.hasOwn(body, TB.mayFinishKey)) board.stored = body[TB.mayFinishKey]
      return ok({ ok: true })
    }, { method: ROUTE.post })
  }
  const taskboardCard = (page) => page.byAttr(MARK.addon, ADDON.taskboardRow)[0]
  /** The switch under its words in `lang`, in the task board's card. */
  const finishSwitch = (page, lang = 'en') => page.within(taskboardCard(page), (n) => n.props[MARK.primitive] === MARK.switch && n.props.label === TB.mayFinish[lang])[0]
  /** The owner's press: a switch answers it with the opposite of what it shows. */
  const pressFinish = (page) => { const { checked, onChange } = finishSwitch(page).props; onChange(!checked) }
  const openFinish = async (t, board, lang) => {
    const { page } = await addonsPage(t, { bundles: [TASKBOARD()], prepare: finishRoutes(board), lang })
    await page.until(() => finishSwitch(page, lang)?.props.disabled !== true)
    return page
  }
  for (const [part, stored, on] of [['never set', undefined, true], ['stored off', false, false], ['stored on', true, true]]) {
    caseTest('SET-MAYFINISH-DT-01', part, 'the switch shows the choice in force on the board: ' + (on ? 'on' : 'off') + '; opening the page writes nothing', async (t) => {
      const page = await openFinish(t, { stored })
      assert.equal(finishSwitch(page).props.checked, on)
      assert.deepEqual(page.posts(TB.settings), [])
    })
  }
  for (const [part, stored] of [['off', false], ['on', true]]) {
    caseTest('SET-MAYFINISH-ST-02', 'the board says ' + part, 'until the board is loaded the switch shows on and cannot be pressed; then it shows the board\'s choice and can be', async (t) => {
      const gate = deferred()
      const { page } = await addonsPage(t, { bundles: [TASKBOARD()], prepare: finishRoutes({ stored, loaded: gate.promise }) })
      assert.ok(await page.until(() => finishSwitch(page) !== undefined), 'the switch is drawn')
      const before = finishSwitch(page).props
      assert.deepEqual([before.checked, before.disabled], [true, true])
      gate.resolve()
      assert.ok(await page.until(() => finishSwitch(page).props.disabled !== true), 'it can be pressed')
      assert.equal(finishSwitch(page).props.checked, stored)
      assert.deepEqual(page.posts(TB.settings), [])
    })
  }
  caseTest('SET-MAYFINISH-ST-01', 'off, then on', 'from a board that stored no choice: each press posts the opposite of what the switch shows, that one setting alone, to the board\'s settings route, and the switch then shows what the board stored', async (t) => {
    const board = { stored: undefined }
    const page = await openFinish(t, board)
    for (const on of [false, true]) {
      assert.equal(finishSwitch(page).props.checked, !on, 'before the press')
      pressFinish(page)
      assert.ok(await page.until(() => finishSwitch(page).props.checked === on), 'the switch shows ' + on)
      assert.equal(board.stored, on)
    }
    assert.deepEqual(page.posts(TB.settings), [{ [TB.mayFinishKey]: false }, { [TB.mayFinishKey]: true }])
    assert.deepEqual(page.phrases(taskboardCard(page)), [], 'no failure is shown')
  })
  const REFUSED = Object.freeze([['the board refuses it', { status: ROUTE.ok, json: { ok: false, code: 'fbtest-refused' } }], ['the route fails', { status: 500, json: { ok: false } }]])
  for (const [part, refuse] of REFUSED) {
    caseTest('SET-MAYFINISH-DT-02', part, 'a save that fails is told under the card in the same words as a failed save of its neighbour, the auto-update model; the switch goes on showing what is stored, and the next save that works clears the failure', async (t) => {
      const board = { stored: false, refuse }
      const page = await openFinish(t, board)
      pressFinish(page)
      assert.ok(await page.until(() => page.phrases(taskboardCard(page)).length > 0), 'the failure is told')
      const told = page.phrases(taskboardCard(page))
      assert.equal(finishSwitch(page).props.checked, false)

      const neighbour = await openFinish(t, { stored: false, refuse })
      const select = neighbour.byAttr(MARK.model, TB.field)[0]
      select.props.onChange({ target: { value: neighbour.within(select, (n) => n.tag === 'option' && textOf(n) === PICKED_LABEL)[0].props.value } })
      assert.ok(await neighbour.until(() => neighbour.phrases(taskboardCard(neighbour)).length > 0), 'its neighbour\'s failure is told')
      assert.deepEqual(told, neighbour.phrases(taskboardCard(neighbour)))

      delete board.refuse
      pressFinish(page)
      assert.ok(await page.until(() => finishSwitch(page).props.checked === true && page.phrases(taskboardCard(page)).length === 0), 'saved, and the failure is gone: ' + show(page.phrases(taskboardCard(page))))
    })
  }
  for (const [lang, sentence, accepts] of [['en', /[.!?](?=\s|$)/g, /\bonly once you accept\b/i], ['zh', /[。！？]/g, /你同意才/]]) {
    caseTest('SET-MAYFINISH-EP-01', lang, 'the row is named in the owner\'s words, and its hint is one sentence that says what holds while it is off', async (t) => {
      const page = await openFinish(t, { stored: false }, lang)
      const row = finishSwitch(page, lang)
      assert.ok(row, 'a switch named ' + TB.mayFinish[lang])
      assert.ok(textOf(taskboardCard(page)).includes(TB.mayFinish[lang]), 'the words stand beside it')
      const hint = page.within(taskboardCard(page), (n) => n.tag === 'button' && n.props['aria-label'] === TB.mayFinish[lang] && n.props[MARK.hint] !== undefined)[0]?.props[MARK.hint] ?? ''
      assert.equal(hint.match(sentence), null, 'one sentence, and no full stop (the owner\'s interface rules): ' + hint)
      assert.match(hint, accepts)
    })
  }

  // ---- the Auto-update model's list while the card is shown (1.6.0)
  const [RENAMED, REMOVED, ADDED] = [rowOf(MODEL.model, 'FB Test Renamed'), rowOf('fbtest-removed', 'FB Test Removed'), rowOf('fbtest-added', 'FB Test Added')]
  /** The Add-ons tab with the task board's card, `stored` as its chosen model and `list` as the task board's model list. */
  const modelsPage = async (t, list, stored = null) => (await addonsPage(t, { bundles: [TASKBOARD()], prepare: taskboardRoutes(stored, list) })).page
  const autoModel = (page) => page.select(MARK.model, TB.field)
  const reads = (page) => page.world.fetches.filter(({ path }) => path === new URL(TB.models, FIXTURE.base).pathname).length
  /** The select offers "—" and these models, and nothing was saved. */
  function assertOffers(page, models, when) {
    assert.deepEqual(page.offered(autoModel(page)), [TB.off, ...models.map(labelOf)].map((text) => [text, true]), when)
    assert.deepEqual(page.posts(TB.settings), [], when + ': saved')
  }
  for (const event of DSH.catalogEvents) {
    caseTest('SET4-ADD-DT-03', event[0], event[0] + ' while the card is shown → the Auto-update model select offers the added model and no longer the removed one, and shows the chosen one by its new name; nothing is saved', async (t) => {
      const list = { answer: listOf(MODEL, REMOVED) }
      const page = await modelsPage(t, list, PICKED)
      assertOffers(page, [MODEL, REMOVED], 'opened')
      list.answer = listOf(RENAMED, ADDED)
      await page.tells(event)
      assertOffers(page, [RENAMED, ADDED], event[0])
      assert.equal(shownModel(page), labelOf(RENAMED))
    })
  }
  for (const [how, answer] of TB.failures) {
    caseTest('SET4-ADD-ST-02', how, 'the first read fails (' + how + ') → the row says ' + WORD.unavailable + '; an event with a good answer → the models are offered; an event whose read fails → they stay', async (t) => {
      const list = { answer }
      const page = await modelsPage(t, list)
      const unavailable = () => textOf(page.byAttr(MARK.addon, ADDON.taskboardRow)[0]).includes(WORD.unavailable)
      assert.equal(unavailable(), true)
      list.answer = listOf(MODEL)
      await page.tells()
      assertOffers(page, [MODEL], 'read')
      list.answer = answer
      await page.tells()
      assertOffers(page, [MODEL], 'a later read failed')
      assert.equal(unavailable(), false)
    })
  }
  caseTest('SET4-ADD-DT-04', 'two reads overlap', 'two events, the second one\'s read is answered first → its list stays when the first one\'s older list comes', async (t) => {
    const list = { answer: listOf(MODEL) }
    const page = await modelsPage(t, list)
    const [older, newer] = [deferred(), deferred()]
    for (const { promise } of [older, newer]) { list.answer = promise; await page.tells() }
    newer.resolve(listOf(MODEL, ADDED))
    await page.settled()
    assertOffers(page, [MODEL, ADDED], 'after the newer')
    older.resolve(listOf(MODEL, REMOVED))
    await page.settled()
    assertOffers(page, [MODEL, ADDED], 'after the older')
  })
  for (const [how, leave] of [['the page closes', (page) => page.closeConfig()], ['another tab is opened', (page) => page.selectTab(TAB.plugins)]]) {
    caseTest('SET4-ADD-ST-03', how, how + ' while the models are read → the card\'s listeners are gone, no event reads the list, and the late answer changes nothing', async (t) => {
      const list = { answer: listOf(MODEL) }
      const page = await modelsPage(t, list)
      const { world } = page
      const late = deferred()
      list.answer = late.promise
      await page.tells()
      assert.equal(reads(page), 2, 'the shown card reads once when it opens and once for an event')
      await leave(page)
      for (const [event] of DSH.catalogEvents) assert.ok(!page.listening().includes(event), 'still hears ' + event)
      const before = [reads(page), world.staleUpdates, [...world.console], [...world.errors]]
      for (const event of DSH.catalogEvents) await page.tells(event)
      late.resolve(listOf(ADDED))
      await page.settled()
      assert.deepEqual([reads(page), world.staleUpdates, world.console, world.errors], before)
    })
  }

  caseTest('SET4-PLG-EP-01', 'bundle partitions', 'Plugins lists only installed non-official bundles, in order: fishball-core with Built in and no switch, every other with its switch showing its state', async (t) => {
    const bundles = [bundle(CORE.bundle), bundle(FIXTURE.officialPlugin, { official: true }), bundle(FIXTURE.plugin, { enabled: false }), bundle(FIXTURE.notInstalled, { installed: false })]
    const { page } = await addonsPage(t, { bundles, tab: TAB.plugins })
    const items = page.byAttr(MARK.plugin)
    assert.deepEqual(items.map((n) => n.props[MARK.plugin]), [CORE.bundle, FIXTURE.plugin])
    const switchOf = (item) => page.within(item, (n) => n.props[MARK.primitive] === MARK.switch)[0]
    assert.ok(page.text([items[0]]).includes(WORD.builtIn), 'core is not Built in')
    assert.equal(switchOf(items[0]), undefined, 'core has a switch')
    assert.equal(switchOf(items[1])?.props.checked, false, show(switchOf(items[1])?.props))
  })
  for (const [part, enabled, rowIds, listed] of [
    ['disabled, every row carried', false, [MEMBER.carriedRow], false],
    ['disabled, a row not carried', false, [MEMBER.carriedRow, MEMBER.ownRow], true],
    ['enabled, every row carried', true, [MEMBER.carriedRow], true],
  ]) {
    caseTest('SET4-PLG-DT-01', part, 'a member bundle ' + part + ' by the enabled fishball-core → Plugins ' + (listed ? 'lists it with its switch showing ' + enabled : 'does not list it'), async (t) => {
      const bundles = [bundle(CORE.bundle, { rows: rowsOf(CORE.bundle, MEMBER.carriedRow) }), bundle(MEMBER.bundle, { enabled, rows: rowsOf(...rowIds) })]
      const { page } = await addonsPage(t, { bundles, tab: TAB.plugins })
      assert.deepEqual(page.byAttr(MARK.plugin).map((n) => n.props[MARK.plugin]), listed ? [CORE.bundle, MEMBER.bundle] : [CORE.bundle])
      if (!listed) return
      const toggle = page.within(page.byAttr(MARK.plugin, MEMBER.bundle)[0], (n) => n.props[MARK.primitive] === MARK.switch)[0]
      assert.equal(toggle?.props.checked, enabled, show(toggle?.props))
    })
  }
  caseTest('SET4-PLG-UC-01', 'switch', 'turning a plugin switch on asks the plugin manager of DSH to enable that bundle', async (t) => {
    const { page } = await addonsPage(t, { bundles: [bundle(CORE.bundle), bundle(FIXTURE.plugin, { enabled: false })], tab: TAB.plugins })
    const item = page.byAttr(MARK.plugin, FIXTURE.plugin)[0]
    page.within(item, (n) => n.props[MARK.primitive] === MARK.switch)[0].props.onChange(true)
    await page.settled()
    assert.deepEqual(page.world.manager.calls.filter((c) => c.name === 'setBundleEnabled').map((c) => c.args), [[FIXTURE.plugin, true]])
  })
}
