// The all-in-one bundle's packaging after the umbrellas were deleted (owner decision 2026-12-05): it
// depends on exactly the connector and the instance, and its patch inserts every parent row. The
// connector is released from its own repository, so it is pinned by a range and not to the bundle's version.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, matchesGlob } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { chunksOf, clientFiles } from '../scripts/client-stamps.mjs'

const read = (file) => readFileSync(new URL(file, new URL('..', import.meta.url)), 'utf8')
const BUNDLE = Object.freeze({
  manifest: 'package.json',
  patch: 'cordis.patch.yml',
  /**
   * The ids of the patch's inserted rows. The root package has no DSH or yaml to parse with, so this
   * reads the file's own layout: insert rows sit at four spaces, the connector's in its group.
   */
  insertedRowId: /^ {4,}- id: (\S+)$/gm,
  /** Every parent row, in the order the bundle has always inserted them. */
  rows: Object.freeze(['dsh-fishball-bundle', 'dsh-connector-group', 'dsh-connector', 'dsh-instance', 'dsh-instance-ui']),
  connectorRange: '^1.5.0',
})

test('the bundle depends on exactly dsh-instance, pinned to its own version, and dsh-agent-connector, from the first version with the token service it needs', () => {
  const manifest = JSON.parse(read(BUNDLE.manifest))
  assert.deepEqual(manifest.dependencies, { 'dsh-agent-connector': BUNDLE.connectorRange, 'dsh-instance': manifest.version })
})

test('the bundle patch still inserts every parent row, in order', () => {
  assert.deepEqual([...read(BUNDLE.patch).matchAll(BUNDLE.insertedRowId)].map((match) => match[1]), BUNDLE.rows)
})

test('the packages of plugins ship every chunk of their pages, and the task board loads the shared look and choice', () => {
  const amenities = clientFiles(fileURLToPath(new URL('../amenities', import.meta.url)))
  for (const client of amenities) {
    const { files } = JSON.parse(readFileSync(`${dirname(client)}/${BUNDLE.manifest}`, 'utf8'))
    assert.deepEqual(chunksOf(client).filter((chunk) => !files.some((pattern) => matchesGlob(chunk, pattern))), [], client)
  }
  const board = amenities.find((client) => client.endsWith('/taskboard/client.js'))
  assert.ok(chunksOf(board).includes('client.look.js') && readFileSync(board, 'utf8').includes("'./client.look.js'"))
})
