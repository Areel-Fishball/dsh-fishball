/**
 * The Fishball-page header entry and the `#view=settings` continuation (old test/v3/fishball-core/
 * settings with CLIENTS.both: SET3-UC-07 main 1 / F-UI ids, SET3-BVA-03 entries, SET3-DT-02/04,
 * SET3-UC-08, SET3-EP-05, SET3-ST-04, SET3-UC-10's entries halves (main 3: held by the exact per-locale
 * labels), UIPF-ENTRY-EP-01 / ST-01). Since F-UI the entry is fishball-ui's (client.entries.js); what it opens is core's own settings page (its bundle
 * `fishball-core`, served by core's client.js). Requirements 7, 8 and 10 of F-SETTINGS, UI-POLISH-F §5.
 * DSH's own Settings has no entry here any more (the owner, 2026-12-30), so SET3-DT-03, its launcher, is retired.
 *
 * Techniques: DT (SET3-DT-02 pluginNavigation present / absent; SET3-DT-04 the active panel when the session mark arrives), EP (SET3-EP-05 fragments; UIPF-ENTRY-EP-01
 * entry × language), ST (SET3-ST-04 the session mark again; UIPF-ENTRY-ST-01 hover), BVA (exactly one
 * entry). Level: component: fishball-test-helpers/scripted-page with core's and fishball-ui's real
 * clients (by name), DSH's own SettingsFormModel and stand-in primitives.
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { STAND_IN, DESIGN } from 'fishball-test-helpers/dsh-primitives'
import { exportPath } from 'fishball-test-helpers/packages'
import { DSH_PAGE, createWorld, loadPage } from 'fishball-test-helpers/scripted-page'
import { show } from '../support/cases.mjs'
import { NAMES } from '../support/names.mjs'
import { ENTRIES } from './constants.mjs'

const CLIENTS = Object.freeze({
  both: () => [{ id: NAMES.core, file: exportPath(NAMES.core, ENTRIES.clientExport) }, { id: NAMES.ui, file: exportPath(NAMES.ui, ENTRIES.clientExport) }],
  coreOnly: () => [{ id: NAMES.core, file: exportPath(NAMES.core, ENTRIES.clientExport) }],
})
const subtree = (node) => [node, ...(node.children ?? []).filter((c) => typeof c !== 'string').flatMap(subtree)]
/** The world's settings-navigation calls named by `expected`, to compare with it. */
const calls = (world, expected) => Object.fromEntries(Object.keys(expected).map((key) => [key, world[key]]))
const texts = (node) => (typeof node === 'string' ? [node.trim()].filter(Boolean) : (node.children ?? []).flatMap(texts))

/**
 * The Fishball page: both clients, core's namespace served (its settings page) and `<html data-fishball-page>`.
 */
async function entriesPage(t, { lang = ENTRIES.lang, clients = CLIENTS.both(), ...options } = {}) {
  const w = createWorld({ clients, lang, namespaces: { [NAMES.core]: {} }, ...options })
  w.html.setAttribute(ENTRIES.pageMark, '')
  const page = await loadPage(t, w)
  const settingsOpens = () => w.openBundle.length + w.selectPanel.filter((id) => id === DSH_PAGE.pluginsPanel).length
  async function entry(which) {
    const headers = await page.headers()
    const found = headers.find((h) => page.byAttr(ENTRIES.hook, which, h.tree).length > 0)
    assert.ok(found, `no header action carries ${ENTRIES.hook}="${which}"; ids ${show(headers.map((h) => h.id))}`)
    const node = () => page.byAttr(ENTRIES.hook, which, w.shim.treeOf(found.key))[0]
    return { ...found, node, tree: () => w.shim.treeOf(found.key) }
  }
  async function press(e) {
    const node = e.node()
    const target = node.props.onClick ? node : page.find((n) => n.tag === ENTRIES.button && n.props.onClick, [node])[0]
    assert.ok(target, 'the entry has nothing to press')
    await page.press(target)
  }
  const markSession = async (value = '') => { w.html.setAttribute(ENTRIES.sessionMark, value); await page.settled() }
  return { world: w, page, entry, press, settingsOpens, markSession }
}

