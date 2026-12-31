/**
 * First-run guide (R3), the settings page's part: General has a card for it, whose button asks for the guide by a window event and writes
 * nothing. Who hears the event is fishball-page's launcher (fishball-ui's NAV rows). Technique: EP (languages), UC (the press).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { GUIDE, TAB, TABS } from './constants.mjs'
import { loadSettings, settingsWorld, textOf } from './page.mjs'

export function registerGuideCases() {
  for (const lang of ['en', 'zh']) {
    caseTest('GUIDE-CARD-UC-01', lang, 'General, and no other tab, has the guide\'s card; its button sends ' + GUIDE.event + ' once and saves nothing (' + lang + ')', async (t) => {
      const world = settingsWorld({ lang })
      const sent = []
      world.onSandbox = (page) => {
        page.CustomEvent = CustomEvent
        page.dispatchEvent = (event) => { sent.push(event.type); return true }
      }
      const page = await loadSettings(t, world)
      await page.openPlugin()
      const counts = {}
      for (const { id } of TABS) { await page.selectTab(id); counts[id] = page.byAttr(GUIDE.card).length }
      assert.deepEqual(counts, { ...Object.fromEntries(TABS.map(({ id }) => [id, 0])), [TAB.general]: 1 })
      await page.selectTab(TAB.general)
      const [button] = page.byAttr(GUIDE.open, undefined, page.byAttr(GUIDE.card))
      assert.equal(button.tag, 'button')
      assert.ok(page.shown(button) && textOf(button).trim() !== '')
      assert.deepEqual(sent, [])
      await page.press(button)
      assert.deepEqual([sent, page.writes()], [[GUIDE.event], []])
    })
  }
}
