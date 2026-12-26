/**
 * A stand-in for pnpm in a child profile: `node fake-pnpm.mjs <report> <mode> <pnpm's arguments>`. It adds
 * a line to the report ({args, link: what node_modules/fishball-core links to at that moment}) and then,
 * by mode, records the manifest's fishball-core specifier in the lockfile, fails, or never ends.
 */
import fs from 'node:fs'
import path from 'node:path'
import { CHILD, MANIFEST, PNPM, SET } from './constants.mjs'
import { lockfileOf } from './lockfile.mjs'

const [report, mode, ...args] = process.argv.slice(2)
fs.appendFileSync(report, JSON.stringify({ args, link: fs.readlinkSync(path.join(CHILD.modules, SET.core)) }) + '\n')
if (mode === PNPM.mode.hang) setInterval(() => {}, 1000)
else if (mode === PNPM.mode.fail) process.exitCode = 1
else fs.writeFileSync(PNPM.lockfile, lockfileOf(JSON.parse(fs.readFileSync(MANIFEST, 'utf8')).dependencies))
