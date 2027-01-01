// scripts/staging-release.mjs: the version, the list and the upload of a test release. The same file stands in every
// Fishball repository, and is tested here only. GitHub is played by a `gh` on PATH that writes down what it is asked.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { commitOf, RELEASE, repack, stagingVersion, writeRelease } from '../scripts/staging-release.mjs'

const commit = (start, time) => Object.freeze({ hash: start.padEnd(40, 'e'), time })
const CASE = Object.freeze({
  cli: fileURLToPath(new URL('../scripts/staging-release.mjs', import.meta.url)),
  /** semver.org's own pattern, without the build part. */
  semver: /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][\da-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][\da-zA-Z-]*))*))?$/,
  early: commit('fffffff', '2027-01-01T00:00:00Z'),
  late: commit('1a2b3c4', '2027-01-02T09:30:00Z'),
  /** A lower hash than the ones above, so that only the time can make a version with it higher. */
  latest: commit('0000000', '2027-01-02T09:30:01Z'),
  version: '1.6.0-staging.20270102093000.1a2b3c4-fffffff',
  repository: 'an-owner/a-repository',
  files: Object.freeze({ one: 'one-staging.tgz', two: 'two-staging.tgz' }),
  /** Not valid UTF-8, so reading it as text would change it. */
  bytes: Buffer.from([0, 255, 254, 13, 10, 128]),
})

