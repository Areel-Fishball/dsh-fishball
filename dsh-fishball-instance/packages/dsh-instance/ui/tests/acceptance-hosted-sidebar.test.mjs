// DSH's own sidebar bundle draws and clicks Fishball's row; it opens the same panel as the settings page's Open Fishball.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { caseName, eachSdk } from '@dsh-instance/test-helpers/cases'
import { assertFramed, hostedRows, mountMain, one, world } from './draw/cases.mjs'
import { PORTAL, REMOTE, SLOT, TAG, WAIT } from './draw/constants.mjs'
import { mountNativeSidebar } from './draw/native-sidebar.mjs'
import { byTag, press, textIn } from './draw/world.mjs'

const NAV = Object.freeze({ hosted: 'Fishball', plugins: 'Plugins', label: 'aria-label', current: 'page', longName: 'Local project planning and review workspace for the whole team' })
const URL_STATES = Object.freeze([
  { label: 'blank', url: null },
  { label: 'set', url: REMOTE.page },
  { label: 'cleared', url: null },
])
const glyphSize = (button) => {
  const { props } = one(byTag([button], TAG.svg), 'sidebar button glyph')
  return [props.width, props.height]
}
const titleOf = (button, label) => one(byTag([button], 'span').filter((node) => textIn(node) === label), 'visible sidebar title')

eachSdk((sdk) => {
  test(caseName(sdk, 'HOSTED-SIDEBAR', 'blank → set → cleared', 'one Fishball row whatever its Quick access URL, opening the same panel as Open Fishball: the one-time admission, or the page at the URL'), { timeout: WAIT.testMs }, async (t) => {
    const { w, page } = await world(t, sdk)
    const sidebar = await mountNativeSidebar(t, sdk, page, NAV.plugins)
    const goToPlugins = () => press(page, one(sidebar.buttons(NAV.plugins), NAV.plugins))
    // Tickets are one-time URLs, so the selected panel is compared and each frame checked against its own admission.
    const fromSettings = await mountMain(page)
    await assertFramed(page, fromSettings, w)
    await fromSettings.unmount()
    await goToPlugins()
    for (const { label, url } of URL_STATES) {
      w.publishHosted({ url })
      await sidebar.sync()
      const row = one(sidebar.buttons().filter((button) => button.props[NAV.label] !== NAV.plugins), label + ': Fishball rows')
      assert.equal(row.props[NAV.label], NAV.hosted)
      const admissions = w.child.admissions.length
      await press(page, row)
      assert.equal(page.activePanel(), PORTAL.panelId, label)
      const view = await page.mount(SLOT.main, {}, (entry) => entry.options.key === PORTAL.panelId)
      if (url === null) await assertFramed(page, view, w)
      else assert.ok(await page.waitFor(() => byTag(view.tree(), TAG.iframe)[0]?.props.src === REMOTE.framed('en')), label + ': not the published page')
      assert.equal(w.child.admissions.length - admissions, url === null ? 1 : 0, label + ': admissions')
      await view.unmount()
      await goToPlugins()
    }
  })

  test(caseName(sdk, 'QA-SIDEBAR', 'native row', 'the row is DSH\'s own: its button, title and glyph are styled and sized as the Plugins row, a long name included, and it carries the selection'), { timeout: WAIT.testMs }, async (t) => {
    const { w, page } = await world(t, sdk)
    const sidebar = await mountNativeSidebar(t, sdk, page, NAV.plugins)
    const button = (name) => one(sidebar.buttons(name), 'sidebar button ' + name)
    const reference = () => button(NAV.plugins)
    const wrapper = (node) => { const { className, style } = sidebar.wrapper(node).props; return { className, style } }
    await press(page, reference())
    const selected = wrapper(reference())
    for (const name of [NAV.hosted, NAV.longName]) {
      w.publishHosted({ name })
      assert.ok(await page.waitFor(async () => { await sidebar.sync(); return sidebar.buttons(name).length === 1 }), 'no row named ' + name)
      const row = button(name)
      assert.ok(row.props.className, 'the native button supplies the row class')
      assert.deepEqual([row.props.type, row.props.className, row.props.style], ['button', reference().props.className, reference().props.style])
      const [title, native] = [titleOf(row, name), titleOf(reference(), NAV.plugins)]
      assert.deepEqual([title.props.className, title.props.style], [native.props.className, native.props.style], 'the title')
      assert.deepEqual(glyphSize(row), glyphSize(reference()), 'the glyph')
      assert.equal(row.props['aria-current'], undefined)
    }
    await press(page, button(NAV.longName))
    assert.equal(button(NAV.longName).props['aria-current'], NAV.current)
    assert.equal(reference().props['aria-current'], undefined)
    assert.deepEqual(wrapper(button(NAV.longName)), selected, 'the selected fill')
    assert.equal(hostedRows(page).length, 1)
  })
})
