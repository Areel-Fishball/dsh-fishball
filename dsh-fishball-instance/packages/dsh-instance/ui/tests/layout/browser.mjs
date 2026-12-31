/**
 * The real headless Chromium of the layout rows: dsh-test-support's launcher with this suite's binary variable
 * (FBTEST_CHROME) and profile prefix. The pages of ../draw have no layout engine, so a box is only measured here.
 */
import { attachTab, launchChromium } from 'dsh-test-support/chromium'
import { untilOrFail } from 'dsh-test-support/wait'
import { CHROME } from './constants.mjs'

/** Starts Chromium: `{stop, login, open, waitFor}`, or null without a binary (the rows then skip, saying so). */
export async function launch() {
  const browser = await launchChromium({ env: CHROME.env, tempPrefix: CHROME.tempPrefix, startMs: CHROME.startMs })
  if (!browser) return null
  const { devtools } = browser
  return {
    stop: browser.stop,
    /** Puts the logged-in owner's cookie (`name=value; …`) into the browser for `origin`. */
    async login(origin, cookie) {
      for (const pair of cookie.split(';').map((p) => p.trim()).filter(Boolean)) {
        const at = pair.indexOf('=')
        await devtools.send('Storage.setCookies', { cookies: [{ name: pair.slice(0, at), value: pair.slice(at + 1), url: origin }] })
      }
    },
    /** A new tab at `url`, `width` CSS pixels wide, with `colorScheme` emulated. */
    async open(url, { width, colorScheme }) {
      const tab = await attachTab(devtools)
      try {
        await tab.resize(width, CHROME.height)
        await tab.scheme(colorScheme)
        await tab.navigate(url)
      } catch (error) { await tab.close(); throw error }
      return tab
    },
    /** Polls `expression` in `tab` until it is truthy (a harness wait, never an oracle). */
    waitFor: (tab, expression, budgetMs, what) => untilOrFail(() => tab.evaluate(expression).catch(() => false), budgetMs, what, CHROME.pollMs),
  }
}
