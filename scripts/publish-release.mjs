#!/usr/bin/env node
/**
 * The registry half of a release, run by .github/workflows/publish.yml (docs/RELEASING.md).
 *
 *   node scripts/publish-release.mjs state   [--registry <url>]
 *   node scripts/publish-release.mjs verify  --dir <tarballs> --version <v>
 *   node scripts/publish-release.mjs compare --dir <tarballs> --version <v> [--registry <url>]
 *   node scripts/publish-release.mjs publish --dir <tarballs> --version <v> [--registry <url>] [--npm <cmd>]
 *
 * state: the version of this checkout and which release packages the registry lacks at it. It stops when the
 * manifests or package-lock.json disagree about the version, or when a package has a newer `latest`. In GitHub
 * Actions it also sets the step outputs `version` and `publish`.
 * compare: stops when a version that is already out holds other code than the tarballs, because that change
 * is not published without a new version. Changed text (READMEs, licences, what a package.json says about
 * the package) is only named: it can wait for the next version.
 * verify (offline): the folder holds exactly the 6 release tarballs, each named, versioned and
 * linked to this repository as a provenance statement requires.
 * publish: verify, then publish in dependency order with npm trusted publishing (OIDC). npm is
 * never given a token; in GitHub Actions it exchanges the job's OIDC identity itself.
 * - A version already on the registry with the same bytes (shasum and integrity) is skipped, so a
 *   re-run after a partial release finishes it. Different bytes stop the run.
 * - It stops before the first package when a newer version is out, as when an old failed run is run again:
 *   publishing would move `latest` back.
 * - Before a package is published, every release package its manifest depends on must be live, and the
 *   run ends only when all of them are. That is read straight from the registry over HTTP (no npm cache),
 *   polling up to a bound, because npm says a new version may take minutes to become available.
 * - npm 11 can hold a version as staged (409 "previously staged version"): that package and its
 *   dependents are reported pending and the run ends with EXIT.pending (approve on npmjs.com, re-run).
 */
import crypto from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { fileURLToPath, pathToFileURL } from 'node:url'

const REPO = fileURLToPath(new URL('..', import.meta.url))

/** Every fixed value of the release publish, defined once. */
export const RELEASE = Object.freeze({
  /**
   * Publish order: every package after the release packages it depends on. fishball-core
   * depends on its amenities (docs/design/packaging-bundle), so those come first. dsh-agent-connector, which the
   * bundle also depends on, is released from its own repository and must be on npm before.
   */
  order: Object.freeze([
    'fishball-shared',
    'fishball-heartbeat', 'fishball-taskboard', 'fishball-core',
    'dsh-instance', 'dsh-fishball-bundle',
  ]),
  registry: process.env.RELEASE_REGISTRY ?? 'https://registry.npmjs.org',
  npm: 'npm',
  // git+https://github.com/x/y.git, https://github.com/x/y, git://..., ssh://git@github.com/x/y.git
  repositoryPrefix: /^(?:git\+)?(?:https?|git|ssh):\/\/(?:git@)?/,
  repositorySuffix: /\.git$/,
  tarball: (name, version) => name + '-' + version + '.tgz',
  tarballSuffix: '.tgz',
  manifestMember: 'package/package.json',
  manifest: 'package.json',
  lockfile: 'package-lock.json',
  installed: 'node_modules',
  /** The version of a private package that is not part of the release version. */
  unversioned: '0.0.0',
  /** `compare` leaves out what is bundled: third-party code is resolved anew by every pack, and ours is compared in its own package. */
  bundled: /(?:^|\/)node_modules\//,
  /** Text that may wait for the next version. Any other .md is code: a SKILL.md is read by the model. */
  textFile: /(?:^|\/)(?:(?:README|LICEN[CS]ES?|THIRD_PARTY_NOTICES)(?:\.[\w-]+)*\.(?:md|txt)|LICEN[CS]E)$/,
  /** The fields of a package.json that change nothing for who installs the package; of the scripts only the install hooks do. */
  textField: /^(?:\/\/.*|description|keywords|author|contributors|license|repository|homepage|bugs|funding|devDependencies|workspaces|scripts)$/,
  installScripts: Object.freeze(['preinstall', 'install', 'postinstall']),
  dependencyFields: Object.freeze(['dependencies', 'peerDependencies', 'optionalDependencies']),
  /** dist-tag by the first prerelease identifier; no prerelease is latest, any other prerelease is next. */
  distTags: Object.freeze({ alpha: 'alpha' }),
  stableTag: 'latest',
  otherPrereleaseTag: 'next',
  version: /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/,
  access: 'public',
  // npm's answer when a version is held as staged; see the header.
  stagedConflict: 'previously staged version',
  waitMs: Number(process.env.RELEASE_DEPENDENCY_WAIT_MS ?? 15 * 60 * 1000),
  pollMs: Number(process.env.RELEASE_POLL_MS ?? 15 * 1000),
  maxOutputBytes: 64 * 1024 * 1024,
  notFound: 404,
})

