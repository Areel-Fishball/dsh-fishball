/** Claude Code's own rule file in a session's folder, which takes its shell and its file writing away there. A file of someone else stays. */
import fs from 'node:fs/promises'
import path from 'node:path'
import { CLAUDE } from './constants.js'
import { programsOf } from './ntr.js'

export async function denyOwnTools(definition, folder) {
  if (!programsOf(definition).some((word) => CLAUDE.program.test(word))) return
  const file = path.join(folder, ...CLAUDE.file)
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, JSON.stringify({ permissions: { deny: CLAUDE.deny } }, null, 2) + '\n', { flag: 'wx' }).catch((error) => { if (error.code !== 'EEXIST') throw error })
}
