/**
 * HOSTED-ROW-NAME (the user, 2026-12-09): Fishball's row in the main DSH's sidebar shows its own name (its Identity
 * "Name", the snapshot's `hosted.name`), e.g. "鱼丸"; with no name known (null, empty, nothing reported) it reads
 * "Fishball". A new snapshot renames the row live, and while the page has no snapshot the last name stays. Techniques: a
 * decision table of the stated name, state transitions over the host's real sidebar (native-sidebar.mjs).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { caseName } from '@dsh-instance/test-helpers/cases'
import { fakeTimers } from '../support/clocks.mjs'
import { hostedRows, labelOf, world } from './cases.mjs'
import { ROUTE, WAIT } from './constants.mjs'
import { mountNativeSidebar } from './native-sidebar.mjs'

export const HOSTED_NAME = Object.freeze({
  /** The local default label (the row's title without a name). */
  fallback: 'Fishball',
  name: '鱼丸',
  renamed: 'Navigator',
  /** R2c (the user, 2026-12-09): no capitalisation; names shown exactly as spelled. */
  spelled: Object.freeze(['iFish', 'fishball-dev']),
  /** The host sidebar's reference row the native sidebar helper adds beside ours. */
  plugins: 'Plugins',
})
const rowCase = (sdk, id, part, title, fn) => test(caseName(sdk, id, part, title), { timeout: WAIT.testMs }, fn)
const shown = (name) => ({ url: null, name })

/** [label, what Fishball reported (undefined: nothing yet), the row's label]. */
const NAME_ROWS = Object.freeze([
  ['named', shown(HOSTED_NAME.name), HOSTED_NAME.name],
  ['name null (nameless)', shown(null), HOSTED_NAME.fallback],
  ['empty name', shown(''), HOSTED_NAME.fallback],
  ['nothing reported', undefined, HOSTED_NAME.fallback],
])

export function registerHostedNameCases(sdk) {
  for (const name of HOSTED_NAME.spelled) {
    rowCase(sdk, 'HOSTED-ROW-NAME-EP-01', name, 'the snapshot states the name ' + JSON.stringify(name) + ' → the host\'s real sidebar row reads exactly ' + JSON.stringify(name) + ' (no capitalisation)', async (t) => {
      const { page } = await world(t, sdk, { host: { hosted: shown(name) } })
      assert.ok(await page.waitFor(() => hostedRows(page).length === 1 && labelOf(hostedRows(page)[0]) === name), 'row label: ' + JSON.stringify(hostedRows(page).map(labelOf)))
      const sidebar = await mountNativeSidebar(t, sdk, page, HOSTED_NAME.plugins)
      await sidebar.sync()
      assert.deepEqual(sidebar.buttons().map((b) => b.props['aria-label']).filter((l) => l !== HOSTED_NAME.plugins), [name])
    })
  }
  for (const [label, hosted, want] of NAME_ROWS) {
    rowCase(sdk, 'HOSTED-ROW-NAME-DT-01', label, 'the snapshot states ' + JSON.stringify(hosted) + ' → one hosted Fishball row labelled ' + JSON.stringify(want), async (t) => {
      const { page } = await world(t, sdk, { host: { hosted } })
      assert.ok(await page.waitFor(() => hostedRows(page).length === 1), 'hosted rows: ' + hostedRows(page).length)
      assert.ok(await page.waitFor(() => labelOf(hostedRows(page)[0]) === want), 'row label: ' + JSON.stringify(labelOf(hostedRows(page)[0])))
    })
  }
  rowCase(sdk, 'HOSTED-ROW-NAME-ST-01', '鱼丸 → renamed → nameless → named', 'in the host\'s real sidebar the row reads 鱼丸, follows a rename to Navigator, falls back to Fishball for a null name and is named 鱼丸 again', async (t) => {
    const { w, page } = await world(t, sdk, { host: { hosted: shown(HOSTED_NAME.name) } })
    const sidebar = await mountNativeSidebar(t, sdk, page, HOSTED_NAME.plugins)
    /** The visible labels of the sidebar rows other than the reference row, after the host re-reads its slot. */
    const labels = async () => { await sidebar.sync(); return sidebar.buttons().map((b) => b.props['aria-label']).filter((l) => l !== HOSTED_NAME.plugins) }
    const expectLabels = async (want, what) => {
      let last
      const ok = await page.waitFor(async () => JSON.stringify(last = await labels()) === JSON.stringify(want))
      assert.ok(ok, what + ': sidebar rows ' + JSON.stringify(last))
    }
    await expectLabels([HOSTED_NAME.name], 'named')
    w.publishHosted(shown(HOSTED_NAME.renamed))
    await expectLabels([HOSTED_NAME.renamed], 'renamed')
    w.publishHosted(shown(null))
    await expectLabels([HOSTED_NAME.fallback], 'nameless')
    w.publishHosted(shown(HOSTED_NAME.name))
    await expectLabels([HOSTED_NAME.name], 'named again')
  })
  /** The one row's label settles at `want`. */
  const expectLabel = async (page, want, what) => assert.ok(await page.waitFor(() => hostedRows(page).length === 1 && labelOf(hostedRows(page)[0]) === want), what + ': ' + JSON.stringify(hostedRows(page).map(labelOf)))
  rowCase(sdk, 'WIN-DRAW-ST-02', 'hidden', 'the tab hidden → the row keeps its name while Fishball is renamed; shown → the next frame decides', async (t) => {
    const { w, page } = await world(t, sdk, { host: { hosted: shown(HOSTED_NAME.name) } })
    await expectLabel(page, HOSTED_NAME.name, 'named')
    page.setHidden(true)
    w.publishHosted(shown(HOSTED_NAME.renamed))
    await page.settle()
    await expectLabel(page, HOSTED_NAME.name, 'hidden')
    page.setHidden(false)
    await expectLabel(page, HOSTED_NAME.renamed, 'shown')
  })
  rowCase(sdk, 'WIN-DRAW-ST-02', 'stream dropped', 'the events stream drops (reconnect pending) → the row keeps its name; the stream back → the next frame decides', async (t) => {
    const clock = fakeTimers()
    const { w, page } = await world(t, sdk, { host: { hosted: shown(HOSTED_NAME.name) }, page: { timers: clock } })
    await expectLabel(page, HOSTED_NAME.name, 'named')
    const events = () => page.streams.filter((s) => new URL(s.url).pathname === ROUTE.events && !s.closed)
    assert.ok(await page.waitFor(() => events().some((s) => s.readyState === 1)), 'no open events stream')
    await events()[0].loseConnection()
    w.publishHosted(shown(HOSTED_NAME.renamed))
    await page.settle()
    await expectLabel(page, HOSTED_NAME.name, 'dropped')
    for (const ms of new Set(clock.delays())) clock.fire(ms)
    await expectLabel(page, HOSTED_NAME.renamed, 'back')
  })
}
