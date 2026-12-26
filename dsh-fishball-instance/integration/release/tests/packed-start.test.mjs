/**
 * PINST: a PACKED dsh-instance puts the fishball-core it carries into the child profile (README "The child",
 * "Placement"): copied once per content to `<runtime>/core/<version>-<12 hex>/packages/core` and linked from
 * there, the last bundle, with no registry and no package manager. The owner's switch survives (R-BND-02), and
 * a profile 1.3.1 or 1.4.0 left (an installed core, `vendor/`, the withdrawn fishball-amenities) becomes the
 * link, with the owner's own plugins, switches and data kept.
 *
 * The packed instance is this file's own build (`node scripts/pack.mjs`), its tarball unpacked into scratch.
 * Its public seam is the manifest export './native-runtime' `composedProfile({mainHome, installAnchor})`, which
 * lays out and fills the child profile and starts no process; PINST-SYS-01 starts a real host and child.
 * Every proxy and the registry point at a dead port; HOME and npm's cache are scratch folders. Where no
 * package manager may be needed, PATH holds only programs that record their call and fail.
 *
 * | Case | Technique | What |
 * |---|---|---|
 * | PINST-ST-01 | ST | fresh → placed → run again unchanged → switched off, stays off → on again |
 * | PINST-DT-01 | DT over the link's slot | absent / a link elsewhere / a folder → the link, what it pointed to unchanged |
 * | PINST-DT-02 | DT | another core of the same version → another folder, linked |
 * | PINST-UPGRADE | EP: how 1.4.0 installed × its umbrella's declaration; pnpm works / fails | converted, nothing of the owner's lost |
 * | RFI-F02 | EG | `vendor/` is a link to an outside folder → that folder keeps its files |
 * | PINST-SYS-01 | UC | a real host with the packed instance → its child is ready and runs that core |
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, before } from 'node:test'
import { pathToFileURL } from 'node:url'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { packFolder, treeState } from '@dsh-instance/test-helpers/folder-plugin'
import { bootHost, newHome as newHostHome, removeHome } from '@dsh-instance/test-helpers/host-dsh'
import { settledStatus } from '@dsh-instance/test-helpers/hosted'
import { tempRoot } from '@dsh-instance/test-helpers/scratch'
import { runtimeOf } from '@dsh-instance/test-helpers/sdk'
import { CORE, DEAD, INSTANCE, NOT_STANDALONE, PACK, PROXIES, VERSION, WITHDRAWN, build, fishballRelease, missingRelease, run, tail, treeOf, unpack } from './support/release.mjs'

const skip = missingRelease()
const show = (v) => JSON.stringify(v)
const RUNTIME = Object.freeze(['fishball', 'runtime'])
const PROFILE = Object.freeze([...RUNTIME, 'dsh-home', 'profiles', 'fishball'])
const FILE = Object.freeze({ manifest: 'package.json', record: 'fishball-placement.json', lock: 'pnpm-lock.yaml', patch: 'cordis.patch.yml', vendor: 'vendor', modules: 'node_modules' })
/** Below the runtime folder: the core's copy, `core/<version>-<12 hex>/packages/core`. */
const COPY = new RegExp('^core/' + VERSION.replaceAll('.', '\\.') + '-[0-9a-f]{12}/packages/core$')
const LINK = 'link:'
const PACKAGE_MANAGERS = Object.freeze(['pnpm', 'npm', 'npx', 'corepack', 'yarn'])
/** The owner's own plugins of a converted profile: one switched on, one off. */
const OWN = Object.freeze({ on: 'fbtest-own-on', off: 'fbtest-own-off', version: '1.0.0' })
const DATA = Object.freeze({ file: ['fishball', 'runtime', 'dsh-home', 'fbtest-data', 'notes.txt'], text: 'the owner\'s data\n' })

