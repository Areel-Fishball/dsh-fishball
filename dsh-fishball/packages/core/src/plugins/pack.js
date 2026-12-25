/**
 * The owner's plugin folder as one package file (DESIGN §43). DSH installs a folder as a link and pnpm installs nothing for a link, so
 * the plugin's own dependencies would be the owner's to install. A packed copy is installed like any package, with its dependencies, by
 * the same pnpm; the folder is not changed and may go afterwards. The file must stay while it is installed, because pnpm reads it
 * again at every later install in the profile.
 */
import { execFile } from 'node:child_process'
import { mkdir, readdir, rm } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { PLUGINS } from './constants.js'

const P = PLUGINS.packed
const run = promisify(execFile)

/**
 * @param {{directory: () => string, packageManager: () => {command: string, args: string[], env: object}|undefined}} options
 *   `directory`: where the files are kept; `packageManager`: the launcher's own pnpm (DSH `profileContext.packageManager`), else the one on PATH.
 */
export function createFolderPacker({ directory, packageManager }) {
  return Object.freeze({
    /** Packs `folder` into a new file named for `id`; answers its path. Rejects with execFile's error (`code`, `stderr`). */
    async pack(folder, id) {
      const target = directory()
      await mkdir(target, { recursive: true, mode: 0o700 })
      const file = path.join(target, id + P.extension)
      const { command, args, env } = packageManager() ?? { command: P.command, args: [], env: {} }
      await run(command, [...args, ...P.arguments, file], { cwd: folder, env: { ...process.env, ...env }, timeout: P.timeoutMs, maxBuffer: P.outputBytes })
      return file
    },
    /** Removes every packed file but `kept`. */
    async sweep(kept) {
      const target = directory()
      const files = await readdir(target).catch(() => [])
      await Promise.all(files.filter((name) => name.endsWith(P.extension) && !kept.has(path.join(target, name))).map((name) => rm(path.join(target, name), { force: true })))
    },
  })
}
