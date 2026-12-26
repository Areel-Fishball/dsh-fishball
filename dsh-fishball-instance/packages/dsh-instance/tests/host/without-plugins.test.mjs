/**
 * One start without the user's plugins (README "Without my plugins"), through the real host row, native
 * runtime, placement and DSH profile load up to the OS spawn boundary (launch-world.mjs: no process
 * starts), and the child's rows as DSH composes them from the profile and the launch overlay.
 * What the row does over restarts is host-row.test.mjs; each kind of plugin change placement/rows-off.test.mjs.
 *
 * | Case | Technique | What |
 * |---|---|---|
 * | WP-ST-01 | ST, differential | plugin loaded → a start without it runs exactly the rows of the same profile with the plugin switched off → the next start loads it |
 * | WP-ST-02 | ST | the start without it changes no file of the profile, and the plugin stays selected |
 * | WP-EP-03 | EP | a row the profile's own cordis.patch.yml adds or changes still applies |
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { FOLDER_PLUGIN, rowOf, treeState, writeFolderPlugin } from '@dsh-instance/test-helpers/folder-plugin'
import { importSdk } from '@dsh-instance/test-helpers/sdk'
import { LAUNCH_ARGS, YAML } from '../exposure/constants.mjs'
import { CHILD } from '../placement/constants.mjs'
import { childProfile, effectiveRows, fakeFishball, findRows, placedCopy, profileBundles, setProfileBundles, useFishballRepo, writeFile } from '../placement/subject.mjs'
import { nativeLaunchWorld } from './launch-world.mjs'
import { homeOf, scopeOf } from './worlds.mjs'

const PLUGIN = FOLDER_PLUGIN.name
const OWNED = Object.freeze({
  /** DSH's rows the plugin breaks: one it switches off, one whose config it replaces. */
  off: 'hmr', config: 'approval', planted: Object.freeze({ fbtestPlanted: true }),
  own: 'fbtest-profile-row',
})
const UUIDS = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g

eachSdk((sdk) => {
  /** A profile with the plugin installed and loaded; every start answers the rows it would run. */
  async function world(t) {
    const { home, base } = homeOf(t, 'canonical')
    useFishballRepo(scopeOf(t), fakeFishball(base).repo)
    const { parse } = await importSdk(sdk, YAML.package, YAML.entry)
    let overlay
    const launch = await nativeLaunchWorld(t, sdk, home, {
      onSpawn: (command, args) => { overlay = parse(fs.readFileSync(args[args.indexOf(LAUNCH_ARGS.patch) + 1], 'utf8')) },
    })
    const rowsOf = async (start) => {
      overlay = undefined
      const status = await start()
      assert.ok(overlay, 'the start reached the spawn boundary: ' + JSON.stringify(status))
      return effectiveRows(sdk, home, overlay)
    }
    await rowsOf(launch.start)
    const slot = placedCopy(home, PLUGIN, CHILD.copyDirs[1])
    writeFolderPlugin(slot, PLUGIN)
    writeFile(path.join(slot, FOLDER_PLUGIN.patch), [
      { insert: [{ id: rowOf(PLUGIN), name: PLUGIN }] }, { id: OWNED.off, disabled: true }, { id: OWNED.config, config: OWNED.planted },
    ])
    setProfileBundles(home, [...profileBundles(home), PLUGIN])
    return { home, start: () => rowsOf(launch.retry), safeStart: () => rowsOf(launch.safeStart) }
  }
  const row = (rows, id) => findRows(rows, id)[0]
  /** The rows that run, each launch's own id replaced by one word. */
  const running = (rows) => {
    const enabled = (list) => list.filter(({ disabled }) => !disabled).map((entry) => (entry.group && Array.isArray(entry.config) ? { ...entry, config: enabled(entry.config) } : entry))
    return JSON.parse(JSON.stringify(enabled(rows), (key, value) => (key === 'disabled' && !value ? undefined : value)).replace(UUIDS, '<id>'))
  }
  /** The plugin's traces in `rows`: its row, the row it switched off, the config it planted. */
  const traces = (rows) => {
    const plugin = row(rows, rowOf(PLUGIN))
    return [plugin !== undefined && !plugin.disabled, row(rows, OWNED.off).disabled === true, row(rows, OWNED.config).config?.fbtestPlanted === true]
  }

  caseTest(sdk, 'WP-ST-01', 'one start', 'a start without the plugins runs exactly what the profile runs with the plugin switched off; the starts around it load the plugin', async (t) => {
    const w = await world(t)
    assert.deepEqual(traces(await w.start()), [true, true, true])
    const safe = await w.safeStart()
    assert.deepEqual(traces(safe), [false, false, false])
    assert.deepEqual(traces(await w.start()), [true, true, true], 'the next start')
    setProfileBundles(w.home, profileBundles(w.home).filter((name) => name !== PLUGIN))
    assert.deepEqual(running(safe), running(await w.start()))
  })

  caseTest(sdk, 'WP-ST-02', 'profile untouched', 'a start without the plugins changes no file of the profile an ordinary start leaves alone; the plugin stays installed and selected', async (t) => {
    const w = await world(t)
    // Each start also puts its own code into a folder named by its id, whatever it loads.
    const state = () => treeState(childProfile(w.home)).filter(([file]) => file.search(UUIDS) < 0)
    await w.start()
    const before = state()
    await w.safeStart()
    assert.deepEqual(state(), before)
    assert.ok(profileBundles(w.home).includes(PLUGIN))
  })

  caseTest(sdk, 'WP-EP-03', 'own patch', "the profile's own cordis.patch.yml still applies: its row runs and its change of a Fishball row stays", async (t) => {
    const w = await world(t)
    const kept = { fbtestProfile: true }
    writeFile(path.join(childProfile(w.home), FOLDER_PLUGIN.patch), [{ insert: [{ id: OWNED.own, name: OWNED.own }] }, { id: OWNED.config, config: kept }])
    const rows = await w.safeStart()
    assert.equal(row(rows, OWNED.own)?.disabled ?? false, false)
    assert.ok(row(rows, OWNED.own))
    assert.deepEqual(row(rows, OWNED.config).config, kept)
    assert.deepEqual(traces(rows), [false, false, false])
  })
})
