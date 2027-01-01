/**
 * fishball-page's own style sheet: the page inserts a list of rule strings one by one into a constructed sheet
 * before anything else of it mounts, and a browser refuses a string that is not exactly one top-level rule, which
 * would leave the whole page unstarted.
 * Technique: EP over the two engines the page tells apart, with and without `:has()` (the second gets fewer rules).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { createBrowserSandbox } from 'fishball-test-helpers/browser-sandbox'
import { ConstructedStyleSheet } from 'fishball-test-helpers/style-sheet'
import { PAGE, PAGE_CLIENT, mountPage } from './support/mount.mjs'

const HOST = Object.freeze({ baseURI: 'http://fishball-child.test/', session: 'session-a' })
const ENGINES = Object.freeze([
  { row: 1, engine: 'an engine with :has()', has: true },
  { row: 2, engine: 'an engine without :has()', has: false },
])

/** The page mounted in an engine whose constructed sheets are of `Sheet`; answers the sheets it adopted. */
function adoptedSheets(t, { has, Sheet = ConstructedStyleSheet }) {
  const page = createBrowserSandbox({ lang: PAGE.lang, baseURI: HOST.baseURI })
  Object.assign(page.window, { CSS: { supports: () => has }, CSSStyleSheet: Sheet })
  page.runFile(PAGE_CLIENT)
  t.after(() => page.clearTimers())
  t.after(mountPage(page, new Map([[HOST.session, {}]]), HOST.session))
  return page.document.adoptedStyleSheets
}

for (const { row, engine, has } of ENGINES) {
  test(`PAGE-STYLE-EP-01 row ${row} the page mounts in ${engine} and adopts one sheet with its rules`, (t) => {
    const sheets = adoptedSheets(t, { has })
    assert.equal(sheets.length, 1)
    assert.ok(sheets[0].cssRules.length > 0, 'the sheet holds no rule')
  })

  test(`PAGE-STYLE-EP-02 row ${row} every entry of the style list is exactly one rule in ${engine}`, (t) => {
    const entries = []
    const refused = []
    // Goes on after a refusal, where a browser stops, so that one run names every offending entry.
    class ListedSheet extends ConstructedStyleSheet {
      insertRule(text, index) {
        entries.push(text)
        try { return super.insertRule(text, index) } catch (error) { refused.push(error.message); return index }
      }
    }
    const [sheet] = adoptedSheets(t, { has, Sheet: ListedSheet })
    assert.ok(entries.length > 0, 'the page inserted no rule')
    assert.equal(refused.length, 0, refused.length + ' of ' + entries.length + ' entries are not exactly one rule:\n' + refused.join('\n'))
    assert.equal(sheet.cssRules.length, entries.length)
  })
}
