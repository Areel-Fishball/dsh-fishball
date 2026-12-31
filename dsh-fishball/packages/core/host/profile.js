/**
 * How a program that carries Fishball puts it into the DSH profile it runs: by a link to its own copy,
 * never by an install. dsh-instance (its child's profile) and the desktop app share this one rule, so it
 * holds nothing of either: plain Node, no DSH import, and the caller reads and writes the manifest.
 */
import { lstat, mkdir, readlink, realpath, rm, symlink } from 'node:fs/promises'
import path from 'node:path'

export const FISHBALL = Object.freeze({ name: 'fishball-core', protocol: 'link:', modules: 'node_modules' })

/**
 * The profile manifest with Fishball linked from `root`, everything else kept as it is.
 * - `fishball-core` stays the last bundle: its patch reaches only rows that earlier bundles insert.
 * - It is switched on the first time a profile sees it; later the owner's choice stands.
 * @param {object} manifest - the profile's package.json
 * @param {object} options
 * @param {string} options.root - the absolute folder of the fishball-core to run
 * @param {boolean} options.known - whether this profile had Fishball before
 * @returns {object} a new manifest; `manifest` is not changed
 */
export function linkedManifest(manifest, { root, known }) {
  const profile = manifest.dsh?.profile
  const current = profile?.bundles ?? []
  const on = current.includes(FISHBALL.name) || !known
  const bundles = [...current.filter((name) => name !== FISHBALL.name), ...(on ? [FISHBALL.name] : [])]
  return {
    ...manifest,
    dependencies: { ...manifest.dependencies, [FISHBALL.name]: FISHBALL.protocol + root },
    dsh: { ...manifest.dsh, profile: { ...profile, bundles } },
  }
}

/**
 * Make `<profile>/node_modules/fishball-core` the link to `root`. What stood there goes: an installed
 * copy, or an older link, itself and never what it points to. Write the manifest first: then a start that
 * was interrupted here is repaired by the next one.
 * @param [name] - another package to link the same way; a checkout links the core's own packages too
 */
export async function linkFishball(profileDir, root, name = FISHBALL.name) {
  const modules = path.join(profileDir, FISHBALL.modules)
  const slot = path.join(modules, name)
  const info = await lstat(slot).catch((error) => { if (error.code !== 'ENOENT') throw error })
  if (info?.isSymbolicLink() && path.resolve(await realpath(modules), await readlink(slot)) === root) return
  if (info) await rm(slot, { recursive: true })
  await mkdir(modules, { recursive: true })
  // A junction needs no privilege on Windows; elsewhere the type is ignored.
  await symlink(root, slot, 'junction')
}
