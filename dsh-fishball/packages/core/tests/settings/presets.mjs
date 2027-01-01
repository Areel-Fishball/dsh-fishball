/**
 * The presets (DESIGN §51.5), the settings page's part: General has one line for Everything's, with their number, which opens
 * fishball-ui's panel of them. Techniques: BVA (none, one, many), DT (what core answers x the number), ST (one was deleted), UC (the press).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { TAB, TABS } from './constants.mjs'
import { loadSettings, settingsWorld, textOf } from './page.mjs'

const PRESETS = Object.freeze({
  card: 'data-fishball-presets-card', open: 'data-fishball-presets-open', route: 'api/fishball/presets', everything: 'p_default', service: 'fishballPresets', changed: 'fishball:presets',
  title: Object.freeze({ zh: '全局预设', en: 'Global Presets' }),
})
const found = (count) => ({ status: 200, json: { ok: true, projects: [], presets: Array.from({ length: count }, (_, i) => ({ projectId: PRESETS.everything, name: 'fbtest-' + i })) } })

async function open(t, { lang = 'en', answer = () => found(2) } = {}) {
  const opened = []
  const world = settingsWorld({ lang, services: { [PRESETS.service]: { open: (args) => opened.push({ ...args }) } } })
  const asked = []
  world.route(PRESETS.route, (call) => { asked.push([call.method, new URL(call.url).searchParams.get('projectId')]); return answer() })
  const page = await loadSettings(t, world)
  await page.openPlugin()
  await page.selectTab(TAB.general)
  const button = () => page.byAttr(PRESETS.open, undefined, page.byAttr(PRESETS.card))[0]
  return { page, world, opened, asked, button, number: () => textOf(button()).trim() }
}

export function registerPresetsCases() {
  for (const lang of ['en', 'zh']) for (const count of [0, 1, 12]) {
    caseTest('SET-PRESETS-BVA-01', lang + ' ' + count, 'General, and no other tab, has the line, which says how many presets Everything has; it writes nothing', async (t) => {
      const { page, asked, number } = await open(t, { lang, answer: () => found(count) })
      assert.ok(textOf(page.byAttr(PRESETS.card)[0]).includes(PRESETS.title[lang]))
      assert.deepEqual([number(), asked[0]], [String(count), ['GET', PRESETS.everything]])
      const tabs = []
      for (const { id } of TABS) { await page.selectTab(id); if (page.byAttr(PRESETS.card).length > 0) tabs.push(id) }
      assert.deepEqual([tabs, page.writes()], [[TAB.general], []])
    })
  }

  for (const [what, answer] of [['a refusal', () => ({ status: 409, json: { ok: false } })], ['no route', () => ({ status: 404, text: '' })], ['no connection', () => 'reject']]) {
    caseTest('SET-PRESETS-DT-01', what, 'without an answer the line stands without a number and still opens the panel', async (t) => {
      const { page, opened, button, number } = await open(t, { answer })
      assert.equal(number(), '')
      await page.press(button())
      assert.equal(opened.length, 1)
    })
  }

  caseTest('SET-PRESETS-UC-01', 'a press', 'opens the panel of Everything\'s presets', async (t) => {
    const { page, opened, button } = await open(t)
    assert.equal(button().tag, 'button')
    await page.press(button())
    assert.deepEqual(opened, [{ projectId: PRESETS.everything }])
  })

  caseTest('SET-PRESETS-ST-01', 'one was deleted', 'the number is counted again on the window event', async (t) => {
    let count = 2
    const { page, world, number } = await open(t, { answer: () => found(count) })
    count = 1
    assert.equal(number(), '2')
    world.dispatchWindow(PRESETS.changed)
    await page.settled()
    assert.equal(number(), '1')
  })
}
