import { cp, lstat, mkdir, readdir, readFile, realpath, rename, rm } from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import path from 'node:path'
import { linkedManifest, linkFishball } from 'fishball-core/host/profile'
import { inside } from '../lib/files.js'
import { RUNTIME, PLACEMENT, fail } from './constants.js'
import { exists, jsonPrivate, privateDirectory, writePrivate, writeProfileBundles, sameBundles } from './files.js'

/**
 * How the child gets Fishball: its profile links fishball-core, which this package carries as a bundled
 * dependency. No package manager runs for it, so a start needs no registry, online or not. Everything
 * here reads fishball-core as files, except its own `host/profile` (the link rule it shares with the
 * desktop app).
 */

/** dsh-instance's package root, the anchor of every source below. */
const INSTANCE_ROOT = fileURLToPath(new URL('../../', import.meta.url))

const posix = (file) => file.split(path.sep).join(path.posix.sep)
const json = async (file) => JSON.parse(await readFile(file, 'utf8'))

/** An owned real directory, created private when missing. pnpm may have created it with its own mode. */
async function ownedDirectory(directory) {
  await mkdir(directory, { recursive: true, mode: RUNTIME.privateDirectoryMode })
  const info = await lstat(directory)
  if (!info.isDirectory() || info.isSymbolicLink() || info.uid !== process.getuid()) fail(PLACEMENT.code.unsafeDirectory)
}

/** Copy one source file, bytes unchanged; a link is refused, so nothing outside the source is read. */
async function copyFile(source, target) {
  const info = await lstat(source)
  if (info.isSymbolicLink() || !info.isFile()) fail(PLACEMENT.code.unsafe)
  await ownedDirectory(path.dirname(target))
  await writePrivate(target, await readFile(source), true)
}

/**
 * The relative-import closure of `entries` (paths relative to `root`): each module and every module
 * it reaches through a relative static import, so a copy holds exactly the code its rows run.
 * Bare imports are left to the child's node_modules (the placed libraries).
 * @returns {Promise<string[]>} paths relative to `root`.
 */
export async function moduleClosure(root, entries) {
  const seen = new Set()
  const queue = [...entries]
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    if (seen.has(next)) continue
    seen.add(next)
    const file = path.join(root, next)
    if (!next.endsWith(PLACEMENT.script)) continue
    const source = await readFile(file, 'utf8')
    for (const [, specifier] of source.matchAll(PLACEMENT.specifiers)) {
      const target = path.resolve(path.dirname(file), specifier)
      if (!inside(root, target) || !await exists(target)) fail(PLACEMENT.code.missing, posix(next))
      queue.push(path.relative(root, target))
    }
  }
  return [...seen]
}

/** Accept only the intended package: e.g. an installed instance can have an unrelated `core` sibling. */
async function namedManifest(root, name) {
  const file = path.join(root, PLACEMENT.manifest)
  if (!(await exists(file))?.isFile()) return undefined
  const manifest = await json(file)
  if (manifest.name === name) return manifest
}

/** Strip an exact layout suffix, by path component rather than string prefix or substring. */
function checkoutRootFor(directory, layoutPath) {
  let root = directory
  for (const segment of layoutPath.split(path.posix.sep).reverse()) {
    if (path.basename(root) !== segment) return undefined
    root = path.dirname(root)
  }
  return root
}

/**
 * A module of the running DSH installation, resolved from its own anchor as bootPath is.
 * @param installation - anything with the installation's `installAnchor`.
 */
export const hostModule = (installation, specifier) => import(pathToFileURL(createRequire(installation.installAnchor).resolve(specifier)).href)

/**
 * The placement record (3a): the names whose first placement is done. A damaged record refuses the
 * start with a typed code; deleting the file is a safe repair, because every placed name is also a
 * declared dependency of the profile, which keeps its on/off state the same way.
 */
async function readRecord(file) {
  if (!await exists(file)) return new Set()
  let record
  try { record = await jsonPrivate(file) } catch (error) { if (error instanceof SyntaxError) fail(PLACEMENT.code.record); throw error }
  if (record?.format !== PLACEMENT.recordFormat || !Array.isArray(record.placed) || record.placed.some((name) => typeof name !== 'string')) fail(PLACEMENT.code.record)
  return new Set(record.placed)
}

