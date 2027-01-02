/**
 * Install to Fishball on a plugin's page in the main DSH (client.install.js header; README "Plugins for
 * Fishball"; DSH's `plugins.detail.actions` slot): the button or the tag, the dialog that says what would be
 * installed before anything is, and its outcome. The answers are the routes' (src/host/fishball-installs.js).
 *
 * | Case | Technique | Input | Expected |
 * |---|---|---|---|
 * | INSTALL-UI-DT ×12 | DT over offer × ready / enabled × language | install, use: ready or not; present: on, off | the button, enabled or disabled with its reason; the tag |
 * | INSTALL-UI-EP nothing ×3 | EP | offer null, a refusal, no answer | nothing is drawn |
 * | INSTALL-UI-EP row | EP over the subject | a row's page | nothing is drawn or asked |
 * | INSTALL-UI-EP confirm ×4 | EP over the kind × language | a package, a folder | what, which version, from where; nothing installed yet |
 * | INSTALL-UI-ST leave ×2 | ST | checking or confirm → Cancel | closed, nothing installed, the page not read again |
 * | INSTALL-UI-ST done ×4 | ST over restart × language | Install, held, answered | installing; done; closed: the tag |
 * | INSTALL-UI-ST cancel ×4 | ST over the control × language | Cancel or the close control while installing, twice | one cancel of that installation, the dialog stays; then the cancelled words |
 * | INSTALL-UI-ST too late ×2 | ST | cancel answers too-late | its words, no second cancel; then done |
 * | INSTALL-UI-ST not running | ST | cancel answers not-running | it can be cancelled again |
 * | INSTALL-UI-EP failed ×18 | EP over the code × language | each code with words, one without | its words, or the code; what DSH said |
 * | INSTALL-UI-EP check refused | EP | check answers a refusal | its words; no Install, nothing installed |
 * | INSTALL-UI-ST use ×2 | ST over the answer | a plugin DSH ships | no dialog; turned on at once, or an alert and the button again |
 */
import assert from 'node:assert/strict'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { show } from '@dsh-instance/test-helpers/json'
import { wordsOf } from '@dsh-instance/test-helpers/page'
import { findAll, textOf } from '@dsh-instance/test-helpers/react-shim'
import { gate } from '@dsh-instance/test-helpers/wait'
import { INSTALL, PAGE_UI, SLOT, STAND } from './constants.mjs'
import { alerts, hooked, openDialogs, posted, scriptedInstance } from './fakes.mjs'
import { openInstancePage } from './page.mjs'

const { route: ROUTE, hook: HOOK } = INSTALL
const PLUGIN = 'fbtest-plugin'
const PACKAGE = Object.freeze({ ok: true, name: PLUGIN, version: '1.4.2', description: 'fbtest what it does', source: 'fbtest-registry', folder: false })
const OFFER = Object.freeze({ install: { ok: true, offer: 'install', ready: true }, use: { ok: true, offer: 'use', ready: true }, present: { ok: true, offer: 'present', enabled: true } })
const REASON = 'fbtest what pnpm said'
const UNKNOWN = 'fbtest-unknown-code'

