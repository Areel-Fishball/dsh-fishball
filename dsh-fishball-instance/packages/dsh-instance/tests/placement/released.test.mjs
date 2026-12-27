/**
 * An installed instance (released.mjs) runs the core it carries: copied once per content into the runtime
 * and linked from there (README "Placement"), over everything a start does before its launch.
 *
 * - REL-UC-01: a fresh profile; REL-ST-01: start after start, with the same core or an updated one;
 * - REL-ST-02: a copy that breaks off; REL-EP-01: a checkout named beside it is linked, not copied.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { treeState } from '@dsh-instance/test-helpers/folder-plugin'
import { cleanups } from '@dsh-instance/test-helpers/scratch'
import { FAKE_REPO, RELEASED, SET } from './constants.mjs'
import { releasedWorld } from './released.mjs'
import { fakeFishball, fishballDependencies, linkSpecs, linkTargets, profileBundles, useFishballRepo } from './subject.mjs'

/** Paths and contents, without the modes. */
const contents = (folder) => treeState(folder).map(([file, , content]) => [file, content])

/** The profile links the one copy there is, which holds what the instance carries; answers its name. */
function assertOneCopy(world, version = SET.version) {
  const copies = world.copies()
  assert.equal(copies.length, 1, copies.join(', '))
  assert.match(copies[0], RELEASED.copy(version))
  const core = [[SET.core, world.coreIn(copies[0])]]
  assert.deepEqual(contents(core[0][1]), contents(world.carried))
  assert.deepEqual(fishballDependencies(world.mainHome), linkSpecs(core))
  assert.deepEqual(linkTargets(world.mainHome, [SET.core]), Object.fromEntries(core))
  return copies[0]
}

/** How an update changes the carried core: [part, change(world), the version after it]. */
const UPDATES = [
  ['another version', (world) => world.updateCore({ version: '1.0.0' }), '1.0.0'],
  ['another file content, same version', (world) => fs.appendFileSync(path.join(world.carried, FAKE_REPO.source), '// changed\n'), SET.version],
  ['another file name, same version', (world) => fs.renameSync(path.join(world.carried, FAKE_REPO.source), path.join(world.carried, path.dirname(FAKE_REPO.source), 'renamed.js')), SET.version],
]

eachSdk((sdk) => {
  caseTest(sdk, 'REL-UC-01', 'fresh profile', 'the carried core is copied, linked and on; its members come inside it; no package manager runs, nothing is watched', async (t) => {
    const world = await releasedWorld(cleanups(t), sdk)
    const { hmrRoots } = await world.start()
    assertOneCopy(world)
    assert.equal(profileBundles(world.mainHome).at(-1), SET.core)
    assert.deepEqual(world.pnpmRuns(), [])
    assert.deepEqual(hmrRoots, [])
  })
  caseTest(sdk, 'REL-ST-01', 'same content', 'ST start → start: the same folder is used again, not written', async (t) => {
    const world = await releasedWorld(cleanups(t), sdk)
    await world.start()
    const copy = assertOneCopy(world)
    const inode = () => fs.statSync(path.join(world.coreIn(copy), FAKE_REPO.source)).ino
    const before = inode()
    await world.start()
    assert.equal(assertOneCopy(world), copy)
    assert.equal(inode(), before)
  })
  for (const [part, change, version] of UPDATES) {
    caseTest(sdk, 'REL-ST-01', part, 'ST start → update → start: another folder is linked, the one no longer used is deleted', async (t) => {
      const world = await releasedWorld(cleanups(t), sdk)
      await world.start()
      const before = assertOneCopy(world)
      change(world)
      await world.start()
      assert.notEqual(assertOneCopy(world, version), before)
    })
  }
  caseTest(sdk, 'REL-ST-02', 'copy breaks off', 'ST a start whose copy fails leaves no folder under a final name; the next start copies whole and leaves nothing else', async (t) => {
    const world = await releasedWorld(cleanups(t), sdk)
    // A named pipe cannot be copied: the copy breaks off in the middle.
    const pipe = path.join(world.carried, 'pipe')
    execFileSync('mkfifo', [pipe])
    await assert.rejects(world.start())
    assert.deepEqual(world.copies().filter((name) => RELEASED.copy(SET.version).test(name)), [])
    fs.rmSync(pipe)
    await world.start()
    assertOneCopy(world)
  })
  caseTest(sdk, 'REL-EP-01', 'live repo, then none', 'EP a named checkout is linked itself and the copy goes; without it the carried core is back', async (t) => {
    const world = await releasedWorld(cleanups(t), sdk)
    await world.start()
    const { repo, folders } = fakeFishball(world.root)
    const { hmrRoots } = await world.start({ fishballLiveRepo: repo })
    assert.deepEqual(fishballDependencies(world.mainHome), linkSpecs(folders))
    assert.deepEqual(hmrRoots.toSorted(), [...folders.values()].sort())
    assert.deepEqual(world.copies(), [])
    await world.start()
    assertOneCopy(world)
  })
  caseTest(sdk, 'REL-EP-01', 'FISHBALL_REPO', 'EP it is linked itself, nothing is copied or watched', async (t) => {
    const scope = cleanups(t)
    const world = await releasedWorld(scope, sdk)
    const { repo, folders } = fakeFishball(world.root)
    useFishballRepo(scope, repo)
    const { hmrRoots } = await world.start()
    assert.deepEqual(fishballDependencies(world.mainHome), linkSpecs(folders))
    assert.deepEqual([hmrRoots, world.copies()], [[], []])
  })
})
