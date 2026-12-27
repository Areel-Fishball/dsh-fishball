/**
 * A real DSH process with the shipped sidebar row (ui/) and the stand-in instance (instance-fixture/), one per SDK and
 * file, and one headless Chromium per file. Each case opens its own logged-in tab and closes it.
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import { after } from 'node:test'
import { bootHost, newHome, removeHome } from '@dsh-instance/test-helpers/host-dsh'
import { launch } from './browser.mjs'
import { CHROME, FIXTURE, NAV, ROW_UI } from './constants.mjs'

let browser
const chromium = () => (browser ??= launch())
after(async () => { const b = await browser?.catch(() => null); await b?.stop() })

/** The reason a browser row cannot run here, or null. */
export async function noBrowser() {
  return (await chromium()) ? null : 'no local Chromium (set ' + CHROME.env + '): no real layout engine, so this layout row cannot run'
}

/** The bundle under test: the fixture's rows, and ui/ as the package the second one names. */
const LINKS = Object.freeze([
  { name: FIXTURE.bundle, dir: path.join(import.meta.dirname, 'instance-fixture') },
  { name: ROW_UI.name, dir: path.resolve(import.meta.dirname, '..', '..'), bundle: false },
])
const hosts = new Map()
after(async () => {
  for (const { home, booted } of hosts.values()) {
    await (await booted.catch(() => null))?.stop()
    removeHome(home, FIXTURE.label)
  }
})

/** The SDK's DSH, with no look, light or notice left from another row. */
export async function lookHost(sdk) {
  if (!hosts.has(sdk)) {
    const home = newHome(FIXTURE.label)
    hosts.set(sdk, { home, booted: bootHost(home, { sdk, links: LINKS }) })
  }
  const host = await hosts.get(sdk).booted
  const face = {
    host,
    /** One sidebar tool call, as Fishball sends it. */
    async call(tool, args) {
      const { json } = await host.post(FIXTURE.call, { tool, args })
      assert.equal(json?.ok, true, 'harness: ' + tool + ' ' + JSON.stringify(json))
    },
    child: (state) => host.post(FIXTURE.child, { state }),
  }
  await host.post(ROW_UI.opened, {})
  await face.child('stopped')
  return face
}

/** Page-side: click the deepest element whose collapsed text is exactly `text` (under `scope`). */
export const clickText = (text, scope = 'document') => `(() => { const el = [...${scope}.querySelectorAll('*')].filter((e) => e.textContent.replace(/\\s+/g, ' ').trim() === ${JSON.stringify(text)}).at(-1); if (!el) return false; el.click(); return true })()`

/** A logged-in tab on the DSH `host` in `scheme` (light / dark), with DSH's first-run notice dismissed: `{tab, b}`. */
export async function openDsh(t, host, scheme) {
  const b = await chromium()
  await b.login(host.origin, host.cookie)
  const tab = await b.open(host.origin + '/', { width: CHROME.width, colorScheme: scheme })
  t.after(() => tab.close())
  await b.waitFor(tab, `document.querySelectorAll(${JSON.stringify(NAV.tree)}).length > 0`, CHROME.loadMs, 'DSH sidebar')
  const notice = `[...document.querySelectorAll('[role=dialog]')].find((x) => [...x.querySelectorAll('*')].some((e) => e.textContent.trim() === ${JSON.stringify(NAV.firstRun)}))`
  const dismissed = await b.waitFor(tab, `(() => { const d = ${notice}; return d ? ${clickText(NAV.firstRun, 'd')} : false })()`, CHROME.firstRunMs, 'the first-run notice').catch(() => false)
  // DSH keeps it over the whole page until the answer is saved: a mouse click before that lands on it, not on the page.
  if (dismissed) await b.waitFor(tab, `!${notice}`, CHROME.loadMs, 'the first-run notice to close')
  // Then, in a home without a model, DSH asks for one, over the page too. Its close button has no words.
  const start = `[...document.querySelectorAll('[role=dialog]')].find((x) => x.textContent.includes(${JSON.stringify(NAV.getStarted)}))`
  const closed = await b.waitFor(tab, `(() => { const close = [...(${start}?.querySelectorAll('button') ?? [])].find((e) => e.textContent.trim() === ''); close?.click(); return Boolean(close) })()`, CHROME.firstRunMs, 'the model question').catch(() => false)
  if (closed) await b.waitFor(tab, `!${start}`, CHROME.loadMs, 'the model question to close')
  return { tab, b }
}
