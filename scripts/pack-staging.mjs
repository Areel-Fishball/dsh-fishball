#!/usr/bin/env node
/**
 * Pack the developer channel: the whole embedded Fishball of this checkout in one tarball, for people who try `staging`.
 *
 *   node scripts/pack-staging.mjs --connector <checkout of dsh-agent-connector> [--out <dir>]
 *
 * The release is several npm packages, and the bundle takes the others from npm. What is on staging is not on npm, and an
 * install of the repository's own address would take the released packages instead. So this tarball carries `dsh-instance`
 * (with core inside) and the connector in its node_modules. Only third-party packages still come from npm.
 * docs/RELEASING.md says how the file reaches people.
 *
 * Both keep their names: DSH saves the connector's tokens under its module's name, so under a path they would be lost.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { isolate, npm } from './release/tools.mjs'
import { bundleInto, stagePackage } from './release/stage.mjs'

export const CHANNEL = Object.freeze({
  file: 'dsh-fishball-staging.tgz',
  out: '.runtime/staging',
  label: 'staging',
  instance: 'dsh-instance',
  connector: 'dsh-agent-connector',
  patch: 'cordis.patch.yml',
  /** The bundle's patch names the instance's UI as a neighbour in node_modules. Here it lies inside the bundle. */
  beside: '../dsh-instance/',
  inside: './node_modules/dsh-instance/',
  /** What only the npm release needs. */
  dropped: Object.freeze(['workspaces', 'scripts', 'publishConfig']),
  guard: 'developer-channel.js',
  scratch: 'fishball-staging-',
  usage: 'usage: node scripts/pack-staging.mjs --connector <checkout of dsh-agent-connector> [--out <dir>]\n',
})

const REPO = fileURLToPath(new URL('..', import.meta.url))
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))

/** The commit a checkout is on: its short hash, and its time as `YYYYMMDDhhmmss` in UTC. */
function commitOf(folder) {
  const [hash, seconds] = execFileSync('git', ['log', '-1', '--format=%H %ct'], { cwd: folder, encoding: 'utf8' }).trim().split(' ')
  return { hash: hash.slice(0, 7), time: new Date(seconds * 1000).toISOString().replace(/\D/g, '').slice(0, 14) }
}

/**
 * A prerelease of the version in the checkout, so it never counts as that release or a later one. It names both commits
 * and the time of the later one.
 */
export function channelVersion(version, fishball, connector) {
  const time = fishball.time > connector.time ? fishball.time : connector.time
  return `${version.split('-')[0]}-${CHANNEL.label}.${time}.${fishball.hash}-${connector.hash}`
}

/**
 * The manifest of the channel's tarball: the bundle's own, with both packages marked as carried. pnpm doesn't install what a
 * carried package depends on, so the connector's third-party packages are asked for here. `private` keeps it off npm.
 */
export function channelManifest(bundle, { instance, connector, version }) {
  const manifest = { ...bundle, version, private: true }
  for (const field of CHANNEL.dropped) delete manifest[field]
  manifest.dependencies = { ...connector.dependencies, [connector.name]: connector.version, [instance.name]: instance.version }
  manifest.bundleDependencies = [connector.name, instance.name]
  return manifest
}

export function channelPatch(text) {
  if (text.split(CHANNEL.beside).length !== 2) throw new Error(`${CHANNEL.patch} should name ${CHANNEL.beside} once`)
  return text.replace(CHANNEL.beside, CHANNEL.inside)
}

/**
 * What a carried package runs first. Where another version of the bundle is added without removing the channel's, pnpm
 * keeps the bundle's node_modules, and DSH would go on loading the channel's code under the release's version, unnoticed.
 */
const GUARD = `import { readFileSync } from 'node:fs'

const { name, version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'))
if (!version.includes('-${CHANNEL.label}.')) {
  throw new Error(\`Left over from the developer channel. Quit DSH, run "dsh plugin --profile <profile> remove \${name}", then add \${name}@\${version} again.\`)
}
`

/** Put the guard into the folder of a carried package. npm packs only what its manifest's `files` name. */
export function addGuard(folder, manifest) {
  const entry = path.join(folder, manifest.main)
  fs.writeFileSync(path.join(folder, CHANNEL.guard), GUARD)
  fs.writeFileSync(entry, `import './${CHANNEL.guard}'\n` + fs.readFileSync(entry, 'utf8'))
  fs.writeFileSync(path.join(folder, 'package.json'), JSON.stringify({ ...manifest, files: [...manifest.files, CHANNEL.guard] }, null, 2) + '\n')
}

/** Run a release packer of this or the connector's repository, and unpack the one tarball that is wanted from it. */
function packed(name, out, runs, into) {
  for (const [script, ...args] of runs) execFileSync(process.execPath, [script, ...args], { stdio: ['ignore', 'ignore', 'inherit'] })
  const [tarball, ...more] = fs.readdirSync(out).filter((file) => file.startsWith(`${name}-`) && file.endsWith('.tgz'))
  if (!tarball || more.length) throw new Error(`no single tarball of ${name} in ${out}`)
  fs.mkdirSync(into)
  execFileSync('tar', ['-xzf', path.join(out, tarball), '-C', into])
  const folder = path.join(into, 'package')
  return { folder, manifest: readJson(path.join(folder, 'package.json')) }
}

/** @returns {{ file: string, version: string }} the packed tarball */
export function packStaging({ connector: checkout, out }) {
  const scratch = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), CHANNEL.scratch))
  const at = (...parts) => path.join(scratch, ...parts)
  try {
    const instance = packed(CHANNEL.instance, at('instance'), [
      [path.join(REPO, 'dsh-fishball/scripts/pack-v3.mjs'), '--out', at('fishball')],
      [path.join(REPO, 'dsh-fishball-instance/scripts/pack.mjs'), '--out', at('instance'), '--fishball-release', at('fishball')],
    ], at('instance-files'))
    const connector = packed(CHANNEL.connector, at('connector'), [
      [path.join(checkout, 'scripts/pack.mjs'), '--out', at('connector')],
    ], at('connector-files'))

    const bundle = readJson(path.join(REPO, 'package.json'))
    const version = channelVersion(bundle.version, commitOf(REPO), commitOf(checkout))
    const env = isolate(at('npm'))
    const stage = at('stage')
    stagePackage(REPO, stage, channelManifest(bundle, { instance: instance.manifest, connector: connector.manifest, version }), env)
    const patch = path.join(stage, CHANNEL.patch)
    fs.writeFileSync(patch, channelPatch(fs.readFileSync(patch, 'utf8')))
    for (const { folder, manifest } of [connector, instance]) {
      addGuard(folder, manifest)
      bundleInto(stage, manifest.name, folder)
    }

    const [report] = JSON.parse(npm(['pack', '--json', '--pack-destination', scratch], { cwd: stage, env }))
    fs.mkdirSync(out, { recursive: true })
    const file = path.join(out, CHANNEL.file)
    fs.copyFileSync(at(report.filename), file)
    return { file, version }
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true })
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let values = {}
  try { values = parseArgs({ options: { connector: { type: 'string' }, out: { type: 'string' } } }).values } catch { /* the usage line says it */ }
  if (!values.connector) {
    process.stderr.write(CHANNEL.usage)
    process.exitCode = 64
  } else {
    const { file, version } = packStaging({ connector: path.resolve(values.connector), out: path.resolve(values.out ?? path.join(REPO, CHANNEL.out)) })
    process.stdout.write(`${version}\n${file}\n`)
  }
}
