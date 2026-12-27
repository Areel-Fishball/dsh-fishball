/**
 * Fishball in the child's profile (README "Placement"), through the public composedProfile (a start's
 * layout, placement and profile load, no child process), from a checkout. An installed instance's own
 * core: released.test.mjs; what earlier versions left: former.test.mjs.
 *
 * - LINK-DT-01: which checkout is linked, and which folders hot reload watches;
 * - LINK-EP-01: an invalid checkout is refused, never replaced by another source;
 * - LINK-EP-02: what stood at node_modules/fishball-core;
 * - LINK-EP-03: the rest of the manifest is kept; LINK-ST-01: a second start rewrites nothing;
 * - PLAT-DT-01: the placement record × the owner's switch × presence × compatibility at the next start;
 * - LINK-EP-04: a damaged placement record.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { treeState } from '@dsh-instance/test-helpers/folder-plugin'
import { cleanups, modeOf } from '@dsh-instance/test-helpers/scratch'
import { CHILD, CODE, FAKE_REPO, MANIFEST, MEMBERS, OVERLAY, OWNER, SET } from './constants.mjs'
import {
  childProfile, composeWorld, fakeFishball, fishballDependencies, installOwnerPackages, linkSpecs, linkTargets, moduleSlot, placementRecordFile,
  present, profileBundles, profileManifest, readJson, setProfileBundles, useFishballRepo, vendorSlot, writeCore, writeFile, writePackage,
} from './subject.mjs'

const NAMES = [SET.core, ...MEMBERS.map(([name]) => name)]
/** The real checkout this instance is in: its core and the members Node finds from it. */
function ownCheckout() {
  const folderOf = (name, from) => path.dirname(fs.realpathSync(createRequire(from).resolve(name + '/' + MANIFEST)))
  const core = folderOf(SET.core, import.meta.url)
  return new Map(NAMES.map((name) => [name, name === SET.core ? core : folderOf(name, path.join(core, MANIFEST))]))
}
function assertLinked(mainHome, folders) {
  assert.deepEqual(fishballDependencies(mainHome), linkSpecs(folders))
  assert.deepEqual(linkTargets(mainHome, [...folders.keys()]), Object.fromEntries(folders))
}
const watched = ({ overlay }) => overlay.find(({ id }) => id === OVERLAY.hmr)
const coreOff = ({ mainHome }) => setProfileBundles(mainHome, profileBundles(mainHome).filter((name) => name !== SET.core))
const dropLink = ({ mainHome }) => fs.rmSync(moduleSlot(mainHome, SET.core))
const dropRecord = ({ mainHome }) => fs.rmSync(placementRecordFile(mainHome))
const makeIncompatible = ({ core }) => writeCore(core, { engines: { dsh: FAKE_REPO.impossibleEngine } })
const editManifest = ({ mainHome }, change) => {
  const manifest = profileManifest(mainHome)
  change(manifest)
  writeFile(path.join(childProfile(mainHome), MANIFEST), manifest)
}

/** [part, whether FISHBALL_REPO names a checkout, whether fishballLiveRepo does, whether hot reload watches it]. */
const SOURCES = [
  ['FISHBALL_REPO', true, false, false],
  ['fishballLiveRepo', false, true, true],
  ['both', true, true, true],
  ['neither, the instance\'s own checkout', false, false, false],
]

/** Not a Fishball checkout: [part, world → what is named]. */
const INVALID = [
  ['relative path', () => FAKE_REPO.root],
  ['nothing there', ({ root }) => path.join(root, 'absent')],
  ['a file', ({ repo }) => path.join(repo, MANIFEST)],
  ['no fishball-core in it', ({ root }) => fs.mkdtempSync(path.join(root, 'empty-'))],
  ['another package in its place', ({ root }) => {
    const { repo, core } = fakeFishball(path.join(root, 'other'))
    writePackage(core, OWNER.plugin)
    return repo
  }],
]

