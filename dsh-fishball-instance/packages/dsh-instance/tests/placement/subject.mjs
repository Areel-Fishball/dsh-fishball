/**
 * How the placement cases reach the package and build their fixtures. Only public surfaces:
 * - composedProfile, the package export "./native-runtime": a start's layout, placement, profile
 *   load and launch overlay, with no child process;
 * - a fake Fishball checkout that FISHBALL_REPO points at (never the real one, but for LINK-DT-01).
 * An installed instance with its own core is released.mjs.
 */
import fs from 'node:fs'
import path from 'node:path'
import { importSdk, runtimeOf } from '@dsh-instance/test-helpers/sdk'
import { tempRoot } from '@dsh-instance/test-helpers/scratch'
import { importInstance } from '../support/instance.mjs'
import { MODULE } from '../support/constants.mjs'
import { CHILD, FAKE_REPO, LINK, MANIFEST, MEMBERS, SET, SHIPPED_PRESETS } from './constants.mjs'

export const readJson = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null)

/** Write one file, creating its folders; objects are written as JSON. */
export function writeFile(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content, null, 2))
}

/** The installed DSH package.json of one SDK: the installation the child runs. */
export const installAnchor = (sdk) => path.join(runtimeOf(sdk), ...CHILD.anchor)
export const bootOf = (sdk) => importSdk(sdk, CHILD.bootPackage)

/** <mainHome>/fishball/runtime/dsh-home/profiles/fishball */
export const childProfile = (mainHome) => path.join(mainHome, ...CHILD.profile)
export const profileManifest = (mainHome) => readJson(path.join(childProfile(mainHome), MANIFEST))
export const profileBundles = (mainHome) => profileManifest(mainHome)?.dsh?.profile?.bundles ?? []
export const placementRecordFile = (mainHome) => path.join(childProfile(mainHome), CHILD.record.file)
/** A package's place in the profile: `<profile>/node_modules/<name>`, or the older `<profile>/vendor/<name>`. */
export const moduleSlot = (mainHome, name) => path.join(childProfile(mainHome), CHILD.modules, name)
export const vendorSlot = (mainHome, name) => path.join(childProfile(mainHome), CHILD.vendor, name)
export const present = (file) => fs.lstatSync(file, { throwIfNoEntry: false }) !== undefined

/** Write the child profile's bundle list as DSH's plugin manager does while the child is down (an owner switch). */
export function setProfileBundles(mainHome, bundles) {
  const file = path.join(childProfile(mainHome), MANIFEST)
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
  manifest.dsh.profile.bundles = [...bundles]
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2))
}

/** Add dependency specs to the child profile's manifest, as an earlier instance or the owner left them. */
export function declareDependencies(mainHome, specs) {
  const manifest = profileManifest(mainHome)
  writeFile(path.join(childProfile(mainHome), MANIFEST), { ...manifest, dependencies: { ...manifest.dependencies, ...specs } })
}
/** The Fishball packages the profile declares, name → spec. */
export const fishballDependencies = (mainHome) => Object.fromEntries(Object.entries(profileManifest(mainHome).dependencies ?? {}).filter(([name]) => name.startsWith(SET.prefix)))
/** name → `link:` spec, and name → what its node_modules entry really is, for a Map or list of [name, folder]. */
export const linkSpecs = (folders) => Object.fromEntries([...folders].map(([name, folder]) => [name, LINK + folder]))
export const linkTargets = (mainHome, names) => Object.fromEntries(names.map((name) => [name, path.resolve(path.dirname(moduleSlot(mainHome, name)), fs.readlinkSync(moduleSlot(mainHome, name)))]))

/** What makes a fixture package a bundle whose patch inserts nothing; without `patch` a fixture is a library. */
export const EMPTY_BUNDLE = Object.freeze({ patch: '[]\n' })
/** The fake core's guard patch: what K3 says core's patch does to the DSH-shipped presets (switches them off). */
const CORE = Object.freeze({ patch: SHIPPED_PRESETS.map((id) => `- { id: ${id}, disabled: true }`).join('\n') + '\n', engines: FAKE_REPO.engines })

