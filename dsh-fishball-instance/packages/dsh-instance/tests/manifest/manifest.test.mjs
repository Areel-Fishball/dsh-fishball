/**
 * The instance's own manifest, files and exports, and its boundary (one Fishball-side dependency and one
 * import of it, no dsh-connector peer; R-ARCH-10; requirements 1.40; design §1.0b),
 * read through what the package publishes: its package.json, its files, its exports and what
 * `npm pack` would ship.
 *
 * - EP MOVED: the modules I-HOST moved in are present, what left is gone, the moved exports hold;
 * - EP BOUNDARY R-ARCH-10: the only Fishball-side import is placement.js's fishball-core/host/profile, the
 *   only such dependency fishball-core, bundled; no connector package; the pack holds the page and child row;
 * - EP R-EMBED: ui/ is a component of its own, packed whole and never copied into the child;
 * - EP MANIFEST: every export and every files entry names a real file.
 * What of fishball-core the packed instance holds is the release integration's.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { cleanups, tempRoot } from '@dsh-instance/test-helpers/scratch'
import { importInstance, PACKAGE_DIR, packageFile } from '../support/instance.mjs'
import {
  ABSENT, CARRIED, CHILD_ROW, CONNECTOR_SIDE, DEPENDENCY_FIELDS, FISHBALL_SIDE, GONE, INSTANCE, MANIFEST, NPM_PACK, PAGE, PRESENT, SCAN,
  PACKAGE_NAME, SESSION_ROUTE, SPECIFIERS, SYNC_TARGET, UI,
} from './constants.mjs'

const manifest = () => JSON.parse(fs.readFileSync(packageFile(MANIFEST), 'utf8'))
const posix = (file) => file.split(path.sep).join('/')
/** The package a bare specifier names (`@scope/name/sub` → `@scope/name`, `name/sub` → `name`). */
const packageOf = (specifier) => specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/')

/** Every source file of the package (relative, POSIX), its tests and node_modules left out. */
function sourceFiles(dir = PACKAGE_DIR, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SCAN.skip.includes(entry.name)) continue
    const file = path.join(dir, entry.name)
    if (entry.isDirectory()) sourceFiles(file, out)
    else if (SCAN.extensions.includes(path.extname(entry.name))) out.push(posix(path.relative(PACKAGE_DIR, file)))
  }
  return out
}
/** [file, package, specifier] for every bare module specifier of the package's code. */
const importedPackages = () => sourceFiles().flatMap((file) => [...fs.readFileSync(packageFile(file), 'utf8').matchAll(SPECIFIERS)]
  .map((match) => match[2]).filter((specifier) => PACKAGE_NAME.test(specifier) && !specifier.startsWith('node:')).map((specifier) => [file, packageOf(specifier), specifier]))
/** Every package name the manifest's dependency fields name. */
const declaredPackages = (m) => DEPENDENCY_FIELDS.flatMap((field) => (Array.isArray(m[field]) ? m[field] : Object.keys(m[field] ?? {})))

