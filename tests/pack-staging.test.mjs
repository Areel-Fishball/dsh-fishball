// The developer channel (docs/RELEASING.md): scripts/pack-staging.mjs packs the whole embedded Fishball into one
// tarball, with fishball-core beside it, and .github/workflows/staging.yml puts them on GitHub. staging-release.test.mjs has the
// version and the upload. One test makes a real pack, with third-party packages
// from the npm registry.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { addGuard, CHANNEL, channelManifest, channelPatch } from '../scripts/pack-staging.mjs'
import { RELEASE } from '../scripts/staging-release.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const read = (file) => readFileSync(path.join(ROOT, file), 'utf8')
const CASE = Object.freeze({
  cli: path.join(ROOT, 'scripts/pack-staging.mjs'),
  staging: '1.6.0-staging.20270102093000.1a2b3c4-5d6e7f8',
  remove: /dsh plugin\b.*\bremove\b/s,
  /** The fake connector's one third-party package: small, real and not one of Fishball's. */
  thirdParty: Object.freeze({ ms: '^2.1.3' }),
  connectorVersion: '9.9.9',
  workflow: '.github/workflows/staging.yml',
})

const temporary = (t) => {
  const folder = mkdtempSync(path.join(tmpdir(), 'pack-staging-test-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  return folder
}
const write = (file, content) => {
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content))
}

test('the channel manifest carries both packages, asks for the connector\'s third-party ones and cannot be published', () => {
  const bundle = JSON.parse(read('package.json'))
  const instance = { name: 'dsh-instance', version: '1.6.0', dependencies: { 'fishball-core': '1.6.0' } }
  const connector = { name: 'dsh-agent-connector', version: '1.7.2', dependencies: CASE.thirdParty }
  const input = structuredClone({ bundle, instance, connector })
  const made = channelManifest(bundle, { instance, connector, version: CASE.staging })
  assert.deepEqual([made.name, made.version, made.private], [bundle.name, CASE.staging, true])
  for (const key of ['workspaces', 'scripts', 'publishConfig']) assert.ok(!(key in made), key)
  // Exactly these: fishball-core is inside the instance, and npm has no such version to ask for.
  assert.deepEqual(made.dependencies, { ...CASE.thirdParty, 'dsh-agent-connector': '1.7.2', 'dsh-instance': '1.6.0' })
  assert.deepEqual([...made.bundleDependencies].sort(), ['dsh-agent-connector', 'dsh-instance'])
  assert.deepEqual({ bundle, instance, connector }, input, 'the input is unchanged')
})

test('the channel patch moves only the UI row into the bundle, because the connector\'s tokens are saved under its row\'s name', () => {
  const patch = read('cordis.patch.yml')
  const made = channelPatch(patch).split('\n')
  const changed = patch.split('\n').flatMap((line, at) => (line === made[at] ? [] : [[line.trim(), made[at].trim()]]))
  assert.equal(made.length, patch.split('\n').length)
  assert.deepEqual(changed, [['name: ../dsh-instance/ui/index.js', 'name: ./node_modules/dsh-instance/ui/index.js']])
  for (const name of ['dsh-agent-connector', 'dsh-instance']) assert.ok(made.some((line) => line.trim() === `name: '${name}'`), name)
})

test('a patch without the UI row\'s path is refused', () => {
  assert.throws(() => channelPatch(read('cordis.patch.yml').replace('../dsh-instance/', './elsewhere/')))
})

test('a guarded package loads inside a channel bundle only, and otherwise says how to remove the leftover', async (t) => {
  // Both ways a manifest may write it. The two carried packages have their main beside package.json.
  for (const main of ['index.js', './host.js']) {
    for (const [version, loads] of [[CASE.staging, true], ['1.6.0', false]]) {
      const bundle = temporary(t)
      const folder = path.join(bundle, 'node_modules/dsh-instance')
      const manifest = { name: 'dsh-instance', version: '1.6.0', type: 'module', main, files: [main] }
      write(path.join(bundle, 'package.json'), { name: 'dsh-fishball-bundle', version, type: 'module' })
      write(path.join(folder, 'package.json'), manifest)
      write(path.join(folder, main), 'export const loaded = true\n')
      addGuard(folder, manifest)
      // npm pack leaves out a file that `files` doesn't name.
      const { files } = JSON.parse(readFileSync(path.join(folder, 'package.json'), 'utf8'))
      assert.ok(files.includes(CHANNEL.guard) && files.includes(main), String(files))
      const load = import(pathToFileURL(path.join(folder, main)))
      await (loads ? load : assert.rejects(load, CASE.remove, main))
    }
  }
})

test('without --connector the command prints its usage and exits 64', () => {
  const { status, output } = spawnSync(process.execPath, [CASE.cli], { encoding: 'utf8' })
  assert.equal(status, 64)
  assert.match(output.join(''), /usage: .*--connector/)
})

