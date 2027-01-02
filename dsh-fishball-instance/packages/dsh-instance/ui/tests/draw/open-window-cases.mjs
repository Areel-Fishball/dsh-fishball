/**
 * Open in New Window (constants.mjs OPEN_WINDOW; PLAN.md Q7, U8). A decision table over the window: framing a url (H1),
 * its admission (H3), the hostname refusal (H4), the child not ready (H6), no instance; it gives the button or none. EP
 * of the language (label, opened lang).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { caseName } from '@dsh-instance/test-helpers/cases'
import { mountMain, openThenLoseInstance, world } from './cases.mjs'
import { windowView } from './frame-ready-cases.mjs'
import { ATTR, CHILD, OPEN_WINDOW as O, PAGE_HOST, REMOTE, TAG, TEXT, WAIT } from './constants.mjs'
import { byTag, hostWorld, press, textIn, withAttr } from './world.mjs'

const [en, zh] = TEXT.langs
const [URL_SET, NO_URL] = [Object.freeze({ url: REMOTE.page }), REMOTE.noPage[0][1]]
const rowCase = (sdk, part, title, fn) => test(caseName(sdk, O.id, part, title), { timeout: WAIT.testMs }, fn)
const openButtons = (view, lang) => byTag(view.tree(), TAG.button).filter((b) => [b.props[ATTR.ariaLabel], b.props.title, textIn(b)].includes(O.label[lang]))
/** One button labelled in `lang`; its click calls window.open(url, target, features) exactly once. */
async function assertOpens(page, view, url, lang = en) {
  assert.ok(await page.waitFor(() => openButtons(view, lang).length === 1), 'no single Open in New Window button: ' + textIn(view.tree()))
  await press(page, openButtons(view, lang)[0])
  assert.deepEqual(page.opened, [[url, O.target, O.features]])
}
const hostedView = async (t, sdk, hosted, child, host) => {
  const { page } = await world(t, sdk, { host: { hosted, child: { status: child } }, page: { host } })
  return { page, view: await mountMain(page) }
}

export function registerOpenWindowCases(sdk) {
  for (const [host, lang] of [[PAGE_HOST.loopback, en], [PAGE_HOST.tunnel, zh]]) {
    rowCase(sdk, 'H1 ' + host + ' ' + lang, `the hosted row framing its url on ${host} in ${lang} → "${O.label[lang]}" opens the frame's src once`, async (t) => {
      const v = await windowView(t, await hostWorld(t, sdk, { hosted: URL_SET }), { host, lang })
      await v.signal({ origin: REMOTE.origin })
      assert.equal(v.frame().props.src, REMOTE.framed(lang))
      await assertOpens(v.page, v.view, REMOTE.framed(lang), lang)
    })
  }
  for (const [part, open, attr] of [
    ['H3 admission', (t) => hostedView(t, sdk, NO_URL, CHILD.ready, PAGE_HOST.loopback), ATTR.frame],
    ['H4 hostname refused', (t) => hostedView(t, sdk, NO_URL, CHILD.ready, PAGE_HOST.tunnel), ATTR.hostnameRefused],
    ['H6 child not ready', (t) => hostedView(t, sdk, URL_SET, CHILD.notReady[1], PAGE_HOST.tunnel), ATTR.embedState],
    ['no instance', async (t) => { const { w, page } = await world(t, sdk, { host: { hosted: NO_URL } }); return { page, view: await openThenLoseInstance(page, w) } }, ATTR.noInstance],
  ]) {
    rowCase(sdk, part, `${part}: no Open in New Window`, async (t) => {
      const { page, view } = await open(t)
      assert.ok(await page.waitFor(() => withAttr(view.tree(), attr).length > 0), 'the window did not reach its state: ' + textIn(view.tree()))
      assert.deepEqual(TEXT.langs.flatMap((lang) => openButtons(view, lang)), [], 'an Open in New Window button')
    })
  }
}
