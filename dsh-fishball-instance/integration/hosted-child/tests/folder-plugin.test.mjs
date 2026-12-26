/**
 * A plugin installed from the owner's folder in a real hosted child, on Fishball's own Plugins page
 * (support/child-page.mjs) with the installed pnpm: installed, edited, restarted, its folder moved away and
 * back, uninstalled, installed again, and finally replaced by the published package of the same name. A change
 * there applies at once; the link an uninstall leaves goes at the next start, never what it points to
 * (README "Plugins for Fishball"), so the published package is installed after a restart. The plugin serves
 * a route in the child that answers which code runs and what its own dependency exports. The
 * published package comes from a loopback registry only this throwaway host is told about.
 *
 * One host per package name (plain and scoped); the rows run in order and build on each other. After
 * every step the owner's folder, its node_modules included, is what the owner last left there.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { eachSdk } from '@dsh-instance/test-helpers/cases'
import { FOLDER_PLUGIN as PLUGIN, loopbackRegistry, packFolder, treeState, writeDependency, writeFolderPlugin, writePluginSource } from '@dsh-instance/test-helpers/folder-plugin'
import { tempRoot } from '@dsh-instance/test-helpers/scratch'
import { childPage } from '../support/child-page.mjs'
import { testFetch } from '../support/deadline.mjs'
import { CHILD, HTTP, STATE, admitChild, hostedWorld, perSdk, readJson, show } from '../support/hosted-child.mjs'

const REVISION = Object.freeze({ edited: 'edited', published: 'published' })
const answerOf = (revision, version = PLUGIN.version) => ({ revision, version, dependency: PLUGIN.dependency.word })

/** The published plugin and its dependency, packed and served by a loopback registry. */
async function publish(name, root) {
  const plugin = writeFolderPlugin(path.join(root, 'published plugin'), name, { version: PLUGIN.published, revision: REVISION.published, installed: false })
  const dependency = path.join(root, 'published dependency')
  writeDependency(dependency)
  return loopbackRegistry(await Promise.all([plugin, dependency].map(async (source) => ({
    manifest: readJson(path.join(source, CHILD.manifest)), tarball: await packFolder(source, path.join(root, 'packed')),
  }))))
}

eachSdk((sdk) => {
  for (const name of [PLUGIN.name, PLUGIN.scoped]) {
    const env = {}
    const w = hostedWorld('hc-folder', { env })
    const cleanup = []
    let registry
    let folder
    let expected
    const world = {
      evidence: w.evidence,
      async close() {
        try { await Promise.all([w.close(), registry?.close()]) } finally { for (const remove of cleanup.splice(0)) await remove() }
      },
    }
    perSdk(sdk, 'folder plugin ' + name, world, (row) => {
      const start = async () => {
        if (!registry) {
          const root = tempRoot({ defer: (remove) => cleanup.push(remove) })
          folder = writeFolderPlugin(path.join(root, 'owner folder'), name)
          expected = treeState(folder)
          registry = await publish(name, root)
          env.npm_config_registry = registry.url
        }
        const status = await w.start(sdk)
        assert.equal(status?.state, STATE.ready, 'precondition: ' + show(status))
      }
      const r = (part, title, fn) => row('FP-ST-HOSTED', name + ' ' + part, title, async () => { await start(); await fn() })
      const link = () => fs.lstatSync(w.child.copy(name, CHILD.nodeModules), { throwIfNoEntry: false })
      const unchanged = (step) => assert.deepEqual(treeState(folder), expected, step + ': the owner\'s folder changed')

      /** What the plugin's route answers in the running child, or undefined when nothing serves it. */
      const used = async () => {
        const { origin } = await admitChild(w.host)
        const response = await testFetch(origin + PLUGIN.route)
        const text = await response.text()
        return response.status === HTTP.ok && response.headers.get('content-type') === 'application/json' ? JSON.parse(text) : undefined
      }
      const restart = async (step, answer, whileDown) => {
        const status = await w.restart(whileDown)
        assert.equal(status?.state, STATE.ready, step + ': ' + show(status))
        assert.deepEqual(await used(), answer, step)
      }
      /** One change on Fishball's own Plugins page; it applies at once, in the same launch, with `answer`. */
      const change = async (step, method, args, answer) => {
        const launches = w.child.launchDirs()
        const result = await (await childPage(w.host)).call(method, args)
        assert.equal(result.changed, true, step + ': ' + show(result))
        assert.deepEqual(w.child.launchDirs(), launches, step + ': the child restarted')
        assert.deepEqual(await used(), answer, step)
        unchanged(step)
      }
      const install = (step, spec, answer) => change(step, 'installBundle', { spec }, answer)
      const uninstall = async (step) => {
        await change(step, 'removeBundle', { name }, undefined)
        await restart('restart after ' + step, undefined)
        assert.equal(link(), undefined, step + ': the link is left after a restart')
        unchanged('restart after ' + step)
      }

      r('install', 'install from the folder → used at once', () => install('install', folder, answerOf(PLUGIN.revision)))
      r('edit', 'source edited in the folder → the change is live after a restart, and after another', async () => {
        writePluginSource(folder, name, REVISION.edited)
        expected = treeState(folder)
        for (const step of ['restart after edit', 'second restart']) {
          await restart(step, answerOf(REVISION.edited))
          unchanged(step)
        }
      })
      r('moved', 'folder moved away → ready without it; folder back → ready and used', async () => {
        const away = folder + ' moved away'
        await restart('folder moved', undefined, () => fs.renameSync(folder, away))
        await restart('folder back', answerOf(REVISION.edited), () => fs.renameSync(away, folder))
        unchanged('folder back')
      })
      r('uninstall', 'uninstall → no longer used at once; after a restart the link is gone', () => uninstall('uninstall'))
      r('reinstall', 'install from the folder again → used; uninstall → gone again', async () => {
        await install('reinstall', folder, answerOf(REVISION.edited))
        await uninstall('second uninstall')
      })
      r('published', 'install the published package of the same name → its version is used and the folder is untouched, also after a restart', async () => {
        const published = answerOf(REVISION.published, PLUGIN.published)
        await install('install published', name + '@' + PLUGIN.published, published)
        assert.ok(link().isDirectory(), 'a real copy')
        await restart('restart published', published)
        unchanged('restart published')
      })
    })
  }
})
