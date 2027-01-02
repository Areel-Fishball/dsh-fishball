/**
 * Disable Third-Party Plugins (README "Disable Third-Party Plugins") in a real hosted child: a good and a bad plugin
 * installed from folders on Fishball's own Plugins page. The bad one ends the process when it is applied and
 * switches off the child's web server, one of Fishball's own rows, so a start is ready only when both its row
 * is off and that change is put back.
 *
 * A second bad one has a row without an id, which no launch overlay can leave out: the start without third-party
 * plugins switches it off in the profile instead, so ordinary restarts then work (WP-ST-07).
 *
 * One host; the rows run in order, one walk through the states (WP-ST-01, then WP-ST-07 on what it leaves).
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
/** A bad plugin whose row has no id. */
const NAMELESS = 'fbtest-nameless'
const ANSWER = Object.freeze({ revision: PLUGIN.revision, version: PLUGIN.version, dependency: PLUGIN.dependency.word })

function writeBadPlugin(folder, name, patch) {
  writePlugin(folder, name)
  fs.writeFileSync(path.join(folder, PLUGIN.source), 'export const name = ' + JSON.stringify(rowOf(name)) + '\nexport function apply() { process.exit(7) }\n')
  fs.writeFileSync(path.join(folder, PLUGIN.patch), JSON.stringify(patch) + '\n')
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
  perSdk(sdk, 'Third-Party Plugins Disabled', world, (row) => {
    const step = (part, title, fn, id = 'WP-ST-01') => row(id, part, title, async () => {
      if (!folders) {
        const root = tempRoot({ defer: (remove) => cleanup.push(remove) })
        folders = {
          [GOOD]: writePlugin(path.join(root, GOOD), GOOD),
          [BAD]: writeBadPlugin(path.join(root, BAD), BAD, [{ insert: [{ id: rowOf(BAD), name: BAD }] }, { id: 'webserver', disabled: true }]),
          [NAMELESS]: writeBadPlugin(path.join(root, NAMELESS), NAMELESS, [{ insert: [{ name: NAMELESS }] }]),
        }
      }
      await w.start(sdk)
      await fn()
    })
    const restart = async (body) => (await w.host.post(ROUTE.restart, body)).json
    const selected = () => [GOOD, BAD, NAMELESS].filter((name) => w.child.bundles().includes(name) && Object.hasOwn(w.child.deps(), name))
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
    step('without', 'restart with third-party plugins disabled → ready, neither runs; the profile\'s package.json is unchanged and its page lists both as on', async () => {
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
    step('row without an id', 'a bad one no overlay can leave out ends Fishball; restart with third-party plugins disabled → ready, it is installed and off, the good one on; an ordinary restart → ready', async () => {
      await assert.rejects((await childPage(w.host)).call('installBundle', { spec: folders[NAMELESS] }))
      await w.settle([STATE.failed])
      const failed = await restart({})
      assert.deepEqual([failed.state, failed.withoutPlugins], [STATE.failed, false], show(failed))
      assert.deepEqual(selected(), [GOOD, NAMELESS])
      const without = await restart({ withoutPlugins: true })
      assert.deepEqual([without.state, without.withoutPlugins], [STATE.ready, true], show(without))
      const plugins = [{ name: GOOD, enabled: true, installed: true }, { name: NAMELESS, enabled: false, installed: true }]
      const page = await childPage(w.host)
      assert.equal(await page.answer(GOOD), undefined)
      assert.deepEqual(await listed(page), plugins)
      const status = await restart({})
      assert.deepEqual([status.state, status.withoutPlugins], [STATE.ready, false], show(status))
      const after = await childPage(w.host)
      assert.deepEqual(await after.answer(GOOD), ANSWER)
      assert.deepEqual(await listed(after), plugins)
    }, 'WP-ST-07')
  })
})
