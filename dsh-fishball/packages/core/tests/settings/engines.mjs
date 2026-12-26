/**
 * The card "Coding agents on this computer" (Connections tab): one switch each, off until the owner switches it on, and what was found
 * (GET api/fishball/engines). Requirements: a switch writes that agent's setting alone; one that cannot be used says why and cannot be
 * switched on, but can be switched off; the target that stands for them is not listed among the DSHs. Techniques: DT, ST, EP (en, zh).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { CORE, MARK, TAB } from './constants.mjs'
import { loadSettings, set, settingsWorld, textOf } from './page.mjs'

const CARD_KEY = 'fb.card.engines'
const ITEM = 'data-fishball-engine'
const PATH = 'api/fishball/engines'
const TITLE = Object.freeze({ en: 'Coding agents on this computer', zh: '这台电脑上的编程助手' })
const agent = (engine, name, more) => ({ engine, name, enabled: false, ready: true, version: '1.2.3', ...more })

async function open(t, { engines, stored, lang = 'en', answer = { status: 200, json: { engines } } }) {
  const world = settingsWorld({ lang, core: stored === undefined ? {} : { engines: stored } })
  world.route(PATH, () => answer, { method: 'GET' })
  const page = await loadSettings(t, world)
  await page.openPlugin()
  await page.selectTab(TAB.connections)
  await page.settled()
  return page
}
const card = (page) => page.card(CARD_KEY)
const items = (page) => page.within(card(page), (n) => n.props?.[ITEM] !== undefined)
const itemOf = (page, engine) => items(page).find((n) => n.props[ITEM] === engine)
const switchOf = (page, engine) => page.within(itemOf(page, engine), (n) => n.props[MARK.primitive] === MARK.switch)[0]

export function registerEngineCases() {
  for (const lang of ['en', 'zh']) {
    caseTest('SET-ENGINES-DT-01', 'found x switched, ' + lang, 'each agent has one line with its version and a sentence of its own for each state; a switch can be put on only for one that can be used, and off always', async (t) => {
      const said = new Set()
      for (const [more, on, disabled] of [
        [{}, false, false], [{}, true, false], [{ ready: false, reason: 'not-installed', version: undefined }, false, true], [{ ready: false, reason: 'too-old' }, false, true], [{ ready: false, reason: 'untested' }, true, false],
        [{ ready: false, reason: 'not-signed-in' }, false, true], [{ ready: false, reason: 'failed' }, false, true],
      ]) {
        const page = await open(t, { engines: [agent('codex', 'Codex', { ...more, enabled: on })], stored: { codex: { enabled: on } }, lang })
        assert.ok(textOf(card(page)).includes(TITLE[lang]))
        const text = textOf(itemOf(page, 'codex'))
        assert.ok(!text.includes('engine.'), 'a state without words: ' + text)
        assert.equal(text.includes('1.2.3'), !('version' in more))
        said.add(text.replace('1.2.3', ''))
        const { checked, disabled: held } = switchOf(page, 'codex').props
        assert.deepEqual([checked, Boolean(held)], [on, disabled], JSON.stringify(more))
        assert.deepEqual(page.writes(), [])
      }
      assert.equal(said.size, 6, 'two states read the same: ' + [...said].join(' | '))
    })
  }
  caseTest('SET-ENGINES-ST-01', 'on and off', 'a switch writes that agent\'s setting alone, at once; the other stays as it is', async (t) => {
    const page = await open(t, { engines: [agent('codex', 'Codex'), agent('claude', 'Claude Code')] })
    switchOf(page, 'claude').props.onChange(true)
    assert.ok(await page.until(() => page.coreValue().engines?.claude?.enabled === true))
    assert.deepEqual([switchOf(page, 'claude').props.checked, switchOf(page, 'codex').props.checked], [true, false])
    switchOf(page, 'claude').props.onChange(false)
    assert.ok(await page.until(() => page.coreValue().engines?.claude?.enabled === false))
    assert.deepEqual(page.writes(), [true, false].map((value) => ({ ns: CORE.namespace, ops: [set(['engines', 'claude', 'enabled'], value)] })))
  })
  caseTest('SET-ENGINES-EP-01', 'not read', 'when the agents cannot be looked for the card says so, and offers no switch', async (t) => {
    for (const answer of [{ status: 500, json: {} }, { status: 200, json: { engines: 'x' } }]) {
      const page = await open(t, { answer })
      assert.equal(items(page).length, 0)
      assert.match(textOf(card(page)), /unavailable|could not|cannot/i)
    }
  })
}
