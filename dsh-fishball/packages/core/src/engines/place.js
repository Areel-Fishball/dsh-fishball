/**
 * The folder a coding agent may work in. It works there without a card for every edit, so a folder that holds more than a project
 * is refused: the owner's home or anything above it, and the places where this DSH and the coding agents keep their settings and
 * sign-ins.
 */
import { realpath, stat } from 'node:fs/promises'
import { isAbsolute, join, relative, sep } from 'node:path'
import { PLACE } from './constants.js'
import { ArgumentRefusal, REFUSAL } from './support.js'

const isWithin = (folder, outer) => {
  const path = relative(outer, folder)
  return path === '' || (path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path))
}
/** The folder's own path, links followed; one that is not there stands as it is. */
const realOf = (folder) => realpath(folder).catch(() => folder)

/**
 * @param folder - session_start's `folder`
 * @param options.dshHome - this DSH's home; `options.home` - the owner's; `options.env` - the programs' environment
 * @returns the folder's real path
 */
export async function placeOf(folder, { dshHome, home: owners, env }) {
  if (!isAbsolute(folder)) throw new ArgumentRefusal(REFUSAL.forbidden, PLACE.text.absolute)
  let place
  try { place = await realpath(folder) } catch { place = undefined }
  if (place === undefined || !(await stat(place)).isDirectory()) throw new ArgumentRefusal(REFUSAL.invalidArguments, PLACE.text.missing)
  const settings = await Promise.all(PLACE.settings.map(({ variable, folder: name }) => realOf((variable !== undefined && env[variable]) || join(owners, name))))
  const home = await realOf(owners)
  // Above them, or the place itself; and for the agents' own places also inside.
  if ([home, ...settings, ...(dshHome === undefined ? [] : [await realOf(dshHome)])].some((kept) => isWithin(kept, place)) || settings.some((kept) => isWithin(place, kept))) {
    throw new ArgumentRefusal(REFUSAL.forbidden, PLACE.text.tooWide)
  }
  return place
}
