/**
 * One start without the user's plugins (README "Disable Third-Party Plugins"), through the real host row, native
 * runtime, placement and DSH profile load up to the OS spawn boundary (launch-world.mjs: no process
 * starts), and the child's rows as DSH composes them from the profile and the launch overlay.
 * What the row does over restarts is host-row.test.mjs; each kind of plugin change placement/rows-off.test.mjs.
 *
 * | Case | Technique | What |
 * |---|---|---|
 * | WP-ST-01 | ST, differential | plugin loaded → a start without it runs exactly the rows of the same profile with the plugin switched off → the next start loads it |
 * | WP-ST-02 | ST | the start without it changes no file of the profile, and the plugin stays selected |
 * | WP-EP-03 | EP | a row the profile's own cordis.patch.yml adds or changes still applies |
 * | WP-DT-04 | DT, differential | where a plugin's row without an id is → whether the start without the plugins also switches that plugin off; none of its rows runs either way, and an ordinary start before it switches nothing off |
 * | WP-ST-05 | ST | a plugin with a row without an id beside one whose rows have ids: loaded → a start without them → the next start loads the other alone → selected again, it loads |
 * | WP-ST-06 | ST | that start takes the plugin out of the bundle list and changes nothing else of the profile; the former manifest is kept |
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { FOLDER_PLUGIN, rowOf, treeState, writeFolderPlugin } from '@dsh-instance/test-helpers/folder-plugin'
import { importSdk } from '@dsh-instance/test-helpers/sdk'
import { LAUNCH_ARGS, YAML } from '../exposure/constants.mjs'
import { childProfile, declareDependencies, effectiveRows, fakeFishball, findRows, moduleSlot, profileBundles, profileManifest, setProfileBundles, useFishballRepo, writeFile } from '../placement/subject.mjs'
import { MANIFEST } from '../placement/constants.mjs'
import { nativeLaunchWorld } from './launch-world.mjs'
import { homeOf, scopeOf } from './worlds.mjs'

const PLUGIN = FOLDER_PLUGIN.name
const OWNED = Object.freeze({
  /** DSH's rows the plugin breaks: one it switches off, one whose config it replaces. */
  off: 'hmr', config: 'approval', planted: Object.freeze({ fbtestPlanted: true }),
  own: 'fbtest-profile-row',
  /** A group DSH's own bundles insert. */
  group: 'cua-runtime',
})
/** A second plugin, with a row no patch can name. */
const NAMELESS = 'fbtest-nameless-plugin'
const ROW = Object.freeze({ name: NAMELESS })
const NAMED = Object.freeze({ id: rowOf(NAMELESS), name: NAMELESS })
const groupOf = (config, id) => ({ ...(id && { id }), name: 'cordis:group', group: true, config })
const OWN_GROUP = 'fbtest-nameless-group'
/** [part, the plugin's patch, whether the start without the plugins switches it off]. */
const RULES = Object.freeze([
  ['row without an id', [{ insert: [ROW] }], true],
  ['after a row with an id', [{ insert: [NAMED, ROW] }], true],
  ['group without an id', [{ insert: [groupOf([NAMED])] }], true],
  ['added to a DSH group', [{ id: OWNED.group, insert: [ROW] }], true],
  ['DSH group\'s replaced config', [{ id: OWNED.group, config: [ROW] }], false],
  ['every row with an id', [{ insert: [NAMED, groupOf([], OWN_GROUP)] }], false],
  ['in its own group with an id', [{ insert: [groupOf([ROW], OWN_GROUP)] }], false],
  ['its own group\'s replaced config', [{ insert: [groupOf([], OWN_GROUP)] }, { id: OWN_GROUP, config: [ROW] }], false],
  ['a list with names as a row\'s config', [{ insert: [NAMED] }, { id: OWNED.config, config: [{ name: 'fbtest-item' }] }], false],
])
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
    const install = (name, patch) => {
      const slot = moduleSlot(home, name)
      writeFolderPlugin(slot, name)
      writeFile(path.join(slot, FOLDER_PLUGIN.patch), patch)
      declareDependencies(home, { [name]: FOLDER_PLUGIN.version })
      setProfileBundles(home, [...profileBundles(home), name])
    }
    install(PLUGIN, [
      { insert: [{ id: rowOf(PLUGIN), name: PLUGIN }] }, { id: OWNED.off, disabled: true }, { id: OWNED.config, config: OWNED.planted },
    ])
    return { home, install, start: () => rowsOf(launch.retry), safeStart: () => rowsOf(launch.safeStart) }
  }
  const row = (rows, id) => findRows(rows, id)[0]
  /** The rows that run, each launch's own id replaced by one word. */
  const running = (rows) => {
    const enabled = (list) => list.filter(({ disabled }) => !disabled).map((entry) => (entry.group && Array.isArray(entry.config) ? { ...entry, config: enabled(entry.config) } : entry))
    return JSON.parse(JSON.stringify(enabled(rows), (key, value) => (key === 'disabled' && !value ? undefined : value)).replace(UUIDS, '<id>'))
  }
  /** Whether any row of package `name` runs. */
  const runs = (rows, name) => findRows(running(rows), name).length > 0
  /** The plugin's traces in `rows`: its row, the row it switched off, the config it planted. */
  const traces = (rows) => {
    const plugin = row(rows, rowOf(PLUGIN))
    return [plugin !== undefined && !plugin.disabled, row(rows, OWNED.off).disabled === true, row(rows, OWNED.config).config?.fbtestPlanted === true]
  }

  /** The profile's files. Each start also puts its own code into a folder named by its id, whatever it loads. */
  const profileState = (home) => treeState(childProfile(home)).filter(([file]) => file.search(UUIDS) < 0)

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
    await w.start()
    const before = profileState(w.home)
    await w.safeStart()
    assert.deepEqual(profileState(w.home), before)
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

  for (const [part, patch, off] of RULES) {
    caseTest(sdk, 'WP-DT-04', part, `the start without the plugins ${off ? 'switches the plugin off' : 'leaves the plugin selected'} and runs none of its rows`, async (t) => {
      const w = await world(t)
      const without = running(await w.safeStart())
      w.install(NAMELESS, patch)
      assert.ok(runs(await w.start(), NAMELESS), 'precondition: an ordinary start runs the plugin')
      const selected = profileBundles(w.home)
      assert.ok(selected.includes(NAMELESS), 'an ordinary start switches nothing off')
      assert.deepEqual(running(await w.safeStart()), without)
      assert.deepEqual(profileBundles(w.home), off ? selected.filter((name) => name !== NAMELESS) : selected)
    })
  }

  caseTest(sdk, 'WP-ST-05', 'switched off', 'a plugin with a row without an id stays off after a start without the plugins until it is selected again; the other plugin loads at the next start', async (t) => {
    const w = await world(t)
    const without = running(await w.safeStart())
    w.install(NAMELESS, [{ insert: [ROW] }, { id: OWNED.off, disabled: true }, { id: OWNED.config, config: { fbtestNameless: true } }])
    const loaded = (rows) => [runs(rows, PLUGIN), runs(rows, NAMELESS)]
    assert.deepEqual(loaded(await w.start()), [true, true])
    assert.deepEqual(loaded(await w.start()), [true, true], 'a second ordinary start')
    const safe = await w.safeStart()
    assert.deepEqual(loaded(safe), [false, false])
    assert.deepEqual(running(safe), without)
    const next = await w.start()
    assert.deepEqual(loaded(next), [true, false], 'the next start')
    assert.deepEqual(traces(next), [true, true, true])
    setProfileBundles(w.home, [...profileBundles(w.home), NAMELESS])
    assert.deepEqual(loaded(await w.start()), [true, true], 'selected again')
  })

  caseTest(sdk, 'WP-ST-06', 'still installed', 'switching a plugin off changes the bundle list alone and keeps the former package.json; the plugin stays installed', async (t) => {
    const w = await world(t)
    w.install(NAMELESS, [{ insert: [ROW] }])
    await w.start()
    const folder = childProfile(w.home)
    const others = () => profileState(w.home).filter(([file]) => file !== MANIFEST)
    const [files, tree, manifest] = [fs.readdirSync(folder), others(), profileManifest(w.home)]
    const former = fs.readFileSync(path.join(folder, MANIFEST), 'utf8')
    await w.safeStart()
    assert.ok(Object.hasOwn(manifest.dependencies, NAMELESS), 'precondition: declared')
    manifest.dsh.profile.bundles = manifest.dsh.profile.bundles.filter((name) => name !== NAMELESS)
    assert.deepEqual(profileManifest(w.home), manifest)
    assert.deepEqual(others(), tree)
    const backups = fs.readdirSync(folder).filter((file) => file.startsWith(MANIFEST) && !files.includes(file))
    assert.deepEqual(backups.map((file) => fs.readFileSync(path.join(folder, file), 'utf8')), [former])
  })
})
