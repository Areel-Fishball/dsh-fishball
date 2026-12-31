/**
 * The settings card mounted in each place it is drawn (README "Settings card"): DSH's Plugins page
 * (its plugins.bundle.config entry keyed by the package name, DSH plugin-manager README
 * "Configuration pages"; view 'page') and the Fishball section of DSH's Settings (fishball.settings.editor).
 */
import assert from 'node:assert/strict'
import { HOOK, PAGE_UI, SLOT } from './constants.mjs'
import { hooked, scriptedInstance } from './fakes.mjs'
import { openInstancePage } from './page.mjs'

/** The places: [name, the entry's slot, the owner's props]. */
export const PLACES = Object.freeze([['Plugins page', SLOT.bundleConfig, { view: 'page' }], ['Fishball section', SLOT.fishballEditor, {}]])

/** Mount the card of an open page at `place`; returns the reader of its tree. */
export function mountCard(page, [name, slot, props] = PLACES[0]) {
  const entry = page.entriesOf(slot).find(({ options }) => (options.key ?? options.id) === PAGE_UI.id)
  assert.ok(entry, 'no ' + slot + ' entry of ' + PAGE_UI.id + '; slots ' + JSON.stringify(page.slotNames()) + '; errors ' + page.errors.join('; '))
  return page.mount(name, entry, props)
}

/** Open the page over a scripted instance and mount the card, once it shows the scripted state (if any). */
export async function openSettings(t, sdk, { lang, world = scriptedInstance(), place, config, portal } = {}) {
  const page = await openInstancePage(t, { sdk, lang, respond: world.respond, config, portal })
  const tree = await mountCard(page, place)
  if (world.status) await page.until(() => hooked(tree(), HOOK.state, world.status.state).length > 0)
  return { page, world, tree }
}