export const EXIT = Object.freeze({ ok: 0, failed: 1, pending: 2, usage: 64 })
const USAGE = 'Usage: node scripts/publish-release.mjs state [--registry <url>]\n'
  + '       node scripts/publish-release.mjs <verify|compare|publish> --dir <tarballs> --version <version> [--registry <url>] [--npm <command>]\n'

const digest = (algorithm, bytes, encoding) => crypto.createHash(algorithm).update(bytes).digest(encoding)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** The npm dist-tag a version publishes under, or an Error for a version that is not plain semver. */
export function distTagFor(version) {
  const match = RELEASE.version.exec(version)
  if (!match) throw new Error('not a release version: ' + version)
  if (match[4] === undefined) return RELEASE.stableTag
  return RELEASE.distTags[match[4].split('.')[0]] ?? RELEASE.otherPrereleaseTag
}

/** github.com/owner/repo from any npm repository spelling, case kept (npm's provenance check is case-sensitive). */
export function repositoryOf(manifest) {
  const url = typeof manifest.repository === 'string' ? manifest.repository : manifest.repository?.url
  if (typeof url !== 'string') return undefined
  return url.replace(RELEASE.repositoryPrefix, '').replace(RELEASE.repositorySuffix, '')
}

/**
 * The repository every manifest must name: npm signs provenance only when repository.url matches the one that publishes,
 * case-sensitively. GitHub says which one that is; elsewhere it is the root manifest's.
 */
const ownRepository = () => process.env.GITHUB_REPOSITORY ? 'github.com/' + process.env.GITHUB_REPOSITORY : repositoryOf(JSON.parse(fs.readFileSync(path.join(REPO, RELEASE.manifest), 'utf8')))

function readTarball(file) {
  const bytes = fs.readFileSync(file)
  const manifest = JSON.parse(execFileSync('tar', ['-xOzf', file, RELEASE.manifestMember], { encoding: 'utf8', maxBuffer: RELEASE.maxOutputBytes }))
  return { file, bytes, manifest, shasum: digest('sha1', bytes, 'hex'), integrity: 'sha512-' + digest('sha512', bytes, 'base64') }
}

