/**
 * The header corner and Settings (TBV-*; the user's U1–U7 of 2026-11-29, C §4, DIR): Home's title bar and icon-only gear,
 * Settings' content and its one icon-only Back, and its model list following DSH's; rendered, the corner (360 / 320 px) and the gear's hover / focus look.
 */
import assert from 'node:assert/strict'
import { after } from 'node:test'
import { stopBrowser } from 'fishball-test-helpers/browser'
import { caseTest } from 'fishball-test-helpers/cases'
import { menuChoices } from 'fishball-test-helpers/menu-choice'
import { contains, findAll, textOf } from 'fishball-test-helpers/react-shim'
import { deferred } from 'fishball-test-helpers/wait'
import { parseColour } from 'fishball-test-helpers/wcag'
import { inputs } from '../system/cases.mjs'
import { MODEL_EVENTS } from '../system/constants.mjs'
import { AUTO_JUDGE, BOUND, COPY, DIR, FIXTURE, HARNESS, HOME, HOOK, PSEUDO, R3, TASKBOARD, THEME, V3 } from './constants.mjs'
import { board, boardTab, inChromium, project, task } from './page.mjs'
import { evidence, show, tr } from './board-readers.mjs'

const near = (a, b, tolerance) => Math.abs(a - b) <= tolerance
/** The tab at Home with two tasks (paused: the board's pause view). */
async function onHome(c, { lang, paused = null, omit, updater = { model: null } } = {}) {
  const tab = await boardTab(c, { open: null, lang, omit })
  await tab.deliver({ ...board([task(1), task(2)]), paused, updater })
  assert.equal(tab.byAttr(HOME.hook.sticky).length, 1, 'precondition: Home is drawn')
  return tab
}
const gear = (tab) => tab.action(HOOK.settingsAction)
const back = (tab) => tab.action(HOOK.backAction)
const settingsScreen = (tab) => tab.byAttr(HOOK.settingsScreen)[0]
const openSettings = async (tab) => { await tab.press(gear(tab)[0], 'settings gear'); assert.ok(settingsScreen(tab), 'precondition: the settings screen opened') }

/** U1/U2: one icon-only button: aria-label `label`, svg content, no visible text; its tooltip on hover reads `label`. */
async function assertIconOnly(tab, nodes, label, what) {
  assert.equal(nodes.length, 1, what + ': exactly one, found ' + nodes.length)
  const [button] = nodes
  assert.equal(button.tag, HOOK.button, what + ' is a <button>')
  assert.equal(button.props[HOOK.ariaLabel], label, what + ' aria-label')
  assert.ok(tab.walk().some(({ node }) => node.tag === HOOK.svg && contains(button, node)), what + ' holds an svg icon')
  assert.equal(textOf(button).trim(), '', what + ' shows visible text: ' + show(textOf(button)))
  await tab.hover(button)
  const tips = tab.all().filter((n) => n.props.role === HOOK.tooltipRole)
  assert.ok(tips.some((n) => textOf(n).trim() === label), what + ': no tooltip "' + label + '" on hover: ' + show(tips.map(textOf)))
}
/** U2: the back controls of a screen: [data-fishball-action=back] and any button named or reading "back". */
const backControls = (tab) => tab.buttons().filter((b) => b.props[HOOK.action] === HOOK.backAction || COPY.backWord.test(String(b.props[HOOK.ariaLabel] ?? '')) || COPY.backWord.test(textOf(b)))
const names = (nodes) => nodes.map((b) => textOf(b).trim() || String(b.props[HOOK.ariaLabel] ?? ''))

/**
 * Page-side (plain source): the corner control [data-fishball-action=arg.action]'s box, the screen root's content box
 * (padding and border excluded), the header row (the control's nearest ancestor holding the screen's h2) and that h2's
 * box; the control's computed colour and background.
 */