/**
 * Remove the links of plugins installed from a folder that the profile no longer declares: the link
 * itself, never what it points to. `pnpm remove` leaves such a link in place, and a later pnpm run
 * that puts a package of that name there moves the linked folder's own node_modules away (both seen
 * with pnpm 10.33). Links of declared packages stay; pnpm's own entries (`.bin`) and a
 * linked scope folder are left alone.
 */
export async function removeLeftoverLinks(profile) {
  const modules = path.join(profile, PLACEMENT.modules)
  const manifest = await json(path.join(profile, PLACEMENT.manifest))
  const declared = { ...manifest.dependencies, ...manifest.devDependencies, ...manifest.optionalDependencies }
  const names = async (directory) => (await exists(directory))?.isDirectory() ? readdir(directory) : []
  for (const entry of await names(modules)) {
    if (entry.startsWith(PLACEMENT.hidden)) continue
    const packages = entry.startsWith(PLACEMENT.scope) ? (await names(path.join(modules, entry))).map((name) => path.posix.join(entry, name)) : [entry]
    for (const name of packages) {
      const slot = path.join(modules, name)
      if (!Object.hasOwn(declared, name) && (await exists(slot))?.isSymbolicLink()) await rm(slot)
    }
  }
}

/** Whether a manifest's spec of one of our own packages was written by a placement, not by the user. */
function placedSpec(spec, { name, directory, monorepoDirectory }) {
  if (spec === PLACEMENT.vendored(name)) return true
  if (typeof spec !== 'string' || !spec.startsWith(PLACEMENT.link)) return false
  const target = spec.slice(PLACEMENT.link.length)
  return path.isAbsolute(target) && [path.posix.join(PLACEMENT.checkout.packages, directory), monorepoDirectory].some((layout) => checkoutRootFor(target, layout))
}

/**
 * What earlier versions placed and this one does not: the withdrawn packages (PLACEMENT.withdrawn),
 * whoever declared them, and the members once placed beside the core (PLACEMENT.members) where a
 * placement declared them. Every other bundle keeps its place.
 * @returns {{manifest: object, former: string[]}} the manifest without them, and their names
 */
function withoutFormerPackages(manifest) {
  const dependencies = { ...manifest.dependencies }
  const former = [...PLACEMENT.withdrawn, ...PLACEMENT.members.filter((member) => placedSpec(dependencies[member.name], member))].map(({ name }) => name)
  for (const name of former) delete dependencies[name]
  const profile = manifest.dsh?.profile
  const withdrawn = PLACEMENT.withdrawn.map(({ name }) => name)
  const bundles = (profile?.bundles ?? []).filter((name) => !withdrawn.includes(name))
  return { former, manifest: { ...manifest, dependencies, dsh: { ...manifest.dsh, profile: { ...profile, bundles } } } }
}

/**
 * Delete the copies earlier versions wrote of the `former` packages, and of the core in `vendor/` (a folder, or
 * the tarball a packed instance installed from). Only an owned real folder that holds that package's
 * manifest is removed; a link, a missing or a foreign folder is left.
 */
async function removeFormerCopies(profile, former) {
  const owned = (info) => info?.isDirectory() && info.uid === process.getuid()
  for (const [folder, packages] of [[PLACEMENT.vendor, [PLACEMENT.core.name, ...former]], [PLACEMENT.modules, former]]) {
    const directory = path.join(profile, folder)
    if (!owned(await exists(directory))) continue
    for (const name of packages) {
      const slot = path.join(directory, name)
      if (owned(await exists(slot)) && await namedManifest(slot, name)) await rm(slot, { recursive: true })
    }
    if (folder === PLACEMENT.vendor) for (const entry of await readdir(directory)) {
      if (PLACEMENT.vendoredTarball.test(entry) && (await exists(path.join(directory, entry)))?.isFile()) await rm(path.join(directory, entry))
    }
  }
}