/** Check the release folder; returns { tag, packages (in publish order) } or throws with every problem. */
export function verify(dir, version) {
  const tag = distTagFor(version)
  const expected = RELEASE.order.map((name) => RELEASE.tarball(name, version))
  const present = fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => name.endsWith(RELEASE.tarballSuffix)) : []
  const repository = ownRepository()
  const problems = [
    ...expected.filter((name) => !present.includes(name)).map((name) => 'missing ' + name),
    ...present.filter((name) => !expected.includes(name)).map((name) => 'unexpected ' + name),
  ]
  const packages = []
  for (const name of RELEASE.order) {
    const file = path.join(dir, RELEASE.tarball(name, version))
    if (!fs.existsSync(file)) continue
    let entry
    try { entry = readTarball(file) } catch (error) { problems.push('unreadable ' + path.basename(file) + ': ' + error.message); continue }
    if (entry.manifest.name !== name) problems.push(path.basename(file) + ' holds ' + entry.manifest.name)
    if (entry.manifest.version !== version) problems.push(name + ' is version ' + entry.manifest.version + ', the tag says ' + version)
    if (entry.manifest.private) problems.push(name + ' is private')
    if (repositoryOf(entry.manifest) !== repository) problems.push(name + ' repository.url does not name ' + repository)
    packages.push({ name, ...entry, dependsOn: [...new Set(RELEASE.dependencyFields.flatMap((field) => Object.keys(entry.manifest[field] ?? {})))].filter((dep) => RELEASE.order.includes(dep)) })
  }
  if (problems.length) throw new Error('release ' + dir + ' is not publishable:\n  ' + problems.join('\n  '))
  return { tag, packages }
}

/** The registry's answer about `what`, read fresh (no cache); undefined when it does not know it. */
async function ask(registry, what) {
  const response = await fetch(registry.replace(/\/$/, '') + '/' + what, { headers: { 'cache-control': 'no-cache', accept: 'application/json' }, cache: 'no-store' })
  if (response.status === RELEASE.notFound) return undefined
  if (!response.ok) throw new Error('registry answered ' + response.status + ' for ' + what)
  return response.json()
}

/** The registry's dist of name@version; undefined while it is not live. */
const liveDist = async (registry, name, version) => (await ask(registry, encodeURIComponent(name) + '/' + encodeURIComponent(version)))?.dist

/** The version npm installs when none is named; undefined for a new package. */
const latestOf = async (registry, name) => (await ask(registry, '-/package/' + encodeURIComponent(name) + '/dist-tags'))?.[RELEASE.stableTag]

/** Whether a's major.minor.patch is lower than b's. */
function isOlder(a, b) {
  const [left, right] = [a, b].map((version) => RELEASE.version.exec(version).slice(1, 4).map(Number))
  const at = left.findIndex((part, index) => part !== right[index])
  return at >= 0 && left[at] < right[at]
}

/** The one version of a checkout. Throws with every workspace manifest and lockfile entry that has another one. */
export function checkoutVersion(root = REPO) {
  const read = (...parts) => JSON.parse(fs.readFileSync(path.join(root, ...parts), 'utf8'))
  const { version } = read(RELEASE.manifest)
  distTagFor(version)
  const folders = Object.entries(read(RELEASE.lockfile).packages).filter(([folder]) => !folder.includes(RELEASE.installed))
  const others = folders.flatMap(([folder, locked]) => [
    [path.join(folder, RELEASE.manifest), read(folder, RELEASE.manifest).version],
    [RELEASE.lockfile + ' for ' + (folder || 'the root'), locked.version],
  ]).filter(([, found]) => ![undefined, RELEASE.unversioned, version].includes(found))
  if (others.length) throw new Error(RELEASE.manifest + ' says ' + version + ', but:\n  ' + others.map((other) => other.join(' says ')).join('\n  '))
  return version
}

/** The release packages that the registry has and lacks at a version, in publish order. Throws when one that it lacks has a newer `latest`. */
async function progress(registry, version) {
  const live = []
  for (const name of RELEASE.order) if (await liveDist(registry, name, version)) live.push(name)
  const missing = RELEASE.order.filter((name) => !live.includes(name))
  for (const name of missing) {
    const latest = await latestOf(registry, name)
    if (latest && isOlder(version, latest)) throw new Error('version ' + version + ' is older than ' + name + '@' + latest + ', which is out, so nothing is published.'
      + (live.length ? ' npm has a part of ' + version + ': ' + live.join(', ') + '. Leave it there, the newer version replaces it.' : '') + ' To release this commit, raise the version.')
  }
  return { live, missing }
}

/** What a release of this checkout still has to publish: { version, tag, live, missing }. */
export async function state({ root = REPO, registry = RELEASE.registry } = {}) {
  const version = checkoutVersion(root)
  return { version, tag: distTagFor(version), ...await progress(registry, version) }
}

