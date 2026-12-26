/**
 * A profile whose pnpm-lock.yaml still records an earlier fishball-core: pnpm would put that one back at the
 * next plugin install, so one `pnpm install --offline` corrects the record (README "Placement"). An
 * installed instance's start (released.mjs) with fake-pnpm.mjs in pnpm's place.
 *
 * - LOCK-DT-01: which lockfile makes it run; LOCK-ST-01: it works, fails or is aborted, and the next start.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { cleanups } from '@dsh-instance/test-helpers/scratch'
import { until } from '@dsh-instance/test-helpers/wait'
import { CHILD, CODE, LINK, OWNER, PNPM, SET } from './constants.mjs'
import { lockfileOf } from './lockfile.mjs'
import { releasedWorld } from './released.mjs'
import { moduleSlot, writeFile } from './subject.mjs'

/** [part, the lockfile's dependencies (current: the link the profile has; null: no lockfile), whether pnpm runs]. */
const RECORDED = [
  ['no lockfile', () => null, false],
  ['no fishball-core', () => ({ [OWNER.plugin]: SET.version }), false],
  ['the current link', (current) => ({ [OWNER.plugin]: SET.version, [SET.core]: current }), false],
  ['the current link, quoted', (current) => ({ [SET.core]: `'${current}'` }), false],
  ['the current link, double-quoted', (current) => ({ [SET.core]: JSON.stringify(current) }), false],
  ["another link, with an apostrophe", (current) => ({ [SET.core]: current + "O'Brien" }), true],
  ['a vendored copy', () => ({ [OWNER.plugin]: SET.version, [SET.core]: CHILD.vendored(SET.core) }), true],
  ['another link', (current) => ({ [SET.core]: current + '-older' }), true],
  ['a version', () => ({ [SET.core]: SET.version }), true],
]

eachSdk((sdk) => {
  /** A started profile whose lockfile records `recorded(current link)`. */
  async function lockedWorld(t, recorded) {
    const world = await releasedWorld(cleanups(t), sdk)
    await world.start()
    const core = fs.readlinkSync(moduleSlot(world.mainHome, SET.core))
    const lockfile = path.join(world.profile, PNPM.lockfile)
    const dependencies = recorded(LINK + core)
    if (dependencies) writeFile(lockfile, lockfileOf(dependencies))
    return { ...world, core, lockfile }
  }
  const outdated = (t) => lockedWorld(t, () => ({ [SET.core]: CHILD.vendored(SET.core) }))

  for (const [part, recorded, runs] of RECORDED) {
    caseTest(sdk, 'LOCK-DT-01', part, 'DT ' + (runs ? 'one offline install runs, after the link is made' : 'no package manager runs, the lockfile is not touched'), async (t) => {
      const world = await lockedWorld(t, recorded)
      const text = () => (fs.existsSync(world.lockfile) ? fs.readFileSync(world.lockfile, 'utf8') : null)
      const before = text()
      // The link is made again by this start, so the run can see whether it is there.
      fs.rmSync(moduleSlot(world.mainHome, SET.core))
      await world.start()
      const ran = world.pnpmRuns()
      assert.equal(ran.length, runs ? 1 : 0)
      if (!runs) return assert.equal(text(), before)
      assert.equal(ran[0].link, world.core)
      assert.deepEqual(PNPM.install.filter((argument) => !ran[0].args.includes(argument)), [], ran[0].args.join(' '))
    })
  }

  caseTest(sdk, 'LOCK-ST-01', 'corrected', 'ST outdated → start → start: pnpm runs at the first only', async (t) => {
    const world = await outdated(t)
    await world.start()
    await world.start()
    assert.equal(world.pnpmRuns().length, 1)
  })
  for (const [part, pnpm, runs] of [['pnpm fails', PNPM.mode.fail, 1], ['no pnpm', PNPM.mode.missing, 0]]) {
    caseTest(sdk, 'LOCK-ST-01', part, 'ST outdated → ' + part + ' → start: both starts succeed and the second tries again', async (t) => {
      const world = await outdated(t)
      await world.start({ pnpm })
      assert.equal(world.pnpmRuns().length, runs)
      await world.start()
      assert.equal(world.pnpmRuns().length, runs + 1)
      assert.equal(fs.readlinkSync(moduleSlot(world.mainHome, SET.core)), world.core)
    })
  }
  caseTest(sdk, 'LOCK-ST-01', 'aborted', 'ST outdated → aborted while pnpm runs → START_INTERRUPTED → the next start corrects it', async (t) => {
    const world = await outdated(t)
    const abort = new AbortController()
    const started = assert.rejects(world.start({ pnpm: PNPM.mode.hang, signal: abort.signal }), { code: CODE.interrupted })
    await until(() => world.pnpmRuns().length === 1)
    abort.abort()
    await started
    await world.start()
    assert.equal(world.pnpmRuns().length, 2)
  })
})