const fileScope = { stack: [], defer(fn) { this.stack.push(fn) } }
let scratch
let packed
before(async () => {
  if (skip) return
  scratch = fs.realpathSync(tempRoot(fileScope))
  const { out, result } = await build(scratch)
  assert.equal(result.code, 0, 'the pack failed: ' + tail(result.output))
  packed = unpack(path.join(out, INSTANCE.tarball), path.join(scratch, 'instance'))
})
after(async () => { for (const fn of fileScope.stack.reverse()) await fn() })

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const writeJson = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2))
const inProfile = (home, ...parts) => path.join(home, ...PROFILE, ...parts)
const manifestOf = (home) => readJson(inProfile(home, FILE.manifest))
const bundlesOf = (home) => manifestOf(home).dsh?.profile?.bundles ?? []
const editManifest = (home, change) => { const m = manifestOf(home); change(m); writeJson(inProfile(home, FILE.manifest), m) }
const setBundles = (home, change) => editManifest(home, (m) => { m.dsh.profile.bundles = change(m.dsh.profile.bundles) })
const slot = (home) => inProfile(home, FILE.modules, CORE.name)
const packedCore = () => path.join(packed, PACK.core)
let count = 0
const newFolder = (name) => { const d = path.join(scratch, name + '-' + ++count); fs.mkdirSync(d); return d }

/** No network, no user npm config, a scratch HOME and cache: added to this process's environment. */
function offline() {
  const home = path.join(scratch, 'home')
  fs.mkdirSync(home, { recursive: true })
  return { ...Object.fromEntries(PROXIES.map((v) => [v, DEAD])), npm_config_registry: DEAD + '/', npm_config_userconfig: '/dev/null', npm_config_cache: path.join(scratch, 'npm-cache'), HOME: home }
}
/** A PATH of package managers that record their call and fail; `calls()` answers what was recorded. */
function failingManagers() {
  const dir = newFolder('managers')
  const log = path.join(dir, 'calls.log')
  for (const name of PACKAGE_MANAGERS) fs.writeFileSync(path.join(dir, name), `#!/bin/sh\necho "${name} $*" >> "${log}"\nexit 1\n`, { mode: 0o755 })
  return { env: { PATH: dir }, calls: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '') }
}
/** composedProfile of the packed instance, offline, with `env` on top. */
async function compose(sdk, mainHome, env = {}) {
  const exp = readJson(path.join(packed, FILE.manifest)).exports['./native-runtime']
  const vars = { ...offline(), ...env }
  const saved = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]))
  Object.assign(process.env, vars)
  try {
    const mod = await import(pathToFileURL(path.join(packed, exp)).href)
    return await mod.composedProfile({ mainHome, installAnchor: path.join(runtimeOf(sdk), '@deepseek-ai', 'dsh', FILE.manifest) })
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v
  }
}

/** What a child profile shows after a start of the packed instance; answers the linked core's folder. */
function assertLinked(home, { on = true } = {}) {
  assert.ok(fs.lstatSync(slot(home)).isSymbolicLink(), 'node_modules/' + CORE.name + ' is not a link')
  const root = fs.realpathSync(slot(home))
  const below = path.relative(path.join(home, ...RUNTIME), root).split(path.sep).join('/')
  assert.match(below, COPY)
  assert.equal(manifestOf(home).dependencies?.[CORE.name], LINK + root)
  const bundles = bundlesOf(home)
  assert.deepEqual(bundles.filter((b) => b.startsWith('fishball-')), on ? [CORE.name] : [], show(bundles))
  if (on) assert.equal(bundles.at(-1), CORE.name, 'core is not last: ' + show(bundles))
  assert.deepEqual(treeOf(root), treeOf(packedCore()), 'the copy is not the core the instance carries')
  assert.deepEqual(standaloneTraces(home), [])
  return root
}
/** No standalone UI or amenity package at the profile level; core brings its own nested in it. */
function standaloneTraces(home) {
  const m = manifestOf(home)
  const record = fs.readFileSync(inProfile(home, FILE.record), 'utf8')
  return NOT_STANDALONE.flatMap((name) => [
    ...[FILE.vendor, FILE.modules].filter((d) => fs.existsSync(inProfile(home, d, name))).map((d) => d + '/' + name),
    ...(Object.hasOwn(m.dependencies ?? {}, name) ? ['dependency ' + name] : []),
    ...(bundlesOf(home).includes(name) ? ['bundle ' + name] : []),
    ...(record.includes(name) ? ['record names ' + name] : []),
  ])
}

