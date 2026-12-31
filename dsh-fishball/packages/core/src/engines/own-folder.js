/**
 * The one rule by which a coding agent's request is told as low risk (the owner, 2026-12-27: the managing session decides these, although
 * no sandbox holds an allowed call and a test may do anything): reading files of the session's folder, and the tests, builds and
 * local commits that the rules for a DSH's request (asks/assess.js) let pass in its own folder. Those rules are asked in the call's true
 * mode, so what they find besides that mode is all there is to find: anything (a word they do not know, another program in the
 * same command, the network, a credential) leaves the call high. Then every path is followed: a link that leads out of the folder is outside.
 */
import fs from 'node:fs'
import path from 'node:path'
import { ASSESS, assessCall, splitCommand } from '../asks/assess.js'
import { ASSESSMENT } from '../asks/assess-constants.js'
import { REQUEST } from './constants.js'

const NO_PATH = 'ENAMETOOLONG'

/** Where `name` leads, all links followed as the system does it (realpathSync alone folds `link/..` as text); what is not there yet counts by the folder it would be in. A link that leads nowhere throws. */
function realOf(name) {
  try { return fs.realpathSync.native(name) } catch (error) {
    if (path.dirname(name) === name || fs.lstatSync(name, { throwIfNoEntry: false }) !== undefined) throw error
    return path.join(realOf(path.dirname(name)), path.basename(name))
  }
}
/** Whether `name` leads into the folder `root` (itself followed already), and not to a credential there. */
function leadsInto(root, name) {
  try {
    const relative = path.relative(root, realOf(name))
    return !path.isAbsolute(relative) && relative.split(path.sep)[0] !== '..' && !ASSESS.sensitivePath.test(relative)
  } catch (error) { return error.code === NO_PATH }
}

/**
 * @param {{toolName: string, args: object, folder: string, workdir?: string, mode: string}} call the request as DSH's own tool of that kind (bash, read)
 *   would take it, which a driver tells only when the program's call holds nothing more; `folder`: the session's; `workdir`: where it runs, when not there
 */
export function staysInFolder({ toolName, args, folder, workdir = folder, mode }) {
  const isShell = toolName === REQUEST.shell
  const { labels, blocked } = assessCall({ toolName, args: { status: REQUEST.status.complete, value: isShell ? { ...args, workdir, description: '' } : args }, mode, root: folder })
  if (blocked !== undefined || labels.some((label) => label !== ASSESSMENT.label.fullAccess)) return false
  // Every word is followed, whatever it is to its program: one that is no path leads into the folder too.
  const named = isShell ? splitCommand(args.command).programs.flatMap(({ words }) => words.map(({ text }) => text)).filter((word) => !word.startsWith('-')) : [args.file_path]
  if (!isShell && !path.isAbsolute(args.file_path)) return false
  try {
    const root = realOf(folder)
    return [workdir, ...named.map((name) => path.resolve(workdir, name))].every((name) => leadsInto(root, name))
  } catch { return false }
}