function describe({ version, tag, live, missing }) {
  if (!missing.length) return version + ' is already on npm: nothing to publish.'
  if (!live.length) return version + ' is not on npm yet: ' + missing.length + ' packages to publish under the dist-tag ' + tag + '.'
  return version + ' is half published. On npm: ' + live.join(', ') + '. Still to publish: ' + missing.join(', ') + '.'
}

/** path → content of the compared files in a tarball. */
function filesIn(bytes) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'publish-release-'))
  try {
    execFileSync('tar', ['-xzf', '-', '-C', dir], { input: bytes })
    return new Map(fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
      .map((entry) => path.join(entry.parentPath, entry.name))
      .map((file) => [path.relative(dir, file).split(path.sep).slice(1).join('/'), file])
      .filter(([name]) => !RELEASE.bundled.test(name))
      .map(([name, file]) => [name, fs.readFileSync(file)]))
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}

/** What a package.json says to npm and Node, without its text. */
function manifestCode(bytes) {
  const { scripts = {}, ...fields } = JSON.parse(bytes)
  return JSON.stringify([Object.entries(fields).filter(([field]) => !RELEASE.textField.test(field)).sort(), RELEASE.installScripts.map((name) => scripts[name])])
}

/** Whether a file that differs differs in text only. One side is undefined when only the other has the file. */
const isText = (file, before, after) => RELEASE.textFile.test(file)
  || (path.basename(file) === RELEASE.manifest && Boolean(before && after) && manifestCode(before) === manifestCode(after))

/** The files, as "package: file", that a version already on the registry holds differently from the release folder: { code, text }. */
export async function compare({ dir, version, registry = RELEASE.registry }) {
  const changed = { code: [], text: [] }
  for (const entry of verify(dir, version).packages) {
    const dist = await liveDist(registry, entry.name, version)
    if (!dist || sameBytes(dist, entry)) continue
    const response = await fetch(dist.tarball)
    if (!response.ok) throw new Error('registry answered ' + response.status + ' for ' + dist.tarball)
    const [before, after] = [filesIn(Buffer.from(await response.arrayBuffer())), filesIn(entry.bytes)]
    for (const file of new Set([...before.keys(), ...after.keys()])) {
      const [old, now] = [before.get(file), after.get(file)]
      if (!(old && now && old.equals(now))) changed[isText(file, old, now) ? 'text' : 'code'].push(entry.name + ': ' + file)
    }
  }
  return changed
}

const sameBytes = (dist, entry) => dist?.shasum === entry.shasum && (dist.integrity === undefined || dist.integrity === entry.integrity)

/** Wait until name@version is live with the release's bytes; false after RELEASE.waitMs. */
async function waitLive(registry, entry, version, log) {
  const deadline = Date.now() + RELEASE.waitMs
  for (let first = true; ; first = false) {
    const dist = await liveDist(registry, entry.name, version)
    if (dist && !sameBytes(dist, entry)) throw new Error(entry.name + '@' + version + ' is live with different bytes')
    if (dist) return true
    if (Date.now() >= deadline) return false
    if (first) log('    waiting for ' + entry.name + '@' + version + ' to go live')
    await sleep(RELEASE.pollMs)
  }
}

