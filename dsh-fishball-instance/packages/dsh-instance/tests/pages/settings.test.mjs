/**
 * The settings card's places and its links out (README "Settings card"; package manifest; DSH
 * plugin-manager README "Configuration pages": `plugins.bundle.config`, keyed by the bundle's package
 * name, for a bundle's own configuration; dsh-client-ui-settings README "Following served
 * namespaces"). Restart, Retry and the states are restart.test.mjs, the form port-row.test.mjs.
 *
 * | Case | Technique | Input | Expected |
 * |---|---|---|---|
 * | HOST-EP-01 row 4 shipped | EP | the manifest | dsh.client web, ./client → client.js, client.js and its chunks exist and ship in files |
 * | HOST-EP-01 row 4 slots | EP | the page applied | registers the Plugins Configure page, the Fishball section and its editor, Install to Fishball, and nothing else |
 * | HOST-SET-EP-02 editors | EP | the Fishball section mounted in the main DSH | it renders the fishball.settings.editor slot for dsh-instance only (the connector's editors moved to its own section) |
 * | HOST-EP-01 row 4 not served | EP | the Host serves no dsh-instance namespace | no settings entry |
 * | HOST-EP-01 row 4 summary | EP over the view | view summary | the one-liner, no form |
 * | HOST-EP-01 row 4 no token | EP | every action pressed | no password field; no request or text names a token or the credential reference |
 * | CARD-EP-01 ×4 | EP over place × language | Plugins page / Fishball section, en / zh | the same buttons and fields, worded in the language |
 * | CARD-EDGE-EP ×2 | EP over place | Plugins page / Fishball section | the card's edge is DSH's hairline for cards, an inset shadow of .5px in its card stroke, and no border |
 * | CARD-OPEN-DT ×3 | DT over the panel | opens / declines / no connector UI | the panel alone / a new tab ×2 |
 * | CARD-TEXT-EP ×2 | EP over the language | every text; a start without the plugins, a failed one | no Manage plugins button named; Fishball's Plugins page is |
 * | CARD-OPEN-EP ×3 | EP over a failed answer | hostname-refused en / zh, no answer | an alert, no tab |
 * | CARD-LINK-BVA ×2 | BVA on 5 s | ready, linked false / null | Reconnect hidden at 4999 ms, shown at 5000, hidden once linked |
 * | CARD-LINK-ST ×3 | ST | linked throughout / linked at 3 s, lost at 10 s / a restart at 3 s | never / 5 s after the loss / 5 s after ready again |
 * | HOST-UC-02 ×3 | EP over the answer | stored en / zh; rebound, paired, stored, refused | distinct words; stored promises no pairing; a refusal is an alert |
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { show } from '@dsh-instance/test-helpers/json'
import { wordsOf } from '@dsh-instance/test-helpers/page'
import { findAll, textOf } from '@dsh-instance/test-helpers/react-shim'
import { packageFile } from '../support/instance.mjs'
import { CJK, CREDENTIAL_REF, LABEL, OPEN, PAGE_UI, PAIRING_MS, POLL, RECONNECT, ROUTE, SLOT, STAND, STATE, STORED_COPY } from './constants.mjs'
import { actionsView, alerts, button, posted, requestsTo, scriptedInstance, statusOf } from './fakes.mjs'
import { PLACES, mountCard, openSettings } from './open.mjs'
import { openInstancePage } from './page.mjs'

const primitive = (n) => String(n.props[STAND.primitive] ?? '')
const DETAILS = Object.freeze({ bundle: 'dsh-fishball-bundle', label: 'Plugin details', changed: 'plugin-manager/changed', available: 'profile' })
const bundleInfo = (name) => ({ name, installed: true, enabled: true, availability: DETAILS.available })
/** Everything a request carried: path, query, body and headers. */
const carried = (page) => page.requests.map((r) => [r.path, r.search, r.body ?? '', JSON.stringify(r.headers)].join(' ')).join('\n')

/** The panel the connector UI provides: whether it opens, and how often it was asked. */
function fakePortal(opens) {
  const portal = { asked: 0, open() { portal.asked += 1; return opens } }
  return portal
}
const NEW_TAB = [[OPEN.url, OPEN.target, OPEN.features.join()]]

