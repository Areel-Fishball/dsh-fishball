/**
 * What the package ships, over its real `npm pack` listing (dsh-connector-test-helpers static/packages). Techniques: EP
 * over the kinds of shipped file and of module reference:
 * - PACK-EP-01: each `exports` target, `main`, the icon and the bundle patch ships, and each `files` entry ships something;
 * - PACK-EP-02: the shipped client files are exactly client.js, the chunks it names and no other;
 * - PACK-EP-03: each relative reference of a shipped file resolves to a shipped file;
 * - PACK-EP-04: each bare reference is a Node builtin, declared in the manifest, or given by the page to a client file;
 * - PACK-EP-05: no test, helper or run-time leftover ships, and nothing outside what the manifest lists.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { isBuiltin } from 'node:module'
import path from 'node:path'
import test from 'node:test'
import { bareName, shipped } from 'dsh-connector-test-helpers/static/packages'
import { PRODUCT } from 'dsh-connector-test-helpers/static/constants'

const CLIENT = Object.freeze({
  entry: 'client.js', file: /^client\..*js$/, chunk: /['"]\.\/(client\.[\w.-]+\.js)['"]/g,
  /** The modules DSH's page gives a client file. */
  platform: Object.freeze(['react', '@deepseek-ai/dsh-client-ui-primitives']),
})
/** npm ships these whatever `files` says. */
const ALWAYS = Object.freeze(['package.json', 'README.md'])
const LEFTOVER = /(?:^|\/)(?:tests?|__tests__|node_modules|\.runtime|coverage)\/|\.test\.|(?:^|\/)\.[^/]/
const bare = (entry) => entry.replace(/^\.\//, '')
/** Whether a `files` entry or an `exports` target (a file, a folder, or a pattern) names the shipped `file`. */
const names = (entry, file) => file === bare(entry) || file.startsWith(bare(entry).replace(/\/*$/, '/')) || path.posix.matchesGlob(file, bare(entry))

test('PACK-EP-01 every exports target, main, the icon, the bundle patch and every files entry ship', async () => {
  const { manifest, files } = await shipped()
  const wanted = [...Object.values(manifest.exports), manifest.main, manifest.icon, manifest.dsh.bundle.patch, ...manifest.files]
  assert.deepEqual(wanted.filter((entry) => !files.some((file) => names(entry, file))), [])
})

test('PACK-EP-02 the shipped client files are client.js and exactly the chunks it loads', async () => {
  const { files } = await shipped()
  const source = fs.readFileSync(path.join(PRODUCT.connector.dir, CLIENT.entry), 'utf8')
  const chunks = [...new Set([...source.matchAll(CLIENT.chunk)].map(([, file]) => file))]
  assert.ok(chunks.length > 0, 'client.js names no chunk')
  assert.deepEqual(files.filter((file) => CLIENT.file.test(file)), [CLIENT.entry, ...chunks].sort())
})

test('PACK-EP-03 every relative module reference of a shipped file is a shipped file', async () => {
  const { files, refs } = await shipped()
  const relative = refs.filter(({ specifier }) => specifier?.startsWith('.'))
  assert.ok(relative.length > 0, 'no relative reference was read')
  const missing = relative.filter(({ file, specifier }) => !files.includes(path.posix.join(path.posix.dirname(file), specifier)))
  assert.deepEqual(missing.map(({ file, specifier }) => file + ' → ' + specifier), [])
})

test('PACK-EP-04 every package a shipped file names is declared, a Node builtin, or given by the page', async () => {
  const { manifest, refs } = await shipped()
  const declared = new Set([manifest.name, ...Object.keys(manifest.dependencies), ...Object.keys(manifest.peerDependencies)])
  const unknown = refs.filter(({ file, specifier }) => specifier && !specifier.startsWith('.') && !isBuiltin(specifier)
    && !(CLIENT.file.test(file) ? CLIENT.platform.includes(specifier) : declared.has(bareName(specifier))))
  assert.deepEqual(unknown.map(({ file, specifier }) => file + ' → ' + specifier), [])
})

test('PACK-EP-05 nothing ships beside what the manifest lists, and no test or run-time leftover', async () => {
  const { manifest, files } = await shipped()
  assert.deepEqual(files.filter((file) => !ALWAYS.includes(file) && !manifest.files.some((entry) => names(entry, file))), [])
  assert.deepEqual(files.filter((file) => LEFTOVER.test(file)), [])
})
