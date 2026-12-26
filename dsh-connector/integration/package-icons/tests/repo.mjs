/** What the package-icon rows bind to: the package, the shared SVG reader and the approved drawing, and a Chromium. */
import { caseName } from 'dsh-connector-test-helpers/cases'
import { versionsDir } from 'dsh-connector-test-helpers/config'
import { launch } from 'dsh-connector-test-helpers/page/chrome'
import { NPM, PRODUCT } from 'dsh-connector-test-helpers/static/constants'
import { iconMismatch, parseXml, walk } from 'dsh-connector-test-helpers/static/icon-set'
import { RENDER } from './constants.mjs'

export const PACKAGE = PRODUCT.connector
export const NPM_PATH = NPM.path
export const VERSIONS_DIR = versionsDir
export { caseName, iconMismatch, parseXml, walk }

/** A Chromium whose evaluate(scheme, expression) runs in a fresh blank tab under that scheme; null when none is installed. */
export async function openBrowser() {
  const b = await launch()
  if (!b) return null
  return {
    async evaluate(scheme, expression) {
      const tab = await b.open(RENDER.blank, { ...RENDER.viewport, colorScheme: scheme })
      try { return await tab.evaluate(expression) } finally { await tab.close() }
    },
    stop: () => b.stop(),
  }
}