function cornerProbe(arg) {
  const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height } }
  const el = document.querySelector('[data-fishball-action="' + arg.action + '"]')
  if (!el) return { missing: arg.action }
  const root = document.querySelector('[data-fishball-taskboard]')
  const [rs, rb] = [getComputedStyle(root), box(root)]
  const content = { left: rb.left + parseFloat(rs.paddingLeft) + parseFloat(rs.borderLeftWidth), right: rb.right - parseFloat(rs.paddingRight) - parseFloat(rs.borderRightWidth) }
  let header = el.parentElement
  while (header && header !== root && !header.querySelector('h2')) header = header.parentElement
  const heading = header?.querySelector('h2')
  const s = getComputedStyle(el)
  return { control: box(el), root: content, header: header ? box(header) : null, heading: heading ? box(heading) : null, color: s.color, bg: s.backgroundColor }
}

export function registerCornerCases() {
  after(stopBrowser)

  caseTest('TBV-UC-01', 'gear', '(DIR) Home\'s title bar is the fish and the Default Project name "' + V3.defaultName + '" (main is Default\'s session) in the cockpit band, with no directory, Back or Delete project; one icon-only gear [data-fishball-action=settings] there (aria-label and tooltip "' + COPY.settings + '", svg, no visible text); no text button ' + show(COPY.forbiddenButtons), async (c) => {
    const tab = await onHome(c)
    const band = tab.byAttr(HOME.hook.sticky)[0]
    assert.ok(tab.walk().some(({ node }) => node.tag === HOOK.svg && contains(band, node)) && textOf(band).includes(V3.defaultName), 'the fish and the Default Project name: ' + textOf(band).slice(0, 120))
    assert.ok(!textOf(band).includes(DIR.copy.title), 'no "' + DIR.copy.title + '" title while the board has a Default Project: ' + textOf(band).slice(0, 120))
    assert.deepEqual([tab.byAttr(V3.hook.breadcrumb).length, back(tab).length, tab.action(DIR.action.deleteProject).length], [0, 0, 0], 'no directory, Back or Delete project on Home')
    assert.ok(gear(tab)[0] && contains(band, gear(tab)[0]), 'the gear sits in Home\'s cockpit band')
    await assertIconOnly(tab, gear(tab), COPY.settings, 'the settings gear')
    assert.deepEqual(names(tab.buttons()).filter((n) => COPY.forbiddenButtons.includes(n)), [], 'forbidden text buttons')
  })
  // R-A (taskboard-project-entry, 2026-12-20): the title is the Default Project's live name; with no Default Project on
  // the board it falls back to "Task board".
  caseTest('TBV-UC-01', 'title follows Default', '(R-A) Home\'s cockpit band title follows a live rename of the Default Project; a board with no Default Project titles it "' + DIR.copy.title + '"', async (c) => {
    const renamed = 'fbtest renamed default'
    const tab = await onHome(c)
    const view = board([task(1), task(2)])
    await tab.deliver({ ...view, revision: 2, projects: view.projects.map((p) => (p.id === V3.defaultId ? { ...p, name: renamed } : p)) })
    const band = () => textOf(tab.byAttr(HOME.hook.sticky)[0])
    assert.ok(band().includes(renamed) && !band().includes(V3.defaultName), 'the renamed Default title: ' + band().slice(0, 120))
    const other = project('p_fbtest_other', 'fbtest other')
    const bare = board([task(3, { project: other })], [other])
    await tab.deliver({ ...bare, revision: 3, defaultProjectId: null, projects: bare.projects.filter((p) => p.id !== V3.defaultId) })
    assert.ok(band().includes(DIR.copy.title), 'no Default Project: the "' + DIR.copy.title + '" title: ' + band().slice(0, 120))
  })
  caseTest('TBV-ST-01', 'Home → Settings → Home', 'the gear opens [data-fishball-settings] (paused board): the model picker and Resume, no "' + COPY.imported + '", no [data-fishball-review], no "' + COPY.judge + '"; its one back control is icon-only "Back", which returns to Home', async (c) => {
    const tab = await onHome(c, { paused: { reason: 'owner-stop', at: 1 } })
    await openSettings(tab)
    const screen = [settingsScreen(tab)]
    assert.equal(tab.byAttr(HOOK.updaterModel, undefined, screen).length, 1, 'the auto-update model picker')
    const buttons = names(tab.buttons(screen))
    assert.ok(buttons.includes(COPY.resume) && !buttons.includes(COPY.imported), 'Resume, no imported tasks: ' + show(buttons))
    assert.equal(tab.byAttr(HOOK.review).length, 0, 'a [' + HOOK.review + '] control in settings')
    assert.ok(!tab.text().includes(COPY.judge), 'settings mentions "' + COPY.judge + '"')
    await assertIconOnly(tab, back(tab), COPY.back, 'the settings back button')
    assert.deepEqual(names(backControls(tab)), [COPY.back], 'one back control')
    await tab.press(back(tab)[0], 'back button')
    assert.deepEqual([tab.byAttr(HOME.hook.sticky).length, settingsScreen(tab), gear(tab).length], [1, undefined, 1], 'Home again')
  })
  // J §7 (the procedure auto-judge, 2026-12-07): the Auto-update model's privacy note is one sentence (R3-P2's long
  // disclosure is gone), in both locales.
  for (const lang of Object.keys(AUTO_JUDGE.privacy)) {
    caseTest('TBJ-V-01', 'privacy note ' + lang, '(' + lang + ') the settings screen\'s auto-update privacy note is exactly "' + AUTO_JUDGE.privacy[lang] + '"; the old step disclosure is gone', async (c) => {
      const tab = await onHome(c, { lang })
      await openSettings(tab)
      const screen = settingsScreen(tab)
      assert.ok(findAll([screen], (n) => textOf(n).trim() === AUTO_JUDGE.privacy[lang]).length > 0, 'a note reading exactly the sentence: ' + textOf(screen))
      assert.ok(!textOf(screen).includes(AUTO_JUDGE.oldDisclosure[lang]), 'the old disclosure: ' + textOf(screen))
    })
  }

  // ------------------------------------------------------------------ the model list while Settings is open (1.6.0)
  const [CHOSEN, RENAMED] = ['Fbtest Chosen', 'Fbtest Renamed'].map((name) => FIXTURE.model('fbtest-chosen', name))
  const [REMOVED, ADDED] = [FIXTURE.model('fbtest-removed', 'Fbtest Removed'), FIXTURE.model('fbtest-added', 'Fbtest Added')]
  const listOf = (...models) => ({ status: HARNESS.ok, json: { ok: true, models } })
  const FAILS = Object.freeze([['an answer of 503', R3.unavailable], ['a lost connection', 'reject']])
  /** Settings open over GET models answering `list.answer` as it is when asked; the model CHOSEN is saved. */
  async function modelSettings(c, list, options) {
    const tab = await onHome(c, { updater: { model: { provider: CHOSEN.provider, model: CHOSEN.model } }, ...options })
    tab.answer(TASKBOARD.models, () => list.answer)
    await openSettings(tab)
    return tab
  }
  const tells = async (tab, [event, ...args]) => { tab.world.emitRemote(event, ...args); await tab.settle() }
  const reads = (tab) => tab.fetches().filter(({ path }) => path === TASKBOARD.models).length
  const hears = (tab) => MODEL_EVENTS.map(([event]) => event).filter((event) => tab.world.remoteEvents.some((one) => one.live && one.event === event))
  /** The select offers Off and these models, and shows the chosen one by the name the list gives it. */
  async function assertOffers(tab, models, when) {
    const [select] = tab.byAttr(HOOK.updaterModel)
    const choices = menuChoices({ nodes: () => tab.tree(), press: (node) => tab.press(node) })
    const label = ({ providerName, name }) => providerName + ' / ' + name
    assert.deepEqual(await choices.offered(select), [COPY.modelOff, ...models.map(label)].map((text) => [text, true]), when)
    assert.deepEqual([choices.chosen(select)], models.filter(({ model }) => model === CHOSEN.model).map(label), when + ': chosen')
  }
  caseTest('TBV-DT-02', 'each event', 'Settings is open and DSH\'s remote says any one of ' + MODEL_EVENTS.map(([event]) => event).join(', ') + ' → the Auto-update model select offers the added model and no longer the removed one, and shows the chosen one by its new name', async (c) => {
    await inputs(MODEL_EVENTS, async (...event) => {
      const list = { answer: listOf(CHOSEN, REMOVED) }
      const tab = await modelSettings(c, list)
      await assertOffers(tab, [CHOSEN, REMOVED], 'opened')
      list.answer = listOf(RENAMED, ADDED)
      await tells(tab, event)
      await assertOffers(tab, [RENAMED, ADDED], 'told')
    })
  })
  caseTest('TBV-ST-02', 'a read fails', 'the first read fails → "' + COPY.modelsUnread + '"; an event with a good answer → the models are offered; an event whose read fails → they stay', async (c) => {
    await inputs(FAILS, async (_how, answer) => {
      const list = { answer }
      const tab = await modelSettings(c, list)
      const unread = () => textOf(settingsScreen(tab)).includes(COPY.modelsUnread)
      assert.equal(unread(), true)
      list.answer = listOf(CHOSEN)
      await tells(tab, MODEL_EVENTS[0])
      await assertOffers(tab, [CHOSEN], 'read')
      list.answer = answer
      await tells(tab, MODEL_EVENTS[0])
      await assertOffers(tab, [CHOSEN], 'a later read failed')
      assert.equal(unread(), false)
    })
  })
  caseTest('TBV-DT-03', 'two reads overlap', 'two events, the second one\'s read is answered first → its list stays when the first one\'s older list comes', async (c) => {
    const list = { answer: listOf(CHOSEN) }
    const tab = await modelSettings(c, list)
    const [older, newer] = [deferred(), deferred()]
    for (const { promise } of [older, newer]) { list.answer = promise; await tells(tab, MODEL_EVENTS[0]) }
    for (const [read, models] of [[newer, [CHOSEN, ADDED]], [older, [CHOSEN, REMOVED]]]) {
      read.resolve(listOf(...models))
      await tab.settle()
      await assertOffers(tab, [CHOSEN, ADDED], read === newer ? 'after the newer' : 'after the older')
    }
  })
  caseTest('TBV-ST-03', 'Settings is left', 'Back, or the tab closes, while the models are read → nothing listens any more, no event reads the list, and the late answer changes nothing', async (c) => {
    await inputs([['Back', (tab) => tab.press(back(tab)[0], 'back button')], ['the tab closes', (tab) => tab.unmount()]], async (_how, leave) => {
      const list = { answer: listOf(CHOSEN) }
      const tab = await modelSettings(c, list)
      const { world } = tab
      assert.deepEqual(hears(tab), MODEL_EVENTS.map(([event]) => event), 'the open screen\'s listeners')
      const late = deferred()
      list.answer = late.promise
      await tells(tab, MODEL_EVENTS[0])
      assert.equal(reads(tab), 2, 'the open screen reads once when it opens and once for an event')
      await leave(tab)
      assert.deepEqual(hears(tab), [], 'listeners left')
      const before = [reads(tab), world.staleUpdates, [...world.console], [...world.errors]]
      for (const event of MODEL_EVENTS) await tells(tab, event)
      late.resolve(listOf(ADDED))
      await tab.settle()
      assert.deepEqual([reads(tab), world.staleUpdates, world.console, world.errors], before)
    })
  })
  caseTest('TBV-EP-01', 'no remote', 'a DSH page without the service remote → the board and Settings open as before: the models are read once and offered', async (c) => {
    const tab = await modelSettings(c, { answer: listOf(CHOSEN, ADDED) }, { omit: ['remote'] })
    await assertOffers(tab, [CHOSEN, ADDED], 'opened')
    assert.deepEqual([reads(tab), tab.world.errors, tab.world.failedFibers], [1, [], []])
  })

  // ------------------------------------------------------------------ rendered: U3 the gear's corner; DIR Back starts the title bar
  /** The broken clauses of `rules` ([holds, what] pairs). */
  const broken = (rules) => rules.filter(([holds]) => !holds).map(([, what]) => what)
  /** U3: the gear's right edge at the content's, its top at the header row, not below the heading, with a size. */
  const cornerViolations = ({ control: g, root, header, heading }) => broken([
    [near(g.right, root.right, BOUND.cornerPx), 'gear right ' + g.right + ', content right ' + root.right],
    [header && near(g.top, header.top, BOUND.cornerPx), 'gear top ' + g.top + ', header row ' + show(header)],
    [!heading || g.top <= heading.bottom, 'gear top ' + g.top + ' below the heading ' + show(heading)],
    [g.width > 0 && g.height > 0, 'the gear has no size'],
  ])
  /** DIR (the owner, 2026-12-05): Back's left edge at the content's, the directory nav after it on the same row. */
  const startViolations = ({ control: b, root, nav }) => broken([
    [near(b.left, root.left, BOUND.cornerPx), 'back left ' + b.left + ', content left ' + root.left],
    [nav && nav.left >= b.right - BOUND.samePx, 'the nav ' + show(nav) + ' does not start after Back\'s right edge ' + b.right],
    [nav && nav.top <= b.bottom && nav.bottom >= b.top, 'the nav ' + show(nav) + ' is not on Back\'s row'],
    [b.width > 0 && b.height > 0, 'back has no size'],
  ])
  for (const width of BOUND.widths) {
    tr('TBV-BVA-01', width + ' px', 'at a ' + width + ' px tab Home\'s gear is in the header\'s top-right corner (±' + BOUND.cornerPx + ' px); Settings\' Back starts its title bar with the directory nav after it on the same row', async (c) => {
      const tab = await onHome(c)
      const shoot = (name) => (width === BOUND.tabPx ? evidence(name) : null)
      const probe = (action, shot) => inChromium(tab, { theme: THEME.light, width }, async (page) => {
        const p = await page.evaluate(cornerProbe, { action })
        if (shot) await page.screenshot(shot)
        return action === HOOK.backAction ? { ...p, nav: await page.box('[' + V3.hook.breadcrumb + ']') } : p
      })
      const g = await probe(HOOK.settingsAction, shoot(HARNESS.evidence.board))
      await openSettings(tab)
      const b = await probe(HOOK.backAction, shoot(HARNESS.evidence.settings))
      assert.ok(!g.missing && !b.missing, 'not drawn: ' + show([g, b]))
      assert.deepEqual([...cornerViolations(g), ...startViolations(b)], [], 'gear ' + show(g.control) + ' back ' + show(b.control) + ' nav ' + show(b.nav))
    })
  }
  // ------------------------------------------------------------------ rendered: U7 quiet until hovered
  for (const theme of [THEME.light, THEME.dark]) {
    for (const state of PSEUDO) {
      tr('TBV-DT-01', theme.id + ' :' + state, theme.id + ': the gear\'s computed colour or background at rest differs from its :' + state + ' one (forced with CSS.forcePseudoState)', async (c) => {
        const tab = await onHome(c)
        const [rest, forced] = await inChromium(tab, { theme, width: BOUND.tabPx }, async (page) => {
          const a = await page.evaluate(cornerProbe, { action: HOOK.settingsAction })
          await page.forcePseudo('[' + HOOK.action + '="' + HOOK.settingsAction + '"]', [state])
          return [a, await page.evaluate(cornerProbe, { action: HOOK.settingsAction })]
        })
        const same = (x, y) => { const a = parseColour(x); const b = parseColour(y); return ['r', 'g', 'b', 'a'].every((k) => near(a[k], b[k], BOUND.channel)) }
        assert.ok(!(same(rest.color, forced.color) && same(rest.bg, forced.bg)), 'the gear looks the same at rest and :' + state + ': colour ' + rest.color + ', background ' + rest.bg)
      })
    }
  }
}
