/**
 * What earlier versions left in the child's profile goes at the next start, and nothing of the owner's
 * (README "Placement"). The withdrawn packages are gone from any profile (from a checkout here); the
 * core's members, once declared beside it, from an installed instance's, whose core holds them.
 *
 * - FORMER-DT-01: withdrawn package × how it was left; FORMER-EP-01: folders no placement wrote;
 * - FORMER-EP-02: the core's old copy; FORMER-DT-02: a member × how it was declared.
 * Links of undeclared packages in general: folder-plugin/.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { treeState } from '@dsh-instance/test-helpers/folder-plugin'
import { cleanups } from '@dsh-instance/test-helpers/scratch'
import { CHILD, LINK, MEMBERS, OWNER, SET, WITHDRAWN } from './constants.mjs'
import { releasedWorld } from './released.mjs'
import {
  composeWorld, declareDependencies, installOwnerPackages, moduleSlot, present, profileBundles, profileManifest, setProfileBundles, vendorSlot, writePackage,
} from './subject.mjs'

const SLOTS = [['vendor', vendorSlot], ['node_modules', moduleSlot]]

/** How an earlier version left a package: [part, leave(world, name) → a folder outside the profile that must stay as it is, if any]. */
const COPIED = ['declared copy', ({ mainHome }, name) => {
  for (const [, slot] of SLOTS) writePackage(slot(mainHome, name), name)
  declareDependencies(mainHome, { [name]: CHILD.vendored(name) })
}]
const linkedInto = (layoutOf) => ({ root, mainHome }, name) => {
  const target = writePackage(path.join(root, 'old checkout', ...layoutOf(name)), name)
  fs.symlinkSync(target, moduleSlot(mainHome, name), 'dir')
  declareDependencies(mainHome, { [name]: LINK + target })
  return target
}
const INSTALLED = ['installed from a registry', ({ mainHome }, name) => {
  writePackage(moduleSlot(mainHome, name), name)
  declareDependencies(mainHome, { [name]: SET.version })
}]
const LEFT = [COPIED, ['link into a checkout', linkedInto((name) => ['packages', name])], INSTALLED, ['bundle entry only', () => {}]]

/** [part, how it was declared, whether a placement wrote that]. */
const memberFolder = (column) => (name) => MEMBERS.find(([member]) => member === name)[column]
const MEMBER_ROWS = [
  [...COPIED, true],
  ['link into a checkout', linkedInto(memberFolder(1)), true],
  ['link into an older checkout', linkedInto(memberFolder(2)), true],
  [...INSTALLED, false],
  ['link into the owner\'s own folder', linkedInto((name) => ['my ' + name]), false],
]

/** Folders in a withdrawn package's place that no placement wrote: [part, plant(world, slot, name) → the folder that must stay as it is, whether the slot stays]. */
const FOREIGN = [
  ['folder of another package', (_world, slot) => writePackage(slot, OWNER.plugin), true],
  ['link to a folder outside', ({ root }, slot, name) => {
    const target = writePackage(path.join(root, 'outside'), name)
    fs.mkdirSync(path.dirname(slot), { recursive: true })
    fs.symlinkSync(target, slot, 'dir')
    return target
  }, false],
]

eachSdk((sdk) => {
  const composed = async (t) => {
    const world = await composeWorld(cleanups(t), sdk)
    await world.compose()
    return world
  }

  for (const name of WITHDRAWN) for (const [part, leave] of LEFT) {
    caseTest(sdk, 'FORMER-DT-01', name + ', ' + part, 'DT its declaration, bundle entry, copies and link go; the owner\'s packages and bundle order stay; a restart changes nothing more', async (t) => {
      const world = await composed(t)
      const { mainHome } = world
      installOwnerPackages(mainHome, OWNER)
      const expected = profileManifest(mainHome)
      const target = leave(world, name)
      const before = target && treeState(target)
      setProfileBundles(mainHome, [name, ...expected.dsh.profile.bundles])
      for (const step of ['start', 'restart']) {
        await world.compose()
        assert.deepEqual(profileBundles(mainHome), expected.dsh.profile.bundles, step)
        assert.deepEqual(profileManifest(mainHome).dependencies, expected.dependencies, step)
        assert.deepEqual(SLOTS.filter(([, slot]) => present(slot(mainHome, name))).map(([folder]) => folder), [], step)
        for (const kept of Object.values(OWNER)) assert.ok(present(moduleSlot(mainHome, kept)), step + ': ' + kept)
      }
      if (target) assert.deepEqual(treeState(target), before)
    })
  }

  for (const [part, plant, stays] of FOREIGN) for (const [folder, slotOf] of SLOTS) {
    // A vendor/ link is left where it is: only node_modules is cleared of undeclared links.
    const kept = stays || slotOf === vendorSlot
    caseTest(sdk, 'FORMER-EP-01', folder + ', ' + part, `EP in place of ${WITHDRAWN[0]}, not written by a placement: ${kept ? 'it stays' : 'the undeclared link goes'}, its folder keeps every file`, async (t) => {
      const world = await composed(t)
      const slot = slotOf(world.mainHome, WITHDRAWN[0])
      const target = plant(world, slot, WITHDRAWN[0])
      const before = treeState(target)
      await world.compose()
      assert.equal(present(slot), kept)
      assert.deepEqual(treeState(target), before)
    })
  }

  caseTest(sdk, 'FORMER-EP-02', 'core copy', 'EP a core once installed from vendor/: the copy goes, node_modules/fishball-core is the link, the owner\'s off stays', async (t) => {
    const world = await composed(t)
    const { mainHome, core } = world
    fs.rmSync(moduleSlot(mainHome, SET.core))
    COPIED[1](world, SET.core)
    setProfileBundles(mainHome, profileBundles(mainHome).filter((name) => name !== SET.core))
    await world.compose()
    assert.equal(present(vendorSlot(mainHome, SET.core)), false)
    assert.equal(fs.realpathSync(moduleSlot(mainHome, SET.core)), core)
    assert.equal(profileManifest(mainHome).dependencies[SET.core], LINK + core)
    assert.equal(profileBundles(mainHome).includes(SET.core), false)
  })

  for (const [name] of MEMBERS) for (const [part, leave, placed] of MEMBER_ROWS) {
    caseTest(sdk, 'FORMER-DT-02', name + ', ' + part, 'DT ' + (placed ? 'declared by a placement: its declaration, copies and link go' : 'declared by the owner: it stays') + '; no folder outside the profile changes', async (t) => {
      const world = await releasedWorld(cleanups(t), sdk)
      const { mainHome } = world
      await world.start()
      const target = leave(world, name)
      const before = target && treeState(target)
      const spec = profileManifest(mainHome).dependencies[name]
      await world.start()
      assert.equal(profileManifest(mainHome).dependencies[name], placed ? undefined : spec)
      assert.equal(present(moduleSlot(mainHome, name)), !placed)
      assert.equal(present(vendorSlot(mainHome, name)), false)
      if (target) assert.deepEqual(treeState(target), before)
    })
  }
})
