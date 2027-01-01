/**
 * DRAWN-ICON-REGION: fishball-ui's sidebar brand (client.brand.js), fishball-page (fishball-page/client.js), core's settings
 * chunk (client.settings.js) and, since a connected DSH shows main's look (2026-12-23), dsh-instance's browser shell
 * (client.shell.js) are classic browser modules that can import no package module, and fishball-core
 * (src/main-icon/appearance.js) may import nothing of fishball-ui (HOST-EP-03), so `node scripts/client-stamps.mjs` copies the
 * `drawn-icon` region of dsh-fishball/packages/core/ui/src/drawn-icon.js into each, re-indented (task t_c2c8b057). The one picker
 * of icons (`saved-icons`, ui/src/saved-icons.js, 2026-12-31: "Wherever an icon is chosen the choices are the same") is copied so
 * into the two that choose one, the settings chunk and fishball-page. This root row (the root may read both sides as files) pins
 * that each copy is its source's region exactly, that no copy restates the region's own text outside it, and that staleStamps
 * reports none of them.
 * A drifted copy (in a temp repository): tests/client-stamps.test.mjs. The third shared region: tests/main-appearance-region.test.mjs.
 * Techniques: EP over the copies of each region; exact equality (a one-character drift fails); occurrence count = 1.
 */
import assert from 'node:assert/strict'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { staleStamps } from '../scripts/client-stamps.mjs'
import { regionOf } from './support/region.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '')
const CORE = join(ROOT, 'dsh-fishball', 'packages', 'core')
const UI = join(CORE, 'ui')
const PAGE = join(UI, 'fishball-page', 'client.js')
const SETTINGS = join(CORE, 'client.settings.js')
/** `once`: text that only this region holds; each copy must carry it once, inside the region. */
const REGIONS = Object.freeze([
  Object.freeze({
    name: 'drawn-icon',
    source: join(UI, 'src', 'drawn-icon.js'),
    copies: Object.freeze([join(UI, 'client.brand.js'), PAGE, SETTINGS,
      join(ROOT, 'dsh-fishball-instance', 'packages', 'dsh-instance', 'ui', 'src', 'client', 'client.shell.js'),
      join(CORE, 'src', 'main-icon', 'appearance.js')]),
    /**
     * The whitelist / palette. The palette marker is blue's light surface, not its seed: since the main-session appearance
     * (2026-12-21) the preset Blue #3974ED is also restated, by design, in each copy's main-appearance region
     * (tests/main-appearance-region.test.mjs).
     */
    once: Object.freeze(['MmLlHhVvCcSsQqTtAaZz', '#d8e7ff']),
  }),
  Object.freeze({
    name: 'saved-icons',
    source: join(UI, 'src', 'saved-icons.js'),
    copies: Object.freeze([SETTINGS, PAGE]),
    /** The owner's writes of the kept icons and the event that leads to Everything (project-icon.md "Saved icons", DESIGN "Drawn icons"). */
    once: Object.freeze(['api/fishball-taskboard/icon/remove', 'api/fishball-taskboard/icon/wear', 'fishball:draw-icon']),
  }),
])
const COPIES = Object.freeze([...new Set(REGIONS.flatMap(({ copies }) => copies))])

for (const { name, source, copies, once } of REGIONS) {
  test('DRAWN-ICON-REGION-1 ' + name + ': each copy\'s region, de-indented, equals the source region exactly', () => {
    const { body } = regionOf(source, name)
    for (const copy of copies) assert.deepEqual(regionOf(copy, name).body, body, copy)
  })

  test('DRAWN-ICON-REGION-2 ' + name + ': no copy restates the region\'s own text outside it (each marker text once, inside it)', () => {
    for (const copy of copies) {
      const { text, begin, finish } = regionOf(copy, name)
      for (const needle of once) {
        const at = [...text.matchAll(new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'))].map((m) => m.index)
        assert.equal(at.length, 1, copy + ': ' + needle + ' occurs ' + at.length + ' times')
        assert.ok(at[0] >= begin && at[0] < finish, copy + ': ' + needle + ' is outside the region')
      }
    }
  })
}

test('DRAWN-ICON-REGION-3: staleStamps(repository root) reports none of the copies', () => {
  const stale = staleStamps(ROOT)
  assert.deepEqual(stale.filter((file) => COPIES.includes(file)), [], 'stale: ' + JSON.stringify(stale))
})
