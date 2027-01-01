/**
 * Where the presets lie and what a file may do (DESIGN §51.1): seen from the disk, the tools and the page's view.
 * Techniques: EP (readers, kinds of entries, texts hard to quote), BVA (names), ST (edited by hand).
 */
import assert from 'node:assert/strict'
import { link, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { caseTest } from 'fishball-test-helpers/cases'
import { document, fields, refused, ROOT, world } from './presets/world.mjs'

for (const [audience, reader] of [['projects', 'project'], ['work', 'work']]) {
  caseTest('PRE-FILE-EP', audience, `a preset for ${audience} lies in ${reader}/, and a new start reads it from there`, async (t) => {
    const w = await world(t)
    await (await w.project('p_own')).save('a', { for: audience })
    assert.deepEqual(await w.files(), [`p_own/${reader}/a`])
    const again = await (await world(t, { home: w.home })).project('p_own')
    assert.deepEqual((await again.found('a', audience)).map((preset) => [preset.for, preset.body]), [[audience, 'Body.']])
  })
}

test('PRE-FILE-EP the front matter keeps hard texts as they are, and a body may start like front matter', async (t) => {
  const w = await world(t)
  const main = await w.main()
  const hard = { title: '"a": \'b\' # c', when: 'x: [1, {y}] \\n --- | > "q" 中文 🚀 & * ! %', body: '---\nname: evil\n---\n\n  code\n\n# Real: "body"' }
  await main.save('a', hard)
  await main.call('list') // reads the files anew
  const [{ title, when, body }] = await main.found('a')
  assert.deepEqual({ title, when, body }, hard)
})

test('PRE-FILE-ST a file changed, added or deleted by hand is seen after fishball_preset_list', async (t) => {
  const w = await world(t)
  const main = await w.main()
  await main.save('a')
  await main.save('b')
  await w.place(ROOT, 'work', 'a', document({ name: 'a', body: 'By hand.' }))
  await w.place(ROOT, 'work', 'c', document({ name: 'c', title: 'New' }))
  await rm(path.dirname(w.fileOf(ROOT, 'work', 'b')), { recursive: true })
  const { complete, presets } = await main.call('list')
  assert.equal(complete, true)
  assert.deepEqual(presets.map(({ name }) => name).sort(), ['a', 'c'])
  assert.ok(main.list().includes('- c [work] (Everything): New. When it applies.'))
})

test('PRE-SAFE-BVA a bad name never reaches the disk', async (t) => {
  const w = await world(t)
  const main = await w.main()
  for (const name of ['', '.', '..', '../a', '/tmp/a', 'a/b', 'a\\b', 'A', '-a', 'a-', 'a--b', 'a b', 'a\0', 'ä']) refused(await main.call('save', { name, ...fields() }), 'invalid-name', 'name')
  assert.deepEqual(await w.files(), [])
  for (const name of ['a', '0', 'a-b-1']) await main.save(name)
})

test('PRE-SAFE-EP a foreign Project id never becomes a path', async (t) => {
  const w = await world(t)
  const outside = path.join(w.home, 'fishball', 'keep')
  await mkdir(outside, { recursive: true })
  for (const projectId of ['../keep', '..', '.', '', '/tmp', 'a/b', 'x'.repeat(129)]) {
    const project = await w.project(projectId)
    assert.equal((await project.call('save', { name: 'a', ...fields() })).ok, false)
    await w.presets.member.removeProjects([projectId])
  }
  assert.deepEqual(await w.files(), [])
  await readFile(path.join(outside, 'a')).catch((error) => assert.equal(error.code, 'ENOENT'))
  await mkdir(path.join(outside, 'still-there'))
})

// Each puts something foreign where the preset `a` of Everything would be; `outside` is a file beyond the root.
const FOREIGN = [
  ['a linked file', async (directory, outside) => { await mkdir(directory, { recursive: true }); await symlink(outside, path.join(directory, 'PRESET.md')) }],
  ['a hard link', async (directory, outside) => { await mkdir(directory, { recursive: true }); await link(outside, path.join(directory, 'PRESET.md')) }],
  ['a linked folder', async (directory, outside) => { await mkdir(path.dirname(directory), { recursive: true }); await symlink(path.dirname(outside), directory) }],
  ['a linked reader', async (directory, outside) => { await mkdir(path.dirname(path.dirname(directory)), { recursive: true }); await symlink(path.dirname(path.dirname(outside)), path.dirname(directory)) }],
  ['a folder as the file', async (directory) => { await mkdir(path.join(directory, 'PRESET.md'), { recursive: true }) }],
]
for (const [part, put] of FOREIGN) {
  caseTest('PRE-SAFE-EP', part, 'is not read, and a write never goes through it', async (t) => {
    const w = await world(t)
    const outside = path.join(w.home, 'elsewhere', 'a', 'PRESET.md')
    await mkdir(path.dirname(outside), { recursive: true })
    await writeFile(outside, document({ name: 'a', body: 'Foreign.' }))
    await put(path.dirname(w.fileOf(ROOT, 'work', 'a')), outside)
    const main = await w.main()
    const { presets } = await main.call('list')
    assert.deepEqual(presets, [])
    await main.call('save', { name: 'a', ...fields() })
    assert.equal(await readFile(outside, 'utf8'), document({ name: 'a', body: 'Foreign.' }))
  })
}

test('PRE-SAFE-EP a broken file is left out with a warning, and the others are read', async (t) => {
  const w = await world(t)
  await w.place(ROOT, 'work', 'good', document({ name: 'good' }))
  await w.place(ROOT, 'work', 'no-front-matter', 'Just text.')
  await w.place(ROOT, 'work', 'not-yaml', '---\nname: [not\n---\n\nx\n')
  await w.place(ROOT, 'work', 'other-name', document({ name: 'else' }))
  await w.place(ROOT, 'work', 'not-text', Buffer.from([0xff, 0xfe, 0x2d]))
  await w.place(ROOT, 'unknown-reader', 'lost', document({ name: 'lost' }))
  const main = await w.main()
  const { complete, presets } = await main.call('list')
  assert.deepEqual([complete, presets.map(({ name }) => name)], [true, ['good']])
  for (const name of ['no-front-matter', 'not-yaml', 'other-name', 'not-text']) assert.ok(w.warnings.some((warning) => warning.some((part) => String(part).includes(name))), name)
})

test('PRE-SAFE-EP a root that is a link is not followed: the list says so and nothing is written', async (t) => {
  const w = await world(t)
  const elsewhere = path.join(w.home, 'elsewhere')
  await mkdir(elsewhere)
  await mkdir(path.dirname(w.root), { recursive: true })
  await symlink(elsewhere, w.root)
  const main = await w.main()
  assert.equal((await main.call('list')).complete, false)
  refused(await main.call('save', { name: 'a', ...fields() }), 'write-failed')
  assert.deepEqual(await w.files(), [])
})

test('PRE-SAFE-ST a file that could not be read is neither written over nor offered, and the list names it', async (t) => {
  const w = await world(t)
  await w.place(ROOT, 'work', 'a', 'The owner\'s own draft.')
  const main = await w.main()
  refused(await main.call('save', { name: 'a', ...fields() }), 'unreadable')
  assert.equal(await w.read(ROOT, 'work', 'a'), 'The owner\'s own draft.')
  const place = 'fishball/presets/p_default/work/a/PRESET.md'
  assert.deepEqual((await main.call('list')).unreadable, [place])
  for (const session of [main, await w.task()]) assert.ok(session.list().includes(place))
})