let packed
/** The files `npm pack` would put in the instance's tarball (POSIX, relative), listed once per process; nothing is written. */
function packedFiles() {
  packed ??= JSON.parse(execFileSync(NPM_PACK.command, NPM_PACK.args, { cwd: PACKAGE_DIR, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))[0].files.map((f) => f.path)
  return packed
}

eachSdk((sdk) => {
  // ============================================================== MOVED
  for (const rel of PRESENT) caseTest(sdk, 'MOVED', 'present', `dsh-instance/${posix(rel)} exists`, () => assert.ok(fs.statSync(packageFile(rel)).isFile(), rel))
  for (const rel of ABSENT) caseTest(sdk, 'MOVED', 'absent', `dsh-instance/${posix(rel)} is gone`, () => assert.equal(fs.existsSync(packageFile(rel)), false, rel))
  caseTest(sdk, 'MOVED', 'core', `the instance brings back no child half that left core: no ${GONE.rows.join(' / ')} row in its patch, no ${GONE.exports.join(' / ')} export`, () => {
    const patch = fs.readFileSync(packageFile(INSTANCE.patch), 'utf8')
    assert.deepEqual(GONE.rows.filter((id) => patch.includes(id)), [])
    assert.deepEqual(Object.keys(manifest().exports ?? {}).filter((key) => GONE.exports.includes(key)), [])
  })
  caseTest(sdk, 'MOVED', 'session', `no instance file serves ${SESSION_ROUTE.path} (fishball-core publishes the manager-session route itself)`, () => {
    const hits = sourceFiles().filter((file) => SESSION_ROUTE.words.some((word) => fs.readFileSync(packageFile(file), 'utf8').includes(word)))
    assert.deepEqual(hits, [])
  })
  caseTest(sdk, 'MOVED', 'sync-target', `the moved provider-sync target keeps its exports (${SYNC_TARGET.exports.join(', ')})`, async () => {
    const module = await importInstance(sdk, SYNC_TARGET.file)
    assert.deepEqual(SYNC_TARGET.exports.filter((name) => module[name] === undefined), [], 'missing exports')
  })
  caseTest(sdk, 'MOVED', 'child-row', `child-row.js (export ${CHILD_ROW.export}) is row ${CHILD_ROW.name}, with only ${CHILD_ROW.fields.join(' and ')} in config and no secret field`, async () => {
    assert.equal(manifest().exports?.[CHILD_ROW.export], './' + CHILD_ROW.file)
    const row = await importInstance(sdk, CHILD_ROW.file)
    assert.equal(row.name, CHILD_ROW.name)
    assert.equal(typeof row.apply, 'function', 'the row has no apply')
    const fields = Object.keys(row.Config?.dict ?? {})
    assert.deepEqual(new Set(fields), new Set(CHILD_ROW.fields), 'child config must expose only the parent URL, the entry identifier and the launch\'s port and trusted host, not a credential field')
  })

  // ============================================================== BOUNDARY R-ARCH-10
  caseTest(sdk, 'BOUNDARY', 'R-ARCH-10', `the only import of a Fishball-side package is ${CARRIED.specifier}, in ${CARRIED.importedBy}`, () => {
    const imports = importedPackages().filter(([, name]) => FISHBALL_SIDE.includes(name)).map(([file, , specifier]) => [file, specifier])
    assert.deepEqual(imports, [[CARRIED.importedBy, CARRIED.specifier]])
  })
  caseTest(sdk, 'BOUNDARY', 'G5', `no packages/dsh-instance file imports a connector package (${CONNECTOR_SIDE.join(', ')}): its services are looked up at runtime`, () => {
    assert.deepEqual(importedPackages().filter(([, name]) => CONNECTOR_SIDE.includes(name)).map(([file, name]) => file + ' → ' + name), [])
  })
  caseTest(sdk, 'BOUNDARY', 'R-ARCH-10', `the manifest names one Fishball-side package, ${CARRIED.name}: a bundled dependency of the instance's own version; no connector package, and no Fishball bundle for the main DSH`, () => {
    const m = manifest()
    const named = DEPENDENCY_FIELDS.flatMap((field) => (Array.isArray(m[field]) ? m[field] : Object.keys(m[field] ?? {})).map((name) => [field, name]))
    assert.deepEqual(named.filter(([, name]) => FISHBALL_SIDE.includes(name) || CONNECTOR_SIDE.includes(name)), [['dependencies', CARRIED.name], ['bundleDependencies', CARRIED.name]])
    assert.equal(m.dependencies[CARRIED.name], m.version)
    assert.deepEqual(FISHBALL_SIDE.filter((name) => JSON.stringify(m.dsh).includes(name)), [])
  })
  caseTest(sdk, 'BOUNDARY', 'imports declared', 'every package the instance\'s code imports is a node builtin, react (the page platform) or a declared peer of the running DSH', () => {
    const m = manifest()
    const declared = new Set([...declaredPackages(m), ...(m.dsh?.client?.inject ?? [])])
    const undeclared = importedPackages().filter(([, name]) => !declared.has(name) && name !== 'react' && !name.startsWith('@deepseek-ai/dsh-client-'))
    assert.deepEqual(undeclared.map(([file, name]) => file + ' → ' + name), [])
  })
  // `npm pack --dry-run` lists a packed release's own files from the manifest without making one.
  caseTest(sdk, 'BOUNDARY', 'packed', 'the packed instance ships child-row.js and the settings page with its chunks, and no tests', () => {
    const files = packedFiles()
    for (const file of [CHILD_ROW.file, PAGE.entry, ...PAGE.chunks]) assert.ok(files.includes(file), 'not packed: ' + file)
    assert.deepEqual(files.filter((file) => file.split('/').includes('tests')), [], 'the package tests are packed')
  })

  caseTest(sdk, 'R-EMBED', '(1)', 'ui/ is a component of its own inside the package: its name is its row, it is private, at this package\'s version and engines, with a web client DSH serves', () => {
    const [m, ui] = [manifest(), JSON.parse(fs.readFileSync(packageFile(UI.manifest), 'utf8'))]
    assert.deepEqual([ui.name, ui.private, ui.version, ui.engines], [UI.name, true, m.version, m.engines])
    assert.equal(ui.dsh?.client?.platform, 'web')
    assert.deepEqual([ui.dsh.client.external, declaredPackages(ui)], [undefined, []], 'it needs a package beside DSH\'s own')
    for (const target of [ui.exports['.'], ui.exports['./client']]) assert.ok(fs.existsSync(packageFile(path.join(UI.dir, target))), target)
  })
  caseTest(sdk, 'R-EMBED', '(2)', 'the packed instance ships the component whole: its entry, manifest, host half, flat client chunks, locales, icon and notices, and not its tests', () => {
    const files = packedFiles().filter((file) => file.startsWith(UI.dir + '/'))
    const wanted = fs.readdirSync(packageFile(UI.dir), { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
      .map((entry) => posix(path.relative(PACKAGE_DIR, path.join(entry.parentPath, entry.name)))).filter((file) => !file.startsWith(UI.dir + '/tests/'))
    assert.deepEqual([...files].sort(), wanted.sort())
  })
  caseTest(sdk, 'R-EMBED', '(4)', 'the code a launch copies into the child holds nothing of ui/', async (t) => {
    const scope = cleanups(t)
    const profile = path.join(tempRoot(scope), 'profile')
    fs.mkdirSync(profile, { mode: 0o700 })
    const { copyChildCode } = await importInstance(sdk, path.join('src', 'native-runtime', 'installation.js'))
    const entry = await copyChildCode({ profile }, { instanceId: randomUUID(), hostId: 'fbtest-manifest-host' })
    const copied = fs.readdirSync(path.dirname(entry), { recursive: true }).map(posix)
    assert.ok(copied.length > 0, 'precondition: a copy')
    assert.deepEqual(copied.filter((file) => file.split('/').includes(UI.dir) || path.posix.basename(file).startsWith('client.')), [])
  })

  // ============================================================== MANIFEST
  caseTest(sdk, 'MANIFEST', 'exports', 'every export of the instance names a file the package holds and ships', () => {
    const m = manifest()
    const targets = Object.entries(m.exports ?? {}).filter(([key]) => !key.includes('*')).map(([key, target]) => [key, target.replace(/^\.\//, '')])
    assert.deepEqual(targets.filter(([, target]) => !fs.existsSync(packageFile(target))).map(([key]) => key), [], 'exports naming no file')
    const files = packedFiles()
    assert.deepEqual(targets.filter(([, target]) => !files.includes(target)).map(([key]) => key), [], 'exports not shipped')
    for (const lang of INSTANCE.locales) assert.ok(files.includes(`locale/${lang}.json`), lang + ' locale not shipped')
  })
  caseTest(sdk, 'MANIFEST', 'files', 'every files entry names a path the checkout holds', () => {
    assert.deepEqual((manifest().files ?? []).filter((entry) => !entry.includes('*') && !entry.startsWith('!') && !fs.existsSync(packageFile(entry))), [])
  })
  caseTest(sdk, 'MANIFEST', 'bundle', 'the instance is a DSH bundle whose patch inserts only its own two rows (dsh-instance, dsh-instance-ui), with engines.dsh at the supported floor', () => {
    const m = manifest()
    assert.equal(m.name, INSTANCE.name)
    assert.equal(m.engines?.dsh, INSTANCE.engine)
    assert.equal(m.dsh?.bundle?.patch, './' + INSTANCE.patch)
    const ids = [...fs.readFileSync(packageFile(INSTANCE.patch), 'utf8').matchAll(/^\s*-?\s*id:\s*([\w-]+)/gm)].map((match) => match[1])
    assert.deepEqual(ids, [INSTANCE.name, UI.name])
  })
})