/** What stood in the core's place: [part, plant(world, slot) → a folder outside the profile that must stay as it is, if any]. */
const SLOTS = [
  ['installed folder', (_world, slot) => { writeCore(slot) }],
  ['link to another folder', ({ root }, slot) => {
    const other = writeCore(path.join(root, 'other core'))
    fs.symlinkSync(other, slot, 'dir')
    return other
  }],
  ['link to nothing', ({ root }, slot) => { fs.symlinkSync(path.join(root, 'gone'), slot, 'dir') }],
  ['nothing, no node_modules either', (_world, slot) => { fs.rmSync(path.dirname(slot), { recursive: true }) }],
]

/** Not a placement record. */
const RECORDS = [
  ['not JSON', '{'],
  ['another format', { format: CHILD.record.format + 1, placed: [SET.core] }],
  ['no list', { format: CHILD.record.format, placed: SET.core }],
  ['a name that is no text', { format: CHILD.record.format, placed: [1] }],
]

eachSdk((sdk) => {
  const composed = async (t) => {
    const world = await composeWorld(cleanups(t), sdk)
    await world.compose()
    return world
  }

  for (const [part, env, live, watches] of SOURCES) {
    caseTest(sdk, 'LINK-DT-01', part, `DT core and its members are linked from it, core the last bundle, no copy; hot reload watches ${watches ? 'exactly those folders' : 'nothing'}`, async (t) => {
      const scope = cleanups(t)
      const world = await composeWorld(scope, sdk)
      if (!env) useFishballRepo(scope, undefined)
      const liveRepo = fakeFishball(path.join(world.root, 'live'))
      const folders = live ? liveRepo.folders : env ? world.folders : ownCheckout()
      const result = await world.compose(live ? { fishballLiveRepo: liveRepo.repo } : {})
      assertLinked(world.mainHome, folders)
      assert.deepEqual(profileBundles(world.mainHome).filter((name) => name.startsWith(SET.prefix)), [SET.core])
      assert.equal(profileBundles(world.mainHome).at(-1), SET.core)
      assert.equal(present(path.dirname(vendorSlot(world.mainHome, SET.core))), false, 'a vendor folder')
      const row = watched(result)
      if (watches) {
        assert.equal(row?.disabled, false)
        assert.deepEqual([...row.config.root].sort(), [...folders.values()].sort())
      } else assert.equal(row, undefined)
    })
  }
  caseTest(sdk, 'LINK-ST-01', 'other checkout', 'ST env checkout → live checkout → env checkout: every link follows, the checkouts keep every file', async (t) => {
    const world = await composed(t)
    const live = fakeFishball(path.join(world.root, 'live'))
    const before = [world.repo, live.repo].map(treeState)
    await world.compose({ fishballLiveRepo: live.repo })
    assertLinked(world.mainHome, live.folders)
    await world.compose()
    assertLinked(world.mainHome, world.folders)
    assert.deepEqual([world.repo, live.repo].map(treeState), before)
  })

  for (const [part, repoOf] of INVALID) {
    caseTest(sdk, 'LINK-EP-01', 'live, ' + part, 'EP refused with INVALID_FISHBALL_LIVE_REPO beside a usable FISHBALL_REPO; nothing is linked', async (t) => {
      const world = await composeWorld(cleanups(t), sdk)
      await assert.rejects(world.compose({ fishballLiveRepo: repoOf(world) }), { code: CODE.liveRepo })
      assert.equal(present(moduleSlot(world.mainHome, SET.core)), false)
    })
  }
  caseTest(sdk, 'LINK-EP-01', 'FISHBALL_REPO, nothing there', 'EP refused the same way, not replaced by the instance\'s own core', async (t) => {
    const scope = cleanups(t)
    const world = await composeWorld(scope, sdk)
    useFishballRepo(scope, path.join(world.root, 'absent'))
    await assert.rejects(world.compose(), { code: CODE.liveRepo })
    assert.equal(present(moduleSlot(world.mainHome, SET.core)), false)
  })

  for (const [part, plant] of SLOTS) {
    caseTest(sdk, 'LINK-EP-02', part, 'EP node_modules/fishball-core becomes the link; what an older link leads to is untouched', async (t) => {
      const world = await composed(t)
      dropLink(world)
      const kept = plant(world, moduleSlot(world.mainHome, SET.core))
      const before = kept && treeState(kept)
      await world.compose()
      assertLinked(world.mainHome, world.folders)
      if (kept) assert.deepEqual(treeState(kept), before)
    })
  }

  caseTest(sdk, 'LINK-EP-03', 'other content', 'EP other dependencies, bundles in their order and other keys are kept; core moves behind a bundle added after it', async (t) => {
    const world = await composed(t)
    const { mainHome } = world
    const others = profileBundles(mainHome).filter((name) => name !== SET.core)
    installOwnerPackages(mainHome, OWNER)
    editManifest(world, (manifest) => {
      Object.assign(manifest, { description: 'mine', devDependencies: { [OWNER.plugin]: SET.version } })
      manifest.dsh.fbtest = { kept: true }
      manifest.dsh.profile.fbtest = 'kept'
      manifest.dsh.profile.bundles = [...others, SET.core, OWNER.bundle]
    })
    const before = profileManifest(mainHome)
    await world.compose()
    before.dsh.profile.bundles = [...others, OWNER.bundle, SET.core]
    assert.deepEqual(profileManifest(mainHome), before)
  })
  caseTest(sdk, 'LINK-ST-01', 'restart', 'ST start → start: neither the manifest nor a link is written again', async (t) => {
    const world = await composed(t)
    const state = () => [path.join(childProfile(world.mainHome), MANIFEST), moduleSlot(world.mainHome, SET.core)].map((file) => { const { ino, mtimeMs } = fs.lstatSync(file); return { ino, mtimeMs } })
    const before = [state(), fs.readdirSync(childProfile(world.mainHome))]
    await world.compose()
    assert.deepEqual([state(), fs.readdirSync(childProfile(world.mainHome))], before)
  })

  caseTest(sdk, 'PLAT-DT-01', 1, 'a profile that never had core: on, recorded, the record the owner\'s only (0600)', async (t) => {
    const { mainHome } = await composed(t)
    assert.deepEqual(readJson(placementRecordFile(mainHome)), { format: CHILD.record.format, placed: [SET.core] })
    assert.ok(profileBundles(mainHome).includes(SET.core))
    assert.equal(modeOf(placementRecordFile(mainHome)), CHILD.record.mode)
  })
  for (const [rule, title, whileDown, on] of [
    [2, 'recorded, on → stays on', [], true],
    [3, 'recorded, off → stays off', [coreOff], false],
    [4, 'recorded, its link deleted while off → linked again, off', [coreOff, dropLink], false],
    [5, 'recorded, its link deleted while on → linked again, on', [dropLink], true],
    [6, 'declared without a record, off → stays off', [coreOff, dropRecord], false],
    [7, 'recorded without a declaration, off → stays off', [coreOff, (world) => editManifest(world, ({ dependencies }) => { delete dependencies[SET.core] })], false],
  ]) {
    caseTest(sdk, 'PLAT-DT-01', rule, title, async (t) => {
      const world = await composed(t)
      for (const change of whileDown) change(world)
      await world.compose()
      assertLinked(world.mainHome, world.folders)
      assert.equal(profileBundles(world.mainHome).includes(SET.core), on)
      assert.deepEqual(readJson(placementRecordFile(world.mainHome))?.placed, [SET.core])
    })
  }
  caseTest(sdk, 'PLAT-DT-01', 8, 'on and incompatible → PROFILE_INCOMPATIBLE, naming fishball-core (R-FB-10)', async (t) => {
    const world = await composed(t)
    makeIncompatible(world)
    await assert.rejects(world.compose(), { code: CODE.incompatible, plugin: SET.core })
  })
  caseTest(sdk, 'PLAT-DT-01', 9, 'off and incompatible → the start is not blocked, core stays off', async (t) => {
    const world = await composed(t)
    coreOff(world)
    makeIncompatible(world)
    await world.compose()
    assert.equal(profileBundles(world.mainHome).includes(SET.core), false)
  })

  for (const [part, record] of RECORDS) {
    caseTest(sdk, 'LINK-EP-04', part, 'EP a damaged placement record refuses the start with INVALID_PLACEMENT_RECORD', async (t) => {
      const world = await composed(t)
      writeFile(placementRecordFile(world.mainHome), record)
      await assert.rejects(world.compose(), { code: CODE.record })
    })
  }
})