const temporary = (t) => {
  const folder = mkdtempSync(path.join(tmpdir(), 'staging-release-test-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  return folder
}

/** Semver's order for two different prereleases of one release, of three identifiers each: numbers by value, others by ASCII. */
const isHigher = (a, b) => {
  const [left, right] = [a, b].map((version) => version.slice(version.indexOf('-') + 1).split('.'))
  const at = left.findIndex((identifier, index) => identifier !== right[index])
  const numeric = [left[at], right[at]].every((identifier) => /^\d+$/.test(identifier))
  return numeric ? Number(left[at]) > Number(right[at]) : left[at] > right[at]
}

test('a test version is a valid prerelease of the release part, with the latest time and every hash in the order given', () => {
  const { early, late } = CASE
  for (const [version, commits, expected] of [
    ['1.6.0', [late], '1.6.0-staging.20270102093000.1a2b3c4'],
    ['1.6.0', [late, early], CASE.version],
    ['1.6.0', [early, late], '1.6.0-staging.20270102093000.fffffff-1a2b3c4'],
    ['1.6.0-rc.1', [late, early], CASE.version],
    ['1.6.0', [commit('0123456', late.time), commit('0000001', early.time)], '1.6.0-staging.20270102093000.0123456-0000001'],
  ]) {
    const made = stagingVersion(version, commits)
    assert.equal(made, expected)
    // A prerelease of 1.6.0 is lower than 1.6.0 by semver's rule.
    assert.ok(CASE.semver.exec(made)?.[4], `${made} is not valid semver`)
  }
})

test('a version of one commit is valid too when its hash starts with seven digits, the first of them 0', () => {
  const made = stagingVersion('1.6.0', [commit('0123456', CASE.late.time)])
  assert.ok(CASE.semver.exec(made)?.[4], `${made} is not valid semver`)
  assert.ok(made.includes('0123456'), made)
})

test('a newer commit in any repository makes a higher version', () => {
  const before = [CASE.early, CASE.late, CASE.early]
  for (const at of before.keys()) {
    assert.ok(isHigher(stagingVersion('1.6.0', before.with(at, CASE.latest)), stagingVersion('1.6.0', before)), `repository ${at}`)
  }
})

test('the commit of a checkout has its whole hash and its time in UTC', (t) => {
  const folder = temporary(t)
  const git = (...args) => execFileSync('git', args, { cwd: folder, encoding: 'utf8', env: { ...process.env, GIT_COMMITTER_DATE: '2027-01-02T22:30:00+13:00' } }).trim()
  git('init', '-q')
  git('-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'one', '--allow-empty')
  assert.deepEqual(commitOf(folder), { hash: git('rev-parse', 'HEAD'), time: CASE.late.time })
})

test('repacking changes what the edit changes, and no other file', (t) => {
  const folder = temporary(t)
  const [packed, target, unpacked] = ['packed.tgz', 'target.tgz', 'unpacked'].map((name) => path.join(folder, name))
  const manifest = { name: 'one', version: '1.6.0', files: ['lib'], dependencies: { two: '^1.0.0' } }
  mkdirSync(path.join(folder, 'package/lib'), { recursive: true })
  mkdirSync(unpacked)
  writeFileSync(path.join(folder, 'package/package.json'), JSON.stringify(manifest))
  writeFileSync(path.join(folder, 'package/lib/data.bin'), CASE.bytes)
  execFileSync('tar', ['-czf', packed, '-C', folder, 'package'])

  repack(packed, target, folder, (old) => ({ ...old, version: CASE.version }))
  const filesOf = (tarball) => execFileSync('tar', ['-tzf', tarball], { encoding: 'utf8' }).trim().split('\n').sort()
  assert.deepEqual(filesOf(target), filesOf(packed))
  execFileSync('tar', ['-xzf', target, '-C', unpacked])
  assert.deepEqual(JSON.parse(readFileSync(path.join(unpacked, 'package/package.json'), 'utf8')), { ...manifest, version: CASE.version })
  assert.deepEqual(readFileSync(path.join(unpacked, 'package/lib/data.bin')), CASE.bytes)
})

/** A folder as a pack leaves it. */
function release(t) {
  const folder = temporary(t)
  for (const [name, file] of Object.entries(CASE.files)) writeFileSync(path.join(folder, file), Buffer.concat([CASE.bytes, Buffer.from(name)]))
  writeRelease(folder, { version: CASE.version, commits: { first: CASE.late, second: CASE.early }, files: CASE.files })
  return folder
}

test('the list names the commits, and each file with its version, size and hash', (t) => {
  const folder = release(t)
  const entry = (file) => {
    const bytes = readFileSync(path.join(folder, file))
    return { file, version: CASE.version, integrity: `sha512-${createHash('sha512').update(bytes).digest('base64')}`, size: bytes.length }
  }
  assert.deepEqual(JSON.parse(readFileSync(path.join(folder, 'staging.json'), 'utf8')), {
    format: 1, version: CASE.version, time: CASE.late.time,
    commits: { first: CASE.late.hash, second: CASE.early.hash },
    files: { one: entry(CASE.files.one), two: entry(CASE.files.two) },
  })
})

/** Run the command as the workflow does. `fails` is the one call, by its first words, that this `gh` ends with an error. */
function put(t, folder, fails = '-') {
  const bin = temporary(t)
  const log = path.join(bin, 'log')
  writeFileSync(path.join(bin, 'gh'), `#!${process.execPath}
const args = process.argv.slice(2)
require('node:fs').appendFileSync(${JSON.stringify(log)}, JSON.stringify(args) + '\\n')
process.exitCode = args.join(' ').startsWith(${JSON.stringify(fails)}) ? 1 : 0
`, { mode: 0o755 })
  const env = { ...process.env, PATH: bin + path.delimiter + process.env.PATH, GH_REPO: CASE.repository }
  const { status } = spawnSync(process.execPath, [CASE.cli, folder], { env, stdio: 'ignore' })
  const calls = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : []
  return { status, of: (command) => calls.filter((args) => args[0] === 'release' && args[1] === command), calls }
}
const onPosix = { skip: process.platform === 'win32' && 'the stand-in for gh is a script' }

test('the release is made only where there is none: a prerelease, never the latest, and on no named commit', onPosix, (t) => {
  const folder = release(t)
  assert.equal(RELEASE.tag, 'staging-build')
  const first = put(t, folder, 'release view')
  assert.equal(first.status, 0)
  const [created, ...more] = first.of('create')
  assert.deepEqual([created[2], more.length], [RELEASE.tag, 0])
  for (const flag of ['--prerelease', '--latest=false']) assert.ok(created.includes(flag), flag)

  const again = put(t, folder)
  assert.deepEqual([again.status, again.of('create')], [0, []])
  for (const args of [...first.calls, ...again.calls]) {
    assert.equal(args[2], RELEASE.tag)
    // With --target GitHub may refuse the workflow's token. `--latest` alone would make it the latest.
    assert.deepEqual(args.filter((arg) => /^--(target|latest(?!=false$)|prerelease=)/.test(arg)), [])
  }
})

test('the files go up before the list that names them, and replace the old ones', onPosix, (t) => {
  const folder = release(t)
  const at = (file) => path.join(folder, file)
  const { of } = put(t, folder)
  const uploads = of('upload')
  for (const args of uploads) assert.ok(args.includes('--clobber'))
  const sent = uploads.map((args) => args.slice(3).filter((arg) => arg !== '--clobber'))
  assert.deepEqual(sent.at(-1), [at('staging.json')])
  assert.deepEqual(sent.slice(0, -1).flat().sort(), Object.values(CASE.files).map(at).sort())

  const broken = put(t, folder, 'release upload')
  assert.notEqual(broken.status, 0)
  assert.ok(!broken.of('upload').flat().includes(at('staging.json')), 'no list for files that did not arrive')
})

test('a new and a replaced release both say their version and where the instructions are', onPosix, (t) => {
  const folder = release(t)
  for (const fails of ['release view', undefined]) {
    const noted = put(t, folder, fails).calls.filter((args) => args.includes('--notes'))
    assert.ok(noted.length)
    for (const args of noted) {
      const notes = args[args.indexOf('--notes') + 1]
      for (const part of [CASE.version, `https://github.com/${CASE.repository}/blob/staging/README.md`]) assert.ok(notes.includes(part), notes)
    }
  }
})