export function registerEntryCases() {
  caseTest('SET3-UC-07', 'main 1 / F-UI ids', `exactly one header entry (SET3-BVA-03), ${ENTRIES.action.fishball.id} (order ${ENTRIES.action.fishball.order})`, async (t) => {
    const p = await entriesPage(t)
    const headers = await p.page.headers()
    const registered = p.world.headerEntries().map((e) => e.options)
    assert.deepEqual(registered.map((o) => o.id), [ENTRIES.action.fishball.id], 'the header ids')
    for (const [which, action] of Object.entries(ENTRIES.action)) {
      assert.equal(headers.flatMap((h) => p.page.byAttr(ENTRIES.hook, ENTRIES.which[which], h.tree)).length, 1, which)
      assert.equal((await p.entry(ENTRIES.which[which])).id, action.id, which)
      assert.equal(registered.find((o) => o.id === action.id)?.order, action.order, which + ' order')
    }
  })
  caseTest('SET3-UC-07', 'F-UI core only', "core's client alone: its settings page registers; no Fishball-page header entry and no view=settings open", async (t) => {
    const p = await entriesPage(t, { clients: CLIENTS.coreOnly(), hash: ENTRIES.continuation })
    assert.equal(p.world.configEntries(NAMES.core).length, 1, "core's settings page entry")
    const headers = await p.page.headers()
    for (const which of Object.values(ENTRIES.which)) assert.equal(headers.flatMap((h) => p.page.byAttr(ENTRIES.hook, which, h.tree)).length, 0, which)
    assert.equal(p.settingsOpens(), 0)
  })
  // DT: pluginNavigation present / absent, reached by a press (SET3-DT-02) or by #view=settings at load (SET3-UC-08).
  for (const [id, row, title, options, press, expected] of [
    ['SET3-DT-02', 1, `pluginNavigation present → openBundle('${NAMES.core}'), no selectPanel`, {}, true, { openBundle: [NAMES.core], selectPanel: [] }],
    ['SET3-DT-02', 2, `pluginNavigation absent → layout.selectPanel('${DSH_PAGE.pluginsPanel}'), nothing else`, { navigation: false }, true, { selectPanel: [DSH_PAGE.pluginsPanel], opened: [] }],
    ['SET3-UC-08', 'main 1', "#view=settings at load → core's settings page opens once (the Fishball-settings action)", { hash: ENTRIES.continuation }, false, { openBundle: [NAMES.core] }],
    ['SET3-UC-08', 'main 1 nav', `#view=settings without pluginNavigation → selectPanel('${DSH_PAGE.pluginsPanel}') once`, { hash: ENTRIES.continuation, navigation: false }, false, { selectPanel: [DSH_PAGE.pluginsPanel] }],
  ]) {
    caseTest(id, row, title, async (t) => {
      const p = await entriesPage(t, options)
      if (press) await p.press(await p.entry(ENTRIES.which.fishball))
      assert.deepEqual(calls(p.world, expected), expected)
    })
  }
  for (const lang of ENTRIES.langs) {
    caseTest('UIPF-ENTRY-EP-02', lang, `(${lang}) nothing is left of the DSH settings entry: not in the header, the words or the style sheets`, async (t) => {
      const p = await entriesPage(t, { lang })
      const headers = await p.page.headers()
      assert.ok(headers.every((h) => h.id !== ENTRIES.gone.id))
      assert.deepEqual(headers.flatMap((h) => p.page.find((n) => ENTRIES.gone.words.test([n.props['aria-label'], n.props.title, ...texts(n)].join(' ')), h.tree)), [])
      const words = p.world.localeRegistrations.filter((r) => r.ns === ENTRIES.locale).flatMap((r) => Object.values(r.dicts).flatMap(Object.values))
      assert.deepEqual(words.filter((word) => ENTRIES.gone.words.test(word)), [])
      assert.deepEqual(p.world.page.styleTexts().filter((css) => css.includes(ENTRIES.gone.style)), [])
    })
  }
  for (const [rule, title, between, opens] of [
    [1, 'active panel still Plugins when the session mark arrives → opens again (2 in all)', () => {}, 2],
    [2, 'active panel none when the session mark arrives → opens again (2 in all)', (w) => w.setActivePanel(null), 2],
    [3, 'the owner moved to another panel first → no second open (1 in all)', (w) => w.setActivePanel(ENTRIES.otherPanel), 1],
  ]) {
    caseTest('SET3-DT-04', rule, title, async (t) => {
      const p = await entriesPage(t, { hash: ENTRIES.continuation })
      between(p.world)
      await p.markSession()
      assert.equal(p.settingsOpens(), opens, show({ openBundle: p.world.openBundle, selectPanel: p.world.selectPanel }))
    })
  }
  caseTest('SET3-ST-04', 1, 'session marked → marked again, removed and set again: no further open (only the first mark counts)', async (t) => {
    const p = await entriesPage(t, { hash: ENTRIES.continuation })
    await p.markSession()
    const after = p.settingsOpens()
    await p.markSession(ENTRIES.again)
    p.world.html.removeAttribute(ENTRIES.sessionMark)
    await p.markSession()
    assert.equal(p.settingsOpens(), after)
  })
  caseTest('SET3-EP-05', 'fragments', `no fragment but exactly #view=settings opens anything, at load or at the session mark (${ENTRIES.fragments.map(([row]) => row).join(', ')}, and view=settings in the query)`, async (t) => {
    const opens = {}
    for (const [row, options] of [...ENTRIES.fragments.map(([row, hash]) => [row, { hash }]), ['query', { base: ENTRIES.queryBase }]]) {
      const p = await entriesPage(t, options)
      await p.markSession()
      opens[row] = p.settingsOpens()
    }
    assert.deepEqual(Object.entries(opens).filter(([, n]) => n !== 0), [])
  })
  caseTest('SET3-UC-10', 'A1', 'configForms missing: the Fishball-page entry still registers; nothing fails', async (t) => {
    const p = await entriesPage(t, { omit: [ENTRIES.configForms] })
    const headers = await p.page.headers()
    for (const which of Object.values(ENTRIES.which)) assert.ok(headers.some((h) => p.page.byAttr(ENTRIES.hook, which, h.tree).length > 0), which)
    assert.deepEqual(p.world.failedFibers, [])
    assert.deepEqual(p.world.errors, [])
  })
  caseTest('SET3-UC-10', 'F-UI locale', `the entry reads its words from the locale namespace ${ENTRIES.locale} (en and zh, same keys)`, async (t) => {
    const p = await entriesPage(t)
    const mine = p.world.localeRegistrations.filter((r) => r.ns === ENTRIES.locale)
    assert.ok(mine.length > 0, show(p.world.localeRegistrations.map((r) => r.ns)))
    for (const r of mine) assert.deepEqual(Object.keys(r.dicts.zh ?? {}).sort(), Object.keys(r.dicts.en ?? {}).sort())
    const entries = p.world.headerEntries().filter((e) => Object.values(ENTRIES.action).some((a) => a.id === e.options.id))
    assert.deepEqual(entries.map((e) => e.options.locale), entries.map(() => ENTRIES.locale))
  })
  // EP entry × language on one page per language; the exact labels per locale also prove the locale is read (SET3-UC-10 main 3).
  for (const lang of ENTRIES.langs) {
    caseTest('UIPF-ENTRY-EP-01', lang, `(${lang}) the entry is an icon-only button whose aria-label and Tooltip are its exact label, side ${ENTRIES.side}`, async (t) => {
      const p = await entriesPage(t, { lang })
      for (const which of Object.values(ENTRIES.which)) {
        const label = ENTRIES.labels[lang][which]
        const node = (await p.entry(which)).node()
        assert.equal(node.tag, ENTRIES.button, which)
        const svgs = subtree(node).filter((n) => n.tag === ENTRIES.svg)
        assert.equal(svgs.length, 1, which)
        assert.equal(String(svgs[0].props['aria-hidden']), DESIGN.hidden)
        assert.deepEqual(texts(node), [], which + ': icon only')
        assert.equal(node.props['aria-label'], label)
        assert.equal(node.props[STAND_IN.tooltip], label)
        assert.equal(node.props[STAND_IN.tooltipSide], ENTRIES.side)
        assert.match(String(svgs[0].props[STAND_IN.primitive]), ENTRIES.glyph[which])
      }
    })
  }
  caseTest('UIPF-ENTRY-ST-01', 'tooltip', "an entry's Tooltip shows on hover with its label and goes on leave", async (t) => {
    const p = await entriesPage(t)
    const e = await p.entry(ENTRIES.which.fishball)
    const tips = () => p.page.find((n) => n.props.role === DESIGN.tooltipRole, p.page.all())
    assert.deepEqual(tips(), [])
    e.node().props.onMouseEnter?.({})
    await p.page.settled()
    assert.deepEqual(tips().map((n) => texts(n).join(' ')), [ENTRIES.labels.en.fishball])
    e.node().props.onMouseLeave?.({})
    await p.page.settled()
    assert.deepEqual(tips(), [])
  })
}
