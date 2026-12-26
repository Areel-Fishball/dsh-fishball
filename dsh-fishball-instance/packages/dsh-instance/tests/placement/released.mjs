/**
 * An installed instance: the package's own code below a node_modules folder, with a small fake
 * fishball-core in its node_modules, as npm installs a bundled dependency. The fake core holds its members
 * in its own node_modules and the real `host/profile`, the one file of it the instance loads.
 */
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { tempRoot } from '@dsh-instance/test-helpers/scratch'
import { bindRoot, importBound } from '@dsh-instance/test-helpers/sdk'
import { MODULE } from '../support/constants.mjs'
import { packageFile } from '../support/instance.mjs'
import { CHILD, FAKE_REPO, MANIFEST, MEMBERS, PNPM, RELEASED, SET } from './constants.mjs'
import { installAnchor, readJson, useFishballRepo, writeCore, writePackage } from './subject.mjs'

const hostProfile = createRequire(import.meta.url).resolve(SET.core + '/' + RELEASED.profile)

/**
 * One installed instance and a main home. `start(options)` does what a start does before its launch; its
 * `pnpm` mode puts fake-pnpm.mjs in pnpm's place, whose runs `pnpmRuns()` answers.
 */
export async function releasedWorld(scope, sdk) {
  const root = tempRoot(scope)
  useFishballRepo(scope, undefined)
  const instance = path.join(root, RELEASED.instance)
  for (const file of RELEASED.files) fs.cpSync(packageFile(file), path.join(instance, file), { recursive: true })
  const carried = writeCore(path.join(instance, FAKE_REPO.modules, SET.core), { exports: { ['./' + RELEASED.profile]: `./${RELEASED.profile}.js`, './package.json': './package.json' } })
  fs.mkdirSync(path.dirname(path.join(carried, RELEASED.profile)))
  fs.copyFileSync(hostProfile, path.join(carried, RELEASED.profile + '.js'))
  for (const [name] of MEMBERS) writePackage(path.join(carried, FAKE_REPO.modules, name), name)
  bindRoot(instance)
  const load = (file) => importBound(sdk, path.join(instance, file))
  const [{ prepareLayout }, { initializeProfile, resolveInstallation }, { preflight }] = await Promise.all([load(MODULE.files), load(MODULE.installation), load(MODULE.preflight)])

  const mainHome = path.join(root, 'main')
  fs.mkdirSync(mainHome)
  const report = path.join(root, PNPM.report)
  const store = path.join(mainHome, ...RELEASED.store)
  return {
    root, mainHome, carried,
    async start({ pnpm = PNPM.mode.ok, signal, fishballLiveRepo } = {}) {
      const { paths } = await prepareLayout(mainHome)
      const packageManager = { command: pnpm === PNPM.mode.missing ? path.join(root, pnpm) : process.execPath, args: [path.join(import.meta.dirname, PNPM.file), report, pnpm] }
      return initializeProfile(paths, { ...await resolveInstallation(installAnchor(sdk)), packageManager }, preflight, [], signal, fishballLiveRepo)
    },
    /** The runs whose line is complete: the stand-in may be writing one. */
    pnpmRuns: () => (fs.existsSync(report) ? fs.readFileSync(report, 'utf8').split('\n').slice(0, -1).map((line) => JSON.parse(line)) : []),
    /** The runtime's copies of the core, by folder name, and the core inside one. */
    copies: () => (fs.existsSync(store) ? fs.readdirSync(store) : []),
    coreIn: (copy) => path.join(store, copy, ...RELEASED.inCopy),
    /** Change the installed core as an update of the instance does. */
    updateCore(fields) {
      const file = path.join(carried, MANIFEST)
      fs.writeFileSync(file, JSON.stringify({ ...readJson(file), ...fields }))
    },
    profile: path.join(mainHome, ...CHILD.profile),
  }
}
