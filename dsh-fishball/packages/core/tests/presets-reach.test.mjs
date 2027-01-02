/**
 * Who gets a preset (DESIGN §51.1, §51.2): the chain of Projects, the readers, and what stands in a prompt.
 * Techniques: EP (levels, readers, sorts), ST (moved tasks and Projects, changed presets, an unreadable board or library).
 */
import assert from 'node:assert/strict'
import { mkdir, symlink } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { PRESET_RESULT as CODE, SECTION_TEXT } from '../src/presets/constants.js'
import { refused, RULE, TREE, world } from './presets/world.mjs'

const CHAIN = ['Everything', 'Far', 'Near', 'Own']
/** One writer per Project of TREE, by the name its presets are shown under. */
async function writers(w) {
  const [main, far, near, own, side] = await Promise.all([w.main(), ...['p_far', 'p_near', 'p_own', 'p_side'].map(w.project)])
  return { Everything: main, Far: far, Near: near, Own: own, Side: side }
}
const projects = (presets) => presets.map(({ project }) => project)
/** The names in a list, in its order. */
const named = (list) => [...list.matchAll(/^- (\S+) /gm)].map(([, name]) => name)
/** The levels in a section of general presets, in its order. */
const levels = (text) => [...text.matchAll(/^From (.+):$/gm)].map(([, name]) => name)

test('PRE-CHAIN-EP general presets add up: Everything\'s first, a session\'s own last, none of a sibling', async (t) => {
  const w = await world(t)
  const by = await writers(w)
  for (const [name, writer] of Object.entries(by)) await writer.save('general', { for: 'projects', body: `Wish of ${name}.` })
  for (const [name, writer] of Object.entries(by)) await writer.save('general', { body: `Work wish of ${name}.` })
  assert.deepEqual(levels(by.Own.general()), CHAIN)
  assert.deepEqual(levels(by.Side.general()), [...CHAIN.slice(0, 3), 'Side'])
  assert.deepEqual(levels(by.Everything.general()), ['Everything'])
  assert.ok(by.Own.general().includes('Wish of Near.') && !by.Own.general().includes('Work wish'))
  const task = await w.task()
  assert.deepEqual(levels(task.general()), CHAIN)
  assert.ok(task.general().includes('Work wish of Near.') && !task.general().includes('\nWish of'))
  assert.deepEqual(projects(await by.Own.found('general', 'projects')), CHAIN.toReversed(), 'read gives every level')
})

test('PRE-CHAIN-EP of a kind of one name the nearest Project\'s stands in place of those above', async (t) => {
  const w = await world(t)
  const by = await writers(w)
  for (const name of ['Everything', 'Far', 'Side']) await by[name].save('ui', { title: `UI of ${name}` })
  const task = await w.task()
  assert.deepEqual(projects(await task.found('ui')), ['Far'])
  assert.deepEqual(named(task.list()), ['ui'])
  assert.ok(task.list().includes('- ui (Far): UI of Far. When it applies.'))
  assert.deepEqual(projects(await by.Side.found('ui')), ['Side'])
  assert.deepEqual(projects(await by.Everything.found('ui')), ['Everything'])
})

test('PRE-CHAIN-EP a writer sees both sorts of reader, a task only what its work sessions can get, and no list has a text', async (t) => {
  const w = await world(t)
  const own = await w.project('p_own')
  for (const audience of ['projects', 'work']) await own.save(`for-${audience}`, { for: audience, body: `Text for ${audience}.` })
  const task = await w.task()
  assert.deepEqual(named(task.list()), ['for-work'])
  assert.deepEqual((await task.call('list')).presets.map(({ name }) => name), ['for-work'])
  refused(await task.call('read', { name: 'for-projects', for: 'projects' }), 'not-found')
  assert.ok(own.list().includes('- for-projects [projects] (Own)') && own.list().includes('- for-work [work] (Own)'))
  for (const session of [own, task]) assert.equal(session.list().includes('Text for'), false)
})

