/** The repository's paths. REPO is the folder that holds packages/, integration/ and scripts/. */
import fs from 'node:fs'
import path from 'node:path'

export const REPO = path.resolve(import.meta.dirname, '..', '..', '..')
/** The checkout: the folder npm installed the workspaces into, REPO itself or the folder around it. */
export const CHECKOUT = fs.existsSync(path.join(REPO, 'node_modules')) ? REPO : path.dirname(REPO)
export const PACKAGES_DIR = path.join(REPO, 'packages')
/** A package folder of this repository, e.g. packageDir('dsh-connector'). */
export const packageDir = (...parts) => path.join(PACKAGES_DIR, ...parts)
