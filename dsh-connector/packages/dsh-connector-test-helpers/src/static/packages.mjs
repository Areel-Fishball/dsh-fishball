/**
 * What the product package ships: its real `npm pack` listing and the specifiers its shipped JS files name. Only the
 * manifest, the packed listing and import specifiers are read; no product module is loaded. npm runs on a throwaway
 * copy of the package, so the checkout is never written.
 */
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { JS_FILE, NPM, PRODUCT, WORKER } from './constants.mjs'
import { readWithWorker } from './worker.mjs'

export { bareName } from './package-name.mjs'

const run = promisify(execFile)
const MANIFEST = 'package.json'
const COPY = 'package'
const SKIPPED = Object.freeze(['node_modules', '.runtime'])
const JSON_START = /^\[/m
const posix = (p) => p.split(path.sep).join('/')

export const readManifest = (dir) => JSON.parse(fs.readFileSync(path.join(dir, MANIFEST), 'utf8'))

/** Every packed file path of the package copied to `dir`, from an isolated `npm pack --dry-run`. */
async function packedFiles(root, dir) {
  // npm reads no user or global config: both point at empty files of this copy (never ~/.npmrc).
  fs.mkdirSync(path.join(root, '.home'))
  for (const f of ['.userrc', '.globalrc']) fs.writeFileSync(path.join(root, f), '')
  const env = ['-i', 'PATH=' + NPM.path, 'HOME=' + path.join(root, '.home'), 'npm_config_userconfig=' + path.join(root, '.userrc'),
    'npm_config_globalconfig=' + path.join(root, '.globalrc'), 'npm_config_cache=' + path.join(root, '.npm-cache'),
    'npm_config_offline=true', 'npm_config_audit=false', 'npm_config_fund=false']
  const { stdout } = await run('/usr/bin/env', [...env, 'npm', ...NPM.args], { cwd: dir, timeout: NPM.timeoutMs, maxBuffer: NPM.maxStdoutBytes })
  // A lifecycle script's own output comes before npm's JSON report.
  const [report] = JSON.parse(stdout.slice(stdout.search(JSON_START)))
  return report.files.map((f) => posix(f.path)).sort()
}

let cache
/**
 * The package as shipped, read once per process: `{manifest, files, refs}`. `files` are package-relative; `refs` holds
 * each shipped JS file's module references `{file, kind, specifier}` (specifier null when it is not a literal).
 */
export function shipped() {
  cache ??= (async () => {
    fs.mkdirSync(NPM.tempRoot, { recursive: true })
    const root = await mkdtemp(path.join(fs.realpathSync(NPM.tempRoot), NPM.tempPrefix))
    try {
      const dir = path.join(root, COPY)
      const { dir: source } = PRODUCT.connector
      fs.cpSync(source, dir, { recursive: true, verbatimSymlinks: true, filter: (file) => !SKIPPED.includes(path.basename(file)) })
      const files = await packedFiles(root, dir)
      const js = files.filter((f) => JS_FILE.test(f))
      const results = await readWithWorker(WORKER.specifiers, { files: js.map((f) => path.join(dir, f)) })
      const refs = js.flatMap((file) => {
        const { error, refs: found } = results[path.join(dir, file)]
        if (error) throw new Error(file + ': ' + error)
        return found.map((ref) => ({ file, ...ref }))
      })
      return { manifest: readManifest(dir), files, refs }
    } finally {
      // Guard the one recursive delete: only a directory this module created under its temp root.
      if (path.dirname(root) !== fs.realpathSync(NPM.tempRoot) || !path.basename(root).startsWith(NPM.tempPrefix)) throw new Error('unexpected temp dir ' + root)
      await rm(root, { recursive: true, force: true })
    }
  })()
  return cache
}