eachSdk((sdk) => {
  /**
   * The page of one plugin over scripted routes: `look` (mutable as `world.look`), `check`, `install`, `cancel`
   * answer a value or a promise. Reads the page as its user does.
   */
  async function pluginPage(t, { lang = 'en', look = OFFER.install, check = PACKAGE, install, cancel, subject = { kind: 'bundle', pkg: { name: PLUGIN } } } = {}) {
    const world = { look }
    const { respond } = scriptedInstance({ handlers: {
      ['POST ' + ROUTE.look]: () => { if (world.look instanceof Error) throw world.look; return world.look },
      ['POST ' + ROUTE.check]: () => check, ['POST ' + ROUTE.install]: () => install, ['POST ' + ROUTE.cancel]: () => cancel,
    } })
    const page = await openInstancePage(t, { sdk, lang, respond })
    const [entry, ...more] = page.entriesOf(SLOT.detailActions)
    assert.equal(entry?.options.id, INSTALL.id, 'errors: ' + page.errors.join('; '))
    assert.deepEqual(more, [])
    const tree = await page.mount(SLOT.detailActions, entry, { subject })
    t.after(() => assert.deepEqual([page.errors, page.missingKeys], [[], []]))
    const dialog = () => openDialogs(tree())
    const buttons = () => findAll(dialog(), (n) => n.props[STAND.primitive] === 'Button')
    return {
      page, world, tree, dialog,
      action: () => hooked(tree(), HOOK.button, PLUGIN)[0],
      tag: () => hooked(tree(), HOOK.present, PLUGIN)[0],
      step: () => hooked(dialog(), HOOK.step)[0]?.props[HOOK.step],
      said: () => hooked(dialog(), HOOK.step).map(textOf).join(' '),
      /** The dialog's buttons, a disabled one in brackets. */
      buttons: () => buttons().map((n) => (n.props.disabled ? `[${textOf(n)}]` : textOf(n))),
      press: async (words) => page.press(buttons().find((n) => textOf(n) === words)),
      dismiss: async () => page.press(findAll(dialog(), (n) => n.props[STAND.modalClose])[0]),
      sent: (operation) => posted(page, ROUTE[operation]),
    }
  }
  /** That page with its dialog open, past the look-up and, with `started`, past the owner's Install. */
  async function opened(t, options, started = false) {
    const p = await pluginPage(t, options)
    await p.page.press(p.action())
    if (started) await p.press(INSTALL.words[options?.lang ?? 'en'].confirm)
    return p
  }

  // ------------------------------------------------------------------ the button or the tag
  for (const lang of PAGE_UI.langs) {
    const W = INSTALL.words[lang]
    for (const [offer, words] of [['install', W.install], ['use', W.use]]) for (const ready of [true, false]) {
      caseTest(sdk, 'INSTALL-UI-DT', `${offer} ${ready ? 'ready' : 'not ready'} ${lang}`, `offer ${offer}, ready ${ready} → the button "${words}"${ready ? '' : ', disabled, with the reason'}; the page asked for this plugin alone`, async (t) => {
        const p = await pluginPage(t, { lang, look: { ...OFFER[offer], ready } })
        assert.equal(textOf(p.action()), words)
        assert.equal(Boolean(p.action().props.disabled), !ready)
        if (ready) assert.equal(p.action().props.title, undefined)
        else assert.match(p.action().props.title, W.notRunning)
        assert.deepEqual([p.tag(), p.sent('look')], [undefined, [{ name: PLUGIN }]])
      })
    }
    for (const [enabled, words] of [[true, W.present], [false, W.presentOff]]) {
      caseTest(sdk, 'INSTALL-UI-DT', `present ${enabled ? 'on' : 'off'} ${lang}`, `offer present, enabled ${enabled} → the tag "${words}", no button`, async (t) => {
        const p = await pluginPage(t, { lang, look: { ...OFFER.present, enabled } })
        assert.deepEqual([textOf(p.tag()), p.action()], [words, undefined])
      })
    }
  }
  for (const [part, look] of [['offer null', { ok: true, offer: null }], ['a refusal', { ok: false, code: 'no-answer' }], ['no answer', new Error('fbtest unreachable')]]) {
    caseTest(sdk, 'INSTALL-UI-EP', part, `look answers ${part} → nothing is drawn`, async (t) => {
      const p = await pluginPage(t, { look })
      assert.deepEqual([p.sent('look').length, wordsOf(p.tree())], [1, ''])
    })
  }
  caseTest(sdk, 'INSTALL-UI-EP', 'row', "a row's page, not a plugin's → nothing is drawn or asked", async (t) => {
    const p = await pluginPage(t, { subject: { kind: 'row', pkg: { name: PLUGIN }, row: { rowId: 'fbtest-row' } } })
    assert.deepEqual([p.sent('look'), wordsOf(p.tree())], [[], ''])
  })

  // ------------------------------------------------------------------ the dialog before Install
  for (const lang of PAGE_UI.langs) for (const folder of [false, true]) {
    const W = INSTALL.words[lang]
    caseTest(sdk, 'INSTALL-UI-EP', `confirm ${folder ? 'folder' : 'package'} ${lang}`, `the dialog names the package, its version, what it does and where it comes from, that this DSH does not change, and ${folder ? 'the shared folder' : "Fishball's own copy"}; nothing is installed`, async (t) => {
      const p = await opened(t, { lang, check: { ...PACKAGE, folder } })
      assert.equal(p.step(), 'confirm')
      for (const text of [PACKAGE.name, PACKAGE.version, PACKAGE.description, PACKAGE.source]) assert.ok(p.said().includes(text), text)
      for (const words of [W.trust, W.unchanged, folder ? W.sameFolder : W.ownCopy]) assert.match(p.said(), words)
      assert.doesNotMatch(p.said(), folder ? W.ownCopy : W.sameFolder)
      assert.deepEqual(p.buttons(), [W.cancel, W.confirm])
      assert.deepEqual([p.sent('check'), p.sent('install')], [[{ name: PLUGIN }], []])
    })
  }
  for (const [part, check] of [['checking', new Promise(() => {})], ['confirm', PACKAGE]]) {
    caseTest(sdk, 'INSTALL-UI-ST', 'leave ' + part, `${part} → Cancel: the dialog closes, nothing is installed or cancelled, and the button is there again`, async (t) => {
      const p = await opened(t, { check })
      assert.equal(p.step(), part)
      await p.press(INSTALL.words.en.cancel)
      assert.deepEqual([p.dialog(), p.sent('install'), p.sent('cancel'), p.sent('look').length], [[], [], [], 1])
      assert.equal(Boolean(p.action().props.disabled), false)
    })
  }

  // ------------------------------------------------------------------ installing
  for (const lang of PAGE_UI.langs) for (const restart of [false, true]) {
    const W = INSTALL.words[lang]
    caseTest(sdk, 'INSTALL-UI-ST', `done ${restart ? 'after a restart ' : ''}${lang}`, `Install → one request with an id of its own; installing until it is answered; then that it is installed${restart ? ' and runs after a restart' : ''}; closed → the page is read again and shows the tag`, async (t) => {
      const held = gate()
      const p = await opened(t, { lang, install: held.promise }, true)
      assert.deepEqual([p.step(), p.buttons()], ['installing', [W.cancelInstall]])
      const [{ name, requestId, ...more }, ...others] = p.sent('install')
      assert.deepEqual([name, typeof requestId, requestId.length > 0, more, others], [PLUGIN, 'string', true, {}, []])
      held.open({ ok: true, restart })
      await p.page.until(() => p.step() === 'done')
      assert.match(p.said(), restart ? W.doneRestart : W.done)
      assert.ok(p.said().includes(PLUGIN))
      assert.deepEqual(p.buttons(), [W.close])
      p.world.look = OFFER.present
      await p.press(W.close)
      assert.deepEqual([p.dialog(), textOf(p.tag()), p.sent('cancel')], [[], W.present, []])
    })
  }
  for (const lang of PAGE_UI.langs) for (const control of ['press', 'dismiss']) {
    const W = INSTALL.words[lang]
    caseTest(sdk, 'INSTALL-UI-ST', `cancel ${control === 'press' ? 'button' : 'close'} ${lang}`, `${control === 'press' ? 'Cancel Installation' : 'closing the dialog'} while installing → one cancel of that installation however often it is asked; the dialog stays until the installation answers, then says that it was cancelled`, async (t) => {
      const [install, cancel] = [gate(), gate()]
      const p = await opened(t, { lang, install: install.promise, cancel: cancel.promise }, true)
      await p[control](W.cancelInstall)
      assert.deepEqual([p.step(), p.buttons()], ['installing', [`[${W.cancelInstall}]`]])
      assert.match(p.said(), W.cancelling)
      await p.dismiss()
      assert.deepEqual(p.sent('cancel'), [{ requestId: p.sent('install')[0].requestId }])
      cancel.open({ ok: true, outcome: 'cancelled' })
      await p.page.settle()
      assert.equal(p.step(), 'installing')
      install.open({ ok: false, code: 'cancelled' })
      await p.page.until(() => p.step() === 'failed')
      assert.match(p.said(), W.failed.cancelled)
      await p.press(W.close)
      assert.deepEqual(p.dialog(), [])
    })
  }
  for (const lang of PAGE_UI.langs) {
    const W = INSTALL.words[lang]
    caseTest(sdk, 'INSTALL-UI-ST', 'too late ' + lang, 'cancel answers too-late → its words, and no second cancel; the installation still ends as it ends', async (t) => {
      const install = gate()
      const p = await opened(t, { lang, install: install.promise, cancel: { ok: true, outcome: 'too-late' } }, true)
      await p.press(W.cancelInstall)
      assert.match(p.said(), W.tooLate)
      assert.deepEqual(p.buttons(), [`[${W.cancelInstall}]`])
      await p.dismiss()
      assert.deepEqual([p.step(), p.sent('cancel').length], ['installing', 1])
      install.open({ ok: true, restart: false })
      await p.page.until(() => p.step() === 'done')
    })
  }
  caseTest(sdk, 'INSTALL-UI-ST', 'not running', 'cancel answers not-running → the installation goes on and can be cancelled again', async (t) => {
    const p = await opened(t, { install: new Promise(() => {}), cancel: { ok: true, outcome: 'not-running' } }, true)
    const { cancelInstall } = INSTALL.words.en
    await p.press(cancelInstall)
    assert.deepEqual([p.step(), p.buttons()], ['installing', [cancelInstall]])
    await p.press(cancelInstall)
    assert.equal(p.sent('cancel').length, 2)
  })

  // ------------------------------------------------------------------ failures
  for (const lang of PAGE_UI.langs) for (const [code, words] of [...Object.entries(INSTALL.words[lang].failed), [UNKNOWN, new RegExp(UNKNOWN)]]) {
    caseTest(sdk, 'INSTALL-UI-EP', `failed ${code} ${lang}`, `install fails with ${code} → one alert, ${words}, and what DSH said`, async (t) => {
      const p = await opened(t, { lang, install: { ok: false, code, reason: REASON } }, true)
      assert.equal(p.step(), 'failed')
      const [alert, ...others] = alerts(p.dialog())
      assert.match(textOf(alert), words)
      if (code !== UNKNOWN) assert.equal(textOf(alert).includes(code + ')'), false, 'the bare code')
      assert.deepEqual(others, [])
      assert.ok(p.said().includes(REASON))
      assert.deepEqual(p.buttons(), [INSTALL.words[lang].close])
    })
  }
  caseTest(sdk, 'INSTALL-UI-EP', 'check refused', 'the look-up is refused → its words and reason, no Install, and nothing is installed', async (t) => {
    const p = await opened(t, { check: { ok: false, code: 'network', reason: REASON } })
    assert.match(textOf(alerts(p.dialog())[0]), INSTALL.words.en.failed.network)
    assert.ok(p.said().includes(REASON))
    assert.deepEqual([p.buttons(), p.sent('install')], [[INSTALL.words.en.close], []])
  })

  // ------------------------------------------------------------------ a plugin DSH ships
  for (const [part, answer] of [['on', { ok: true, restart: false }], ['failed', { ok: false, code: UNKNOWN, reason: REASON }]]) {
    caseTest(sdk, 'INSTALL-UI-ST', 'use ' + part, `Use in Fishball → turned on at once, with no dialog and no look-up; busy until answered; ${answer.ok ? 'then the tag' : 'then an alert with the reason, and the button again'}`, async (t) => {
      const held = gate()
      const p = await pluginPage(t, { look: OFFER.use, install: held.promise })
      await p.page.press(p.action())
      assert.deepEqual([p.dialog(), p.sent('check'), p.sent('install').map(({ name }) => name)], [[], [], [PLUGIN]])
      assert.deepEqual([textOf(p.action()), p.action().props.disabled], [INSTALL.words.en.working, true])
      if (answer.ok) p.world.look = OFFER.present
      held.open(answer)
      await p.page.until(() => p.sent('look').length === 2)
      if (answer.ok) assert.deepEqual([textOf(p.tag()), alerts(p.tree())], [INSTALL.words.en.present, []])
      else {
        assert.deepEqual([textOf(p.action()), p.action().props.disabled], [INSTALL.words.en.use, false])
        assert.match(textOf(alerts(p.tree())[0]), new RegExp(UNKNOWN))
        assert.ok(wordsOf(p.tree()).includes(REASON), show(wordsOf(p.tree())))
      }
    })
  }
})