test('PRE-CHAIN-ST a task\'s Project is the one the board gives it now, and so is a Project\'s parent', async (t) => {
  const w = await world(t)
  const by = await writers(w)
  for (const name of ['Far', 'Own', 'Side']) await by[name].save(name.toLowerCase())
  const task = await w.task()
  const seen = () => named(task.list())
  assert.deepEqual(seen(), ['own', 'far'])
  w.board.tasks.t_1 = 'p_side'
  assert.deepEqual(seen(), ['side', 'far'])
  w.board.projects = TREE.map((project) => (project.id === 'p_side' ? { ...project, parentId: null } : project))
  assert.deepEqual(seen(), ['side'])
  delete w.board.tasks.t_1
  assert.equal(task.list(), SECTION_TEXT.unread([]), 'a task whose Project cannot be told is not shown as one without presets')
  assert.equal((await task.call('list')).code, CODE.failed)
})

test('PRE-CHAIN-ST while the board cannot be read, a Project session still has its own and Everything\'s', async (t) => {
  const w = await world(t)
  const by = await writers(w)
  for (const [name, writer] of Object.entries(by)) { await writer.save(name.toLowerCase()); await writer.save('general', { for: 'projects' }) }
  w.board.projects = []
  assert.deepEqual(named(by.Own.list()), ['own', 'everything'])
  assert.deepEqual(levels(by.Own.general()), ['Everything', 'this Project'])
  assert.deepEqual(named(by.Everything.list()), ['everything'])
})

test('PRE-LIVE-ST a general preset changed in one session stands in the open others\' next prompt', async (t) => {
  const w = await world(t)
  const by = await writers(w)
  const task = await w.task()
  assert.equal(task.general(), '')
  await by.Far.save('general', { body: 'Be short.' })
  await by.Far.save('general', { for: 'projects', body: 'Be short.' })
  for (const session of [by.Own, task]) assert.ok(session.general().includes('Be short.'))
  for (const audience of ['projects', 'work']) assert.equal((await by.Far.call('save', { name: 'general', for: audience, body: 'Be warm.', quote: RULE })).ok, true)
  for (const session of [by.Own, task]) assert.ok(session.general().includes('Be warm.') && !session.general().includes('Be short.'))
  assert.equal((await by.Far.call('remove', { name: 'general', for: 'work', quote: RULE })).ok, true)
  assert.equal(task.general(), '')
})

test('PRE-LIVE-ST a library that cannot be read says so instead of "none"', async (t) => {
  const w = await world(t)
  const task = await w.task()
  assert.equal(task.list(), SECTION_TEXT.none)
  await mkdir(path.dirname(w.root), { recursive: true })
  await mkdir(path.join(w.home, 'elsewhere'))
  await symlink(path.join(w.home, 'elsewhere'), w.root)
  const main = await w.main()
  await main.call('list') // reads the library anew
  for (const session of [main, await w.project('p_own'), task]) assert.equal(session.list(), SECTION_TEXT.unread([]))
})

// A Project's findings (DESIGN §54.3): a preset like any other, whose name differs in each Project.
test('PRE-FIND-EP a Project session keeps its findings for "work" without a quote, and the list brings them to a task session that is open and to a new one', async (t) => {
  const w = await world(t)
  const [own, open] = [await w.project('p_own'), await w.task()]
  const result = await own.call('save', { name: 'findings-website', for: 'work', title: 'Findings', when: 'What came up in earlier tasks.', body: 'The build needs an empty cache.' })
  assert.equal(result.ok, true, JSON.stringify(result))
  for (const session of [open, await w.task()]) {
    assert.ok(session.list().includes('- findings-website (Own): Findings. What came up in earlier tasks.'), session.list())
    assert.deepEqual((await session.found('findings-website')).map(({ body }) => body.trim()), ['The build needs an empty cache.'])
  }
})

test('PRE-FIND-EP the findings of a Project and of the one above it both stand in a task\'s list and can both be read, none of a sibling', async (t) => {
  const w = await world(t)
  const by = await writers(w)
  for (const name of ['Near', 'Own', 'Side']) await by[name].save(`findings-${name.toLowerCase()}`, { body: `Found in ${name}.` })
  const task = await w.task()
  assert.deepEqual(named(task.list()), ['findings-own', 'findings-near'])
  for (const name of ['Near', 'Own']) {
    assert.deepEqual((await task.found(`findings-${name.toLowerCase()}`)).map(({ project, body }) => [project, body.trim()]), [[name, `Found in ${name}.`]])
  }
})