export async function publish({ dir, version, registry = RELEASE.registry, npm = RELEASE.npm, log = console.log }) {
  const { tag, packages } = verify(dir, version)
  const byName = Object.fromEntries(packages.map((entry) => [entry.name, entry]))
  const pending = new Set()
  await progress(registry, version)
  log('publishing ' + packages.length + ' packages at ' + version + ' under dist-tag ' + tag)
  for (const entry of packages) {
    const dist = await liveDist(registry, entry.name, version)
    if (dist) {
      if (!sameBytes(dist, entry)) throw new Error(entry.name + '@' + version + ' is already on the registry with different bytes (shasum ' + dist.shasum + ', release ' + entry.shasum + '). Finish a half published release with "Re-run failed jobs" in the run that began it, or raise the version')
      log('skip ' + entry.name + '@' + version + ' (live, same bytes)')
      continue
    }
    const held = entry.dependsOn.find((dep) => pending.has(dep))
    if (held) { log('HOLD ' + entry.name + ': it depends on pending ' + held); pending.add(entry.name); continue }
    for (const dep of entry.dependsOn) {
      if (!(await waitLive(registry, byName[dep], version, log))) throw new Error(entry.name + ' needs ' + dep + '@' + version + ', still not live after ' + RELEASE.waitMs + ' ms; re-run later')
    }
    log('==> npm publish ' + path.basename(entry.file) + ' --tag ' + tag)
    // No token anywhere: npm authenticates through the job's OIDC identity (trusted publishing).
    const run = spawnSync(npm, ['publish', entry.file, '--tag', tag, '--access', RELEASE.access, '--registry', registry, '--ignore-scripts'], { encoding: 'utf8', maxBuffer: RELEASE.maxOutputBytes, shell: false })
    process.stdout.write(run.stdout ?? '')
    process.stderr.write(run.stderr ?? '')
    if (run.status === 0) continue
    if ((run.stdout + run.stderr).includes(RELEASE.stagedConflict)) { log('PENDING ' + entry.name + '@' + version + ': npm holds it as a staged version'); pending.add(entry.name); continue }
    throw new Error('npm publish of ' + entry.name + ' failed' + (run.error ? ': ' + run.error.message : ' with exit ' + run.status))
  }
  if (pending.size) {
    log('Pending: ' + [...pending].join(', ') + '. Approve the staged versions on npmjs.com (or npm stage approve), then re-run.')
    return EXIT.pending
  }
  for (const entry of packages) {
    if (!(await waitLive(registry, entry, version, log))) throw new Error(entry.name + '@' + version + ' is published but still not live after ' + RELEASE.waitMs + ' ms; re-run later')
  }
  log('all ' + packages.length + ' packages are live at ' + version)
  return EXIT.ok
}

export async function main(argv) {
  let values, positionals
  try {
    ({ values, positionals } = parseArgs({ args: argv, allowPositionals: true, strict: true, options: { dir: { type: 'string' }, version: { type: 'string' }, registry: { type: 'string' }, npm: { type: 'string' } } }))
  } catch { process.stderr.write(USAGE); return EXIT.usage }
  const [command] = positionals
  const complete = command === 'state' ? !values.dir && !values.version : ['verify', 'compare', 'publish'].includes(command) && values.dir && values.version
  if (positionals.length !== 1 || !complete) { process.stderr.write(USAGE); return EXIT.usage }
  try {
    if (command === 'state') {
      const found = await state({ registry: values.registry })
      if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'version=' + found.version + '\npublish=' + (found.missing.length > 0) + '\n')
      console.log(describe(found))
      return EXIT.ok
    }
    const dir = path.resolve(values.dir)
    if (command === 'verify') {
      const { tag, packages } = verify(dir, values.version)
      console.log('release ' + dir + ': ' + packages.length + ' tarballs at ' + values.version + ', dist-tag ' + tag)
      return EXIT.ok
    }
    if (command === 'compare') {
      const { code, text } = await compare({ dir, version: values.version, registry: values.registry })
      if (code.length) throw new Error('npm has ' + values.version + ' with other code, so this change reaches nobody: raise the version\n  ' + code.join('\n  '))
      console.log(text.length ? 'Only text differs from ' + values.version + ' on npm. It goes out with the next version:\n  ' + text.join('\n  ') : 'Nothing differs from ' + values.version + ' on npm.')
      return EXIT.ok
    }
    return await publish({ dir, version: values.version, registry: values.registry, npm: values.npm })
  } catch (error) {
    console.error('STOP: ' + error.message)
    return EXIT.failed
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) process.exitCode = await main(process.argv.slice(2))