/** The core folder of a checkout, `repo` naming its root. */
async function checkoutCore(repo) {
  const { checkout, core, live } = PLACEMENT
  if (typeof repo !== 'string' || !path.isAbsolute(repo)) fail(live.invalid, live.pathRequired)
  if (!(await exists(repo))?.isDirectory()) fail(live.invalid, live.unavailable(repo))
  const workspace = await realpath(repo)
  for (const layout of [path.join(checkout.packages, core.directory), core.monorepoDirectory]) {
    const root = path.join(workspace, layout)
    if (await namedManifest(root, core.name)) return realpath(root)
  }
  return fail(live.invalid, live.unavailable(path.join(workspace, core.monorepoDirectory)))
}

/** Every file of a package folder with its content, as one digest; links are not part of a release. */
async function digestOf(root) {
  const files = (await readdir(root, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name)).sort()
  const hash = createHash('sha256')
  for (const file of files) hash.update(posix(path.relative(root, file)) + '\0').update(await readFile(file)).update('\0')
  return hash.digest('hex').slice(0, PLACEMENT.copy.digits)
}

/**
 * The core this package carries, copied once per content to
 * `<runtime>/core/<version>-<digest>/packages/core` and linked from there. The copy keeps a running
 * child's files in place while the main DSH updates or removes this package, and its path ends as a
 * checkout's does, so an earlier version that is installed again knows the link as its own kind, drops it
 * and installs its own core (1.3.1 and 1.4.0, placement.js liveDependencies). In a checkout the core is
 * the workspace's own folder and is linked as it is.
 */
async function carriedCore(paths) {
  const { core, copy, checkout } = PLACEMENT
  const source = await realpath(path.dirname(createRequire(import.meta.url).resolve(core.name + '/' + PLACEMENT.manifest)))
  if (!source.split(path.sep).includes(PLACEMENT.modules)) return source
  const { version } = await json(path.join(source, PLACEMENT.manifest))
  const store = path.join(paths.root, copy.folder)
  await privateDirectory(store)
  const folder = path.join(store, version + '-' + await digestOf(source))
  const root = path.join(folder, checkout.packages, core.directory)
  if (!await exists(folder)) {
    // Built beside its name and renamed, so a folder of that name is always whole.
    const temporary = folder + copy.temporaryInfix + randomUUID()
    const target = path.join(temporary, checkout.packages, core.directory)
    await mkdir(path.dirname(target), { recursive: true, mode: RUNTIME.privateDirectoryMode })
    await cp(source, target, { recursive: true, filter: async (file) => !(await lstat(file)).isSymbolicLink() })
    await rename(temporary, folder)
  }
  return root
}

/** Delete the copies of other versions, once the profile links the one it runs. */
async function removeOtherCores(paths, root) {
  const store = path.join(paths.root, PLACEMENT.copy.folder)
  if (!(await exists(store))?.isDirectory()) return
  for (const entry of await readdir(store)) if (!inside(path.join(store, entry), root)) await rm(path.join(store, entry), { recursive: true, force: true })
}

/**
 * The core's own packages of a checkout, name → folder. A released core holds them in its own
 * node_modules; in a checkout they are other workspace folders, and DSH gives a plugin its host packages
 * only below a folder the profile links, so each one is linked too.
 */
async function checkoutMembers(root) {
  const require = createRequire(path.join(root, PLACEMENT.manifest))
  const members = new Map()
  for (const { name } of PLACEMENT.members) {
    let found
    try { found = require.resolve(name + '/' + PLACEMENT.manifest) } catch { fail(PLACEMENT.live.invalid, PLACEMENT.live.notInstalled(name)) }
    const folder = await realpath(path.dirname(found))
    if (!inside(root, folder)) members.set(name, folder)
  }
  return members
}

/**
 * Let pnpm forget the core of an earlier version. Its lockfile still names that copy or link, and the next
 * plugin install or uninstall would put it back in place of this one. One offline `pnpm install`, run as DSH runs
 * the user's plugin installs, rewrites that record from the manifest and leaves the plugins as they are.
 * A failure changes nothing now: the start goes on, and the next one tries again.
 */
