/**
 * host/profile: how a program that carries Fishball (dsh-instance, the desktop app) links it into the DSH
 * profile it runs. `linkedManifest(manifest, {root, known})` is pure; `linkFishball(profileDir, root, name?)`
 * makes the node_modules link.
 *
 * HP-DT-01: whether core is on; HP-EP-01: the rest of the manifest; HP-EP-02: what stood at the link's
 * place; HP-ST-01: linked twice; HP-EP-03: another package; HP-EP-04: it imports only Node's own modules.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { FISHBALL, linkFishball, linkedManifest } from '../host/profile.js'

const CORE = 'fishball-core'
const ROOT = '/opt/fishball/core'
const profileWith = (bundles) => ({ name: 'profile', dsh: { profile: { bundles } } })

/** A profile folder without node_modules and a core folder outside it. */
function world(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'host-profile-')))
  t.after(() => fs.rmSync(root, { recursive: true }))
  const [profile, core] = ['profile', 'core'].map((name) => path.join(root, name))
  for (const folder of [profile, core]) fs.mkdirSync(folder)
  fs.writeFileSync(path.join(core, 'file'), 'core')
  return { root, profile, core, slot: path.join(profile, 'node_modules', CORE) }
}
const linkOf = (slot) => path.resolve(path.dirname(slot), fs.readlinkSync(slot))

for (const [part, bundles, known, expected] of [
  ['new profile', ['base', 'mine'], false, ['base', 'mine', CORE]],
  ['known, on in the middle', ['base', CORE, 'mine'], true, ['base', 'mine', CORE]],
  ['known, off', ['base', 'mine'], true, ['base', 'mine']],
  ['new, listed already', [CORE, 'base'], false, ['base', CORE]],
  ['known, listed twice', [CORE, 'base', CORE], true, ['base', CORE]],
]) test(`HP-DT-01 ${part}: the bundles become ${expected.join(', ')}`, () => {
  assert.deepEqual(linkedManifest(profileWith(bundles), { root: ROOT, known }).dsh.profile.bundles, expected)
})
test('HP-DT-01 an empty manifest: core declared as the link and on', () => {
  assert.deepEqual(linkedManifest({}, { root: ROOT, known: false }), { dependencies: { [CORE]: 'link:' + ROOT }, dsh: { profile: { bundles: [CORE] } } })
})

test('HP-EP-01 only the core declaration and the bundles change; the input is not changed', () => {
  const manifest = {
    name: 'profile', private: true, dependencies: { mine: '1.0.0', [CORE]: 'file:./vendor/fishball-core' }, devDependencies: { tool: '2.0.0' },
    dsh: { other: 1, profile: { note: 'kept', bundles: [CORE, 'mine'] } },
  }
  const before = structuredClone(manifest)
  const linked = linkedManifest(manifest, { root: ROOT, known: true })
  assert.deepEqual(manifest, before)
  assert.deepEqual(linked, { ...before, dependencies: { mine: '1.0.0', [CORE]: 'link:' + ROOT }, dsh: { other: 1, profile: { note: 'kept', bundles: ['mine', CORE] } } })
})

for (const [part, plant] of [
  ['no node_modules', () => {}],
  ['an installed folder', ({ slot }) => { fs.mkdirSync(slot, { recursive: true }); fs.writeFileSync(path.join(slot, 'old'), '') }],
  ['a link to nothing', ({ root, slot }) => { fs.mkdirSync(path.dirname(slot)); fs.symlinkSync(path.join(root, 'gone'), slot) }],
  ['a link to another folder', ({ root, slot }) => {
    const other = path.join(root, 'other')
    fs.mkdirSync(other)
    fs.writeFileSync(path.join(other, 'file'), 'other')
    fs.mkdirSync(path.dirname(slot))
    fs.symlinkSync(other, slot)
    return other
  }],
]) test(`HP-EP-02 ${part}: node_modules/${CORE} becomes the link, what an older one leads to is untouched`, async (t) => {
  const w = world(t)
  const other = plant(w)
  await linkFishball(w.profile, w.core)
  assert.equal(linkOf(w.slot), w.core)
  assert.deepEqual(fs.readdirSync(w.core), ['file'])
  if (other) assert.equal(fs.readFileSync(path.join(other, 'file'), 'utf8'), 'other')
})

test('HP-ST-01 linked twice: the link is not made again, a relative one to the same folder included', async (t) => {
  const { profile, core, slot } = world(t)
  const ino = () => fs.lstatSync(slot).ino
  await linkFishball(profile, core)
  const first = ino()
  await linkFishball(profile, core)
  assert.equal(ino(), first)
  fs.rmSync(slot)
  fs.symlinkSync(path.relative(path.dirname(slot), core), slot)
  const relative = fs.readlinkSync(slot)
  await linkFishball(profile, core)
  assert.equal(fs.readlinkSync(slot), relative)
})

test('HP-EP-03 another package: linked under its own name, core\'s place is not touched', async (t) => {
  const { profile, core, slot } = world(t)
  await linkFishball(profile, core, 'fishball-shared')
  assert.equal(linkOf(path.join(profile, 'node_modules', 'fishball-shared')), core)
  assert.equal(fs.existsSync(slot), false)
})

test('HP-EP-04 it names fishball-core and imports only Node\'s own modules', () => {
  assert.equal(FISHBALL.name, CORE)
  const source = fs.readFileSync(new URL('../host/profile.js', import.meta.url), 'utf8')
  const imports = [...source.matchAll(/\b(?:from|import)\s*\(?\s*'([^']+)'/g)].map(([, specifier]) => specifier)
  assert.ok(imports.length > 0)
  assert.deepEqual(imports.filter((specifier) => !specifier.startsWith('node:')), [])
})