eachSdk((sdk) => {
  // ------------------------------------------------------------------ the page's footprint
  caseTest(sdk, 'HOST-EP-01', '4 shipped', "the instance's browser code is its own page: dsh.client web, ./client export, client.js + its chunks shipped", async () => {
    const manifest = JSON.parse(fs.readFileSync(packageFile('package.json'), 'utf8'))
    assert.equal(manifest.dsh?.client?.platform, 'web')
    assert.equal(manifest.exports?.['./client'], './' + PAGE_UI.entry)
    for (const file of [PAGE_UI.entry, ...PAGE_UI.chunks]) {
      assert.ok(fs.existsSync(packageFile(file)), file + ' missing')
      assert.ok(manifest.files.includes(file), file + ' not in files')
    }
  })

  caseTest(sdk, 'HOST-EP-01', '4 slots', 'registers the Plugins page, the Fishball section and its instance editor, the Install to Fishball action, and nothing else', async (t) => {
    const page = await openInstancePage(t, { sdk, respond: scriptedInstance().respond })
    assert.deepEqual(page.errors, [])
    assert.deepEqual(page.slotNames(), [SLOT.bundleConfig, SLOT.settingsSection, SLOT.fishballEditor, SLOT.detailActions].sort())
    assert.deepEqual(page.entriesOf(SLOT.bundleConfig).map((e) => e.options.key), [PAGE_UI.id])
    assert.deepEqual(page.entriesOf(SLOT.settingsSection).map((e) => e.options.id), [PAGE_UI.settingsSectionId])
    assert.deepEqual(page.entriesOf(SLOT.fishballEditor).map((e) => e.options.id), [PAGE_UI.id])
  })

  caseTest(sdk, 'HOST-SET-EP-02', 'editors', "the main DSH's Fishball section lists only the instance's editor", async (t) => {
    const page = await openInstancePage(t, { sdk, respond: scriptedInstance().respond })
    const [section] = page.entriesOf(SLOT.settingsSection)
    const editors = new Set()
    const renderSlot = (name, props, options) => { if (name === SLOT.fishballEditor) editors.add(options?.only); return null }
    await page.mount(SLOT.settingsSection, section, { close() {}, renderSlot })
    await page.until(() => editors.size > 0)
    assert.deepEqual([...editors], [PAGE_UI.id])
  })

  caseTest(sdk, 'HOST-EP-01', '4 not served', 'while the Host serves no dsh-instance namespace the page registers no settings entry', async (t) => {
    const page = await openInstancePage(t, { sdk, respond: scriptedInstance().respond, served: false })
    for (const name of [SLOT.bundleConfig, SLOT.settingsSection, SLOT.fishballEditor]) assert.deepEqual(page.entriesOf(name), [], name)
  })

  caseTest(sdk, 'HOST-SET-ST-01', 'details', 'Plugin details follows an enabled all-in-one Configure entry and falls back to the instance', async (t) => {
    const mainBundles = [bundleInfo(PAGE_UI.id)]
    const opened = []
    const pluginNavigation = { openBundle: (name) => opened.push(name) }
    const page = await openInstancePage(t, { sdk, mainBundles, pluginNavigation })
    const [section] = page.entriesOf(SLOT.settingsSection)
    assert.equal(page.entriesOf(SLOT.settingsSection).length, 1)
    assert.equal(section.options.id, PAGE_UI.settingsSectionId)
    let closed = 0
    const tree = await page.mount(SLOT.settingsSection, section, { close: () => { closed += 1 }, renderSlot: () => null })
    const openDetails = async (expected) => {
      assert.deepEqual(page.entriesOf(SLOT.settingsSection), [section], 'the instance remains the sole shell provider')
      const buttons = findAll(tree(), (node) => node.tag === 'button' && textOf(node).trim() === DETAILS.label)
      assert.equal(buttons.length, 1, 'one Plugin details button; rendered ' + wordsOf(tree()))
      const previous = opened.length
      await page.press(buttons[0])
      assert.deepEqual(opened.slice(previous), [expected])
      assert.equal(closed, opened.length, 'Plugin details closes Settings')
    }

    await openDetails(PAGE_UI.id) // Standalone instance.
    const bundle = bundleInfo(DETAILS.bundle)
    mainBundles.push(bundle)
    await page.emitRemote(DETAILS.changed)
    await openDetails(PAGE_UI.id) // Inventory alone is not a local Configure page.
    const withdraw = page.services.slots.register({ name: SLOT.bundleConfig, key: bundle.name }, () => null)
    await page.settle()
    await openDetails(bundle.name)
    bundle.enabled = false
    await page.emitRemote(DETAILS.changed)
    await openDetails(PAGE_UI.id) // A still-live entry is insufficient when the bundle is disabled.
    bundle.enabled = true
    await page.emitRemote(DETAILS.changed)
    await openDetails(bundle.name)
    withdraw()
    await page.settle()
    await openDetails(PAGE_UI.id)
  })

  caseTest(sdk, 'HOST-EP-01', '4 summary', "view summary renders the page's one-line summary, not the form", async (t) => {
    const page = await openInstancePage(t, { sdk, respond: scriptedInstance().respond })
    const [entry] = page.entriesOf(SLOT.bundleConfig)
    const tree = await page.mount('summary', entry, { view: 'summary' })
    const text = wordsOf(tree())
    assert.ok(text.length > 0 && /Fishball/.test(text), 'summary: ' + show(text))
    assert.deepEqual(findAll(tree(), (n) => n.tag === 'button' || n.tag === 'input'), [])
  })

  caseTest(sdk, 'HOST-EP-01', '4 no token', 'the card shows no token field: no password input, and no request or text names a token or the credential reference', async (t) => {
    const world = scriptedInstance({ status: statusOf(STATE.failed) })
    const { page, tree } = await openSettings(t, sdk, { world })
    assert.deepEqual(findAll(tree(), (n) => n.tag === 'input' && n.props.type === 'password'), [], 'a password input')
    assert.deepEqual(findAll(tree(), (n) => primitive(n) === 'SettingsSecretField'), [], 'a secret field')
    // Press every action the card offers: Retry while failed, then (ready, not connected) the others.
    world.status = statusOf(STATE.ready, { linked: false })
    await page.press(button(tree(), 'retry'))
    await page.tick(PAIRING_MS)
    for (const name of ['reconnect', 'open']) await page.press(button(tree(), name))
    assert.deepEqual([ROUTE.restart, ROUTE.reconnect, ROUTE.open].map((path) => requestsTo(page, 'POST', path).length), [1, 1, 1])
    assert.ok(!carried(page).includes(CREDENTIAL_REF), 'a request names ' + CREDENTIAL_REF)
    assert.ok(!/token/i.test(page.requests.map((r) => r.body ?? '').join('\n')), 'a request body carries a token')
    assert.ok(!wordsOf(tree()).includes(CREDENTIAL_REF), 'the page names ' + CREDENTIAL_REF)
  })

  // ------------------------------------------------------------------ one card, both places and languages
  for (const place of PLACES) {
    caseTest(sdk, 'CARD-EDGE-EP', place[0], "the card's edge is DSH's hairline for cards, as on Fishball's other settings cards: an inset shadow of .5px in the card stroke, no border", async (t) => {
      const { page, tree } = await openSettings(t, sdk, { place })
      const classes = String(tree().find((n) => typeof n !== 'string').props.className).split(/\s+/)
      const styles = [...page.document.querySelectorAll('style')].map((one) => one.textContent).join('\n')
      // The declarations of every rule for the card itself.
      const declared = [...styles.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector]) => selector.split(',').some((one) => classes.includes(one.trim().slice(1))))
        .flatMap(([, , body]) => body.split(';').filter(Boolean).map((one) => [one.slice(0, one.indexOf(':')).trim(), one.slice(one.indexOf(':') + 1).trim()]))
      assert.deepEqual(declared.filter(([name]) => name === 'box-shadow'), [['box-shadow', 'inset 0 0 0 .5px var(--dsw-alias-settings-card-stroke)']], show(declared))
      assert.deepEqual(declared.filter(([name]) => /^(border(?!-radius)|outline)/.test(name)), [], 'no second edge')
    })
  }

  for (const place of PLACES) for (const lang of PAGE_UI.langs) {
    caseTest(sdk, 'CARD-EP-01', `${place[0]} ${lang}`, 'ready: Open Fishball (with an icon), Restart, Enabled, the Fishball port and Save, in the language', async (t) => {
      const page = await openInstancePage(t, { sdk, lang, respond: scriptedInstance().respond })
      const tree = await mountCard(page, place)
      const shown = { open: 'enabled', restart: 'enabled' }
      assert.deepEqual(actionsView(tree()), shown)
      assert.ok(findAll([button(tree(), 'open')], (n) => primitive(n).startsWith('Icon')).length > 0, 'Open Fishball has no icon')
      assert.equal(findAll(tree(), (n) => primitive(n) === 'Switch').length, 1, 'the Enabled switch')
      assert.equal(findAll(tree(), (n) => n.tag === 'input' && n.props.type === 'text').length, 1, 'the Fishball port')
      const words = wordsOf(tree())
      if (lang === 'en') for (const label of ['open', 'restart', 'enabled', 'port', 'save']) assert.ok(words.includes(LABEL[label]), LABEL[label] + ' in: ' + words)
      else for (const name of Object.keys(shown)) assert.match(wordsOf(button(tree(), name)), CJK)
      assert.deepEqual(page.errors, [])
    })
  }

  // ------------------------------------------------------------------ Open Fishball
  for (const [part, portal, asked, tab] of [
    ['panel opens', fakePortal(true), 1, false], ['panel declines', fakePortal(false), 1, true], ['no connector UI', undefined, undefined, true],
  ]) {
    caseTest(sdk, 'CARD-OPEN-DT', part, `Open Fishball, ${part} → ${tab ? 'one admission, opened in a new tab without opener or referrer' : 'the panel alone, no request and no tab'}`, async (t) => {
      const { page, tree } = await openSettings(t, sdk, { portal })
      await page.press(button(tree(), 'open'))
      assert.equal(portal?.asked, asked)
      assert.deepEqual(posted(page, ROUTE.open), tab ? [{ lang: 'en' }] : [])
      assert.deepEqual(page.opened, tab ? NEW_TAB : [])
    })
  }
  // ------------------------------------------------------------------ the plugins' own page
  for (const [lang, manage, own] of [['en', /manage plugins/i, /Open Fishball.*on its Plugins page/i], ['zh', /管理插件/, /打开 Fishball.*插件页/]]) {
    caseTest(sdk, 'CARD-TEXT-EP', lang, `${lang}: no text of the page names a Manage plugins button; a start without the plugins and an unexpected stop send people to Fishball's own Plugins page`, async (t) => {
      const { page, tree } = await openSettings(t, sdk, { lang, world: scriptedInstance({ status: statusOf(STATE.ready, { withoutPlugins: true }) }) })
      const texts = [...page.dictionaries.values()].flatMap((dicts) => Object.values(dicts[lang]))
      assert.ok(texts.length > 0, 'no dictionary')
      assert.deepEqual(texts.filter((text) => manage.test(text)), [])
      assert.match(wordsOf(tree()), own)
      const failed = await openSettings(t, sdk, { lang, world: scriptedInstance({ status: statusOf(STATE.failed) }) })
      assert.match(wordsOf(failed.tree()), own)
    })
  }
  for (const [part, lang, answer, words] of [
    ['refused en', 'en', () => ({ ok: false, code: OPEN.refusal }), /127\.0\.0\.1.*localhost/],
    ['refused zh', 'zh', () => ({ ok: false, code: OPEN.refusal }), /127\.0\.0\.1.*localhost.*[\u4e00-\u9fff]/],
    ['no answer', 'en', () => { throw new Error('fbtest unreachable') }, /./],
  ]) {
    caseTest(sdk, 'CARD-OPEN-EP', part, 'an admission that is refused or never comes → an alert says why, no tab opens, and the button works again', async (t) => {
      const { page, tree } = await openSettings(t, sdk, { lang, world: scriptedInstance({ handlers: { ['POST ' + ROUTE.open]: answer } }) })
      await page.press(button(tree(), 'open'))
      assert.equal(alerts(tree()).length, 1)
      assert.match(wordsOf(alerts(tree())[0]), words)
      assert.deepEqual(page.opened, [])
      assert.equal(actionsView(tree()).open, 'enabled')
    })
  }

  // ------------------------------------------------------------------ Reconnect: only after 5 s without a confirmed connection
  const offered = (tree) => button(tree(), 'reconnect') !== undefined
  for (const linked of [false, null]) {
    caseTest(sdk, 'CARD-LINK-BVA', `linked ${linked}`, `ready with linked ${linked}: no Reconnect for ${PAIRING_MS - 1} ms, then Reconnect, until the status says linked`, async (t) => {
      const { page, world, tree } = await openSettings(t, sdk, { world: scriptedInstance({ status: statusOf(STATE.ready, { linked }) }) })
      await page.tick(PAIRING_MS - 1)
      assert.equal(offered(tree), false)
      await page.tick(1)
      assert.equal(offered(tree), true)
      assert.equal(wordsOf(button(tree(), 'reconnect')), LABEL.reconnect)
      world.status = statusOf(STATE.ready)
      await page.tick(POLL.everyMs)
      assert.equal(offered(tree), false)
    })
  }
  /** Statuses by the second they start at, then whether Reconnect is offered at each second named. */
  for (const [part, statuses, expected] of [
    ['linked throughout', { 0: statusOf(STATE.ready) }, { 5: false, 10: false }],
    ['linked in time, lost later', { 0: statusOf(STATE.ready, { linked: false }), 3: statusOf(STATE.ready), 10: statusOf(STATE.ready, { linked: false }) }, { 6: false, 14: false, 16: true }],
    ['restarted in between', { 0: statusOf(STATE.ready, { linked: false }), 3: statusOf(STATE.starting, { linked: false }), 5: statusOf(STATE.ready, { linked: false }) }, { 6: false, 9: false, 11: true }],
  ]) {
    caseTest(sdk, 'CARD-LINK-ST', part, `ST ${part}: Reconnect offered at ${Object.entries(expected).map(([at, on]) => `${at} s: ${on ? 'yes' : 'no'}`).join(', ')}`, async (t) => {
      const { page, world, tree } = await openSettings(t, sdk, { world: scriptedInstance({ status: statuses[0] }) })
      for (let second = 1; second <= Math.max(...Object.keys(expected)); second++) {
        world.status = statuses[second] ?? world.status
        await page.tick(POLL.everyMs)
        if (second in expected) assert.equal(offered(tree), expected[second], 'at ' + second + ' s')
      }
    })
  }

  /** Press Reconnect of an unconnected card over `answer`; answers what the card said to it. */
  async function reconnected(t, answer, lang) {
    const world = scriptedInstance({ status: statusOf(STATE.ready, { linked: false }), handlers: { ['POST ' + ROUTE.reconnect]: () => answer } })
    const { page, tree } = await openSettings(t, sdk, { lang, world })
    await page.tick(PAIRING_MS)
    const messages = (role) => findAll(tree(), (node) => node.props.role === role).map(wordsOf)
    const before = messages('status')
    await page.press(button(tree(), 'reconnect'))
    assert.equal(requestsTo(page, 'POST', ROUTE.reconnect).length, 1)
    assert.equal(actionsView(tree()).reconnect, 'enabled')
    return { said: messages('status').filter((message) => !before.includes(message)), alerted: messages('alert') }
  }
  for (const lang of PAGE_UI.langs) {
    caseTest(sdk, 'HOST-UC-02', 'reconnect copy ' + lang, 'Reconnect ok acknowledges storage, not pairing', async (t) => {
      const { said: [acknowledgement], alerted } = await reconnected(t, RECONNECT.stored, lang)
      assert.match(acknowledgement, STORED_COPY[lang].stored)
      assert.match(acknowledgement, STORED_COPY[lang].pairingBoundary)
      assert.deepEqual(alerted, [])
    })
  }
  caseTest(sdk, 'HOST-UC-02', 'reconnect answers', 're-bound, paired and stored-only are told apart; a refusal is an alert', async (t) => {
    const answers = [await reconnected(t, RECONNECT.rebound), await reconnected(t, RECONNECT.paired), await reconnected(t, RECONNECT.stored)]
    assert.deepEqual(answers.map(({ said, alerted }) => [said.length, alerted.length]), [[1, 0], [1, 0], [1, 0]])
    assert.equal(new Set(answers.map(({ said }) => said[0])).size, answers.length)
    const refused = await reconnected(t, RECONNECT.refused)
    assert.equal(refused.alerted.length, 1)
    assert.match(refused.alerted[0], /connector/i)
  })
})
