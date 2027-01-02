/**
 * The card's state, and its Restart, Start Again and Disable Third-Party Plugins (README "Settings card",
 * "Disable Third-Party Plugins"): Restart asks first, and its confirmation also offers Disable Third-Party
 * Plugins; it shows while the child is ready or stopped and is disabled while it starts or stops.
 * After a failed start Start Again and Disable Third-Party Plugins take the place of the other buttons. All
 * four POST restart, `{}` or `{withoutPlugins: true}`.
 *
 * | Case | Technique | Input | Expected |
 * |---|---|---|---|
 * | CARD-STATE-EP ×9 | EP over the state | every state, one it does not know | the buttons above; the state tag holds a StateDot |
 * | CARD-STATE-EP no answer | BVA (before the first answer) | status never answered | nothing can be pressed |
 * | CARD-FAILED-EP | EP | failed with a code and a detail | both show, and the code's hook |
 * | CARD-SAFE-DT ×3 | DT over withoutPlugins × state | true ready / true starting / false ready | the mark ×2 / none |
 * | CARD-FLOW ×2 | ST (en / zh) | click → Cancel → click → Restart → held answer → answer | nothing until confirmed; one POST {}; Restarting… disabled; back to Restart |
 * | CARD-FLOW safe | ST | click → Disable Third-Party Plugins | one POST {withoutPlugins: true}, the dialog closed |
 * | CARD-SAFE-EP ×2 | EP over the language | Disable Third-Party Plugins on a failed card and in the confirmation | its name, and that it is for one start and uninstalls nothing |
 * | CARD-EXITED-EP ×2 | EP over the language | failed / NATIVE_CHILD_EXITED | the reason names the button beside it by its label, no Plugins page |
 * | CARD-REASON-EP ×2 | EP over the language | failed, with each code the copy has a reason for | none names a Plugins page of Fishball, which is not running |
 * | CARD-RETRY ×2 | ST | failed → Retry / Disable Third-Party Plugins, held, answered starting | POST at once, no dialog, both disabled while held, then Restart back |
 * | CARD-REFUSE ×3 | EP over refused | instance-disabled, another code, none | an alert: its words / the code / none |
 * | CARD-LIVE | ST | polled ready → starting → failed → stopped → disabled → ready | the buttons follow each |
 * | CARD-POLL | EP over visibility (page clock) | visible / hidden / visible / unmounted, 2.5 s each | ≥ 2 reads / none / ≥ 2 / none |
 */
import assert from 'node:assert/strict'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { wordsOf } from '@dsh-instance/test-helpers/page'
import { show } from '@dsh-instance/test-helpers/json'
import { findAll } from '@dsh-instance/test-helpers/react-shim'
import { gate } from '@dsh-instance/test-helpers/wait'
import { CJK, HOOK, LABEL, PAGE_UI, POLL, RESTART, ROUTE, STAND, STATE } from './constants.mjs'
import { actionsView, alerts, button, hooked, openDialogs, posted, requestsTo, scriptedInstance, statusOf } from './fakes.mjs'
import { openSettings, PLACES } from './open.mjs'

const UNKNOWN = 'fbtest-unknown-state'
/** The buttons of each state; open needs a running Fishball. */
const IDLE = Object.freeze({ open: 'disabled' })
const BUTTONS = Object.freeze({
  [STATE.ready]: Object.freeze({ open: 'enabled', restart: 'enabled' }),
  [STATE.stopped]: Object.freeze({ ...IDLE, restart: 'enabled' }),
  [STATE.starting]: Object.freeze({ ...IDLE, restart: 'disabled' }),
  [STATE.stopping]: Object.freeze({ ...IDLE, restart: 'disabled' }),
  [STATE.failed]: Object.freeze({ retry: 'enabled', safeStart: 'enabled' }),
  [STATE.disabled]: IDLE, [STATE.waiting]: IDLE, [STATE.unavailable]: IDLE, [UNKNOWN]: IDLE,
})
/** The code of a Fishball that stopped by itself, and the keys of the copy that say a code's reason. */
const EXITED = 'NATIVE_CHILD_EXITED'
const REASON = 'reason.'
const PLUGINS_PAGE = Object.freeze({ en: /plugins?\s+page/i, zh: /插件(?:管理)?页/ })
/** The card's own copy in `lang`, as its plugin registered it. */
const copyOf = (page, lang) => [...page.dictionaries.values()].map((dicts) => dicts[lang] ?? {}).find((copy) => REASON + EXITED in copy)
/** A card over `status` whose restarts wait: `answer(status)` answers the first one. */
async function heldRestart(t, sdk, state, lang) {
  const held = gate()
  const world = scriptedInstance({ status: statusOf(state), handlers: { ['POST ' + ROUTE.restart]: () => held.promise } })
  return { ...await openSettings(t, sdk, { lang, world }), answer: (status) => { world.status = status; held.open(status) } }
}

