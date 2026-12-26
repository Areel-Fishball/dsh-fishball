/**
 * Restart without my plugins (README "Without my plugins") in a real hosted child: a good and a bad plugin
 * installed from folders on Fishball's own Plugins page. The bad one ends the process when it is applied and
 * switches off the child's web server, one of Fishball's own rows, so a start is ready only when both its row
 * is off and that change is put back.
 *
 * One host; the rows run in order, one walk through the states (WP-ST-01).
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { eachSdk } from '@dsh-instance/test-helpers/cases'
import { FOLDER_PLUGIN as PLUGIN, rowOf } from '@dsh-instance/test-helpers/folder-plugin'
import { tempRoot } from '@dsh-instance/test-helpers/scratch'
import { childPage, writePlugin } from '../support/child-page.mjs'
import { ROUTE, STATE, hostedWorld, perSdk, readText, show } from '../support/hosted-child.mjs'

const GOOD = 'fbtest-good'
const BAD = 'fbtest-bad'
const ANSWER = Object.freeze({ revision: PLUGIN.revision, version: PLUGIN.version, dependency: PLUGIN.dependency.word })

function writeBadPlugin(folder) {
  writePlugin(folder, BAD)
  fs.writeFileSync(path.join(folder, PLUGIN.source), 'export const name = ' + JSON.stringify(rowOf(BAD)) + '\nexport function apply() { process.exit(7) }\n')
  fs.writeFileSync(path.join(folder, PLUGIN.patch), JSON.stringify([{ insert: [{ id: rowOf(BAD), name: BAD }] }, { id: 'webserver', disabled: true }]) + '\n')
  return folder
}

eachSdk((sdk) => {
  const w = hostedWorld('hc-without-plugins')
  const cleanup = []
  let folders
  const world = {
    evidence: w.evidence,
    async close() { try { await w.close() } finally { for (const remove of cleanup.splice(0)) await remove() } },
  }
  perSdk(sdk, 'without my plugins', world, (row) => {
    const step = (part, title, fn) => row('WP-ST-01', part, title, async () => {
      if (!folders) {
        const root = tempRoot({ defer: (remove) => cleanup.push(remove) })
        folders = { [GOOD]: writePlugin(path.join(root, GOOD), GOOD), [BAD]: writeBadPlugin(path.join(root, BAD)) }
      }
      await w.start(sdk)
      await fn()
    })
    const restart = async (body) => (await w.host.post(ROUTE.restart, body)).json
    const selected = () => [GOOD, BAD].filter((name) => w.child.bundles().includes(name) && Object.hasOwn(w.child.deps(), name))
    const listed = async (page) => (await page.call('listBundles')).filter(({ name }) => folders[name])
      .map(({ name, enabled, installed }) => ({ name, enabled, installed })).sort((a, b) => a.name.localeCompare(b.name))

    step('good', 'a good plugin installed on Fishball\'s page runs', async () => {
      const page = await childPage(w.host)
      await page.call('installBundle', { spec: folders[GOOD] })
      assert.deepEqual(await page.answer(GOOD), ANSWER)
    })
    step('bad', 'installing a bad one ends Fishball; restart → failed again, both still installed', async () => {
      const page = await childPage(w.host)
      // DSH selects the plugin, applies it, and the child is gone before it can answer.
      await assert.rejects(page.call('installBundle', { spec: folders[BAD] }))
      await w.settle([STATE.failed])
      const status = await restart({})
      assert.deepEqual([status.state, status.withoutPlugins], [STATE.failed, false], show(status))
      assert.deepEqual(selected(), [GOOD, BAD])
    })
    step('without', 'restart without my plugins → ready, neither runs; the profile\'s package.json is unchanged and its page lists both as on', async () => {
      const before = readText(w.child.manifestFile)
      const status = await restart({ withoutPlugins: true })
      assert.deepEqual([status.state, status.withoutPlugins], [STATE.ready, true], show(status))
      assert.equal(readText(w.child.manifestFile), before)
      const page = await childPage(w.host)
      assert.equal(await page.answer(GOOD), undefined)
      assert.deepEqual(await listed(page), [{ name: BAD, enabled: true, installed: true }, { name: GOOD, enabled: true, installed: true }])
    })
    step('repaired', 'the bad one uninstalled there → an ordinary restart is ready with the good one running', async () => {
      const { changed } = await (await childPage(w.host)).call('removeBundle', { name: BAD })
      assert.equal(changed, true)
      const status = await restart({})
      assert.deepEqual([status.state, status.withoutPlugins], [STATE.ready, false], show(status))
      const page = await childPage(w.host)
      assert.deepEqual(await page.answer(GOOD), ANSWER)
      assert.deepEqual(selected(), [GOOD])
      assert.deepEqual(await listed(page), [{ name: GOOD, enabled: true, installed: true }])
    })
  })
})