async function forgetFormerCore(paths, installation, root, signal) {
  const { install, core } = PLACEMENT
  const lockfile = path.join(paths.profile, install.lockfile)
  const recorded = (await exists(lockfile))?.isFile() ? install.recorded(core.name, await readFile(lockfile, 'utf8')) : undefined
  if (recorded === undefined || recorded === PLACEMENT.link + root) return
  try {
    const [{ runPluginCommand }, { PluginManager }] = await Promise.all([hostModule(installation, install.operations), hostModule(installation, install.manager)])
    const config = PluginManager.Config({})
    await runPluginCommand({ profile: RUNTIME.profileName, dir: paths.profile, installAnchor: installation.installAnchor, cwd: paths.profile }, install.command, {
      ...installation.packageManager ?? { command: config.pnpmCommand },
      ...(signal ? { signal } : {}),
      execution: install.execution, activateNewBundles: false, outputBytes: config.outputBytes,
      lockWaitMs: config.lockWaitMs, idleTimeoutMs: config.idleTimeoutMs, lookupTimeoutMs: config.inspectTimeoutMs,
    })
  } catch { /* pnpm is missing or busy: as before, tried again at the next start */ }
  if (signal?.aborted) fail('START_INTERRUPTED')
}

/**
 * Put Fishball into the child profile, before it loads (design §8.1): link the core, last in
 * `dsh.profile.bundles`, and take away what earlier versions left. A core the owner switched off stays
 * off: it is switched on only in a profile that never had it (the placement record, or its declaration).
 * The manifest is written before the link, so an interrupted start is repaired by the next one.
 * @param paths - the runtime layout (files.js pathsFor).
 * @param boot - the installation's dsh-app-boot module (readProfileManifest, writeProfileBundles).
 * @param installation - the running DSH installation (installation.js resolveInstallation).
 * @param [signal] - the start's abort signal.
 * @param [fishballLiveRepo] - the trusted checkout to run instead, watched by hot reload.
 * @returns {Promise<string[]>} the folders hot reload watches; empty outside live development.
 */
export async function placeBundles(paths, boot, installation, signal, fishballLiveRepo) {
  const { core } = PLACEMENT
  const before = boot.readProfileManifest(RUNTIME.profileName, paths.profile)
  const recordFile = path.join(paths.profile, PLACEMENT.record)
  const placed = await readRecord(recordFile)
  const repo = fishballLiveRepo ?? process.env[PLACEMENT.checkout.overrideEnv]
  const root = repo === undefined ? await carriedCore(paths) : await checkoutCore(repo)
  const members = await checkoutMembers(root)
  const { manifest, former } = withoutFormerPackages(before)
  for (const [name, folder] of members) manifest.dependencies[name] = PLACEMENT.link + folder
  const next = linkedManifest(manifest, { root, known: placed.has(core.name) || Object.hasOwn(before.dependencies ?? {}, core.name) })
  const bundles = next.dsh.profile.bundles
  if (!sameBundles(before.dsh?.profile?.bundles ?? [], bundles) || !isDeepStrictEqual(before.dependencies ?? {}, next.dependencies)) await writeProfileBundles(boot, paths.profile, next, bundles)
  await linkFishball(paths.profile, root)
  for (const [name, folder] of members) await linkFishball(paths.profile, folder, name)
  await removeLeftoverLinks(paths.profile)
  await forgetFormerCore(paths, installation, root, signal)
  await removeFormerCopies(paths.profile, former.filter((name) => !members.has(name)))
  await removeOtherCores(paths, root)
  if (!placed.has(core.name)) await writePrivate(recordFile, { format: PLACEMENT.recordFormat, placed: [core.name] })
  return fishballLiveRepo === undefined ? [] : [root, ...members.values()]
}

/**
 * The instance's lifecycle code for one child, in the profile (RUNTIME.snapshot and the
 * modules they reach), as copyChildCode always wrote it: exclusive, under the instance id.
 * @returns {Promise<string>} the lifecycle row's module path.
 */
export async function snapshotLifecycle(destination) {
  const { lifecycle, childRow, entries } = RUNTIME.snapshot
  for (const file of await moduleClosure(INSTANCE_ROOT, [lifecycle, childRow, ...entries])) await copyFile(path.join(INSTANCE_ROOT, file), path.join(destination, file))
  return path.join(destination, lifecycle)
}