eachSdk((sdk) => {
  for (const [state, buttons] of Object.entries(BUTTONS)) {
    caseTest(sdk, 'CARD-STATE-EP', state, `state ${state} → ${show(buttons)}`, async (t) => {
      const { page, tree } = await openSettings(t, sdk, { world: scriptedInstance({ status: statusOf(state) }) })
      assert.deepEqual(actionsView(tree()), buttons)
      assert.ok(findAll(tree(), (n) => n.props[STAND.primitive] === 'StateDot').length > 0, 'no StateDot')
      assert.deepEqual(page.errors, [])
    })
  }
  caseTest(sdk, 'CARD-STATE-EP', 'no answer', 'before any status answer nothing can be pressed', async (t) => {
    const { page, tree } = await openSettings(t, sdk, { world: scriptedInstance({ status: null }) })
    await page.until(() => requestsTo(page, 'GET', ROUTE.status).length > 0)
    assert.deepEqual(actionsView(tree()), IDLE)
  })

  caseTest(sdk, 'CARD-FAILED-EP', 'code and detail', "a failed start shows its code, on the card's hook too, and its detail", async (t) => {
    const status = statusOf(STATE.failed, { code: 'PROFILE_INCOMPATIBLE', detail: 'fbtest the reason DSH gave' })
    const { tree } = await openSettings(t, sdk, { world: scriptedInstance({ status }) })
    assert.equal(hooked(tree(), HOOK.code, status.code).length, 1)
    assert.ok(wordsOf(tree()).includes(status.code))
    assert.deepEqual(hooked(tree(), HOOK.detail).map(wordsOf), [status.detail])
  })

  for (const [part, state, withoutPlugins] of [['ready', STATE.ready, true], ['starting', STATE.starting, true], ['plugins loaded', STATE.ready, false]]) {
    caseTest(sdk, 'CARD-SAFE-DT', part, `${state}, withoutPlugins ${withoutPlugins} → ${withoutPlugins ? 'the card says so' : 'no mark'}`, async (t) => {
      const { tree } = await openSettings(t, sdk, { world: scriptedInstance({ status: statusOf(state, { withoutPlugins }) }) })
      assert.equal(hooked(tree(), HOOK.withoutPlugins).length, withoutPlugins ? 1 : 0)
    })
  }

  // ------------------------------------------------------------------ Restart and its confirmation
  for (const lang of PAGE_UI.langs) {
    caseTest(sdk, 'CARD-FLOW', lang, `${lang}: click → a dialog with Cancel, Disable Third-Party Plugins and Restart (nothing posted) → Cancel (nothing) → click → Restart → "Restarting…" disabled until answered → Restart`, async (t) => {
      const { page, tree, answer } = await heldRestart(t, sdk, STATE.ready, lang)
      const label = wordsOf(button(tree(), 'restart'))
      assert.deepEqual(openDialogs(tree()), [], 'a dialog is open before Restart was pressed')
      await page.press(button(tree(), 'restart'))
      const [dialog] = openDialogs(tree())
      const [safe, confirm] = [button([dialog], 'restartSafe'), button([dialog], 'restartConfirm')]
      const others = findAll([dialog], (n) => n.tag === 'button' && n.props[STAND.primitive] === 'Button' && n !== safe && n !== confirm)
      assert.equal(others.length, 1, 'the third button, Cancel')
      const words = [others[0], safe, confirm].map(wordsOf)
      if (lang === 'en') {
        assert.deepEqual([label, ...words], [LABEL.restart, LABEL.cancel, LABEL.restartSafe, LABEL.restart])
        assert.match(wordsOf(dialog), /running work.*stops/i)
      } else for (const text of [label, ...words, wordsOf(dialog)]) assert.match(text, CJK)
      await page.press(others[0])
      assert.deepEqual([openDialogs(tree()), posted(page, ROUTE.restart)], [[], []], 'Cancel closes the dialog and posts nothing')

      await page.press(button(tree(), 'restart'))
      await page.press(button(openDialogs(tree()), 'restartConfirm'))
      assert.deepEqual([openDialogs(tree()), posted(page, ROUTE.restart)], [[], [RESTART.plain]])
      assert.equal(actionsView(tree()).restart, 'disabled')
      const pending = wordsOf(button(tree(), 'restart'))
      if (lang === 'en') assert.equal(pending, LABEL.restarting)
      else assert.ok(CJK.test(pending) && pending !== label, pending)
      answer(statusOf(STATE.ready))
      await page.until(() => actionsView(tree()).restart === 'enabled')
      assert.equal(wordsOf(button(tree(), 'restart')), label)
      assert.deepEqual(alerts(tree()), [], 'an alert after a plain answer')
    })
  }
  caseTest(sdk, 'CARD-FLOW', 'safe', 'the confirmation\'s Disable Third-Party Plugins posts {withoutPlugins: true} once and closes the dialog', async (t) => {
    const { page, tree } = await openSettings(t, sdk)
    await page.press(button(tree(), 'restart'))
    await page.press(button(openDialogs(tree()), 'restartSafe'))
    assert.deepEqual([openDialogs(tree()), posted(page, ROUTE.restart)], [[], [RESTART.safe]])
  })

  // ------------------------------------------------------------------ after a failed start
  for (const [lang, name, once] of [['en', LABEL.safeStart, /this start only.*uninstalls nothing/], ['zh', '禁用第三方插件', /只对这次启动生效.*不会卸载/]]) {
    caseTest(sdk, 'CARD-SAFE-EP', lang, `${lang}: failed → the button "${name}", and beside it that it is for this start only and uninstalls nothing; the restart confirmation says the same`, async (t) => {
      const failed = await openSettings(t, sdk, { lang, world: scriptedInstance({ status: statusOf(STATE.failed) }) })
      assert.equal(wordsOf(button(failed.tree(), 'safeStart')), name)
      assert.match(wordsOf(failed.tree()), once)
      const { page, tree } = await openSettings(t, sdk, { lang })
      await page.press(button(tree(), 'restart'))
      const [dialog] = openDialogs(tree())
      assert.equal(wordsOf(button([dialog], 'restartSafe')), name)
      assert.match(wordsOf(dialog), once)
    })
  }
  for (const [lang, pluginsPage] of Object.entries(PLUGINS_PAGE)) {
    caseTest(sdk, 'CARD-EXITED-EP', lang, `${lang}: failed as Fishball stopped by itself → the reason names the button Disable Third-Party Plugins beside it by that button's own label, and no Plugins page, which can't be opened then`, async (t) => {
      const { page, tree } = await openSettings(t, sdk, { lang, world: scriptedInstance({ status: statusOf(STATE.failed, { code: EXITED }) }) })
      const copy = copyOf(page, lang)
      const [reason, label] = [copy[REASON + EXITED], copy.safeStart]
      assert.ok(label, 'the button has a label')
      assert.equal(actionsView(tree()).safeStart, 'enabled')
      assert.equal(wordsOf(button(tree(), 'safeStart')), label, 'the button in this state')
      assert.ok(wordsOf(tree()).includes(reason), 'the card shows the reason')
      assert.ok(reason.includes(label), `"${reason}" names "${label}"`)
      assert.doesNotMatch(reason, pluginsPage)
    })
    caseTest(sdk, 'CARD-REASON-EP', lang, `${lang}: failed, with each code the copy has a reason for → the card shows that reason, and none names a Plugins page of Fishball`, async (t) => {
      const codes = Object.keys(copyOf((await openSettings(t, sdk, { lang })).page, lang)).filter((key) => key.startsWith(REASON)).map((key) => key.slice(REASON.length))
      assert.ok(codes.includes(EXITED) && codes.length > 1, 'the reasons of the copy: ' + show(codes))
      const naming = []
      for (const code of codes) {
        const { page, tree } = await openSettings(t, sdk, { lang, world: scriptedInstance({ status: statusOf(STATE.failed, { code }) }) })
        const reason = copyOf(page, lang)[REASON + code]
        assert.ok(wordsOf(tree()).includes(reason), 'the card shows the reason of ' + code)
        if (pluginsPage.test(reason) && reason.includes('Fishball')) naming.push([code, reason])
      }
      assert.deepEqual(naming, [])
    })
  }
  for (const [name, body] of [['retry', RESTART.plain], ['safeStart', RESTART.safe]]) {
    caseTest(sdk, 'CARD-RETRY', name, `failed → ${LABEL[name]} posts ${show(body)} at once, with no confirmation; both buttons wait for the answer, whose state the card then shows`, async (t) => {
      const { page, tree, answer } = await heldRestart(t, sdk, STATE.failed)
      assert.equal(button(tree(), 'retry').props[STAND.variant], 'primary')
      assert.equal(wordsOf(button(tree(), name)), LABEL[name])
      await page.press(button(tree(), name))
      assert.deepEqual([openDialogs(tree()), posted(page, ROUTE.restart)], [[], [body]])
      assert.deepEqual(actionsView(tree()), { retry: 'disabled', safeStart: 'disabled' })
      answer(statusOf(STATE.starting))
      await page.until(() => hooked(tree(), HOOK.state, STATE.starting).length > 0)
      assert.deepEqual(actionsView(tree()), BUTTONS[STATE.starting])
    })
  }

  for (const [part, refused, words] of [['instance-disabled', RESTART.refusal, /^Instance Off$/], ['other code', RESTART.otherRefusal, new RegExp(RESTART.otherRefusal)], ['none', undefined, undefined]]) {
    caseTest(sdk, 'CARD-REFUSE', part, `restart answers ${refused === undefined ? 'without refused → no alert' : 'refused ' + refused + ' → an alert says so'}`, async (t) => {
      const world = scriptedInstance({ handlers: { ['POST ' + ROUTE.restart]: () => statusOf(STATE.ready, refused === undefined ? {} : { refused }) } })
      const { page, tree } = await openSettings(t, sdk, { world })
      await page.press(button(tree(), 'restart'))
      await page.press(button(openDialogs(tree()), 'restartConfirm'))
      assert.equal(posted(page, ROUTE.restart).length, 1)
      const shown = alerts(tree()).map(wordsOf)
      assert.equal(shown.length, words ? 1 : 0, show(shown))
      if (words) assert.match(shown[0], words)
    })
  }

  // ------------------------------------------------------------------ the polled status alone moves the card
  caseTest(sdk, 'CARD-LIVE', 'polled states', 'the status answer alone moves the buttons: ready → starting → failed → stopped → disabled → ready', async (t) => {
    const { page, world, tree } = await openSettings(t, sdk)
    for (const state of [STATE.starting, STATE.failed, STATE.stopped, STATE.disabled, STATE.ready]) {
      world.status = statusOf(state)
      await page.tick(POLL.everyMs)
      assert.deepEqual(actionsView(tree()), BUTTONS[state], 'after the status became ' + state)
    }
  })
  caseTest(sdk, 'CARD-POLL', 'visibility', `status read while mounted and visible (≥ ${POLL.minReads} reads in ${POLL.windowMs} ms of the page clock); none while hidden or unmounted`, async (t) => {
    const { page } = await openSettings(t, sdk)
    const statusReads = () => requestsTo(page, 'GET', ROUTE.status).length
    const span = async () => { const before = statusReads(); await page.tick(POLL.windowMs); return statusReads() - before }
    assert.ok((await span()) >= POLL.minReads, 'too few reads while visible')
    page.setHidden(true)
    assert.equal(await span(), 0, 'read while the page was hidden')
    page.setHidden(false)
    assert.ok((await span()) >= POLL.minReads, 'reading did not resume when the page became visible')
    await page.unmount(PLACES[0][0])
    assert.equal(await span(), 0, 'read after the card was unmounted')
  })
})