test('one real pack holds the instance with core, the connector and both guards, and is named by both commits', (t) => {
  const folder = temporary(t)
  const [checkout, out] = ['connector', 'out'].map((name) => path.join(folder, name))
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
  write(path.join(checkout, 'package/package.json'), {
    name: 'dsh-agent-connector', version: CASE.connectorVersion, type: 'module', main: './index.js', files: ['index.js'], dependencies: CASE.thirdParty,
  })
  write(path.join(checkout, 'package/index.js'), '')
  // Stands in for the connector's own release packer, of which only `--out` and the file's name matter here.
  write(path.join(checkout, 'scripts/pack.mjs'), `import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
const out = path.resolve(process.argv[process.argv.indexOf('--out') + 1])
mkdirSync(out, { recursive: true })
execFileSync('tar', ['-czf', 'dsh-agent-connector-${CASE.connectorVersion}.tgz', '-C', path.join(import.meta.dirname, '..'), 'package'], { cwd: out })
`)
  for (const args of [['init', '-q'], ['add', '.']]) git(checkout, ...args)
  git(checkout, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'one')

  const [version, file] = execFileSync(process.execPath, [CASE.cli, '--connector', checkout, '--out', out], { cwd: ROOT, encoding: 'utf8' }).split('\n')
  assert.equal(path.resolve(ROOT, file), path.join(out, CHANNEL.file))
  const tar = (...args) => execFileSync('tar', args, { cwd: folder, encoding: 'utf8', maxBuffer: 2 ** 26 })
  const names = new Set(tar('-tzf', path.join(out, CHANNEL.file)).trim().split('\n'))
  const [instance, connector] = ['dsh-instance', 'dsh-agent-connector'].map((name) => `package/node_modules/${name}/`)
  const core = `${instance}node_modules/fishball-core/`
  for (const name of [instance, core, connector].map((at) => `${at}package.json`)) assert.ok(names.has(name), name)
  for (const at of [instance, connector]) assert.ok(names.has(at + CHANNEL.guard), at)
  assert.deepEqual([...names].filter((name) => [instance, core, connector].some((at) => name.startsWith(`${at}tests/`))), [])
  // pnpm and Windows both handle links in a tarball badly; tar marks them with l (symbolic) or h (hard).
  assert.deepEqual(tar('-tvzf', path.join(out, CHANNEL.file)).split('\n').filter((line) => /^[lh]/.test(line)), [])

  const manifest = JSON.parse(tar('-xzOf', path.join(out, CHANNEL.file), 'package/package.json'))
  const hash = (repository) => git(repository, 'rev-parse', 'HEAD').slice(0, 7)
  assert.equal(manifest.version, version)
  assert.ok(version.endsWith(`.${hash(ROOT)}-${hash(checkout)}`), version)
  assert.equal(manifest.dependencies.ms, CASE.thirdParty.ms)

  const coreManifest = JSON.parse(tar('-xzOf', path.join(out, 'fishball-core-staging.tgz'), 'package/package.json'))
  assert.deepEqual([coreManifest.name, coreManifest.version], ['fishball-core', version])
  const { files } = JSON.parse(readFileSync(path.join(out, 'staging.json'), 'utf8'))
  assert.deepEqual(Object.entries(files).map(([name, entry]) => [name, entry.file, entry.version]).sort(), [
    ['dsh-fishball-bundle', CHANNEL.file, version], ['fishball-core', 'fishball-core-staging.tgz', version],
  ])
})

test('the workflow runs for staging only, and only the job that installs nothing can write', () => {
  const workflow = read(CASE.workflow).replace(/(^| )#.*$/gm, '')
  const [head, jobs] = workflow.split(/^jobs:\n/m)
  // A run by hand may name any branch, so the first job itself has to refuse the others.
  assert.match(head, /^on:\n {2}push:\n {4}branches: \[staging\]\n {2}workflow_dispatch: *\n(?! )/m)
  assert.match(head, /^permissions: \{\}$/m)
  const [, pack, release, ...more] = jobs.split(/^ {2}\w+:\n/m)
  assert.equal(more.length, 0)
  assert.match(pack, /^ {4}if: github\.ref == 'refs\/heads\/staging'$/m)
  assert.match(release, /^ {4}needs: pack$/m)
  const permissions = (job) => [...job.matchAll(/^ *permissions:(.*\n(?: {6}\S.*\n)*)/gm)].map((match) => match[1].trim())
  assert.deepEqual([pack, release].map(permissions), [['contents: read'], ['contents: write']])
  assert.match(release, /actions\/download-artifact@/)
  assert.doesNotMatch(release, /npm|npx|yarn|setup-node/)
  assert.doesNotMatch(workflow, /npm publish|id-token|secrets/)
})

test('both READMEs install the address of the test release, downloaded anew, and remove the old one before an update', () => {
  const { name, repository } = JSON.parse(read('package.json'))
  const address = `${repository.url.replace(/^git\+|\.git$/g, '')}/releases/download/${RELEASE.tag}/${CHANNEL.file}`
  for (const readme of ['README.md', 'README.zh-CN.md']) {
    const lines = read(readme).split('\n')
    const adds = lines.flatMap((line, at) => (line.includes('/releases/download/') ? [at] : []))
    assert.ok(adds.length, readme)
    // pnpm keeps what it has for an address, so the time is in it. Without the quotes zsh takes the ? for a pattern.
    for (const at of adds) assert.ok(lines[at].endsWith(` add "${address}?$(date +%s)"`), `${readme}: ${lines[at]}`)
    assert.ok(lines[adds.at(-1) - 1].endsWith(` remove ${name}`), readme)
  }
})
