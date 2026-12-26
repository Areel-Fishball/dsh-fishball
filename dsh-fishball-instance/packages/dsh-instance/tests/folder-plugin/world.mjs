/**
 * A child profile whose plugins come from the owner's folders, driven only through public surfaces:
 * composedProfile (everything a start does before its launch), and DSH's own plugin command
 * (dsh-plugin-manager runPluginCommand, which Fishball's Plugins page runs too) on the installed pnpm,
 * offline.
 *
 * `plant` lays out by hand what `pnpm add <folder>` leaves (measured on pnpm 10.33): a relative link
 * in the package's slot, a `link:` declaration and the command's link in node_modules/.bin.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { FOLDER_PLUGIN, packFolder, rowOf, treeState, writeFolderPlugin } from '@dsh-instance/test-helpers/folder-plugin'
import { importSdk } from '@dsh-instance/test-helpers/sdk'
import { scopeOf } from '../host/worlds.mjs'
import { CHILD, MANIFEST } from '../placement/constants.mjs'
import { childProfile, composeWorld, installAnchor, placedCopy, profileBundles, profileManifest, setProfileBundles, writeFile } from '../placement/subject.mjs'

export const FOLDER = Object.freeze({
  ...FOLDER_PLUGIN,
  owner: 'owner folder', moved: 'moved away', packed: 'packed', sources: 'sources',
  other: 'fbtest-other-plugin', copy: 'fbtest-private-copy',
  workspace: Object.freeze([...CHILD.runtime, 'workspace']),
  binFolder: '.bin', linkProtocol: 'link:',
  /** The child's profile name, and DSH's plugin command on pnpm, offline, within its manager's bounds. */
  profile: 'fishball',
  manager: '@deepseek-ai/dsh-plugin-manager', operations: 'lib/types/operations.js',
  pnpm: 'pnpm', offline: Object.freeze({ npm_config_offline: 'true' }), execution: 'service',
})
const [, MODULES] = CHILD.copyDirs

/** Links are looked at themselves, never followed. */
export const linkAt = (file) => (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink() ? fs.readlinkSync(file) : undefined)
export const absent = (file) => fs.lstatSync(file, { throwIfNoEntry: false }) === undefined

export function plantLink(target, link) {
  fs.mkdirSync(path.dirname(link), { recursive: true })
  fs.symlinkSync(path.relative(path.dirname(link), target), link)
}

/** One placed child on `sdk`. */
export async function folderWorld(t, sdk) {
  const world = await composeWorld(scopeOf(t), sdk)
  const { root, mainHome } = world
  await world.compose()
  const { PluginManager } = await importSdk(sdk, FOLDER.manager)
  const { runPluginCommand } = await importSdk(sdk, FOLDER.manager, FOLDER.operations)
  const { outputBytes, lockWaitMs, idleTimeoutMs, inspectTimeoutMs } = PluginManager.Config({})
  const dir = childProfile(mainHome)
  /** One pnpm command in the child's profile, as `dsh plugin` runs it; it must succeed. */
  const pnpm = async (...args) => {
    const result = await runPluginCommand({ profile: FOLDER.profile, dir, cwd: dir, installAnchor: installAnchor(sdk) }, args, {
      command: FOLDER.pnpm, args: [], env: FOLDER.offline, execution: FOLDER.execution, outputBytes, lockWaitMs, idleTimeoutMs, lookupTimeoutMs: inspectTimeoutMs,
    })
    assert.equal(result.exitCode, 0, result.output)
  }
  const slot = (name) => placedCopy(mainHome, name, MODULES)
  const w = {
    ...world, slot, modules: path.join(dir, MODULES),
    binLink: path.join(dir, MODULES, FOLDER.binFolder, FOLDER.command),
    manifest: () => profileManifest(mainHome),
    /** An owner's plugin folder, outside the runtime unless `parent` says so. */
    folder: (name, { parent = path.join(root, FOLDER.owner), ...options } = {}) => writeFolderPlugin(path.join(parent, rowOf(name)), name, options),
    /** The published version of `name`, packed as a tarball. */
    tarball: (name) => packFolder(
      writeFolderPlugin(path.join(root, FOLDER.sources, rowOf(name)), name, { version: FOLDER.published, installed: false, manifest: { dependencies: {} } }),
      path.join(root, FOLDER.packed)),
    /** The ids of the rows a start would run. */
    start: async () => (await world.compose()).entries.map(({ id }) => id),
    install: (spec) => pnpm('add', spec),
    uninstall: (name) => pnpm('remove', name),
    declared: (name) => Object.hasOwn(profileManifest(mainHome).dependencies ?? {}, name),
    /** `field`: the manifest field declaring it (none: a leftover); `enabled`: selected in the child. */
    plant(folder, name, { field, enabled = false } = {}) {
      plantLink(folder, slot(name))
      if (absent(w.binLink)) plantLink(path.join(slot(name), FOLDER.bin), w.binLink)
      if (field) {
        const manifest = w.manifest()
        manifest[field] = { ...manifest[field], [name]: FOLDER.linkProtocol + folder }
        writeFile(path.join(dir, MANIFEST), manifest)
      }
      if (enabled) w.enable(name)
      return linkAt(slot(name))
    },
    enable: (name) => setProfileBundles(mainHome, [...profileBundles(mainHome), name]),
    disable: (name) => setProfileBundles(mainHome, profileBundles(mainHome).filter((bundle) => bundle !== name)),
  }
  return w
}

/** Move `folder` away; answers the function that moves it back. */
export function moveAway(folder) {
  const away = folder + ' ' + FOLDER.moved
  fs.renameSync(folder, away)
  return () => fs.renameSync(away, folder)
}

/** `check()` fails when anything below `folder` changed since this call. */
export function guard(folder) {
  const before = treeState(folder)
  return (step) => assert.deepEqual(treeState(folder), before, step + ': the owner\'s folder changed')
}
