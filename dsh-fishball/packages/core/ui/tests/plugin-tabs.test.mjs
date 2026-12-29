/**
 * The tabs of DSH's Plugins page on a narrow Fishball page: a title of ours that does not fit ends in an ellipsis
 * instead of running under the header's buttons.
 *
 * Techniques: BVA (page widths on both sides of the width the long title needs), EP (en, zh; first tab, ours).
 * The header is DSH's own markup and sheet (dsh-client-ui-plugin-manager's PluginManagerPage), under the rules of the
 * real fishball-page client, measured in Chromium; fishball-page/client.js is not read.
 */
import assert from 'node:assert/strict'
import { after } from 'node:test'
import { BROWSER, chromeBinary, frontendStyles, measure, stopBrowser, themeSheets } from 'fishball-test-helpers/browser'
import { caseTest } from 'fishball-test-helpers/cases'
import { cssModule } from './package/frame-layout.mjs'
import { stopFrameEnvironment } from './package/narrow-frame.mjs'
import { navPage } from './support/nav-page.mjs'

after(stopBrowser)
after(stopFrameEnvironment)

const PAGE = Object.freeze({ pkg: 'dsh-client-ui-plugin-manager', module: 'PluginManagerPage', height: 600 })
const TITLES = Object.freeze({ en: Object.freeze(['My plugins', 'Fishball Recommended']), zh: Object.freeze(['我的插件', 'Fishball 推荐']) })
const PX = 0.5

function header(titles, rules) {
  const { classes: c, css } = cssModule(PAGE.pkg, PAGE.module)
  const tab = (title, i) => `<button type="button" role="tab" aria-selected="${i === 0}"><span class="${c.tabLabel}" data-text="${title}">${title}</span></button>`
  const body = `<div class="${c.pageBody}"><div class="${c.pageBar} ${c.pageBarWorkspace} ${c.pageBarWithTabs}"><header class="${c.pageHead}">`
    + `<div class="${c.pageHeading}"><h1 class="${c.pageTitle}">Plugins</h1></div>`
    + `<div class="${c.toolbar}" data-plugin-header-part="toolbar"><button type="button" class="${c.addButton}"></button><button type="button" class="${c.addPrimary}"></button></div>`
    + `<div class="${c.pageTabs}" data-plugin-header-part="tabs"><div class="${c.pageTabList}" role="tablist">${titles.map(tab).join('')}</div></div>`
    + '</header></div></div>'
  const sheets = [...frontendStyles().sheets, ...themeSheets(), css, ...rules]
  return `<!doctype html><html data-fishball-page><head><meta charset="utf-8">${sheets.map((sheet) => `<style>${sheet}</style>`).join('')}</head><body style="margin:0">${body}</body></html>`
}
/** Runs in Chromium: each tab's and its title's edges, the toolbar's left edge, whether a title is cut, where its text starts. */
const PROBE = String(function probe() {
  const tabs = [...document.querySelectorAll('[role="tab"]')].map((tab) => {
    const label = tab.firstElementChild
    const text = document.createRange()
    text.selectNodeContents(label.firstChild)
    const style = getComputedStyle(label)
    return { left: tab.getBoundingClientRect().left, right: tab.getBoundingClientRect().right, labelLeft: label.getBoundingClientRect().left, labelRight: label.getBoundingClientRect().right,
      textLeft: text.getBoundingClientRect().left, textWidth: text.getBoundingClientRect().width, clips: style.overflowX === 'hidden' && style.textOverflow === 'ellipsis', width: label.getBoundingClientRect().width }
  })
  return { tabs, toolbar: document.querySelector('[data-plugin-header-part="toolbar"]').getBoundingClientRect().left }
})
const show = (v) => JSON.stringify(v)

/** [language, page width, whether our title is cut]. This header stands alone: the real page's side gutters cost it a few pixels more. */
for (const [lang, width, cut] of [['en', 320, true], ['en', 360, true], ['en', 400, false], ['en', 480, false], ['en', 1280, false], ['zh', 360, false]]) {
  caseTest('PLUGIN-TABS-BVA-01', `${lang} ${width}px`, `the tabs end before the header's buttons; "${TITLES[lang][1]}" is ${cut ? 'cut with an ellipsis, from its start' : 'whole'}, "${TITLES[lang][0]}" always whole`, async (t) => {
    if (!chromeBinary()) { t.skip(BROWSER.skipNoChrome); return }
    const rules = (await navPage(t)).styles()
    const r = await measure(header(TITLES[lang], rules), PROBE, null, { width, height: PAGE.height })
    const [first, ours] = r.tabs
    assert.ok(ours.right <= r.toolbar + PX, `the tab ends at ${ours.right}, the buttons start at ${r.toolbar}`)
    assert.ok(ours.labelRight <= ours.right + PX, 'the title leaves its tab: ' + show(ours))
    assert.ok(first.width >= first.textWidth - PX, 'the first title is cut: ' + show(first))
    assert.equal(ours.textWidth > ours.width + PX, cut, show(ours))
    if (cut) assert.ok(ours.clips && Math.abs(ours.textLeft - ours.labelLeft) <= PX, 'no ellipsis, or not from the start: ' + show(ours))
  })
}
