/**
 * Plugins installed from the owner's folder, on DSH's own plugin command and the installed pnpm (offline),
 * without a child: install, start, folder moved and back, uninstall, and the packages that later take the
 * same name. DSH's uninstall leaves the link; the next start removes it (README "Plugins for Fishball").
 * The owner's folder, its node_modules included, is compared after every step.
 */
import assert from 'node:assert/strict'
import { lstatSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { rowOf } from '@dsh-instance/test-helpers/folder-plugin'
import { MANIFEST } from '../placement/constants.mjs'
import { FOLDER, absent, folderWorld, guard, linkAt, moveAway } from './world.mjs'

const NAMES = [FOLDER.name, FOLDER.scoped]
/** What the plugin is and where: [part, package name, world → its folder's options (default: outside the runtime)]. */
const PLUGINS = [
  ['plain name', FOLDER.name],
  ['scoped name', FOLDER.scoped],
  ['without a command', FOLDER.name, () => ({ manifest: { bin: undefined } })],
  ['inside the Fishball workspace', FOLDER.scoped, (w) => ({ parent: path.join(w.mainHome, ...FOLDER.workspace) })],
]
const versionAt = (slot) => JSON.parse(readFileSync(path.join(slot, MANIFEST), 'utf8')).version

eachSdk((sdk) => {
  for (const [part, name, options] of PLUGINS) {
    caseTest(sdk, 'FP-ST-01', part, 'ST install → start → restart → folder moved → folder back → uninstall → restart: it loads whenever its folder is there, every start succeeds, the link goes', async (t) => {
      const w = await folderWorld(t, sdk)
      const folder = w.folder(name, options?.(w))
      const unchanged = guard(folder)
      const starts = async (step, loaded) => assert.equal((await w.start()).includes(rowOf(name)), loaded, step + ': loaded')
      await w.install(folder)
      unchanged('install')
      const link = linkAt(w.slot(name))
      for (const step of ['start', 'restart']) { await starts(step, true); unchanged(step) }
      const back = moveAway(folder)
      await starts('folder moved', false)
      assert.equal(linkAt(w.slot(name)), link, 'the link of an installed plugin stays')
      assert.ok(w.declared(name), 'the plugin can still be managed')
      back()
      await starts('folder back', true)
      unchanged('folder back')
      await w.uninstall(name)
      for (const step of ['start after uninstall', 'restart after uninstall']) {
        await starts(step, false)
        assert.ok(absent(w.slot(name)), step + ': the link is gone')
      }
      unchanged('uninstall')
    })
  }

  for (const name of NAMES) for (const enabled of [true, false]) {
    caseTest(sdk, 'FP-DT-01', name + (enabled ? ' enabled' : ' disabled'), 'DT folder moved away while installed → start → uninstall → start: the link goes, the folder keeps every file', async (t) => {
      const w = await folderWorld(t, sdk)
      const folder = w.folder(name)
      const unchanged = guard(folder)
      await w.install(folder)
      if (!enabled) w.disable(name)
      const back = moveAway(folder)
      await w.start()
      await w.uninstall(name)
      assert.equal(w.declared(name), false)
      await w.start()
      assert.ok(absent(w.slot(name)), 'the dangling link is gone')
      back()
      unchanged('uninstall while moved')
    })
  }

  for (const name of NAMES) {
    caseTest(sdk, 'FP-ST-02', name, 'ST install the folder → uninstall → start → install a tarball of the same name: a real copy, and the folder keeps every file', async (t) => {
      const w = await folderWorld(t, sdk)
      const folder = w.folder(name)
      const unchanged = guard(folder)
      await w.install(folder)
      await w.uninstall(name)
      await w.start()
      await w.install(await w.tarball(name))
      unchanged('tarball installed')
      assert.equal(versionAt(w.slot(name)), FOLDER.published)
      assert.ok(lstatSync(w.slot(name)).isDirectory(), 'a real copy')
      assert.ok((await w.start()).includes(rowOf(name)))
    })
  }

  for (const name of NAMES) for (const moved of [false, true]) {
    caseTest(sdk, 'FP-DT-02', [name, moved ? 'dangling' : 'folder present'].join(', '), 'DT a link an earlier uninstall left goes at the next start, never the folder behind it', async (t) => {
      const w = await folderWorld(t, sdk)
      const folder = w.folder(name)
      const unchanged = guard(folder)
      w.plant(folder, name)
      const back = moved ? moveAway(folder) : () => {}
      await w.start()
      back()
      unchanged('start')
      assert.ok(absent(w.slot(name)), 'the leftover link is gone')
    })
  }

  caseTest(sdk, 'FP-EP-01', 'other operations', 'installing and uninstalling another plugin leaves an installed folder plugin linked, loaded and unchanged', async (t) => {
    const w = await folderWorld(t, sdk)
    const folder = w.folder(FOLDER.name)
    const unchanged = guard(folder)
    await w.install(folder)
    const link = linkAt(w.slot(FOLDER.name))
    for (const [step, run] of [['install', async () => w.install(await w.tarball(FOLDER.other))], ['uninstall', () => w.uninstall(FOLDER.other)]]) {
      await run()
      assert.equal(linkAt(w.slot(FOLDER.name)), link, step)
      unchanged(step)
    }
    assert.ok((await w.start()).includes(rowOf(FOLDER.name)))
  })
})