/** Write a fixture package: its manifest, one source file and, for a bundle, its patch. */
export function writePackage(root, name, { patch, ...fields } = {}) {
  writeFile(path.join(root, MANIFEST), { name, version: SET.version, type: 'module', ...(patch === undefined ? {} : { dsh: { bundle: { patch: './' + FAKE_REPO.patch } } }), ...fields })
  if (patch !== undefined) writeFile(path.join(root, FAKE_REPO.patch), patch)
  writeFile(path.join(root, FAKE_REPO.source), '// ' + name + '\n')
  return root
}
/** A fake fishball-core at `root`; `fields` are more of its manifest. */
export const writeCore = (root, fields) => writePackage(root, SET.core, { ...CORE, ...fields })

/**
 * A fake checkout below `root`, as npm links a workspace: core and its members in their own folders, and
 * node_modules entries that link to them. `folders` is every package a start links, name → folder.
 */
export function fakeFishball(root) {
  const repo = path.join(root, FAKE_REPO.root)
  writeFile(path.join(repo, MANIFEST), { name: FAKE_REPO.root, private: true })
  const core = writeCore(path.join(repo, ...FAKE_REPO.coreFolder))
  const folders = new Map([[SET.core, core]])
  fs.mkdirSync(path.join(repo, FAKE_REPO.modules))
  for (const [name, folder] of MEMBERS) {
    folders.set(name, writePackage(path.join(repo, ...folder), name))
    fs.symlinkSync(folders.get(name), path.join(repo, FAKE_REPO.modules, name), 'dir')
  }
  return { repo, core, folders }
}

/** FISHBALL_REPO is `repo` for this case (undefined: not set); the previous value comes back at its cleanup. */
export function useFishballRepo(scope, repo) {
  const set = (value) => { if (value === undefined) delete process.env[FAKE_REPO.env]; else process.env[FAKE_REPO.env] = value }
  const before = process.env[FAKE_REPO.env]
  set(repo)
  scope.defer(() => set(before))
}

/**
 * One composition world: a fresh temp root with a fake checkout (FISHBALL_REPO) and a canonical main home.
 * `compose(options)` runs the package's composedProfile on that home (as many times as a case needs).
 */
export async function composeWorld(scope, sdk) {
  const root = tempRoot(scope)
  const fake = fakeFishball(root)
  useFishballRepo(scope, fake.repo)
  const mainHome = path.join(root, 'main')
  fs.mkdirSync(mainHome)
  const { composedProfile } = await importInstance(sdk, MODULE.runtime)
  return { root, ...fake, mainHome, compose: (options = {}) => composedProfile({ mainHome, installAnchor: installAnchor(sdk), ...options }) }
}

/** The owner's own packages, installed and declared in the child: a selected bundle and a package that is none. */
export function installOwnerPackages(mainHome, { bundle, plugin }) {
  writePackage(moduleSlot(mainHome, bundle), bundle, { ...EMPTY_BUNDLE, engines: FAKE_REPO.engines })
  writePackage(moduleSlot(mainHome, plugin), plugin)
  declareDependencies(mainHome, { [bundle]: SET.version, [plugin]: SET.version })
  setProfileBundles(mainHome, [...profileBundles(mainHome).filter((name) => name !== SET.core), bundle, SET.core])
}

/**
 * The rows a launched child would run: its profile loaded by the SDK's own dsh-app-boot (bundle
 * layers, profile patch) and the launch overlay applied after them, as `dsh --patch` does.
 */
export async function effectiveRows(sdk, mainHome, overlay) {
  const boot = await bootOf(sdk)
  const profile = boot.loadProfileDirectory(CHILD.binName, childProfile(mainHome), installAnchor(sdk))
  return boot.composeEntries([...profile.layers.map((layer) => layer.patches), profile.patches, overlay])
}

/** Every row with `id` (or DSH package `name`), nested group and preset rows included. */
export function findRows(rows, match, out = []) {
  for (const row of rows) {
    if (row.id === match || row.name === match) out.push(row)
    if (row.group && Array.isArray(row.config)) findRows(row.config, match, out)
    if (Array.isArray(row.config?.plugins)) findRows(row.config.plugins, match, out)
  }
  return out
}
export const insertedOf = (ops) => ops.filter((op) => Array.isArray(op?.insert)).flatMap((op) => op.insert)
export const touchedOf = (ops) => ops.map((op) => op?.id).filter((id) => id !== undefined)