/** The owner's plugin as a tarball to install, with no dependency of its own. */
async function ownPlugin(name) {
  const source = newFolder('own-plugin')
  writeJson(path.join(source, FILE.manifest), { name, version: OWN.version, type: 'module', exports: './index.js', dsh: { bundle: { patch: './' + FILE.patch } } })
  fs.writeFileSync(path.join(source, 'index.js'), 'export const name = ' + show(name) + '\nexport function apply() {}\n')
  writeJson(path.join(source, FILE.patch), [{ insert: [{ id: name, name, config: {} }] }])
  return packFolder(source, path.join(scratch, 'own-plugins'))
}
/** How 1.4.0 left its core and an earlier one its umbrella: [part, core's spec, the umbrella's spec, the umbrella's folders]. */
const FORMER = Object.freeze([
  ['from its tarball', 'file:' + FILE.vendor + '/' + CORE.tarball, 'file:./vendor/' + WITHDRAWN, [FILE.vendor, FILE.modules]],
  ['from the registry', VERSION, VERSION, [FILE.modules]],
])
/**
 * A child profile as 1.4.0 left it: the core installed by pnpm from `vendor/` beside the owner's two
 * plugins, the umbrella still declared and selected before it, the owner's profile patch and data.
 */
async function formerProfile(sdk, [, coreSpec, umbrellaSpec, umbrellaFolders]) {
  const home = newFolder('main-home')
  await compose(sdk, home)
  fs.rmSync(slot(home))
  fs.rmSync(path.join(home, ...RUNTIME, 'core'), { recursive: true })
  editManifest(home, (m) => { delete m.dependencies[CORE.name] })
  const tarball = inProfile(home, FILE.vendor, CORE.tarball)
  fs.mkdirSync(path.dirname(tarball))
  fs.copyFileSync(path.join(fishballRelease(), CORE.tarball), tarball)
  const plugins = [await ownPlugin(OWN.on), await ownPlugin(OWN.off)]
  const added = await run('pnpm', ['add', tarball, ...plugins, '--offline', '--ignore-scripts'], { env: { ...process.env, ...offline() }, cwd: inProfile(home) })
  assert.equal(added.code, 0, 'fixture: ' + tail(added.output))
  assert.ok(fs.lstatSync(slot(home)).isDirectory(), 'fixture: the core is not an installed folder')
  const lock = fs.readFileSync(inProfile(home, FILE.lock), 'utf8')
  const recorded = 'specifier: ' + manifestOf(home).dependencies[CORE.name]
  assert.ok(lock.includes(recorded), 'fixture: the lockfile does not hold ' + recorded)
  fs.writeFileSync(inProfile(home, FILE.lock), lock.replace(recorded, 'specifier: ' + coreSpec))
  editManifest(home, (m) => {
    Object.assign(m.dependencies, { [CORE.name]: coreSpec, [WITHDRAWN]: umbrellaSpec })
    m.dsh.profile.bundles = [...m.dsh.profile.bundles.filter((b) => b !== CORE.name && !Object.values(OWN).includes(b)), OWN.on, WITHDRAWN, CORE.name]
  })
  for (const folder of umbrellaFolders) {
    fs.mkdirSync(inProfile(home, folder, WITHDRAWN), { recursive: true })
    writeJson(inProfile(home, folder, WITHDRAWN, FILE.manifest), { name: WITHDRAWN, version: VERSION })
  }
  fs.writeFileSync(inProfile(home, FILE.patch), show([{ id: 'hmr', config: {} }]))
  fs.mkdirSync(path.dirname(path.join(home, ...DATA.file)), { recursive: true })
  fs.writeFileSync(path.join(home, ...DATA.file), DATA.text)
  return home
}
/** What of a profile is the owner's: their plugins (declared, selected, installed), other bundles, patch and data. */
const ownersPart = (home) => ({
  specs: [OWN.on, OWN.off].map((name) => manifestOf(home).dependencies[name]),
  bundles: bundlesOf(home).filter((b) => !b.startsWith('fishball-')),
  installed: [OWN.on, OWN.off].map((name) => treeState(inProfile(home, FILE.modules, name))),
  patch: fs.readFileSync(inProfile(home, FILE.patch), 'utf8'),
  data: fs.readFileSync(path.join(home, ...DATA.file), 'utf8'),
})
/** The specifier the profile's lockfile records for the core. */
const lockedCore = (home) => new RegExp('^ +' + CORE.name + ':\\n +specifier: (.+)$', 'm').exec(fs.readFileSync(inProfile(home, FILE.lock), 'utf8'))?.[1].replace(/^['"]|['"]$/g, '')

eachSdk((sdk) => {
  let home
  const placed = () => { assert.ok(home, 'the first case did not finish'); return home }

  // ---------------------------------------------------------------- PINST-ST-01: one home, in order
  caseTest(sdk, 'PINST-ST-01', 'first', 'a fresh child profile, the registry dead and no working package manager → the core the instance carries is copied and linked, on and last, recorded; no package manager was called', async () => {
    const h = newFolder('main-home')
    const managers = failingManagers()
    await compose(sdk, h, managers.env)
    assertLinked(h)
    assert.deepEqual(readJson(inProfile(h, FILE.record)).placed, [CORE.name])
    assert.equal(managers.calls(), '')
    home = h
  }, { skip })
  caseTest(sdk, 'PINST-ST-01', 'again', 'a second run → the profile\'s package.json is byte-identical, and the core is not copied again', async () => {
    const h = placed()
    const state = () => ({ manifest: fs.readFileSync(inProfile(h, FILE.manifest), 'utf8'), root: fs.realpathSync(slot(h)), inode: fs.statSync(path.join(slot(h), FILE.manifest)).ino })
    const was = state()
    await compose(sdk, h)
    assert.deepEqual(state(), was)
    assertLinked(h)
  }, { skip })
  caseTest(sdk, 'PINST-ST-01', 'disable ' + CORE.name, `${CORE.name} switched off by the owner → still off after each later run, still linked; switched on again → on and last (R-BND-02)`, async () => {
    const h = placed()
    setBundles(h, (bundles) => bundles.filter((b) => b !== CORE.name))
    for (const _ of ['first', 'second']) {
      await compose(sdk, h)
      assertLinked(h, { on: false })
    }
    setBundles(h, (bundles) => [CORE.name, ...bundles])
    await compose(sdk, h)
    assertLinked(h)
  }, { skip })

  // ---------------------------------------------------------------- PINST-DT-01/02: the slot, and another core
  for (const [part, occupy] of [
    ['absent', () => {}],
    ['a link elsewhere', (at, outside) => fs.symlinkSync(outside, at)],
    ['a folder', (at, outside) => fs.cpSync(outside, at, { recursive: true })],
  ]) {
    caseTest(sdk, 'PINST-DT-01', part, `node_modules/${CORE.name} is ${part} → the next run links the core again; a folder it linked to is unchanged`, async () => {
      const h = placed()
      const outside = newFolder('outside-core')
      writeJson(path.join(outside, FILE.manifest), { name: CORE.name, version: VERSION })
      const was = treeState(outside)
      fs.rmSync(slot(h))
      occupy(slot(h), outside)
      await compose(sdk, h)
      assertLinked(h)
      assert.deepEqual(treeState(outside), was)
    }, { skip })
  }
  caseTest(sdk, 'PINST-DT-02', 'another content', 'the instance carries another core of the same version → the next run links a copy of that one, in another folder', async () => {
    const h = placed()
    const former = assertLinked(h)
    const added = path.join(packedCore(), 'fbtest-added.txt')
    fs.writeFileSync(added, 'another build\n')
    try {
      await compose(sdk, h)
      assert.notEqual(assertLinked(h), former)
    } finally { fs.rmSync(added) }
    await compose(sdk, h)
    assertLinked(h)
  }, { skip })

  // ---------------------------------------------------------------- PINST-UPGRADE: a profile 1.4.0 left
  for (const former of FORMER) {
    caseTest(sdk, 'PINST-UPGRADE', former[0], `a 1.4.0 profile, its core installed ${former[0]}, ${WITHDRAWN} selected before it → the link; the owner's plugins, switches, patch and data kept; the lockfile names the link; pnpm's own offline install then changes nothing of it`, async () => {
      const h = await formerProfile(sdk, former)
      const owners = ownersPart(h)
      await compose(sdk, h)
      const root = assertLinked(h)
      assert.deepEqual(ownersPart(h), owners)
      assert.equal(lockedCore(h), LINK + root)
      const later = await run('pnpm', ['install', '--offline', '--ignore-scripts'], { env: { ...process.env, ...offline() }, cwd: inProfile(h) })
      assert.equal(later.code, 0, tail(later.output))
      await compose(sdk, h)
      assert.equal(assertLinked(h), root)
      assert.deepEqual(ownersPart(h), owners)
    }, { skip })
  }
  caseTest(sdk, 'PINST-UPGRADE', 'switched off', `a 1.4.0 profile with ${CORE.name} switched off → the link, still off`, async () => {
    const h = await formerProfile(sdk, FORMER[0])
    setBundles(h, (bundles) => bundles.filter((b) => b !== CORE.name))
    const owners = ownersPart(h)
    await compose(sdk, h)
    assertLinked(h, { on: false })
    assert.deepEqual(ownersPart(h), owners)
  }, { skip })
  caseTest(sdk, 'PINST-UPGRADE', 'pnpm fails', 'a 1.4.0 profile and a pnpm that fails → one offline install is tried; the start goes on with the link and the owner\'s part kept; the next run with a working pnpm brings the lockfile in line', async () => {
    const h = await formerProfile(sdk, FORMER[0])
    const owners = ownersPart(h)
    const managers = failingManagers()
    await compose(sdk, h, managers.env)
    const root = assertLinked(h)
    assert.deepEqual(ownersPart(h), owners)
    assert.match(managers.calls(), /^pnpm install\b[^\n]* --offline\b[^\n]*\n$/)
    await compose(sdk, h)
    assert.equal(lockedCore(h), LINK + root)
    assert.deepEqual(ownersPart(h), owners)
  }, { skip })
  caseTest(sdk, 'RFI-F02', 'vendor symlink', 'F02 a 1.4.0 profile whose vendor/ is a link to an outside folder that holds a core of its own → that folder is unchanged', async () => {
    const h = await formerProfile(sdk, FORMER[1])
    const outside = newFolder('outside-vendor')
    for (const name of [CORE.name, WITHDRAWN]) {
      fs.mkdirSync(path.join(outside, name))
      writeJson(path.join(outside, name, FILE.manifest), { name, version: VERSION })
    }
    fs.writeFileSync(path.join(outside, CORE.tarball), 'fbtest outside tarball: must not change')
    const was = treeState(outside)
    fs.rmSync(inProfile(h, FILE.vendor), { recursive: true })
    fs.symlinkSync(outside, inProfile(h, FILE.vendor))
    await compose(sdk, h)
    assert.deepEqual(treeState(outside), was)
  }, { skip })

  // ---------------------------------------------------------------- PINST-SYS-01: a real start
  caseTest(sdk, 'PINST-SYS-01', 'main', 'a real host DSH with the packed instance, the registry dead → its child gets ready, Fishball linked from the runtime\'s copy', async () => {
    const label = 'packed-start'
    const h = newHostHome(label)
    let host
    try {
      host = await bootHost(h, { sdk, links: [{ name: INSTANCE.name, dir: packed }], env: offline() })
      const status = await settledStatus(host)
      assert.equal(status.state, 'ready', show(status))
      assertLinked(h)
    } finally {
      await host?.stop()
      removeHome(h, label)
    }
  }, { skip })
})
